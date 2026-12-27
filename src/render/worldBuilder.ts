import * as THREE from 'three';
import type { SignalAspect, WeatherPreset } from '../types.ts';
import type { RouteData } from '../core/route.ts';
import { getStationName, t } from '../i18n.ts';
import {
  createPlatformTexture,
  createRailwayMarkerTexture,
  createSpeedBoardTexture,
  createStationSignTexture,
  createTrackBedTexture,
  createTunnelLiningTexture,
  createViaductStoneTexture,
} from './textures.ts';

export interface SignalVisual {
  id: string;
  greenMat: THREE.MeshBasicMaterial;
  amberMat: THREE.MeshBasicMaterial;
  redMat: THREE.MeshBasicMaterial;
  glowLight?: THREE.PointLight;
}

export interface CrossingVisual {
  s: number;
  barriers: THREE.Object3D[];
  lampLeftMat: THREE.MeshBasicMaterial;
  lampRightMat: THREE.MeshBasicMaterial;
  currentAngle: number;
}

export interface BuiltWorld {
  root: THREE.Group;
  signals: Map<string, SignalVisual>;
  crossings: CrossingVisual[];
  nightEmissiveMaterials: THREE.MeshStandardMaterial[];
  platformLights: THREE.PointLight[];
  waterMeshes: THREE.Mesh[];
  updateDynamic(
    playerS: number,
    aspects: Record<string, SignalAspect>,
    isNight: boolean,
    elapsedSec: number,
    dt: number
  ): void;
  dispose(): void;
}

/** Deterministic 2D hash & smooth value noise for Alpine terrain and scenery */
function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function noise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2D(x: number, z: number): number {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    v += amp * noise2D(x * freq, z * freq);
    freq *= 2.03;
    amp *= 0.5;
  }
  return v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Build a proper right-handed basis Matrix4 aligned with TrackSample (nose -> -Z, up -> +Y, right -> +X) */
export function sampleToMatrix4(
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
  ux: number,
  uy: number,
  uz: number,
  tx: number,
  ty: number,
  tz: number,
  out = new THREE.Matrix4()
): THREE.Matrix4 {
  return out.set(
    rx, ux, -tx, x,
    ry, uy, -ty, y,
    rz, uz, -tz, z,
    0, 0, 0, 1
  );
}

/**
 * Extrude a 2D cross-section profile [(lat, up), ...] along a spline span [sStart, sEnd].
 */
function buildExtrudedRibbon(
  route: RouteData,
  sStart: number,
  sEnd: number,
  stepM: number,
  profile: Array<{ lat: number; up: number; u: number }>,
  vScale: number,
  trackOffset = 0,
  useCant = true
): THREE.BufferGeometry {
  const segCount = Math.max(1, Math.ceil((sEnd - sStart) / stepM));
  const cols = profile.length;
  const vertCount = (segCount + 1) * cols;

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  for (let i = 0; i <= segCount; i++) {
    const s = Math.min(sEnd, sStart + (i / segCount) * (sEnd - sStart));
    const sp = route.spline.sampleAt(s);
    const rx = useCant ? sp.rx : Math.cos(sp.heading);
    const ry = useCant ? sp.ry : 0;
    const rz = useCant ? sp.rz : Math.sin(sp.heading);
    const ux = useCant ? sp.ux : 0;
    const uy = useCant ? sp.uy : 1;
    const uz = useCant ? sp.uz : 0;

    const baseX = sp.x + rx * trackOffset;
    const baseY = sp.y + ry * trackOffset;
    const baseZ = sp.z + rz * trackOffset;

    for (let j = 0; j < cols; j++) {
      const idx = i * cols + j;
      const p = profile[j];
      positions[idx * 3] = baseX + rx * p.lat + ux * p.up;
      positions[idx * 3 + 1] = baseY + ry * p.lat + uy * p.up;
      positions[idx * 3 + 2] = baseZ + rz * p.lat + uz * p.up;
      uvs[idx * 2] = p.u;
      uvs[idx * 2 + 1] = s * vScale;
    }

    if (i < segCount) {
      for (let j = 0; j < cols - 1; j++) {
        const a = i * cols + j;
        const b = a + 1;
        const c = (i + 1) * cols + j;
        const d = c + 1;
        // Front face pointing upward/outward when profile goes left -> right
        indices.push(a, b, c, b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildAlpineWorld(route: RouteData, weather: WeatherPreset): BuiltWorld {
  const root = new THREE.Group();
  const isSnow = weather === 'snow';
  const isWet = weather === 'rain';

  const signals = new Map<string, SignalVisual>();
  const crossings: CrossingVisual[] = [];
  const nightEmissiveMaterials: THREE.MeshStandardMaterial[] = [];
  const platformLights: THREE.PointLight[] = [];
  const waterMeshes: THREE.Mesh[] = [];
  const disposables: Array<{ dispose(): void }> = [];

  const trackTex = createTrackBedTexture(isSnow);
  const stoneTex = createViaductStoneTexture();
  const tunnelTex = createTunnelLiningTexture();
  const platformTex = createPlatformTexture();
  disposables.push(
    trackTex.map,
    trackTex.bumpMap,
    stoneTex.map,
    stoneTex.bumpMap,
    tunnelTex,
    platformTex
  );

  // =========================================================================
  // 1. DUAL-TRACK BALLAST BED & 4 GLEAMING STEEL RAILS
  // =========================================================================
  const ballastMat = new THREE.MeshStandardMaterial({
    map: trackTex.map,
    bumpMap: trackTex.bumpMap,
    bumpScale: 0.08,
    roughness: isWet ? 0.52 : 0.92,
    metalness: 0.04,
  });
  disposables.push(ballastMat);

  // Build ballast + sleeper trackbed for both main (0) and adjacent (-4.2m) tracks
  const trackProfile = [
    { lat: -2.05, up: -0.35, u: 0.0 },
    { lat: -1.55, up: 0.0, u: 0.06 },
    { lat: 1.55, up: 0.0, u: 0.94 },
    { lat: 2.05, up: -0.35, u: 1.0 },
  ];
  for (const offset of [0, route.adjacentTrackOffset]) {
    const bedGeo = buildExtrudedRibbon(route, 0, route.spline.totalLength, 6, trackProfile, 1 / 2.4, offset, true);
    const bedMesh = new THREE.Mesh(bedGeo, ballastMat);
    bedMesh.receiveShadow = true;
    root.add(bedMesh);
    disposables.push(bedGeo);
  }

  // Center gravel infill between the two tracks
  const gravelMat = new THREE.MeshStandardMaterial({
    color: isSnow ? '#9ea8b2' : '#56534e',
    roughness: isWet ? 0.55 : 0.95,
  });
  const centerProfile = [
    { lat: -2.7, up: -0.18, u: 0 },
    { lat: -1.5, up: -0.18, u: 1 },
  ];
  const centerGeo = buildExtrudedRibbon(route, 0, route.spline.totalLength, 10, centerProfile, 0.2, 0, true);
  const centerMesh = new THREE.Mesh(centerGeo, gravelMat);
  centerMesh.receiveShadow = true;
  root.add(centerMesh);
  disposables.push(centerGeo, gravelMat);

  // 4 Shiny Steel Rails (standard gauge 1.435m -> ±0.7175m)
  const railMat = new THREE.MeshStandardMaterial({
    color: '#c2cad1',
    metalness: 0.86,
    roughness: isWet ? 0.14 : 0.26,
  });
  disposables.push(railMat);

  const railHalfW = 0.055;
  const railH = 0.14;
  const railProfile = [
    { lat: -railHalfW, up: 0.0, u: 0 },
    { lat: -railHalfW, up: railH, u: 0.3 },
    { lat: railHalfW, up: railH, u: 0.7 },
    { lat: railHalfW, up: 0.0, u: 1.0 },
  ];

  for (const trackOff of [0, route.adjacentTrackOffset]) {
    for (const railSide of [-0.7175, 0.7175]) {
      const rGeo = buildExtrudedRibbon(
        route,
        0,
        route.spline.totalLength,
        6,
        railProfile,
        0.5,
        trackOff + railSide,
        true
      );
      const rMesh = new THREE.Mesh(rGeo, railMat);
      root.add(rMesh);
      disposables.push(rGeo);
    }
  }

  // =========================================================================
  // 2. OVERHEAD ELECTRIFICATION (CATENARY MASTS, CANTILEVERS & WIRES)
  // =========================================================================
  const mastMat = new THREE.MeshStandardMaterial({
    color: '#636d77',
    metalness: 0.55,
    roughness: 0.5,
  });
  const wireMat = new THREE.MeshBasicMaterial({ color: '#1b2025' });
  disposables.push(mastMat, wireMat);

  const mastPositions: THREE.Matrix4[] = [];
  const mastCrossbarPositions: THREE.Matrix4[] = [];

  for (let s = 30; s < route.spline.totalLength - 40; s += 52) {
    const { kind } = route.getStructureAt(s);
    if (kind === 'tunnel' || kind === 'snowshed' || kind === 'truss_bridge') continue;
    const sp = route.spline.sampleAt(s);
    const rx = Math.cos(sp.heading);
    const rz = Math.sin(sp.heading);

    // Right mast (+2.95m) and Left mast (-7.15m) forming overhead portal frames
    for (const sideLat of [2.95, route.adjacentTrackOffset - 2.95]) {
      const mx = sp.x + rx * sideLat;
      const my = sp.y + 3.4;
      const mz = sp.z + rz * sideLat;
      mastPositions.push(
        sampleToMatrix4(mx, my, mz, rx, 0, rz, 0, 1, 0, sp.tx, 0, sp.tz, new THREE.Matrix4())
      );
    }

    // Overhead portal beam spanning between the two masts at y + 6.45m
    const midLat = route.adjacentTrackOffset * 0.5;
    mastCrossbarPositions.push(
      sampleToMatrix4(
        sp.x + rx * midLat,
        sp.y + 6.45,
        sp.z + rz * midLat,
        rx, 0, rz,
        0, 1, 0,
        sp.tx, 0, sp.tz,
        new THREE.Matrix4()
      )
    );
  }

  const mastGeo = new THREE.BoxGeometry(0.22, 7.2, 0.22);
  const mastInst = new THREE.InstancedMesh(mastGeo, mastMat, mastPositions.length);
  mastPositions.forEach((m, i) => mastInst.setMatrixAt(i, m));
  mastInst.instanceMatrix.needsUpdate = true;
  root.add(mastInst);

  const barGeo = new THREE.BoxGeometry(10.5, 0.16, 0.16);
  const barInst = new THREE.InstancedMesh(barGeo, mastMat, mastCrossbarPositions.length);
  mastCrossbarPositions.forEach((m, i) => barInst.setMatrixAt(i, m));
  barInst.instanceMatrix.needsUpdate = true;
  root.add(barInst);
  disposables.push(mastGeo, barGeo);

  // Continuous overhead contact wire (+5.35m) & messenger wire (+6.2m) above both tracks
  const wireProfile = [
    { lat: -0.025, up: 5.35, u: 0 },
    { lat: 0.025, up: 5.35, u: 1 },
  ];
  const messengerProfile = [
    { lat: -0.02, up: 6.18, u: 0 },
    { lat: 0.02, up: 6.18, u: 1 },
  ];
  for (const offset of [0, route.adjacentTrackOffset]) {
    const wGeo = buildExtrudedRibbon(route, 0, route.spline.totalLength, 24, wireProfile, 0.1, offset, false);
    const mGeo = buildExtrudedRibbon(route, 0, route.spline.totalLength, 24, messengerProfile, 0.1, offset, false);
    root.add(new THREE.Mesh(wGeo, wireMat), new THREE.Mesh(mGeo, wireMat));
    disposables.push(wGeo, mGeo);
  }

  // =========================================================================
  // 3. SCULPTED TRACK-CORRIDOR ALPINE TERRAIN (WITH PORTAL CUTOUTS & GORGES)
  // =========================================================================
  const lateralProfile = [
    -330, -230, -155, -96, -54, -28, -14, -7.2, 2.9, 11, 24, 50, 92, 155, 235, 330,
  ];
  const terrainStep = 20;
  const sMin = -120;
  const sMax = route.spline.totalLength + 200;
  const rows = Math.ceil((sMax - sMin) / terrainStep) + 1;
  const cols = lateralProfile.length;

  const tPos = new Float32Array(rows * cols * 3);
  const tCol = new Float32Array(rows * cols * 3);
  const tIndices: number[] = [];

  // Helper to evaluate sculpted alpine terrain height at any (s, lateral)
  const evalTerrainHeight = (s: number, lat: number, wx: number, wz: number, trackY: number): number => {
    const { kind, span } = route.getStructureAt(s);
    const absLatFromTrack = lat < -2.1 ? Math.abs(lat + 4.2) : Math.abs(lat);
    const inCorridor = lat >= -7.3 && lat <= 3.0;

    // 1. Inside bridges / viaducts: carve deep river/gorge valley beneath the track!
    let bridgePlunge = 0;
    for (const st of route.structures) {
      if (st.kind === 'truss_bridge' || st.kind === 'viaduct') {
        const margin = 55;
        if (s >= st.sStart - margin && s <= st.sEnd + margin) {
          const tIn = smoothstep(st.sStart - margin, st.sStart + 28, s);
          const tOut = 1 - smoothstep(st.sEnd - 28, st.sEnd + margin, s);
          const env = tIn * tOut;
          const lateralCanyon = Math.exp(-(lat * lat) / (135 * 135));
          bridgePlunge = Math.max(bridgePlunge, env * st.reliefHeight * (0.45 + 0.55 * lateralCanyon));
        }
      }
    }

    // 2. Summit Tunnel: build towering granite Alpine massif over the bore!
    let tunnelMountain = 0;
    for (const st of route.structures) {
      if (st.kind === 'tunnel') {
        const margin = 42;
        if (s >= st.sStart - margin && s <= st.sEnd + margin) {
          const tIn = smoothstep(st.sStart - margin, st.sStart + 45, s);
          const tOut = 1 - smoothstep(st.sEnd - 45, st.sEnd + margin, s);
          const env = tIn * tOut;
          tunnelMountain = Math.max(tunnelMountain, env * (st.reliefHeight + 18 * fbm2D(wx * 0.008, wz * 0.008)));
        }
      }
    }

    // 3. Station shelf flattening (keep surrounding town/platform area gentle & realistic)
    let stationFlatten = 0;
    for (const st of route.stations) {
      if (s >= st.sStart - 80 && s <= st.sEnd + 80) {
        const env =
          smoothstep(st.sStart - 80, st.sStart, s) * (1 - smoothstep(st.sEnd, st.sEnd + 80, s));
        const latEnv = 1 - smoothstep(14, 78, Math.abs(lat));
        stationFlatten = Math.max(stationFlatten, env * latEnv);
      }
    }

    // 4. Lake basin flattening around Seeblick Terminus (s > 10300, right & ahead)
    let lakeDip = 0;
    if (s > 10200) {
      const sEnv = smoothstep(10200, 10820, s);
      const lakeSide = smoothstep(12, 55, lat) + smoothstep(11110, 11220, s);
      lakeDip = Math.min(1, lakeSide) * sEnv * 14;
    }

    // Base roadbed height if on track corridor
    if (inCorridor && bridgePlunge < 0.2 && tunnelMountain < 2.0) {
      return trackY - 0.36;
    }

    // Natural multi-octave Alpine relief outside trackbed
    const nLarge = fbm2D(wx * 0.0024 + 3.1, wz * 0.0024 - 1.7);
    const nMed = fbm2D(wx * 0.0075 - 5.2, wz * 0.0075 + 2.4);
    const ridge = Math.pow(Math.abs(nLarge * 2 - 1), 1.35);

    // Mountainous asymmetry: higher rugged cliffs on uphill/right side during mountain ascent (s 2800..6600)
    const mountainZone = smoothstep(2100, 3400, s) * (1 - smoothstep(8200, 9800, s));
    const sideSlope =
      lat > 0
        ? Math.pow(Math.max(0, lat - 4) / 220, 1.38) * (72 + 125 * mountainZone)
        : Math.pow(Math.max(0, -lat - 7) / 230, 1.35) * (58 + 70 * mountainZone) -
          mountainZone * smoothstep(12, 95, -lat) * 34; // Open valley drop on left during cliffside climb!

    // Snowshed uphill cliff directly on right
    let snowshedCliff = 0;
    if (kind === 'snowshed' && span && lat > 2.5) {
      snowshedCliff = smoothstep(2.5, 22, lat) * 36;
    }

    const noiseRelief = (nLarge * 48 + nMed * 16 + ridge * 46) * smoothstep(5, 85, absLatFromTrack);
    const rawRel = sideSlope + noiseRelief + snowshedCliff - 8 * smoothstep(10, 65, absLatFromTrack);

    const blendedRel = rawRel * (1 - stationFlatten * 0.88);
    let finalY = trackY - 0.36 + blendedRel * smoothstep(3.5, 16, absLatFromTrack);

    // Apply bridge gorge plunge and tunnel mountain cover
    finalY -= bridgePlunge;
    finalY += tunnelMountain;
    finalY -= lakeDip;

    // Keep trackbed clear outside tunnel/bridges
    if (inCorridor && bridgePlunge < 0.2 && tunnelMountain < 2.0) {
      finalY = trackY - 0.36;
    }

    return finalY;
  };

  const cGrassLow = new THREE.Color(isSnow ? '#cfdbe6' : '#4a6b3d');
  const cGrassHigh = new THREE.Color(isSnow ? '#dfe9f2' : '#657a44');
  const cRock = new THREE.Color(isSnow ? '#6b7582' : '#6a6d70');
  const cRockDark = new THREE.Color('#4a4e54');
  const cSnow = new THREE.Color('#eef4fa');
  const cShore = new THREE.Color('#7f7c72');
  const tmpColor = new THREE.Color();

  for (let r = 0; r < rows; r++) {
    const s = sMin + r * terrainStep;
    const sp = route.spline.sampleAt(s);
    const rx = Math.cos(sp.heading);
    const rz = Math.sin(sp.heading);

    for (let c = 0; c < cols; c++) {
      const lat = lateralProfile[c];
      const wx = sp.x + rx * lat;
      const wz = sp.z + rz * lat;
      const wy = evalTerrainHeight(s, lat, wx, wz, sp.y);
      const idx = r * cols + c;
      tPos[idx * 3] = wx;
      tPos[idx * 3 + 1] = wy;
      tPos[idx * 3 + 2] = wz;

      // Biome vertex coloring based on elevation ASL, noise, and steepness proxy
      const elevASL = wy + route.spline.baseElevationASL;
      const nVar = noise2D(wx * 0.025, wz * 0.025);

      tmpColor.copy(cGrassLow).lerp(cGrassHigh, nVar);

      // Rocky cliffs on steep transitions or high granite cuts
      const cliffiness = Math.min(1, Math.abs(wy - sp.y) / 38) * smoothstep(14, 70, Math.abs(lat));
      if (elevASL > 490 || cliffiness > 0.45) {
        const rockMix = Math.min(1, smoothstep(485, 565, elevASL) * 0.65 + cliffiness * 0.65);
        tmpColor.lerp(nVar > 0.5 ? cRock : cRockDark, rockMix);
      }

      // Gravel shore right beside tracks or water
      if (Math.abs(lat) < 10) {
        tmpColor.lerp(cShore, 0.55);
      }

      // Alpine glacier snowline (lower in Winter Descent)
      const snowLine = isSnow ? 415 : 548 + nVar * 28;
      if (elevASL > snowLine) {
        const snowMix = smoothstep(snowLine, snowLine + 38, elevASL);
        tmpColor.lerp(cSnow, isSnow ? 0.92 : snowMix * 0.88);
      }

      tCol[idx * 3] = tmpColor.r;
      tCol[idx * 3 + 1] = tmpColor.g;
      tCol[idx * 3 + 2] = tmpColor.b;
    }
  }

  // Emit terrain triangles, punching clean holes right across Tunnel Entry & Exit Portals!
  const tunnelSpan = route.structures.find((st) => st.kind === 'tunnel');
  for (let r = 0; r < rows - 1; r++) {
    const sMid = sMin + (r + 0.5) * terrainStep;
    for (let c = 0; c < cols - 1; c++) {
      const latMid = (lateralProfile[c] + lateralProfile[c + 1]) * 0.5;
      // Punch unobstructed tunnel mouth opening at entry and exit portals
      if (tunnelSpan && latMid > -11 && latMid < 7) {
        const nearEntry = Math.abs(sMid - tunnelSpan.sStart) < 32;
        const nearExit = Math.abs(sMid - tunnelSpan.sEnd) < 32;
        if (nearEntry || nearExit) continue;
      }

      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      tIndices.push(a, b, d, b, e, d);
    }
  }

  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
  terrainGeo.setIndex(tIndices);
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: isWet ? 0.72 : 0.94,
    metalness: 0.02,
    flatShading: false,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  root.add(terrainMesh);
  disposables.push(terrainGeo, terrainMat);

  // =========================================================================
  // 4. DISTANT SNOW-CAPPED ALPINE MOUNTAIN PEAKS RING
  // =========================================================================
  const peakGeo = new THREE.ConeGeometry(1, 1, 6);
  // Paint snowcap on upper half of peak cone via vertex colors
  const pPosAttr = peakGeo.getAttribute('position');
  const pColors = new Float32Array(pPosAttr.count * 3);
  for (let i = 0; i < pPosAttr.count; i++) {
    const py = pPosAttr.getY(i);
    const snow = smoothstep(0.05, 0.34, py);
    const col = new THREE.Color(isSnow ? '#6c7c8e' : '#4f5d6b').lerp(
      new THREE.Color('#eef5fc'),
      isSnow ? Math.max(0.45, snow) : snow * 0.92
    );
    pColors[i * 3] = col.r;
    pColors[i * 3 + 1] = col.g;
    pColors[i * 3 + 2] = col.b;
  }
  peakGeo.setAttribute('color', new THREE.BufferAttribute(pColors, 3));

  const peakMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    flatShading: true,
  });

  const peakMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 46; i++) {
    const s = (i / 45) * (route.spline.totalLength + 900) - 300;
    const sp = route.spline.sampleAt(Math.max(0, Math.min(route.spline.totalLength, s)));
    const rx = Math.cos(sp.heading);
    const rz = Math.sin(sp.heading);
    const side = i % 2 === 0 ? -1 : 1;
    const dist = 420 + hash2(i, 7.1) * 440;
    const height = 260 + hash2(i, 3.3) * 320;
    const radius = 190 + hash2(i, 9.4) * 210;

    dummy.position.set(sp.x + rx * side * dist, sp.y + height * 0.36 - 45, sp.z + rz * side * dist);
    dummy.rotation.set(0, hash2(i, 1.9) * Math.PI * 2, 0);
    dummy.scale.set(radius, height, radius * (0.75 + hash2(i, 5.2) * 0.5));
    dummy.updateMatrix();
    peakMatrices.push(dummy.matrix.clone());
  }
  // Towering Alpine backdrop peaks directly across Seeblick Lake
  const endSp = route.spline.sampleAt(route.spline.totalLength);
  for (let k = -2; k <= 2; k++) {
    const rx = Math.cos(endSp.heading);
    const rz = Math.sin(endSp.heading);
    dummy.position.set(
      endSp.x + endSp.tx * (820 + Math.abs(k) * 140) + rx * k * 340,
      endSp.y + 155,
      endSp.z + endSp.tz * (820 + Math.abs(k) * 140) + rz * k * 340
    );
    dummy.rotation.set(0, k * 0.9, 0);
    dummy.scale.set(270, 420 - Math.abs(k) * 35, 240);
    dummy.updateMatrix();
    peakMatrices.push(dummy.matrix.clone());
  }

  const peakInst = new THREE.InstancedMesh(peakGeo, peakMat, peakMatrices.length);
  peakMatrices.forEach((m, i) => peakInst.setMatrixAt(i, m));
  peakInst.instanceMatrix.needsUpdate = true;
  root.add(peakInst);
  disposables.push(peakGeo, peakMat);

  // =========================================================================
  // 5. WATER: GLACIAL RIVER & SEEBLICK ALPINE LAKE
  // =========================================================================
  const waterMat = new THREE.MeshStandardMaterial({
    color: weather === 'night' ? '#132a3d' : '#1d6f82',
    roughness: 0.14,
    metalness: 0.58,
    transparent: true,
    opacity: 0.92,
  });
  disposables.push(waterMat);

  // Glacial river beneath River Bridge (s ~ 1340) & Gorge Viaduct #1 (s ~ 2800)
  for (const riverSpec of [
    { s: 1340, drop: 18, w: 680, l: 175 },
    { s: 2800, drop: 38, w: 540, l: 120 },
    { s: 8490, drop: 35, w: 480, l: 110 },
  ]) {
    const sp = route.spline.sampleAt(riverSpec.s);
    const wGeo = new THREE.PlaneGeometry(riverSpec.w, riverSpec.l);
    const wMesh = new THREE.Mesh(wGeo, waterMat);
    wMesh.rotation.x = -Math.PI / 2;
    wMesh.rotation.z = -sp.heading;
    wMesh.position.set(sp.x, sp.y - riverSpec.drop, sp.z);
    root.add(wMesh);
    waterMeshes.push(wMesh);
    disposables.push(wGeo);
  }

  // Vast Seeblick Alpine Lake right beside & ahead of Seeblick Terminus!
  const lakeSp = route.spline.sampleAt(10980);
  const lakeGeo = new THREE.PlaneGeometry(1400, 1600);
  const lakeMesh = new THREE.Mesh(lakeGeo, waterMat);
  lakeMesh.rotation.x = -Math.PI / 2;
  lakeMesh.position.set(
    lakeSp.x + lakeSp.tx * 520 + Math.cos(lakeSp.heading) * 320,
    lakeSp.y - 6.5,
    lakeSp.z + lakeSp.tz * 520 + Math.sin(lakeSp.heading) * 320
  );
  root.add(lakeMesh);
  waterMeshes.push(lakeMesh);
  disposables.push(lakeGeo);

  // =========================================================================
  // 6. SIGNATURE ENGINEERING STRUCTURES (BRIDGE, VIADUCTS, SNOWSHED, TUNNEL)
  // =========================================================================
  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex.map,
    bumpMap: stoneTex.bumpMap,
    bumpScale: 0.12,
    roughness: 0.88,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#3c4c5c',
    metalness: 0.65,
    roughness: 0.42,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: '#8e9399',
    roughness: 0.88,
  });
  const tunnelMat = new THREE.MeshStandardMaterial({
    map: tunnelTex,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  disposables.push(stoneMat, steelMat, concreteMat, tunnelMat);

  for (const span of route.structures) {
    if (span.kind === 'truss_bridge') {
      buildTrussBridge(route, span.sStart, span.sEnd, span.reliefHeight, steelMat, concreteMat, root, disposables);
    } else if (span.kind === 'viaduct') {
      buildStoneViaduct(route, span.sStart, span.sEnd, span.reliefHeight, stoneMat, steelMat, root, disposables);
    } else if (span.kind === 'snowshed') {
      buildSnowShed(route, span.sStart, span.sEnd, concreteMat, root, disposables);
    } else if (span.kind === 'tunnel') {
      buildSummitTunnel(
        route,
        span.sStart,
        span.sEnd,
        tunnelMat,
        stoneMat,
        root,
        disposables
      );
    }
  }

  // =========================================================================
  // 7. FIVE UNIQUE STATIONS + PASSENGERS + BUFFER STOP
  // =========================================================================
  const platformMat = new THREE.MeshStandardMaterial({
    map: platformTex,
    roughness: isWet ? 0.5 : 0.85,
  });
  const glassCanopyMat = new THREE.MeshStandardMaterial({
    color: '#8cb3cc',
    roughness: 0.2,
    metalness: 0.2,
    transparent: true,
    opacity: 0.46,
  });
  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: '#ffe8b8',
    emissive: new THREE.Color('#ffbe66'),
    emissiveIntensity: 0.4,
    roughness: 0.3,
  });
  nightEmissiveMaterials.push(lampGlowMat);
  disposables.push(platformMat, glassCanopyMat, lampGlowMat);

  const stopBoardTex = createRailwayMarkerTexture('H');
  const stopBoardMat = new THREE.MeshStandardMaterial({ map: stopBoardTex, roughness: 0.4 });
  disposables.push(stopBoardTex, stopBoardMat);

  const passengerBodyMatrices: THREE.Matrix4[] = [];
  const passengerHeadMatrices: THREE.Matrix4[] = [];
  const passengerColors: THREE.Color[] = [];
  const coatPalette = ['#2d4a6e', '#9c362e', '#385c45', '#c98834', '#4b4657', '#2f5e6e'];

  for (const st of route.stations) {
    // Platform deck ribbon following the spline cleanly on the +1 right side
    const platProfile = [
      { lat: 1.65, up: -0.4, u: 0.0 },
      { lat: 1.65, up: 0.88, u: 0.05 },
      { lat: 7.4, up: 0.88, u: 1.0 },
      { lat: 7.4, up: -0.4, u: 1.0 },
    ];
    const platGeo = buildExtrudedRibbon(route, st.sStart, st.sEnd, 6, platProfile, 1 / 4.5, 0, false);
    const platMesh = new THREE.Mesh(platGeo, platformMat);
    platMesh.receiveShadow = true;
    platMesh.castShadow = true;
    root.add(platMesh);
    disposables.push(platGeo);

    // Opposite island/far platform for double-track realism
    const farProfile = [
      { lat: -7.6, up: -0.4, u: 1.0 },
      { lat: -7.6, up: 0.88, u: 1.0 },
      { lat: -5.85, up: 0.88, u: 0.05 },
      { lat: -5.85, up: -0.4, u: 0.0 },
    ];
    const farGeo = buildExtrudedRibbon(route, st.sStart + 15, st.sEnd - 15, 8, farProfile, 1 / 4.5, 0, false);
    root.add(new THREE.Mesh(farGeo, platformMat));
    disposables.push(farGeo);

    // Station Canopy / Architecture
    const canopySpanStart = st.sStart + 22;
    const canopySpanEnd = st.sEnd - 22;
    if (st.style === 'terminus_canopy' || st.style === 'lake_terminal') {
      // Grand arched steel & glass European terminal hall spanning BOTH tracks!
      const archProfile = [
        { lat: -8.6, up: 0.8, u: 0 },
        { lat: -8.2, up: 6.8, u: 0.15 },
        { lat: -5.2, up: 9.8, u: 0.35 },
        { lat: -0.6, up: 10.8, u: 0.5 },
        { lat: 4.0, up: 9.8, u: 0.65 },
        { lat: 7.6, up: 6.8, u: 0.85 },
        { lat: 8.0, up: 0.8, u: 1.0 },
      ];
      const roofGeo = buildExtrudedRibbon(route, canopySpanStart, canopySpanEnd, 10, archProfile, 0.05, 0, false);
      const roofMesh = new THREE.Mesh(roofGeo, glassCanopyMat);
      root.add(roofMesh);
      disposables.push(roofGeo);

      // Steel arch ribs every 24m
      const ribGeo = new THREE.BoxGeometry(0.45, 0.45, 0.45);
      disposables.push(ribGeo);
      for (let s = canopySpanStart; s <= canopySpanEnd; s += 26) {
        const sp = route.spline.sampleAt(s);
        const rx = Math.cos(sp.heading);
        const rz = Math.sin(sp.heading);
        for (const pLat of [-8.3, 7.7]) {
          const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, 7.0, 0.45), steelMat);
          col.position.set(sp.x + rx * pLat, sp.y + 4.0, sp.z + rz * pLat);
          col.rotation.y = -sp.heading;
          root.add(col);
          disposables.push(col.geometry);
        }
      }
    } else if (st.style === 'alpine_chalet') {
      // Timber Alpine Chalet Station Building on the platform
      const sp = route.spline.sampleAt(st.sCenter);
      const chaletGroup = createChaletStation(sp, lampGlowMat, disposables);
      root.add(chaletGroup);
    } else {
      // Modern European cantilevered platform canopy (riverside / cliffside)
      const roofProfile = [
        { lat: 2.2, up: 4.3, u: 0 },
        { lat: 7.2, up: 4.6, u: 1 },
      ];
      const roofGeo = buildExtrudedRibbon(route, canopySpanStart, canopySpanEnd, 10, roofProfile, 0.1, 0, false);
      const roofMesh = new THREE.Mesh(roofGeo, steelMat);
      root.add(roofMesh);
      disposables.push(roofGeo);
    }

    // Station Nameplates (facing approaching trains & platform)
    const signTex = createStationSignTexture(getStationName(st), st.elevationASL, t().elevationUnit3D);
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissiveMap: signTex,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 0.25,
      roughness: 0.35,
    });
    nightEmissiveMaterials.push(signMat);
    disposables.push(signTex, signMat);

    for (const sSign of [st.sStart + 38, st.sCenter, st.sEnd - 35]) {
      const sp = route.spline.sampleAt(sSign);
      const rx = Math.cos(sp.heading);
      const rz = Math.sin(sp.heading);
      const signBoard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, 4.2), signMat);
      signBoard.position.set(sp.x + rx * 5.8, sp.y + 3.65, sp.z + rz * 5.8);
      signBoard.rotation.y = -sp.heading;
      root.add(signBoard);
      disposables.push(signBoard.geometry);
    }

    // Platform Lamp Posts + subtle warm point light at station center
    for (let sLamp = st.sStart + 18; sLamp <= st.sEnd - 18; sLamp += 36) {
      const sp = route.spline.sampleAt(sLamp);
      const rx = Math.cos(sp.heading);
      const rz = Math.sin(sp.heading);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.4, 6), steelMat);
      pole.position.set(sp.x + rx * 4.4, sp.y + 3.0, sp.z + rz * 4.4);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.32), lampGlowMat);
      head.position.set(sp.x + rx * 4.0, sp.y + 5.15, sp.z + rz * 4.0);
      head.rotation.y = -sp.heading;
      root.add(pole, head);
      disposables.push(pole.geometry, head.geometry);
    }

    const stCenterSp = route.spline.sampleAt(st.sCenter);
    const pLight = new THREE.PointLight('#ffcf86', weather === 'night' ? 18 : 2, 75, 1.5);
    pLight.position.set(
      stCenterSp.x + Math.cos(stCenterSp.heading) * 4.0,
      stCenterSp.y + 5.8,
      stCenterSp.z + Math.sin(stCenterSp.heading) * 4.0
    );
    root.add(pLight);
    platformLights.push(pLight);

    // Blue "H" Ideal Stop Board right at st.sStop
    const stopSp = route.spline.sampleAt(st.sStop);
    const srx = Math.cos(stopSp.heading);
    const srz = Math.sin(stopSp.heading);
    const hPost = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.3, 6), steelMat);
    hPost.position.set(stopSp.x + srx * 2.15, stopSp.y + 2.0, stopSp.z + srz * 2.15);
    const hSign = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, 0.08), stopBoardMat);
    hSign.position.set(stopSp.x + srx * 2.15, stopSp.y + 3.25, stopSp.z + srz * 2.15);
    hSign.rotation.y = -stopSp.heading;
    root.add(hPost, hSign);
    disposables.push(hPost.geometry, hSign.geometry);

    // Waiting Passengers along platform
    for (let p = 0; p < 16; p++) {
      const ps = st.sStart + 25 + hash2(p, st.sCenter) * (st.sEnd - st.sStart - 50);
      const pLat = 3.2 + hash2(st.sCenter, p) * 2.6;
      const pSp = route.spline.sampleAt(ps);
      const prx = Math.cos(pSp.heading);
      const prz = Math.sin(pSp.heading);
      const px = pSp.x + prx * pLat;
      const py = pSp.y + 0.88;
      const pz = pSp.z + prz * pLat;

      dummy.position.set(px, py + 0.68, pz);
      dummy.rotation.set(0, -pSp.heading + (hash2(p, 1.1) - 0.5), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      passengerBodyMatrices.push(dummy.matrix.clone());

      dummy.position.set(px, py + 1.48, pz);
      dummy.updateMatrix();
      passengerHeadMatrices.push(dummy.matrix.clone());
      passengerColors.push(new THREE.Color(coatPalette[p % coatPalette.length]));
    }
  }

  // Instanced Passengers
  if (passengerBodyMatrices.length > 0) {
    const bodyGeo = new THREE.CylinderGeometry(0.18, 0.22, 1.32, 7);
    const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    const bodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, passengerBodyMatrices.length);
    passengerBodyMatrices.forEach((m, i) => {
      bodyInst.setMatrixAt(i, m);
      bodyInst.setColorAt(i, passengerColors[i]);
    });
    bodyInst.instanceMatrix.needsUpdate = true;
    if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;

    const headGeo = new THREE.SphereGeometry(0.16, 7, 7);
    const headMat = new THREE.MeshStandardMaterial({ color: '#e6c3a5', roughness: 0.7 });
    const headInst = new THREE.InstancedMesh(headGeo, headMat, passengerHeadMatrices.length);
    passengerHeadMatrices.forEach((m, i) => headInst.setMatrixAt(i, m));
    headInst.instanceMatrix.needsUpdate = true;
    root.add(bodyInst, headInst);
    disposables.push(bodyGeo, bodyMat, headGeo, headMat);
  }

  // Hydraulic Buffer Stop at Seeblick Terminus (s = 11126m)
  {
    const bSp = route.spline.sampleAt(route.bufferStopS);
    const bufGroup = new THREE.Group();
    const beamMat = new THREE.MeshStandardMaterial({ color: '#d43326', roughness: 0.45 });
    const redGlow = new THREE.MeshBasicMaterial({ color: '#ff2b2b' });
    const beam = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.65, 0.45), beamMat);
    beam.position.set(0, 1.1, 0);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.4, 1.8), steelMat);
    legL.position.set(-0.75, 0.65, -0.7);
    const legR = legL.clone();
    legR.position.x = 0.75;
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.14), redGlow);
    lamp.position.set(0, 1.75, 0.22);
    bufGroup.add(beam, legL, legR, lamp);
    bufGroup.position.set(bSp.x, bSp.y, bSp.z);
    bufGroup.rotation.y = -bSp.heading;
    root.add(bufGroup);
    disposables.push(beamMat, redGlow, beam.geometry, legL.geometry, lamp.geometry);
  }

  // =========================================================================
  // 8. TRACKSIDE SIGNALS, SPEED BOARDS, WHISTLE BOARDS & LEVEL CROSSINGS
  // =========================================================================
  const signalHoodMat = new THREE.MeshStandardMaterial({ color: '#181c21', roughness: 0.6 });
  disposables.push(signalHoodMat);

  for (const sig of route.signals) {
    if (sig.kind === 'buffer') continue;
    const sp = route.spline.sampleAt(sig.s);
    const rx = Math.cos(sp.heading);
    const rz = Math.sin(sp.heading);

    const sigGroup = new THREE.Group();
    sigGroup.position.set(sp.x + rx * 2.45, sp.y, sp.z + rz * 2.45);
    sigGroup.rotation.y = -sp.heading;

    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.18, 5.1, 0.18), steelMat);
    pole.position.y = 2.55;
    // White-red-white railway signal mast plate
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 1.4, 0.22),
      new THREE.MeshStandardMaterial({ color: '#d93829', roughness: 0.5 })
    );
    plate.position.set(0, 2.3, 0.04);

    // Signal head housing facing oncoming train (+Z in local space since train travels toward -Z)
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.65, 0.36), signalHoodMat);
    head.position.set(0, 4.75, 0.08);

    const greenMat = new THREE.MeshBasicMaterial({ color: '#163020' });
    const amberMat = new THREE.MeshBasicMaterial({ color: '#332510' });
    const redMat = new THREE.MeshBasicMaterial({ color: '#381212' });
    const lensGeo = new THREE.CircleGeometry(0.16, 12);

    const gLens = new THREE.Mesh(lensGeo, greenMat);
    gLens.position.set(0, 5.22, 0.27);
    const aLens = new THREE.Mesh(lensGeo, amberMat);
    aLens.position.set(0, 4.75, 0.27);
    const rLens = new THREE.Mesh(lensGeo, redMat);
    rLens.position.set(0, 4.28, 0.27);

    sigGroup.add(pole, plate, head, gLens, aLens, rLens);
    root.add(sigGroup);
    disposables.push(pole.geometry, plate.geometry, head.geometry, lensGeo, greenMat, amberMat, redMat);

    signals.set(sig.id, { id: sig.id, greenMat, amberMat, redMat });
  }

  // Speed Limit Boards + Yellow Advance Warning Triangles
  for (let i = 0; i < route.speedZones.length; i++) {
    const z = route.speedZones[i];
    if (z.sStart > 100) {
      placeTrackBoard(route, z.sStart, createSpeedBoardTexture(z.limitKmh, false), 2.35, 2.5, steelMat, root, disposables);
    }
    // Place advance yellow warning triangle 280m prior whenever speed drops
    if (i > 0 && z.limitKmh < route.speedZones[i - 1].limitKmh) {
      placeTrackBoard(route, Math.max(80, z.sStart - 280), createSpeedBoardTexture(z.limitKmh, true), 2.35, 2.4, steelMat, root, disposables);
    }
  }

  // Whistle Boards ("S" in FR / "P" in EN)
  const whistleTex = createRailwayMarkerTexture(t().whistleBoardLetter);
  disposables.push(whistleTex);
  for (const wb of route.whistleBoards) {
    placeTrackBoard(route, wb.s, whistleTex, 2.25, 2.2, steelMat, root, disposables);
  }

  // Animated Level Crossings
  const roadMat = new THREE.MeshStandardMaterial({ color: '#2b2f35', roughness: 0.85 });
  const barrierRedMat = new THREE.MeshStandardMaterial({ color: '#d93226', roughness: 0.4 });
  const barrierWhiteMat = new THREE.MeshStandardMaterial({ color: '#f2f4f7', roughness: 0.4 });
  disposables.push(roadMat, barrierRedMat, barrierWhiteMat);

  for (const lc of route.levelCrossings) {
    const sp = route.spline.sampleAt(lc.s);
    const lcGroup = new THREE.Group();
    lcGroup.position.set(sp.x, sp.y + 0.04, sp.z);
    lcGroup.rotation.y = -sp.heading + lc.roadAngleRad;

    // Asphalt country road crossing the double track
    const road = new THREE.Mesh(new THREE.BoxGeometry(58, 0.14, 6.4), roadMat);
    road.position.set(-2.0, -0.02, 0);
    lcGroup.add(road);
    disposables.push(road.geometry);

    const lampLeftMat = new THREE.MeshBasicMaterial({ color: '#401010' });
    const lampRightMat = new THREE.MeshBasicMaterial({ color: '#401010' });
    disposables.push(lampLeftMat, lampRightMat);

    const barriers: THREE.Object3D[] = [];
    for (const side of [-1, 1]) {
      const bx = side > 0 ? 4.4 : -8.4;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.8, 0.32), steelMat);
      post.position.set(bx, 1.4, side * 3.8);
      lcGroup.add(post);

      // Flashing warning lights
      const l1 = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), lampLeftMat);
      l1.position.set(bx, 2.6, side * 3.8 + 0.25);
      const l2 = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), lampRightMat);
      l2.position.set(bx + 0.45, 2.6, side * 3.8 + 0.25);
      lcGroup.add(l1, l2);

      // Pivoting striped boom barrier
      const pivot = new THREE.Group();
      pivot.position.set(bx, 1.15, side * 3.8);
      for (let seg = 0; seg < 6; seg++) {
        const piece = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.14, 1.1),
          seg % 2 === 0 ? barrierRedMat : barrierWhiteMat
        );
        piece.position.set(0, 0, -side * (seg * 1.1 + 0.55));
        pivot.add(piece);
        disposables.push(piece.geometry);
      }
      // Starts open (raised up ~80 degrees)
      pivot.rotation.x = side * -1.35;
      lcGroup.add(pivot);
      barriers.push(pivot);
      disposables.push(post.geometry, l1.geometry, l2.geometry);
    }

    root.add(lcGroup);
    crossings.push({
      s: lc.s,
      barriers,
      lampLeftMat,
      lampRightMat,
      currentAngle: 1.35,
    });
  }

  // =========================================================================
  // 9. INSTANCED ALPINE FORESTS (~2,100 TREES) & SWISS CHALET VILLAGES
  // =========================================================================
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#4d3726', roughness: 0.95 });
  const pineMat = new THREE.MeshStandardMaterial({
    color: isSnow ? '#3e5954' : '#244732',
    roughness: 0.88,
    flatShading: true,
  });
  const pineTopMat = new THREE.MeshStandardMaterial({
    color: isSnow ? '#d7e6f2' : '#2d573d',
    roughness: 0.85,
    flatShading: true,
  });
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.35, 3.2, 5);
  const coneLowGeo = new THREE.ConeGeometry(2.3, 6.2, 6);
  const coneHighGeo = new THREE.ConeGeometry(1.65, 5.2, 6);
  disposables.push(trunkMat, pineMat, pineTopMat, trunkGeo, coneLowGeo, coneHighGeo);

  const treeBases: THREE.Matrix4[] = [];
  const treeLows: THREE.Matrix4[] = [];
  const treeHighs: THREE.Matrix4[] = [];
  const treeColorVariation: THREE.Color[] = [];

  for (let i = 0; i < 2200; i++) {
    const s = hash2(i * 1.3, 4.7) * (route.spline.totalLength - 80) + 40;
    const sp = route.spline.sampleAt(s);
    const { kind } = route.getStructureAt(s);
    if (kind === 'tunnel' && hash2(i, 9.9) > 0.35) continue; // Keep density lighter above tunnel cliffs

    const side = hash2(i, 2.3) > 0.5 ? 1 : -1;
    const minDist = side > 0 ? 14 : 18;
    const lat = side * (minDist + Math.pow(hash2(i, 8.1), 1.45) * 185);

    // Keep stations and Seeblick Lake water clear of trees
    let nearStation = false;
    for (const st of route.stations) {
      if (s > st.sStart - 25 && s < st.sEnd + 25 && Math.abs(lat) < 28) {
        nearStation = true;
        break;
      }
    }
    if (nearStation) continue;
    if (s > 10350 && lat > 14) continue; // Lake basin

    const rx = Math.cos(sp.heading);
    const rz = Math.sin(sp.heading);
    const wx = sp.x + rx * lat;
    const wz = sp.z + rz * lat;
    const wy = evalTerrainHeight(s, lat, wx, wz, sp.y);
    const elevASL = wy + route.spline.baseElevationASL;
    if (elevASL > 625) continue; // Above alpine timberline

    const scale = 0.72 + hash2(i, 5.5) * 0.92;
    const rotY = hash2(i, 6.2) * Math.PI * 2;

    dummy.position.set(wx, wy + 1.4 * scale, wz);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    treeBases.push(dummy.matrix.clone());

    dummy.position.set(wx, wy + 5.2 * scale, wz);
    dummy.updateMatrix();
    treeLows.push(dummy.matrix.clone());

    dummy.position.set(wx, wy + 8.6 * scale, wz);
    dummy.updateMatrix();
    treeHighs.push(dummy.matrix.clone());

    const shade = 0.8 + hash2(i, 11.3) * 0.4;
    treeColorVariation.push(new THREE.Color(shade, shade, shade));
  }

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeBases.length);
  const lowInst = new THREE.InstancedMesh(coneLowGeo, pineMat, treeLows.length);
  const highInst = new THREE.InstancedMesh(coneHighGeo, pineTopMat, treeHighs.length);
  for (let i = 0; i < treeBases.length; i++) {
    trunkInst.setMatrixAt(i, treeBases[i]);
    lowInst.setMatrixAt(i, treeLows[i]);
    lowInst.setColorAt(i, treeColorVariation[i]);
    highInst.setMatrixAt(i, treeHighs[i]);
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  lowInst.instanceMatrix.needsUpdate = true;
  if (lowInst.instanceColor) lowInst.instanceColor.needsUpdate = true;
  highInst.instanceMatrix.needsUpdate = true;
  root.add(trunkInst, lowInst, highInst);

  // Alpine Village Chalets with deep hillside stone foundations (zero floating corners on slopes!)
  const chaletWallMat = new THREE.MeshStandardMaterial({ color: '#dfd6c8', roughness: 0.85 });
  const chaletBaseMat = new THREE.MeshStandardMaterial({ color: '#5c6066', roughness: 0.92 });
  const chaletRoofMat = new THREE.MeshStandardMaterial({
    color: isSnow ? '#d4dee8' : '#7a3b2e',
    roughness: 0.78,
  });
  const chaletWinMat = new THREE.MeshStandardMaterial({
    color: '#2e3844',
    emissive: new THREE.Color('#ffbe63'),
    emissiveIntensity: weather === 'night' ? 1.8 : 0.12,
    roughness: 0.3,
  });
  nightEmissiveMaterials.push(chaletWinMat);
  const wallGeo = new THREE.BoxGeometry(7.2, 4.6, 6.2);
  const baseGeo = new THREE.BoxGeometry(7.4, 7.5, 6.4);
  const roofGeo = new THREE.ConeGeometry(5.8, 3.2, 4);
  const winBandGeo = new THREE.BoxGeometry(7.32, 1.0, 4.4);
  disposables.push(chaletWallMat, chaletBaseMat, chaletRoofMat, chaletWinMat, wallGeo, baseGeo, roofGeo, winBandGeo);

  const villageZones = [
    { sCenter: 320, span: 480, count: 20 },
    { sCenter: 2050, span: 460, count: 16 },
    { sCenter: 6820, span: 280, count: 8 },
    { sCenter: 10650, span: 550, count: 18 },
  ];
  const chaletWallMats: THREE.Matrix4[] = [];
  const chaletBaseMats: THREE.Matrix4[] = [];
  const chaletRoofMats: THREE.Matrix4[] = [];
  const chaletWinMats: THREE.Matrix4[] = [];

  for (const vz of villageZones) {
    for (let i = 0; i < vz.count; i++) {
      const s = Math.max(40, Math.min(route.spline.totalLength - 40, vz.sCenter + (hash2(i, vz.sCenter) - 0.5) * vz.span));
      const sp = route.spline.sampleAt(s);
      const side = i % 2 === 0 ? -1 : 1;
      const actualSide = s > 10300 ? -1 : side;
      const lat = actualSide * (24 + hash2(vz.sCenter, i * 2.1) * 75);
      const rx = Math.cos(sp.heading);
      const rz = Math.sin(sp.heading);
      const wx = sp.x + rx * lat;
      const wz = sp.z + rz * lat;
      const wy = evalTerrainHeight(s, lat, wx, wz, sp.y);
      const sc = 0.78 + hash2(i, 7.7) * 0.45;
      const ry = -sp.heading + (hash2(i, 3.1) - 0.5) * 0.55;

      // Stone foundation plinth extends deep into the slope
      dummy.position.set(wx, wy - 3.3 * sc, wz);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      chaletBaseMats.push(dummy.matrix.clone());

      dummy.position.set(wx, wy + 2.3 * sc, wz);
      dummy.updateMatrix();
      chaletWallMats.push(dummy.matrix.clone());

      dummy.position.set(wx, wy + 2.8 * sc, wz);
      dummy.updateMatrix();
      chaletWinMats.push(dummy.matrix.clone());

      dummy.position.set(wx, wy + 6.1 * sc, wz);
      dummy.rotation.set(0, ry + Math.PI / 4, 0);
      dummy.updateMatrix();
      chaletRoofMats.push(dummy.matrix.clone());
    }
  }

  const baseInst = new THREE.InstancedMesh(baseGeo, chaletBaseMat, chaletBaseMats.length);
  const wallInst = new THREE.InstancedMesh(wallGeo, chaletWallMat, chaletWallMats.length);
  const roofInst = new THREE.InstancedMesh(roofGeo, chaletRoofMat, chaletRoofMats.length);
  const winInst = new THREE.InstancedMesh(winBandGeo, chaletWinMat, chaletWinMats.length);
  for (let i = 0; i < chaletWallMats.length; i++) {
    baseInst.setMatrixAt(i, chaletBaseMats[i]);
    wallInst.setMatrixAt(i, chaletWallMats[i]);
    roofInst.setMatrixAt(i, chaletRoofMats[i]);
    winInst.setMatrixAt(i, chaletWinMats[i]);
  }
  baseInst.instanceMatrix.needsUpdate = true;
  wallInst.instanceMatrix.needsUpdate = true;
  roofInst.instanceMatrix.needsUpdate = true;
  winInst.instanceMatrix.needsUpdate = true;
  root.add(baseInst, wallInst, roofInst, winInst);

  // =========================================================================
  // DYNAMIC UPDATE LOOP (SIGNALS, CROSSINGS, NIGHT GLOW)
  // =========================================================================
  const updateDynamic = (
    playerS: number,
    aspects: Record<string, SignalAspect>,
    isNight: boolean,
    elapsedSec: number,
    dt: number
  ): void => {
    // 1. Live signal lens aspects
    for (const [id, vis] of signals.entries()) {
      const asp = aspects[id] ?? 'green';
      vis.greenMat.color.set(asp === 'green' ? '#3cff7e' : '#12291c');
      vis.amberMat.color.set(asp === 'amber' ? '#ffbe2e' : '#2e220e');
      vis.redMat.color.set(asp === 'red' ? '#ff3333' : '#2e1010');
    }

    // 2. Animated level crossing gates & alternating flashing red lights
    for (const lc of crossings) {
      const dist = lc.s - playerS;
      const closing = dist < 680 && dist > -140;
      const targetAngle = closing ? 0.0 : 1.35;
      lc.currentAngle += (targetAngle - lc.currentAngle) * Math.min(1, dt * 2.4);

      if (lc.barriers.length === 2) {
        lc.barriers[0].rotation.x = lc.currentAngle;
        lc.barriers[1].rotation.x = -lc.currentAngle;
      }

      if (closing) {
        const blink = Math.floor(elapsedSec * 2.4) % 2 === 0;
        lc.lampLeftMat.color.set(blink ? '#ff2a2a' : '#3a0e0e');
        lc.lampRightMat.color.set(!blink ? '#ff2a2a' : '#3a0e0e');
      } else {
        lc.lampLeftMat.color.set('#3a0e0e');
        lc.lampRightMat.color.set('#3a0e0e');
      }
    }

    // 3. Nighttime warm emissive glow on chalets & platform lamps
    const glowTarget = isNight ? 1.85 : 0.22;
    for (const mat of nightEmissiveMaterials) {
      mat.emissiveIntensity = glowTarget;
    }
  };

  return {
    root,
    signals,
    crossings,
    nightEmissiveMaterials,
    platformLights,
    waterMeshes,
    updateDynamic,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

function placeTrackBoard(
  route: RouteData,
  s: number,
  texture: THREE.Texture,
  lateralM: number,
  heightM: number,
  postMat: THREE.Material,
  root: THREE.Group,
  disposables: Array<{ dispose(): void }>
): void {
  const sp = route.spline.sampleAt(s);
  const rx = Math.cos(sp.heading);
  const rz = Math.sin(sp.heading);

  const g = new THREE.Group();
  g.position.set(sp.x + rx * lateralM, sp.y, sp.z + rz * lateralM);
  g.rotation.y = -sp.heading;

  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, heightM, 6), postMat);
  post.position.y = heightM * 0.5;
  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    transparent: true,
    roughness: 0.4,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: texture,
    emissiveIntensity: 0.22,
  });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.92), mat);
  board.position.set(0, heightM + 0.35, 0.06);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.92, 0.05), postMat);
  back.position.set(0, heightM + 0.35, 0.02);

  g.add(post, board, back);
  root.add(g);
  disposables.push(post.geometry, board.geometry, back.geometry, mat);
}

function buildTrussBridge(
  route: RouteData,
  sStart: number,
  sEnd: number,
  drop: number,
  steelMat: THREE.Material,
  concreteMat: THREE.Material,
  root: THREE.Group,
  disposables: Array<{ dispose(): void }>
): void {
  // Heavy steel deck girder under both tracks
  const deckProfile = [
    { lat: -6.8, up: -1.4, u: 0 },
    { lat: -6.8, up: -0.22, u: 0.2 },
    { lat: 2.6, up: -0.22, u: 0.8 },
    { lat: 2.6, up: -1.4, u: 1.0 },
  ];
  const deckGeo = buildExtrudedRibbon(route, sStart, sEnd, 8, deckProfile, 0.1, 0, false);
  root.add(new THREE.Mesh(deckGeo, steelMat));
  disposables.push(deckGeo);

  // Top horizontal chords & overhead portal braces
  const topLeftChord = buildExtrudedRibbon(
    route,
    sStart,
    sEnd,
    10,
    [
      { lat: -6.9, up: 6.4, u: 0 },
      { lat: -6.4, up: 6.4, u: 1 },
    ],
    0.1,
    0,
    false
  );
  const topRightChord = buildExtrudedRibbon(
    route,
    sStart,
    sEnd,
    10,
    [
      { lat: 2.2, up: 6.4, u: 0 },
      { lat: 2.7, up: 6.4, u: 1 },
    ],
    0.1,
    0,
    false
  );
  root.add(new THREE.Mesh(topLeftChord, steelMat), new THREE.Mesh(topRightChord, steelMat));
  disposables.push(topLeftChord, topRightChord);

  // Warren Truss diagonal bays + concrete river piers
  const bayLen = 18;
  const colGeo = new THREE.BoxGeometry(0.45, 7.2, 0.45);
  const diagGeo = new THREE.BoxGeometry(0.32, 9.6, 0.32);
  const braceGeo = new THREE.BoxGeometry(9.6, 0.42, 0.42);
  const pierGeo = new THREE.BoxGeometry(10.4, drop + 8, 3.2);
  disposables.push(colGeo, diagGeo, braceGeo, pierGeo);

  let bayIdx = 0;
  for (let s = sStart; s <= sEnd; s += bayLen) {
    const sp = route.spline.sampleAt(s);
    const rx = Math.cos(sp.heading);
    const rz = Math.sin(sp.heading);

    // Side vertical steel columns + overhead cross-brace
    for (const lat of [-6.65, 2.45]) {
      const col = new THREE.Mesh(colGeo, steelMat);
      col.position.set(sp.x + rx * lat, sp.y + 3.0, sp.z + rz * lat);
      col.rotation.y = -sp.heading;
      root.add(col);

      if (s + bayLen <= sEnd) {
        const midSp = route.spline.sampleAt(s + bayLen * 0.5);
        const mrx = Math.cos(midSp.heading);
        const mrz = Math.sin(midSp.heading);
        const diag = new THREE.Mesh(diagGeo, steelMat);
        diag.position.set(midSp.x + mrx * lat, midSp.y + 3.1, midSp.z + mrz * lat);
        diag.rotation.order = 'YXZ';
        diag.rotation.y = -midSp.heading;
        diag.rotation.x = bayIdx % 2 === 0 ? 0.72 : -0.72;
        root.add(diag);
      }
    }

    const brace = new THREE.Mesh(braceGeo, steelMat);
    brace.position.set(sp.x + rx * -2.1, sp.y + 6.45, sp.z + rz * -2.1);
    brace.rotation.y = -sp.heading;
    root.add(brace);

    // Concrete piers every 3 bays
    if (bayIdx % 3 === 1 && s > sStart + 15 && s < sEnd - 15) {
      const pier = new THREE.Mesh(pierGeo, concreteMat);
      pier.position.set(sp.x + rx * -2.1, sp.y - (drop + 8) * 0.5 - 1.2, sp.z + rz * -2.1);
      pier.rotation.y = -sp.heading;
      root.add(pier);
    }
    bayIdx++;
  }
}

function buildStoneViaduct(
  route: RouteData,
  sStart: number,
  sEnd: number,
  drop: number,
  stoneMat: THREE.Material,
  steelMat: THREE.Material,
  root: THREE.Group,
  disposables: Array<{ dispose(): void }>
): void {
  // Continuous dressed-stone viaduct deck + twin stone parapet walls
  const deckProfile = [
    { lat: -7.1, up: -3.2, u: 0 },
    { lat: -7.1, up: 1.05, u: 0.18 },
    { lat: -6.55, up: 1.05, u: 0.22 },
    { lat: -6.55, up: -0.28, u: 0.3 },
    { lat: 2.35, up: -0.28, u: 0.7 },
    { lat: 2.35, up: 1.05, u: 0.78 },
    { lat: 2.9, up: 1.05, u: 0.82 },
    { lat: 2.9, up: -3.2, u: 1.0 },
  ];
  const deckGeo = buildExtrudedRibbon(route, sStart, sEnd, 7, deckProfile, 1 / 12, 0, false);
  const deckMesh = new THREE.Mesh(deckGeo, stoneMat);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  root.add(deckMesh);
  disposables.push(deckGeo);

  // Tall tapered masonry piers + semicircular vault arch haunches every 32m
  const pierSpacing = 32;
  const pierGeo = new THREE.BoxGeometry(10.0, drop + 12, 4.4);
  const archSpanGeo = new THREE.CylinderGeometry(12.2, 12.2, 9.6, 12, 1, false, 0, Math.PI);
  const railBarGeo = new THREE.BoxGeometry(0.12, 0.12, 1);
  disposables.push(pierGeo, archSpanGeo, railBarGeo);

  for (let s = sStart + 16; s <= sEnd - 12; s += pierSpacing) {
    const sp = route.spline.sampleAt(s);
    const rx = Math.cos(sp.heading);
    const rz = Math.sin(sp.heading);

    const pier = new THREE.Mesh(pierGeo, stoneMat);
    pier.position.set(sp.x + rx * -2.1, sp.y - (drop + 12) * 0.5 - 2.2, sp.z + rz * -2.1);
    pier.rotation.y = -sp.heading;
    pier.castShadow = true;
    root.add(pier);

    // Stone arch barrel between adjacent piers
    if (s + pierSpacing <= sEnd) {
      const midSp = route.spline.sampleAt(s + pierSpacing * 0.5);
      const mrx = Math.cos(midSp.heading);
      const mrz = Math.sin(midSp.heading);

      // Spandrel wall with curved lower arch illusion using angled stone blocks
      const spandrel = new THREE.Mesh(new THREE.BoxGeometry(9.6, 5.2, pierSpacing - 3.6), stoneMat);
      spandrel.position.set(midSp.x + mrx * -2.1, midSp.y - 4.4, midSp.z + mrz * -2.1);
      spandrel.rotation.y = -midSp.heading;
      root.add(spandrel);
      disposables.push(spandrel.geometry);
    }
  }

  // Subtle steel parapet safety railing atop both viaduct walls
  for (const rLat of [-6.85, 2.65]) {
    const railGeo = buildExtrudedRibbon(
      route,
      sStart,
      sEnd,
      10,
      [
        { lat: rLat - 0.04, up: 1.5, u: 0 },
        { lat: rLat + 0.04, up: 1.5, u: 1 },
      ],
      0.1,
      0,
      false
    );
    root.add(new THREE.Mesh(railGeo, steelMat));
    disposables.push(railGeo);
  }
}

function buildSnowShed(
  route: RouteData,
  sStart: number,
  sEnd: number,
  concreteMat: THREE.Material,
  root: THREE.Group,
  disposables: Array<{ dispose(): void }>
): void {
  // Uphill concrete retaining wall (+right) + sloped roof slab shielding both tracks
  const shedProfile = [
    { lat: -7.1, up: 5.9, u: 0 },
    { lat: 3.1, up: 7.4, u: 0.6 },
    { lat: 3.1, up: -0.5, u: 1.0 },
  ];
  const shedGeo = buildExtrudedRibbon(route, sStart, sEnd, 8, shedProfile, 0.08, 0, false);
  const shedMesh = new THREE.Mesh(shedGeo, concreteMat);
  shedMesh.material = concreteMat;
  root.add(shedMesh);
  disposables.push(shedGeo);

  // Open-air valley-side support pillars every 11m (classic Swiss avalanche gallery rhythm!)
  const colGeo = new THREE.BoxGeometry(0.65, 6.4, 0.75);
  disposables.push(colGeo);
  for (let s = sStart + 4; s <= sEnd - 4; s += 11) {
    const sp = route.spline.sampleAt(s);
    const rx = Math.cos(sp.heading);
    const rz = Math.sin(sp.heading);
    const col = new THREE.Mesh(colGeo, concreteMat);
    col.position.set(sp.x + rx * -6.9, sp.y + 3.0, sp.z + rz * -6.9);
    col.rotation.y = -sp.heading;
    root.add(col);
  }
}

function buildSummitTunnel(
  route: RouteData,
  sStart: number,
  sEnd: number,
  tunnelMat: THREE.Material,
  stoneMat: THREE.Material,
  root: THREE.Group,
  disposables: Array<{ dispose(): void }>
): void {
  // Vaulted horseshoe-arch concrete tunnel lining centered at lateral = -2.1m (between both tracks)
  const archPts: Array<{ lat: number; up: number; u: number }> = [];
  const segs = 12;
  const centerLat = -2.1;
  const rxArch = 5.95;
  const ryArch = 5.4;
  const springY = 2.0;

  archPts.push({ lat: centerLat - rxArch, up: -0.5, u: 0 });
  for (let i = 0; i <= segs; i++) {
    const ang = Math.PI - (i / segs) * Math.PI; // PI (left) -> 0 (right)
    archPts.push({
      lat: centerLat + Math.cos(ang) * rxArch,
      up: springY + Math.sin(ang) * ryArch,
      u: (i + 1) / (segs + 2),
    });
  }
  archPts.push({ lat: centerLat + rxArch, up: -0.5, u: 1 });

  const boreGeo = buildExtrudedRibbon(route, sStart, sEnd, 14, archPts, 1 / 12, 0, false);
  const boreMesh = new THREE.Mesh(boreGeo, tunnelMat);
  root.add(boreMesh);
  disposables.push(boreGeo);

  // Monumental Dressed-Stone Entry & Exit Tunnel Portals + Rock Wing Walls
  for (const portalS of [sStart, sEnd]) {
    const sp = route.spline.sampleAt(portalS);
    const pGroup = new THREE.Group();
    pGroup.position.set(sp.x, sp.y, sp.z);
    pGroup.rotation.y = -sp.heading;

    // Massive lintel headwall above arch + left/right masonry buttresses overlapping terrain cutout cleanly
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(24, 9.5, 3.2), stoneMat);
    lintel.position.set(-2.1, 11.4, 0);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(7.2, 16, 3.2), stoneMat);
    leftWall.position.set(-11.4, 6.2, 0);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(7.2, 16, 3.2), stoneMat);
    rightWall.position.set(7.2, 6.2, 0);
    const crown = new THREE.Mesh(new THREE.BoxGeometry(25.2, 1.1, 3.8), stoneMat);
    crown.position.set(-2.1, 16.2, 0);

    pGroup.add(lintel, leftWall, rightWall, crown);
    root.add(pGroup);
    disposables.push(lintel.geometry, leftWall.geometry, rightWall.geometry, crown.geometry);
  }

  // Warm-amber safety guide lamps every 54m along inside walls of the dark tunnel!
  const safetyLampMat = new THREE.MeshBasicMaterial({ color: '#ffad42' });
  const lampGeo = new THREE.BoxGeometry(0.18, 0.22, 0.85);
  disposables.push(safetyLampMat, lampGeo);

  const lampMatrices: THREE.Matrix4[] = [];
  for (let s = sStart + 30; s < sEnd - 25; s += 54) {
    const sp = route.spline.sampleAt(s);
    const rx = Math.cos(sp.heading);
    const rz = Math.sin(sp.heading);
    for (const sideLat of [-7.7, 3.5]) {
      lampMatrices.push(
        sampleToMatrix4(
          sp.x + rx * sideLat,
          sp.y + 3.4,
          sp.z + rz * sideLat,
          rx, 0, rz,
          0, 1, 0,
          sp.tx, 0, sp.tz,
          new THREE.Matrix4()
        )
      );
    }
  }
  const lampInst = new THREE.InstancedMesh(lampGeo, safetyLampMat, lampMatrices.length);
  lampMatrices.forEach((m, i) => lampInst.setMatrixAt(i, m));
  lampInst.instanceMatrix.needsUpdate = true;
  root.add(lampInst);
}

function createChaletStation(
  sp: ReturnType<RouteData['spline']['sampleAt']>,
  lampGlowMat: THREE.Material,
  disposables: Array<{ dispose(): void }>
): THREE.Group {
  const g = new THREE.Group();
  const rx = Math.cos(sp.heading);
  const rz = Math.sin(sp.heading);
  g.position.set(sp.x + rx * 6.4, sp.y + 0.88, sp.z + rz * 6.4);
  g.rotation.y = -sp.heading;

  const woodMat = new THREE.MeshStandardMaterial({ color: '#6b4930', roughness: 0.88 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#3b424a', roughness: 0.78 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(5.6, 4.6, 18), woodMat);
  body.position.set(1.8, 2.3, 0);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.45, 22), roofMat);
  roof.position.set(0.6, 4.85, 0);
  roof.rotation.z = -0.18;
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.5, 12), lampGlowMat);
  win.position.set(-1.05, 2.3, 0);

  g.add(body, roof, win);
  disposables.push(woodMat, roofMat, body.geometry, roof.geometry, win.geometry);
  return g;
}
