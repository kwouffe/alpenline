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
 * Procedural dual-track ballast + concrete sleeper texture.
 * U spans across single track width (~3.4m), V runs along track (~2.4m = 4 sleepers).
 */
export function createTrackBedTexture(snowy = false): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const w = 512;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);
  const { canvas: bCanvas, ctx: bCtx } = makeCanvas(w, h);
  const rand = mulberry32(4211);

  // Base crushed granite ballast fill
  ctx.fillStyle = snowy ? '#8e98a3' : '#585652';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#555555';
  bCtx.fillRect(0, 0, w, h);

  // Layered gravel stones
  for (let i = 0; i < 6500; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 1.5 + rand() * 3.8;
    const shade = snowy
      ? 145 + Math.floor(rand() * 80)
      : 56 + Math.floor(rand() * 68);
    const tint = snowy ? 8 : Math.floor((rand() - 0.5) * 14);
    ctx.fillStyle = `rgb(${shade + tint},${shade},${shade - (snowy ? -10 : 4)})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.6 + rand() * 0.5), rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();

    const bVal = 70 + Math.floor(rand() * 140);
    bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    bCtx.fillRect(x, y, r * 1.2, r * 1.2);
  }

  // Subtle dark center oil/brake-dust strip between rails
  const centerGrad = ctx.createLinearGradient(w * 0.25, 0, w * 0.75, 0);
  centerGrad.addColorStop(0, 'rgba(30,26,22,0)');
  centerGrad.addColorStop(0.5, snowy ? 'rgba(65,70,78,0.32)' : 'rgba(28,22,18,0.42)');
  centerGrad.addColorStop(1, 'rgba(30,26,22,0)');
  ctx.fillStyle = centerGrad;
  ctx.fillRect(w * 0.25, 0, w * 0.5, h);

  // 4 Concrete sleepers per tile (spacing = 128px -> 0.6m real sleeper spacing)
  const sleeperCount = 4;
  const sleeperStep = h / sleeperCount;
  const sleeperX = w * 0.14;
  const sleeperW = w * 0.72;
  const sleeperH = 38;

  for (let i = 0; i < sleeperCount; i++) {
    const sy = i * sleeperStep + (sleeperStep - sleeperH) * 0.5;

    // Ambient occlusion shadow under sleeper
    ctx.fillStyle = 'rgba(12,12,10,0.48)';
    ctx.fillRect(sleeperX - 4, sy - 3, sleeperW + 8, sleeperH + 8);

    // Concrete sleeper body with weathered gradient
    const sg = ctx.createLinearGradient(0, sy, 0, sy + sleeperH);
    sg.addColorStop(0, snowy ? '#c5cdd4' : '#96938c');
    sg.addColorStop(0.5, snowy ? '#aab4be' : '#85827b');
    sg.addColorStop(1, snowy ? '#87919b' : '#6c6a64');
    ctx.fillStyle = sg;
    ctx.fillRect(sleeperX, sy, sleeperW, sleeperH);

    // Bump height for sleeper
    bCtx.fillStyle = '#dcdcdc';
    bCtx.fillRect(sleeperX, sy, sleeperW, sleeperH);

    // Subtle concrete speckles
    for (let s = 0; s < 55; s++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(20,20,20,0.12)';
      ctx.fillRect(sleeperX + rand() * sleeperW, sy + rand() * sleeperH, 3, 2);
    }

    // Rail fastener plates (Pandrol clips) at standard gauge positions (u ~ 0.29 and 0.71)
    const railPos = [w * 0.29, w * 0.71];
    for (const rx of railPos) {
      ctx.fillStyle = '#3b332c';
      ctx.fillRect(rx - 14, sy + 5, 28, sleeperH - 10);
      ctx.fillStyle = '#5c4b3f';
      ctx.fillRect(rx - 9, sy + 9, 18, sleeperH - 18);
      bCtx.fillStyle = '#ffffff';
      bCtx.fillRect(rx - 12, sy + 6, 24, sleeperH - 12);
    }
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(canvas), 1, 1, true),
    bumpMap: configureTexture(new THREE.CanvasTexture(bCanvas), 1, 1, false),
  };
}

/**
 * Alpine dressed granite stone masonry for curved viaducts & tunnel portals.
 */
export function createViaductStoneTexture(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const w = 512;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);
  const { canvas: bCanvas, ctx: bCtx } = makeCanvas(w, h);
  const rand = mulberry32(9917);

  // Dark recessed mortar base
  ctx.fillStyle = '#4a4a47';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#222222';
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
      const shade = 128 + Math.floor((rand() - 0.5) * 44);
      const warm = Math.floor((rand() - 0.45) * 18);
      const moss = rand() > 0.82 ? 12 : 0;
      ctx.fillStyle = `rgb(${shade + warm},${shade + moss},${shade - 4})`;
      ctx.fillRect(x + 3, y + 3, colW - 6, rowH - 6);

      // Subtle bevel highlight on top edge
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(x + 3, y + 3, colW - 6, 4);
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(x + 3, y + rowH - 7, colW - 6, 4);

      const bv = 160 + Math.floor(rand() * 65);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x + 3, y + 3, colW - 6, rowH - 6);
    }
  }

  // Vertical rain-streak weathering
  for (let i = 0; i < 40; i++) {
    const sx = rand() * w;
    const grad = ctx.createLinearGradient(sx, 0, sx, h);
    grad.addColorStop(0, 'rgba(25,28,24,0.18)');
    grad.addColorStop(0.6, 'rgba(25,28,24,0.03)');
    grad.addColorStop(1, 'rgba(25,28,24,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(sx, 0, 4 + rand() * 14, h);
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(canvas), 1, 1, true),
    bumpMap: configureTexture(new THREE.CanvasTexture(bCanvas), 1, 1, false),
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
export function createCabDmiScreenTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 192);
  ctx.fillStyle = '#0b1420';
  ctx.fillRect(0, 0, 512, 192);

  // Subtle instrument dividers
  ctx.strokeStyle = '#1f3652';
  ctx.lineWidth = 3;
  ctx.strokeRect(6, 6, 500, 180);
  ctx.beginPath();
  ctx.moveTo(190, 6);
  ctx.lineTo(190, 186);
  ctx.moveTo(355, 6);
  ctx.lineTo(355, 186);
  ctx.stroke();

  // Miniature ETCS circular dial
  ctx.strokeStyle = '#29496b';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(98, 102, 54, Math.PI * 0.78, Math.PI * 2.22);
  ctx.stroke();

  ctx.strokeStyle = '#36d684';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(98, 102, 54, Math.PI * 0.78, Math.PI * 1.45);
  ctx.stroke();

  ctx.fillStyle = '#dce8f5';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('ETCS L2', 98, 110);

  // Center planning area bars
  ctx.textAlign = 'left';
  ctx.fillStyle = '#6c92b8';
  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.fillText('PROFIL VOIE', 206, 34);
  ctx.fillStyle = '#2a5a85';
  ctx.fillRect(206, 52, 130, 14);
  ctx.fillStyle = '#2ed47a';
  ctx.fillRect(206, 80, 96, 14);
  ctx.fillStyle = '#f0b429';
  ctx.fillRect(206, 108, 64, 14);
  ctx.fillStyle = '#7ea6cc';
  ctx.fillText('CG 5.0 · CF 0.0', 206, 158);

  // Right status lamps
  ctx.fillStyle = '#2ed47a';
  ctx.fillRect(376, 32, 108, 28);
  ctx.fillStyle = '#08131d';
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText('KVB ACTIF', 386, 52);

  ctx.fillStyle = '#1b314a';
  ctx.fillRect(376, 74, 108, 28);
  ctx.fillStyle = '#a3c4e6';
  ctx.fillText('15 kV 16.7Hz', 382, 93);

  ctx.fillStyle = '#1b314a';
  ctx.fillRect(376, 116, 108, 28);
  ctx.fillStyle = '#a3c4e6';
  ctx.fillText('IC-81 ALPES', 382, 135);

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
 * Procedural Shinkansen passenger car livery supporting all 6 Japanese high-speed models
 * (N700S, E5 Hayabusa, E6 Komachi, Series 500, E7 Kagayaki, Series 0 Hikari).
 */
export function createShinkansenCoachTexture(model: {
  code: string;
  bodyColor: string;
  upperColor: string;
  stripeColor: string;
  accentColor: string;
  skirtColor: string;
  noseStyle: string;
}): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const w = 1024;
  const h = 256;
  const { canvas, ctx } = makeCanvas(w, h);
  const { canvas: eCanvas, ctx: eCtx } = makeCanvas(w, h);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // Main carbody shell
  ctx.fillStyle = model.bodyColor;
  ctx.fillRect(0, 0, w, h);

  // Upper roof/cantrail band specific to each Shinkansen series!
  if (model.noseStyle === 'duckbill_e5' || model.noseStyle === 'sleek_e6' || model.noseStyle === 'one_motion_e7') {
    ctx.fillStyle = model.upperColor;
    ctx.fillRect(0, 0, w, 92);
    // Signature waist stripe (Hayate pink / Akita silver / Hokuriku copper-gold)
    ctx.fillStyle = model.stripeColor;
    ctx.fillRect(0, 92, w, 16);
    ctx.fillStyle = model.accentColor;
    ctx.fillRect(0, 108, w, 5);
  } else if (model.noseStyle === 'needle_500') {
    ctx.fillStyle = model.upperColor;
    ctx.fillRect(0, 0, w, 72);
    ctx.fillStyle = model.stripeColor;
    ctx.fillRect(0, 128, w, 24);
    ctx.fillStyle = model.accentColor;
    ctx.fillRect(0, 152, w, 8);
  } else if (model.noseStyle === 'bullet_0') {
    // Classic 1964 Tokaido broad blue window band + lower pin-stripe
    ctx.fillStyle = model.stripeColor;
    ctx.fillRect(0, 74, w, 78);
    ctx.fillStyle = model.stripeColor;
    ctx.fillRect(0, 186, w, 14);
  } else {
    // N700S Supreme dual JR Central blue pinstripes below windows
    ctx.fillStyle = model.stripeColor;
    ctx.fillRect(0, 152, w, 14);
    ctx.fillStyle = model.accentColor;
    ctx.fillRect(0, 172, w, 7);
  }

  // Smooth aerodynamic underbody skirt
  ctx.fillStyle = model.skirtColor;
  ctx.fillRect(0, 212, w, 44);
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fillRect(0, 210, w, 3);

  // Authentic compact Shinkansen pressure-sealed passenger windows (14 sleek rounded windows!)
  const winCount = 14;
  const startX = 94;
  const spanW = w - startX * 2;
  const step = spanW / winCount;

  for (let i = 0; i < winCount; i++) {
    const wx = startX + i * step + 7;
    const ww = step - 14;
    const wy = 96;
    const wh = 44;

    const wg = ctx.createLinearGradient(wx, wy, wx, wy + wh);
    wg.addColorStop(0, '#364d66');
    wg.addColorStop(0.5, '#131d29');
    wg.addColorStop(1, '#223142');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.roundRect(wx, wy, ww, wh, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(200,215,230,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Warm crisp cabin glow at night / inside Hakone tunnel
    const eg = eCtx.createLinearGradient(wx, wy, wx, wy + wh);
    eg.addColorStop(0, '#fff2d1');
    eg.addColorStop(1, '#e8b668');
    eCtx.fillStyle = eg;
    eCtx.beginPath();
    eCtx.roundRect(wx + 2, wy + 2, ww - 4, wh - 4, 4);
    eCtx.fill();
  }

  // Flush plug passenger doors at both ends
  for (const dx of [24, w - 72]) {
    ctx.strokeStyle = 'rgba(30,40,55,0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(dx, 56, 48, 154);
    ctx.fillStyle = '#1b2836';
    ctx.fillRect(dx + 12, 96, 24, 46);
    eCtx.fillStyle = '#f0c47a';
    eCtx.fillRect(dx + 14, 98, 20, 42);
  }

  // Series emblem
  ctx.fillStyle = model.noseStyle === 'needle_500' ? '#ffffff' : '#183254';
  ctx.font = '700 18px "Space Grotesk", sans-serif';
  ctx.fillText(`SHINKANSEN  ${model.code}`, 104, 198);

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
 * Modern Japanese urban residential/office facade for Tokaido corridor towns (Yokohama, Odawara, Shizuoka).
 */
export function createJapaneseBuildingTexture(): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const w = 256;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);
  const { canvas: eCanvas, ctx: eCtx } = makeCanvas(w, h);
  const rand = mulberry32(7723);

  ctx.fillStyle = '#cfd5dc';
  ctx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // Subtle ceramic tile grid typical of Japanese mid-rise buildings
  for (let y = 0; y < h; y += 64) {
    ctx.fillStyle = '#adb6c0';
    ctx.fillRect(0, y, w, 6);
    for (let x = 16; x < w - 24; x += 56) {
      const lit = rand() > 0.42;
      ctx.fillStyle = '#243445';
      ctx.fillRect(x, y + 14, 40, 38);
      ctx.strokeStyle = '#e4e9ee';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y + 14, 40, 38);
      if (lit) {
        eCtx.fillStyle = rand() > 0.3 ? '#ffe7b3' : '#b8dcff';
        eCtx.fillRect(x + 2, y + 16, 36, 34);
      }
    }
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(canvas), 1, 1, true),
    emissiveMap: configureTexture(new THREE.CanvasTexture(eCanvas), 1, 1, true),
  };
}


