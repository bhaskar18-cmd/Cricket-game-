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
  tracerMesh: THREE.Mesh;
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
}

// Pre-allocated math helpers outside animation loop (zero GC)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _camCurrentLook = new THREE.Vector3(0, 1.2, 0);
const _ndc = new THREE.Vector2();
const _losDir = new THREE.Vector3();
const _losTarget = new THREE.Vector3();
const _aimStartCamPos = new THREE.Vector3();
const _aimStartCamLook = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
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
      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
      );
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x090d16);
      scene.fog = new THREE.FogExp2(0x090d16, 0.017);

      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envTexture = pmremGenerator.fromScene(
        new RoomEnvironment(),
        0.04
      ).texture;
      scene.environment = envTexture;
      pmremGenerator.dispose();

      const camera = new THREE.PerspectiveCamera(
        54,
        (container.clientWidth || 1) / (container.clientHeight || 1),
        0.1,
        120
      );
      const initialZDir = localTeamRef.current === 'B' ? -1 : 1;
      camera.position.set(0, 4.4, 15.5 * initialZDir);
      _camCurrentLook.set(0, 1.2, -1.5 * initialZDir);
      camera.lookAt(_camCurrentLook);

      // 3-Point Tactical Arena Lighting Rig
      const hemiLight = new THREE.HemisphereLight(0x7dd3fc, 0x1e1b2e, 0.8);
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight(0xffe6c7, 2.15);
      keyLight.position.set(14, 22, 12);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.width = 2048;
      keyLight.shadow.mapSize.height = 2048;
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 65;
      keyLight.shadow.camera.left = -18;
      keyLight.shadow.camera.right = 18;
      keyLight.shadow.camera.top = 18;
      keyLight.shadow.camera.bottom = -18;
      keyLight.shadow.bias = -0.0004;
      keyLight.shadow.normalBias = 0.02;
      scene.add(keyLight);

      const cyanLaneLight = new THREE.PointLight(0x22d3ee, 2.2, 26, 1.4);
      cyanLaneLight.position.set(0, 4.5, 10.5);
      scene.add(cyanLaneLight);

      const purpleLaneLight = new THREE.PointLight(0xc084fc, 2.2, 26, 1.4);
      purpleLaneLight.position.set(0, 4.5, -10.5);
      scene.add(purpleLaneLight);

      const textures = createProceduralTextures(renderer);
      const arenaEnv = createArenaEnvironment(textures);
      scene.add(arenaEnv.group);

      const wallA = createBrickWall('A', PLAYER_WALL_Z, textures);
      const wallB = createBrickWall('B', ENEMY_WALL_Z, textures);
      scene.add(wallA.group);
      scene.add(wallB.group);

      // Build quick lookup from engine brickId ("A-0-3") -> mesh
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
        const rig = createSoldierRig(id, team);
        rig.root.visible = false;
        scene.add(rig.root);
        soldierRigs.set(id, rig);
      });

      // 3D Sniper Laser Beam & Crosshair Dot
      const laserGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, -1),
      ]);
      const laserMat = new THREE.LineBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.9,
      });
      const laserLine = new THREE.Line(laserGeo, laserMat);
      laserLine.visible = false;
      laserLine.frustumCulled = false;
      scene.add(laserLine);

      const reticleGroup = new THREE.Group();
      const reticleDotMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
      const reticleDot = new THREE.Mesh(
        new THREE.SphereGeometry(0.09, 10, 10),
        reticleDotMat
      );
      const reticleRingMat = new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      });
      const reticleRing = new THREE.Mesh(
        new THREE.RingGeometry(0.16, 0.23, 24),
        reticleRingMat
      );
      reticleGroup.add(reticleDot, reticleRing);
      reticleGroup.visible = false;
      scene.add(reticleGroup);

      const muzzleFlashLight = new THREE.PointLight(0xfef08a, 0, 9);
      scene.add(muzzleFlashLight);
      let muzzleFlashTimer = 0;

      const debrisList: DebrisChunk[] = [];
      const debrisGeo = new THREE.BoxGeometry(0.32, 0.2, 0.24);
      const debrisMat = new THREE.MeshStandardMaterial({
        map: textures.brickMap,
        roughness: 0.86,
        metalness: 0.04,
        color: 0xb4533c,
      });
      const activeBullets: ActiveBullet[] = [];
      const worldHitMarkers: ActiveHitMarkerWorld[] = [];
      const dustPuffs: DustPuff[] = [];
      const footstepGeo = new THREE.SphereGeometry(0.14, 6, 6);
      const footstepMat = new THREE.MeshBasicMaterial({
        color: 0x94a3b8,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      });

      // Local smooth movement & sync tracking
      let localPosX = 0;
      let localPosZ = 10.2;
      let initializedLocalPos = false;
      const smoothPosMap = new Map<Sniper3DUnitId, { x: number; z: number }>();
      let lastMoveEmitTime = 0;
      let prevPhase = matchRef.current.phase;
      let prevCanAim = canAimLocallyRef.current;
      let lastProcessedShotSeq = matchRef.current.lastShotEvent?.seq ?? 0;
      let lastCountdownSecond = 5;
      let nextMarkerId = 1;
      let recoilAmount = 0;

      // Camera orbit + 0.4s aim transition state
      let chaseYaw = 0;
      let actualChaseYaw = 0;
      let aimTransitionT = 1;
      let aimStartFov = 54;
      let orbitPointerId: number | null = null;
      let lastOrbitX = 0;

      // Input state (joystick + WASD + drag-to-aim)
      const keysDown = new Set<string>();
      let joyX = 0;
      let joyY = 0;
      let aimWorldX = 0;
      let aimWorldY = 1.15;
      let activeDragPointerId: number | null = null;
      let lastDragX = 0;
      let lastDragY = 0;
      let dragMovedDist = 0;

      const raycaster = new THREE.Raycaster();
      const losRaycaster = new THREE.Raycaster();

      const spawnFootstepDust = (x: number, z: number) => {
        if (dustPuffs.length > 40) return;
        const mesh = new THREE.Mesh(footstepGeo, footstepMat);
        mesh.position.set(
          x + (Math.random() - 0.5) * 0.25,
          0.07,
          z + (Math.random() - 0.5) * 0.25
        );
        mesh.scale.setScalar(0.6 + Math.random() * 0.45);
        scene.add(mesh);
        dustPuffs.push({
          mesh,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * 0.45,
            0.35 + Math.random() * 0.25,
            (Math.random() - 0.5) * 0.45
          ),
          life: 0.45,
          maxLife: 0.45,
        });
      };

      const spawnBrickDebris = (worldPos: THREE.Vector3) => {
        for (let i = 0; i < 10; i++) {
          const mesh = new THREE.Mesh(debrisGeo, debrisMat);
          mesh.position.set(
            worldPos.x + (Math.random() - 0.5) * 0.9,
            worldPos.y + (Math.random() - 0.5) * 0.45,
            worldPos.z + (Math.random() - 0.5) * 0.35
          );
          mesh.scale.setScalar(0.65 + Math.random() * 0.65);
          mesh.castShadow = !isSoftwareGl;
          scene.add(mesh);

          debrisList.push({
            mesh,
            vel: new THREE.Vector3(
              (Math.random() - 0.5) * 6.5,
              2.2 + Math.random() * 4.2,
              (Math.random() - 0.5) * 5.2
            ),
            rotVel: new THREE.Vector3(
              (Math.random() - 0.5) * 12,
              (Math.random() - 0.5) * 12,
              (Math.random() - 0.5) * 12
            ),
            life: 2.2,
            maxLife: 2.2,
          });
        }
      };

      const syncBricksVisibility = (state: Sniper3DMatchState) => {
        for (let row = 0; row < WALL_ROWS; row++) {
          for (let col = 0; col < WALL_COLS; col++) {
            const idx = row * WALL_COLS + col;
            const meshA = brickMeshById.get(`A-${row}-${col}`);
            if (meshA) {
              // Keep brick hidden while an incoming bullet is mid-flight toward it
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

      const getHumanAimPoint = (shooter: Sniper3DSoldierState): THREE.Vector3 => {
        const oppTeam: TeamId = shooter.team === 'A' ? 'B' : 'A';
        const oppWallZ = oppTeam === 'B' ? ENEMY_WALL_Z : PLAYER_WALL_Z;
        const oppWall = oppTeam === 'B' ? wallB : wallA;

        const target = new THREE.Vector3(aimWorldX, aimWorldY, oppWallZ);
        const rig = soldierRigs.get(shooter.id)!;
        rig.muzzleAnchor.getWorldPosition(_v1);
        const dir = target.clone().sub(_v1).normalize();
        raycaster.set(_v1, dir);

        const intactOpp = oppWall.brickMeshes.filter((m) => m.visible);
        const brickHits = raycaster.intersectObjects(intactOpp, false);
        if (brickHits.length > 0) {
          return brickHits[0].point.clone();
        }
        const enemyTargets = matchRef.current.soldiers
          .filter((s) => s.team === oppTeam && s.hp > 0)
          .map((s) => soldierRigs.get(s.id)!.hitboxMesh);
        const soldierHits = raycaster.intersectObjects(enemyTargets, false);
        if (soldierHits.length > 0) {
          return soldierHits[0].point.clone();
        }
        return target;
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
          const pt = getHumanAimPoint(active);
          onRequestFireRef.current({ x: pt.x, y: pt.y, z: pt.z });
        },
      };

      // Keyboard WASD / Arrow / Spacebar handlers
      const onKeyDown = (e: KeyboardEvent) => {
        // Skip shortcuts if user is typing in chat input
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

      const maxOrbitYaw = THREE.MathUtils.degToRad(55);

      const onPointerDown = (e: PointerEvent) => {
        const rect = renderer.domElement.getBoundingClientRect();
        const state = matchRef.current;

        if (state.phase === 'REPOSITION') {
          if (e.clientX >= rect.left + rect.width * 0.36) {
            orbitPointerId = e.pointerId;
            lastOrbitX = e.clientX;
          }
          return;
        }

        if (state.phase !== 'AIM_SHOOT' || !canAimLocallyRef.current) return;
        activeDragPointerId = e.pointerId;
        lastDragX = e.clientX;
        lastDragY = e.clientY;
        dragMovedDist = 0;
      };

      const onPointerMove = (e: PointerEvent) => {
        const state = matchRef.current;
        if (orbitPointerId === e.pointerId && state.phase === 'REPOSITION') {
          const dx = e.clientX - lastOrbitX;
          lastOrbitX = e.clientX;
          const width = container.clientWidth || 800;
          chaseYaw = THREE.MathUtils.clamp(
            chaseYaw - (dx / width) * Math.PI * 1.15,
            -maxOrbitYaw,
            maxOrbitYaw
          );
          return;
        }

        if (
          activeDragPointerId !== e.pointerId ||
          state.phase !== 'AIM_SHOOT' ||
          !canAimLocallyRef.current
        ) {
          return;
        }
        const dx = e.clientX - lastDragX;
        const dy = e.clientY - lastDragY;
        lastDragX = e.clientX;
        lastDragY = e.clientY;
        dragMovedDist += Math.hypot(dx, dy);

        const width = container.clientWidth || 800;
        const height = container.clientHeight || 600;
        const active = state.soldiers[state.turnIndex];
        const xSign = active?.team === 'B' ? -1 : 1;

        aimWorldX = THREE.MathUtils.clamp(
          aimWorldX + (dx / width) * 18 * xSign,
          -11.2,
          11.2
        );
        aimWorldY = THREE.MathUtils.clamp(
          aimWorldY - (dy / height) * 5.2,
          0.3,
          2.15
        );
      };

      const onPointerUp = (e: PointerEvent) => {
        if (orbitPointerId === e.pointerId) {
          orbitPointerId = null;
        }
        if (activeDragPointerId !== e.pointerId) return;
        activeDragPointerId = null;

        const state = matchRef.current;
        if (
          dragMovedDist < 8 &&
          state.phase === 'AIM_SHOOT' &&
          canAimLocallyRef.current
        ) {
          const active = state.soldiers[state.turnIndex];
          const oppWall = active?.team === 'B' ? wallA : wallB;
          const rect = renderer.domElement.getBoundingClientRect();
          _ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          _ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(_ndc, camera);
          const intact = oppWall.brickMeshes.filter((m) => m.visible);
          const hits = raycaster.intersectObjects(intact, false);
          if (hits.length > 0) {
            aimWorldX = THREE.MathUtils.clamp(hits[0].point.x, -11.2, 11.2);
            aimWorldY = THREE.MathUtils.clamp(hits[0].point.y, 0.3, 2.15);
          }
        }
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);

      const handleResize = () => {
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        camera.aspect = w / Math.max(1, h);
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      const resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      const clock = new THREE.Clock();
      let frameId = 0;
      let disposed = false;
      let telemetryAccumulator = 0;

      const computeColumnCover = (wall: typeof wallA, x: number): boolean => {
        if (Math.abs(x) > (WALL_COLS * BRICK_WIDTH) / 2) return false;
        const col = THREE.MathUtils.clamp(
          Math.round(x / BRICK_WIDTH + (WALL_COLS - 1) / 2),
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

        const checkHeights = [0.68, 1.16];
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
          localSoldier && localSoldier.id === localUnitIdRef.current && initializedLocalPos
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
          const b0 = ownWall.brickRecords.find((b) => b.col === col && b.row === 0)?.intact ? 1 : 0;
          const b1 = ownWall.brickRecords.find((b) => b.col === col && b.row === 1)?.intact ? 1 : 0;
          return b0 + b1;
        });

        const enemyWallCols = colOrder.map((col) => {
          const b0 = oppWall.brickRecords.find((b) => b.col === col && b.row === 0)?.intact ? 1 : 0;
          const b1 = oppWall.brickRecords.find((b) => b.col === col && b.row === 1)?.intact ? 1 : 0;
          return b0 + b1;
        });

        const halfW = (WALL_COLS * BRICK_WIDTH) / 2;
        const mapX = (x: number) => {
          const raw = THREE.MathUtils.clamp((x + halfW) / (halfW * 2), 0.02, 0.98);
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
                    (sz - PLAYER_ZONE_Z_MIN) / (PLAYER_ZONE_Z_MAX - PLAYER_ZONE_Z_MIN),
                    0,
                    1
                  )
                : THREE.MathUtils.clamp(
                    (ENEMY_ZONE_Z_MAX - sz) / (ENEMY_ZONE_Z_MAX - ENEMY_ZONE_Z_MIN),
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
          .filter((s) => s.team === oppTeam && isEnemyLineOfSightVisible(s, oppWall))
          .map((s) => {
            const pos = smoothPosMap.get(s.id);
            const sx = pos?.x ?? s.x;
            const sz = pos?.z ?? s.z;
            // Normalized distance away from opposing wall toward enemy backline (0 = back, 1 = near wall)
            const nz =
              oppTeam === 'B'
                ? THREE.MathUtils.clamp(
                    (sz - ENEMY_ZONE_Z_MIN) / (ENEMY_ZONE_Z_MAX - ENEMY_ZONE_Z_MIN),
                    0,
                    1
                  )
                : THREE.MathUtils.clamp(
                    (PLAYER_ZONE_Z_MAX - sz) / (PLAYER_ZONE_Z_MAX - PLAYER_ZONE_Z_MIN),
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

        onTelemetryRef.current({
          playerCovered,
          hasAimTarget: reticleGroup.visible,
          radar: {
            ownWallCols,
            enemyWallCols,
            ownTeamPositions,
            revealedEnemies,
            shotMarks,
          },
        });
      };

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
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

        // Initialize or re-sync local coordinates on match start / phase entry
        if (myUnitId) {
          const myUnit = state.soldiers.find((s) => s.id === myUnitId);
          if (myUnit) {
            if (!initializedLocalPos || (prevPhase !== 'REPOSITION' && state.phase === 'REPOSITION')) {
              localPosX = myUnit.x;
              localPosZ = myUnit.z;
              initializedLocalPos = true;
            }
          }
        }

        // Handle phase transitions for sound & smooth 0.4s sniper transition
        if (prevPhase !== state.phase) {
          if (state.phase === 'REPOSITION') {
            lastCountdownSecond = 5;
            chaseYaw = 0;
            wallSniper3DAudio.playPhaseTransition();
          } else if (state.phase === 'AIM_SHOOT') {
            _aimStartCamPos.copy(camera.position);
            _aimStartCamLook.copy(_camCurrentLook);
            aimStartFov = camera.fov;
            aimTransitionT = 0;
            const active = state.soldiers[state.turnIndex];
            if (active) {
              aimWorldX = THREE.MathUtils.clamp(active.x * 0.45, -8.5, 8.5);
              aimWorldY = 1.15;
            }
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

        // If AI takeover just granted aim control mid-AIM_SHOOT, play smooth 0.4s zoom-in
        if (!prevCanAim && canAim && state.phase === 'AIM_SHOOT') {
          _aimStartCamPos.copy(camera.position);
          _aimStartCamLook.copy(_camCurrentLook);
          aimStartFov = camera.fov;
          aimTransitionT = 0;
          const active = state.soldiers[state.turnIndex];
          if (active) {
            aimWorldX = THREE.MathUtils.clamp(active.x * 0.45, -8.5, 8.5);
            aimWorldY = 1.15;
          }
        }
        prevCanAim = canAim;

        // Detect new authoritative shot event from Host
        if (state.lastShotEvent && state.lastShotEvent.seq > lastProcessedShotSeq) {
          const ev = state.lastShotEvent;
          lastProcessedShotSeq = ev.seq;

          const shooter = state.soldiers.find((s) => s.id === ev.shooterId);
          const shooterTeam: TeamId = shooter?.team ?? (ev.shooterId.startsWith('A') ? 'A' : 'B');
          const shooterRig = soldierRigs.get(ev.shooterId);
          const startPos = shooterRig
            ? (() => {
                shooterRig.muzzleAnchor.getWorldPosition(_v1);
                return _v1.clone();
              })()
            : new THREE.Vector3(ev.startPos.x, ev.startPos.y, ev.startPos.z);

          if (shooterTeam !== viewerTeam) {
            startPos.y = Math.max(startPos.y, 1.9);
          }

          const endPos = new THREE.Vector3(ev.endPos.x, ev.endPos.y, ev.endPos.z);
          wallSniper3DAudio.playGunshot();

          muzzleFlashLight.position.copy(startPos);
          muzzleFlashLight.intensity = 6;
          muzzleFlashTimer = 0.09;
          if (shooterTeam === viewerTeam) {
            recoilAmount = 1.0;
          }

          const tracerGeo = new THREE.CylinderGeometry(0.032, 0.032, 1.35, 6);
          tracerGeo.rotateX(Math.PI / 2);
          const tracerMat = new THREE.MeshBasicMaterial({
            color: shooterTeam === 'A' ? 0x22d3ee : 0xe879f9,
          });
          const tracerMesh = new THREE.Mesh(tracerGeo, tracerMat);
          tracerMesh.position.copy(startPos);
          tracerMesh.lookAt(endPos);
          scene.add(tracerMesh);

          const hitBrickMesh = ev.hitBrickId ? brickMeshById.get(ev.hitBrickId) ?? null : null;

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
            tracerMesh,
          });
        }

        // Sync brick visibility cleanly with Host state
        syncBricksVisibility(state);

        arenaEnv.updateDust(dt);

        if (muzzleFlashTimer > 0) {
          muzzleFlashTimer -= dt;
          if (muzzleFlashTimer <= 0) {
            muzzleFlashLight.intensity = 0;
          }
        }
        recoilAmount = THREE.MathUtils.damp(recoilAmount, 0, 12, dt);

        // Update footstep dust puffs
        for (let i = dustPuffs.length - 1; i >= 0; i--) {
          const p = dustPuffs[i];
          p.life -= dt;
          p.mesh.position.addScaledVector(p.vel, dt);
          const s = Math.max(0.01, (p.life / p.maxLife) * 1.15);
          p.mesh.scale.setScalar(s);
          if (p.life <= 0) {
            scene.remove(p.mesh);
            dustPuffs.splice(i, 1);
          }
        }

        // Update falling brick debris
        for (let i = debrisList.length - 1; i >= 0; i--) {
          const d = debrisList[i];
          d.life -= dt;
          d.vel.y -= 18 * dt;
          d.mesh.position.addScaledVector(d.vel, dt);
          d.mesh.rotation.x += d.rotVel.x * dt;
          d.mesh.rotation.y += d.rotVel.y * dt;
          d.mesh.rotation.z += d.rotVel.z * dt;

          if (d.mesh.position.y < 0.1) {
            d.mesh.position.y = 0.1;
            d.vel.y = Math.abs(d.vel.y) * 0.28;
            d.vel.x *= 0.65;
            d.vel.z *= 0.65;
            d.rotVel.multiplyScalar(0.5);
          }
          if (d.life < 0.45) {
            d.mesh.scale.setScalar(Math.max(0.01, (d.life / 0.45) * 0.8));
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
          b.tracerMesh.position.lerpVectors(b.startPos, b.endPos, b.progress);

          if (b.progress >= 1) {
            scene.remove(b.tracerMesh);
            b.tracerMesh.geometry.dispose();
            (b.tracerMesh.material as THREE.Material).dispose();

            if (b.hitBrickMesh) {
              b.hitBrickMesh.visible = false;
              b.hitBrickMesh.getWorldPosition(_v2);
              spawnBrickDebris(_v2);
              wallSniper3DAudio.playBrickShatter();
            }

            if (b.hitSoldierId) {
              const hitRig = soldierRigs.get(b.hitSoldierId);
              const hitUnit = state.soldiers.find((s) => s.id === b.hitSoldierId);
              if (hitRig) {
                hitRig.knockbackAmount = 1.0;
                hitRig.hitFlashTimer = 0.4;
              }
              const markerPos = new THREE.Vector3(
                hitUnit?.x ?? b.endPos.x,
                1.75,
                hitUnit?.z ?? b.endPos.z
              );
              if (b.eliminated) {
                wallSniper3DAudio.playElimination();
                worldHitMarkers.push({
                  id: nextMarkerId++,
                  worldPos: markerPos,
                  text: '☠️ ELIMINATED',
                  subtext: hitUnit?.shortTag,
                  tone: 'eliminated',
                  life: 1.5,
                });
              } else {
                wallSniper3DAudio.playDirectHit();
                worldHitMarkers.push({
                  id: nextMarkerId++,
                  worldPos: markerPos,
                  text: '💥 DIRECT HIT!',
                  subtext: '-1 HP',
                  tone: 'hit',
                  life: 1.35,
                });
              }
            } else if (b.hitBrickMesh) {
              worldHitMarkers.push({
                id: nextMarkerId++,
                worldPos: b.endPos.clone().add(new THREE.Vector3(0, 0.35, 0)),
                text: '🧱 WALL BREACHED',
                tone: 'breach',
                life: 1.15,
              });
            }

            activeBullets.splice(i, 1);
            emitTelemetry(true);
          }
        }

        // Smooth free-look yaw during move phase
        actualChaseYaw = THREE.MathUtils.damp(
          actualChaseYaw,
          state.phase === 'REPOSITION' ? chaseYaw : 0,
          9,
          dt
        );

        // Local player movement during REPOSITION phase (camera-relative)
        if (state.phase === 'REPOSITION') {
          const sec = Math.ceil(state.repositionRemainingMs / 1000);
          if (sec > 0 && sec < lastCountdownSecond && sec <= 3) {
            lastCountdownSecond = sec;
            wallSniper3DAudio.playCountdownTick();
          }

          if (myUnitId) {
            const mySoldier = state.soldiers.find((s) => s.id === myUnitId);
            if (mySoldier && mySoldier.hp > 0) {
              let inputX = joyX;
              let inputY = joyY;
              if (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) inputX -= 1;
              if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) inputX += 1;
              if (keysDown.has('KeyW') || keysDown.has('ArrowUp')) inputY -= 1;
              if (keysDown.has('KeyS') || keysDown.has('ArrowDown')) inputY += 1;

              const mag = Math.hypot(inputX, inputY);
              if (mag > 1) {
                inputX /= mag;
                inputY /= mag;
              }

              // Mirror forward/right vectors for Team B (camera faces +Z) vs Team A (camera faces -Z)
              const fwdX =
                viewerTeam === 'A'
                  ? -Math.sin(actualChaseYaw)
                  : Math.sin(actualChaseYaw);
              const fwdZ =
                viewerTeam === 'A'
                  ? -Math.cos(actualChaseYaw)
                  : Math.cos(actualChaseYaw);
              const rightX =
                viewerTeam === 'A'
                  ? Math.cos(actualChaseYaw)
                  : -Math.cos(actualChaseYaw);
              const rightZ =
                viewerTeam === 'A'
                  ? -Math.sin(actualChaseYaw)
                  : Math.sin(actualChaseYaw);

              const moveX = inputX * rightX + -inputY * fwdX;
              const moveZ = inputX * rightZ + -inputY * fwdZ;

              const speed = 5.8;
              const zMin =
                viewerTeam === 'A' ? PLAYER_ZONE_Z_MIN : ENEMY_ZONE_Z_MIN;
              const zMax =
                viewerTeam === 'A' ? PLAYER_ZONE_Z_MAX : ENEMY_ZONE_Z_MAX;

              localPosX = THREE.MathUtils.clamp(
                localPosX + moveX * speed * dt,
                -COVER_ZONE_HALF_X,
                COVER_ZONE_HALF_X
              );
              localPosZ = THREE.MathUtils.clamp(
                localPosZ + moveZ * speed * dt,
                zMin,
                zMax
              );

              // Avoid overlapping living teammate
              const ally = state.soldiers.find(
                (s) => s.team === viewerTeam && s.id !== myUnitId && s.hp > 0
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

        // Update Soldier 3D Animation Rigs + smooth network interpolation + FoW
        const activeIds = new Set(state.soldiers.map((s) => s.id));
        const oppWall = viewerTeam === 'A' ? wallB : wallA;
        const ownWall = viewerTeam === 'A' ? wallA : wallB;

        (['A1', 'A2', 'B1', 'B2'] as Sniper3DUnitId[]).forEach((id) => {
          const rig = soldierRigs.get(id)!;
          if (!activeIds.has(id)) {
            rig.root.visible = false;
            return;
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

          // Strict Line-of-Sight Fog of War: hide opposing team behind intact bricks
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

          // Ground cover ring beneath local soldier (or active team anchor)
          if (s.id === myUnitId) {
            const covered = computeColumnCover(ownWall, curr.x);
            rig.coverRingMesh.visible = s.hp > 0;
            if (covered) {
              rig.coverRingMaterial.color.setHex(0x22d3ee);
              rig.coverRingMaterial.opacity = 0.82;
            } else {
              rig.coverRingMaterial.color.setHex(0xf97316);
              rig.coverRingMaterial.opacity = 0.65 + Math.sin(elapsed * 10) * 0.28;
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
            rig.visorMaterial.emissiveIntensity = 1.35;
          }

          if (isMoving) {
            const prevSin = Math.sin(rig.stridePhase);
            rig.stridePhase += dt * 11.5;
            const nextSin = Math.sin(rig.stridePhase);
            if ((prevSin < 0 && nextSin >= 0) || (prevSin > 0 && nextSin <= 0)) {
              if (rig.root.visible) {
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
              0.16,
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

        // Update 3D Laser Crosshair when local human is aiming
        const showHumanLaser =
          state.phase === 'AIM_SHOOT' &&
          canAim &&
          activeShooter &&
          activeShooter.hp > 0;

        if (showHumanLaser) {
          const rig = soldierRigs.get(activeShooter.id)!;
          rig.muzzleAnchor.getWorldPosition(_v1);
          const aimHit = getHumanAimPoint(activeShooter);
          const laserColor = activeShooter.team === 'A' ? 0x22d3ee : 0xc084fc;
          laserMat.color.setHex(laserColor);
          reticleDotMat.color.setHex(laserColor);
          reticleRingMat.color.setHex(laserColor);

          const posAttr = laserGeo.getAttribute(
            'position'
          ) as THREE.BufferAttribute;
          posAttr.setXYZ(0, _v1.x, _v1.y, _v1.z);
          posAttr.setXYZ(1, aimHit.x, aimHit.y, aimHit.z);
          posAttr.needsUpdate = true;

          laserLine.visible = true;
          reticleGroup.visible = true;
          const nOff = activeShooter.team === 'A' ? 0.08 : -0.08;
          reticleGroup.position.copy(aimHit).add(new THREE.Vector3(0, 0, nOff));
          reticleGroup.lookAt(camera.position);
          reticleRing.scale.setScalar(1 + Math.sin(elapsed * 8) * 0.1);
        } else {
          laserLine.visible = false;
          reticleGroup.visible = false;
        }

        // Camera Choreography (Perspective matches viewerTeam 'A' or 'B')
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
          : { x: 0, z: viewerTeam === 'A' ? 10.2 : -10.2 };

        let targetFov = 54;
        const zSign = viewerTeam === 'A' ? 1 : -1;

        if (state.phase === 'REPOSITION') {
          if (viewerTeam === 'A') {
            const offsetX = 6.5 * Math.sin(actualChaseYaw);
            const offsetZ = 6.5 * Math.cos(actualChaseYaw);
            _camTargetPos.set(
              THREE.MathUtils.clamp(anchorPos.x + offsetX, -12.2, 12.2),
              4.2,
              THREE.MathUtils.clamp(
                anchorPos.z + offsetZ,
                PLAYER_WALL_Z + 1.4,
                20.5
              )
            );
            _camTargetLook.set(
              THREE.MathUtils.clamp(
                anchorPos.x - Math.sin(actualChaseYaw) * 10.5,
                -13,
                13
              ),
              1.25,
              THREE.MathUtils.clamp(
                anchorPos.z - Math.cos(actualChaseYaw) * 11.5,
                -12,
                6
              )
            );
          } else {
            const offsetX = -6.5 * Math.sin(actualChaseYaw);
            const offsetZ = -6.5 * Math.cos(actualChaseYaw);
            _camTargetPos.set(
              THREE.MathUtils.clamp(anchorPos.x + offsetX, -12.2, 12.2),
              4.2,
              THREE.MathUtils.clamp(
                anchorPos.z + offsetZ,
                -20.5,
                ENEMY_WALL_Z - 1.4
              )
            );
            _camTargetLook.set(
              THREE.MathUtils.clamp(
                anchorPos.x + Math.sin(actualChaseYaw) * 10.5,
                -13,
                13
              ),
              1.25,
              THREE.MathUtils.clamp(
                anchorPos.z + Math.cos(actualChaseYaw) * 11.5,
                -6,
                12
              )
            );
          }
          targetFov = 58;

          const chaseAlpha = 1 - Math.pow(1 - 0.12, dt * 60);
          camera.position.lerp(_camTargetPos, chaseAlpha);
          _camCurrentLook.lerp(_camTargetLook, chaseAlpha);
          camera.lookAt(_camCurrentLook);
        } else if (
          state.phase === 'AIM_SHOOT' ||
          state.phase === 'BULLET_FLIGHT'
        ) {
          const active = state.soldiers[state.turnIndex];
          const isFriendlyTurn = active && active.team === viewerTeam;
          const activePos = active
            ? smoothPosMap.get(active.id) ?? { x: active.x, z: active.z }
            : anchorPos;

          if (
            isFriendlyTurn &&
            (canAim || state.phase === 'BULLET_FLIGHT')
          ) {
            const oppWallZ = viewerTeam === 'A' ? ENEMY_WALL_Z : PLAYER_WALL_Z;
            const shoulderX = viewerTeam === 'A' ? 0.44 : -0.44;
            const camZ =
              viewerTeam === 'A'
                ? Math.min(activePos.z + 0.9, 10.1) + recoilAmount * 0.25
                : Math.max(activePos.z - 0.9, -10.1) - recoilAmount * 0.25;

            _camTargetPos.set(
              THREE.MathUtils.clamp(activePos.x + shoulderX, -12.0, 12.0),
              2.38 + recoilAmount * 0.16,
              camZ
            );
            _camTargetLook.set(
              aimWorldX * 0.72,
              aimWorldY + recoilAmount * 0.28,
              oppWallZ
            );
            targetFov = 42;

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
          } else {
            _camTargetPos.set(
              THREE.MathUtils.clamp(anchorPos.x * 0.45 + 1.8 * zSign, -12.0, 12.0),
              4.1,
              15.6 * zSign
            );
            _camTargetLook.set(0, 1.15, -1.5 * zSign);
            targetFov = 54;
            const alpha = 1 - Math.pow(1 - 0.12, dt * 60);
            camera.position.lerp(_camTargetPos, alpha);
            _camCurrentLook.lerp(_camTargetLook, alpha);
            camera.lookAt(_camCurrentLook);
          }
        } else {
          _camTargetPos.set(
            Math.sin(elapsed * 0.35) * 6,
            4.8,
            14.5 * zSign
          );
          _camTargetLook.set(0, 1.0, 0);
          targetFov = 50;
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
          afterDraw(tick);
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
          scene.remove(b.tracerMesh);
          b.tracerMesh.geometry.dispose();
          (b.tracerMesh.material as THREE.Material).dispose();
        });

        scene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh || (obj as THREE.Points).isPoints) {
            const renderable = obj as THREE.Mesh | THREE.Points;
            renderable.geometry.dispose();
            if (Array.isArray(renderable.material)) {
              renderable.material.forEach((m) => m.dispose());
            } else {
              renderable.material.dispose();
            }
          }
        });
        envTexture.dispose();
        scene.environment = null;
        debrisGeo.dispose();
        debrisMat.dispose();
        footstepGeo.dispose();
        footstepMat.dispose();
        laserGeo.dispose();
        laserMat.dispose();
        reticleDotMat.dispose();
        reticleRingMat.dispose();
        textures.dispose();
        renderer.dispose();
        if (renderer.domElement.parentElement === container) {
          container.removeChild(renderer.domElement);
        }
      };
    }, []);

    return (
      <div className="relative h-full w-full overflow-hidden bg-[#090d16]">
        <div ref={mountRef} className="absolute inset-0" />
        {webglLost && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/95 p-6 text-center">
            <div className="max-w-sm rounded-xl border border-cyan-500/40 bg-slate-900 p-5">
              <p className="font-display text-lg font-bold text-white">
                3D Graphics Context Paused
              </p>
              <p className="mt-1 text-sm text-slate-300">
                WebGL context was interrupted by your device. Switch tabs or tap Retry to restore.
              </p>
            </div>
          </div>
        )}
      </div>
    );
  }
);

WallSniper3DCanvas.displayName = 'WallSniper3DCanvas';
