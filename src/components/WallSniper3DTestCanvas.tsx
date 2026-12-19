import React, { useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  TestBrickRecord,
  TestHudSnapshot,
  TestMode,
  TestPhase,
  TestProjectedHitMarker,
  TestRadarShotMark,
  TestSoldierState,
  TestTeamId,
  TestUnitId,
} from '../types/ws3dTest';
import { ws3dTestAudio } from '../utils/ws3dTestAudio';
import {
  BRICK_D,
  BRICK_H,
  BRICK_W,
  BULLET_SPEED_MPS,
  LANE_X_LIMIT,
  MOVE_SPEED_MPS,
  PARTNER_TAKEOVER_WINDOW_MS,
  REPOSITION_DURATION_MS,
  TEAM_A_Z_MAX,
  TEAM_A_Z_MIN,
  TEAM_B_Z_MAX,
  TEAM_B_Z_MIN,
  WALL_COLS,
  WALL_SPAN_X,
  WALL_Z_A,
  WALL_Z_B,
  chooseAiAimTarget,
  chooseAiRepositionTarget,
  clamp,
  computeEnemyVisibility,
  createInitialTestBricks,
  createInitialTestUnits,
  getBrickWorldCenter,
  getColumnIndexFromX,
  getNextTurnUnitId,
  isPositionCoveredByWall,
} from '../utils/ws3dTestEngine';
import {
  type TestBrickVisual,
  type TestSoldierRig,
  buildTestSoldierRig,
  buildTestWalls,
  buildTestYardProps,
  createDuskSkyDome,
} from '../utils/ws3dTestModels';
import { createTestTextures } from '../utils/ws3dTestTextures';

export interface WallSniper3DTestHandle {
  startMatch: (mode: TestMode) => void;
  setJoystick: (x: number, y: number) => void;
  fireLocalShot: () => void;
  takeOverPartnerShot: () => void;
  setZoomed: (zoomed: boolean) => void;
}

interface WallSniper3DTestCanvasProps {
  zoomed: boolean;
  onHudUpdate: (snapshot: TestHudSnapshot) => void;
  onHitMarker: (marker: TestProjectedHitMarker) => void;
}

interface ActiveTracer {
  group: THREE.Group;
  start: THREE.Vector3;
  end: THREE.Vector3;
  elapsed: number;
  duration: number;
  onArrive: () => void;
}

interface DebrisChunk {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  age: number;
  maxAge: number;
}

interface DustPuff {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  startOpacity: number;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
}

const MAX_SCORCH_DECALS = 24;

function detectSoftwareWebGL(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const rendererStr = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|Software|Mesa OffScreen/i.test(rendererStr);
  } catch {
    return false;
  }
}

export const WallSniper3DTestCanvas = React.forwardRef<
  WallSniper3DTestHandle,
  WallSniper3DTestCanvasProps
>(({ zoomed, onHudUpdate, onHitMarker }, ref) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const zoomedRef = useRef(zoomed);
  zoomedRef.current = zoomed;

  const callbacksRef = useRef({ onHudUpdate, onHitMarker });
  callbacksRef.current = { onHudUpdate, onHitMarker };

  const joystickRef = useRef({ x: 0, y: 0 });
  const keysRef = useRef<Record<string, boolean>>({});

  // Game controller state ref accessed inside render loop
  const simRef = useRef<{
    mode: TestMode;
    phase: TestPhase;
    roundNumber: number;
    repositionMs: number;
    activeShooterId: TestUnitId;
    pendingShooterId: TestUnitId;
    partnerCountdownMs: number;
    partnerTakeoverActive: boolean;
    partnerPlayerControlled: boolean;
    aiAimThinkMs: number;
    postShotDelayMs: number;
    units: TestSoldierState[];
    bricks: TestBrickRecord[];
    shotMarks: TestRadarShotMark[];
    winner: TestTeamId | null;
    bannerText: string;
    bannerTone: 'cyan' | 'crimson' | 'amber';
    chaseYaw: number;
    targetChaseYaw: number;
    aimYaw: number;
    aimPitch: number;
    aimBlend: number; // 0 = chase, 1 = over-the-shoulder aim
    recoilPitch: number;
    recoilBack: number;
    muzzleFlashAge: number;
    footstepAccumA1: number;
    footstepAccumOther: Record<string, number>;
    knockbackTimer: Record<string, number>;
    prevPos: Record<string, { x: number; z: number }>;
    markerSeq: number;
    startMatchFn?: (mode: TestMode) => void;
    fireLocalFn?: () => void;
    takeOverPartnerFn?: () => void;
  }>({
    mode: '2v2',
    phase: 'SETUP',
    roundNumber: 1,
    repositionMs: REPOSITION_DURATION_MS,
    activeShooterId: 'A1',
    pendingShooterId: 'A1',
    partnerCountdownMs: 0,
    partnerTakeoverActive: false,
    partnerPlayerControlled: false,
    aiAimThinkMs: 0,
    postShotDelayMs: 0,
    units: createInitialTestUnits('2v2'),
    bricks: createInitialTestBricks(),
    shotMarks: [],
    winner: null,
    bannerText: 'CHOOSE MODE TO DEPLOY',
    bannerTone: 'cyan',
    chaseYaw: 0,
    targetChaseYaw: 0,
    aimYaw: 0,
    aimPitch: 0,
    aimBlend: 0,
    recoilPitch: 0,
    recoilBack: 0,
    muzzleFlashAge: 0,
    footstepAccumA1: 0,
    footstepAccumOther: {},
    knockbackTimer: {},
    prevPos: {},
    markerSeq: 1,
  });

  useImperativeHandle(ref, () => ({
    startMatch: (mode: TestMode) => {
      simRef.current.startMatchFn?.(mode);
    },
    setJoystick: (x: number, y: number) => {
      joystickRef.current.x = x;
      joystickRef.current.y = y;
    },
    fireLocalShot: () => {
      simRef.current.fireLocalFn?.();
    },
    takeOverPartnerShot: () => {
      simRef.current.takeOverPartnerFn?.();
    },
    setZoomed: (z: boolean) => {
      zoomedRef.current = z;
    },
  }));

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // ----------------------------------------------------------------
    // 1. Renderer & Software-WebGL Guard
    // ----------------------------------------------------------------
    const probeCanvas = document.createElement('canvas');
    const probeGl =
      probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    const isSoftwareGl = probeGl ? detectSoftwareWebGL(probeGl) : false;
    const shadowsEnabled = !isSoftwareGl;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = shadowsEnabled;
    if (shadowsEnabled) {
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    // ----------------------------------------------------------------
    // 2. Scene, Dusk Fog, Sky Dome, RoomEnvironment & Lights
    // ----------------------------------------------------------------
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
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.25,
      160
    );
    camera.position.set(0, 6.4, 21.5);

    // Cool twilight sky fill + warm dusty ground bounce
    const hemiLight = new THREE.HemisphereLight('#7898d4', '#402c22', 0.88);
    scene.add(hemiLight);

    // Low-angle warm dusk sunlight casting soft shadows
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
    }
    scene.add(sunLight);

    // Cool tactical rim light from foreground sky
    const rimLight = new THREE.DirectionalLight('#668cd4', 0.65);
    rimLight.position.set(16, 10, 22);
    scene.add(rimLight);

    // Yard floodlight accent point lights
    const lampLight1 = new THREE.PointLight('#ffb168', 5.0, 20, 1.7);
    lampLight1.position.set(-13.2, 5.5, 10.0);
    scene.add(lampLight1);

    const lampLight2 = new THREE.PointLight('#ffb168', 5.0, 20, 1.7);
    lampLight2.position.set(13.2, 5.5, -10.0);
    scene.add(lampLight2);

    // Muzzle flash dynamic point light (hidden until fire)
    const muzzlePointLight = new THREE.PointLight('#ffd27a', 0, 10, 1.8);
    scene.add(muzzlePointLight);

    // ----------------------------------------------------------------
    // 3. Procedural PBR Textures, Ground, Walls, Props & Dust Motes
    // ----------------------------------------------------------------
    const textures = createTestTextures(renderer.capabilities.getMaxAnisotropy());

    const groundMat = new THREE.MeshStandardMaterial({
      map: textures.groundMap,
      bumpMap: textures.groundBump,
      bumpScale: 0.032,
      roughnessMap: textures.groundRoughness,
      roughness: 0.92,
      metalness: 0.05,
    });
    const groundGeo = new THREE.PlaneGeometry(54, 54);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.receiveShadow = shadowsEnabled;
    groundMesh.userData = { hitKind: 'ground' };
    scene.add(groundMesh);

    const { wallGroup, brickVisuals, setOwnTopWallTranslucent } = buildTestWalls(
      textures,
      shadowsEnabled
    );
    scene.add(wallGroup);

    const brickMap = new Map<string, TestBrickVisual>();
    brickVisuals.forEach((bv) => brickMap.set(bv.id, bv));

    const yardProps = buildTestYardProps(textures, shadowsEnabled);
    scene.add(yardProps);

    // Ambient floating dusk dust particles
    const dustCount = 140;
    const dustPositions = new Float32Array(dustCount * 3);
    const dustPhases = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i++) {
      dustPositions[i * 3] = (Math.random() - 0.5) * 30;
      dustPositions[i * 3 + 1] = 0.4 + Math.random() * 4.8;
      dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 34;
      dustPhases[i] = Math.random() * Math.PI * 2;
    }
    const dustPointsGeo = new THREE.BufferGeometry();
    dustPointsGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(dustPositions, 3)
    );
    const dustPointsMat = new THREE.PointsMaterial({
      color: '#ffcf9c',
      size: 0.075,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const dustPoints = new THREE.Points(dustPointsGeo, dustPointsMat);
    scene.add(dustPoints);

    // ----------------------------------------------------------------
    // 4. Soldier Rigs Pool ('A1', 'A2', 'B1', 'B2')
    // ----------------------------------------------------------------
    const soldierRigs = new Map<TestUnitId, TestSoldierRig>();
    (
      [
        ['A1', 'A'],
        ['A2', 'A'],
        ['B1', 'B'],
        ['B2', 'B'],
      ] as [TestUnitId, TestTeamId][]
    ).forEach(([uid, team]) => {
      const rig = buildTestSoldierRig(uid, team, shadowsEnabled);
      scene.add(rig.root);
      soldierRigs.set(uid, rig);
    });

    // ----------------------------------------------------------------
    // 5. Particle Pools (Tracer, Muzzle Flash, Debris, Dust, Sparks, Scorches)
    // ----------------------------------------------------------------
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

    const activeTracers: ActiveTracer[] = [];
    const debrisPool: DebrisChunk[] = [];
    const dustPool: DustPuff[] = [];
    const sparkPool: SparkParticle[] = [];
    const scorchPool: THREE.Mesh[] = [];

    const chunkGeo = new THREE.BoxGeometry(0.24, 0.16, 0.18);
    const brickDebrisMat = new THREE.MeshStandardMaterial({
      map: textures.brickMap,
      roughness: 0.9,
    });
    const concreteDebrisMat = new THREE.MeshStandardMaterial({
      map: textures.concreteMap,
      roughness: 0.92,
    });
    const dustPuffGeo = new THREE.SphereGeometry(0.26, 10, 8);
    const sparkGeo = new THREE.BoxGeometry(0.05, 0.05, 0.22);
    const scorchGeo = new THREE.PlaneGeometry(1.15, 1.15);
    scorchGeo.rotateX(-Math.PI / 2);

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
      const mat = new THREE.MeshBasicMaterial({
        color: '#b8a99a',
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(dustPuffGeo, mat);
      mesh.position.set(x + (Math.random() - 0.5) * 0.2, 0.14, z + (Math.random() - 0.5) * 0.2);
      scene.add(mesh);
      dustPool.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.35, 0.45, (Math.random() - 0.5) * 0.35),
        age: 0,
        maxAge: 0.55,
        startScale: 0.42,
        endScale: 1.45,
        startOpacity: 0.32,
      });
    };

    const spawnBrickShatter = (pos: THREE.Vector3, includeCap: boolean) => {
      // Tumbling 3D brick chunks
      const count = 10;
      for (let i = 0; i < count; i++) {
        const mesh = new THREE.Mesh(chunkGeo, brickDebrisMat);
        mesh.position.set(
          pos.x + (Math.random() - 0.5) * (BRICK_W * 0.7),
          pos.y + (Math.random() - 0.5) * (BRICK_H * 0.6),
          pos.z + (Math.random() - 0.5) * BRICK_D
        );
        mesh.scale.setScalar(0.65 + Math.random() * 0.75);
        mesh.castShadow = shadowsEnabled;
        scene.add(mesh);
        debrisPool.push({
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
          age: 0,
          maxAge: 1.85,
        });
      }

      if (includeCap) {
        for (let c = 0; c < 3; c++) {
          const capChunk = new THREE.Mesh(chunkGeo, concreteDebrisMat);
          capChunk.position.set(
            pos.x + (c - 1) * 0.35,
            pos.y + BRICK_H * 0.5 + 0.05,
            pos.z
          );
          capChunk.scale.set(1.1, 0.55, 1.15);
          scene.add(capChunk);
          debrisPool.push({
            mesh: capChunk,
            vel: new THREE.Vector3(
              (Math.random() - 0.5) * 4.5,
              2.8 + Math.random() * 3.0,
              (Math.random() - 0.5) * 4.5
            ),
            rotVel: new THREE.Vector3(8, 6, 9),
            age: 0,
            maxAge: 1.9,
          });
        }
      }

      // Expanding warm dusk dust cloud
      for (let d = 0; d < 7; d++) {
        const mat = new THREE.MeshBasicMaterial({
          color: d % 2 === 0 ? '#c2a692' : '#967c6a',
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(dustPuffGeo, mat);
        mesh.position.set(
          pos.x + (Math.random() - 0.5) * 0.6,
          pos.y + (Math.random() - 0.5) * 0.4,
          pos.z + (Math.random() - 0.5) * 0.4
        );
        scene.add(mesh);
        dustPool.push({
          mesh,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * 1.4,
            0.7 + Math.random() * 1.2,
            (Math.random() - 0.5) * 1.4
          ),
          age: 0,
          maxAge: 1.1,
          startScale: 0.9,
          endScale: 3.4,
          startOpacity: 0.52,
        });
      }

      // Spark burst
      for (let s = 0; s < 10; s++) {
        const mat = new THREE.MeshBasicMaterial({
          color: s % 2 === 0 ? '#ffcf6e' : '#ff7b3b',
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(sparkGeo, mat);
        mesh.position.copy(pos);
        const vel = new THREE.Vector3(
          (Math.random() - 0.5) * 9.5,
          1.6 + Math.random() * 5.2,
          (Math.random() - 0.5) * 9.5
        );
        mesh.lookAt(pos.x + vel.x, pos.y + vel.y, pos.z + vel.z);
        scene.add(mesh);
        sparkPool.push({ mesh, vel, age: 0, maxAge: 0.42 });
      }

      addScorchDecal(pos.x, pos.z + (pos.z > 0 ? -0.45 : 0.45));
    };

    const spawnHitImpact = (pos: THREE.Vector3, isTeamAHit: boolean) => {
      for (let s = 0; s < 12; s++) {
        const mat = new THREE.MeshBasicMaterial({
          color: isTeamAHit ? '#22d3ee' : '#ff6b4a',
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(sparkGeo, mat);
        mesh.position.copy(pos);
        const vel = new THREE.Vector3(
          (Math.random() - 0.5) * 8,
          1.2 + Math.random() * 4.5,
          (Math.random() - 0.5) * 8
        );
        mesh.lookAt(pos.x + vel.x, pos.y + vel.y, pos.z + vel.z);
        scene.add(mesh);
        sparkPool.push({ mesh, vel, age: 0, maxAge: 0.46 });
      }
    };

    // ----------------------------------------------------------------
    // 6. Helper Math Pre-Allocations (Zero Per-Frame GC)
    // ----------------------------------------------------------------
    const raycaster = new THREE.Raycaster();
    const tmpVecA = new THREE.Vector3();
    const tmpVecB = new THREE.Vector3();
    const tmpVecC = new THREE.Vector3();
    const tmpDesiredCam = new THREE.Vector3();
    const tmpDesiredLook = new THREE.Vector3();
    const currentLookTarget = new THREE.Vector3(0, 1.2, 0);
    const centerNDC = new THREE.Vector2(0, 0);

    const projectToScreen = (worldPos: THREE.Vector3): { x: number; y: number } => {
      tmpVecC.copy(worldPos).project(camera);
      const w = container.clientWidth || 1;
      const h = container.clientHeight || 1;
      return {
        x: (tmpVecC.x * 0.5 + 0.5) * w,
        y: (-tmpVecC.y * 0.5 + 0.5) * h,
      };
    };

    const emitFloatingMarker = (
      worldPos: THREE.Vector3,
      text: string,
      tone: 'hit' | 'eliminated' | 'breach',
      subtext?: string
    ) => {
      const pt = projectToScreen(worldPos);
      const id = simRef.current.markerSeq++;
      callbacksRef.current.onHitMarker({
        id,
        screenX: pt.x,
        screenY: pt.y,
        text,
        subtext,
        tone,
      });
    };

    // ----------------------------------------------------------------
    // 7. Match Flow & Shooting Logic
    // ----------------------------------------------------------------
    const syncBrickMeshes = () => {
      simRef.current.bricks.forEach((b) => {
        const bv = brickMap.get(b.id);
        if (bv) {
          bv.group.visible = b.intact;
        }
      });
    };

    const syncSoldierVisibilityAndPositions = () => {
      const s = simRef.current;
      (['A1', 'A2', 'B1', 'B2'] as TestUnitId[]).forEach((uid) => {
        const rig = soldierRigs.get(uid);
        const unit = s.units.find((u) => u.id === uid);
        if (!rig) return;
        if (!unit) {
          rig.root.visible = false;
          return;
        }
        rig.root.position.set(unit.x, 0, unit.z);
        rig.root.rotation.y = unit.yaw;
        s.prevPos[uid] = { x: unit.x, z: unit.z };

        if (unit.team === 'A') {
          rig.root.visible = true;
        } else {
          rig.root.visible = computeEnemyVisibility(
            unit,
            s.bricks,
            s.phase === 'MATCH_OVER'
          );
        }
      });
    };

    const assignAiRepositionTargets = () => {
      const s = simRef.current;
      s.units.forEach((u) => {
        if (u.hp <= 0 || !u.isAI) return;
        const target = chooseAiRepositionTarget(u, s.units, s.bricks);
        u.targetX = target.x;
        u.targetZ = target.z;
      });
    };

    const enterRepositionPhase = () => {
      const s = simRef.current;
      s.phase = 'REPOSITION';
      s.repositionMs = REPOSITION_DURATION_MS;
      s.aimBlend = 0;
      s.chaseYaw = 0;
      s.targetChaseYaw = 0;
      s.partnerCountdownMs = 0;
      s.partnerTakeoverActive = false;
      s.partnerPlayerControlled = false;
      s.bannerText = 'REPOSITION & HIDE BEHIND COVER!';
      s.bannerTone = 'cyan';
      assignAiRepositionTargets();
      ws3dTestAudio.playPhaseChime();
    };

    const enterShootTurn = (shooterId: TestUnitId) => {
      const s = simRef.current;
      s.phase = 'AIM_SHOOT';
      s.activeShooterId = shooterId;
      s.aimBlend = 0;
      s.partnerPlayerControlled = false;
      s.partnerTakeoverActive = false;
      s.partnerCountdownMs = 0;
      s.aiAimThinkMs = 1150;

      const shooter = s.units.find((u) => u.id === shooterId);
      if (shooter) {
        // Point shooter cleanly toward opposing wall
        shooter.yaw = shooter.team === 'A' ? Math.PI : 0;
      }

      if (shooterId === 'A1') {
        s.aimYaw = 0;
        s.aimPitch = 0;
        s.bannerText = 'YOUR SHOT — AIM & FIRE!';
        s.bannerTone = 'cyan';
      } else if (shooterId === 'A2') {
        s.aimYaw = 0;
        s.aimPitch = 0;
        s.partnerTakeoverActive = true;
        s.partnerCountdownMs = PARTNER_TAKEOVER_WINDOW_MS;
        s.bannerText = 'ALLY AI AIMING — TAP TO TAKE OVER';
        s.bannerTone = 'amber';
        ws3dTestAudio.playTakeoverReady();
      } else {
        s.bannerText = `${shooter?.label.toUpperCase() ?? 'ENEMY'} TAKING AIM...`;
        s.bannerTone = 'crimson';
      }
    };

    const evaluateWinnerAndAdvance = () => {
      const s = simRef.current;
      const aliveA = s.units.some((u) => u.team === 'A' && u.hp > 0);
      const aliveB = s.units.some((u) => u.team === 'B' && u.hp > 0);

      if (!aliveA || !aliveB) {
        s.phase = 'MATCH_OVER';
        s.winner = aliveA ? 'A' : 'B';
        s.bannerText = aliveA ? 'TEAM ALPHA VICTORY!' : 'TEAM CRIMSON VICTORY!';
        s.bannerTone = aliveA ? 'cyan' : 'crimson';
        ws3dTestAudio.playVictory(aliveA);
        return;
      }

      const nextShooter = getNextTurnUnitId(s.activeShooterId, s.mode, s.units);
      const teamAFirst =
        s.units.find((u) => u.id === 'A1' && u.hp > 0)?.id ??
        s.units.find((u) => u.team === 'A' && u.hp > 0)?.id;
      if (nextShooter === teamAFirst) {
        s.roundNumber += 1;
      }
      // Mandatory 5-second Move & Hide Phase after EVERY shot before the next shooter aims
      s.pendingShooterId = nextShooter;
      enterRepositionPhase();
    };

    const fireShotFromOriginAndDir = (
      shooter: TestSoldierState,
      origin: THREE.Vector3,
      dir: THREE.Vector3
    ) => {
      const s = simRef.current;
      s.phase = 'BULLET_FLIGHT';
      s.partnerTakeoverActive = false;
      s.partnerCountdownMs = 0;
      shooter.shotsFired += 1;

      ws3dTestAudio.playSniperCrack();
      s.muzzleFlashAge = 0.095;
      if (shooter.id === 'A1' || (shooter.id === 'A2' && s.partnerPlayerControlled)) {
        s.recoilPitch = 0.048;
        s.recoilBack = 0.22;
      }

      const rig = soldierRigs.get(shooter.id);
      const muzzlePos = new THREE.Vector3();
      if (rig) {
        rig.muzzleAnchor.getWorldPosition(muzzlePos);
      } else {
        muzzlePos.set(shooter.x, 1.32, shooter.z + (shooter.team === 'A' ? -0.6 : 0.6));
      }
      muzzleFlashMesh.position.copy(muzzlePos);
      muzzleFlashMesh.scale.setScalar(1);
      muzzleFlashMesh.visible = true;
      muzzlePointLight.position.copy(muzzlePos);
      muzzlePointLight.intensity = 10;

      // Orient shooter toward aim direction
      shooter.yaw = Math.atan2(dir.x, dir.z);

      // Raycast against opposing wall bricks & opposing live soldiers
      const enemyTeam: TestTeamId = shooter.team === 'A' ? 'B' : 'A';
      const brickTargets: THREE.Object3D[] = [];
      const soldierTargets: THREE.Object3D[] = [];

      brickMap.forEach((bv) => {
        if (bv.team === enemyTeam && bv.group.visible) {
          brickTargets.push(bv.brickMesh);
          if (bv.capMesh) brickTargets.push(bv.capMesh);
        }
      });

      s.units.forEach((u) => {
        if (u.team === enemyTeam && u.hp > 0) {
          const enemyRig = soldierRigs.get(u.id);
          if (enemyRig) {
            // Ensure matrix is up to date even if enemy was FoW-hidden
            enemyRig.root.updateMatrixWorld(true);
            soldierTargets.push(enemyRig.hitCylinder);
          }
        }
      });

      raycaster.set(origin, dir);
      const combinedHits = raycaster.intersectObjects(
        [...brickTargets, ...soldierTargets],
        false
      );
      const groundHits = raycaster.intersectObject(groundMesh, false);

      const firstBrick =
        combinedHits.find((h) => h.object.userData.hitKind === 'brick') ?? null;
      const firstSoldier =
        combinedHits.find((h) => h.object.userData.hitKind === 'soldier') ?? null;
      const firstGround = groundHits[0] ?? null;

      // Determine pierced enemy behind struck brick (within ±1.1 units on X relative to brick/ray)
      let piercedEnemy: TestSoldierState | null = null;
      if (firstBrick) {
        const brickRow = Number(firstBrick.object.userData.row ?? 0);
        const brickCol = Number(firstBrick.object.userData.col ?? 0);
        const brickCenter = getBrickWorldCenter(enemyTeam, brickRow, brickCol);
        const liveEnemies = s.units.filter(
          (u) => u.team === enemyTeam && u.hp > 0
        );
        let bestScore = Infinity;
        for (const enemy of liveEnemies) {
          const tEnemy =
            Math.abs(dir.z) > 0.001 ? (enemy.z - origin.z) / dir.z : -1;
          const rayXAtEnemy =
            tEnemy > 0 ? origin.x + dir.x * tEnemy : firstBrick.point.x;
          const dxBrick = Math.abs(enemy.x - brickCenter.x);
          const dxHit = Math.abs(enemy.x - firstBrick.point.x);
          const dxRay = Math.abs(enemy.x - rayXAtEnemy);
          const minDx = Math.min(dxBrick, dxHit, dxRay);
          if (minDx <= 1.1 && minDx < bestScore) {
            bestScore = minDx;
            piercedEnemy = enemy;
          }
        }
      }

      // If no brick was hit (open gap), check direct soldier hitbox intersection
      const directGapEnemy =
        !firstBrick &&
        firstSoldier &&
        (!firstGround || firstSoldier.distance <= firstGround.distance + 0.5)
          ? s.units.find(
              (u) =>
                u.id === (firstSoldier.object.userData.unitId as TestUnitId) &&
                u.hp > 0
            ) ?? null
          : null;

      const resolvedEnemyTarget = piercedEnemy ?? directGapEnemy;

      // Determine final flight distance & tracer endpoint
      let endPoint = origin.clone().addScaledVector(dir, 46);
      if (resolvedEnemyTarget) {
        endPoint.set(resolvedEnemyTarget.x, 1.35, resolvedEnemyTarget.z);
      } else if (
        firstBrick &&
        (!firstGround || firstBrick.distance <= firstGround.distance)
      ) {
        endPoint.copy(firstBrick.point);
      } else if (firstGround) {
        endPoint.copy(firstGround.point);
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
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      tracerGroup.add(coreMesh);

      const haloGeo = new THREE.CylinderGeometry(0.075, 0.075, 1.65, 8);
      haloGeo.rotateX(Math.PI / 2);
      const haloMat = new THREE.MeshBasicMaterial({
        color: shooter.team === 'A' ? '#38bdf8' : '#ff6b4a',
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      tracerGroup.add(new THREE.Mesh(haloGeo, haloMat));

      tracerGroup.position.copy(muzzlePos);
      tracerGroup.lookAt(endPoint);
      scene.add(tracerGroup);

      const flightDist = Math.max(2, muzzlePos.distanceTo(endPoint));
      const duration = clamp(flightDist / BULLET_SPEED_MPS, 0.14, 0.45);
      let impactProcessed = false;

      activeTracers.push({
        group: tracerGroup,
        start: muzzlePos.clone(),
        end: endPoint.clone(),
        elapsed: 0,
        duration,
        onArrive: () => {
          if (impactProcessed) return;
          impactProcessed = true;

          const breachedBrickId = firstBrick
            ? String(firstBrick.object.userData.brickId || '')
            : null;
          const hitSoldierId = resolvedEnemyTarget?.id ?? null;

          // Shatter brick if struck (regardless of whether an enemy was behind it)
          if (breachedBrickId) {
            const brickRec = s.bricks.find((b) => b.id === breachedBrickId);
            if (brickRec && brickRec.intact) {
              brickRec.intact = false;
              shooter.bricksDestroyed += 1;
              const bv = brickMap.get(breachedBrickId);
              if (bv) bv.group.visible = false;

              const bPos = getBrickWorldCenter(
                brickRec.team,
                brickRec.row,
                brickRec.col
              );
              spawnBrickShatter(
                new THREE.Vector3(bPos.x, bPos.y, bPos.z),
                brickRec.row === 1
              );
              ws3dTestAudio.playBrickShatter();

              s.shotMarks.push({
                col: brickRec.col,
                team: brickRec.team,
                hit: Boolean(hitSoldierId),
              });
              if (s.shotMarks.length > 10) s.shotMarks.shift();

              if (!hitSoldierId) {
                emitFloatingMarker(
                  new THREE.Vector3(bPos.x, bPos.y + 0.65, bPos.z),
                  '🧱 WALL BREACHED',
                  'breach'
                );
              }
            }
          }

          // Apply direct hit (-1 HP) at most once per shot
          const damagedUnitIds = new Set<TestUnitId>();
          if (hitSoldierId && !damagedUnitIds.has(hitSoldierId)) {
            damagedUnitIds.add(hitSoldierId);
            const victim = s.units.find((u) => u.id === hitSoldierId);
            if (victim && victim.hp > 0) {
              victim.hp = Math.max(0, victim.hp - 1);
              shooter.hits += 1;
              s.knockbackTimer[victim.id] = 0.55;

              const vPos = new THREE.Vector3(victim.x, 1.35, victim.z);
              spawnHitImpact(vPos, victim.team === 'A');
              ws3dTestAudio.playHitMarker();

              if (victim.hp <= 0) {
                shooter.eliminations += 1;
                ws3dTestAudio.playElimination();
                emitFloatingMarker(
                  vPos,
                  'ELIMINATED!',
                  'eliminated',
                  breachedBrickId ? '💥 DIRECT HIT! -1 HP' : victim.label
                );
                s.bannerText = `${victim.label.toUpperCase()} ELIMINATED!`;
              } else {
                emitFloatingMarker(
                  vPos,
                  '💥 DIRECT HIT! -1 HP',
                  'hit',
                  breachedBrickId ? 'BRICK PIERCED!' : victim.label
                );
                s.bannerText = `${victim.label.toUpperCase()} HIT (-1 HP)!`;
              }
              s.bannerTone = shooter.team === 'A' ? 'cyan' : 'crimson';

              // Log radar shot mark even through already-open gap
              if (!breachedBrickId) {
                s.shotMarks.push({
                  col: getColumnIndexFromX(victim.x),
                  team: victim.team,
                  hit: true,
                });
                if (s.shotMarks.length > 10) s.shotMarks.shift();
              }
            }
          } else if (!breachedBrickId) {
            // Missed into yard/curb
            ws3dTestAudio.playRicochet();
            addScorchDecal(endPoint.x, endPoint.z);
            s.shotMarks.push({
              col: getColumnIndexFromX(endPoint.x),
              team: enemyTeam,
              hit: false,
            });
            if (s.shotMarks.length > 10) s.shotMarks.shift();
          }

          // 1.2-second Shot Impact/Result beat before 5s Hide & Move Phase
          s.postShotDelayMs = 1200;
        },
      });
    };

    const handleFireLocal = () => {
      const s = simRef.current;
      if (s.phase !== 'AIM_SHOOT') return;
      const canControl =
        s.activeShooterId === 'A1' ||
        (s.activeShooterId === 'A2' && s.partnerPlayerControlled);
      if (!canControl) return;

      const shooter = s.units.find((u) => u.id === s.activeShooterId);
      if (!shooter || shooter.hp <= 0) return;

      ws3dTestAudio.unlock();
      // Ray straight out of center crosshair of camera
      camera.updateMatrixWorld(true);
      raycaster.setFromCamera(centerNDC, camera);
      fireShotFromOriginAndDir(
        shooter,
        raycaster.ray.origin.clone(),
        raycaster.ray.direction.clone().normalize()
      );
    };

    const handleTakeOverPartner = () => {
      const s = simRef.current;
      if (
        s.phase === 'AIM_SHOOT' &&
        s.activeShooterId === 'A2' &&
        s.partnerTakeoverActive
      ) {
        ws3dTestAudio.unlock();
        s.partnerTakeoverActive = false;
        s.partnerPlayerControlled = true;
        s.partnerCountdownMs = 0;
        s.aimYaw = 0;
        s.aimPitch = 0;
        s.bannerText = 'CONTROLLING ALLY — AIM & FIRE!';
        s.bannerTone = 'cyan';
        ws3dTestAudio.playZoomClick(true);
      }
    };

    const handleStartMatch = (mode: TestMode) => {
      const s = simRef.current;
      ws3dTestAudio.unlock();

      // Clear active effects
      scorchPool.forEach((m) => {
        scene.remove(m);
        (m.material as THREE.Material).dispose();
      });
      scorchPool.length = 0;

      s.mode = mode;
      s.roundNumber = 1;
      s.units = createInitialTestUnits(mode);
      s.bricks = createInitialTestBricks();
      s.shotMarks = [];
      s.winner = null;
      s.pendingShooterId = 'A1';
      s.chaseYaw = 0;
      s.targetChaseYaw = 0;
      s.aimYaw = 0;
      s.aimPitch = 0;
      s.recoilPitch = 0;
      s.recoilBack = 0;
      s.knockbackTimer = {};
      s.footstepAccumOther = {};

      setOwnTopWallTranslucent(false);
      syncBrickMeshes();
      syncSoldierVisibilityAndPositions();
      enterRepositionPhase();
    };

    simRef.current.startMatchFn = handleStartMatch;
    simRef.current.fireLocalFn = handleFireLocal;
    simRef.current.takeOverPartnerFn = handleTakeOverPartner;

    // Initial visual setup behind setup screen
    syncBrickMeshes();
    syncSoldierVisibilityAndPositions();

    // ----------------------------------------------------------------
    // 8. Input Listeners (Free-Look Hide Orbit, Sniper Aim Drag, Keys, Resize)
    // ----------------------------------------------------------------
    let lookPointerId: number | null = null;
    let lastPtrX = 0;
    let lastPtrY = 0;

    const onPointerDown = (e: PointerEvent) => {
      ws3dTestAudio.unlock();
      const s = simRef.current;
      if (s.phase === 'SETUP' || s.phase === 'MATCH_OVER') return;

      // In REPOSITION, drag on the right half orbits the chase camera freely
      if (s.phase === 'REPOSITION') {
        const rect = renderer.domElement.getBoundingClientRect();
        const normX = (e.clientX - rect.left) / Math.max(1, rect.width);
        if (normX >= 0.42 && lookPointerId === null) {
          lookPointerId = e.pointerId;
          lastPtrX = e.clientX;
          lastPtrY = e.clientY;
        }
        return;
      }

      // In AIM_SHOOT, any canvas drag adjusts sniper scope aim
      if (
        s.phase === 'AIM_SHOOT' &&
        (s.activeShooterId === 'A1' ||
          (s.activeShooterId === 'A2' && s.partnerPlayerControlled)) &&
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

      const s = simRef.current;
      if (s.phase === 'REPOSITION') {
        // Full 360 horizontal free-look around the player during Move & Hide
        s.targetChaseYaw -= dx * 0.0065;
      } else if (s.phase === 'AIM_SHOOT') {
        const sens = zoomedRef.current ? 0.0014 : 0.0028;
        s.aimYaw = clamp(s.aimYaw - dx * sens, -0.82, 0.82);
        s.aimPitch = clamp(s.aimPitch - dy * sens, -0.22, 0.28);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (lookPointerId === e.pointerId) {
        lookPointerId = null;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true;
      if (e.code === 'Space' && simRef.current.phase === 'AIM_SHOOT') {
        handleFireLocal();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };

    const domEl = renderer.domElement;
    domEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
      );
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => onResize())
        : null;
    resizeObserver?.observe(container);

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
    };
    domEl.addEventListener('webglcontextlost', onContextLost);

    // ----------------------------------------------------------------
    // 9. Main 60 FPS Render & Simulation Loop
    // ----------------------------------------------------------------
    let disposed = false;
    let rafId = 0;
    let lastTime = performance.now();
    let hudAccum = 0;

    const pushHudSnapshot = () => {
      const s = simRef.current;
      const a1 = s.units.find((u) => u.id === 'A1');
      const playerCovered = a1
        ? isPositionCoveredByWall(a1.x, 'A', s.bricks)
        : false;

      const wallACols = Array.from({ length: WALL_COLS }, (_, col) => {
        const b0 = s.bricks.find((b) => b.team === 'A' && b.col === col && b.row === 0);
        const b1 = s.bricks.find((b) => b.team === 'A' && b.col === col && b.row === 1);
        return (b0?.intact ? 1 : 0) + (b1?.intact ? 1 : 0);
      });
      const wallBCols = Array.from({ length: WALL_COLS }, (_, col) => {
        const b0 = s.bricks.find((b) => b.team === 'B' && b.col === col && b.row === 0);
        const b1 = s.bricks.find((b) => b.team === 'B' && b.col === col && b.row === 1);
        return (b0?.intact ? 1 : 0) + (b1?.intact ? 1 : 0);
      });

      const toNx = (x: number) => clamp((x + WALL_SPAN_X / 2) / WALL_SPAN_X, 0.04, 0.96);
      const toNz = (z: number) => clamp((z + 17) / 34, 0.05, 0.95);

      const teamAPositions = s.units
        .filter((u) => u.team === 'A' && u.hp > 0)
        .map((u) => ({ id: u.id, nx: toNx(u.x), nz: toNz(u.z), hp: u.hp }));

      const revealedEnemies = s.units
        .filter(
          (u) =>
            u.team === 'B' &&
            u.hp > 0 &&
            computeEnemyVisibility(u, s.bricks, s.phase === 'MATCH_OVER')
        )
        .map((u) => ({ id: u.id, nx: toNx(u.x), nz: toNz(u.z), hp: u.hp }));

      // Check aim crosshair status when player is aiming
      let hasAimTarget = false;
      let aimingAtEnemyWall = false;
      if (
        s.phase === 'AIM_SHOOT' &&
        (s.activeShooterId === 'A1' ||
          (s.activeShooterId === 'A2' && s.partnerPlayerControlled))
      ) {
        raycaster.setFromCamera(centerNDC, camera);
        const targets: THREE.Object3D[] = [];
        brickMap.forEach((bv) => {
          if (bv.team === 'B' && bv.group.visible) {
            targets.push(bv.brickMesh);
          }
        });
        s.units.forEach((u) => {
          if (u.team === 'B' && u.hp > 0) {
            const rig = soldierRigs.get(u.id);
            if (rig && rig.root.visible) {
              targets.push(rig.hitCylinder);
            }
          }
        });
        const hits = raycaster.intersectObjects(targets, false);
        if (hits.length > 0) {
          aimingAtEnemyWall = true;
          hasAimTarget = hits.some((h) => h.object.userData.hitKind === 'soldier');
        }
      }

      const teamAUnits = s.units.filter((u) => u.team === 'A');
      const shotsFiredTeamA = teamAUnits.reduce((acc, u) => acc + u.shotsFired, 0);
      const hitsTeamA = teamAUnits.reduce((acc, u) => acc + u.hits, 0);
      const bricksBreachedTeamA = teamAUnits.reduce(
        (acc, u) => acc + u.bricksDestroyed,
        0
      );

      callbacksRef.current.onHudUpdate({
        phase: s.phase,
        roundNumber: s.roundNumber,
        repositionRemainingMs: Math.max(0, s.repositionMs),
        activeShooterId: s.activeShooterId,
        partnerCountdownMs: Math.max(0, s.partnerCountdownMs),
        partnerTakeoverActive: s.partnerTakeoverActive,
        partnerPlayerControlled: s.partnerPlayerControlled,
        units: s.units.map((u) => ({ ...u })),
        shotsFiredTeamA,
        hitsTeamA,
        bricksBreachedTeamA,
        totalBricksRemainingA: s.bricks.filter((b) => b.team === 'A' && b.intact).length,
        totalBricksRemainingB: s.bricks.filter((b) => b.team === 'B' && b.intact).length,
        bannerText: s.bannerText,
        bannerTone: s.bannerTone,
        winner: s.winner,
        hasAimTarget,
        aimingAtEnemyWall,
        playerCovered,
        radar: {
          wallACols,
          wallBCols,
          teamAPositions,
          shotMarks: [...s.shotMarks],
          revealedEnemies,
        },
      });
    };

    const tick = (now: number) => {
      if (disposed) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const elapsedSec = now * 0.001;
      const s = simRef.current;

      // 1. Update ambient dust motes gently
      const posAttr = dustPointsGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < dustCount; i++) {
        const phase = dustPhases[i];
        const y = posAttr.getY(i) + Math.sin(elapsedSec * 0.7 + phase) * 0.0018;
        const x = posAttr.getX(i) + Math.cos(elapsedSec * 0.45 + phase) * 0.0014;
        posAttr.setXY(i, x, y);
      }
      posAttr.needsUpdate = true;

      // 2. Phase Simulation
      if (s.phase === 'REPOSITION') {
        s.repositionMs -= dt * 1000;
        const yawAlpha = 1 - Math.pow(1 - 0.2, dt * 60);
        s.chaseYaw = THREE.MathUtils.lerp(s.chaseYaw, s.targetChaseYaw, yawAlpha);

        // Player A1 movement aligned relative to current free-look camera heading
        const a1 = s.units.find((u) => u.id === 'A1');
        if (a1 && a1.hp > 0) {
          let inX = joystickRef.current.x;
          let inY = joystickRef.current.y;
          const k = keysRef.current;
          if (k.KeyA || k.ArrowLeft) inX -= 1;
          if (k.KeyD || k.ArrowRight) inX += 1;
          if (k.KeyW || k.ArrowUp) inY -= 1;
          if (k.KeyS || k.ArrowDown) inY += 1;

          const mag = Math.hypot(inX, inY);
          if (mag > 0.06) {
            const nx = mag > 1 ? inX / mag : inX;
            const ny = mag > 1 ? inY / mag : inY;
            const cosY = Math.cos(s.chaseYaw);
            const sinY = Math.sin(s.chaseYaw);
            // Forward = (-sinY, -cosY), Right = (cosY, -sinY)
            const worldMoveX = nx * cosY + ny * sinY;
            const worldMoveZ = -nx * sinY + ny * cosY;

            // Smooth collision sliding along brick wall back (+11.8) & arena edges (+/-11)
            a1.x = clamp(a1.x + worldMoveX * MOVE_SPEED_MPS * dt, -LANE_X_LIMIT, LANE_X_LIMIT);
            a1.z = clamp(a1.z + worldMoveZ * MOVE_SPEED_MPS * dt, TEAM_A_Z_MIN, TEAM_A_Z_MAX);
            a1.yaw = Math.atan2(worldMoveX, worldMoveZ);

            s.footstepAccumA1 += dt;
            if (s.footstepAccumA1 > 0.24) {
              s.footstepAccumA1 = 0;
              spawnFootstepDust(a1.x, a1.z);
            }
          } else {
            // Gently face enemy wall when stopped
            a1.yaw = THREE.MathUtils.lerp(a1.yaw, Math.PI, 0.14);
          }
        }

        // AI units move smoothly to chosen cover targets
        s.units.forEach((u) => {
          if (!u.isAI || u.hp <= 0) return;
          const dx = u.targetX - u.x;
          const dz = u.targetZ - u.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.12) {
            const step = Math.min(dist, MOVE_SPEED_MPS * 0.88 * dt);
            u.x += (dx / dist) * step;
            u.z += (dz / dist) * step;
            u.yaw = Math.atan2(dx, dz);

            s.footstepAccumOther[u.id] = (s.footstepAccumOther[u.id] ?? 0) + dt;
            if (s.footstepAccumOther[u.id] > 0.28) {
              s.footstepAccumOther[u.id] = 0;
              if (u.team === 'A') {
                spawnFootstepDust(u.x, u.z);
              }
            }
          } else {
            const faceAngle = u.team === 'A' ? Math.PI : 0;
            u.yaw = THREE.MathUtils.lerp(u.yaw, faceAngle, 0.14);
          }
        });

        if (s.repositionMs <= 0) {
          // Ensure pending shooter is alive; otherwise advance to next live unit
          const pendingUnit = s.units.find((u) => u.id === s.pendingShooterId);
          const nextId =
            pendingUnit && pendingUnit.hp > 0
              ? pendingUnit.id
              : getNextTurnUnitId(s.pendingShooterId, s.mode, s.units);
          enterShootTurn(nextId);
        }
      } else if (s.phase === 'AIM_SHOOT') {
        s.aimBlend = Math.min(1, s.aimBlend + dt / 0.4); // 0.4s smooth lerp to sniper aim view

        // Partner 2-second takeover countdown
        if (s.activeShooterId === 'A2' && s.partnerTakeoverActive) {
          s.partnerCountdownMs -= dt * 1000;
          if (s.partnerCountdownMs <= 0) {
            s.partnerTakeoverActive = false;
            s.partnerCountdownMs = 0;
            s.bannerText = 'ALLY AI FIRING...';
            s.bannerTone = 'cyan';
            s.aiAimThinkMs = 450;
          }
        } else if (
          s.activeShooterId !== 'A1' &&
          !(s.activeShooterId === 'A2' && s.partnerPlayerControlled)
        ) {
          // AI shooter aiming delay then fire
          s.aiAimThinkMs -= dt * 1000;
          if (s.aiAimThinkMs <= 0) {
            const shooter = s.units.find((u) => u.id === s.activeShooterId);
            if (shooter && shooter.hp > 0) {
              const target = chooseAiAimTarget(shooter, s.units, s.bricks);
              tmpVecA.set(shooter.x, 1.48, shooter.z);
              tmpVecB.set(target.x, target.y, target.z).sub(tmpVecA).normalize();
              fireShotFromOriginAndDir(shooter, tmpVecA.clone(), tmpVecB.clone());
            } else {
              evaluateWinnerAndAdvance();
            }
          }
        }
      } else if (s.phase === 'BULLET_FLIGHT') {
        if (activeTracers.length === 0) {
          s.postShotDelayMs -= dt * 1000;
          if (s.postShotDelayMs <= 0) {
            evaluateWinnerAndAdvance();
          }
        }
      }

      // 3. Soldier Rig Animations (Idle breathing, crouch-tuck behind intact cover, move stride, knockback)
      s.units.forEach((u) => {
        const rig = soldierRigs.get(u.id);
        if (!rig) return;

        // Update FoW visibility for Team B
        if (u.team === 'B') {
          rig.root.visible = computeEnemyVisibility(
            u,
            s.bricks,
            s.phase === 'MATCH_OVER'
          );
        } else {
          rig.root.visible = true;
        }

        rig.root.position.set(u.x, 0, u.z);
        rig.root.rotation.y = u.yaw;

        const prev = s.prevPos[u.id] ?? { x: u.x, z: u.z };
        const speed = Math.hypot(u.x - prev.x, u.z - prev.z) / dt;
        s.prevPos[u.id] = { x: u.x, z: u.z };

        const kb = s.knockbackTimer[u.id] ?? 0;
        if (kb > 0) {
          s.knockbackTimer[u.id] = Math.max(0, kb - dt);
        }

        if (u.hp <= 0) {
          // Fallen soldier pose
          rig.bodyPivot.position.y = THREE.MathUtils.lerp(
            rig.bodyPivot.position.y,
            0.2,
            0.15
          );
          rig.bodyPivot.rotation.x = THREE.MathUtils.lerp(
            rig.bodyPivot.rotation.x,
            -Math.PI * 0.46,
            0.15
          );
          rig.statusRing.visible = false;
          rig.visorMat.emissiveIntensity = 0.12;
          rig.patchMats.forEach((pm) => {
            pm.emissiveIntensity = 0.12;
          });
          return;
        }

        rig.statusRing.visible = true;
        rig.visorMat.emissiveIntensity = 1.5;
        rig.patchMats.forEach((pm) => {
          pm.emissiveIntensity = 1.35;
        });

        const covered = isPositionCoveredByWall(u.x, u.team, s.bricks);
        const isMoving = speed > 0.35;
        const isShootingSelf =
          (s.phase === 'AIM_SHOOT' || s.phase === 'BULLET_FLIGHT') &&
          s.activeShooterId === u.id;

        if (kb > 0) {
          const kbAlpha = Math.sin((kb / 0.55) * Math.PI);
          rig.bodyPivot.rotation.x = -0.38 * kbAlpha;
          rig.bodyPivot.position.z = -0.22 * kbAlpha;
        } else if (isMoving) {
          const stride = Math.sin(elapsedSec * 12.5);
          rig.leftLegPivot.rotation.x = stride * 0.58;
          rig.rightLegPivot.rotation.x = -stride * 0.58;
          rig.bodyPivot.position.y = Math.abs(stride) * 0.045;
          rig.bodyPivot.rotation.x = 0.12; // Forward tactical move lean
          rig.bodyPivot.position.z = 0;
        } else {
          rig.leftLegPivot.rotation.x = THREE.MathUtils.lerp(
            rig.leftLegPivot.rotation.x,
            0,
            0.18
          );
          rig.rightLegPivot.rotation.x = THREE.MathUtils.lerp(
            rig.rightLegPivot.rotation.x,
            0,
            0.18
          );

          // Crouch-tuck when stationary behind intact cover (and not standing to shoot)
          const targetCrouchY = covered && !isShootingSelf ? -0.25 : 0;
          const breath = Math.sin(elapsedSec * 2.4 + (u.team === 'A' ? 0 : 1.7)) * 0.018;
          rig.bodyPivot.position.y = THREE.MathUtils.lerp(
            rig.bodyPivot.position.y,
            targetCrouchY + breath,
            0.14
          );
          rig.bodyPivot.rotation.x = THREE.MathUtils.lerp(
            rig.bodyPivot.rotation.x,
            covered && !isShootingSelf ? 0.14 : 0,
            0.14
          );
          rig.bodyPivot.position.z = 0;
        }

        // Highlight status ring for active shooter / covered state
        const ringMat = rig.statusRing.material as THREE.MeshBasicMaterial;
        if (u.id === 'A1') {
          ringMat.color.set(covered ? '#22d3ee' : '#f59e0b');
          ringMat.opacity = 0.85;
        }
      });

      // 4. Update Muzzle Flash, Tracers, Debris, Dust, Sparks
      if (s.muzzleFlashAge > 0) {
        s.muzzleFlashAge = Math.max(0, s.muzzleFlashAge - dt);
        if (s.muzzleFlashAge <= 0) {
          muzzleFlashMesh.visible = false;
          muzzlePointLight.intensity = 0;
        } else {
          const t = s.muzzleFlashAge / 0.095;
          muzzleFlashMesh.scale.setScalar(0.5 + t * 1.1);
          muzzlePointLight.intensity = 10 * t;
        }
      }

      s.recoilPitch = THREE.MathUtils.lerp(s.recoilPitch, 0, 0.15);
      s.recoilBack = THREE.MathUtils.lerp(s.recoilBack, 0, 0.15);

      for (let i = activeTracers.length - 1; i >= 0; i--) {
        const tr = activeTracers[i];
        tr.elapsed += dt;
        const p = Math.min(1, tr.elapsed / tr.duration);
        tr.group.position.lerpVectors(tr.start, tr.end, p);
        if (p >= 1) {
          scene.remove(tr.group);
          tr.group.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              obj.geometry.dispose();
              (obj.material as THREE.Material).dispose();
            }
          });
          activeTracers.splice(i, 1);
          tr.onArrive();
        }
      }

      for (let i = debrisPool.length - 1; i >= 0; i--) {
        const d = debrisPool[i];
        d.age += dt;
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
        }
        if (d.age >= d.maxAge) {
          scene.remove(d.mesh);
          debrisPool.splice(i, 1);
        }
      }

      for (let i = dustPool.length - 1; i >= 0; i--) {
        const dp = dustPool[i];
        dp.age += dt;
        const t = Math.min(1, dp.age / dp.maxAge);
        dp.mesh.position.addScaledVector(dp.vel, dt);
        dp.vel.multiplyScalar(0.95);
        const sc = THREE.MathUtils.lerp(dp.startScale, dp.endScale, t);
        dp.mesh.scale.setScalar(sc);
        (dp.mesh.material as THREE.MeshBasicMaterial).opacity =
          dp.startOpacity * (1 - t);
        if (t >= 1) {
          scene.remove(dp.mesh);
          (dp.mesh.material as THREE.Material).dispose();
          dustPool.splice(i, 1);
        }
      }

      for (let i = sparkPool.length - 1; i >= 0; i--) {
        const sp = sparkPool[i];
        sp.age += dt;
        const t = Math.min(1, sp.age / sp.maxAge);
        sp.vel.y -= 12 * dt;
        sp.mesh.position.addScaledVector(sp.vel, dt);
        (sp.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - t;
        if (t >= 1) {
          scene.remove(sp.mesh);
          (sp.mesh.material as THREE.Material).dispose();
          sparkPool.splice(i, 1);
        }
      }

      // 5. Camera Choreography (Wide Move Chase, Elevated Zero-Block Sniper Aim, Auto-FOV)
      const camAlpha = 1 - Math.pow(1 - 0.12, dt * 60);
      const a1 = s.units.find((u) => u.id === 'A1') ?? s.units[0];
      const activeUnit =
        s.units.find((u) => u.id === s.activeShooterId) ?? a1;

      const isLocalSniperTurn =
        (s.phase === 'AIM_SHOOT' || s.phase === 'BULLET_FLIGHT') &&
        (s.activeShooterId === 'A1' ||
          (s.activeShooterId === 'A2' && s.partnerPlayerControlled));

      // Turn Team A top-row wall translucent (opacity 0.25) during local Shoot Phase
      setOwnTopWallTranslucent(isLocalSniperTurn);

      const portraitBoost =
        camera.aspect < 1 ? clamp((1 - camera.aspect) * 26, 0, 18) : 0;
      let targetFov = 58 + portraitBoost;

      if (s.phase === 'SETUP') {
        const orbitAng = elapsedSec * 0.14;
        tmpDesiredCam.set(
          Math.sin(orbitAng) * 19.5,
          8.2,
          Math.cos(orbitAng) * 19.5
        );
        tmpDesiredLook.set(0, 1.35, 0);
        camera.position.lerp(tmpDesiredCam, 0.06);
        currentLookTarget.lerp(tmpDesiredLook, 0.06);
        camera.lookAt(currentLookTarget);
      } else if (s.phase === 'REPOSITION') {
        // Free-Look Orbit Chase Camera: radius 7.5, elevated 5.2 (>=2.2m), clamped inside arena
        const focusUnit = a1 && a1.hp > 0 ? a1 : activeUnit;
        const sinY = Math.sin(s.chaseYaw);
        const cosY = Math.cos(s.chaseYaw);

        tmpDesiredCam.set(
          clamp(focusUnit.x + 7.5 * sinY, -14.5, 14.5),
          Math.max(2.2, 5.2),
          clamp(focusUnit.z + 7.5 * cosY, 2.5, 24.5)
        );
        tmpDesiredLook.set(
          clamp(focusUnit.x - 6.0 * sinY, -14.5, 14.5),
          1.0,
          clamp(focusUnit.z - 6.0 * cosY, -14.0, 22.0)
        );

        camera.position.lerp(tmpDesiredCam, camAlpha);
        currentLookTarget.lerp(tmpDesiredLook, camAlpha);
        camera.lookAt(currentLookTarget);
      } else if (isLocalSniperTurn) {
        // Elevated Sniper Aim Camera cleanly above & slightly ahead of shooter shoulder
        const shooter = activeUnit;
        const shoulderX = clamp(shooter.x + 0.34, -LANE_X_LIMIT, LANE_X_LIMIT);
        const shoulderY = 3.6;
        const shoulderZ =
          clamp(shooter.z - 0.8, WALL_Z_A + 0.95, TEAM_A_Z_MAX) + s.recoilBack;

        const basePitch = Math.atan2(1.35 - shoulderY, shoulderZ - WALL_Z_B);

        // Subtle realistic sniper breathing sway
        const swayScale = zoomedRef.current ? 0.0022 : 0.0034;
        const swayYaw = Math.cos(elapsedSec * 1.15) * swayScale;
        const swayPitch = Math.sin(elapsedSec * 1.65) * swayScale;

        const yaw = s.aimYaw + swayYaw;
        const pitch = basePitch + s.aimPitch + swayPitch + s.recoilPitch;

        tmpDesiredCam.set(shoulderX, shoulderY, shoulderZ);
        const lookDist = Math.max(12, shoulderZ - WALL_Z_B);
        tmpDesiredLook.set(
          shoulderX - Math.sin(yaw) * Math.cos(pitch) * lookDist,
          shoulderY + Math.sin(pitch) * lookDist,
          shoulderZ - Math.cos(yaw) * Math.cos(pitch) * lookDist
        );

        const aimLerp =
          s.aimBlend < 0.99 ? 1 - Math.pow(1 - 0.18, dt * 60) : 0.5;
        camera.position.lerp(tmpDesiredCam, aimLerp);
        currentLookTarget.lerp(tmpDesiredLook, aimLerp);
        camera.lookAt(currentLookTarget);

        targetFov = zoomedRef.current
          ? 28 + portraitBoost * 0.45
          : 54 + portraitBoost;
      } else if (s.phase === 'AIM_SHOOT' || s.phase === 'BULLET_FLIGHT') {
        // AI Turn Tactical Overwatch Camera
        if (activeUnit.team === 'A') {
          tmpDesiredCam.set(
            clamp(activeUnit.x + 1.1, -11.8, 11.8),
            4.5,
            activeUnit.z + 4.4
          );
          tmpDesiredLook.set(0, 1.35, WALL_Z_B);
        } else {
          tmpDesiredCam.set(clamp(a1.x * 0.45, -8, 8), 6.2, 18.5);
          tmpDesiredLook.set(0, 1.35, WALL_Z_B * 0.45);
        }
        camera.position.lerp(tmpDesiredCam, camAlpha);
        currentLookTarget.lerp(tmpDesiredLook, camAlpha);
        camera.lookAt(currentLookTarget);
      } else {
        // MATCH_OVER wide overview
        tmpDesiredCam.set(0, 9.2, 20.5);
        tmpDesiredLook.set(0, 1.2, 0);
        camera.position.lerp(tmpDesiredCam, 0.08);
        currentLookTarget.lerp(tmpDesiredLook, 0.08);
        camera.lookAt(currentLookTarget);
      }

      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 0.2);
        camera.updateProjectionMatrix();
      }

      // 6. Render & HUD Update
      renderer.render(scene, camera);

      hudAccum += dt;
      if (hudAccum >= 0.08) {
        hudAccum = 0;
        pushHudSnapshot();
      }

      if (isSoftwareGl) {
        setTimeout(() => {
          if (!disposed) rafId = requestAnimationFrame(tick);
        }, 16);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);

    // ----------------------------------------------------------------
    // 10. Clean Disposal on Unmount
    // ----------------------------------------------------------------
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);

      domEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      resizeObserver?.disconnect();
      domEl.removeEventListener('webglcontextlost', onContextLost);

      envRT.dispose();
      textures.dispose();
      chunkGeo.dispose();
      brickDebrisMat.dispose();
      concreteDebrisMat.dispose();
      dustPuffGeo.dispose();
      sparkGeo.dispose();
      scorchGeo.dispose();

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

      renderer.dispose();
      if (domEl.parentElement === container) {
        container.removeChild(domEl);
      }
    };
  }, []);

  return <div ref={containerRef} className="relative h-full w-full overflow-hidden" />;
});

WallSniper3DTestCanvas.displayName = 'WallSniper3DTestCanvas';
