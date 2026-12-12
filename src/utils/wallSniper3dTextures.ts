import * as THREE from 'three';

export interface ProceduralTextureSet {
  brickMap: THREE.CanvasTexture;
  brickBumpMap: THREE.CanvasTexture;
  concreteFloorMap: THREE.CanvasTexture;
  concreteWallMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(
  renderer: THREE.WebGLRenderer
): ProceduralTextureSet {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);

  // 1. Red-brick & mortar albedo + bump texture
  const brickCanvas = document.createElement('canvas');
  brickCanvas.width = 512;
  brickCanvas.height = 512;
  const bCtx = brickCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const bumpCtx = bumpCanvas.getContext('2d')!;

  // Mortar base
  bCtx.fillStyle = '#9b9187';
  bCtx.fillRect(0, 0, 512, 512);
  bumpCtx.fillStyle = '#2a2a2a';
  bumpCtx.fillRect(0, 0, 512, 512);

  const rows = 8;
  const cols = 4;
  const brickH = 512 / rows;
  const brickW = 512 / cols;
  const mortar = 6;

  const brickTones = ['#943c2c', '#a34532', '#823426', '#ad4f39', '#773124'];

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 1 ? brickW * 0.5 : 0;
    for (let c = -1; c <= cols; c++) {
      const x = c * brickW + offset + mortar * 0.5;
      const y = r * brickH + mortar * 0.5;
      const w = brickW - mortar;
      const h = brickH - mortar;

      const tone = brickTones[(r * 7 + c * 3 + 12) % brickTones.length];
      bCtx.fillStyle = tone;
      bCtx.fillRect(x, y, w, h);

      // Subtle weathered highlight/shadow inside each brick
      bCtx.fillStyle = 'rgba(255, 220, 195, 0.08)';
      bCtx.fillRect(x, y, w, 5);
      bCtx.fillStyle = 'rgba(15, 8, 6, 0.2)';
      bCtx.fillRect(x, y + h - 6, w, 6);

      // Surface grain speckles
      for (let s = 0; s < 18; s++) {
        const sx = x + ((s * 37 + r * 19) % Math.max(1, w - 4));
        const sy = y + ((s * 23 + c * 41) % Math.max(1, h - 4));
        bCtx.fillStyle =
          s % 2 === 0 ? 'rgba(20, 10, 8, 0.16)' : 'rgba(255, 210, 190, 0.08)';
        bCtx.fillRect(sx, sy, 4, 3);
      }

      // Bump raised brick face
      bumpCtx.fillStyle = '#d4d4d4';
      bumpCtx.fillRect(x, y, w, h);
    }
  }

  const brickMap = new THREE.CanvasTexture(brickCanvas);
  brickMap.colorSpace = THREE.SRGBColorSpace;
  brickMap.wrapS = THREE.RepeatWrapping;
  brickMap.wrapT = THREE.RepeatWrapping;
  brickMap.anisotropy = maxAniso;

  const brickBumpMap = new THREE.CanvasTexture(bumpCanvas);
  brickBumpMap.wrapS = THREE.RepeatWrapping;
  brickBumpMap.wrapT = THREE.RepeatWrapping;
  brickBumpMap.anisotropy = maxAniso;

  // 2. Concrete floor tactical grid texture
  const floorCanvas = document.createElement('canvas');
  floorCanvas.width = 512;
  floorCanvas.height = 512;
  const fCtx = floorCanvas.getContext('2d')!;

  fCtx.fillStyle = '#1b2230';
  fCtx.fillRect(0, 0, 512, 512);

  // Subtle concrete noise speckles
  for (let i = 0; i < 2400; i++) {
    const px = (i * 197) % 512;
    const py = (i * 313) % 512;
    fCtx.fillStyle =
      i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.09)';
    fCtx.fillRect(px, py, 2, 2);
  }

  // Expansion slab seams
  fCtx.strokeStyle = 'rgba(10, 14, 22, 0.72)';
  fCtx.lineWidth = 4;
  fCtx.strokeRect(2, 2, 508, 508);

  fCtx.strokeStyle = 'rgba(56, 189, 248, 0.09)';
  fCtx.lineWidth = 2;
  for (let g = 128; g < 512; g += 128) {
    fCtx.beginPath();
    fCtx.moveTo(g, 0);
    fCtx.lineTo(g, 512);
    fCtx.stroke();

    fCtx.beginPath();
    fCtx.moveTo(0, g);
    fCtx.lineTo(512, g);
    fCtx.stroke();
  }

  const concreteFloorMap = new THREE.CanvasTexture(floorCanvas);
  concreteFloorMap.colorSpace = THREE.SRGBColorSpace;
  concreteFloorMap.wrapS = THREE.RepeatWrapping;
  concreteFloorMap.wrapT = THREE.RepeatWrapping;
  concreteFloorMap.repeat.set(22, 22);
  concreteFloorMap.anisotropy = maxAniso;

  // 3. Concrete buttress / curb texture
  const concCanvas = document.createElement('canvas');
  concCanvas.width = 256;
  concCanvas.height = 256;
  const cCtx = concCanvas.getContext('2d')!;
  cCtx.fillStyle = '#475161';
  cCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const x = (i * 97) % 256;
    const y = (i * 151) % 256;
    cCtx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.12)';
    cCtx.fillRect(x, y, 3, 2);
  }
  const concreteWallMap = new THREE.CanvasTexture(concCanvas);
  concreteWallMap.colorSpace = THREE.SRGBColorSpace;
  concreteWallMap.wrapS = THREE.RepeatWrapping;
  concreteWallMap.wrapT = THREE.RepeatWrapping;
  concreteWallMap.anisotropy = maxAniso;

  return {
    brickMap,
    brickBumpMap,
    concreteFloorMap,
    concreteWallMap,
    dispose: () => {
      brickMap.dispose();
      brickBumpMap.dispose();
      concreteFloorMap.dispose();
      concreteWallMap.dispose();
    },
  };
}
