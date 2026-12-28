import * as THREE from 'three';

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

function configureTexture(tex: THREE.CanvasTexture, repeatX = 1, repeatY = 1, isColor = true): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Deterministic fast PRNG for crisp consistent procedural textures */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Convert a grayscale heightfield canvas into a true RGB tangent-space Normal Map using a 3x3 Sobel filter.
 * Dramatically elevates surface micro-relief under directional sunlight & PBR IBL reflections!
 */
function heightCanvasToNormalMap(
  heightCanvas: HTMLCanvasElement,
  strength = 2.4,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const { canvas: nCanvas, ctx: nCtx } = makeCanvas(w, h);
  const dstImg = nCtx.createImageData(w, h);
  const dst = dstImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round(((dy * invLen) * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round(((dz * invLen) * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  nCtx.putImageData(dstImg, 0, 0);
  return configureTexture(new THREE.CanvasTexture(nCanvas), repeatX, repeatY, false);
}

/**
 * Procedural dual-track ballast + concrete sleeper texture with true Normal Map & Roughness Map.
 * U spans across single track width (~3.4m), V runs along track (~2.4m = 4 sleepers).
 */
export function createTrackBedTexture(snowy = false): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);
  const { canvas: bCanvas, ctx: bCtx } = makeCanvas(w, h);
  const { canvas: rCanvas, ctx: rCtx } = makeCanvas(w, h);
  const rand = mulberry32(4211);

  // Base crushed granite ballast fill
  ctx.fillStyle = snowy ? '#8e98a3' : '#52504c';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#484848';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = snowy ? '#d8d8d8' : '#ebebeb';
  rCtx.fillRect(0, 0, w, h);

  // Layered angular crushed granite gravel stones (high-frequency tactile ballast!)
  for (let i = 0; i < 8200; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 1.4 + rand() * 3.9;
    const shade = snowy
      ? 145 + Math.floor(rand() * 82)
      : 50 + Math.floor(rand() * 76);
    const tint = snowy ? 8 : Math.floor((rand() - 0.45) * 16);
    ctx.fillStyle = `rgb(${shade + tint},${shade},${shade - (snowy ? -10 : 5)})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.58 + rand() * 0.5), rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();

    const bVal = 55 + Math.floor(rand() * 170);
    bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    bCtx.fillRect(x, y, r * 1.15, r * 1.15);
  }

  // Subtle dark center oil/brake-dust strip between rails (slightly lower roughness!)
  const centerGrad = ctx.createLinearGradient(w * 0.25, 0, w * 0.75, 0);
  centerGrad.addColorStop(0, 'rgba(30,26,22,0)');
  centerGrad.addColorStop(0.5, snowy ? 'rgba(65,70,78,0.34)' : 'rgba(26,20,16,0.46)');
  centerGrad.addColorStop(1, 'rgba(30,26,22,0)');
  ctx.fillStyle = centerGrad;
  ctx.fillRect(w * 0.25, 0, w * 0.5, h);

  // 4 Prestressed concrete sleepers per tile (0.6m real sleeper spacing)
  const sleeperCount = 4;
  const sleeperStep = h / sleeperCount;
  const sleeperX = w * 0.14;
  const sleeperW = w * 0.72;
  const sleeperH = 38;

  for (let i = 0; i < sleeperCount; i++) {
    const sy = i * sleeperStep + (sleeperStep - sleeperH) * 0.5;

    // Ambient occlusion shadow trench under sleeper
    ctx.fillStyle = 'rgba(10,10,8,0.56)';
    ctx.fillRect(sleeperX - 5, sy - 4, sleeperW + 10, sleeperH + 10);
    bCtx.fillStyle = '#202020';
    bCtx.fillRect(sleeperX - 4, sy - 3, sleeperW + 8, sleeperH + 8);

    // Concrete sleeper body with weathered bevel gradient
    const sg = ctx.createLinearGradient(0, sy, 0, sy + sleeperH);
    sg.addColorStop(0, snowy ? '#cad2da' : '#9c9890');
    sg.addColorStop(0.5, snowy ? '#aeb8c2' : '#86837c');
    sg.addColorStop(1, snowy ? '#87919b' : '#696660');
    ctx.fillStyle = sg;
    ctx.fillRect(sleeperX, sy, sleeperW, sleeperH);

    bCtx.fillStyle = '#dcdcdc';
    bCtx.fillRect(sleeperX, sy, sleeperW, sleeperH);
    rCtx.fillStyle = '#d4d4d4';
    rCtx.fillRect(sleeperX, sy, sleeperW, sleeperH);

    for (let s = 0; s < 60; s++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(18,18,18,0.13)';
      ctx.fillRect(sleeperX + rand() * sleeperW, sy + rand() * sleeperH, 3, 2);
    }

    // Metallic Pandrol rail fastener baseplates & clips (glossy low-roughness steel!)
    const railPos = [w * 0.29, w * 0.71];
    for (const rx of railPos) {
      ctx.fillStyle = '#362e27';
      ctx.fillRect(rx - 15, sy + 4, 30, sleeperH - 8);
      ctx.fillStyle = '#6b5645';
      ctx.fillRect(rx - 9, sy + 9, 18, sleeperH - 18);
      bCtx.fillStyle = '#ffffff';
      bCtx.fillRect(rx - 13, sy + 5, 26, sleeperH - 10);
      rCtx.fillStyle = '#606060';
      rCtx.fillRect(rx - 13, sy + 5, 26, sleeperH - 10);
    }
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(canvas), 1, 1, true),
    bumpMap: configureTexture(new THREE.CanvasTexture(bCanvas), 1, 1, false),
    normalMap: heightCanvasToNormalMap(bCanvas, 2.8, 1, 1),
    roughnessMap: configureTexture(new THREE.CanvasTexture(rCanvas), 1, 1, false),
  };
}

/**
 * Authentic Japanese Shinkansen Prestressed Concrete Slab Track (J-Slab) texture:
 * precision precast concrete track slabs, recessed drainage channel, elastomer rail pads,
 * bolted fastener clips, and subtle high-speed carbon dust weathering!
 */
export function createShinkansenSlabTrackTexture(snowy = false): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);
  const { canvas: bCanvas, ctx: bCtx } = makeCanvas(w, h);
  const { canvas: rCanvas, ctx: rCtx } = makeCanvas(w, h);
  const rand = mulberry32(6401);

  // Precast concrete viaduct deck base
  ctx.fillStyle = snowy ? '#bfc7cf' : '#969ba1';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, w, h);

  // Fine weathered concrete aggregate micro-speckling
  for (let i = 0; i < 6000; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const v = snowy ? 175 + Math.floor(rand() * 55) : 122 + Math.floor(rand() * 44);
    ctx.fillStyle = `rgba(${v},${v + 1},${v + 3},0.34)`;
    ctx.fillRect(x, y, 2 + rand() * 3, 2 + rand() * 3);
    const bv = 128 + Math.floor((rand() - 0.5) * 40);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  // Raised precast J-Slab concrete bed (u = 0.14..0.86) with crisp expansion joints
  ctx.fillStyle = 'rgba(20,24,30,0.42)';
  ctx.fillRect(w * 0.12, 0, w * 0.76, h);
  ctx.fillStyle = snowy ? '#cfd7df' : '#a8adb3';
  ctx.fillRect(w * 0.14, 6, w * 0.72, h - 12);
  bCtx.fillStyle = '#d4d4d4';
  bCtx.fillRect(w * 0.14, 6, w * 0.72, h - 12);

  // Transverse slab expansion joint groove
  ctx.fillStyle = '#484d54';
  ctx.fillRect(w * 0.12, 0, w * 0.76, 8);
  bCtx.fillStyle = '#282828';
  bCtx.fillRect(w * 0.12, 0, w * 0.76, 8);

  // Recessed central oval drainage/inspection cutouts (classic Shinkansen slab signature!)
  for (const cy of [128, 384]) {
    ctx.fillStyle = '#6f747b';
    ctx.beginPath();
    ctx.roundRect(w * 0.43, cy - 42, w * 0.14, 84, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.stroke();
    bCtx.fillStyle = '#525252';
    ctx.beginPath();
    bCtx.roundRect(w * 0.43, cy - 42, w * 0.14, 84, 18);
    bCtx.fill();
  }

  // Subtle dark longitudinal rail-shadow / carbon dust bands
  for (const rx of [w * 0.29, w * 0.71]) {
    const rg = ctx.createLinearGradient(rx - 28, 0, rx + 28, 0);
    rg.addColorStop(0, 'rgba(30,28,26,0)');
    rg.addColorStop(0.5, 'rgba(38,32,28,0.34)');
    rg.addColorStop(1, 'rgba(30,28,26,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(rx - 28, 0, 56, h);
  }

  // 4 Precision Shinkansen Elastomer Rail Pads & Bolted Clips per tile
  const step = h / 4;
  for (let i = 0; i < 4; i++) {
    const py = i * step + step * 0.5 - 16;
    for (const rx of [w * 0.29, w * 0.71]) {
      ctx.fillStyle = '#24282e';
      ctx.fillRect(rx - 20, py, 40, 32);
      ctx.fillStyle = '#5a626b';
      ctx.fillRect(rx - 14, py + 5, 28, 22);
      ctx.fillStyle = '#9aa4b0';
      ctx.fillRect(rx - 18, py + 11, 6, 10);
      ctx.fillRect(rx + 12, py + 11, 6, 10);
      bCtx.fillStyle = '#ffffff';
      bCtx.fillRect(rx - 18, py + 2, 36, 28);
      rCtx.fillStyle = '#505050';
      rCtx.fillRect(rx - 18, py + 2, 36, 28);
    }
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(canvas), 1, 1, true),
    bumpMap: configureTexture(new THREE.CanvasTexture(bCanvas), 1, 1, false),
    normalMap: heightCanvasToNormalMap(bCanvas, 2.2, 1, 1),
    roughnessMap: configureTexture(new THREE.CanvasTexture(rCanvas), 1, 1, false),
  };
}

/**
 * Alpine dressed granite stone masonry for curved viaducts & tunnel portals with real Normal Map.
 */
export function createViaductStoneTexture(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);
  const { canvas: bCanvas, ctx: bCtx } = makeCanvas(w, h);
  const rand = mulberry32(9917);

  // Dark recessed mortar base
  ctx.fillStyle = '#434340';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#1c1c1c';
  bCtx.fillRect(0, 0, w, h);

  const rows = 12;
  const rowH = h / rows;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const cols = 5 + (r % 2);
    const offset = (r % 2) * (w / cols) * 0.45;
    const colW = w / cols;

    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      const shade = 126 + Math.floor((rand() - 0.5) * 46);
      const warm = Math.floor((rand() - 0.45) * 18);
      const moss = rand() > 0.78 ? 14 : 0;
      ctx.fillStyle = `rgb(${shade + warm},${shade + moss},${shade - 4})`;
      ctx.fillRect(x + 3, y + 3, colW - 6, rowH - 6);

      // Subtle bevel highlight & chiseled granite grain
      ctx.fillStyle = 'rgba(255,255,255,0.13)';
      ctx.fillRect(x + 3, y + 3, colW - 6, 4);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(x + 3, y + rowH - 7, colW - 6, 4);

      const bv = 160 + Math.floor(rand() * 70);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x + 3, y + 3, colW - 6, rowH - 6);
    }
  }

  // Fine mineral grain speckles
  for (let i = 0; i < 2400; i++) {
    const gx = rand() * w;
    const gy = rand() * h;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(15,15,15,0.08)';
    ctx.fillRect(gx, gy, 3, 2);
  }

  // Vertical rain-streak & moss weathering
  for (let i = 0; i < 44; i++) {
    const sx = rand() * w;
    const grad = ctx.createLinearGradient(sx, 0, sx, h);
    grad.addColorStop(0, 'rgba(24,29,22,0.22)');
    grad.addColorStop(0.6, 'rgba(24,29,22,0.04)');
    grad.addColorStop(1, 'rgba(24,29,22,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(sx, 0, 4 + rand() * 14, h);
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(canvas), 1, 1, true),
    bumpMap: configureTexture(new THREE.CanvasTexture(bCanvas), 1, 1, false),
    normalMap: heightCanvasToNormalMap(bCanvas, 2.6, 1, 1),
  };
}

/**
 * Segmental concrete ribbed tunnel bore lining texture.
 */
export function createTunnelLiningTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 512);
  const rand = mulberry32(733);

  ctx.fillStyle = '#25272a';
  ctx.fillRect(0, 0, 512, 512);

  // Ribbed concrete ring seams
  for (let y = 0; y < 512; y += 64) {
    ctx.fillStyle = '#181a1d';
    ctx.fillRect(0, y, 512, 6);
    ctx.fillStyle = '#34373c';
    ctx.fillRect(0, y + 6, 512, 4);
  }
  for (let x = 0; x < 512; x += 128) {
    ctx.fillStyle = 'rgba(14,15,18,0.45)';
    ctx.fillRect(x, 0, 4, 512);
  }
  for (let i = 0; i < 1800; i++) {
    const v = 28 + Math.floor(rand() * 26);
    ctx.fillStyle = `rgba(${v},${v},${v + 2},0.35)`;
    ctx.fillRect(rand() * 512, rand() * 512, 4, 10);
  }
  return configureTexture(new THREE.CanvasTexture(canvas), 1, 1, true);
}

/**
 * Station concrete platform paving with high-visibility European yellow safety line.
 */
export function createPlatformTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  const rand = mulberry32(5501);

  ctx.fillStyle = '#9b9fa4';
  ctx.fillRect(0, 0, 256, 256);

  // Tile joints
  ctx.strokeStyle = 'rgba(55,58,64,0.35)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (let y = 0; y <= 256; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(rand() * 256, rand() * 256, 3, 3);
  }

  // Dark granite coping edge near track (left edge u = 0..0.14)
  ctx.fillStyle = '#6c7076';
  ctx.fillRect(0, 0, 36, 256);

  // Crisp European yellow safety tactile strip
  ctx.fillStyle = '#e5b924';
  ctx.fillRect(40, 0, 14, 256);

  return configureTexture(new THREE.CanvasTexture(canvas), 1, 1, true);
}

/**
 * Crisp Swiss/European enameled blue station nameplate.
 */
export function createStationSignTexture(
  name: string,
  elevASL: number,
  elevUnit = 'm d’alt.'
): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 128);
  ctx.fillStyle = '#143366';
  ctx.fillRect(0, 0, 512, 128);

  // Crisp white border
  ctx.strokeStyle = '#eef2f6';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 112);

  // Red Swiss-inspired left accent bar
  ctx.fillStyle = '#d93829';
  ctx.fillRect(18, 22, 12, 84);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 40px "Space Grotesk", "Inter", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 46, 54);

  ctx.fillStyle = '#b9cce6';
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText(`${elevASL} ${elevUnit}  ·  ALPENLINE`, 46, 94);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * European railway speed limit board (e.g. "80" or "120" -> shown in km/h for instant readability).
 */
export function createSpeedBoardTexture(limitKmh: number, isAdvanceWarning = false): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);

  if (isAdvanceWarning) {
    // Yellow inverted warning triangle with black border
    ctx.beginPath();
    ctx.moveTo(20, 28);
    ctx.lineTo(236, 28);
    ctx.lineTo(128, 232);
    ctx.closePath();
    ctx.fillStyle = '#f2be22';
    ctx.fill();
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#15181c';
    ctx.stroke();

    ctx.fillStyle = '#111418';
    ctx.font = '700 72px "Space Grotesk", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(limitKmh), 128, 102);
  } else {
    // Crisp white square board with dark frame
    ctx.fillStyle = '#f4f5f7';
    ctx.fillRect(18, 18, 220, 220);
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#16191e';
    ctx.strokeRect(24, 24, 208, 208);

    ctx.fillStyle = '#111418';
    ctx.font = '700 94px "Space Grotesk", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(limitKmh), 128, 134);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * European Whistle Board ("S" Siffler / "P" Pfeiftafel) or Stop Board ("H").
 */
export function createRailwayMarkerTexture(letter: 'S' | 'P' | 'H'): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  const isStop = letter === 'H';

  ctx.fillStyle = isStop ? '#17427c' : '#f4f5f7';
  ctx.fillRect(14, 14, 228, 228);
  ctx.lineWidth = 16;
  ctx.strokeStyle = isStop ? '#f4f5f7' : '#15181c';
  ctx.strokeRect(20, 20, 216, 216);

  ctx.fillStyle = isStop ? '#ffffff' : '#111418';
  ctx.font = '700 148px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, 128, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Swiss/Alpine InterCity passenger coach side livery (diffuse + night emissive window map).
 */
export function createCoachLiveryTexture(): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const w = 1024;
  const h = 256;
  const { canvas, ctx } = makeCanvas(w, h);
  const { canvas: eCanvas, ctx: eCtx } = makeCanvas(w, h);

  // Pearl-ivory upper body
  ctx.fillStyle = '#eceef0';
  ctx.fillRect(0, 0, w, h);

  // Dark charcoal window band
  ctx.fillStyle = '#20262e';
  ctx.fillRect(0, 56, w, 92);

  // Vermilion-red lower Swiss InterCity stripe
  ctx.fillStyle = '#cf2e23';
  ctx.fillRect(0, 148, w, 64);

  // Brushed slate skirt
  ctx.fillStyle = '#383e46';
  ctx.fillRect(0, 212, w, 44);

  // Roof chamfer band
  ctx.fillStyle = '#5c646d';
  ctx.fillRect(0, 0, w, 24);

  // Emissive black background
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // Panoramic passenger windows (8 wide windows + 2 end doors)
  const winCount = 8;
  const marginX = 96;
  const usableW = w - marginX * 2;
  const step = usableW / winCount;

  for (let i = 0; i < winCount; i++) {
    const wx = marginX + i * step + 10;
    const ww = step - 20;
    // Tinted glass reflection
    const wg = ctx.createLinearGradient(wx, 64, wx, 140);
    wg.addColorStop(0, '#3a4f63');
    wg.addColorStop(0.45, '#1b2836');
    wg.addColorStop(1, '#293746');
    ctx.fillStyle = wg;
    ctx.fillRect(wx, 64, ww, 76);

    ctx.strokeStyle = '#6f7a85';
    ctx.lineWidth = 2;
    ctx.strokeRect(wx, 64, ww, 76);

    // Warm lit cabin interior emissive map
    const eg = eCtx.createLinearGradient(wx, 64, wx, 140);
    eg.addColorStop(0, '#ffd89b');
    eg.addColorStop(0.65, '#f2a854');
    eg.addColorStop(1, '#9c6028');
    eCtx.fillStyle = eg;
    eCtx.fillRect(wx + 3, 67, ww - 6, 70);
  }

  // End doors (vermilion-red full-height doors with narrow window)
  for (const dx of [24, w - 76]) {
    ctx.fillStyle = '#bf271d';
    ctx.fillRect(dx, 44, 52, 168);
    ctx.fillStyle = '#253545';
    ctx.fillRect(dx + 12, 66, 28, 66);
    eCtx.fillStyle = '#e09e4e';
    eCtx.fillRect(dx + 14, 68, 24, 62);
  }

  // Crisp subtle ALPENLINE IC-81 badge
  ctx.fillStyle = '#f5f6f8';
  ctx.font = '700 20px "Space Grotesk", sans-serif';
  ctx.fillText('ALPENLINE  IC', 110, 188);
  ctx.fillStyle = '#f2c14e';
  ctx.fillRect(110, 152, 804, 4);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const emissiveMap = new THREE.CanvasTexture(eCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

/**
 * Brushed dark anodized slate metal texture for the 3D locomotive cab console.
 */
export function createConsoleTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  const rand = mulberry32(1042);
  ctx.fillStyle = '#1b2027';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 2) {
    const alpha = 0.02 + rand() * 0.04;
    ctx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    ctx.fillRect(0, y, 256, 1);
  }
  return configureTexture(new THREE.CanvasTexture(canvas), 2, 2, true);
}

/**
 * Neutral organic micro-detail + bump map multiplied with alpine terrain vertex colors
 * to give grass blades, rocky grain, and snow texture instead of smooth flat shading.
 */
export function createAlpineTerrainTexture(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const w = 512;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);
  const { canvas: bCanvas, ctx: bCtx } = makeCanvas(w, h);
  const rand = mulberry32(8831);

  ctx.fillStyle = '#dcdcdc';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  // Soft broad mottled terrain patches
  for (let i = 0; i < 420; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 10 + rand() * 34;
    const v = 195 + Math.floor((rand() - 0.5) * 44);
    ctx.fillStyle = `rgba(${v},${v},${v},0.16)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    const bv = 95 + Math.floor(rand() * 75);
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.22)`;
    bCtx.beginPath();
    bCtx.arc(x, y, r * 0.85, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Fine mineral & vegetation speckles
  for (let i = 0; i < 9000; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const sz = 1 + rand() * 2.6;
    const v = 155 + Math.floor(rand() * 95);
    ctx.fillStyle = `rgba(${v},${v},${v},0.26)`;
    ctx.fillRect(x, y, sz, sz * (0.7 + rand() * 0.9));

    const bv = 60 + Math.floor(rand() * 165);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, sz, sz);
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(canvas), 1, 1, true),
    bumpMap: configureTexture(new THREE.CanvasTexture(bCanvas), 1, 1, false),
  };
}

/**
 * Authentic Swiss Alpine chalet facade: plastered ground floor, warm larch timber upper floor,
 * mullioned windows with green shutters, wooden balcony rail, and night interior emissive glow.
 */
export function createChaletFacadeTexture(): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);
  const { canvas: eCanvas, ctx: eCtx } = makeCanvas(w, h);
  const { canvas: bCanvas, ctx: bCtx } = makeCanvas(w, h);
  const rand = mulberry32(3197);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  // Upper half: warm weathered Alpine larch wood planks
  ctx.fillStyle = '#7e5536';
  ctx.fillRect(0, 0, w, h * 0.56);
  for (let y = 0; y < h * 0.56; y += 14) {
    const shade = Math.floor((rand() - 0.5) * 18);
    ctx.fillStyle = `rgb(${124 + shade},${83 + Math.floor(shade * 0.7)},${52 + Math.floor(shade * 0.5)})`;
    ctx.fillRect(0, y, w, 12);
    ctx.fillStyle = 'rgba(25,14,8,0.45)';
    ctx.fillRect(0, y + 12, w, 2);
    bCtx.fillStyle = '#383838';
    bCtx.fillRect(0, y + 12, w, 2);
    bCtx.fillStyle = '#a8a8a8';
    bCtx.fillRect(0, y, w, 12);
  }

  // Lower half: warm ivory Alpine lime plaster
  ctx.fillStyle = '#e5ded2';
  ctx.fillRect(0, h * 0.56, w, h * 0.44);
  for (let i = 0; i < 1600; i++) {
    const v = 205 + Math.floor(rand() * 35);
    ctx.fillStyle = `rgba(${v},${v - 5},${v - 14},0.35)`;
    ctx.fillRect(rand() * w, h * 0.56 + rand() * (h * 0.44), 4, 4);
  }

  // Timber balcony beam dividing floors
  ctx.fillStyle = '#4e311d';
  ctx.fillRect(0, h * 0.52, w, 24);
  for (let x = 8; x < w; x += 22) {
    ctx.fillStyle = '#6b4528';
    ctx.fillRect(x, h * 0.44, 12, 46);
  }

  // Draw two rows of Alpine windows with shutters & mullions
  const drawWindow = (wx: number, wy: number, ww: number, wh: number, lit: boolean) => {
    // Forest-green Alpine shutters on both sides
    ctx.fillStyle = '#284a36';
    ctx.fillRect(wx - 22, wy - 2, 20, wh + 4);
    ctx.fillRect(wx + ww + 2, wy - 2, 20, wh + 4);

    // White frame & dark glass
    ctx.fillStyle = '#f2ede4';
    ctx.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
    ctx.fillStyle = '#202c3a';
    ctx.fillRect(wx, wy, ww, wh);

    // Cross mullions
    ctx.fillStyle = '#eae4d8';
    ctx.fillRect(wx + ww * 0.5 - 2, wy, 4, wh);
    ctx.fillRect(wx, wy + wh * 0.48 - 2, ww, 4);

    // Flower box under window
    ctx.fillStyle = '#5c3921';
    ctx.fillRect(wx - 6, wy + wh + 2, ww + 12, 11);
    ctx.fillStyle = '#b8322a';
    for (let fx = wx; fx < wx + ww; fx += 12) {
      ctx.fillRect(fx, wy + wh - 2, 6, 6);
    }

    if (lit) {
      const g = eCtx.createLinearGradient(wx, wy, wx, wy + wh);
      g.addColorStop(0, '#ffe2a8');
      g.addColorStop(1, '#e89d42');
      eCtx.fillStyle = g;
      eCtx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
      eCtx.fillStyle = '#000000';
      eCtx.fillRect(wx + ww * 0.5 - 2, wy, 4, wh);
      eCtx.fillRect(wx, wy + wh * 0.48 - 2, ww, 4);
    }
  };

  // Upper floor windows (3)
  drawWindow(56, 78, 72, 92, true);
  drawWindow(220, 78, 72, 92, true);
  drawWindow(384, 78, 72, 92, false);
  // Ground floor windows (3)
  drawWindow(56, 336, 72, 96, true);
  drawWindow(220, 336, 72, 96, false);
  drawWindow(384, 336, 72, 96, true);

  return {
    map: configureTexture(new THREE.CanvasTexture(canvas), 1, 1, true),
    emissiveMap: configureTexture(new THREE.CanvasTexture(eCanvas), 1, 1, true),
    bumpMap: configureTexture(new THREE.CanvasTexture(bCanvas), 1, 1, false),
  };
}

/**
 * Alpine pitched slate/terracotta shingle roof texture.
 */
export function createRoofTileTexture(snowy: boolean): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  const rand = mulberry32(6011);

  ctx.fillStyle = snowy ? '#c9d7e3' : '#5e352c';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 16) {
    for (let x = 0; x < 256; x += 24) {
      const off = ((y / 16) % 2) * 12;
      if (snowy) {
        const s = 188 + Math.floor(rand() * 52);
        ctx.fillStyle = `rgb(${s},${s + 6},${s + 14})`;
      } else {
        const r = 92 + Math.floor(rand() * 34);
        const g = 46 + Math.floor(rand() * 18);
        const b = 38 + Math.floor(rand() * 14);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
      }
      ctx.fillRect((x + off) % 256, y + 1, 22, 14);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, y + 15, 256, 2);
  }

  return configureTexture(new THREE.CanvasTexture(canvas), 2, 2, true);
}

/**
 * Detailed European electric locomotive side livery (Re 460 / Vectron inspired):
 * cooling louver grilles, cab doors, handrails, chassis weathering, and crisp numbering.
 */
export function createLocoSideTexture(isAI: boolean): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const w = 1024;
  const h = 256;
  const { canvas, ctx } = makeCanvas(w, h);
  const { canvas: bCanvas, ctx: bCtx } = makeCanvas(w, h);

  const primary = isAI ? '#1d4f80' : '#cc291e';
  const accentDark = isAI ? '#14385c' : '#9c1c14';

  // Main painted steel body
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, primary);
  bg.addColorStop(0.75, primary);
  bg.addColorStop(1, accentDark);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  // Upper dark charcoal cantrail / ventilation louver band
  ctx.fillStyle = '#252b33';
  ctx.fillRect(0, 0, w, 48);
  for (let x = 150; x < w - 150; x += 14) {
    ctx.fillStyle = '#15191f';
    ctx.fillRect(x, 12, 8, 28);
    bCtx.fillStyle = '#282828';
    bCtx.fillRect(x, 12, 8, 28);
  }

  // Corrugated horizontal body ribs (iconic Re 460 Pininfarina styling!)
  for (let ry = 66; ry <= 146; ry += 16) {
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fillRect(140, ry, w - 280, 3);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(140, ry + 3, w - 280, 3);
    bCtx.fillStyle = '#b4b4b4';
    bCtx.fillRect(140, ry, w - 280, 3);
    bCtx.fillStyle = '#484848';
    bCtx.fillRect(140, ry + 3, w - 280, 3);
  }

  // Crisp metallic silver-white racing stripe
  ctx.fillStyle = '#edf1f5';
  ctx.fillRect(0, 166, w, 16);
  ctx.fillStyle = '#f0b83a';
  ctx.fillRect(0, 182, w, 4);

  // Lower dark slate underframe skirt + subtle brake-dust gradient
  ctx.fillStyle = '#2a3038';
  ctx.fillRect(0, 210, w, 46);
  const dirt = ctx.createLinearGradient(0, 195, 0, 256);
  dirt.addColorStop(0, 'rgba(20,16,12,0)');
  dirt.addColorStop(1, 'rgba(20,16,12,0.45)');
  ctx.fillStyle = dirt;
  ctx.fillRect(0, 195, w, 61);

  // Cab side windows & access doors at both ends
  for (const sideX of [24, w - 124]) {
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(sideX, 54, 96, 152);
    // Side driver window
    const wg = ctx.createLinearGradient(sideX, 64, sideX, 134);
    wg.addColorStop(0, '#3a526b');
    wg.addColorStop(0.5, '#16212e');
    wg.addColorStop(1, '#263647');
    ctx.fillStyle = wg;
    ctx.fillRect(sideX + 12, 64, 72, 64);
    ctx.strokeStyle = '#7c8794';
    ctx.lineWidth = 2;
    ctx.strokeRect(sideX + 12, 64, 72, 64);

    // Chrome handrail
    ctx.fillStyle = '#d4dce3';
    ctx.fillRect(sideX + 6, 118, 4, 74);
  }

  // Swiss railway typography & locomotive fleet number
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 32px "Space Grotesk", sans-serif';
  ctx.fillText(isAI ? 'ALPENLINE  IC-84' : 'ALPENLINE  IC-81', 340, 126);

  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText(isAI ? 'Re 460 084 · 6400 kW' : 'Re 460 081 · 6400 kW', 342, 154);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  return { map, bumpMap };
}

/**
 * High-resolution backlit ETCS DMI display texture for the 3D physical cab desk screen.
 */
export function createCabDmiScreenTexture(isJapan = false, trainCode = 'IC-81'): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 192);
  ctx.fillStyle = isJapan ? '#091522' : '#0b1420';
  ctx.fillRect(0, 0, 512, 192);

  // Subtle instrument dividers
  ctx.strokeStyle = isJapan ? '#1e4266' : '#1f3652';
  ctx.lineWidth = 3;
  ctx.strokeRect(6, 6, 500, 180);
  ctx.beginPath();
  ctx.moveTo(190, 6);
  ctx.lineTo(190, 186);
  ctx.moveTo(355, 6);
  ctx.lineTo(355, 186);
  ctx.stroke();

  // Miniature ETCS / ATC-NS circular dial
  ctx.strokeStyle = '#29496b';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(98, 102, 54, Math.PI * 0.78, Math.PI * 2.22);
  ctx.stroke();

  ctx.strokeStyle = isJapan ? '#3ec4ff' : '#36d684';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(98, 102, 54, Math.PI * 0.78, isJapan ? Math.PI * 1.75 : Math.PI * 1.45);
  ctx.stroke();

  ctx.fillStyle = '#dce8f5';
  ctx.font = '700 21px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(isJapan ? 'ATC-NS' : 'ETCS L2', 98, 110);

  // Center planning area bars
  ctx.textAlign = 'left';
  ctx.fillStyle = '#6c92b8';
  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.fillText(isJapan ? 'TOKAIDO–FUJI' : 'PROFIL VOIE', 206, 34);
  ctx.fillStyle = isJapan ? '#1f70c7' : '#2a5a85';
  ctx.fillRect(206, 52, 130, 14);
  ctx.fillStyle = '#2ed47a';
  ctx.fillRect(206, 80, isJapan ? 116 : 96, 14);
  ctx.fillStyle = isJapan ? '#3ec4ff' : '#f0b429';
  ctx.fillRect(206, 108, isJapan ? 88 : 64, 14);
  ctx.fillStyle = '#7ea6cc';
  ctx.fillText(isJapan ? 'EMU REGEN · OK' : 'CG 5.0 · CF 0.0', 206, 158);

  // Right status lamps
  ctx.fillStyle = isJapan ? '#28b9ff' : '#2ed47a';
  ctx.fillRect(372, 32, 120, 28);
  ctx.fillStyle = '#07131f';
  ctx.font = '700 14px "JetBrains Mono", monospace';
  ctx.fillText(isJapan ? 'ATC ACTIF' : 'KVB ACTIF', 382, 51);

  ctx.fillStyle = '#1b314a';
  ctx.fillRect(372, 74, 120, 28);
  ctx.fillStyle = '#a3c4e6';
  ctx.fillText(isJapan ? '25 kV 60Hz' : '15 kV 16.7Hz', 380, 93);

  ctx.fillStyle = '#1b314a';
  ctx.fillRect(372, 116, 120, 28);
  ctx.fillStyle = '#d4e9ff';
  ctx.fillText(isJapan ? `JR ${trainCode}` : 'IC-81 ALPES', 380, 135);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft radial additive halo texture for trackside signal optics, headlights, and station lamps.
 */
export function createLightGlowSpriteTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.68)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.18)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Iconic Swiss railway platform clock (white dial, bold black indices, red circular second hand).
 */
export function createSwissClockTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = '#1f252c';
  ctx.beginPath();
  ctx.arc(128, 128, 124, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f5f6f8';
  ctx.beginPath();
  ctx.arc(128, 128, 112, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const isHour = i % 5 === 0;
    ctx.save();
    ctx.translate(128, 128);
    ctx.rotate(a);
    ctx.fillStyle = '#111418';
    ctx.fillRect(isHour ? -4.5 : -1.8, -104, isHour ? 9 : 3.6, isHour ? 26 : 10);
    ctx.restore();
  }

  // Hour & minute hands + iconic red lollipop second hand
  ctx.save();
  ctx.translate(128, 128);
  ctx.rotate(-0.8);
  ctx.fillStyle = '#111418';
  ctx.fillRect(-6, -68, 12, 82);
  ctx.restore();

  ctx.save();
  ctx.translate(128, 128);
  ctx.rotate(1.45);
  ctx.fillStyle = '#111418';
  ctx.fillRect(-4.5, -94, 9, 108);
  ctx.restore();

  ctx.save();
  ctx.translate(128, 128);
  ctx.rotate(2.4);
  ctx.fillStyle = '#d93226';
  ctx.fillRect(-2, -74, 4, 96);
  ctx.beginPath();
  ctx.arc(0, -76, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * High-resolution 2048x512 curved-fuselage Shinkansen livery (mapped symmetrically from
 * bottom skirt v=0 [y=512] -> windows v=0.5 [y=256] -> vaulted roof crown v=1 [y=0]).
 * Includes subtle aluminum panel seams bump map, pressure-sealed windows with headrests,
 * Japanese LED destination boards, plug doors, and authentic 6-model JR liveries!
 */
export function createShinkansenCoachTexture(model: {
  code: string;
  bodyColor: string;
  upperColor: string;
  stripeColor: string;
  accentColor: string;
  skirtColor: string;
  noseStyle: string;
}): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const w = 2048;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);
  const { canvas: bCanvas, ctx: bCtx } = makeCanvas(w, h);
  const { canvas: eCanvas, ctx: eCtx } = makeCanvas(w, h);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // 1. Base Pearl / Metallic Aluminum Fuselage Shell
  ctx.fillStyle = model.bodyColor;
  ctx.fillRect(0, 0, w, h);

  // Subtle curved fuselage vertical shading (brighter upper shoulder, softer lower tumblehome)
  const shellGrad = ctx.createLinearGradient(0, 0, 0, h);
  shellGrad.addColorStop(0.0, 'rgba(255,255,255,0.06)');
  shellGrad.addColorStop(0.22, 'rgba(255,255,255,0.14)');
  shellGrad.addColorStop(0.55, 'rgba(0,0,0,0.0)');
  shellGrad.addColorStop(0.84, 'rgba(0,0,0,0.12)');
  shellGrad.addColorStop(1.0, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = shellGrad;
  ctx.fillRect(0, 0, w, h);

  // 2. Authentic Per-Series Livery Bands (pixel-aligned with createShinkansenNoseTexture!)
  const style = model.noseStyle;
  if (style === 'duckbill_e5') {
    // E5 Hayabusa: Tokiwa Emerald Green upper crown (y 0..274) + Hayate Magenta Pink beltline + Hiun White lower
    ctx.fillStyle = model.upperColor;
    ctx.fillRect(0, 0, w, 274);
    ctx.fillStyle = model.stripeColor;
    ctx.fillRect(0, 274, w, 22);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 296, w, 4);
  } else if (style === 'sleek_e6') {
    // E6 Komachi: Akita Crimson upper roof/crown (y 0..220) + Arrow Silver pinstripe + Pearl White body
    ctx.fillStyle = model.upperColor;
    ctx.fillRect(0, 0, w, 224);
    ctx.fillStyle = '#c9d2dc';
    ctx.fillRect(0, 224, w, 14);
    ctx.fillStyle = model.stripeColor;
    ctx.fillRect(0, 238, w, 8);
  } else if (style === 'one_motion_e7') {
    // E7/W7 Kagayaki: Hokuriku Sky Blue crown (y 0..176) + Copper-Gold ribbon + Ivory body + thin blue pin
    ctx.fillStyle = model.upperColor;
    ctx.fillRect(0, 0, w, 176);
    ctx.fillStyle = model.stripeColor;
    ctx.fillRect(0, 176, w, 14);
    ctx.fillStyle = model.stripeColor;
    ctx.fillRect(0, 316, w, 18);
    ctx.fillStyle = model.upperColor;
    ctx.fillRect(0, 338, w, 9);
  } else if (style === 'needle_500') {
    // Series 500: Deep JR West Cobalt dorsal crown + metallic aluminum flanks + broad dark window fascia + cobalt belt
    ctx.fillStyle = model.upperColor;
    ctx.fillRect(0, 0, w, 142);
    ctx.fillStyle = '#1b2638';
    ctx.fillRect(0, 214, w, 92);
    ctx.fillStyle = model.stripeColor;
    ctx.fillRect(0, 306, w, 24);
    ctx.fillStyle = model.accentColor;
    ctx.fillRect(0, 330, w, 8);
  } else if (style === 'bullet_0') {
    // Series 0 Hikari 1964: Iconic thick Tokaido Blue window band + lower narrow blue stripe on pure cream-white
    ctx.fillStyle = '#d4dae0';
    ctx.fillRect(0, 0, w, 94);
    ctx.fillStyle = model.stripeColor;
    ctx.fillRect(0, 204, w, 114);
    ctx.fillStyle = model.stripeColor;
    ctx.fillRect(0, 356, w, 18);
  } else {
    // N700S Supreme: Pure pearl white fuselage + subtle grey roof deck + iconic JR Central dual cobalt stripes
    ctx.fillStyle = '#d8dee6';
    ctx.fillRect(0, 0, w, 84);
    ctx.fillStyle = model.stripeColor;
    ctx.fillRect(0, 314, w, 18);
    ctx.fillStyle = model.accentColor;
    ctx.fillRect(0, 340, w, 9);
  }

  // Subtle roof technical crown strip & longitudinal panel seams (y 0..84)
  ctx.fillStyle = 'rgba(0,0,0,0.09)';
  ctx.fillRect(0, 0, w, 24);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(0, 24, w, 4);

  // Smooth aerodynamic lower bogie skirt & recessed equipment louvers (y 398..512)
  ctx.fillStyle = model.skirtColor;
  ctx.fillRect(0, 398, w, 114);
  ctx.fillStyle = 'rgba(10,16,24,0.38)';
  ctx.fillRect(0, 396, w, 5);
  bCtx.fillStyle = '#404040';
  bCtx.fillRect(0, 396, w, 5);

  // Subtle underbody inspection hatches & cooling grilles along lower skirt
  for (let gx = 160; gx < w - 160; gx += 220) {
    ctx.strokeStyle = 'rgba(20,30,42,0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(gx, 412, 148, 56);
    bCtx.strokeStyle = '#555555';
    bCtx.strokeRect(gx, 412, 148, 56);
    // Fine horizontal ventilation louvers
    ctx.fillStyle = 'rgba(15,22,30,0.28)';
    for (let ly = 422; ly < 458; ly += 8) {
      ctx.fillRect(gx + 18, ly, 112, 3);
    }
  }

  // Bogie wheel-well recessed dark shadow arches at front & rear bogie stations
  for (const bx of [295, w - 295]) {
    ctx.fillStyle = 'rgba(12,16,22,0.72)';
    ctx.beginPath();
    ctx.roundRect(bx - 120, 444, 240, 68, [26, 26, 0, 0]);
    ctx.fill();
  }

  // 3. Authentic Compact Pressure-Sealed Shinkansen Passenger Windows (16 windows per car!)
  const winCount = 16;
  const startX = 188;
  const spanW = w - startX * 2;
  const step = spanW / winCount;

  for (let i = 0; i < winCount; i++) {
    const wx = startX + i * step + 12;
    const ww = step - 24;
    const wy = 228;
    const wh = 62;

    // Outer recessed rubber/aluminum pressure seal frame
    ctx.fillStyle = '#1b242f';
    ctx.beginPath();
    ctx.roundRect(wx - 4, wy - 4, ww + 8, wh + 8, 12);
    ctx.fill();
    bCtx.fillStyle = '#484848';
    bCtx.beginPath();
    bCtx.roundRect(wx - 4, wy - 4, ww + 8, wh + 8, 12);
    bCtx.fill();

    // Tinted UV-reflective Shinkansen double-pane glass
    const wg = ctx.createLinearGradient(wx, wy, wx, wy + wh);
    wg.addColorStop(0.0, '#46617d');
    wg.addColorStop(0.32, '#1c2b3d');
    wg.addColorStop(0.75, '#0e1722');
    wg.addColorStop(1.0, '#1e2f42');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.roundRect(wx, wy, ww, wh, 9);
    ctx.fill();

    // Subtle diagonal glass specular reflection streak + faint interior seat headrest silhouettes
    ctx.fillStyle = 'rgba(205, 228, 250, 0.16)';
    ctx.beginPath();
    ctx.moveTo(wx + 6, wy + 2);
    ctx.lineTo(wx + 24, wy + 2);
    ctx.lineTo(wx + 12, wy + wh - 2);
    ctx.lineTo(wx + 2, wy + wh - 2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(215, 220, 228, 0.14)';
    ctx.fillRect(wx + 12, wy + 34, 14, 24);
    ctx.fillRect(wx + ww - 26, wy + 34, 14, 24);

    // Crisp metallic outer bezel highlight
    ctx.strokeStyle = 'rgba(215,228,242,0.52)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(wx, wy, ww, wh, 9);
    ctx.stroke();

    // Warm Japanese cabin lighting emissive glow for night / Hakone tunnel
    const eg = eCtx.createLinearGradient(wx, wy, wx, wy + wh);
    eg.addColorStop(0, '#fff7e0');
    eg.addColorStop(1, '#ebc078');
    eCtx.fillStyle = eg;
    eCtx.beginPath();
    eCtx.roundRect(wx + 3, wy + 3, ww - 6, wh - 6, 7);
    eCtx.fill();
  }

  // 4. Flush Plug Passenger Doors at Both Ends + Orange Door Status Indicator + LED Destination Board
  const destMap: Record<string, string> = {
    aero_n700s: 'のぞみ  NOZOMI',
    duckbill_e5: 'はやぶさ  HAYABUSA',
    sleek_e6: 'こまち  KOMACHI',
    needle_500: 'のぞみ  500',
    one_motion_e7: 'かがやき  KAGAYAKI',
    bullet_0: 'ひかり  HIKARI',
  };
  const destLabel = destMap[style] ?? 'SHINKANSEN';

  for (const dx of [46, w - 142]) {
    ctx.strokeStyle = 'rgba(25,35,48,0.62)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(dx, 168, 94, 226, 8);
    ctx.stroke();
    bCtx.strokeStyle = '#383838';
    bCtx.lineWidth = 4;
    bCtx.strokeRect(dx, 168, 94, 226);

    // Door window
    ctx.fillStyle = '#172330';
    ctx.beginPath();
    ctx.roundRect(dx + 22, 222, 50, 74, 8);
    ctx.fill();
    eCtx.fillStyle = '#f5d28c';
    eCtx.beginPath();
    eCtx.roundRect(dx + 26, 226, 42, 66, 6);
    eCtx.fill();

    // Small flush door status LED lamp above door
    ctx.fillStyle = '#e86830';
    ctx.fillRect(dx + 38, 184, 18, 8);
  }

  // Illuminated JR LED destination display board beside front door
  ctx.fillStyle = '#0d1117';
  ctx.beginPath();
  ctx.roundRect(w - 310, 312, 148, 32, 4);
  ctx.fill();
  ctx.fillStyle = '#ff9838';
  ctx.font = '700 13px "Inter", "Space Grotesk", sans-serif';
  ctx.fillText(destLabel, w - 302, 333);
  eCtx.fillStyle = '#ff9838';
  eCtx.fillRect(w - 304, 318, 136, 20);

  // Subtle vertical aluminum fuselage body joint seams
  ctx.strokeStyle = 'rgba(20,30,45,0.12)';
  ctx.lineWidth = 2;
  for (let sx = 170; sx < w - 120; sx += 260) {
    ctx.beginPath();
    ctx.moveTo(sx, 86);
    ctx.lineTo(sx, 396);
    ctx.stroke();
  }

  // Crisp subtle JR / Series branding emblem
  ctx.fillStyle = style === 'needle_500' ? '#eef5ff' : '#18365c';
  ctx.font = '700 22px "Space Grotesk", sans-serif';
  ctx.fillText(`JR  SHINKANSEN  ${model.code}`, 196, 376);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  const emissiveMap = new THREE.CanvasTexture(eCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, bumpMap, emissiveMap };
}

/**
 * Dedicated 1024x512 seamless nose-cone livery texture for our parametric lofted 3D Shinkansen noses.
 * UV convention:
 * - u = 0 (x = 0): Rear fuselage join (pixel-matched to createShinkansenCoachTexture!)
 * - u = 1 (x = 1024): Aerodynamic nose tip
 * - v = 1 (y = 0): Roof centerline / dorsal ridge
 * - v = 0 (y = 512): Bottom underbody skirt
 */
export function createShinkansenNoseTexture(
  model: {
    code: string;
    bodyColor: string;
    upperColor: string;
    stripeColor: string;
    accentColor: string;
    skirtColor: string;
    noseStyle: string;
  },
  isTail: boolean
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const w = 1024;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);
  const { canvas: eCanvas, ctx: eCtx } = makeCanvas(w, h);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // Base body enamel
  ctx.fillStyle = model.bodyColor;
  ctx.fillRect(0, 0, w, h);

  // Soft curved aerodynamic shading
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.0, 'rgba(255,255,255,0.08)');
  g.addColorStop(0.24, 'rgba(255,255,255,0.14)');
  g.addColorStop(0.58, 'rgba(0,0,0,0.0)');
  g.addColorStop(0.85, 'rgba(0,0,0,0.14)');
  g.addColorStop(1.0, 'rgba(0,0,0,0.30)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const style = model.noseStyle;

  if (style === 'duckbill_e5') {
    // E5 Hayabusa: Tokiwa Emerald Green sweeping cleanly all the way down the long duckbill to the prow!
    ctx.fillStyle = model.upperColor;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w, 345);
    ctx.bezierCurveTo(w * 0.72, 340, w * 0.35, 290, 0, 274);
    ctx.closePath();
    ctx.fill();

    // Sweeping Hayate Magenta Pink ribbon tapering gracefully along the lower cheek!
    ctx.fillStyle = model.stripeColor;
    ctx.beginPath();
    ctx.moveTo(0, 274);
    ctx.bezierCurveTo(w * 0.35, 290, w * 0.72, 340, w, 345);
    ctx.lineTo(w, 362);
    ctx.bezierCurveTo(w * 0.72, 360, w * 0.35, 312, 0, 296);
    ctx.closePath();
    ctx.fill();
  } else if (style === 'sleek_e6') {
    // E6 Komachi: Akita Crimson hood sweeping boldly down to the tip + Arrow Silver cheek curve
    ctx.fillStyle = model.upperColor;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w, 330);
    ctx.bezierCurveTo(w * 0.72, 322, w * 0.35, 250, 0, 224);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#cfd7e0';
    ctx.beginPath();
    ctx.moveTo(0, 224);
    ctx.bezierCurveTo(w * 0.35, 250, w * 0.72, 322, w, 330);
    ctx.lineTo(w, 344);
    ctx.bezierCurveTo(w * 0.72, 338, w * 0.35, 268, 0, 246);
    ctx.closePath();
    ctx.fill();
  } else if (style === 'one_motion_e7') {
    // E7/W7 Kagayaki: Sweeping Sky Blue upper cap + Copper-Gold double arrow ribbon
    ctx.fillStyle = model.upperColor;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w, 258);
    ctx.bezierCurveTo(w * 0.68, 245, w * 0.34, 195, 0, 176);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = model.stripeColor;
    ctx.beginPath();
    ctx.moveTo(0, 176);
    ctx.bezierCurveTo(w * 0.34, 195, w * 0.68, 245, w, 258);
    ctx.lineTo(w, 274);
    ctx.bezierCurveTo(w * 0.68, 260, w * 0.34, 210, 0, 190);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = model.stripeColor;
    ctx.beginPath();
    ctx.moveTo(0, 316);
    ctx.bezierCurveTo(w * 0.45, 326, w * 0.78, 355, w * 0.94, 376);
    ctx.lineTo(w * 0.9, 390);
    ctx.bezierCurveTo(w * 0.74, 372, w * 0.42, 344, 0, 334);
    ctx.closePath();
    ctx.fill();
  } else if (style === 'needle_500') {
    // Series 500: Deep JR West Cobalt dorsal jet spine + dark fuselage window fascia tapering into the needle!
    ctx.fillStyle = model.upperColor;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w, 235);
    ctx.bezierCurveTo(w * 0.65, 210, w * 0.32, 160, 0, 142);
    ctx.closePath();
    ctx.fill();

    // Sweeping jet side stripe
    ctx.fillStyle = model.stripeColor;
    ctx.beginPath();
    ctx.moveTo(0, 306);
    ctx.bezierCurveTo(w * 0.45, 316, w * 0.78, 344, w, 356);
    ctx.lineTo(w, 378);
    ctx.bezierCurveTo(w * 0.78, 368, w * 0.45, 340, 0, 330);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#1b2638';
    ctx.beginPath();
    ctx.moveTo(0, 214);
    ctx.lineTo(w * 0.38, 214);
    ctx.lineTo(w * 0.25, 306);
    ctx.lineTo(0, 306);
    ctx.closePath();
    ctx.fill();
  } else if (style === 'bullet_0') {
    // Series 0 Hikari 1964: Bold Tokaido blue band tapering to classic front V-point + ivory acrylic nose dome!
    ctx.fillStyle = '#d4dae0';
    ctx.fillRect(0, 0, w * 0.42, 94);

    ctx.fillStyle = model.stripeColor;
    ctx.beginPath();
    ctx.moveTo(0, 204);
    ctx.lineTo(w * 0.76, 232);
    ctx.lineTo(w * 0.84, 276);
    ctx.lineTo(w * 0.72, 326);
    ctx.lineTo(0, 318);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = model.stripeColor;
    ctx.fillRect(0, 356, w * 0.82, 18);

    // Classic translucent pearl-ivory acrylic nose dome cap + chrome ring seam at tip (u = 0.84..1.0)
    ctx.fillStyle = '#faf9f3';
    ctx.fillRect(w * 0.84, 0, w * 0.16, h);
    ctx.fillStyle = '#8d9aa8';
    ctx.fillRect(w * 0.835, 0, 7, h);
    // Subtle warm backlit glow on classic 1964 nose cone tip
    eCtx.fillStyle = '#2d281c';
    eCtx.fillRect(w * 0.85, 110, w * 0.15, 290);
  } else {
    // N700S Dual Supreme Wing: Pure pearl white + iconic JR Central dual cobalt stripes curving down the nose cheeks!
    ctx.fillStyle = '#d8dee6';
    ctx.fillRect(0, 0, w * 0.32, 84);

    ctx.fillStyle = model.stripeColor;
    ctx.beginPath();
    ctx.moveTo(0, 314);
    ctx.bezierCurveTo(w * 0.38, 318, w * 0.72, 352, w * 0.94, 382);
    ctx.lineTo(w * 0.91, 396);
    ctx.bezierCurveTo(w * 0.70, 368, w * 0.36, 336, 0, 332);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = model.accentColor;
    ctx.beginPath();
    ctx.moveTo(0, 340);
    ctx.bezierCurveTo(w * 0.36, 344, w * 0.68, 376, w * 0.89, 404);
    ctx.lineTo(w * 0.86, 412);
    ctx.bezierCurveTo(w * 0.66, 385, w * 0.34, 353, 0, 349);
    ctx.closePath();
    ctx.fill();
  }

  // Lower aerodynamic skirt matching coach texture at y = 398..512
  ctx.fillStyle = model.skirtColor;
  ctx.beginPath();
  ctx.moveTo(0, 398);
  ctx.quadraticCurveTo(w * 0.6, 412, w, 444);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Coupler cover panel split seam near nose tip (signature Shinkansen nose detail!)
  if (style !== 'bullet_0') {
    ctx.strokeStyle = 'rgba(20,30,44,0.34)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w * 0.78, 180);
    ctx.quadraticCurveTo(w * 0.82, 300, w * 0.77, 435);
    ctx.stroke();
  }

  // Flush Crew Cab Side Window near rear of nose section (u = 0.08..0.24)
  const cabWinX = style === 'bullet_0' ? 140 : 120;
  const cabWinW = style === 'bullet_0' ? 128 : 112;
  const cabWinY = style === 'needle_500' ? 168 : 186;
  ctx.fillStyle = '#0d1724';
  ctx.beginPath();
  ctx.roundRect(cabWinX, cabWinY, cabWinW, 56, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(210,226,242,0.52)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Subtle recessed aerodynamic headlight / taillight bezel painted flush on nose shoulders
  const lightU = style === 'bullet_0' ? 0.66 : style === 'needle_500' ? 0.56 : 0.54;
  const lightY = style === 'bullet_0' ? 256 : style === 'duckbill_e5' ? 218 : 228;
  const lx = w * lightU;
  ctx.fillStyle = '#141c26';
  ctx.beginPath();
  ctx.roundRect(lx - 38, lightY - 14, 76, 28, 12);
  ctx.fill();
  ctx.fillStyle = isTail ? '#ff3030' : '#f4fbff';
  ctx.beginPath();
  ctx.roundRect(lx - 30, lightY - 8, 60, 16, 8);
  ctx.fill();
  eCtx.fillStyle = isTail ? '#ff2a2a' : '#e8f6ff';
  eCtx.beginPath();
  eCtx.roundRect(lx - 30, lightY - 8, 60, 16, 8);
  eCtx.fill();

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const emissiveMap = new THREE.CanvasTexture(eCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

/**
 * Authentic JR Shinkansen bilingual white station signboard (Kanji + Romaji + JR emerald/blue stripe).
 */
export function createJRStationSignTexture(
  name: string,
  jpName: string,
  elevASL: number,
  elevUnit: string
): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 128);
  ctx.fillStyle = '#f4f6f8';
  ctx.fillRect(0, 0, 512, 128);

  ctx.strokeStyle = '#1b2735';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 116);

  // Iconic JR Tokaido/Shinkansen horizontal color bar
  ctx.fillStyle = '#1357a6';
  ctx.fillRect(10, 74, 492, 12);
  ctx.fillStyle = '#0d8a55';
  ctx.fillRect(10, 86, 492, 6);

  ctx.fillStyle = '#111821';
  ctx.font = '700 38px "Inter", "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${jpName}   ${name}`, 256, 42);

  ctx.fillStyle = '#33465c';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText(`TOKAIDO–FUJI SHINKANSEN · ${elevASL} ${elevUnit}`, 256, 108);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Photorealistic 512x1024 Modern Japanese Urban Architecture facade (Yokohama, Odawara, Shizuoka):
 * recessed shadowed balconies with glass railings, ceramic micro-tile masonry, reflective double-pane
 * glazing, AC outdoor condenser units, real Normal Map + Roughness Map, and varied warm/cool night glow!
 */
export function createJapaneseBuildingTexture(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 1024;
  const { canvas, ctx } = makeCanvas(w, h);
  const { canvas: bCanvas, ctx: bCtx } = makeCanvas(w, h);
  const { canvas: rCanvas, ctx: rCtx } = makeCanvas(w, h);
  const { canvas: eCanvas, ctx: eCtx } = makeCanvas(w, h);
  const rand = mulberry32(7723);

  // Subtle weathered architectural concrete / beige-grey ceramic tile base
  ctx.fillStyle = '#c8cfd6';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#9a9a9a';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // Micro ceramic tile coursing & weathering streaks
  ctx.strokeStyle = 'rgba(70,80,92,0.14)';
  ctx.lineWidth = 1;
  for (let ty = 0; ty < h; ty += 16) {
    ctx.beginPath();
    ctx.moveTo(0, ty);
    ctx.lineTo(w, ty);
    ctx.stroke();
  }
  for (let i = 0; i < 45; i++) {
    const sx = rand() * w;
    const g = ctx.createLinearGradient(sx, 0, sx, h);
    g.addColorStop(0, 'rgba(35,42,50,0.12)');
    g.addColorStop(1, 'rgba(35,42,50,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(sx, 0, 6 + rand() * 14, h);
  }

  // 8 Architectural Floors with Recessed Balconies, Glass Curtains & Shadow AO
  const floorH = 128;
  for (let floor = 0; floor < 8; floor++) {
    const fy = floor * floorH;

    // Protruding concrete floor slab & underside ambient occlusion shadow
    ctx.fillStyle = '#b4bcc4';
    ctx.fillRect(0, fy, w, 16);
    ctx.fillStyle = 'rgba(18,22,28,0.34)';
    ctx.fillRect(0, fy + 16, w, 10);
    bCtx.fillStyle = '#e8e8e8';
    bCtx.fillRect(0, fy, w, 16);

    // 4 Apartments / Curtain-Wall Bays per floor
    for (let bay = 0; bay < 4; bay++) {
      const bx = 20 + bay * 120;
      const bw = 96;
      const by = fy + 24;
      const bh = 86;

      // Recessed dark balcony alcove
      ctx.fillStyle = '#2d3744';
      ctx.fillRect(bx, by, bw, bh);
      bCtx.fillStyle = '#303030';
      bCtx.fillRect(bx, by, bw, bh);

      // Glossy sky-reflecting sliding glass door/window inside alcove
      const lit = rand() > 0.44;
      const wg = ctx.createLinearGradient(bx, by, bx, by + bh);
      wg.addColorStop(0.0, '#4f6d8a');
      wg.addColorStop(0.45, '#1b2b3b');
      wg.addColorStop(1.0, '#2a3d52');
      ctx.fillStyle = wg;
      ctx.fillRect(bx + 6, by + 6, bw - 12, bh - 26);

      // Glossy low-roughness window glass!
      rCtx.fillStyle = '#262626';
      rCtx.fillRect(bx + 6, by + 6, bw - 12, bh - 26);

      // Crisp aluminum window mullion
      ctx.fillStyle = '#aeb7c2';
      ctx.fillRect(bx + bw * 0.5 - 2, by + 6, 4, bh - 26);

      // Translucent frosted-glass balcony parapet railing
      ctx.fillStyle = 'rgba(176, 198, 218, 0.52)';
      ctx.fillRect(bx + 2, by + bh - 34, bw - 4, 30);
      ctx.fillStyle = '#dce2e8';
      ctx.fillRect(bx, by + bh - 36, bw, 4);
      bCtx.fillStyle = '#c8c8c8';
      bCtx.fillRect(bx, by + bh - 36, bw, 32);

      // Occasional miniature Japanese exterior AC condenser unit on balcony
      if (rand() > 0.55) {
        ctx.fillStyle = '#d4d8dc';
        ctx.fillRect(bx + 8, by + bh - 28, 22, 18);
        ctx.fillStyle = '#404850';
        ctx.beginPath();
        ctx.arc(bx + 17, by + bh - 19, 6, 0, Math.PI * 2);
        ctx.fill();
      }

      if (lit) {
        const warm = rand() > 0.32;
        const eg = eCtx.createLinearGradient(bx, by, bx, by + bh);
        eg.addColorStop(0, warm ? '#ffe8b8' : '#cce4ff');
        eg.addColorStop(1, warm ? '#e0a958' : '#8ebae8');
        eCtx.fillStyle = eg;
        eCtx.fillRect(bx + 8, by + 8, bw - 16, bh - 38);
      }
    }
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(canvas), 1, 1, true),
    normalMap: heightCanvasToNormalMap(bCanvas, 2.2, 1, 1),
    roughnessMap: configureTexture(new THREE.CanvasTexture(rCanvas), 1, 1, false),
    emissiveMap: configureTexture(new THREE.CanvasTexture(eCanvas), 1, 1, true),
  };
}

/**
 * Photorealistic alpha-cutout procedural botanical textures for:
 * - 'spruce': layered Alpine/Hakone conifer boughs with hundreds of crisp needles & shadowed woody core
 * - 'sakura': delicate Japanese cherry blossom flower clusters on dark cherry twigs
 * - 'grass': organic trackside wild meadow grass blades & stalks
 */
export function createFoliageCardTexture(
  kind: 'spruce' | 'sakura' | 'grass',
  isSnow = false
): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const rand = mulberry32(kind === 'spruce' ? 8101 : kind === 'sakura' ? 9203 : 3307);
  ctx.clearRect(0, 0, size, size);

  if (kind === 'spruce') {
    // Organic drooping Alpine conifer pine/spruce silhouette with layered needle sprays!
    // Central woody bark stem
    ctx.strokeStyle = '#3b2819';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(128, 250);
    ctx.lineTo(128, 28);
    ctx.stroke();

    // Paint 14 overlapping tiers of drooping conifer boughs from bottom to crown
    for (let tier = 0; tier < 15; tier++) {
      const f = tier / 14; // 0 = bottom wide boughs, 1 = narrow spire tip
      const cy = 228 - f * 204;
      const halfSpan = (1 - f * 0.86) * 108 + 10;
      const branches = 5 + Math.floor((1 - f) * 7);

      for (let b = 0; b < branches; b++) {
        const side = (b / Math.max(1, branches - 1)) * 2 - 1;
        const bx = 128 + side * halfSpan * (0.35 + rand() * 0.65);
        const by = cy + Math.abs(side) * 18 + (rand() - 0.5) * 10;

        // Draw dense pine needle spray cluster
        const needles = 16;
        for (let n = 0; n < needles; n++) {
          const ang = Math.atan2(by - (cy - 10), bx - 128) + (rand() - 0.5) * 1.45;
          const len = 10 + rand() * 18;
          const nx = bx + Math.cos(ang) * len;
          const ny = by + Math.sin(ang) * len;

          const lit = f * 0.45 + (1 - Math.abs(side) * 0.25) * 0.35 + rand() * 0.3;
          if (isSnow && rand() > 0.48 - f * 0.25) {
            const sv = 210 + Math.floor(rand() * 40);
            ctx.strokeStyle = `rgb(${sv - 6},${sv},${sv + 8})`;
          } else {
            const g = Math.floor(42 + lit * 56);
            const r = Math.floor(20 + lit * 30);
            const bl = Math.floor(24 + lit * 26);
            ctx.strokeStyle = `rgb(${r},${g},${bl})`;
          }
          ctx.lineWidth = 2.6 + rand() * 1.6;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(nx, ny);
          ctx.stroke();
        }
      }
    }
  } else if (kind === 'sakura') {
    // Organic gnarled dark cherry-bark branches radiating inside the blossom canopy
    ctx.strokeStyle = '#3d2824';
    for (let b = 0; b < 7; b++) {
      const ang = -Math.PI * 0.5 + (b - 3) * 0.42 + (rand() - 0.5) * 0.2;
      ctx.lineWidth = 5 - Math.abs(b - 3) * 0.6;
      ctx.beginPath();
      ctx.moveTo(128, 224);
      ctx.quadraticCurveTo(
        128 + Math.cos(ang) * 45,
        155 + Math.sin(ang) * 35,
        128 + Math.cos(ang) * 92,
        128 + Math.sin(ang) * 86
      );
      ctx.stroke();
    }

    // Hundreds of airy 5-petal pink/blush-white Sakura blossoms forming a lacy organic crown!
    for (let i = 0; i < 320; i++) {
      const a = rand() * Math.PI * 2;
      const rad = Math.pow(rand(), 0.62) * 102;
      const cx = 128 + Math.cos(a) * rad * 1.04;
      const cy = 124 + Math.sin(a) * rad * 0.92;
      const sz = 4.2 + rand() * 5.8;

      const shade = rand();
      const col = isSnow
        ? shade > 0.5
          ? '#f8eff3'
          : '#e8ced8'
        : shade > 0.7
          ? '#fff2f7'
          : shade > 0.3
            ? '#fac9db'
            : '#ee9cb9';
      ctx.fillStyle = col;
      // 5-petal blossom cluster
      for (let p = 0; p < 5; p++) {
        const pa = (p / 5) * Math.PI * 2 + rand() * 0.3;
        ctx.beginPath();
        ctx.ellipse(
          cx + Math.cos(pa) * sz * 0.52,
          cy + Math.sin(pa) * sz * 0.52,
          sz * 0.48,
          sz * 0.32,
          pa,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      // Deep rose blossom center dot
      ctx.fillStyle = '#cf638a';
      ctx.beginPath();
      ctx.arc(cx, cy, sz * 0.18, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Wild naturalistic trackside grass blades & meadow stalks
    for (let i = 0; i < 95; i++) {
      const bx = 18 + rand() * 220;
      const bh = 75 + rand() * 155;
      const bend = (rand() - 0.5) * 68;
      const g = isSnow ? 175 + Math.floor(rand() * 40) : 78 + Math.floor(rand() * 64);
      const r = isSnow ? 170 + Math.floor(rand() * 35) : 52 + Math.floor(rand() * 56);
      const b = isSnow ? 182 + Math.floor(rand() * 35) : 32 + Math.floor(rand() * 28);
      const grad = ctx.createLinearGradient(bx, 256, bx + bend, 256 - bh);
      grad.addColorStop(0, `rgb(${Math.floor(r * 0.55)},${Math.floor(g * 0.55)},${Math.floor(b * 0.55)})`);
      grad.addColorStop(1, `rgb(${r},${g},${b})`);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 3 + rand() * 3.5;
      ctx.beginPath();
      ctx.moveTo(bx, 256);
      ctx.quadraticCurveTo(bx + bend * 0.35, 256 - bh * 0.55, bx + bend, 256 - bh);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}


