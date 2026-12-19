import * as THREE from 'three';
import type { TestTeamId, TestUnitId } from '../types/ws3dTest';
import {
  BRICK_D,
  BRICK_GAP,
  BRICK_H,
  BRICK_W,
  SOLDIER_HIT_HEIGHT,
  SOLDIER_HIT_RADIUS,
  WALL_COLS,
  WALL_ROWS,
  WALL_SPAN_X,
  WALL_Z_A,
  WALL_Z_B,
  getBrickWorldCenter,
} from './ws3dTestEngine';
import type { TestTextureSet } from './ws3dTestTextures';

export interface TestSoldierRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  rifleGroup: THREE.Group;
  muzzleAnchor: THREE.Object3D;
  statusRing: THREE.Mesh;
  visorMat: THREE.MeshStandardMaterial;
  patchMats: THREE.MeshStandardMaterial[];
  hitCylinder: THREE.Mesh;
}

export interface TestBrickVisual {
  id: string;
  team: TestTeamId;
  row: number;
  col: number;
  group: THREE.Group;
  brickMesh: THREE.Mesh;
  capMesh: THREE.Mesh | null;
}

/**
 * Gradient sunset/dusk sky dome: warm amber horizon blending into deep slate-blue zenith
 */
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

export function buildTestSoldierRig(
  unitId: TestUnitId,
  team: TestTeamId,
  shadowsEnabled: boolean
): TestSoldierRig {
  const isTeamA = team === 'A';
  const accentHex = isTeamA ? '#22d3ee' : '#ef4444'; // Cyan vs Red/Crimson
  const armorHex = isTeamA ? '#1f2b3a' : '#2f2026';
  const clothHex = isTeamA ? '#283645' : '#3a282c';

  const root = new THREE.Group();
  root.name = `Soldier_${unitId}`;

  // Contact shadow disc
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

  // Tactical ground status ring
  const ringGeo = new THREE.RingGeometry(0.5, 0.59, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: unitId === 'A1' ? 0.85 : isTeamA ? 0.4 : 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const statusRing = new THREE.Mesh(ringGeo, ringMat);
  statusRing.position.y = 0.022;
  root.add(statusRing);

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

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
  const visorMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.5,
    roughness: 0.18,
    metalness: 0.45,
  });
  const patchMatL = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.35,
    roughness: 0.28,
    metalness: 0.2,
  });
  const patchMatR = patchMatL.clone();

  // Legs (articulated for stride)
  const buildLeg = (xOff: number): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(xOff, 0.76, 0);

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.36, 0.18), clothMat);
    thigh.position.y = -0.18;
    thigh.castShadow = shadowsEnabled;
    legPivot.add(thigh);

    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.2), armorMat);
    kneePad.position.set(0, -0.36, 0.02);
    legPivot.add(kneePad);

    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.32, 0.16), clothMat);
    shin.position.y = -0.52;
    shin.castShadow = shadowsEnabled;
    legPivot.add(shin);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.13, 0.25), bootMat);
    boot.position.set(0, -0.69, 0.04);
    boot.castShadow = shadowsEnabled;
    legPivot.add(boot);

    return legPivot;
  };

  const leftLegPivot = buildLeg(-0.14);
  const rightLegPivot = buildLeg(0.14);
  bodyPivot.add(leftLegPivot, rightLegPivot);

  // Pelvis & Tactical Belt
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, 0.26), armorMat);
  pelvis.position.set(0, 0.79, 0);
  pelvis.castShadow = shadowsEnabled;
  bodyPivot.add(pelvis);

  // Torso + Chest Rig Vest
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.5, 0.28), clothMat);
  torso.position.set(0, 1.08, 0);
  torso.castShadow = shadowsEnabled;
  bodyPivot.add(torso);

  const chestVest = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.4, 0.32), armorMat);
  chestVest.position.set(0, 1.1, 0.01);
  chestVest.castShadow = shadowsEnabled;
  bodyPivot.add(chestVest);

  // Mag pouches on front vest
  for (let i = -1; i <= 1; i++) {
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.13, 0.07), clothMat);
    pouch.position.set(i * 0.12, 0.98, 0.18);
    bodyPivot.add(pouch);
  }

  // Backpack & Comms Antenna
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.15), armorMat);
  pack.position.set(0, 1.1, -0.2);
  pack.castShadow = shadowsEnabled;
  bodyPivot.add(pack);

  const antenna = new THREE.Mesh(
    new THREE.CylinderGeometry(0.01, 0.014, 0.34, 6),
    gunMetalMat
  );
  antenna.position.set(0.12, 1.4, -0.22);
  bodyPivot.add(antenna);

  // Head + Ballistic Helmet + Glowing Visor
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.38, 0);
  bodyPivot.add(headPivot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 12), clothMat);
  head.position.y = 0.11;
  head.castShadow = shadowsEnabled;
  headPivot.add(head);

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.17, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
    armorMat
  );
  helmet.position.y = 0.13;
  helmet.castShadow = shadowsEnabled;
  headPivot.add(helmet);

  const helmetRim = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.055, 0.34), armorMat);
  helmetRim.position.set(0, 0.13, -0.01);
  headPivot.add(helmetRim);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.068, 0.09), visorMat);
  visor.position.set(0, 0.115, 0.14);
  headPivot.add(visor);

  // Shoulders + Glowing Team Shoulder Patches + Arms Holding Rifle
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.29, 1.27, 0.02);
  bodyPivot.add(leftArmPivot);

  const leftPauldron = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.2), armorMat);
  leftPauldron.position.set(-0.02, -0.03, 0);
  leftArmPivot.add(leftPauldron);

  const leftPatch = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.09, 0.12), patchMatL);
  leftPatch.position.set(-0.105, -0.03, 0);
  leftArmPivot.add(leftPatch);

  const leftUpperArm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 0.13), clothMat);
  leftUpperArm.position.set(0, -0.14, 0.08);
  leftUpperArm.rotation.x = -0.75;
  leftArmPivot.add(leftUpperArm);

  const leftForearm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.24, 0.11), armorMat);
  leftForearm.position.set(0.16, -0.19, 0.26);
  leftForearm.rotation.set(-1.35, 0, -0.52);
  leftArmPivot.add(leftForearm);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.29, 1.27, 0.02);
  bodyPivot.add(rightArmPivot);

  const rightPauldron = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.2), armorMat);
  rightPauldron.position.set(0.02, -0.03, 0);
  rightArmPivot.add(rightPauldron);

  const rightPatch = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.09, 0.12), patchMatR);
  rightPatch.position.set(0.105, -0.03, 0);
  rightArmPivot.add(rightPatch);

  const rightUpperArm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 0.13), clothMat);
  rightUpperArm.position.set(0, -0.14, 0.07);
  rightUpperArm.rotation.x = -0.68;
  rightArmPivot.add(rightUpperArm);

  const rightForearm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.24, 0.11), armorMat);
  rightForearm.position.set(-0.08, -0.2, 0.22);
  rightForearm.rotation.set(-1.32, 0, 0.35);
  rightArmPivot.add(rightForearm);

  // Sniper Rifle Group
  const rifleGroup = new THREE.Group();
  rifleGroup.position.set(0.13, 1.07, 0.34);
  bodyPivot.add(rifleGroup);

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.54), gunMetalMat);
  receiver.castShadow = shadowsEnabled;
  rifleGroup.add(receiver);

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.13, 0.24), armorMat);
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

  const muzzleBrake = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.048, 0.09), gunMetalMat);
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
    visorMat
  );
  scopeLens.rotation.x = Math.PI / 2;
  scopeLens.position.set(0, 0.09, 0.185);
  rifleGroup.add(scopeLens);

  const muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.position.set(0, 0.02, 1.03);
  rifleGroup.add(muzzleAnchor);

  // Invisible Hitbox Cylinder for exact raycasting
  const hitGeo = new THREE.CylinderGeometry(
    SOLDIER_HIT_RADIUS,
    SOLDIER_HIT_RADIUS,
    SOLDIER_HIT_HEIGHT,
    12
  );
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitCylinder = new THREE.Mesh(hitGeo, hitMat);
  hitCylinder.position.set(0, SOLDIER_HIT_HEIGHT * 0.5, 0);
  hitCylinder.userData = { hitKind: 'soldier', unitId };
  root.add(hitCylinder);

  return {
    root,
    bodyPivot,
    headPivot,
    leftLegPivot,
    rightLegPivot,
    leftArmPivot,
    rightArmPivot,
    rifleGroup,
    muzzleAnchor,
    statusRing,
    visorMat,
    patchMats: [patchMatL, patchMatR],
    hitCylinder,
  };
}

/**
 * Builds both 2x12 destructible red-brick walls with weathered concrete curbs, pillars, and top caps
 */
export function buildTestWalls(
  textures: TestTextureSet,
  shadowsEnabled: boolean
): {
  wallGroup: THREE.Group;
  brickVisuals: TestBrickVisual[];
  setOwnTopWallTranslucent: (translucent: boolean) => void;
} {
  const wallGroup = new THREE.Group();
  const brickVisuals: TestBrickVisual[] = [];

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

  // Dedicated material for Team A's top row so it becomes translucent (opacity 0.25) during Shoot Phase
  const wallATopBrickMat = brickMat.clone();
  wallATopBrickMat.transparent = true;
  wallATopBrickMat.opacity = 1;
  wallATopBrickMat.depthWrite = true;

  const wallATopCapMat = concreteMat.clone();
  wallATopCapMat.transparent = true;
  wallATopCapMat.opacity = 1;
  wallATopCapMat.depthWrite = true;

  const brickGeo = new THREE.BoxGeometry(
    BRICK_W - BRICK_GAP,
    BRICK_H - BRICK_GAP,
    BRICK_D
  );
  const capGeo = new THREE.BoxGeometry(
    BRICK_W - BRICK_GAP,
    0.11,
    BRICK_D + 0.12
  );

  (['A', 'B'] as TestTeamId[]).forEach((team) => {
    const z = team === 'A' ? WALL_Z_A : WALL_Z_B;

    // Flat concrete footing apron strictly below bottom bricks (no overlap)
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(WALL_SPAN_X + 0.8, 0.02, BRICK_D + 0.36),
      concreteMat
    );
    apron.position.set(0, 0.01, z);
    apron.receiveShadow = shadowsEnabled;
    wallGroup.add(apron);

    // End concrete pillars positioned clear of outer bricks
    [-WALL_SPAN_X / 2 - 0.38, WALL_SPAN_X / 2 + 0.38].forEach((px) => {
      const pillarH = WALL_ROWS * BRICK_H;
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.64, pillarH, BRICK_D + 0.22),
        concreteMat
      );
      pillar.position.set(px, pillarH * 0.5, z);
      pillar.castShadow = shadowsEnabled;
      pillar.receiveShadow = shadowsEnabled;
      wallGroup.add(pillar);

      const pillarCap = new THREE.Mesh(
        new THREE.BoxGeometry(0.76, 0.13, BRICK_D + 0.34),
        concreteMat
      );
      pillarCap.position.set(px, pillarH + 0.085, z);
      pillarCap.castShadow = shadowsEnabled;
      pillarCap.receiveShadow = shadowsEnabled;
      wallGroup.add(pillarCap);
    });

    // 24 destructible brick blocks + concrete top caps
    for (let row = 0; row < WALL_ROWS; row++) {
      for (let col = 0; col < WALL_COLS; col++) {
        const id = `${team}_${row}_${col}`;
        const center = getBrickWorldCenter(team, row, col);
        const isOwnTop = team === 'A' && row === 1;

        const group = new THREE.Group();
        group.position.set(center.x, center.y, center.z);

        const brickMesh = new THREE.Mesh(
          brickGeo,
          isOwnTop ? wallATopBrickMat : brickMat
        );
        brickMesh.castShadow = shadowsEnabled;
        brickMesh.receiveShadow = shadowsEnabled;
        brickMesh.userData = { hitKind: 'brick', brickId: id, team, row, col };
        group.add(brickMesh);

        let capMesh: THREE.Mesh | null = null;
        if (row === 1) {
          capMesh = new THREE.Mesh(
            capGeo,
            isOwnTop ? wallATopCapMat : concreteMat
          );
          capMesh.position.set(0, BRICK_H * 0.5 + 0.055, 0);
          capMesh.castShadow = shadowsEnabled;
          capMesh.receiveShadow = shadowsEnabled;
          capMesh.userData = { hitKind: 'brick', brickId: id, team, row, col };
          group.add(capMesh);
        }

        wallGroup.add(group);
        brickVisuals.push({ id, team, row, col, group, brickMesh, capMesh });
      }
    }
  });

  const setOwnTopWallTranslucent = (translucent: boolean) => {
    const targetOpacity = translucent ? 0.25 : 1.0;
    if (wallATopBrickMat.opacity !== targetOpacity) {
      wallATopBrickMat.opacity = targetOpacity;
      wallATopBrickMat.depthWrite = !translucent;
      wallATopCapMat.opacity = targetOpacity;
      wallATopCapMat.depthWrite = !translucent;
    }
  };

  return { wallGroup, brickVisuals, setOwnTopWallTranslucent };
}

/**
 * Environmental props along outer edges: sandbag stacks, wooden ammo crates,
 * rusted oil barrels, and concrete side barriers
 */
export function buildTestYardProps(
  textures: TestTextureSet,
  shadowsEnabled: boolean
): THREE.Group {
  const props = new THREE.Group();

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

  // 1. Concrete Side Jersey Barriers framing the 20-unit shooting lane (outside +/-13.4m)
  const barrierGeo = new THREE.BoxGeometry(0.6, 1.05, 5.4);
  const barrierBaseGeo = new THREE.BoxGeometry(0.88, 0.28, 5.42);
  [-13.5, 13.5].forEach((bx) => {
    [-4.8, 4.8].forEach((bz) => {
      const bBody = new THREE.Mesh(barrierGeo, concreteMat);
      bBody.position.set(bx, 0.56, bz);
      bBody.castShadow = shadowsEnabled;
      bBody.receiveShadow = shadowsEnabled;
      props.add(bBody);

      const bBase = new THREE.Mesh(barrierBaseGeo, concreteMat);
      bBase.position.set(bx, 0.14, bz);
      bBase.castShadow = shadowsEnabled;
      bBase.receiveShadow = shadowsEnabled;
      props.add(bBase);
    });
  });

  // 2. Low-Poly Sandbag Stacks along outer flanks (clear of +/-11m soldier zone)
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
    props.add(stack);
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
    props.add(crate);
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
    props.add(barrel);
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
    props.add(pole);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 0.14), postMat);
    arm.position.set(lx + (lx < 0 ? 0.5 : -0.5), 6.12, lz);
    props.add(arm);

    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.09, 0.26), lampEmissiveMat);
    bulb.position.set(lx + (lx < 0 ? 0.95 : -0.95), 6.05, lz);
    props.add(bulb);
  });

  return props;
}
