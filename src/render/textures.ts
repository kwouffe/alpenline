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
