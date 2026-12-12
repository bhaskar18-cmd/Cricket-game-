import * as THREE from 'three';
import { BrickRecord3D, TeamId3D, UnitId3D } from '../types/wallSniper3d';
import { ProceduralTextureSet } from './wallSniper3dTextures';

export const WALL_COLS = 12;
export const WALL_ROWS = 2;
export const BRICK_WIDTH = 1.8;
export const BRICK_HEIGHT = 0.8;
export const BRICK_DEPTH = 0.7;
export const BRICK_GAP = 0.035;
export const CURB_HEIGHT = 0.24;

export const PLAYER_WALL_Z = 7.5;
export const ENEMY_WALL_Z = -7.5;

export const COVER_ZONE_HALF_X = 9.8;
export const PLAYER_ZONE_Z_MIN = 8.95;
export const PLAYER_ZONE_Z_MAX = 11.8;
export const ENEMY_ZONE_Z_MIN = -11.8;
export const ENEMY_ZONE_Z_MAX = -8.95;

export function getBrickCenterX(col: number): number {
  return (col - (WALL_COLS - 1) / 2) * BRICK_WIDTH;
}

export function getBrickCenterY(row: number): number {
  return CURB_HEIGHT + row * BRICK_HEIGHT + BRICK_HEIGHT / 2;
}

export interface SoldierRig {
  id: UnitId3D;
  team: TeamId3D;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  upperBodyGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  headGroup: THREE.Group;
  rifleGroup: THREE.Group;
  muzzleAnchor: THREE.Object3D;
  hitboxMesh: THREE.Mesh;
  visorMaterial: THREE.MeshStandardMaterial;
  coverRingMesh: THREE.Mesh;
  coverRingMaterial: THREE.MeshBasicMaterial;
  hitFlashTimer: number;
  stridePhase: number;
  knockbackAmount: number;
  crouchFactor: number; // 0 = standing/ready, 1 = crouching cover
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let sharedShadowTex: THREE.CanvasTexture | null = null;

export function createSoldierRig(id: UnitId3D, team: TeamId3D): SoldierRig {
  const root = new THREE.Group();
  root.name = `soldier_${id}`;

  const accentHex = team === 'A' ? 0x22d3ee : 0xc084fc;
  const armorHex = team === 'A' ? 0x1e2d3d : 0x2a1f3d;
  const suitHex = 0x18202c;

  // Varied PBR materials (roughness delta >= 0.25 between cloth, armor, gun metal)
  const suitMat = new THREE.MeshStandardMaterial({
    color: suitHex,
    roughness: 0.86,
    metalness: 0.08,
  });
  const armorMat = new THREE.MeshStandardMaterial({
    color: armorHex,
    roughness: 0.56,
    metalness: 0.28,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.42,
    metalness: 0.35,
    emissive: accentHex,
    emissiveIntensity: 0.22,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.14,
    metalness: 0.55,
    emissive: accentHex,
    emissiveIntensity: 1.35,
  });
  const gunMetalMat = new THREE.MeshStandardMaterial({
    color: 0x262f3b,
    roughness: 0.22,
    metalness: 0.85,
  });

  // Contact shadow disc grounded at y = 0.015
  if (!sharedShadowTex) {
    sharedShadowTex = createContactShadowTexture();
  }
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 1.15),
    new THREE.MeshBasicMaterial({
      map: sharedShadowTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.018;
  root.add(shadowPlane);

  // Glowing tactical cover status ring beneath feet (used for local player A1)
  const coverRingMaterial = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const coverRingMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.48, 0.62, 32),
    coverRingMaterial
  );
  coverRingMesh.rotation.x = -Math.PI / 2;
  coverRingMesh.position.y = 0.032;
  coverRingMesh.visible = id === 'A1';
  root.add(coverRingMesh);

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const upperBodyGroup = new THREE.Group();
  upperBodyGroup.position.set(0, 0.64, 0);
  bodyPivot.add(upperBodyGroup);

  // Legs (hip pivot at y = 0.64)
  const createLeg = (xOffset: number) => {
    const leg = new THREE.Group();
    leg.position.set(xOffset, 0.64, 0);

    const thigh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.11, 0.32, 4, 8),
      suitMat
    );
    thigh.position.y = -0.24;
    thigh.castShadow = true;
    leg.add(thigh);

    const kneePad = new THREE.Mesh(
      new THREE.BoxGeometry(0.17, 0.13, 0.18),
      armorMat
    );
    kneePad.position.set(0, -0.32, 0.04);
    kneePad.castShadow = true;
    leg.add(kneePad);

    const boot = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.15, 0.28),
      gunMetalMat
    );
    boot.position.set(0, -0.56, 0.04);
    boot.castShadow = true;
    leg.add(boot);

    return leg;
  };

  const leftLeg = createLeg(-0.15);
  const rightLeg = createLeg(0.15);
  bodyPivot.add(leftLeg, rightLeg);

  // Torso plate carrier (relative to upperBodyGroup at y = 0.64)
  const torso = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.24, 0.34, 6, 10),
    suitMat
  );
  torso.position.set(0, 0.28, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  upperBodyGroup.add(torso);

  const vest = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.44, 0.34),
    armorMat
  );
  vest.position.set(0, 0.3, 0);
  vest.castShadow = true;
  upperBodyGroup.add(vest);

  const chestStripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.06, 0.36),
    trimMat
  );
  chestStripe.position.set(0, 0.39, 0);
  upperBodyGroup.add(chestStripe);

  // Rear tactical pack + antenna
  const backpack = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 0.34, 0.16),
    armorMat
  );
  backpack.position.set(0, 0.31, -0.22);
  backpack.castShadow = true;
  upperBodyGroup.add(backpack);

  const antenna = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.018, 0.32, 6),
    gunMetalMat
  );
  antenna.position.set(0.11, 0.6, -0.24);
  upperBodyGroup.add(antenna);

  // Shoulder pads + arms gripping rifle
  const shoulderL = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.16, 0.2),
    armorMat
  );
  shoulderL.position.set(-0.29, 0.44, 0.02);
  shoulderL.castShadow = true;
  upperBodyGroup.add(shoulderL);

  const shoulderR = shoulderL.clone();
  shoulderR.position.x = 0.29;
  upperBodyGroup.add(shoulderR);

  // Head + tactical visor helmet (total height ~1.46m behind 1.84m brick wall)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.68, 0.02);

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.175, 14, 12),
    armorMat
  );
  helmet.scale.set(1, 1.04, 1.08);
  helmet.castShadow = true;
  headGroup.add(helmet);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.085, 0.14),
    visorMat
  );
  visor.position.set(0, 0.01, 0.12);
  headGroup.add(visor);

  const helmetBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.175, 0.016, 6, 16),
    trimMat
  );
  helmetBand.rotation.x = Math.PI / 2;
  helmetBand.position.y = 0.04;
  headGroup.add(helmetBand);

  upperBodyGroup.add(headGroup);

  // Sniper rifle assembly (front-right facing +Z local)
  const rifleGroup = new THREE.Group();
  rifleGroup.position.set(0.18, 0.34, 0.24);

  const receiver = new THREE.Mesh(
    new THREE.BoxGeometry(0.075, 0.1, 0.52),
    gunMetalMat
  );
  receiver.castShadow = true;
  rifleGroup.add(receiver);

  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.022, 0.62, 8),
    gunMetalMat
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.025, 0.52);
  barrel.castShadow = true;
  rifleGroup.add(barrel);

  const scope = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.024, 0.24, 8),
    gunMetalMat
  );
  scope.rotation.x = Math.PI / 2;
  scope.position.set(0, 0.085, 0.06);
  rifleGroup.add(scope);

  const scopeLens = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, 0.02, 8),
    visorMat
  );
  scopeLens.rotation.x = Math.PI / 2;
  scopeLens.position.set(0, 0.085, 0.18);
  rifleGroup.add(scopeLens);

  const muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.position.set(0, 0.025, 0.85);
  rifleGroup.add(muzzleAnchor);

  upperBodyGroup.add(rifleGroup);

  // Invisible raycast hitbox cylinder covering soldier silhouette
  const hitboxMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.42, 1.48, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitboxMesh.position.y = 0.74;
  hitboxMesh.userData = { kind: 'soldier', unitId: id, team };
  root.add(hitboxMesh);

  return {
    id,
    team,
    root,
    bodyPivot,
    upperBodyGroup,
    leftLeg,
    rightLeg,
    headGroup,
    rifleGroup,
    muzzleAnchor,
    hitboxMesh,
    visorMaterial: visorMat,
    coverRingMesh,
    coverRingMaterial,
    hitFlashTimer: 0,
    stridePhase: Math.random() * Math.PI * 2,
    knockbackAmount: 0,
    crouchFactor: 0,
  };
}

export interface BrickWallBuild {
  group: THREE.Group;
  brickMeshes: THREE.Mesh[];
  brickRecords: BrickRecord3D[];
}

export function createBrickWall(
  team: TeamId3D,
  zPos: number,
  textures: ProceduralTextureSet
): BrickWallBuild {
  const group = new THREE.Group();
  group.name = `brick_wall_${team}`;
  group.position.set(0, 0, zPos);

  const totalWidth = WALL_COLS * BRICK_WIDTH;

  const concreteMat = new THREE.MeshStandardMaterial({
    map: textures.concreteWallMap,
    roughness: 0.88,
    metalness: 0.08,
  });

  // Low concrete curb foundation (0..0.24m)
  const curb = new THREE.Mesh(
    new THREE.BoxGeometry(totalWidth + 1.2, CURB_HEIGHT, BRICK_DEPTH + 0.18),
    concreteMat
  );
  curb.position.y = CURB_HEIGHT / 2;
  curb.castShadow = true;
  curb.receiveShadow = true;
  group.add(curb);

  // End concrete pillars / buttresses
  const pillarGeo = new THREE.BoxGeometry(0.65, 2.05, BRICK_DEPTH + 0.3);
  const leftPillar = new THREE.Mesh(pillarGeo, concreteMat);
  leftPillar.position.set(-totalWidth / 2 - 0.35, 1.025, 0);
  leftPillar.castShadow = true;
  leftPillar.receiveShadow = true;
  group.add(leftPillar);

  const rightPillar = new THREE.Mesh(pillarGeo, concreteMat);
  rightPillar.position.set(totalWidth / 2 + 0.35, 1.025, 0);
  rightPillar.castShadow = true;
  rightPillar.receiveShadow = true;
  group.add(rightPillar);

  // Subtle team neon floor marker strip behind cover wall
  const laneTrimColor = team === 'A' ? 0x22d3ee : 0xa855f7;
  const laneStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(totalWidth, 0.14),
    new THREE.MeshBasicMaterial({
      color: laneTrimColor,
      transparent: true,
      opacity: 0.55,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  laneStrip.rotation.x = -Math.PI / 2;
  laneStrip.position.set(0, 0.015, team === 'A' ? 0.72 : -0.72);
  group.add(laneStrip);

  // 2 rows x 12 cols = 24 destructible brick segments
  const brickMeshes: THREE.Mesh[] = [];
  const brickRecords: BrickRecord3D[] = [];

  const brickGeo = new THREE.BoxGeometry(
    BRICK_WIDTH - BRICK_GAP,
    BRICK_HEIGHT - BRICK_GAP,
    BRICK_DEPTH
  );

  // Clone material slightly per brick row or shared brick material with subtle per-brick tint
  const baseBrickMat = new THREE.MeshStandardMaterial({
    map: textures.brickMap,
    bumpMap: textures.brickBumpMap,
    bumpScale: 0.045,
    roughness: 0.82,
    metalness: 0.05,
  });

  for (let row = 0; row < WALL_ROWS; row++) {
    for (let col = 0; col < WALL_COLS; col++) {
      const id = `${team}_${row}_${col}`;
      const mat = baseBrickMat.clone();
      // Subtle color variation across brick panels so individual segments read crisply
      const shade = 0.92 + ((row * 5 + col * 3) % 5) * 0.035;
      mat.color.setRGB(shade, shade * 0.98, shade * 0.96);

      const mesh = new THREE.Mesh(brickGeo, mat);
      mesh.position.set(getBrickCenterX(col), getBrickCenterY(row), 0);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = {
        kind: 'brick',
        brickId: id,
        team,
        row,
        col,
      };
      group.add(mesh);
      brickMeshes.push(mesh);

      brickRecords.push({
        id,
        team,
        row,
        col,
        intact: true,
      });
    }
  }

  return { group, brickMeshes, brickRecords };
}

export interface ArenaEnvironment {
  group: THREE.Group;
  dustPoints: THREE.Points;
  updateDust: (dt: number) => void;
}

export function createArenaEnvironment(
  textures: ProceduralTextureSet
): ArenaEnvironment {
  const group = new THREE.Group();
  group.name = 'arena_environment';

  // Extended concrete combat yard (prevents floating box look)
  const floorMat = new THREE.MeshStandardMaterial({
    map: textures.concreteFloorMap,
    roughness: 0.88,
    metalness: 0.12,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.userData = { kind: 'floor' };
  group.add(floor);

  // Center no-man's-land lane divider line + yard markers
  const lineMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.25,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const centerLine = new THREE.Mesh(new THREE.PlaneGeometry(24, 0.09), lineMat);
  centerLine.rotation.x = -Math.PI / 2;
  centerLine.position.y = 0.016;
  group.add(centerLine);

  const hazardMat = new THREE.MeshBasicMaterial({
    color: 0xa855f7,
    transparent: true,
    opacity: 0.22,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  [-3.8, 3.8].forEach((zOff) => {
    const laneBar = new THREE.Mesh(new THREE.PlaneGeometry(22, 0.06), hazardMat);
    laneBar.rotation.x = -Math.PI / 2;
    laneBar.position.set(0, 0.016, zOff);
    group.add(laneBar);
  });

  // Outer perimeter tactical barriers & floodlight towers (outside shooting corridor)
  const barrierMat = new THREE.MeshStandardMaterial({
    map: textures.concreteWallMap,
    roughness: 0.86,
    metalness: 0.1,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.35,
    metalness: 0.78,
  });
  const beaconCyanMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  const beaconPurpleMat = new THREE.MeshStandardMaterial({
    color: 0xc084fc,
    emissive: 0xc084fc,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  // Side barriers flanking the arena at X = +-13.8
  for (const side of [-1, 1]) {
    for (let z = -14; z <= 14; z += 4.6) {
      const barrier = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 1.3, 3.8),
        barrierMat
      );
      barrier.position.set(side * 13.6, 0.65, z);
      barrier.castShadow = true;
      barrier.receiveShadow = true;
      group.add(barrier);
    }

    // Flank floodlight towers
    for (const tz of [-13.5, 13.5]) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.22, 9.5, 8),
        steelMat
      );
      pole.position.set(side * 14.5, 4.75, tz);
      pole.castShadow = true;
      group.add(pole);

      const lampHead = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.42, 0.55),
        tz > 0 ? beaconCyanMat : beaconPurpleMat
      );
      lampHead.position.set(side * 14.1, 9.4, tz);
      lampHead.lookAt(0, 1, 0);
      group.add(lampHead);
    }
  }

  // Rear perimeter backstop walls set well behind chase camera orbit (|Z| = 22.5)
  for (const rz of [-22.5, 22.5]) {
    const backWall = new THREE.Mesh(
      new THREE.BoxGeometry(30, 2.8, 1.1),
      barrierMat
    );
    backWall.position.set(0, 1.4, rz);
    backWall.receiveShadow = true;
    group.add(backWall);
  }

  // Scattered tactical crates on outer flanks for depth
  const crateMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.65,
    metalness: 0.25,
  });
  const crateCoords: [number, number, number][] = [
    [-11.8, 0.5, 2.2],
    [11.9, 0.5, -2.5],
    [-11.6, 0.45, -4.2],
    [11.7, 0.45, 4.4],
  ];
  crateCoords.forEach(([cx, cy, cz], idx) => {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.1, cy * 2, 1.1), crateMat);
    crate.position.set(cx, cy, cz);
    crate.rotation.y = idx * 0.4;
    crate.castShadow = true;
    crate.receiveShadow = true;
    group.add(crate);
  });

  // Floating dust motes in the arena light beams
  const dustCount = 220;
  const positions = new Float32Array(dustCount * 3);
  const velocities = new Float32Array(dustCount * 2);
  for (let i = 0; i < dustCount; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 28;
    positions[i * 3 + 1] = 0.25 + Math.random() * 5.2;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 26;
    velocities[i * 2] = (Math.random() - 0.5) * 0.22;
    velocities[i * 2 + 1] = 0.08 + Math.random() * 0.16;
  }

  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xbae6fd,
    size: 0.065,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  group.add(dustPoints);

  const updateDust = (dt: number) => {
    const attr = dustGeo.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < dustCount; i++) {
      arr[i * 3] += velocities[i * 2] * dt;
      arr[i * 3 + 1] += velocities[i * 2 + 1] * dt;
      if (arr[i * 3 + 1] > 5.5) {
        arr[i * 3 + 1] = 0.25;
        arr[i * 3] = (Math.random() - 0.5) * 28;
      }
      if (arr[i * 3] > 14) arr[i * 3] = -14;
      if (arr[i * 3] < -14) arr[i * 3] = 14;
    }
    attr.needsUpdate = true;
  };

  return { group, dustPoints, updateDust };
}
