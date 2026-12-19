import * as THREE from 'three';

export interface TestTextureSet {
  brickMap: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
  brickRoughness: THREE.CanvasTexture;
  concreteMap: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  concreteRoughness: THREE.CanvasTexture;
  groundMap: THREE.CanvasTexture;
  groundBump: THREE.CanvasTexture;
  groundRoughness: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  barrelMap: THREE.CanvasTexture;
  barrelBump: THREE.CanvasTexture;
  sandbagMap: THREE.CanvasTexture;
  sandbagBump: THREE.CanvasTexture;
  scorchMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable');
  }
  return [canvas, ctx];
}

function seededNoise(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createTestTextures(maxAnisotropy: number): TestTextureSet {
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));
  const rand = seededNoise(94217);

  // ------------------------------------------------------------------
  // 1. Red-Brick & Mortar PBR Textures (map + bump + roughness)
  // ------------------------------------------------------------------
  const [bColCanvas, bCol] = makeCanvas(512, 256);
  const [bBumpCanvas, bBump] = makeCanvas(512, 256);
  const [bRoughCanvas, bRough] = makeCanvas(512, 256);

  // Mortar base
  bCol.fillStyle = '#736c63';
  bCol.fillRect(0, 0, 512, 256);
  bBump.fillStyle = '#262626';
  bBump.fillRect(0, 0, 512, 256);
  bRough.fillStyle = '#f2f2f2'; // Mortar very rough (~0.95)
  bRough.fillRect(0, 0, 512, 256);

  const brickRows = 4;
  const brickCols = 4;
  const rowH = 256 / brickRows;
  const colW = 512 / brickCols;
  const mortar = 7;

  for (let r = 0; r < brickRows; r++) {
    const offset = r % 2 === 1 ? colW * 0.5 : 0;
    for (let c = -1; c <= brickCols; c++) {
      const x = c * colW + offset;
      const y = r * rowH;

      // Varied warm terracotta / weathered red-brick tones
      const toneShift = Math.floor((rand() - 0.5) * 30);
      const red = Math.min(198, Math.max(115, 152 + toneShift));
      const green = Math.min(92, Math.max(46, 65 + Math.floor(toneShift * 0.45)));
      const blue = Math.min(72, Math.max(36, 48 + Math.floor(toneShift * 0.35)));

      bCol.fillStyle = `rgb(${red}, ${green}, ${blue})`;
      bCol.fillRect(x + mortar, y + mortar, colW - mortar * 2, rowH - mortar * 2);

      // Subtle bevel top highlight & bottom shade on brick
      bCol.fillStyle = 'rgba(255, 210, 175, 0.14)';
      bCol.fillRect(x + mortar, y + mortar, colW - mortar * 2, 4);
      bCol.fillStyle = 'rgba(20, 12, 10, 0.24)';
      bCol.fillRect(x + mortar, y + rowH - mortar - 5, colW - mortar * 2, 5);

      // Bump height for raised brick face
      const bVal = 195 + Math.floor((rand() - 0.5) * 34);
      bBump.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bBump.fillRect(x + mortar, y + mortar, colW - mortar * 2, rowH - mortar * 2);

      // Roughness variation per brick (0.74..0.88)
      const rVal = 188 + Math.floor(rand() * 38);
      bRough.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      bRough.fillRect(x + mortar, y + mortar, colW - mortar * 2, rowH - mortar * 2);

      // Weathering pits & clay speckles inside brick
      for (let s = 0; s < 32; s++) {
        const sx = x + mortar + rand() * (colW - mortar * 2 - 4);
        const sy = y + mortar + rand() * (rowH - mortar * 2 - 4);
        const sw = 2 + rand() * 5;
        const sh = 1.5 + rand() * 3;
        const dark = rand() > 0.35;
        bCol.fillStyle = dark ? 'rgba(32, 16, 12, 0.24)' : 'rgba(220, 165, 130, 0.15)';
        bCol.fillRect(sx, sy, sw, sh);
        bBump.fillStyle = dark ? 'rgba(85,85,85,0.4)' : 'rgba(235,235,235,0.28)';
        bBump.fillRect(sx, sy, sw, sh);
      }
    }
  }

  // ------------------------------------------------------------------
  // 2. Weathered Concrete Caps & Barriers
  // ------------------------------------------------------------------
  const [cColCanvas, cCol] = makeCanvas(256, 256);
  const [cBumpCanvas, cBump] = makeCanvas(256, 256);
  const [cRoughCanvas, cRough] = makeCanvas(256, 256);

  cCol.fillStyle = '#7b7f82';
  cCol.fillRect(0, 0, 256, 256);
  cBump.fillStyle = '#8a8a8a';
  cBump.fillRect(0, 0, 256, 256);
  cRough.fillStyle = '#d4d4d4';
  cRough.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 650; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const sz = 1 + rand() * 4;
    const dark = rand() > 0.48;
    cCol.fillStyle = dark ? 'rgba(42, 44, 48, 0.2)' : 'rgba(195, 200, 205, 0.14)';
    cCol.fillRect(x, y, sz, sz);
    cBump.fillStyle = dark ? 'rgba(55,55,55,0.28)' : 'rgba(215,215,215,0.22)';
    cBump.fillRect(x, y, sz, sz);
    cRough.fillStyle = dark ? 'rgba(235,235,235,0.25)' : 'rgba(175,175,175,0.25)';
    cRough.fillRect(x, y, sz, sz);
  }
  // Subtle grime stains & hairline cracks on concrete
  cCol.strokeStyle = 'rgba(35, 36, 40, 0.35)';
  cCol.lineWidth = 1.5;
  cBump.strokeStyle = 'rgba(30, 30, 30, 0.65)';
  cBump.lineWidth = 1.5;
  for (let k = 0; k < 4; k++) {
    let cx = rand() * 256;
    let cy = rand() * 256;
    cCol.beginPath();
    cBump.beginPath();
    cCol.moveTo(cx, cy);
    cBump.moveTo(cx, cy);
    for (let step = 0; step < 6; step++) {
      cx += (rand() - 0.5) * 38;
      cy += (rand() - 0.5) * 38;
      cCol.lineTo(cx, cy);
      cBump.lineTo(cx, cy);
    }
    cCol.stroke();
    cBump.stroke();
  }

  // ------------------------------------------------------------------
  // 3. Tactical Concrete Yard Ground (Expansion Joints, Dirt, Lane Lines)
  // ------------------------------------------------------------------
  const [gColCanvas, gCol] = makeCanvas(1024, 1024);
  const [gBumpCanvas, gBump] = makeCanvas(1024, 1024);
  const [gRoughCanvas, gRough] = makeCanvas(1024, 1024);

  gCol.fillStyle = '#474c54';
  gCol.fillRect(0, 0, 1024, 1024);
  gBump.fillStyle = '#929292';
  gBump.fillRect(0, 0, 1024, 1024);
  gRough.fillStyle = '#cfcfcf';
  gRough.fillRect(0, 0, 1024, 1024);

  // Concrete aggregate & subtle warm dusk dust patches
  for (let i = 0; i < 40; i++) {
    const px = rand() * 1024;
    const py = rand() * 1024;
    const rad = 45 + rand() * 110;
    const grad = gCol.createRadialGradient(px, py, 6, px, py, rad);
    if (rand() > 0.45) {
      grad.addColorStop(0, 'rgba(92, 78, 64, 0.28)');
      grad.addColorStop(1, 'rgba(92, 78, 64, 0)');
    } else {
      grad.addColorStop(0, 'rgba(32, 36, 42, 0.26)');
      grad.addColorStop(1, 'rgba(32, 36, 42, 0)');
    }
    gCol.fillStyle = grad;
    gCol.fillRect(px - rad, py - rad, rad * 2, rad * 2);

    const rGrad = gRough.createRadialGradient(px, py, 6, px, py, rad);
    rGrad.addColorStop(0, 'rgba(245, 245, 245, 0.3)');
    rGrad.addColorStop(1, 'rgba(200, 200, 200, 0)');
    gRough.fillStyle = rGrad;
    gRough.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }

  for (let i = 0; i < 4500; i++) {
    const x = rand() * 1024;
    const y = rand() * 1024;
    const sz = 1 + rand() * 2.5;
    const dark = rand() > 0.48;
    gCol.fillStyle = dark ? 'rgba(22, 25, 30, 0.22)' : 'rgba(135, 140, 148, 0.14)';
    gCol.fillRect(x, y, sz, sz);
    gBump.fillStyle = dark ? 'rgba(55, 55, 55, 0.24)' : 'rgba(215, 215, 215, 0.2)';
    gBump.fillRect(x, y, sz, sz);
  }

  // Cracked expansion joints (grid of concrete slabs)
  const gridStep = 128;
  gCol.strokeStyle = 'rgba(20, 23, 28, 0.72)';
  gCol.lineWidth = 3;
  gBump.strokeStyle = 'rgba(22, 22, 22, 0.9)';
  gBump.lineWidth = 4;
  for (let pos = 0; pos <= 1024; pos += gridStep) {
    gCol.beginPath();
    gCol.moveTo(pos, 0);
    gCol.lineTo(pos, 1024);
    gCol.stroke();

    gCol.beginPath();
    gCol.moveTo(0, pos);
    gCol.lineTo(1024, pos);
    gCol.stroke();

    gBump.beginPath();
    gBump.moveTo(pos, 0);
    gBump.lineTo(pos, 1024);
    gBump.stroke();

    gBump.beginPath();
    gBump.moveTo(0, pos);
    gBump.lineTo(1024, pos);
    gBump.stroke();
  }

  // Organic hairline slab cracks branching off joints
  gCol.strokeStyle = 'rgba(18, 20, 24, 0.55)';
  gCol.lineWidth = 1.6;
  gBump.strokeStyle = 'rgba(30, 30, 30, 0.75)';
  gBump.lineWidth = 2;
  for (let c = 0; c < 18; c++) {
    let cx = Math.floor(rand() * 8) * gridStep;
    let cy = rand() * 1024;
    if (rand() > 0.5) {
      const tmp = cx;
      cx = rand() * 1024;
      cy = Math.floor(tmp / gridStep) * gridStep;
    }
    gCol.beginPath();
    gBump.beginPath();
    gCol.moveTo(cx, cy);
    gBump.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (rand() - 0.5) * 44;
      cy += (rand() - 0.5) * 44;
      gCol.lineTo(cx, cy);
      gBump.lineTo(cx, cy);
    }
    gCol.stroke();
    gBump.stroke();
  }

  // Painted shooting-lane markings (weathered center dashed yellow line & side lane edges)
  gCol.save();
  // Center divider line (y = 512)
  gCol.fillStyle = 'rgba(218, 165, 58, 0.42)';
  for (let x = 40; x < 984; x += 64) {
    gCol.fillRect(x, 507, 36, 10);
  }
  // Subtle flank lane border lines
  gCol.fillStyle = 'rgba(205, 212, 222, 0.24)';
  gCol.fillRect(108, 60, 8, 904);
  gCol.fillRect(908, 60, 8, 904);
  // Subtle painted range chevron ticks along center
  gCol.fillStyle = 'rgba(218, 165, 58, 0.22)';
  for (let y = 160; y <= 864; y += 176) {
    gCol.fillRect(116, y, 22, 4);
    gCol.fillRect(886, y, 22, 4);
  }
  gCol.restore();

  // ------------------------------------------------------------------
  // 4. Wooden Ammo Crate Planks
  // ------------------------------------------------------------------
  const [wColCanvas, wCol] = makeCanvas(256, 256);
  const [wBumpCanvas, wBump] = makeCanvas(256, 256);
  wCol.fillStyle = '#755436';
  wCol.fillRect(0, 0, 256, 256);
  wBump.fillStyle = '#999999';
  wBump.fillRect(0, 0, 256, 256);

  for (let p = 0; p < 4; p++) {
    const py = p * 64;
    const tone = Math.floor((rand() - 0.5) * 18);
    wCol.fillStyle = `rgb(${115 + tone}, ${82 + Math.floor(tone * 0.7)}, ${52 + Math.floor(tone * 0.5)})`;
    wCol.fillRect(0, py + 2, 256, 60);
    wCol.fillStyle = 'rgba(22, 14, 8, 0.65)';
    wCol.fillRect(0, py, 256, 3);
    wBump.fillStyle = '#252525';
    wBump.fillRect(0, py, 256, 3);

    for (let g = 0; g < 18; g++) {
      wCol.fillStyle = 'rgba(40, 25, 12, 0.22)';
      wCol.fillRect(0, py + 4 + rand() * 54, 256, 1.5);
    }
  }
  // Olive-drab stencil stripe & crate frame border
  wCol.strokeStyle = '#3b3326';
  wCol.lineWidth = 14;
  wCol.strokeRect(7, 7, 242, 242);
  wCol.fillStyle = 'rgba(218, 178, 86, 0.55)';
  wCol.fillRect(74, 114, 108, 14);

  // ------------------------------------------------------------------
  // 5. Rusted Oil Barrel Metal
  // ------------------------------------------------------------------
  const [rColCanvas, rCol] = makeCanvas(256, 256);
  const [rBumpCanvas, rBump] = makeCanvas(256, 256);
  rCol.fillStyle = '#47565d';
  rCol.fillRect(0, 0, 256, 256);
  rBump.fillStyle = '#888888';
  rBump.fillRect(0, 0, 256, 256);

  // Hazard stripe band
  rCol.fillStyle = '#a44d2a';
  rCol.fillRect(0, 98, 256, 48);
  // Rust blotches
  for (let i = 0; i < 65; i++) {
    const rx = rand() * 256;
    const ry = rand() * 256;
    const rw = 6 + rand() * 26;
    const rh = 4 + rand() * 18;
    rCol.fillStyle = 'rgba(118, 56, 28, 0.42)';
    rCol.fillRect(rx, ry, rw, rh);
    rBump.fillStyle = 'rgba(60, 60, 60, 0.35)';
    rBump.fillRect(rx, ry, rw, rh);
  }

  // ------------------------------------------------------------------
  // 6. Woven Burlap Sandbag Texture
  // ------------------------------------------------------------------
  const [sColCanvas, sCol] = makeCanvas(128, 128);
  const [sBumpCanvas, sBump] = makeCanvas(128, 128);
  sCol.fillStyle = '#978568';
  sCol.fillRect(0, 0, 128, 128);
  sBump.fillStyle = '#808080';
  sBump.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 4) {
    sCol.fillStyle = y % 8 === 0 ? 'rgba(55, 44, 30, 0.16)' : 'rgba(220, 204, 175, 0.12)';
    sCol.fillRect(0, y, 128, 2);
    sBump.fillStyle = y % 8 === 0 ? '#686868' : '#a8a8a8';
    sBump.fillRect(0, y, 128, 2);
  }
  for (let x = 0; x < 128; x += 4) {
    sCol.fillStyle = x % 8 === 0 ? 'rgba(55, 44, 30, 0.12)' : 'rgba(220, 204, 175, 0.1)';
    sCol.fillRect(x, 0, 2, 128);
  }

  // ------------------------------------------------------------------
  // 7. Scorch / Impact Decal Texture
  // ------------------------------------------------------------------
  const [scCanvas, scCtx] = makeCanvas(128, 128);
  const scGrad = scCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
  scGrad.addColorStop(0, 'rgba(12, 10, 9, 0.92)');
  scGrad.addColorStop(0.42, 'rgba(28, 22, 18, 0.65)');
  scGrad.addColorStop(0.78, 'rgba(42, 34, 28, 0.22)');
  scGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  scCtx.fillStyle = scGrad;
  scCtx.fillRect(0, 0, 128, 128);

  const brickMap = finalizeTexture(bColCanvas, true, aniso, 1, 1);
  const brickBump = finalizeTexture(bBumpCanvas, false, aniso, 1, 1);
  const brickRoughness = finalizeTexture(bRoughCanvas, false, aniso, 1, 1);

  const concreteMap = finalizeTexture(cColCanvas, true, aniso, 1, 1);
  const concreteBump = finalizeTexture(cBumpCanvas, false, aniso, 1, 1);
  const concreteRoughness = finalizeTexture(cRoughCanvas, false, aniso, 1, 1);

  const groundMap = finalizeTexture(gColCanvas, true, aniso, 1, 1);
  const groundBump = finalizeTexture(gBumpCanvas, false, aniso, 1, 1);
  const groundRoughness = finalizeTexture(gRoughCanvas, false, aniso, 1, 1);

  const woodMap = finalizeTexture(wColCanvas, true, aniso, 1, 1);
  const woodBump = finalizeTexture(wBumpCanvas, false, aniso, 1, 1);

  const barrelMap = finalizeTexture(rColCanvas, true, aniso, 1, 1);
  const barrelBump = finalizeTexture(rBumpCanvas, false, aniso, 1, 1);

  const sandbagMap = finalizeTexture(sColCanvas, true, aniso, 2, 2);
  const sandbagBump = finalizeTexture(sBumpCanvas, false, aniso, 2, 2);

  const scorchMap = new THREE.CanvasTexture(scCanvas);
  scorchMap.colorSpace = THREE.SRGBColorSpace;
  scorchMap.needsUpdate = true;

  return {
    brickMap,
    brickBump,
    brickRoughness,
    concreteMap,
    concreteBump,
    concreteRoughness,
    groundMap,
    groundBump,
    groundRoughness,
    woodMap,
    woodBump,
    barrelMap,
    barrelBump,
    sandbagMap,
    sandbagBump,
    scorchMap,
    dispose: () => {
      brickMap.dispose();
      brickBump.dispose();
      brickRoughness.dispose();
      concreteMap.dispose();
      concreteBump.dispose();
      concreteRoughness.dispose();
      groundMap.dispose();
      groundBump.dispose();
      groundRoughness.dispose();
      woodMap.dispose();
      woodBump.dispose();
      barrelMap.dispose();
      barrelBump.dispose();
      sandbagMap.dispose();
      sandbagBump.dispose();
      scorchMap.dispose();
    },
  };
}
