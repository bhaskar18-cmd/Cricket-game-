import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Sniper3DMatchState,
  Sniper3DRadarMark,
  Sniper3DSoldierState,
  Sniper3DUnitId,
  TeamId,
} from '../types/game';
import { ProjectedHitMarker } from '../types/wallSniper3d';
import { wallSniper3DAudio } from '../utils/wallSniper3dAudio';
import {
  BRICK_WIDTH,
  COVER_ZONE_HALF_X,
  ENEMY_WALL_Z,
  ENEMY_ZONE_Z_MAX,
  ENEMY_ZONE_Z_MIN,
  PLAYER_WALL_Z,
  PLAYER_ZONE_Z_MAX,
  PLAYER_ZONE_Z_MIN,
  SoldierRig,
  WALL_COLS,
  WALL_ROWS,
  createArenaEnvironment,
  createBrickWall,
  createDuskSkyDome,
  createSoldierRig,
} from '../utils/wallSniper3dModels';
import { createProceduralTextures } from '../utils/wallSniper3dTextures';

export interface Sniper3DRadarTelemetryMark extends Sniper3DRadarMark {
  screenCol: number;
  isEnemyWall: boolean;
}

export interface Sniper3DLocalHudTelemetry {
  playerCovered: boolean;
  hasAimTarget: boolean;
  aimingAtEnemyWall: boolean;
  radar: {
    ownWallCols: number[]; // length 12, screen left -> right
    enemyWallCols: number[]; // length 12, screen left -> right
    ownTeamPositions: Array<{
      id: Sniper3DUnitId;
      nx: number;
      nz: number;
      hp: number;
      isLocal: boolean;
    }>;
    revealedEnemies: Array<{
      id: Sniper3DUnitId;
      nx: number;
      nz: number;
      hp: number;
    }>;
    shotMarks: Sniper3DRadarTelemetryMark[];
  };
}

export interface WallSniper3DHandle {
  setJoystickInput: (x: number, y: number) => void;
  fireActiveAim: () => void;
}

interface WallSniper3DCanvasProps {
  match: Sniper3DMatchState;
  positionsOverrideRef: React.MutableRefObject<
    Record<string, { x: number; z: number; yaw: number }>
  >;
  localPlayerId: string;
  localTeam: TeamId;
  localUnitId: Sniper3DUnitId | null;
  canAimLocally: boolean;
  zoomed: boolean;
  onLocalMove: (unitId: Sniper3DUnitId, x: number, z: number, yaw: number) => void;
  onRequestFire: (targetPoint: { x: number; y: number; z: number }) => void;
  onTelemetryUpdate: (telemetry: Sniper3DLocalHudTelemetry) => void;
  onHitMarkersUpdate: (markers: ProjectedHitMarker[]) => void;
}

interface DebrisChunk {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface ActiveBullet {
  shooterId: Sniper3DUnitId;
  shooterTeam: TeamId;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  progress: number;
  duration: number;
  hitBrickId: string | null;
  hitBrickMesh: THREE.Mesh | null;
  hitSoldierId: Sniper3DUnitId | null;
  hitSoldierNewHp: number | null;
  eliminated: boolean;
  tracerGroup: THREE.Group;
}

interface ActiveHitMarkerWorld {
  id: number;
  worldPos: THREE.Vector3;
  text: string;
  subtext?: string;
  tone: 'hit' | 'eliminated' | 'breach';
  life: number;
}

interface DustPuff {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  startOpacity: number;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

const MAX_SCORCH_DECALS = 24;

// Pre-allocated math helpers outside animation loop (zero GC)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _camCurrentLook = new THREE.Vector3(0, 1.2, 0);
const _centerNdc = new THREE.Vector2(0, 0);
const _losDir = new THREE.Vector3();
const _losTarget = new THREE.Vector3();
const _aimStartCamPos = new THREE.Vector3();
const _aimStartCamLook = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render|Mesa OffScreen/i.test(
      gpu
    );
  } catch {
    return false;
  }
}

export const WallSniper3DCanvas = forwardRef<
  WallSniper3DHandle,
  WallSniper3DCanvasProps
>(
  (
    {
      match,
      positionsOverrideRef,
      localPlayerId,
      localTeam,
      localUnitId,
      canAimLocally,
      zoomed,
      onLocalMove,
      onRequestFire,
      onTelemetryUpdate,
      onHitMarkersUpdate,
    },
    ref
  ) => {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [webglLost, setWebglLost] = useState(false);

    // Keep latest props in refs so Three.js WebGL context never tears down on state sync
    const matchRef = useRef(match);
    const localPlayerIdRef = useRef(localPlayerId);
    const localTeamRef = useRef(localTeam);
    const localUnitIdRef = useRef(localUnitId);
    const canAimLocallyRef = useRef(canAimLocally);
    const zoomedRef = useRef(zoomed);
    const onLocalMoveRef = useRef(onLocalMove);
    const onRequestFireRef = useRef(onRequestFire);
    const onTelemetryRef = useRef(onTelemetryUpdate);
    const onHitMarkersRef = useRef(onHitMarkersUpdate);

    useEffect(() => {
      matchRef.current = match;
      localPlayerIdRef.current = localPlayerId;
      localTeamRef.current = localTeam;
      localUnitIdRef.current = localUnitId;
      canAimLocallyRef.current = canAimLocally;
      zoomedRef.current = zoomed;
      onLocalMoveRef.current = onLocalMove;
      onRequestFireRef.current = onRequestFire;
      onTelemetryRef.current = onTelemetryUpdate;
      onHitMarkersRef.current = onHitMarkersUpdate;
    }, [
      match,
      localPlayerId,
      localTeam,
      localUnitId,
      canAimLocally,
      zoomed,
      onLocalMove,
      onRequestFire,
      onTelemetryUpdate,
      onHitMarkersUpdate,
    ]);

    const actionsRef = useRef<WallSniper3DHandle>({
      setJoystickInput: () => {},
      fireActiveAim: () => {},
    });

    useImperativeHandle(ref, () => ({
      setJoystickInput: (x, y) => actionsRef.current.setJoystickInput(x, y),
      fireActiveAim: () => actionsRef.current.fireActiveAim(),
    }));

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareWebGL();
      const shadowsEnabled = !isSoftwareGl;

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
      );
      renderer.shadowMap.enabled = shadowsEnabled;
      if (shadowsEnabled) {
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      }
      renderer.setSize(container.clientWidth || 1, container.clientHeight || 1);
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.touchAction = 'none';
      container.appendChild(renderer.domElement);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setWebglLost(true);
      };
      const handleContextRestored = () => {
        setWebglLost(false);
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.addEventListener(
        'webglcontextrestored',
        handleContextRestored
      );

      // Dusk sky, atmospheric fog, and RoomEnvironment reflections
      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#20263a');
      scene.fog = new THREE.FogExp2('#24273b', 0.011);

      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.62;
      roomEnv.dispose();
      pmremGenerator.dispose();

      const skyDome = createDuskSkyDome();
      scene.add(skyDome);

      const camera = new THREE.PerspectiveCamera(
        58,
        (container.clientWidth || 1) / Math.max(1, container.clientHeight || 1),
        0.25,
        160
      );
      const initialZDir = localTeamRef.current === 'B' ? -1 : 1;
      camera.position.set(0, 5.2, 20.3 * initialZDir);
      _camCurrentLook.set(0, 1.0, 6.8 * initialZDir);
      camera.lookAt(_camCurrentLook);

      // Atmospheric Dusk Lighting Rig
      const hemiLight = new THREE.HemisphereLight('#7898d4', '#402c22', 0.88);
      scene.add(hemiLight);

      const sunLight = new THREE.DirectionalLight('#ffae70', 2.45);
      sunLight.position.set(-20, 14, -26);
      sunLight.castShadow = shadowsEnabled;
      if (shadowsEnabled) {
        sunLight.shadow.mapSize.set(2048, 2048);
        sunLight.shadow.camera.near = 2;
        sunLight.shadow.camera.far = 78;
        sunLight.shadow.camera.left = -22;
        sunLight.shadow.camera.right = 22;
        sunLight.shadow.camera.top = 22;
        sunLight.shadow.camera.bottom = -22;
        sunLight.shadow.bias = -0.0006;
        sunLight.shadow.normalBias = 0.02;
      }
      scene.add(sunLight);

      const rimLight = new THREE.DirectionalLight('#668cd4', 0.65);
      rimLight.position.set(16, 10, 22);
      scene.add(rimLight);

      const lampLight1 = new THREE.PointLight('#ffb168', 5.0, 20, 1.7);
      lampLight1.position.set(-13.2, 5.5, 10.0);
      scene.add(lampLight1);

      const lampLight2 = new THREE.PointLight('#ffb168', 5.0, 20, 1.7);
      lampLight2.position.set(13.2, 5.5, -10.0);
      scene.add(lampLight2);

      const muzzleFlashLight = new THREE.PointLight('#ffd27a', 0, 10, 1.8);
      scene.add(muzzleFlashLight);
      let muzzleFlashTimer = 0;

      const muzzleFlashMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 10, 8),
        new THREE.MeshBasicMaterial({
          color: '#ffe08a',
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      muzzleFlashMesh.visible = false;
      scene.add(muzzleFlashMesh);

      const textures = createProceduralTextures(renderer);
      const arenaEnv = createArenaEnvironment(textures, shadowsEnabled);
      scene.add(arenaEnv.group);

      const wallA = createBrickWall('A', PLAYER_WALL_Z, textures, shadowsEnabled);
      const wallB = createBrickWall('B', ENEMY_WALL_Z, textures, shadowsEnabled);
      scene.add(wallA.group);
      scene.add(wallB.group);

      // Lookup from engine brickId ("A-0-3") -> brick mesh
      const brickMeshById = new Map<string, THREE.Mesh>();
      for (const rec of wallA.brickRecords) {
        const mesh = wallA.brickMeshes.find((m) => m.userData.brickId === rec.id);
        if (mesh) brickMeshById.set(`${rec.team}-${rec.row}-${rec.col}`, mesh);
      }
      for (const rec of wallB.brickRecords) {
        const mesh = wallB.brickMeshes.find((m) => m.userData.brickId === rec.id);
        if (mesh) brickMeshById.set(`${rec.team}-${rec.row}-${rec.col}`, mesh);
      }

      const soldierRigs = new Map<Sniper3DUnitId, SoldierRig>();
      (['A1', 'A2', 'B1', 'B2'] as Sniper3DUnitId[]).forEach((id) => {
        const team: TeamId = id.startsWith('A') ? 'A' : 'B';
        const rig = createSoldierRig(id, team, shadowsEnabled);
        rig.root.visible = false;
        scene.add(rig.root);
        soldierRigs.set(id, rig);
      });

      // Pooled Debris, Dust, Sparks & Scorch Decals
      const debrisList: DebrisChunk[] = [];
      const debrisGeo = new THREE.BoxGeometry(0.24, 0.16, 0.18);
      const brickDebrisMat = new THREE.MeshStandardMaterial({
        map: textures.brickMap,
        roughness: 0.9,
      });
      const concreteDebrisMat = new THREE.MeshStandardMaterial({
        map: textures.concreteMap,
        roughness: 0.92,
      });
      const activeBullets: ActiveBullet[] = [];
      const worldHitMarkers: ActiveHitMarkerWorld[] = [];
      const dustPuffs: DustPuff[] = [];
      const sparkPool: SparkParticle[] = [];
      const scorchPool: THREE.Mesh[] = [];
      const dustGeo = new THREE.SphereGeometry(0.26, 10, 8);
      const sparkGeo = new THREE.BoxGeometry(0.05, 0.05, 0.22);
      const scorchGeo = new THREE.PlaneGeometry(1.15, 1.15);
      scorchGeo.rotateX(-Math.PI / 2);

      // Local smooth movement & sync tracking
      let localPosX = 0;
      let localPosZ = localTeamRef.current === 'B' ? -12.8 : 12.8;
      let initializedLocalPos = false;
      const smoothPosMap = new Map<Sniper3DUnitId, { x: number; z: number }>();
      let lastMoveEmitTime = 0;
      let prevPhase = matchRef.current.phase;
      let prevCanAim = canAimLocallyRef.current;
      let lastProcessedShotSeq = matchRef.current.lastShotEvent?.seq ?? 0;
      let lastCountdownSecond = 5;
      let nextMarkerId = 1;
      let recoilPitch = 0;
      let recoilBack = 0;

      // Free-Look 360 Orbit + Elevated Over-the-Shoulder Aim State
      let targetChaseYaw = 0;
      let chaseYaw = 0;
      let aimYaw = 0;
      let aimPitch = 0;
      let aimTransitionT = 1;
      let aimStartFov = 58;
      let footstepAccum = 0;

      // Input state (joystick + WASD + touch look/aim)
      const keysDown = new Set<string>();
      let joyX = 0;
      let joyY = 0;
      let lookPointerId: number | null = null;
      let lastPtrX = 0;
      let lastPtrY = 0;

      const raycaster = new THREE.Raycaster();
      const losRaycaster = new THREE.Raycaster();

      const addScorchDecal = (x: number, z: number) => {
        const mat = new THREE.MeshBasicMaterial({
          map: textures.scorchMap,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        });
        const decal = new THREE.Mesh(scorchGeo, mat);
        decal.position.set(x, 0.018 + scorchPool.length * 0.0005, z);
        decal.rotation.y = Math.random() * Math.PI * 2;
        scene.add(decal);
        scorchPool.push(decal);
        if (scorchPool.length > MAX_SCORCH_DECALS) {
          const oldest = scorchPool.shift();
          if (oldest) {
            scene.remove(oldest);
            (oldest.material as THREE.Material).dispose();
          }
        }
      };

      const spawnFootstepDust = (x: number, z: number) => {
        if (dustPuffs.length > 42) return;
        const mat = new THREE.MeshBasicMaterial({
          color: '#b8a99a',
          transparent: true,
          opacity: 0.32,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(dustGeo, mat);
        mesh.position.set(
          x + (Math.random() - 0.5) * 0.22,
          0.14,
          z + (Math.random() - 0.5) * 0.22
        );
        scene.add(mesh);
        dustPuffs.push({
          mesh,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * 0.35,
            0.42,
            (Math.random() - 0.5) * 0.35
          ),
          life: 0.55,
          maxLife: 0.55,
          startScale: 0.42,
          endScale: 1.45,
          startOpacity: 0.32,
        });
      };

      const spawnBrickShatter = (worldPos: THREE.Vector3, includeCap: boolean) => {
        for (let i = 0; i < 10; i++) {
          const mesh = new THREE.Mesh(debrisGeo, brickDebrisMat);
          mesh.position.set(
            worldPos.x + (Math.random() - 0.5) * 1.2,
            worldPos.y + (Math.random() - 0.5) * 0.7,
            worldPos.z + (Math.random() - 0.5) * 0.5
          );
          mesh.scale.setScalar(0.65 + Math.random() * 0.75);
          mesh.castShadow = shadowsEnabled;
          scene.add(mesh);
          debrisList.push({
            mesh,
            vel: new THREE.Vector3(
              (Math.random() - 0.5) * 6.5,
              2.4 + Math.random() * 4.2,
              (Math.random() - 0.5) * 6.5
            ),
            rotVel: new THREE.Vector3(
              (Math.random() - 0.5) * 14,
              (Math.random() - 0.5) * 14,
              (Math.random() - 0.5) * 14
            ),
            life: 1.85,
            maxLife: 1.85,
          });
        }

        if (includeCap) {
          for (let c = 0; c < 3; c++) {
            const capChunk = new THREE.Mesh(debrisGeo, concreteDebrisMat);
            capChunk.position.set(
              worldPos.x + (c - 1) * 0.35,
              worldPos.y + 0.72,
              worldPos.z
            );
            capChunk.scale.set(1.1, 0.55, 1.15);
            scene.add(capChunk);
            debrisList.push({
              mesh: capChunk,
              vel: new THREE.Vector3(
                (Math.random() - 0.5) * 4.5,
                2.8 + Math.random() * 3.0,
                (Math.random() - 0.5) * 4.5
              ),
              rotVel: new THREE.Vector3(8, 6, 9),
              life: 1.9,
              maxLife: 1.9,
            });
          }
        }

        for (let d = 0; d < 7; d++) {
          const mat = new THREE.MeshBasicMaterial({
            color: d % 2 === 0 ? '#c2a692' : '#967c6a',
            transparent: true,
            opacity: 0.52,
            depthWrite: false,
          });
          const mesh = new THREE.Mesh(dustGeo, mat);
          mesh.position.set(
            worldPos.x + (Math.random() - 0.5) * 0.6,
            worldPos.y + (Math.random() - 0.5) * 0.4,
            worldPos.z + (Math.random() - 0.5) * 0.4
          );
          scene.add(mesh);
          dustPuffs.push({
            mesh,
            vel: new THREE.Vector3(
              (Math.random() - 0.5) * 1.4,
              0.7 + Math.random() * 1.2,
              (Math.random() - 0.5) * 1.4
            ),
            life: 1.1,
            maxLife: 1.1,
            startScale: 0.9,
            endScale: 3.4,
            startOpacity: 0.52,
          });
        }

        for (let s = 0; s < 10; s++) {
          const mat = new THREE.MeshBasicMaterial({
            color: s % 2 === 0 ? '#ffcf6e' : '#ff7b3b',
            transparent: true,
            opacity: 0.95,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          const mesh = new THREE.Mesh(sparkGeo, mat);
          mesh.position.copy(worldPos);
          const vel = new THREE.Vector3(
            (Math.random() - 0.5) * 9.5,
            1.6 + Math.random() * 5.2,
            (Math.random() - 0.5) * 9.5
          );
          mesh.lookAt(
            worldPos.x + vel.x,
            worldPos.y + vel.y,
            worldPos.z + vel.z
          );
          scene.add(mesh);
          sparkPool.push({ mesh, vel, life: 0.42, maxLife: 0.42 });
        }

        addScorchDecal(
          worldPos.x,
          worldPos.z + (worldPos.z > 0 ? -0.45 : 0.45)
        );
      };

      const spawnHitImpact = (worldPos: THREE.Vector3, isTeamAHit: boolean) => {
        for (let s = 0; s < 12; s++) {
          const mat = new THREE.MeshBasicMaterial({
            color: isTeamAHit ? '#22d3ee' : '#c084fc',
            transparent: true,
            opacity: 0.95,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          const mesh = new THREE.Mesh(sparkGeo, mat);
          mesh.position.copy(worldPos);
          const vel = new THREE.Vector3(
            (Math.random() - 0.5) * 8,
            1.2 + Math.random() * 4.5,
            (Math.random() - 0.5) * 8
          );
          mesh.lookAt(
            worldPos.x + vel.x,
            worldPos.y + vel.y,
            worldPos.z + vel.z
          );
          scene.add(mesh);
          sparkPool.push({ mesh, vel, life: 0.46, maxLife: 0.46 });
        }
      };

      const syncBricksVisibility = (state: Sniper3DMatchState) => {
        for (let row = 0; row < WALL_ROWS; row++) {
          for (let col = 0; col < WALL_COLS; col++) {
            const idx = row * WALL_COLS + col;
            const meshA = brickMeshById.get(`A-${row}-${col}`);
            if (meshA) {
              const pendingFlight = activeBullets.some(
                (b) => b.hitBrickId === `A-${row}-${col}`
              );
              if (!pendingFlight) {
                meshA.visible = Boolean(state.bricksA[idx]);
              }
            }
            const meshB = brickMeshById.get(`B-${row}-${col}`);
            if (meshB) {
              const pendingFlight = activeBullets.some(
                (b) => b.hitBrickId === `B-${row}-${col}`
              );
              if (!pendingFlight) {
                meshB.visible = Boolean(state.bricksB[idx]);
              }
            }
          }
        }
      };

      const getCrosshairTargetPoint = (
        shooter: Sniper3DSoldierState
      ): THREE.Vector3 => {
        const oppTeam: TeamId = shooter.team === 'A' ? 'B' : 'A';
        const oppWall = oppTeam === 'B' ? wallB : wallA;

        camera.updateMatrixWorld(true);
        raycaster.setFromCamera(_centerNdc, camera);

        const targets: THREE.Object3D[] = oppWall.brickMeshes.filter(
          (m) => m.visible
        );
        matchRef.current.soldiers.forEach((s) => {
          if (s.team === oppTeam && s.hp > 0) {
            const rig = soldierRigs.get(s.id);
            if (rig) {
              rig.root.updateMatrixWorld(true);
              targets.push(rig.hitboxMesh);
            }
          }
        });

        const hits = raycaster.intersectObjects(targets, false);
        if (hits.length > 0) {
          return hits[0].point.clone();
        }
        const groundHits = raycaster.intersectObject(arenaEnv.groundMesh, false);
        if (groundHits.length > 0) {
          return groundHits[0].point.clone();
        }
        return raycaster.ray.origin
          .clone()
          .addScaledVector(raycaster.ray.direction, 40);
      };

      actionsRef.current = {
        setJoystickInput: (x: number, y: number) => {
          joyX = x;
          joyY = y;
        },
        fireActiveAim: () => {
          const state = matchRef.current;
          if (state.phase !== 'AIM_SHOOT' || !canAimLocallyRef.current) return;
          const active = state.soldiers[state.turnIndex];
          if (!active || active.hp <= 0) return;
          const pt = getCrosshairTargetPoint(active);
          onRequestFireRef.current({ x: pt.x, y: pt.y, z: pt.z });
        },
      };

      // Keyboard WASD / Arrow / Spacebar handlers
      const onKeyDown = (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        keysDown.add(e.code);
        if (
          e.code === 'Space' &&
          matchRef.current.phase === 'AIM_SHOOT' &&
          canAimLocallyRef.current
        ) {
          e.preventDefault();
          actionsRef.current.fireActiveAim();
        }
      };
      const onKeyUp = (e: KeyboardEvent) => {
        keysDown.delete(e.code);
      };
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);

      const onPointerDown = (e: PointerEvent) => {
        const rect = renderer.domElement.getBoundingClientRect();
        const state = matchRef.current;

        if (state.phase === 'REPOSITION') {
          const normX = (e.clientX - rect.left) / Math.max(1, rect.width);
          if (normX >= 0.4 && lookPointerId === null) {
            lookPointerId = e.pointerId;
            lastPtrX = e.clientX;
            lastPtrY = e.clientY;
          }
          return;
        }

        if (
          state.phase === 'AIM_SHOOT' &&
          canAimLocallyRef.current &&
          lookPointerId === null
        ) {
          lookPointerId = e.pointerId;
          lastPtrX = e.clientX;
          lastPtrY = e.clientY;
        }
      };

      const onPointerMove = (e: PointerEvent) => {
        if (lookPointerId !== e.pointerId) return;
        const dx = e.clientX - lastPtrX;
        const dy = e.clientY - lastPtrY;
        lastPtrX = e.clientX;
        lastPtrY = e.clientY;

        const state = matchRef.current;
        if (state.phase === 'REPOSITION') {
          // 360-degree horizontal free-look around the player during Move & Hide
          targetChaseYaw -= dx * 0.0065;
        } else if (
          state.phase === 'AIM_SHOOT' &&
          canAimLocallyRef.current
        ) {
          const sens = zoomedRef.current ? 0.0014 : 0.0028;
          aimYaw = THREE.MathUtils.clamp(aimYaw - dx * sens, -0.82, 0.82);
          aimPitch = THREE.MathUtils.clamp(aimPitch - dy * sens, -0.22, 0.28);
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        if (lookPointerId === e.pointerId) {
          lookPointerId = null;
        }
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);

      const handleResize = () => {
        const w = Math.max(1, container.clientWidth || window.innerWidth);
        const h = Math.max(1, container.clientHeight || window.innerHeight);
        renderer.setPixelRatio(
          isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
        );
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      };
      window.addEventListener('resize', handleResize);
      window.addEventListener('orientationchange', handleResize);
      const resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      const clock = new THREE.Clock();
      let frameId = 0;
      let disposed = false;
      let telemetryAccumulator = 0;

      const computeColumnCover = (
        wall: typeof wallA,
        x: number
      ): boolean => {
        if (Math.abs(x) > (WALL_COLS * BRICK_WIDTH) / 2) return false;
        const col = THREE.MathUtils.clamp(
          Math.floor((x + (WALL_COLS * BRICK_WIDTH) / 2) / BRICK_WIDTH),
          0,
          WALL_COLS - 1
        );
        const bottomIntact =
          wall.brickRecords.find((b) => b.col === col && b.row === 0)?.intact ??
          false;
        const topIntact =
          wall.brickRecords.find((b) => b.col === col && b.row === 1)?.intact ??
          false;
        return bottomIntact && topIntact;
      };

      const isEnemyLineOfSightVisible = (
        enemy: Sniper3DSoldierState,
        oppWall: typeof wallA
      ): boolean => {
        if (enemy.hp <= 0) {
          return !computeColumnCover(oppWall, enemy.x);
        }
        const intactOpp = oppWall.brickMeshes.filter((m) => m.visible);
        if (intactOpp.length === 0) return true;

        const checkHeights = [0.75, 1.45];
        for (const hy of checkHeights) {
          _losTarget.set(enemy.x, hy, enemy.z);
          const dist = camera.position.distanceTo(_losTarget);
          _losDir.copy(_losTarget).sub(camera.position).normalize();
          losRaycaster.set(camera.position, _losDir);
          const hits = losRaycaster.intersectObjects(intactOpp, false);
          if (hits.length === 0 || hits[0].distance >= dist - 0.15) {
            return true;
          }
        }
        return false;
      };

      const emitTelemetry = (force = false) => {
        if (!force && telemetryAccumulator < 0.06) return;
        telemetryAccumulator = 0;

        const state = matchRef.current;
        const viewerTeam = localTeamRef.current;
        const oppTeam: TeamId = viewerTeam === 'A' ? 'B' : 'A';
        const ownWall = viewerTeam === 'A' ? wallA : wallB;
        const oppWall = viewerTeam === 'A' ? wallB : wallA;

        const localSoldier =
          (localUnitIdRef.current
            ? state.soldiers.find((s) => s.id === localUnitIdRef.current)
            : undefined) ||
          state.soldiers.find((s) => s.team === viewerTeam && s.hp > 0) ||
          state.soldiers.find((s) => s.team === viewerTeam) ||
          state.soldiers[0];

        const localX =
          localSoldier &&
          localSoldier.id === localUnitIdRef.current &&
          initializedLocalPos
            ? localPosX
            : localSoldier?.x ?? 0;
        const playerCovered = localSoldier
          ? computeColumnCover(ownWall, localX)
          : true;

        const colOrder =
          viewerTeam === 'B'
            ? Array.from({ length: WALL_COLS }, (_, i) => WALL_COLS - 1 - i)
            : Array.from({ length: WALL_COLS }, (_, i) => i);

        const ownWallCols = colOrder.map((col) => {
          const b0 = ownWall.brickRecords.find(
            (b) => b.col === col && b.row === 0
          )?.intact
            ? 1
            : 0;
          const b1 = ownWall.brickRecords.find(
            (b) => b.col === col && b.row === 1
          )?.intact
            ? 1
            : 0;
          return b0 + b1;
        });

        const enemyWallCols = colOrder.map((col) => {
          const b0 = oppWall.brickRecords.find(
            (b) => b.col === col && b.row === 0
          )?.intact
            ? 1
            : 0;
          const b1 = oppWall.brickRecords.find(
            (b) => b.col === col && b.row === 1
          )?.intact
            ? 1
            : 0;
          return b0 + b1;
        });

        const halfW = (WALL_COLS * BRICK_WIDTH) / 2;
        const mapX = (x: number) => {
          const raw = THREE.MathUtils.clamp(
            (x + halfW) / (halfW * 2),
            0.02,
            0.98
          );
          return viewerTeam === 'B' ? 1 - raw : raw;
        };

        const ownTeamPositions = state.soldiers
          .filter((s) => s.team === viewerTeam)
          .map((s) => {
            const pos = smoothPosMap.get(s.id);
            const sx =
              s.id === localUnitIdRef.current && initializedLocalPos
                ? localPosX
                : pos?.x ?? s.x;
            const sz =
              s.id === localUnitIdRef.current && initializedLocalPos
                ? localPosZ
                : pos?.z ?? s.z;
            const nz =
              viewerTeam === 'A'
                ? THREE.MathUtils.clamp(
                    (sz - PLAYER_ZONE_Z_MIN) /
                      (PLAYER_ZONE_Z_MAX - PLAYER_ZONE_Z_MIN),
                    0,
                    1
                  )
                : THREE.MathUtils.clamp(
                    (ENEMY_ZONE_Z_MAX - sz) /
                      (ENEMY_ZONE_Z_MAX - ENEMY_ZONE_Z_MIN),
                    0,
                    1
                  );
            return {
              id: s.id,
              nx: mapX(sx),
              nz,
              hp: s.hp,
              isLocal: s.id === localUnitIdRef.current,
            };
          });

        const revealedEnemies = state.soldiers
          .filter(
            (s) =>
              s.team === oppTeam && isEnemyLineOfSightVisible(s, oppWall)
          )
          .map((s) => {
            const pos = smoothPosMap.get(s.id);
            const sx = pos?.x ?? s.x;
            const sz = pos?.z ?? s.z;
            const nz =
              oppTeam === 'B'
                ? THREE.MathUtils.clamp(
                    (sz - ENEMY_ZONE_Z_MIN) /
                      (ENEMY_ZONE_Z_MAX - ENEMY_ZONE_Z_MIN),
                    0,
                    1
                  )
                : THREE.MathUtils.clamp(
                    (PLAYER_ZONE_Z_MAX - sz) /
                      (PLAYER_ZONE_Z_MAX - PLAYER_ZONE_Z_MIN),
                    0,
                    1
                  );
            return {
              id: s.id,
              nx: mapX(sx),
              nz,
              hp: s.hp,
            };
          });

        const shotMarks: Sniper3DRadarTelemetryMark[] = state.radarShotMarks
          .slice(-12)
          .map((m) => ({
            ...m,
            screenCol: viewerTeam === 'B' ? WALL_COLS - 1 - m.col : m.col,
            isEnemyWall: m.team === oppTeam,
          }));

        // Crosshair aim lock check
        let hasAimTarget = false;
        let aimingAtEnemyWall = false;
        if (state.phase === 'AIM_SHOOT' && canAimLocallyRef.current) {
          raycaster.setFromCamera(_centerNdc, camera);
          const targets: THREE.Object3D[] = oppWall.brickMeshes.filter(
            (m) => m.visible
          );
          state.soldiers.forEach((s) => {
            if (s.team === oppTeam && s.hp > 0) {
              const rig = soldierRigs.get(s.id);
              if (rig && rig.root.visible) {
                targets.push(rig.hitboxMesh);
              }
            }
          });
          const hits = raycaster.intersectObjects(targets, false);
          if (hits.length > 0) {
            aimingAtEnemyWall = true;
            hasAimTarget = hits.some(
              (h) => h.object.userData.kind === 'soldier'
            );
          }
        }

        onTelemetryRef.current({
          playerCovered,
          hasAimTarget,
          aimingAtEnemyWall,
          radar: {
            ownWallCols,
            enemyWallCols,
            ownTeamPositions,
            revealedEnemies,
            shotMarks,
          },
        });
      };

      const tick = () => {
        if (disposed) return;
        const rawDt = clock.getDelta();
        const dt = Math.min(rawDt, 0.08);
        const elapsed = clock.getElapsedTime();
        telemetryAccumulator += dt;

        const state = matchRef.current;
        const viewerTeam = localTeamRef.current;
        const myUnitId = localUnitIdRef.current;
        const canAim = canAimLocallyRef.current;

        // Sync local player coordinates on match start / phase entry
        if (myUnitId) {
          const myUnit = state.soldiers.find((s) => s.id === myUnitId);
          if (myUnit) {
            if (
              !initializedLocalPos ||
              (prevPhase !== 'REPOSITION' && state.phase === 'REPOSITION')
            ) {
              localPosX = myUnit.x;
              localPosZ = myUnit.z;
              initializedLocalPos = true;
            }
          }
        }

        // Handle phase transitions
        if (prevPhase !== state.phase) {
          if (state.phase === 'REPOSITION') {
            lastCountdownSecond = 5;
            chaseYaw = 0;
            targetChaseYaw = 0;
            wallSniper3DAudio.playPhaseTransition();
          } else if (state.phase === 'AIM_SHOOT') {
            _aimStartCamPos.copy(camera.position);
            _aimStartCamLook.copy(_camCurrentLook);
            aimStartFov = camera.fov;
            aimTransitionT = 0;
            aimYaw = 0;
            aimPitch = 0;
            wallSniper3DAudio.playPhaseTransition();
          } else if (state.phase === 'MATCH_OVER') {
            if (state.winnerTeam === viewerTeam) {
              wallSniper3DAudio.playVictory();
            } else {
              wallSniper3DAudio.playDefeat();
            }
          }
          prevPhase = state.phase;
        }

        // Smooth 0.4s zoom-in if AI takeover granted control mid-AIM_SHOOT
        if (!prevCanAim && canAim && state.phase === 'AIM_SHOOT') {
          _aimStartCamPos.copy(camera.position);
          _aimStartCamLook.copy(_camCurrentLook);
          aimStartFov = camera.fov;
          aimTransitionT = 0;
          aimYaw = 0;
          aimPitch = 0;
        }
        prevCanAim = canAim;

        // Detect authoritative shot event from Host
        if (
          state.lastShotEvent &&
          state.lastShotEvent.seq > lastProcessedShotSeq
        ) {
          const ev = state.lastShotEvent;
          lastProcessedShotSeq = ev.seq;

          const shooter = state.soldiers.find((s) => s.id === ev.shooterId);
          const shooterTeam: TeamId =
            shooter?.team ?? (ev.shooterId.startsWith('A') ? 'A' : 'B');
          const shooterRig = soldierRigs.get(ev.shooterId);
          const startPos = shooterRig
            ? (() => {
                shooterRig.muzzleAnchor.getWorldPosition(_v1);
                return _v1.clone();
              })()
            : new THREE.Vector3(ev.startPos.x, ev.startPos.y, ev.startPos.z);

          if (shooterTeam !== viewerTeam) {
            startPos.y = Math.max(startPos.y, 1.85);
          }

          const endPos = new THREE.Vector3(
            ev.endPos.x,
            ev.endPos.y,
            ev.endPos.z
          );
          wallSniper3DAudio.playGunshot();

          muzzleFlashMesh.position.copy(startPos);
          muzzleFlashMesh.scale.setScalar(1);
          muzzleFlashMesh.visible = true;
          muzzleFlashLight.position.copy(startPos);
          muzzleFlashLight.intensity = 10;
          muzzleFlashTimer = 0.095;
          if (shooterTeam === viewerTeam) {
            recoilPitch = 0.048;
            recoilBack = 0.22;
          }

          const tracerGroup = new THREE.Group();
          const coreGeo = new THREE.CylinderGeometry(0.025, 0.025, 1.45, 8);
          coreGeo.rotateX(Math.PI / 2);
          const coreMat = new THREE.MeshBasicMaterial({
            color: '#ffe596',
            transparent: true,
            opacity: 0.98,
            blending: THREE.AdditiveBlending,
          });
          tracerGroup.add(new THREE.Mesh(coreGeo, coreMat));

          const haloGeo = new THREE.CylinderGeometry(0.075, 0.075, 1.65, 8);
          haloGeo.rotateX(Math.PI / 2);
          const haloMat = new THREE.MeshBasicMaterial({
            color: shooterTeam === 'A' ? '#38bdf8' : '#c084fc',
            transparent: true,
            opacity: 0.48,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          tracerGroup.add(new THREE.Mesh(haloGeo, haloMat));

          tracerGroup.position.copy(startPos);
          tracerGroup.lookAt(endPos);
          scene.add(tracerGroup);

          const hitBrickMesh = ev.hitBrickId
            ? brickMeshById.get(ev.hitBrickId) ?? null
            : null;

          activeBullets.push({
            shooterId: ev.shooterId,
            shooterTeam,
            startPos,
            endPos,
            progress: 0,
            duration: ev.duration || 0.22,
            hitBrickId: ev.hitBrickId,
            hitBrickMesh,
            hitSoldierId: ev.hitSoldierId,
            hitSoldierNewHp: ev.hitSoldierNewHp,
            eliminated: ev.eliminated,
            tracerGroup,
          });
        }

        // Sync brick visibility cleanly with Host state
        syncBricksVisibility(state);

        arenaEnv.updateDust(dt);

        if (muzzleFlashTimer > 0) {
          muzzleFlashTimer = Math.max(0, muzzleFlashTimer - dt);
          if (muzzleFlashTimer <= 0) {
            muzzleFlashMesh.visible = false;
            muzzleFlashLight.intensity = 0;
          } else {
            const t = muzzleFlashTimer / 0.095;
            muzzleFlashMesh.scale.setScalar(0.5 + t * 1.1);
            muzzleFlashLight.intensity = 10 * t;
          }
        }
        recoilPitch = THREE.MathUtils.lerp(recoilPitch, 0, 0.15);
        recoilBack = THREE.MathUtils.lerp(recoilBack, 0, 0.15);

        // Update dust puffs
        for (let i = dustPuffs.length - 1; i >= 0; i--) {
          const p = dustPuffs[i];
          p.life -= dt;
          const t = Math.min(1, 1 - p.life / p.maxLife);
          p.mesh.position.addScaledVector(p.vel, dt);
          p.vel.multiplyScalar(0.95);
          p.mesh.scale.setScalar(
            THREE.MathUtils.lerp(p.startScale, p.endScale, t)
          );
          (p.mesh.material as THREE.MeshBasicMaterial).opacity =
            p.startOpacity * (1 - t);
          if (p.life <= 0) {
            scene.remove(p.mesh);
            (p.mesh.material as THREE.Material).dispose();
            dustPuffs.splice(i, 1);
          }
        }

        // Update spark particles
        for (let i = sparkPool.length - 1; i >= 0; i--) {
          const sp = sparkPool[i];
          sp.life -= dt;
          const t = Math.min(1, 1 - sp.life / sp.maxLife);
          sp.vel.y -= 12 * dt;
          sp.mesh.position.addScaledVector(sp.vel, dt);
          (sp.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - t;
          if (sp.life <= 0) {
            scene.remove(sp.mesh);
            (sp.mesh.material as THREE.Material).dispose();
            sparkPool.splice(i, 1);
          }
        }

        // Update falling brick debris
        for (let i = debrisList.length - 1; i >= 0; i--) {
          const d = debrisList[i];
          d.life -= dt;
          d.vel.y -= 16.5 * dt;
          d.mesh.position.addScaledVector(d.vel, dt);
          d.mesh.rotation.x += d.rotVel.x * dt;
          d.mesh.rotation.y += d.rotVel.y * dt;
          d.mesh.rotation.z += d.rotVel.z * dt;

          if (d.mesh.position.y < 0.08) {
            d.mesh.position.y = 0.08;
            d.vel.y = Math.abs(d.vel.y) * 0.32;
            d.vel.x *= 0.68;
            d.vel.z *= 0.68;
            d.rotVel.multiplyScalar(0.5);
          }
          if (d.life <= 0) {
            scene.remove(d.mesh);
            debrisList.splice(i, 1);
          }
        }

        // Update flying bullets
        for (let i = activeBullets.length - 1; i >= 0; i--) {
          const b = activeBullets[i];
          b.progress = Math.min(1, b.progress + dt / b.duration);
          b.tracerGroup.position.lerpVectors(b.startPos, b.endPos, b.progress);

          if (b.progress >= 1) {
            scene.remove(b.tracerGroup);
            b.tracerGroup.traverse((obj) => {
              if (obj instanceof THREE.Mesh) {
                obj.geometry.dispose();
                (obj.material as THREE.Material).dispose();
              }
            });

            if (b.hitBrickMesh) {
              b.hitBrickMesh.visible = false;
              b.hitBrickMesh.getWorldPosition(_v2);
              const hitRow = Number(b.hitBrickMesh.userData.row ?? 0);
              spawnBrickShatter(_v2, hitRow === 1);
              wallSniper3DAudio.playBrickShatter();
            }

            if (b.hitSoldierId) {
              const hitRig = soldierRigs.get(b.hitSoldierId);
              const hitUnit = state.soldiers.find(
                (s) => s.id === b.hitSoldierId
              );
              if (hitRig) {
                hitRig.knockbackAmount = 1.0;
                hitRig.hitFlashTimer = 0.42;
              }
              const markerPos = new THREE.Vector3(
                hitUnit?.x ?? b.endPos.x,
                1.75,
                hitUnit?.z ?? b.endPos.z
              );
              spawnHitImpact(markerPos, hitUnit?.team === 'A');

              if (b.eliminated) {
                wallSniper3DAudio.playElimination();
                worldHitMarkers.push({
                  id: nextMarkerId++,
                  worldPos: markerPos,
                  text: '☠️ ELIMINATED',
                  subtext: b.hitBrickMesh
                    ? '💥 DIRECT HIT! -1 HP'
                    : hitUnit?.shortTag,
                  tone: 'eliminated',
                  life: 1.45,
                });
              } else {
                wallSniper3DAudio.playDirectHit();
                worldHitMarkers.push({
                  id: nextMarkerId++,
                  worldPos: markerPos,
                  text: '💥 DIRECT HIT!',
                  subtext: b.hitBrickMesh ? 'BRICK PIERCED! -1 HP' : '-1 HP',
                  tone: 'hit',
                  life: 1.3,
                });
              }
            } else if (b.hitBrickMesh) {
              worldHitMarkers.push({
                id: nextMarkerId++,
                worldPos: b.endPos.clone().add(new THREE.Vector3(0, 0.45, 0)),
                text: '🧱 WALL BREACHED',
                tone: 'breach',
                life: 1.15,
              });
            } else {
              wallSniper3DAudio.playRicochet();
              addScorchDecal(b.endPos.x, b.endPos.z);
            }

            activeBullets.splice(i, 1);
            emitTelemetry(true);
          }
        }

        // Smooth 360-degree free-look yaw during move phase
        const yawAlpha = 1 - Math.pow(1 - 0.2, dt * 60);
        chaseYaw = THREE.MathUtils.lerp(
          chaseYaw,
          state.phase === 'REPOSITION' ? targetChaseYaw : 0,
          yawAlpha
        );

        // Local player movement during REPOSITION phase (aligned with chaseYaw heading)
        if (state.phase === 'REPOSITION') {
          const sec = Math.ceil(state.repositionRemainingMs / 1000);
          if (sec > 0 && sec < lastCountdownSecond && sec <= 3) {
            lastCountdownSecond = sec;
            wallSniper3DAudio.playCountdownTick();
          }

          if (myUnitId) {
            const mySoldier = state.soldiers.find((s) => s.id === myUnitId);
            if (mySoldier && mySoldier.hp > 0) {
              let inX = joyX;
              let inY = joyY;
              if (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) inX -= 1;
              if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) inX += 1;
              if (keysDown.has('KeyW') || keysDown.has('ArrowUp')) inY -= 1;
              if (keysDown.has('KeyS') || keysDown.has('ArrowDown')) inY += 1;

              const mag = Math.hypot(inX, inY);
              if (mag > 0.05) {
                const nx = mag > 1 ? inX / mag : inX;
                const ny = mag > 1 ? inY / mag : inY;
                const cosY = Math.cos(chaseYaw);
                const sinY = Math.sin(chaseYaw);

                // Camera-relative world movement for Team A (-Z forward) vs Team B (+Z forward)
                const worldMoveX =
                  viewerTeam === 'A'
                    ? nx * cosY + ny * sinY
                    : -nx * cosY - ny * sinY;
                const worldMoveZ =
                  viewerTeam === 'A'
                    ? -nx * sinY + ny * cosY
                    : nx * sinY - ny * cosY;

                const speed = 6.2;
                const zMin =
                  viewerTeam === 'A' ? PLAYER_ZONE_Z_MIN : ENEMY_ZONE_Z_MIN;
                const zMax =
                  viewerTeam === 'A' ? PLAYER_ZONE_Z_MAX : ENEMY_ZONE_Z_MAX;

                localPosX = THREE.MathUtils.clamp(
                  localPosX + worldMoveX * speed * dt,
                  -COVER_ZONE_HALF_X,
                  COVER_ZONE_HALF_X
                );
                localPosZ = THREE.MathUtils.clamp(
                  localPosZ + worldMoveZ * speed * dt,
                  zMin,
                  zMax
                );

                // Prevent overlapping living teammate
                const ally = state.soldiers.find(
                  (s) =>
                    s.team === viewerTeam && s.id !== myUnitId && s.hp > 0
                );
                if (ally) {
                  const allyPos = smoothPosMap.get(ally.id);
                  const ax = allyPos?.x ?? ally.x;
                  const az = allyPos?.z ?? ally.z;
                  const dx = localPosX - ax;
                  const dz = localPosZ - az;
                  const d = Math.hypot(dx, dz);
                  if (d > 0.001 && d < 1.1) {
                    const push = (1.1 - d) * 0.5;
                    localPosX = THREE.MathUtils.clamp(
                      localPosX + (dx / d) * push,
                      -COVER_ZONE_HALF_X,
                      COVER_ZONE_HALF_X
                    );
                    localPosZ = THREE.MathUtils.clamp(
                      localPosZ + (dz / d) * push,
                      zMin,
                      zMax
                    );
                  }
                }

                footstepAccum += dt;
                if (footstepAccum > 0.24) {
                  footstepAccum = 0;
                  spawnFootstepDust(localPosX, localPosZ);
                }
              }

              const now = performance.now();
              if (now - lastMoveEmitTime >= 66) {
                lastMoveEmitTime = now;
                onLocalMoveRef.current(
                  myUnitId,
                  localPosX,
                  localPosZ,
                  viewerTeam === 'A' ? Math.PI : 0
                );
              }
            }
          }
        }

        // Update Soldier Rigs + smooth network interpolation + Line-of-Sight Fog of War
        const activeIds = new Set(state.soldiers.map((s) => s.id));
        const oppWall = viewerTeam === 'A' ? wallB : wallA;
        const ownWall = viewerTeam === 'A' ? wallA : wallB;

        (['A1', 'A2', 'B1', 'B2'] as Sniper3DUnitId[]).forEach((id) => {
          const rig = soldierRigs.get(id)!;
          if (!activeIds.has(id)) {
            rig.root.visible = false;
          }
        });

        const activeShooter = state.soldiers[state.turnIndex];

        state.soldiers.forEach((s) => {
          const rig = soldierRigs.get(s.id)!;
          const override = positionsOverrideRef.current[s.id];
          const targetX = override ? override.x : s.x;
          const targetZ = override ? override.z : s.z;

          let curr = smoothPosMap.get(s.id);
          if (!curr) {
            curr = { x: targetX, z: targetZ };
            smoothPosMap.set(s.id, curr);
          }

          const isLocalControllable =
            s.id === myUnitId && state.phase === 'REPOSITION' && s.hp > 0;
          const prevX = rig.root.position.x;
          const prevZ = rig.root.position.z;

          if (isLocalControllable) {
            curr.x = localPosX;
            curr.z = localPosZ;
          } else {
            const interpAlpha = 1 - Math.exp(-16 * dt);
            curr.x = THREE.MathUtils.lerp(curr.x, targetX, interpAlpha);
            curr.z = THREE.MathUtils.lerp(curr.z, targetZ, interpAlpha);
          }

          const dxMoved = curr.x - prevX;
          const dzMoved = curr.z - prevZ;
          const speedMoved = Math.hypot(dxMoved, dzMoved) / Math.max(0.001, dt);

          rig.root.position.set(curr.x, 0, curr.z);
          rig.root.rotation.y = s.team === 'A' ? Math.PI : 0;

          // Strict Line-of-Sight Fog of War
          if (s.team !== viewerTeam) {
            rig.root.visible =
              state.phase === 'MATCH_OVER'
                ? true
                : isEnemyLineOfSightVisible(
                    { ...s, x: curr.x, z: curr.z },
                    oppWall
                  );
          } else {
            rig.root.visible = true;
          }

          // Ground cover ring beneath local soldier
          if (s.id === myUnitId) {
            const covered = computeColumnCover(ownWall, curr.x);
            rig.coverRingMesh.visible = s.hp > 0;
            if (covered) {
              rig.coverRingMaterial.color.setHex(
                viewerTeam === 'A' ? 0x22d3ee : 0xc084fc
              );
              rig.coverRingMaterial.opacity = 0.84;
            } else {
              rig.coverRingMaterial.color.setHex(0xf59e0b);
              rig.coverRingMaterial.opacity =
                0.65 + Math.sin(elapsed * 10) * 0.25;
            }
          } else {
            rig.coverRingMesh.visible = false;
          }

          if (s.hp <= 0) {
            rig.bodyPivot.rotation.x = THREE.MathUtils.damp(
              rig.bodyPivot.rotation.x,
              -Math.PI * 0.44,
              8,
              dt
            );
            rig.bodyPivot.position.y = THREE.MathUtils.damp(
              rig.bodyPivot.position.y,
              0.22,
              8,
              dt
            );
            rig.upperBodyGroup.rotation.set(0, 0, 0);
            rig.visorMaterial.emissiveIntensity = 0.05;
            return;
          }

          const isCurrentlyAiming =
            (state.phase === 'AIM_SHOOT' || state.phase === 'BULLET_FLIGHT') &&
            activeShooter?.id === s.id;
          const isMoving = speedMoved > 0.35;
          const targetCrouch = isCurrentlyAiming ? 0.0 : isMoving ? 0.14 : 0.42;
          rig.crouchFactor = THREE.MathUtils.damp(
            rig.crouchFactor,
            targetCrouch,
            10,
            dt
          );

          rig.knockbackAmount = THREE.MathUtils.damp(
            rig.knockbackAmount,
            0,
            9,
            dt
          );
          rig.bodyPivot.position.y = -rig.crouchFactor * 0.34;
          rig.bodyPivot.rotation.x = -rig.knockbackAmount * 0.38;

          if (rig.hitFlashTimer > 0) {
            rig.hitFlashTimer -= dt;
            rig.visorMaterial.emissive.setHex(0xf97316);
            rig.visorMaterial.emissiveIntensity = 2.6;
          } else {
            rig.visorMaterial.emissive.setHex(
              s.team === 'A' ? 0x22d3ee : 0xc084fc
            );
            rig.visorMaterial.emissiveIntensity = 1.45;
          }

          if (isMoving) {
            const prevSin = Math.sin(rig.stridePhase);
            rig.stridePhase += dt * 11.5;
            const nextSin = Math.sin(rig.stridePhase);
            if ((prevSin < 0 && nextSin >= 0) || (prevSin > 0 && nextSin <= 0)) {
              if (rig.root.visible && s.id !== myUnitId) {
                spawnFootstepDust(curr.x, curr.z);
              }
            }
            const swing = nextSin * 0.52;
            rig.leftLeg.rotation.x = swing;
            rig.rightLeg.rotation.x = -swing;
            rig.rifleGroup.rotation.z = Math.sin(rig.stridePhase * 2) * 0.045;

            const localVx =
              (dxMoved / Math.max(0.001, dt)) * (s.team === 'A' ? -1 : 1);
            rig.upperBodyGroup.rotation.x = THREE.MathUtils.damp(
              rig.upperBodyGroup.rotation.x,
              0.14,
              10,
              dt
            );
            rig.upperBodyGroup.rotation.z = THREE.MathUtils.damp(
              rig.upperBodyGroup.rotation.z,
              THREE.MathUtils.clamp(-localVx * 0.032, -0.14, 0.14),
              10,
              dt
            );
          } else {
            const tuckLeg = isCurrentlyAiming ? 0 : -0.22;
            rig.leftLeg.rotation.x = THREE.MathUtils.damp(
              rig.leftLeg.rotation.x,
              tuckLeg,
              10,
              dt
            );
            rig.rightLeg.rotation.x = THREE.MathUtils.damp(
              rig.rightLeg.rotation.x,
              -tuckLeg * 0.7,
              10,
              dt
            );
            rig.rifleGroup.rotation.z = THREE.MathUtils.damp(
              rig.rifleGroup.rotation.z,
              0,
              10,
              dt
            );
            rig.upperBodyGroup.rotation.x = THREE.MathUtils.damp(
              rig.upperBodyGroup.rotation.x,
              isCurrentlyAiming ? 0.0 : 0.12,
              10,
              dt
            );
            rig.upperBodyGroup.rotation.z = THREE.MathUtils.damp(
              rig.upperBodyGroup.rotation.z,
              0,
              10,
              dt
            );
          }
        });

        // Camera Choreography (Wide Move Chase + 360 Orbit, Elevated Zero-Block Sniper Aim, Auto-FOV)
        const anchorSoldier =
          (myUnitId
            ? state.soldiers.find((s) => s.id === myUnitId && s.hp > 0)
            : undefined) ||
          state.soldiers.find((s) => s.team === viewerTeam && s.hp > 0) ||
          state.soldiers.find((s) => s.team === viewerTeam) ||
          state.soldiers[0];

        const anchorPos = anchorSoldier
          ? smoothPosMap.get(anchorSoldier.id) ?? {
              x: anchorSoldier.x,
              z: anchorSoldier.z,
            }
          : { x: 0, z: viewerTeam === 'A' ? 12.8 : -12.8 };

        const portraitBoost =
          camera.aspect < 1
            ? THREE.MathUtils.clamp((1 - camera.aspect) * 26, 0, 18)
            : 0;
        let targetFov = 58 + portraitBoost;
        const zSign = viewerTeam === 'A' ? 1 : -1;
        const camAlpha = 1 - Math.pow(1 - 0.12, dt * 60);

        const active = state.soldiers[state.turnIndex];
        const isFriendlyTurn = Boolean(active && active.team === viewerTeam);
        const isLocalSniperTurn = Boolean(
          (state.phase === 'AIM_SHOOT' || state.phase === 'BULLET_FLIGHT') &&
            isFriendlyTurn &&
            (canAim || state.phase === 'BULLET_FLIGHT')
        );

        // Turn viewer's own top wall row translucent (opacity 0.25) during local sniper aim
        wallA.setTopRowTranslucent(viewerTeam === 'A' && isLocalSniperTurn);
        wallB.setTopRowTranslucent(viewerTeam === 'B' && isLocalSniperTurn);

        if (state.phase === 'REPOSITION') {
          const sinY = Math.sin(chaseYaw);
          const cosY = Math.cos(chaseYaw);
          if (viewerTeam === 'A') {
            _camTargetPos.set(
              THREE.MathUtils.clamp(anchorPos.x + 7.5 * sinY, -14.5, 14.5),
              5.2,
              THREE.MathUtils.clamp(anchorPos.z + 7.5 * cosY, 2.5, 24.5)
            );
            _camTargetLook.set(
              THREE.MathUtils.clamp(anchorPos.x - 6.0 * sinY, -14.5, 14.5),
              1.0,
              THREE.MathUtils.clamp(anchorPos.z - 6.0 * cosY, -14.0, 22.0)
            );
          } else {
            _camTargetPos.set(
              THREE.MathUtils.clamp(anchorPos.x - 7.5 * sinY, -14.5, 14.5),
              5.2,
              THREE.MathUtils.clamp(anchorPos.z - 7.5 * cosY, -24.5, -2.5)
            );
            _camTargetLook.set(
              THREE.MathUtils.clamp(anchorPos.x + 6.0 * sinY, -14.5, 14.5),
              1.0,
              THREE.MathUtils.clamp(anchorPos.z + 6.0 * cosY, -22.0, 14.0)
            );
          }
          targetFov = 58 + portraitBoost;
          camera.position.lerp(_camTargetPos, camAlpha);
          _camCurrentLook.lerp(_camTargetLook, camAlpha);
          camera.lookAt(_camCurrentLook);
        } else if (isLocalSniperTurn && active) {
          const activePos = smoothPosMap.get(active.id) ?? {
            x: active.x,
            z: active.z,
          };
          const oppWallZ = viewerTeam === 'A' ? ENEMY_WALL_Z : PLAYER_WALL_Z;
          const shoulderX = THREE.MathUtils.clamp(
            activePos.x + (viewerTeam === 'A' ? 0.34 : -0.34),
            -COVER_ZONE_HALF_X,
            COVER_ZONE_HALF_X
          );
          const shoulderY = 3.6;
          const shoulderZ =
            viewerTeam === 'A'
              ? THREE.MathUtils.clamp(
                  activePos.z - 0.8,
                  PLAYER_WALL_Z + 0.95,
                  PLAYER_ZONE_Z_MAX
                ) + recoilBack
              : THREE.MathUtils.clamp(
                  activePos.z + 0.8,
                  ENEMY_ZONE_Z_MIN,
                  ENEMY_WALL_Z - 0.95
                ) - recoilBack;

          const basePitch = Math.atan2(
            1.35 - shoulderY,
            Math.abs(shoulderZ - oppWallZ)
          );
          const swayScale = zoomedRef.current ? 0.0022 : 0.0034;
          const swayYaw = Math.cos(elapsed * 1.15) * swayScale;
          const swayPitch = Math.sin(elapsed * 1.65) * swayScale;

          const yaw = aimYaw + swayYaw;
          const pitch = basePitch + aimPitch + swayPitch + recoilPitch;
          const lookDist = Math.max(12, Math.abs(shoulderZ - oppWallZ));

          _camTargetPos.set(shoulderX, shoulderY, shoulderZ);
          if (viewerTeam === 'A') {
            _camTargetLook.set(
              shoulderX - Math.sin(yaw) * Math.cos(pitch) * lookDist,
              shoulderY + Math.sin(pitch) * lookDist,
              shoulderZ - Math.cos(yaw) * Math.cos(pitch) * lookDist
            );
          } else {
            _camTargetLook.set(
              shoulderX + Math.sin(yaw) * Math.cos(pitch) * lookDist,
              shoulderY + Math.sin(pitch) * lookDist,
              shoulderZ + Math.cos(yaw) * Math.cos(pitch) * lookDist
            );
          }

          targetFov = zoomedRef.current
            ? 28 + portraitBoost * 0.45
            : 54 + portraitBoost;

          if (aimTransitionT < 1) {
            aimTransitionT = Math.min(1, aimTransitionT + dt / 0.4);
            const ease =
              aimTransitionT * aimTransitionT * (3 - 2 * aimTransitionT);
            camera.position.lerpVectors(_aimStartCamPos, _camTargetPos, ease);
            _camCurrentLook.lerpVectors(
              _aimStartCamLook,
              _camTargetLook,
              ease
            );
            camera.fov = THREE.MathUtils.lerp(aimStartFov, targetFov, ease);
            camera.updateProjectionMatrix();
          } else {
            const sniperAlpha = 1 - Math.exp(-14 * dt);
            camera.position.lerp(_camTargetPos, sniperAlpha);
            _camCurrentLook.lerp(_camTargetLook, sniperAlpha);
          }
          camera.lookAt(_camCurrentLook);
        } else if (
          state.phase === 'AIM_SHOOT' ||
          state.phase === 'BULLET_FLIGHT'
        ) {
          // Watching teammate or enemy aim
          _camTargetPos.set(
            THREE.MathUtils.clamp(anchorPos.x * 0.45, -8, 8),
            6.2,
            18.5 * zSign
          );
          _camTargetLook.set(
            0,
            1.35,
            (viewerTeam === 'A' ? ENEMY_WALL_Z : PLAYER_WALL_Z) * 0.45
          );
          targetFov = 58 + portraitBoost;
          camera.position.lerp(_camTargetPos, camAlpha);
          _camCurrentLook.lerp(_camTargetLook, camAlpha);
          camera.lookAt(_camCurrentLook);
        } else {
          // MATCH_OVER wide overview
          _camTargetPos.set(
            Math.sin(elapsed * 0.35) * 6,
            8.2,
            19.5 * zSign
          );
          _camTargetLook.set(0, 1.2, 0);
          targetFov = 54 + portraitBoost;
          const alpha = 1 - Math.exp(-5 * dt);
          camera.position.lerp(_camTargetPos, alpha);
          _camCurrentLook.lerp(_camTargetLook, alpha);
          camera.lookAt(_camCurrentLook);
        }

        if (
          Math.abs(camera.fov - targetFov) > 0.05 &&
          !(state.phase === 'AIM_SHOOT' && aimTransitionT < 1)
        ) {
          camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 7, dt);
          camera.updateProjectionMatrix();
        }

        // Project floating 3D hit-markers to 2D screen coords
        const w = container.clientWidth || 1;
        const h = container.clientHeight || 1;
        const projectedMarkers: ProjectedHitMarker[] = [];
        for (let i = worldHitMarkers.length - 1; i >= 0; i--) {
          const m = worldHitMarkers[i];
          m.life -= dt;
          m.worldPos.y += dt * 0.65;
          if (m.life <= 0) {
            worldHitMarkers.splice(i, 1);
            continue;
          }
          _v3.copy(m.worldPos).project(camera);
          if (_v3.z < 1) {
            projectedMarkers.push({
              id: m.id,
              screenX: ((_v3.x + 1) / 2) * w,
              screenY: (-(_v3.y - 1) / 2) * h,
              text: m.text,
              subtext: m.subtext,
              tone: m.tone,
            });
          }
        }
        onHitMarkersRef.current(projectedMarkers);

        emitTelemetry(false);
        renderer.render(scene, camera);

        if (isSoftwareGl) {
          frameId = window.setTimeout(tick, 16);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      emitTelemetry(true);
      if (isSoftwareGl) {
        tick();
      } else {
        frameId = requestAnimationFrame(tick);
      }

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver.disconnect();
        window.removeEventListener('resize', handleResize);
        window.removeEventListener('orientationchange', handleResize);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
        renderer.domElement.removeEventListener(
          'webglcontextlost',
          handleContextLost
        );
        renderer.domElement.removeEventListener(
          'webglcontextrestored',
          handleContextRestored
        );

        activeBullets.forEach((b) => {
          scene.remove(b.tracerGroup);
          b.tracerGroup.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              obj.geometry.dispose();
              (obj.material as THREE.Material).dispose();
            }
          });
        });

        scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
            obj.geometry?.dispose();
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => m.dispose());
            } else {
              obj.material?.dispose();
            }
          }
        });

        envRT.dispose();
        scene.environment = null;
        debrisGeo.dispose();
        brickDebrisMat.dispose();
        concreteDebrisMat.dispose();
        dustGeo.dispose();
        sparkGeo.dispose();
        scorchGeo.dispose();
        textures.dispose();
        renderer.dispose();
        if (renderer.domElement.parentElement === container) {
          container.removeChild(renderer.domElement);
        }
      };
    }, []);

    return (
      <div className="relative h-full w-full overflow-hidden bg-[#20263a]">
        <div ref={mountRef} className="absolute inset-0" />
        {webglLost && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/95 p-6 text-center">
            <div className="max-w-sm rounded-xl border border-cyan-500/40 bg-slate-900 p-5">
              <p className="font-display text-lg font-bold text-white">
                3D Graphics Context Paused
              </p>
              <p className="mt-1 text-sm text-slate-300">
                WebGL context was interrupted by your device. Switch tabs or tap
                Retry to restore.
              </p>
            </div>
          </div>
        )}
      </div>
    );
  }
);

WallSniper3DCanvas.displayName = 'WallSniper3DCanvas';
