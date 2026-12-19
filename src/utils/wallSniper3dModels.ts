import * as THREE from 'three';
import { BrickRecord3D, TeamId3D, UnitId3D } from '../types/wallSniper3d';
import { ProceduralTextureSet } from './wallSniper3dTextures';

export const WALL_COLS = 12;
export const WALL_ROWS = 2;
export const BRICK_WIDTH = 2.0;
export const BRICK_HEIGHT = 1.35;
export const BRICK_DEPTH = 0.62;
export const BRICK_GAP = 0.04;
export const CURB_HEIGHT = 0;
export const WALL_SPAN_X = WALL_COLS * BRICK_WIDTH; // 24m span

export const PLAYER_WALL_Z = 10;
export const ENEMY_WALL_Z = -10;

export const COVER_ZONE_HALF_X = 11;
export const PLAYER_ZONE_Z_MIN = 11.8;
export const PLAYER_ZONE_Z_MAX = 16.5;
export const ENEMY_ZONE_Z_MIN = -16.5;
export const ENEMY_ZONE_Z_MAX = -11.8;

export const SOLDIER_HIT_RADIUS = 0.72;
export const SOLDIER_HIT_HEIGHT = 1.9;

export function getBrickCenterX(col: number): number {
  return -WALL_SPAN_X / 2 + BRICK_WIDTH * (col + 0.5);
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
  crouchFactor: number;
}

export function createDuskSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(95, 32, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: new THREE.Vector3(-0.48, 0.2, -0.85).normalize() },
      uZenithColor: { value: new THREE.Color('#0c172b') },
      uMidSkyColor: { value: new THREE.Color('#233252') },
      uHorizonColor: { value: new THREE.Color('#c86834') },
      uSunGlowColor: { value: new THREE.Color('#ffb35c') },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uMidSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunGlowColor;
      varying vec3 vWorldDir;
      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, -0.1, 1.0);
        float horizonToMid = smoothstep(-0.04, 0.24, h);
        float midToZenith = smoothstep(0.18, 0.78, h);

        vec3 sky = mix(uHorizonColor, uMidSkyColor, horizonToMid);
        sky = mix(sky, uZenithColor, midToZenith);

        float sunAlign = max(dot(dir, uSunDir), 0.0);
        float halo = pow(sunAlign, 8.0) * 0.42;
        float sunDisk = smoothstep(0.9965, 0.9992, sunAlign) * 0.85;
        sky += uSunGlowColor * (halo + sunDisk);

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'DuskSkyDome';
  mesh.renderOrder = -1;
  return mesh;
}

export function createSoldierRig(
  id: UnitId3D,
  team: TeamId3D,
  shadowsEnabled = true
): SoldierRig {
  const isTeamA = team === 'A';
  const accentHex = isTeamA ? '#22d3ee' : '#c084fc';
  const armorHex = isTeamA ? '#1f2b3a' : '#2d1e38';
  const clothHex = isTeamA ? '#283645' : '#352642';

  const root = new THREE.Group();
  root.name = `soldier_${id}`;

  // Contact shadow disc grounded cleanly at y = 0.014
  const shadowGeo = new THREE.CircleGeometry(0.46, 20);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: '#05080f',
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.014;
  root.add(shadowDisc);

  // Glowing ground cover status ring
  const coverRingMaterial = new THREE.MeshBasicMaterial({
    color: isTeamA ? 0x22d3ee : 0xc084fc,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const coverRingMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.5, 0.6, 32),
    coverRingMaterial
  );
  coverRingMesh.rotation.x = -Math.PI / 2;
  coverRingMesh.position.y = 0.024;
  coverRingMesh.visible = false;
  root.add(coverRingMesh);

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const upperBodyGroup = new THREE.Group();
  upperBodyGroup.position.set(0, 0.76, 0);
  bodyPivot.add(upperBodyGroup);

  const armorMat = new THREE.MeshStandardMaterial({
    color: armorHex,
    roughness: 0.52,
    metalness: 0.22,
  });
  const clothMat = new THREE.MeshStandardMaterial({
    color: clothHex,
    roughness: 0.82,
    metalness: 0.06,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: '#17181d',
    roughness: 0.72,
    metalness: 0.14,
  });
  const gunMetalMat = new THREE.MeshStandardMaterial({
    color: '#1d222b',
    roughness: 0.34,
    metalness: 0.82,
  });
  const visorMaterial = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.5,
    roughness: 0.18,
    metalness: 0.45,
  });
  const patchMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.35,
    roughness: 0.28,
    metalness: 0.2,
  });

  // Legs (hip pivot at y = 0.76)
  const buildLeg = (xOff: number): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(xOff, 0.76, 0);

    const thigh = new THREE.Mesh(
      new THREE.BoxGeometry(0.17, 0.36, 0.18),
      clothMat
    );
    thigh.position.y = -0.18;
    thigh.castShadow = shadowsEnabled;
    legPivot.add(thigh);

    const kneePad = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.11, 0.2),
      armorMat
    );
    kneePad.position.set(0, -0.36, 0.02);
    legPivot.add(kneePad);

    const shin = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.32, 0.16),
      clothMat
    );
    shin.position.y = -0.52;
    shin.castShadow = shadowsEnabled;
    legPivot.add(shin);

    const boot = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.13, 0.25),
      bootMat
    );
    boot.position.set(0, -0.69, 0.04);
    boot.castShadow = shadowsEnabled;
    legPivot.add(boot);

    return legPivot;
  };

  const leftLeg = buildLeg(-0.14);
  const rightLeg = buildLeg(0.14);
  bodyPivot.add(leftLeg, rightLeg);

  // Pelvis
  const pelvis = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.16, 0.26),
    armorMat
  );
  pelvis.position.set(0, 0.79, 0);
  pelvis.castShadow = shadowsEnabled;
  bodyPivot.add(pelvis);

  // Torso + Chest Rig Vest + Mag Pouches (inside upperBodyGroup)
  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.5, 0.28),
    clothMat
  );
  torso.position.set(0, 0.32, 0);
  torso.castShadow = shadowsEnabled;
  upperBodyGroup.add(torso);

  const chestVest = new THREE.Mesh(
    new THREE.BoxGeometry(0.49, 0.4, 0.32),
    armorMat
  );
  chestVest.position.set(0, 0.34, 0.01);
  chestVest.castShadow = shadowsEnabled;
  upperBodyGroup.add(chestVest);

  for (let i = -1; i <= 1; i++) {
    const pouch = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.13, 0.07),
      clothMat
    );
    pouch.position.set(i * 0.12, 0.22, 0.18);
    upperBodyGroup.add(pouch);
  }

  // Backpack & Comms Antenna
  const pack = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.36, 0.15),
    armorMat
  );
  pack.position.set(0, 0.34, -0.2);
  pack.castShadow = shadowsEnabled;
  upperBodyGroup.add(pack);

  const antenna = new THREE.Mesh(
    new THREE.CylinderGeometry(0.01, 0.014, 0.34, 6),
    gunMetalMat
  );
  antenna.position.set(0.12, 0.64, -0.22);
  upperBodyGroup.add(antenna);

  // Head + Ballistic Helmet + Glowing Visor
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.62, 0);
  upperBodyGroup.add(headGroup);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.145, 14, 12),
    clothMat
  );
  head.position.y = 0.11;
  head.castShadow = shadowsEnabled;
  headGroup.add(head);

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.17, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
    armorMat
  );
  helmet.position.y = 0.13;
  helmet.castShadow = shadowsEnabled;
  headGroup.add(helmet);

  const helmetRim = new THREE.Mesh(
    new THREE.BoxGeometry(0.33, 0.055, 0.34),
    armorMat
  );
  helmetRim.position.set(0, 0.13, -0.01);
  headGroup.add(helmetRim);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.068, 0.09),
    visorMaterial
  );
  visor.position.set(0, 0.115, 0.14);
  headGroup.add(visor);

  // Shoulders + Glowing Team Shoulder Patches + Arms Holding Rifle
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.29, 0.51, 0.02);
  upperBodyGroup.add(leftArmPivot);

  const leftPauldron = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.16, 0.2),
    armorMat
  );
  leftPauldron.position.set(-0.02, -0.03, 0);
  leftArmPivot.add(leftPauldron);

  const leftPatch = new THREE.Mesh(
    new THREE.BoxGeometry(0.035, 0.09, 0.12),
    patchMat
  );
  leftPatch.position.set(-0.105, -0.03, 0);
  leftArmPivot.add(leftPatch);

  const leftUpperArm = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.24, 0.13),
    clothMat
  );
  leftUpperArm.position.set(0, -0.14, 0.08);
  leftUpperArm.rotation.x = -0.75;
  leftArmPivot.add(leftUpperArm);

  const leftForearm = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.24, 0.11),
    armorMat
  );
  leftForearm.position.set(0.16, -0.19, 0.26);
  leftForearm.rotation.set(-1.35, 0, -0.52);
  leftArmPivot.add(leftForearm);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.29, 0.51, 0.02);
  upperBodyGroup.add(rightArmPivot);

  const rightPauldron = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.16, 0.2),
    armorMat
  );
  rightPauldron.position.set(0.02, -0.03, 0);
  rightArmPivot.add(rightPauldron);

  const rightPatch = new THREE.Mesh(
    new THREE.BoxGeometry(0.035, 0.09, 0.12),
    patchMat
  );
  rightPatch.position.set(0.105, -0.03, 0);
  rightArmPivot.add(rightPatch);

  const rightUpperArm = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.24, 0.13),
    clothMat
  );
  rightUpperArm.position.set(0, -0.14, 0.07);
  rightUpperArm.rotation.x = -0.68;
  rightArmPivot.add(rightUpperArm);

  const rightForearm = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.24, 0.11),
    armorMat
  );
  rightForearm.position.set(-0.08, -0.2, 0.22);
  rightForearm.rotation.set(-1.32, 0, 0.35);
  rightArmPivot.add(rightForearm);

  // Sniper Rifle Group
  const rifleGroup = new THREE.Group();
  rifleGroup.position.set(0.13, 0.31, 0.34);
  upperBodyGroup.add(rifleGroup);

  const receiver = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.11, 0.54),
    gunMetalMat
  );
  receiver.castShadow = shadowsEnabled;
  rifleGroup.add(receiver);

  const stock = new THREE.Mesh(
    new THREE.BoxGeometry(0.07, 0.13, 0.24),
    armorMat
  );
  stock.position.set(0, -0.02, -0.32);
  rifleGroup.add(stock);

  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.022, 0.72, 10),
    gunMetalMat
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.02, 0.6);
  barrel.castShadow = shadowsEnabled;
  rifleGroup.add(barrel);

  const muzzleBrake = new THREE.Mesh(
    new THREE.BoxGeometry(0.048, 0.048, 0.09),
    gunMetalMat
  );
  muzzleBrake.position.set(0, 0.02, 0.96);
  rifleGroup.add(muzzleBrake);

  const scopeBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.028, 0.28, 10),
    gunMetalMat
  );
  scopeBody.rotation.x = Math.PI / 2;
  scopeBody.position.set(0, 0.09, 0.04);
  rifleGroup.add(scopeBody);

  const scopeLens = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.024, 0.02, 10),
    visorMaterial
  );
  scopeLens.rotation.x = Math.PI / 2;
  scopeLens.position.set(0, 0.09, 0.185);
  rifleGroup.add(scopeLens);

  const muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.position.set(0, 0.02, 1.03);
  rifleGroup.add(muzzleAnchor);

  // Invisible Hitbox Cylinder for exact raycasting
  const hitboxMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(
      SOLDIER_HIT_RADIUS,
      SOLDIER_HIT_RADIUS,
      SOLDIER_HIT_HEIGHT,
      12
    ),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitboxMesh.position.set(0, SOLDIER_HIT_HEIGHT * 0.5, 0);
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
    visorMaterial,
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
  setTopRowTranslucent: (translucent: boolean) => void;
}

export function createBrickWall(
  team: TeamId3D,
  zPos: number,
  textures: ProceduralTextureSet,
  shadowsEnabled = true
): BrickWallBuild {
  const group = new THREE.Group();
  group.name = `brick_wall_${team}`;
  group.position.set(0, 0, zPos);

  const brickMat = new THREE.MeshStandardMaterial({
    map: textures.brickMap,
    bumpMap: textures.brickBump,
    bumpScale: 0.045,
    roughnessMap: textures.brickRoughness,
    roughness: 0.92,
    metalness: 0.04,
  });

  const concreteMat = new THREE.MeshStandardMaterial({
    map: textures.concreteMap,
    bumpMap: textures.concreteBump,
    bumpScale: 0.035,
    roughnessMap: textures.concreteRoughness,
    roughness: 0.95,
    metalness: 0.04,
  });

  const topBrickMat = brickMat.clone();
  topBrickMat.transparent = true;
  topBrickMat.opacity = 1;
  topBrickMat.depthWrite = true;

  const topCapMat = concreteMat.clone();
  topCapMat.transparent = true;
  topCapMat.opacity = 1;
  topCapMat.depthWrite = true;

  const brickGeo = new THREE.BoxGeometry(
    BRICK_WIDTH - BRICK_GAP,
    BRICK_HEIGHT - BRICK_GAP,
    BRICK_DEPTH
  );
  const capGeo = new THREE.BoxGeometry(
    BRICK_WIDTH - BRICK_GAP,
    0.11,
    BRICK_DEPTH + 0.12
  );

  // Flat concrete footing apron strictly below bottom bricks (no overlap)
  const apron = new THREE.Mesh(
    new THREE.BoxGeometry(WALL_SPAN_X + 0.8, 0.02, BRICK_DEPTH + 0.36),
    concreteMat
  );
  apron.position.set(0, 0.01, 0);
  apron.receiveShadow = shadowsEnabled;
  group.add(apron);

  // End concrete pillars positioned clear of outer bricks
  [-WALL_SPAN_X / 2 - 0.38, WALL_SPAN_X / 2 + 0.38].forEach((px) => {
    const pillarH = WALL_ROWS * BRICK_HEIGHT;
    const pillar = new THREE.Mesh(
      new THREE.BoxGeometry(0.64, pillarH, BRICK_DEPTH + 0.22),
      concreteMat
    );
    pillar.position.set(px, pillarH * 0.5, 0);
    pillar.castShadow = shadowsEnabled;
    pillar.receiveShadow = shadowsEnabled;
    group.add(pillar);

    const pillarCap = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.13, BRICK_DEPTH + 0.34),
      concreteMat
    );
    pillarCap.position.set(px, pillarH + 0.085, 0);
    pillarCap.castShadow = shadowsEnabled;
    pillarCap.receiveShadow = shadowsEnabled;
    group.add(pillarCap);
  });

  // Subtle team marker line behind cover wall
  const laneTrimColor = team === 'A' ? 0x22d3ee : 0xc084fc;
  const laneStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(WALL_SPAN_X, 0.12),
    new THREE.MeshBasicMaterial({
      color: laneTrimColor,
      transparent: true,
      opacity: 0.48,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  laneStrip.rotation.x = -Math.PI / 2;
  laneStrip.position.set(0, 0.018, team === 'A' ? 0.65 : -0.65);
  group.add(laneStrip);

  const brickMeshes: THREE.Mesh[] = [];
  const brickRecords: BrickRecord3D[] = [];

  for (let row = 0; row < WALL_ROWS; row++) {
    for (let col = 0; col < WALL_COLS; col++) {
      const id = `${team}_${row}_${col}`;
      const isTopRow = row === 1;

      const mesh = new THREE.Mesh(brickGeo, isTopRow ? topBrickMat : brickMat);
      mesh.position.set(getBrickCenterX(col), getBrickCenterY(row), 0);
      mesh.castShadow = shadowsEnabled;
      mesh.receiveShadow = shadowsEnabled;
      mesh.userData = {
        kind: 'brick',
        brickId: id,
        team,
        row,
        col,
      };

      if (isTopRow) {
        const capMesh = new THREE.Mesh(capGeo, topCapMat);
        capMesh.position.set(0, BRICK_HEIGHT * 0.5 + 0.055, 0);
        capMesh.castShadow = shadowsEnabled;
        capMesh.receiveShadow = shadowsEnabled;
        capMesh.userData = {
          kind: 'brick',
          brickId: id,
          team,
          row,
          col,
        };
        mesh.add(capMesh);
      }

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

  const setTopRowTranslucent = (translucent: boolean) => {
    const targetOpacity = translucent ? 0.25 : 1.0;
    if (topBrickMat.opacity !== targetOpacity) {
      topBrickMat.opacity = targetOpacity;
      topBrickMat.depthWrite = !translucent;
      topCapMat.opacity = targetOpacity;
      topCapMat.depthWrite = !translucent;
    }
  };

  return { group, brickMeshes, brickRecords, setTopRowTranslucent };
}

export interface ArenaEnvironment {
  group: THREE.Group;
  groundMesh: THREE.Mesh;
  dustPoints: THREE.Points;
  updateDust: (dt: number) => void;
}

export function createArenaEnvironment(
  textures: ProceduralTextureSet,
  shadowsEnabled = true
): ArenaEnvironment {
  const group = new THREE.Group();
  group.name = 'arena_environment';

  // Tactical concrete yard ground
  const floorMat = new THREE.MeshStandardMaterial({
    map: textures.groundMap,
    bumpMap: textures.groundBump,
    bumpScale: 0.032,
    roughnessMap: textures.groundRoughness,
    roughness: 0.92,
    metalness: 0.05,
  });
  const groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(64, 64), floorMat);
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.receiveShadow = shadowsEnabled;
  groundMesh.userData = { kind: 'ground' };
  group.add(groundMesh);

  // Outer perimeter yard props (strictly outside the 20-unit shooting lane & soldier zones)
  const concreteMat = new THREE.MeshStandardMaterial({
    map: textures.concreteMap,
    bumpMap: textures.concreteBump,
    bumpScale: 0.035,
    roughnessMap: textures.concreteRoughness,
    roughness: 0.95,
    metalness: 0.04,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.woodMap,
    bumpMap: textures.woodBump,
    bumpScale: 0.03,
    roughness: 0.85,
    metalness: 0.06,
  });
  const barrelMat = new THREE.MeshStandardMaterial({
    map: textures.barrelMap,
    bumpMap: textures.barrelBump,
    bumpScale: 0.03,
    roughness: 0.58,
    metalness: 0.55,
  });
  const sandbagMat = new THREE.MeshStandardMaterial({
    map: textures.sandbagMap,
    bumpMap: textures.sandbagBump,
    bumpScale: 0.03,
    roughness: 0.94,
    metalness: 0.02,
  });

  // 1. Concrete Side Jersey Barriers framing the 20-unit lane
  const barrierGeo = new THREE.BoxGeometry(0.6, 1.05, 5.4);
  const barrierBaseGeo = new THREE.BoxGeometry(0.88, 0.28, 5.42);
  [-13.5, 13.5].forEach((bx) => {
    [-4.8, 4.8].forEach((bz) => {
      const bBody = new THREE.Mesh(barrierGeo, concreteMat);
      bBody.position.set(bx, 0.56, bz);
      bBody.castShadow = shadowsEnabled;
      bBody.receiveShadow = shadowsEnabled;
      group.add(bBody);

      const bBase = new THREE.Mesh(barrierBaseGeo, concreteMat);
      bBase.position.set(bx, 0.14, bz);
      bBase.castShadow = shadowsEnabled;
      bBase.receiveShadow = shadowsEnabled;
      group.add(bBase);
    });
  });

  // 2. Low-Poly Sandbag Stacks along outer flanks
  const bagGeo = new THREE.BoxGeometry(0.96, 0.3, 0.52);
  const stackPositions: [number, number, number][] = [
    [-13.2, 11.4, 0.24],
    [13.2, 11.4, -0.24],
    [-13.2, -11.4, -0.24],
    [13.2, -11.4, 0.24],
  ];
  stackPositions.forEach(([sx, sz, rotY]) => {
    const stack = new THREE.Group();
    stack.position.set(sx, 0, sz);
    stack.rotation.y = rotY;
    for (let row = 0; row < 3; row++) {
      const count = row === 2 ? 1 : 2;
      for (let i = 0; i < count; i++) {
        const bag = new THREE.Mesh(bagGeo, sandbagMat);
        bag.position.set(
          count === 2 ? (i === 0 ? -0.5 : 0.5) : 0,
          0.15 + row * 0.28,
          (row % 2) * 0.04
        );
        bag.rotation.y = (i - 0.5) * 0.08;
        bag.castShadow = shadowsEnabled;
        bag.receiveShadow = shadowsEnabled;
        stack.add(bag);
      }
    }
    group.add(stack);
  });

  // 3. Wooden Ammo Crates along outer flanks
  const crateBigGeo = new THREE.BoxGeometry(1.15, 0.78, 0.9);
  const crateSmallGeo = new THREE.BoxGeometry(0.75, 0.55, 0.75);
  const crateCoords: [number, number, number, boolean][] = [
    [-13.7, 14.5, 0.3, true],
    [-12.6, 15.1, -0.18, false],
    [13.6, -14.2, -0.28, true],
    [13.7, 14.1, 0.42, false],
    [-13.7, -14.6, 0.16, true],
  ];
  crateCoords.forEach(([cx, cz, ry, big]) => {
    const crate = new THREE.Mesh(big ? crateBigGeo : crateSmallGeo, woodMat);
    crate.position.set(cx, big ? 0.39 : 0.275, cz);
    crate.rotation.y = ry;
    crate.castShadow = shadowsEnabled;
    crate.receiveShadow = shadowsEnabled;
    group.add(crate);
  });

  // 4. Rusted Oil Barrels along outer edge
  const barrelGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.12, 14);
  const barrelCoords: [number, number][] = [
    [13.2, 8.6],
    [14.0, 9.1],
    [-13.3, -8.6],
    [-14.1, -7.8],
    [13.8, -10.8],
  ];
  barrelCoords.forEach(([dx, dz]) => {
    const barrel = new THREE.Mesh(barrelGeo, barrelMat);
    barrel.position.set(dx, 0.56, dz);
    barrel.castShadow = shadowsEnabled;
    barrel.receiveShadow = shadowsEnabled;
    group.add(barrel);
  });

  // 5. Outer Perimeter Dusk Lamp Posts
  const postMat = new THREE.MeshStandardMaterial({
    color: '#232832',
    roughness: 0.6,
    metalness: 0.65,
  });
  const lampEmissiveMat = new THREE.MeshStandardMaterial({
    color: '#ffd28a',
    emissive: '#ff9d3b',
    emissiveIntensity: 2.0,
    roughness: 0.2,
  });
  const lampCoords: [number, number][] = [
    [-14.4, 10.0],
    [14.4, -10.0],
  ];
  lampCoords.forEach(([lx, lz]) => {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.12, 6.2, 8),
      postMat
    );
    pole.position.set(lx, 3.1, lz);
    pole.castShadow = shadowsEnabled;
    group.add(pole);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 0.14), postMat);
    arm.position.set(lx + (lx < 0 ? 0.5 : -0.5), 6.12, lz);
    group.add(arm);

    const bulb = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.09, 0.26),
      lampEmissiveMat
    );
    bulb.position.set(lx + (lx < 0 ? 0.95 : -0.95), 6.05, lz);
    group.add(bulb);
  });

  // 6. Floating dusk dust motes
  const dustCount = 140;
  const positions = new Float32Array(dustCount * 3);
  const phases = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 30;
    positions[i * 3 + 1] = 0.4 + Math.random() * 4.8;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 34;
    phases[i] = Math.random() * Math.PI * 2;
  }

  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: '#ffcf9c',
    size: 0.075,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  group.add(dustPoints);

  let dustTime = 0;
  const updateDust = (dt: number) => {
    dustTime += dt;
    const attr = dustGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < dustCount; i++) {
      const phase = phases[i];
      const y = attr.getY(i) + Math.sin(dustTime * 0.7 + phase) * 0.0018;
      const x = attr.getX(i) + Math.cos(dustTime * 0.45 + phase) * 0.0014;
      attr.setXY(i, x, y);
    }
    attr.needsUpdate = true;
  };

  return { group, groundMesh, dustPoints, updateDust };
}
