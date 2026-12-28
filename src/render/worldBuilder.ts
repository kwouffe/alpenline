import * as THREE from 'three';
import type { SignalAspect, WeatherPreset } from '../types.ts';
import type { RouteData } from '../core/route.ts';
import { getStationName, t } from '../i18n.ts';
import {
  createAlpineTerrainTexture,
  createChaletFacadeTexture,
  createFoliageCardTexture,
  createJapaneseBuildingTexture,
  createJRStationSignTexture,
  createLightGlowSpriteTexture,
  createPlatformTexture,
  createRailwayMarkerTexture,
  createRoofTileTexture,
  createShinkansenSlabTrackTexture,
  createSpeedBoardTexture,
  createStationSignTexture,
  createSwissClockTexture,
  createTrackBedTexture,
  createTunnelLiningTexture,
  createViaductStoneTexture,
} from './textures.ts';
import { createAlpineWaterMaterial } from './skyWeather.ts';

export interface SignalVisual {
  id: string;
  greenMat: THREE.MeshBasicMaterial;
  amberMat: THREE.MeshBasicMaterial;
  redMat: THREE.MeshBasicMaterial;
  glowSprite: THREE.Sprite;
  glowMat: THREE.SpriteMaterial;
}

export interface CrossingVisual {
  s: number;
  barriers: THREE.Object3D[];
  lampLeftMat: THREE.MeshBasicMaterial;
  lampRightMat: THREE.MeshBasicMaterial;
  glowLeftMat: THREE.SpriteMaterial;
  glowRightMat: THREE.SpriteMaterial;
  currentAngle: number;
}

export interface BuiltWorld {
  root: THREE.Group;
  signals: Map<string, SignalVisual>;
  crossings: CrossingVisual[];
  nightEmissiveMaterials: THREE.MeshStandardMaterial[];
  platformLights: THREE.PointLight[];
  waterMaterials: THREE.ShaderMaterial[];
  updateDynamic(
    playerS: number,
    aspects: Record<string, SignalAspect>,
    isNight: boolean,
    elapsedSec: number,
    dt: number,
    sunDir?: THREE.Vector3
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
  const tVal = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return tVal * tVal * (3 - 2 * tVal);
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

/**
 * Create a realistic jagged Alpine mountain massif using ridged multifractal displacement
 * (replaces low-poly 6-sided cones with dramatic sharp alpine ridges, couloirs, and snow ledges).
 */
function createSculptedAlpinePeakGeometry(isSnow: boolean, seed: number): THREE.BufferGeometry {
  const radialSegs = 22;
  const heightSegs = 12;
  const geo = new THREE.ConeGeometry(1.0, 1.0, radialSegs, heightSegs, true);
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i); // -0.5 .. +0.5
    let z = pos.getZ(i);

    const hNorm = y + 0.5; // 0 (base) -> 1 (summit)
    const ang = Math.atan2(z, x);

    // 3-4 sharp radiating alpine arêtes (ridges) + secondary crags
    const ridgeA = Math.abs(Math.cos(ang * 2.0 + seed));
    const ridgeB = Math.abs(Math.sin(ang * 3.0 - seed * 1.7));
    const crag = fbm2D(Math.cos(ang) * 2.2 + seed, hNorm * 3.8 + Math.sin(ang) * 2.2);
    const radialWarp = 0.72 + ridgeA * 0.34 + ridgeB * 0.18 + (crag - 0.5) * 0.36;

    // Slight asymmetric summit lean so peaks feel natural & geological
    const leanX = Math.sin(seed * 3.1) * 0.16 * hNorm;
    const leanZ = Math.cos(seed * 2.3) * 0.16 * hNorm;

    // Taper smoothly near summit while keeping rugged shoulders
    const shoulderCurve = Math.pow(1 - hNorm, 0.84) / Math.max(0.001, 1 - hNorm);
    const scaleR = hNorm > 0.96 ? 1.0 : radialWarp * Math.min(1.35, shoulderCurve);

    x = x * scaleR + leanX;
    z = z * scaleR + leanZ;
    const yWarp = y + (crag - 0.45) * 0.08 * (1 - hNorm) * hNorm * 4;
    pos.setXYZ(i, x, yWarp, z);
    uv.setXY(i, (ang / (Math.PI * 2) + 0.5) * 3, hNorm * 3);
  }

  geo.computeVertexNormals();
  const norm = geo.getAttribute('normal');
  const colors = new Float32Array(pos.count * 3);

  const cBaseForest = new THREE.Color(isSnow ? '#5c6b78' : '#3d4f43');
  const cGraniteDark = new THREE.Color('#3b414a');
  const cGraniteLight = new THREE.Color('#69717c');
  const cSnow = new THREE.Color('#eef5fc');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const hNorm = pos.getY(i) + 0.5;
    const ny = Math.max(0, norm.getY(i));
    const nNoise = fbm2D(pos.getX(i) * 4.5 + seed, pos.getZ(i) * 4.5 - seed);

    tmp.copy(cBaseForest).lerp(nNoise > 0.5 ? cGraniteLight : cGraniteDark, smoothstep(0.08, 0.42, hNorm));

    // Snow clings to flatter ledges & couloirs and covers upper ridges, while sheer vertical rock faces stay dark granite!
    const snowAltitude = isSnow ? 0.12 : 0.36 + nNoise * 0.16;
    const slopeHold = smoothstep(0.28, 0.68, ny);
    const snowAmt = smoothstep(snowAltitude, snowAltitude + 0.24, hNorm) * (0.35 + 0.65 * slopeHold);
    tmp.lerp(cSnow, Math.min(1, isSnow ? Math.max(0.35, snowAmt) : snowAmt));

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Inject a tri-scale world-space procedural GLSL micro-detail & rock-strata shader into
 * MeshStandardMaterial (zero visible tiling, stratified cliff granite on steep slopes,
 * subtle wet-earth darkening in rain, and crisp aerial perspective haze on distant peaks).
 */
function enhanceTerrainMaterial(
  mat: THREE.MeshStandardMaterial,
  isSnow: boolean,
  isWet: boolean,
  isPeak: boolean
): void {
  mat.customProgramCacheKey = () => `photo-terrain-${isSnow ? 1 : 0}-${isWet ? 1 : 0}-${isPeak ? 1 : 0}`;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPhotoWorldPos;
        varying vec3 vPhotoWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 photoWp = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          photoWp = instanceMatrix * photoWp;
        #endif
        photoWp = modelMatrix * photoWp;
        vPhotoWorldPos = photoWp.xyz;
        vec3 photoWn = objectNormal;
        #ifdef USE_INSTANCING
          photoWn = mat3( instanceMatrix ) * photoWn;
        #endif
        vPhotoWorldNormal = normalize( mat3( modelMatrix ) * photoWn );`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPhotoWorldPos;
        varying vec3 vPhotoWorldNormal;
        float photoHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float photoNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(photoHash(i), photoHash(i + vec2(1.0, 0.0)), u.x),
            mix(photoHash(i + vec2(0.0, 1.0)), photoHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 pXZ = vPhotoWorldPos.xz;
        float nMacro = photoNoise(pXZ * 0.016);
        float nMed = photoNoise(pXZ * 0.11 + vec2(4.2, -2.7));
        float nMicro = photoNoise(pXZ * 0.62 - vec2(1.8, 5.1));
        float steep = 1.0 - smoothstep(0.56, 0.86, abs(vPhotoWorldNormal.y));

        // Stratified horizontal granite rock bands & vertical fracture shading on cliffs
        float strata = sin(vPhotoWorldPos.y * 0.42 + nMacro * 6.0) * 0.5 + 0.5;
        float rockDetail = mix(0.84, 1.14, strata * 0.55 + nMed * 0.45);
        // Organic soil/meadow tri-scale modulation with zero visible repeat seams
        float groundDetail = 0.84 + nMacro * 0.18 + nMed * 0.12 + (nMicro - 0.5) * 0.14;
        diffuseColor.rgb *= mix(groundDetail, rockDetail, steep);

        // Subtle warm/cool mineral tint variation on sunlit slopes
        diffuseColor.rgb += vec3(0.025, 0.02, -0.015) * (nMacro - 0.5) * (1.0 - steep);
        ${isWet ? 'diffuseColor.rgb *= mix(0.84, 0.91, steep);' : ''}
        ${isSnow ? 'diffuseColor.rgb *= (0.96 + nMicro * 0.08);' : ''}
        ${
          isPeak
            ? `float camDist = length(vPhotoWorldPos - cameraPosition);
               float aerial = smoothstep(550.0, 3200.0, camDist) * 0.34;
               diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.60, 0.78), aerial);`
            : ''
        }`
      );
  };
}

/**
 * Create a multi-plane crossed alpha-cutout botanical foliage geometry with outward/upward
 * spherical normals (AAA foliage shading technique — eliminates harsh flat billboard seams
 * and looks lush from both cab eye-level and overhead drone cameras!).
 */
function createCrossedCardGeo(
  width: number,
  height: number,
  planes: number,
  yBase: number,
  includeCrownCap: boolean
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vOff = 0;

  const hw = width * 0.5;
  for (let p = 0; p < planes; p++) {
    const ang = (p / planes) * Math.PI;
    const cx = Math.cos(ang);
    const cz = Math.sin(ang);
    // Outward-tilted spherical normal pointing gently upward for soft volumetric sunlight wrap
    const nx = -cz * 0.42;
    const nz = cx * 0.42;

    // 4 corners: BL, BR, TR, TL
    positions.push(
      -cx * hw, yBase, -cz * hw,
      cx * hw, yBase, cz * hw,
      cx * hw, yBase + height, cz * hw,
      -cx * hw, yBase + height, -cz * hw
    );
    normals.push(
      nx * 0.7, 0.45, nz * 0.7,
      -nx * 0.7, 0.45, -nz * 0.7,
      -nx * 0.35, 0.94, -nz * 0.35,
      nx * 0.35, 0.94, nz * 0.35
    );
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(vOff, vOff + 1, vOff + 2, vOff, vOff + 2, vOff + 3);
    vOff += 4;
  }

  if (includeCrownCap) {
    // Gently tilted canopy plane for lush top-down volume in elevated drone/chase views
    const capY = yBase + height * 0.54;
    const capR = hw * 0.92;
    positions.push(
      -capR, capY - 0.35, -capR,
      capR, capY + 0.35, -capR,
      capR, capY + 0.35, capR,
      -capR, capY - 0.35, capR
    );
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(vOff, vOff + 1, vOff + 2, vOff, vOff + 2, vOff + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Create a pitched Swiss chalet gable roof geometry (true overhanging double-slope roof!).
 */
function createGableRoofGeo(width: number, height: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-width * 0.5, 0);
  shape.lineTo(0, height);
  shape.lineTo(width * 0.5, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

/**
 * Iconic Mount Fuji (3,776 m) sculpted concave volcanic cone with crater rim and serrated snow cap!
 */
function createMountFujiGeometry(): THREE.BufferGeometry {
  const radialSegs = 40;
  const heightSegs = 18;
  const geo = new THREE.CylinderGeometry(0.11, 1.0, 1.0, radialSegs, heightSegs, true);
  const pos = geo.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);

  const cBase = new THREE.Color('#2c3a45');
  const cMid = new THREE.Color('#3b4859');
  const cSnow = new THREE.Color('#f4f8fc');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i); // -0.5 .. +0.5
    const z = pos.getZ(i);
    const h = y + 0.5; // 0 (base) -> 1 (crater rim)
    const ang = Math.atan2(z, x);
    const origR = Math.hypot(x, z);

    // Classic graceful concave Japanese stratovolcano silhouette
    const targetR = 0.1 + 0.9 * Math.pow(1 - h, 1.65);
    const scale = origR > 0.001 ? targetR / origR : 1;
    const ripple = 1 + 0.025 * Math.sin(ang * 9.0) * (1 - h);
    pos.setXYZ(i, x * scale * ripple, y, z * scale * ripple);

    // Serrated snowline clinging naturally down radial volcanic gullies
    const snowEdge = 0.56 + 0.09 * Math.sin(ang * 11.0) + 0.05 * Math.cos(ang * 19.0);
    const snowMix = smoothstep(snowEdge - 0.05, snowEdge + 0.06, h);
    tmp.copy(cBase).lerp(cMid, h);
    tmp.lerp(cSnow, snowMix);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.computeVertexNormals();
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

export function buildAlpineWorld(route: RouteData, weather: WeatherPreset): BuiltWorld {
  const root = new THREE.Group();
  const isJapan = route.region === 'japan';
  const isSnow = weather === 'snow';
  const isWet = weather === 'rain';
  const trackStep = isJapan ? 12 : 6;

  const signals = new Map<string, SignalVisual>();
  const crossings: CrossingVisual[] = [];
  const nightEmissiveMaterials: THREE.MeshStandardMaterial[] = [];
  const platformLights: THREE.PointLight[] = [];
  const waterMaterials: THREE.ShaderMaterial[] = [];
  const disposables: Array<{ dispose(): void }> = [];

  const trackTex = isJapan ? createShinkansenSlabTrackTexture(isSnow) : createTrackBedTexture(isSnow);
  const stoneTex = createViaductStoneTexture();
  const tunnelTex = createTunnelLiningTexture();
  const platformTex = createPlatformTexture();
  const terrainDetail = createAlpineTerrainTexture();
  const chaletTex = createChaletFacadeTexture();
  const chaletRoofTex = createRoofTileTexture(isSnow);
  const glowTex = createLightGlowSpriteTexture();
  const clockTex = createSwissClockTexture();

  disposables.push(
    trackTex.map,
    trackTex.bumpMap,
    trackTex.normalMap,
    trackTex.roughnessMap,
    stoneTex.map,
    stoneTex.bumpMap,
    stoneTex.normalMap,
    tunnelTex,
    platformTex,
    terrainDetail.map,
    terrainDetail.bumpMap,
    chaletTex.map,
    chaletTex.emissiveMap,
    chaletTex.bumpMap,
    chaletRoofTex,
    glowTex,
    clockTex
  );

  // =========================================================================
  // 1. DUAL-TRACK BALLAST / J-SLAB BED & 4 POLISHED PBR STEEL RAILS
  // =========================================================================
  const ballastMat = new THREE.MeshStandardMaterial({
    map: trackTex.map,
    normalMap: trackTex.normalMap,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughnessMap: trackTex.roughnessMap,
    roughness: isWet ? 0.36 : 0.96,
    metalness: 0.08,
  });
  disposables.push(ballastMat);

  const trackProfile = [
    { lat: -2.08, up: -0.36, u: 0.0 },
    { lat: -1.55, up: 0.0, u: 0.06 },
    { lat: 1.55, up: 0.0, u: 0.94 },
    { lat: 2.08, up: -0.36, u: 1.0 },
  ];
  const trackVScale = isJapan ? 1 / 5.0 : 1 / 2.4;
  for (const offset of [0, route.adjacentTrackOffset]) {
    const bedGeo = buildExtrudedRibbon(route, 0, route.spline.totalLength, trackStep, trackProfile, trackVScale, offset, true);
    const bedMesh = new THREE.Mesh(bedGeo, ballastMat);
    bedMesh.receiveShadow = true;
    root.add(bedMesh);
    disposables.push(bedGeo);
  }

  const gravelMat = new THREE.MeshStandardMaterial({
    color: isJapan ? '#9aa3ac' : isSnow ? '#9ea8b2' : '#56534e',
    bumpMap: terrainDetail.bumpMap,
    bumpScale: 0.14,
    roughness: isWet ? 0.42 : 0.92,
  });
  const centerProfile = [
    { lat: -2.7, up: -0.18, u: 0 },
    { lat: -1.5, up: -0.18, u: 1 },
  ];
  const centerGeo = buildExtrudedRibbon(route, 0, route.spline.totalLength, trackStep * 2, centerProfile, 0.2, 0, true);
  const centerMesh = new THREE.Mesh(centerGeo, gravelMat);
  centerMesh.receiveShadow = true;
  root.add(centerMesh);
  disposables.push(centerGeo, gravelMat);

  // Shinkansen signature prestressed concrete acoustic parapet walls along elevated viaduct!
  if (isJapan) {
    const wallMat = new THREE.MeshStandardMaterial({
      color: '#cfd5dc',
      bumpMap: terrainDetail.bumpMap,
      bumpScale: 0.08,
      roughness: isWet ? 0.44 : 0.85,
    });
    const leftBarrier = [
      { lat: -6.65, up: -0.5, u: 0 },
      { lat: -6.65, up: 1.25, u: 0.5 },
      { lat: -6.32, up: 1.25, u: 0.7 },
      { lat: -6.32, up: -0.35, u: 1 },
    ];
    const rightBarrier = [
      { lat: 2.02, up: -0.35, u: 0 },
      { lat: 2.02, up: 1.25, u: 0.3 },
      { lat: 2.35, up: 1.25, u: 0.5 },
      { lat: 2.35, up: -0.5, u: 1 },
    ];
    // Build barriers only in open stretches between stations & tunnels
    const openSpans: Array<[number, number]> = [
      [560, 7480],
      [7960, 11820],
      [13980, 15880],
      [16360, 23300],
    ];
    for (const [a, b] of openSpans) {
      const gL = buildExtrudedRibbon(route, a, b, 18, leftBarrier, 0.08, 0, false);
      const gR = buildExtrudedRibbon(route, a, b, 18, rightBarrier, 0.08, 0, false);
      root.add(new THREE.Mesh(gL, wallMat), new THREE.Mesh(gR, wallMat));
      disposables.push(gL, gR);
    }
    disposables.push(wallMat);
  }

  // 4 Mirror-Polished High-Carbon Steel Rails catching directional sunlight & PMREM sky reflections!
  const railMat = new THREE.MeshStandardMaterial({
    color: '#dce3eb',
    metalness: 0.96,
    roughness: isWet ? 0.08 : 0.14,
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
        trackStep,
        railProfile,
        0.5,
        trackOff + railSide,
        true
      );
      root.add(new THREE.Mesh(rGeo, railMat));
      disposables.push(rGeo);
    }
  }

  // =========================================================================
  // 2. OVERHEAD ELECTRIFICATION (PORTAL MASTS, INSULATORS & CATENARY WIRES)
  // =========================================================================
  const mastMat = new THREE.MeshStandardMaterial({
    color: '#67727d',
    metalness: 0.65,
    roughness: 0.42,
  });
  const insulatorMat = new THREE.MeshStandardMaterial({
    color: '#5c3124',
    roughness: 0.3,
    metalness: 0.15,
  });
  const wireMat = new THREE.MeshBasicMaterial({ color: '#1a2026' });
  disposables.push(mastMat, insulatorMat, wireMat);

  const mastPositions: THREE.Matrix4[] = [];
  const mastCrossbarPositions: THREE.Matrix4[] = [];
  const insulatorPositions: THREE.Matrix4[] = [];

  for (let s = 30; s < route.spline.totalLength - 40; s += 50) {
    const { kind } = route.getStructureAt(s);
    if (kind === 'tunnel' || kind === 'snowshed' || kind === 'truss_bridge') continue;
    const sp = route.spline.sampleAt(s);
    const rx = Math.cos(sp.heading);
    const rz = Math.sin(sp.heading);

    for (const sideLat of [2.95, route.adjacentTrackOffset - 2.95]) {
      mastPositions.push(
        sampleToMatrix4(
          sp.x + rx * sideLat,
          sp.y + 3.4,
          sp.z + rz * sideLat,
          rx, 0, rz, 0, 1, 0, sp.tx, 0, sp.tz,
          new THREE.Matrix4()
        )
      );
    }

    const midLat = route.adjacentTrackOffset * 0.5;
    mastCrossbarPositions.push(
      sampleToMatrix4(
        sp.x + rx * midLat,
        sp.y + 6.42,
        sp.z + rz * midLat,
        rx, 0, rz, 0, 1, 0, sp.tx, 0, sp.tz,
        new THREE.Matrix4()
      )
    );

    // Ceramic high-voltage suspension insulators above both tracks
    for (const trackLat of [0, route.adjacentTrackOffset]) {
      insulatorPositions.push(
        sampleToMatrix4(
          sp.x + rx * trackLat,
          sp.y + 6.08,
          sp.z + rz * trackLat,
          rx, 0, rz, 0, 1, 0, sp.tx, 0, sp.tz,
          new THREE.Matrix4()
        )
      );
    }
  }

  const mastGeo = new THREE.BoxGeometry(0.22, 7.2, 0.22);
  const mastInst = new THREE.InstancedMesh(mastGeo, mastMat, mastPositions.length);
  mastPositions.forEach((m, i) => mastInst.setMatrixAt(i, m));
  mastInst.instanceMatrix.needsUpdate = true;

  const barGeo = new THREE.BoxGeometry(10.5, 0.16, 0.16);
  const barInst = new THREE.InstancedMesh(barGeo, mastMat, mastCrossbarPositions.length);
  mastCrossbarPositions.forEach((m, i) => barInst.setMatrixAt(i, m));
  barInst.instanceMatrix.needsUpdate = true;

  const insGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.62, 6);
  const insInst = new THREE.InstancedMesh(insGeo, insulatorMat, insulatorPositions.length);
  insulatorPositions.forEach((m, i) => insInst.setMatrixAt(i, m));
  insInst.instanceMatrix.needsUpdate = true;

  root.add(mastInst, barInst, insInst);
  disposables.push(mastGeo, barGeo, insGeo);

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
  // 3. PBR-TEXTURED SCULPTED ALPINE TERRAIN (WITH REAL SLOPE ROCK BLENDING)
  // =========================================================================
  const lateralProfile = [
    -340, -235, -155, -96, -54, -28, -14, -7.2, 2.9, 11, 24, 50, 92, 155, 235, 340,
  ];
  const terrainStep = isJapan ? 34 : 18;
  const sMin = -120;
  const sMax = route.spline.totalLength + 200;
  const rows = Math.ceil((sMax - sMin) / terrainStep) + 1;
  const cols = lateralProfile.length;

  const tPos = new Float32Array(rows * cols * 3);
  const tUv = new Float32Array(rows * cols * 2);
  const tCol = new Float32Array(rows * cols * 3);
  const tIndices: number[] = [];

  const evalTerrainHeight = (s: number, lat: number, wx: number, wz: number, trackY: number): number => {
    const { kind, span } = route.getStructureAt(s);
    const absLatFromTrack = lat < -2.1 ? Math.abs(lat + 4.2) : Math.abs(lat);
    const inCorridor = lat >= -7.3 && lat <= 3.0;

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

    let tunnelMountain = 0;
    for (const st of route.structures) {
      if (st.kind === 'tunnel') {
        const margin = 42;
        if (s >= st.sStart - margin && s <= st.sEnd + margin) {
          const tIn = smoothstep(st.sStart - margin, st.sStart + 45, s);
          const tOut = 1 - smoothstep(st.sEnd - 45, st.sEnd + margin, s);
          const env = tIn * tOut;
          tunnelMountain = Math.max(tunnelMountain, env * (st.reliefHeight + 22 * fbm2D(wx * 0.008, wz * 0.008)));
        }
      }
    }

    let stationFlatten = 0;
    for (const st of route.stations) {
      if (s >= st.sStart - 80 && s <= st.sEnd + 80) {
        const env =
          smoothstep(st.sStart - 80, st.sStart, s) * (1 - smoothstep(st.sEnd, st.sEnd + 80, s));
        const latEnv = 1 - smoothstep(14, 78, Math.abs(lat));
        stationFlatten = Math.max(stationFlatten, env * latEnv);
      }
    }

    let lakeDip = 0;
    if (s > 10200) {
      const sEnv = smoothstep(10200, 10820, s);
      const lakeSide = smoothstep(12, 55, lat) + smoothstep(11110, 11220, s);
      lakeDip = Math.min(1, lakeSide) * sEnv * 14;
    }

    if (inCorridor && bridgePlunge < 0.2 && tunnelMountain < 2.0) {
      return trackY - 0.36;
    }

    const nLarge = fbm2D(wx * 0.0024 + 3.1, wz * 0.0024 - 1.7);
    const nMed = fbm2D(wx * 0.0082 - 5.2, wz * 0.0082 + 2.4);
    const ridge = Math.pow(Math.abs(nLarge * 2 - 1), 1.3);

    const mountainZone = smoothstep(2100, 3400, s) * (1 - smoothstep(8200, 9800, s));
    const sideSlope =
      lat > 0
        ? Math.pow(Math.max(0, lat - 4) / 220, 1.38) * (74 + 128 * mountainZone)
        : Math.pow(Math.max(0, -lat - 7) / 230, 1.35) * (58 + 72 * mountainZone) -
          mountainZone * smoothstep(12, 95, -lat) * 34;

    let snowshedCliff = 0;
    if (kind === 'snowshed' && span && lat > 2.5) {
      snowshedCliff = smoothstep(2.5, 22, lat) * 36;
    }

    const noiseRelief = (nLarge * 52 + nMed * 18 + ridge * 48) * smoothstep(5, 85, absLatFromTrack);
    const rawRel = sideSlope + noiseRelief + snowshedCliff - 8 * smoothstep(10, 65, absLatFromTrack);

    const blendedRel = rawRel * (1 - stationFlatten * 0.88);
    let finalY = trackY - 0.36 + blendedRel * smoothstep(3.5, 16, absLatFromTrack);

    finalY -= bridgePlunge;
    finalY += tunnelMountain;
    finalY -= lakeDip;

    if (inCorridor && bridgePlunge < 0.2 && tunnelMountain < 2.0) {
      finalY = trackY - 0.36;
    }
    return finalY;
  };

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
      tUv[idx * 2] = wx * 0.032;
      tUv[idx * 2 + 1] = wz * 0.032;
    }
  }

  const tunnelSpan = route.structures.find((st) => st.kind === 'tunnel');
  for (let r = 0; r < rows - 1; r++) {
    const sMid = sMin + (r + 0.5) * terrainStep;
    for (let c = 0; c < cols - 1; c++) {
      const latMid = (lateralProfile[c] + lateralProfile[c + 1]) * 0.5;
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
  terrainGeo.setAttribute('uv', new THREE.BufferAttribute(tUv, 2));
  terrainGeo.setIndex(tIndices);
  // Compute real terrain normals BEFORE biome coloring so steep cliffs automatically turn into granite rock!
  terrainGeo.computeVertexNormals();

  const normAttr = terrainGeo.getAttribute('normal');
  const cGrassRich = new THREE.Color(isSnow ? '#d4e0eb' : '#415e34');
  const cGrassWarm = new THREE.Color(isSnow ? '#e4edf5' : '#6b7a42');
  const cSoil = new THREE.Color(isSnow ? '#9ea8b3' : '#5e5648');
  const cGranite = new THREE.Color(isSnow ? '#636e7a' : '#65696e');
  const cGraniteDark = new THREE.Color('#45494f');
  const cSnow = new THREE.Color('#eef5fc');
  const tmpColor = new THREE.Color();

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const wx = tPos[idx * 3];
      const wy = tPos[idx * 3 + 1];
      const wz = tPos[idx * 3 + 2];
      const ny = Math.max(0, normAttr.getY(idx));
      const lat = lateralProfile[c];
      const elevASL = wy + route.spline.baseElevationASL;
      const nVar = fbm2D(wx * 0.018, wz * 0.018);

      // Rich organic meadow palette
      tmpColor.copy(cGrassRich).lerp(cGrassWarm, nVar);

      // Gravel/earth shoulder near rails
      if (Math.abs(lat) < 11) {
        tmpColor.lerp(cSoil, 0.58);
      }

      // Real slope-driven granite cliff faces (steeper than ~30° exposes rock!)
      const steepness = 1 - smoothstep(0.58, 0.88, ny);
      const rockMix = Math.min(1, steepness * 0.92 + smoothstep(495, 575, elevASL) * 0.5);
      if (rockMix > 0.02) {
        tmpColor.lerp(nVar > 0.48 ? cGranite : cGraniteDark, rockMix);
      }

      // Snowline clings to softer slopes at altitude (and covers winter scenario!)
      const snowLine = isSnow ? 412 : 542 + nVar * 26;
      if (elevASL > snowLine) {
        const slopeSnow = 0.25 + 0.75 * smoothstep(0.45, 0.85, ny);
        const snowMix = smoothstep(snowLine, snowLine + 34, elevASL) * slopeSnow;
        tmpColor.lerp(cSnow, isSnow ? Math.max(0.45, snowMix * 0.95) : snowMix * 0.92);
      }

      tCol[idx * 3] = tmpColor.r;
      tCol[idx * 3 + 1] = tmpColor.g;
      tCol[idx * 3 + 2] = tmpColor.b;
    }
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3));

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: terrainDetail.map,
    bumpMap: terrainDetail.bumpMap,
    bumpScale: 0.42,
    roughness: isWet ? 0.56 : 0.93,
    metalness: 0.02,
  });
  enhanceTerrainMaterial(terrainMat, isSnow, isWet, false);
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  root.add(terrainMesh);
  disposables.push(terrainGeo, terrainMat);

  // =========================================================================
  // 4. SCULPTED MULTIFRACTAL ALPINE MOUNTAIN MASSIFS (3 UNIQUE ARCHETYPES)
  // =========================================================================
  const peakMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: terrainDetail.map,
    bumpMap: terrainDetail.bumpMap,
    bumpScale: 0.55,
    roughness: 0.88,
    metalness: 0.03,
  });
  enhanceTerrainMaterial(peakMat, isSnow, isWet, true);
  disposables.push(peakMat);

  const peakGeos = [
    createSculptedAlpinePeakGeometry(isSnow, 1.3),
    createSculptedAlpinePeakGeometry(isSnow, 4.7),
    createSculptedAlpinePeakGeometry(isSnow, 8.2),
  ];
  disposables.push(...peakGeos);

  const peakBuckets: THREE.Matrix4[][] = [[], [], []];
  const dummy = new THREE.Object3D();

  if (isJapan) {
    // Iconic Mount Fuji (3,776 m) towering majestically on the right horizon across the Tokaido–Fuji plain!
    const fujiGeo = createMountFujiGeometry();
    const fujiMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
    });
    enhanceTerrainMaterial(fujiMat, true, isWet, true);
    const fujiSp = route.spline.sampleAt(16100);
    const frx = Math.cos(fujiSp.heading);
    const frz = Math.sin(fujiSp.heading);
    const fujiMesh = new THREE.Mesh(fujiGeo, fujiMat);
    fujiMesh.scale.set(1620, 820, 1620);
    fujiMesh.position.set(
      fujiSp.x + frx * 1720,
      fujiSp.y + 350,
      fujiSp.z + frz * 1720
    );
    root.add(fujiMesh);
    disposables.push(fujiGeo, fujiMat);

    // Secondary Mount Fuji silhouette visible earlier from Shin-Yokohama / Odawara far horizon
    const fujiTitleSp = route.spline.sampleAt(2900);
    const trx = Math.cos(fujiTitleSp.heading);
    const trz = Math.sin(fujiTitleSp.heading);
    const fujiHorizon = new THREE.Mesh(fujiGeo, fujiMat);
    fujiHorizon.scale.set(1480, 740, 1480);
    fujiHorizon.position.set(
      fujiTitleSp.x + trx * 1780 + fujiTitleSp.tx * 750,
      fujiTitleSp.y + 320,
      fujiTitleSp.z + trz * 1780 + fujiTitleSp.tz * 750
    );
    root.add(fujiHorizon);

    // Gentle green Hakone / Izu coastal ridges on flanks
    for (let i = 0; i < 36; i++) {
      const s = (i / 35) * route.spline.totalLength;
      const sp = route.spline.sampleAt(s);
      const rx = Math.cos(sp.heading);
      const rz = Math.sin(sp.heading);
      const side = i % 2 === 0 ? 1 : -1;
      // Keep Pacific Sagami Bay ocean side open around Odawara (s 4500..10000, left)
      if (side < 0 && s > 4500 && s < 10200) continue;
      const dist = 480 + hash2(i, 7.1) * 440;
      const height = 160 + hash2(i, 3.3) * 210;
      const radius = 240 + hash2(i, 9.4) * 220;
      dummy.position.set(sp.x + rx * side * dist, sp.y + height * 0.25 - 40, sp.z + rz * side * dist);
      dummy.rotation.set(0, hash2(i, 1.9) * Math.PI * 2, 0);
      dummy.scale.set(radius, height, radius * 0.85);
      dummy.updateMatrix();
      peakBuckets[i % 3].push(dummy.matrix.clone());
    }
  } else {
    for (let i = 0; i < 54; i++) {
      const s = (i / 53) * (route.spline.totalLength + 1100) - 350;
      const sp = route.spline.sampleAt(Math.max(0, Math.min(route.spline.totalLength, s)));
      const rx = Math.cos(sp.heading);
      const rz = Math.sin(sp.heading);
      const side = i % 2 === 0 ? -1 : 1;
      const dist = 420 + hash2(i, 7.1) * 480;
      const height = 270 + hash2(i, 3.3) * 340;
      const radius = 210 + hash2(i, 9.4) * 230;

      dummy.position.set(sp.x + rx * side * dist, sp.y + height * 0.34 - 50, sp.z + rz * side * dist);
      dummy.rotation.set(0, hash2(i, 1.9) * Math.PI * 2, 0);
      dummy.scale.set(radius, height, radius * (0.72 + hash2(i, 5.2) * 0.55));
      dummy.updateMatrix();
      peakBuckets[i % 3].push(dummy.matrix.clone());
    }

    // Grand Alpine skyline across Seeblick Lake
    const endSp = route.spline.sampleAt(route.spline.totalLength);
    for (let k = -3; k <= 3; k++) {
      const rx = Math.cos(endSp.heading);
      const rz = Math.sin(endSp.heading);
      dummy.position.set(
        endSp.x + endSp.tx * (840 + Math.abs(k) * 130) + rx * k * 290,
        endSp.y + 165,
        endSp.z + endSp.tz * (840 + Math.abs(k) * 130) + rz * k * 290
      );
      dummy.rotation.set(0, k * 1.15, 0);
      dummy.scale.set(290, 440 - Math.abs(k) * 30, 260);
      dummy.updateMatrix();
      peakBuckets[Math.abs(k) % 3].push(dummy.matrix.clone());
    }
  }

  for (let b = 0; b < 3; b++) {
    if (peakBuckets[b].length === 0) continue;
    const inst = new THREE.InstancedMesh(peakGeos[b], peakMat, peakBuckets[b].length);
    peakBuckets[b].forEach((m, i) => inst.setMatrixAt(i, m));
    inst.instanceMatrix.needsUpdate = true;
    root.add(inst);
  }

  // =========================================================================
  // 5. ANIMATED GLSL WATER (ALPINE RIVERS & LAKE / JAPAN SAGAMI BAY & RIVERS)
  // =========================================================================
  const waterMat = createAlpineWaterMaterial(weather);
  waterMaterials.push(waterMat);
  disposables.push(waterMat);

  if (isJapan) {
    // Sagami & Fujikawa rivers beneath the Shinkansen steel truss bridges
    for (const rSpec of [
      { s: 5360, drop: 14, w: 900, l: 420 },
      { s: 18500, drop: 16, w: 980, l: 560 },
    ]) {
      const sp = route.spline.sampleAt(rSpec.s);
      const wGeo = new THREE.PlaneGeometry(rSpec.w, rSpec.l, 1, 1);
      const wMesh = new THREE.Mesh(wGeo, waterMat);
      wMesh.rotation.x = -Math.PI / 2;
      wMesh.rotation.z = -sp.heading;
      wMesh.position.set(sp.x, sp.y - rSpec.drop, sp.z);
      root.add(wMesh);
      disposables.push(wGeo);
    }
    // Sparkling Pacific Ocean (Sagami Bay) stretching on the left side near Odawara!
    const baySp = route.spline.sampleAt(7500);
    const bayGeo = new THREE.PlaneGeometry(2400, 4600, 1, 1);
    const bayMesh = new THREE.Mesh(bayGeo, waterMat);
    bayMesh.rotation.x = -Math.PI / 2;
    bayMesh.position.set(
      baySp.x - Math.cos(baySp.heading) * 1250,
      baySp.y - 16,
      baySp.z - Math.sin(baySp.heading) * 1250
    );
    root.add(bayMesh);
    disposables.push(bayGeo);
  } else {
    for (const riverSpec of [
      { s: 1340, drop: 18, w: 680, l: 175 },
      { s: 2800, drop: 38, w: 540, l: 120 },
      { s: 8490, drop: 35, w: 480, l: 110 },
    ]) {
      const sp = route.spline.sampleAt(riverSpec.s);
      const wGeo = new THREE.PlaneGeometry(riverSpec.w, riverSpec.l, 1, 1);
      const wMesh = new THREE.Mesh(wGeo, waterMat);
      wMesh.rotation.x = -Math.PI / 2;
      wMesh.rotation.z = -sp.heading;
      wMesh.position.set(sp.x, sp.y - riverSpec.drop, sp.z);
      root.add(wMesh);
      disposables.push(wGeo);
    }

    const lakeSp = route.spline.sampleAt(10980);
    const lakeGeo = new THREE.PlaneGeometry(1500, 1700, 1, 1);
    const lakeMesh = new THREE.Mesh(lakeGeo, waterMat);
    lakeMesh.rotation.x = -Math.PI / 2;
    lakeMesh.position.set(
      lakeSp.x + lakeSp.tx * 520 + Math.cos(lakeSp.heading) * 320,
      lakeSp.y - 6.5,
      lakeSp.z + lakeSp.tz * 520 + Math.sin(lakeSp.heading) * 320
    );
    root.add(lakeMesh);
    disposables.push(lakeGeo);
  }

  // =========================================================================
  // 6. SIGNATURE ENGINEERING STRUCTURES (BRIDGE, ARCHED VIADUCTS, SNOWSHED, TUNNEL)
  // =========================================================================
  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex.map,
    normalMap: stoneTex.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: isWet ? 0.48 : 0.86,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#3c4c5c',
    metalness: 0.76,
    roughness: isWet ? 0.22 : 0.34,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: '#8e9399',
    bumpMap: terrainDetail.bumpMap,
    bumpScale: 0.1,
    roughness: isWet ? 0.44 : 0.86,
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
      buildSummitTunnel(route, span.sStart, span.sEnd, tunnelMat, stoneMat, glowTex, root, disposables);
    }
  }

  // =========================================================================
  // 7. FIVE UNIQUE STATIONS + SWISS CLOCKS + PASSENGERS + BUFFER STOP
  // =========================================================================
  const platformMat = new THREE.MeshStandardMaterial({
    map: platformTex,
    roughness: isWet ? 0.32 : 0.82,
    metalness: isWet ? 0.12 : 0.02,
  });
  const glassCanopyMat = new THREE.MeshStandardMaterial({
    color: '#9ec4de',
    roughness: 0.12,
    metalness: 0.35,
    transparent: true,
    opacity: 0.44,
  });
  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: '#ffe8b8',
    emissive: new THREE.Color('#ffbe66'),
    emissiveIntensity: 0.4,
    roughness: 0.3,
  });
  const clockMat = new THREE.MeshStandardMaterial({
    map: clockTex,
    emissiveMap: clockTex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.32,
    roughness: 0.25,
  });
  nightEmissiveMaterials.push(lampGlowMat, clockMat);
  disposables.push(platformMat, glassCanopyMat, lampGlowMat, clockMat);

  const stopBoardTex = createRailwayMarkerTexture('H');
  const stopBoardMat = new THREE.MeshStandardMaterial({ map: stopBoardTex, roughness: 0.4 });
  disposables.push(stopBoardTex, stopBoardMat);

  const passengerBodyMatrices: THREE.Matrix4[] = [];
  const passengerHeadMatrices: THREE.Matrix4[] = [];
  const passengerColors: THREE.Color[] = [];
  const coatPalette = ['#2d4a6e', '#9c362e', '#385c45', '#c98834', '#4b4657', '#2f5e6e'];

  for (const st of route.stations) {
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

    const farProfile = [
      { lat: -7.6, up: -0.4, u: 1.0 },
      { lat: -7.6, up: 0.88, u: 1.0 },
      { lat: -5.85, up: 0.88, u: 0.05 },
      { lat: -5.85, up: -0.4, u: 0.0 },
    ];
    const farGeo = buildExtrudedRibbon(route, st.sStart + 15, st.sEnd - 15, 8, farProfile, 1 / 4.5, 0, false);
    root.add(new THREE.Mesh(farGeo, platformMat));
    disposables.push(farGeo);

    const canopySpanStart = st.sStart + 22;
    const canopySpanEnd = st.sEnd - 22;
    if (st.style === 'shinkansen_hub') {
      // Authentic JR Shinkansen station: sleek cantilevered platform canopies ONLY over platforms,
      // leaving central high-speed tracks completely open to the sky (zero camera obstruction!).
      const rightCanopyGeo = buildExtrudedRibbon(
        route,
        canopySpanStart,
        canopySpanEnd,
        14,
        [
          { lat: 2.05, up: 4.95, u: 0 },
          { lat: 7.6, up: 5.35, u: 1 },
          { lat: 7.6, up: 5.15, u: 1 },
          { lat: 2.05, up: 4.78, u: 0 },
        ],
        0.1,
        0,
        false
      );
      const leftCanopyGeo = buildExtrudedRibbon(
        route,
        canopySpanStart,
        canopySpanEnd,
        14,
        [
          { lat: -7.9, up: 5.35, u: 0 },
          { lat: -5.65, up: 4.95, u: 1 },
          { lat: -5.65, up: 4.78, u: 1 },
          { lat: -7.9, up: 5.15, u: 0 },
        ],
        0.1,
        0,
        false
      );
      const jrCanopyMat = new THREE.MeshStandardMaterial({
        color: '#dde4ec',
        roughness: 0.42,
        metalness: 0.32,
      });
      root.add(new THREE.Mesh(rightCanopyGeo, jrCanopyMat), new THREE.Mesh(leftCanopyGeo, jrCanopyMat));
      disposables.push(rightCanopyGeo, leftCanopyGeo, jrCanopyMat);

      for (let s = canopySpanStart; s <= canopySpanEnd; s += 32) {
        const sp = route.spline.sampleAt(s);
        const rx = Math.cos(sp.heading);
        const rz = Math.sin(sp.heading);
        for (const pLat of [-7.0, 5.2]) {
          const col = new THREE.Mesh(new THREE.BoxGeometry(0.36, 4.3, 0.36), steelMat);
          col.position.set(sp.x + rx * pLat, sp.y + 3.0, sp.z + rz * pLat);
          col.rotation.y = -sp.heading;
          root.add(col);
          disposables.push(col.geometry);
        }
      }

      // Shinkansen sleek platform safety half-height gate rail along platform edge
      const gateGeo = buildExtrudedRibbon(
        route,
        st.sStart + 10,
        st.sEnd - 10,
        14,
        [
          { lat: 1.9, up: 0.88, u: 0 },
          { lat: 1.9, up: 2.05, u: 0.5 },
          { lat: 2.04, up: 2.05, u: 0.7 },
          { lat: 2.04, up: 0.88, u: 1 },
        ],
        0.1,
        0,
        false
      );
      const gateMat = new THREE.MeshStandardMaterial({ color: '#e4eaf0', roughness: 0.35, metalness: 0.4 });
      root.add(new THREE.Mesh(gateGeo, gateMat));
      disposables.push(gateGeo, gateMat);
    } else if (st.style === 'terminus_canopy' || st.style === 'lake_terminal') {
      const archProfile = [
        { lat: -8.6, up: 0.8, u: 0 },
        { lat: -8.2, up: 6.8, u: 0.15 },
        { lat: -5.2, up: 9.8, u: 0.35 },
        { lat: -0.6, up: 10.8, u: 0.5 },
        { lat: 4.0, up: 9.8, u: 0.65 },
        { lat: 7.6, up: 6.8, u: 0.85 },
        { lat: 8.0, up: 0.8, u: 1.0 },
      ];
      const roofGeo = buildExtrudedRibbon(route, canopySpanStart, canopySpanEnd, 14, archProfile, 0.05, 0, false);
      root.add(new THREE.Mesh(roofGeo, glassCanopyMat));
      disposables.push(roofGeo);

      for (let s = canopySpanStart; s <= canopySpanEnd; s += 32) {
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
      const sp = route.spline.sampleAt(st.sCenter);
      root.add(createChaletStation(sp, lampGlowMat, disposables));
    } else {
      const roofProfile = [
        { lat: 2.2, up: 4.3, u: 0 },
        { lat: 7.2, up: 4.6, u: 1 },
      ];
      const roofGeo = buildExtrudedRibbon(route, canopySpanStart, canopySpanEnd, 10, roofProfile, 0.1, 0, false);
      root.add(new THREE.Mesh(roofGeo, steelMat));
      disposables.push(roofGeo);
    }

    // Station Nameplates (JR bilingual Kanji+Romaji in Japan, Swiss blue enameled in Alps)
    const signTex =
      isJapan && st.jpName
        ? createJRStationSignTexture(getStationName(st), st.jpName, st.elevationASL, t().elevationUnit3D)
        : createStationSignTexture(getStationName(st), st.elevationASL, t().elevationUnit3D);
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

    // Iconic Swiss Platform Clock suspended above platform center!
    const clkSp = route.spline.sampleAt(st.sCenter + 14);
    const crx = Math.cos(clkSp.heading);
    const crz = Math.sin(clkSp.heading);
    const clkDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.16, 20), steelMat);
    clkDrum.rotation.order = 'YXZ';
    clkDrum.rotation.y = -clkSp.heading;
    clkDrum.rotation.x = Math.PI / 2;
    clkDrum.position.set(clkSp.x + crx * 3.8, clkSp.y + 4.05, clkSp.z + crz * 3.8);
    const clkFace = new THREE.Mesh(new THREE.CircleGeometry(0.54, 20), clockMat);
    clkFace.position.set(clkSp.x + crx * 3.8, clkSp.y + 4.05, clkSp.z + crz * 3.8);
    clkFace.rotation.y = -clkSp.heading;
    clkFace.translateZ(0.09);
    root.add(clkDrum, clkFace);
    disposables.push(clkDrum.geometry, clkFace.geometry);

    // Platform Lamp Posts + soft warm glow halo at night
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

      if (weather === 'night') {
        const spGlow = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: glowTex,
            color: '#ffd18a',
            transparent: true,
            opacity: 0.65,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        spGlow.position.set(sp.x + rx * 4.0, sp.y + 5.0, sp.z + rz * 4.0);
        spGlow.scale.set(4.5, 4.5, 1);
        root.add(spGlow);
        disposables.push(spGlow.material);
      }
    }

    const stCenterSp = route.spline.sampleAt(st.sCenter);
    const pLight = new THREE.PointLight('#ffcf86', weather === 'night' ? 22 : 2, 80, 1.45);
    pLight.position.set(
      stCenterSp.x + Math.cos(stCenterSp.heading) * 4.0,
      stCenterSp.y + 5.8,
      stCenterSp.z + Math.sin(stCenterSp.heading) * 4.0
    );
    root.add(pLight);
    platformLights.push(pLight);

    // Blue "H" Ideal Stop Board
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

    // Waiting Passengers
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

  // Hydraulic Buffer Stop at Terminus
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
    const bufHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: '#ff3838',
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    bufHalo.position.set(0, 1.75, 0.3);
    bufHalo.scale.set(2.4, 2.4, 1);
    bufGroup.add(beam, legL, legR, lamp, bufHalo);
    bufGroup.position.set(bSp.x, bSp.y, bSp.z);
    bufGroup.rotation.y = -bSp.heading;
    root.add(bufGroup);
    disposables.push(beamMat, redGlow, beam.geometry, legL.geometry, lamp.geometry, bufHalo.material);
  }

  // =========================================================================
  // 8. TRACKSIDE SIGNALS (WITH LONG-RANGE GLOW HALOS), BOARDS & CROSSINGS
  // =========================================================================
  const signalHoodMat = new THREE.MeshStandardMaterial({ color: '#181c21', roughness: 0.55, metalness: 0.3 });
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
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 1.4, 0.22),
      new THREE.MeshStandardMaterial({ color: '#d93829', roughness: 0.5 })
    );
    plate.position.set(0, 2.3, 0.04);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.72, 0.38), signalHoodMat);
    head.position.set(0, 4.75, 0.08);

    const greenMat = new THREE.MeshBasicMaterial({ color: '#163020' });
    const amberMat = new THREE.MeshBasicMaterial({ color: '#332510' });
    const redMat = new THREE.MeshBasicMaterial({ color: '#381212' });
    const lensGeo = new THREE.CircleGeometry(0.16, 12);

    const gLens = new THREE.Mesh(lensGeo, greenMat);
    gLens.position.set(0, 5.22, 0.28);
    const aLens = new THREE.Mesh(lensGeo, amberMat);
    aLens.position.set(0, 4.75, 0.28);
    const rLens = new THREE.Mesh(lensGeo, redMat);
    rLens.position.set(0, 4.28, 0.28);

    // High-visibility luminous optical halo sprite visible from 400+ meters down the track!
    const glowMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: '#3cff7e',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const glowSprite = new THREE.Sprite(glowMat);
    glowSprite.position.set(0, 5.22, 0.36);
    glowSprite.scale.set(2.2, 2.2, 1);

    sigGroup.add(pole, plate, head, gLens, aLens, rLens, glowSprite);
    root.add(sigGroup);
    disposables.push(pole.geometry, plate.geometry, head.geometry, lensGeo, greenMat, amberMat, redMat, glowMat);

    signals.set(sig.id, { id: sig.id, greenMat, amberMat, redMat, glowSprite, glowMat });
  }

  for (let i = 0; i < route.speedZones.length; i++) {
    const z = route.speedZones[i];
    if (z.sStart > 100) {
      placeTrackBoard(route, z.sStart, createSpeedBoardTexture(z.limitKmh, false), 2.35, 2.5, steelMat, root, disposables);
    }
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

  // Animated Level Crossings with luminous flashing red halos
  const roadMat = new THREE.MeshStandardMaterial({ color: '#2b2f35', roughness: 0.85 });
  const barrierRedMat = new THREE.MeshStandardMaterial({ color: '#d93226', roughness: 0.4 });
  const barrierWhiteMat = new THREE.MeshStandardMaterial({ color: '#f2f4f7', roughness: 0.4 });
  disposables.push(roadMat, barrierRedMat, barrierWhiteMat);

  for (const lc of route.levelCrossings) {
    const sp = route.spline.sampleAt(lc.s);
    const lcGroup = new THREE.Group();
    lcGroup.position.set(sp.x, sp.y + 0.04, sp.z);
    lcGroup.rotation.y = -sp.heading + lc.roadAngleRad;

    const road = new THREE.Mesh(new THREE.BoxGeometry(58, 0.14, 6.4), roadMat);
    road.position.set(-2.0, -0.02, 0);
    lcGroup.add(road);
    disposables.push(road.geometry);

    const lampLeftMat = new THREE.MeshBasicMaterial({ color: '#401010' });
    const lampRightMat = new THREE.MeshBasicMaterial({ color: '#401010' });
    const glowLeftMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: '#ff2e2e',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const glowRightMat = glowLeftMat.clone();
    disposables.push(lampLeftMat, lampRightMat, glowLeftMat, glowRightMat);

    const barriers: THREE.Object3D[] = [];
    for (const side of [-1, 1]) {
      const bx = side > 0 ? 4.4 : -8.4;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.8, 0.32), steelMat);
      post.position.set(bx, 1.4, side * 3.8);
      lcGroup.add(post);

      const l1 = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), lampLeftMat);
      l1.position.set(bx, 2.6, side * 3.8 + 0.25);
      const l2 = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), lampRightMat);
      l2.position.set(bx + 0.45, 2.6, side * 3.8 + 0.25);

      const gl1 = new THREE.Sprite(glowLeftMat);
      gl1.position.set(bx, 2.6, side * 3.8 + 0.35);
      gl1.scale.set(2.2, 2.2, 1);
      const gl2 = new THREE.Sprite(glowRightMat);
      gl2.position.set(bx + 0.45, 2.6, side * 3.8 + 0.35);
      gl2.scale.set(2.2, 2.2, 1);

      lcGroup.add(l1, l2, gl1, gl2);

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
      glowLeftMat,
      glowRightMat,
      currentAngle: 1.35,
    });
  }

  // =========================================================================
  // 9. ALPHA-CUTOUT BOTANICAL CONIFER FORESTS, TRACKSIDE GRASS, BOULDERS & ARCHITECTURE
  // =========================================================================
  const spruceTex = createFoliageCardTexture('spruce', isSnow);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#422d1d', roughness: 0.96 });
  const spruceMat = new THREE.MeshStandardMaterial({
    map: spruceTex,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    roughness: 0.88,
  });

  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 3.6, 5);
  const spruceGeo = createCrossedCardGeo(5.6, 11.4, 4, 1.35, false);
  disposables.push(spruceTex, trunkMat, spruceMat, trunkGeo, spruceGeo);

  const treeTrunks: THREE.Matrix4[] = [];
  const treeCanopies: THREE.Matrix4[] = [];
  const treeShade: THREE.Color[] = [];

  for (let i = 0; i < 1650; i++) {
    const s = hash2(i * 1.3, 4.7) * (route.spline.totalLength - 80) + 40;
    const sp = route.spline.sampleAt(s);
    const { kind } = route.getStructureAt(s);
    if (kind === 'tunnel' && hash2(i, 9.9) > 0.35) continue;

    const side = hash2(i, 2.3) > 0.5 ? 1 : -1;
    const minDist = side > 0 ? 13 : 17;
    const lat = side * (minDist + Math.pow(hash2(i, 8.1), 1.45) * 185);

    let nearStation = false;
    for (const st of route.stations) {
      if (s > st.sStart - 25 && s < st.sEnd + 25 && Math.abs(lat) < 28) {
        nearStation = true;
        break;
      }
    }
    if (nearStation) continue;
    if (s > 10350 && lat > 14 && !isJapan) continue;
    if (isJapan && side < 0 && s > 4800 && s < 10000) continue;

    const rx = Math.cos(sp.heading);
    const rz = Math.sin(sp.heading);
    const wx = sp.x + rx * lat;
    const wz = sp.z + rz * lat;
    const wy = evalTerrainHeight(s, lat, wx, wz, sp.y);
    const elevASL = wy + route.spline.baseElevationASL;
    if (elevASL > 625) continue;

    const scale = 0.76 + hash2(i, 5.5) * 0.94;
    const rotY = hash2(i, 6.2) * Math.PI * 2;

    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(scale, scale, scale);

    dummy.position.set(wx, wy + 1.5 * scale, wz);
    dummy.updateMatrix();
    treeTrunks.push(dummy.matrix.clone());

    dummy.position.set(wx, wy, wz);
    dummy.updateMatrix();
    treeCanopies.push(dummy.matrix.clone());

    const shade = 0.78 + hash2(i, 11.3) * 0.34;
    const warm = 0.96 + hash2(i, 14.1) * 0.1;
    treeShade.push(new THREE.Color(shade * warm, shade, shade * 0.96));
  }

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeTrunks.length);
  const spruceInst = new THREE.InstancedMesh(spruceGeo, spruceMat, treeCanopies.length);
  for (let i = 0; i < treeTrunks.length; i++) {
    trunkInst.setMatrixAt(i, treeTrunks[i]);
    spruceInst.setMatrixAt(i, treeCanopies[i]);
    spruceInst.setColorAt(i, treeShade[i]);
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  spruceInst.instanceMatrix.needsUpdate = true;
  if (spruceInst.instanceColor) spruceInst.instanceColor.needsUpdate = true;
  root.add(trunkInst, spruceInst);

  // Trackside Wild Meadow Grass & Embankment Vegetation Tufts (intense ground-speed parallax!)
  const grassTex = createFoliageCardTexture('grass', isSnow);
  const grassGeo = createCrossedCardGeo(1.7, 1.05, 2, -0.05, false);
  const grassMat = new THREE.MeshStandardMaterial({
    map: grassTex,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.92,
  });
  disposables.push(grassTex, grassGeo, grassMat);

  const grassMats: THREE.Matrix4[] = [];
  const grassColors: THREE.Color[] = [];
  for (let i = 0; i < 1650; i++) {
    const s = hash2(i * 1.7, 19.3) * (route.spline.totalLength - 120) + 60;
    const { kind } = route.getStructureAt(s);
    if (kind !== 'none') continue;
    let inStation = false;
    for (const st of route.stations) {
      if (s > st.sStart - 30 && s < st.sEnd + 30) {
        inStation = true;
        break;
      }
    }
    if (inStation) continue;
    const side = hash2(i, 5.1) > 0.5 ? 1 : -1;
    if (!isJapan && s > 10300 && side > 0) continue;
    if (isJapan && side < 0 && s > 4800 && s < 10000) continue;
    const lat = side > 0 ? 4.4 + Math.pow(hash2(i, 7.7), 1.4) * 16 : -7.6 - Math.pow(hash2(i, 7.7), 1.4) * 16;
    const sp = route.spline.sampleAt(s);
    const rx = Math.cos(sp.heading);
    const rz = Math.sin(sp.heading);
    const wx = sp.x + rx * lat;
    const wz = sp.z + rz * lat;
    const wy = evalTerrainHeight(s, lat, wx, wz, sp.y);
    if (wy + route.spline.baseElevationASL > 590) continue;

    const sc = 0.72 + hash2(i, 12.1) * 0.85;
    dummy.position.set(wx, wy, wz);
    dummy.rotation.set(0, hash2(i, 3.8) * Math.PI * 2, 0);
    dummy.scale.set(sc, sc * (0.8 + hash2(i, 8.9) * 0.5), sc);
    dummy.updateMatrix();
    grassMats.push(dummy.matrix.clone());

    const gShade = 0.78 + hash2(i, 6.4) * 0.34;
    grassColors.push(new THREE.Color(gShade, gShade * (0.96 + hash2(i, 2.2) * 0.08), gShade * 0.92));
  }
  if (grassMats.length > 0) {
    const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, grassMats.length);
    for (let i = 0; i < grassMats.length; i++) {
      grassInst.setMatrixAt(i, grassMats[i]);
      grassInst.setColorAt(i, grassColors[i]);
    }
    grassInst.instanceMatrix.needsUpdate = true;
    if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
    root.add(grassInst);
  }

  // Instanced Granite Alpine Boulders along rock cuts & valley banks
  const boulderGeo = new THREE.DodecahedronGeometry(1.0, 1);
  const bPos = boulderGeo.getAttribute('position');
  for (let i = 0; i < bPos.count; i++) {
    const n = 0.8 + hash2(i, 2.9) * 0.36;
    bPos.setXYZ(i, bPos.getX(i) * n, bPos.getY(i) * n * 0.72, bPos.getZ(i) * n);
  }
  boulderGeo.computeVertexNormals();
  const boulderMat = new THREE.MeshStandardMaterial({
    color: isSnow ? '#8b96a3' : '#6c7075',
    bumpMap: terrainDetail.bumpMap,
    bumpScale: 0.3,
    roughness: isWet ? 0.52 : 0.9,
  });
  disposables.push(boulderGeo, boulderMat);

  const boulderMats: THREE.Matrix4[] = [];
  for (let i = 0; i < 360; i++) {
    const s = hash2(i * 2.1, 13.4) * (route.spline.totalLength - 200) + 100;
    const sp = route.spline.sampleAt(s);
    const side = i % 2 === 0 ? 1 : -1;
    const lat = side * (9.5 + hash2(i, 4.1) * 48);
    if (!isJapan && s > 10350 && lat > 12) continue;
    const rx = Math.cos(sp.heading);
    const rz = Math.sin(sp.heading);
    const wx = sp.x + rx * lat;
    const wz = sp.z + rz * lat;
    const wy = evalTerrainHeight(s, lat, wx, wz, sp.y);
    const sx = 1.0 + hash2(i, 8.8) * 2.8;
    const sy = 0.7 + hash2(i, 6.4) * 1.9;
    const sz = 1.0 + hash2(i, 3.2) * 2.4;
    dummy.position.set(wx, wy + sy * 0.28, wz);
    dummy.rotation.set(hash2(i, 1.2), hash2(i, 2.3) * 6, hash2(i, 3.4));
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    boulderMats.push(dummy.matrix.clone());
  }
  const boulderInst = new THREE.InstancedMesh(boulderGeo, boulderMat, boulderMats.length);
  boulderMats.forEach((m, i) => boulderInst.setMatrixAt(i, m));
  boulderInst.instanceMatrix.needsUpdate = true;
  root.add(boulderInst);

  if (isJapan) {
    // 1. Delicate Lacy Alpha-Cutout Pink Sakura Cherry Blossom Groves along Japanese hills & stations!
    const sakuraTex = createFoliageCardTexture('sakura', isSnow);
    const sakuraGeo = createCrossedCardGeo(6.4, 5.6, 3, 1.45, true);
    const sakuraMat = new THREE.MeshStandardMaterial({
      map: sakuraTex,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.84,
      emissive: new THREE.Color('#3b1624'),
      emissiveIntensity: weather === 'night' ? 0.0 : 0.14,
    });
    const sakTrunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 3.2, 5);
    disposables.push(sakuraTex, sakuraGeo, sakuraMat, sakTrunkGeo);

    const sakTrunks: THREE.Matrix4[] = [];
    const sakCrowns: THREE.Matrix4[] = [];
    const sakColors: THREE.Color[] = [];
    for (let i = 0; i < 560; i++) {
      const s = hash2(i * 1.9, 6.3) * (route.spline.totalLength - 300) + 150;
      const sp = route.spline.sampleAt(s);
      const { kind } = route.getStructureAt(s);
      if (kind === 'tunnel') continue;
      const side = hash2(i, 3.7) > 0.5 ? 1 : -1;
      if (side < 0 && s > 4800 && s < 10000) continue; // Sagami ocean bay
      const lat = side * (14 + Math.pow(hash2(i, 9.2), 1.35) * 145);
      const rx = Math.cos(sp.heading);
      const rz = Math.sin(sp.heading);
      const wx = sp.x + rx * lat;
      const wz = sp.z + rz * lat;
      const wy = evalTerrainHeight(s, lat, wx, wz, sp.y);
      const sc = 0.8 + hash2(i, 4.9) * 0.82;

      dummy.rotation.set(0, hash2(i, 1.5) * Math.PI * 2, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.position.set(wx, wy + 1.45 * sc, wz);
      dummy.updateMatrix();
      sakTrunks.push(dummy.matrix.clone());

      dummy.position.set(wx, wy, wz);
      dummy.updateMatrix();
      sakCrowns.push(dummy.matrix.clone());
      const pinkTint = 0.9 + hash2(i, 8.3) * 0.16;
      sakColors.push(new THREE.Color(pinkTint, pinkTint * 0.95, pinkTint * 0.98));
    }
    const sakTrunkInst = new THREE.InstancedMesh(sakTrunkGeo, trunkMat, sakTrunks.length);
    const sakCrownInst = new THREE.InstancedMesh(sakuraGeo, sakuraMat, sakCrowns.length);
    for (let i = 0; i < sakTrunks.length; i++) {
      sakTrunkInst.setMatrixAt(i, sakTrunks[i]);
      sakCrownInst.setMatrixAt(i, sakCrowns[i]);
      sakCrownInst.setColorAt(i, sakColors[i]);
    }
    sakTrunkInst.instanceMatrix.needsUpdate = true;
    sakCrownInst.instanceMatrix.needsUpdate = true;
    if (sakCrownInst.instanceColor) sakCrownInst.instanceColor.needsUpdate = true;
    root.add(sakTrunkInst, sakCrownInst);

    // 2. Modern Japanese Mid-Rise Urban Skyline (512x1024 PBR Normal/Roughness Facades + Rooftop Penthouses)
    const jpTex = createJapaneseBuildingTexture();
    const jpMat = new THREE.MeshStandardMaterial({
      map: jpTex.map,
      normalMap: jpTex.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: jpTex.roughnessMap,
      emissiveMap: jpTex.emissiveMap,
      emissive: new THREE.Color('#ffdfb0'),
      emissiveIntensity: weather === 'night' ? 1.9 : 0.14,
      roughness: isWet ? 0.68 : 1.0,
      metalness: 0.14,
    });
    nightEmissiveMaterials.push(jpMat);
    const bldgGeo = new THREE.BoxGeometry(10, 18, 10);
    const bldgBaseGeo = new THREE.BoxGeometry(10.2, 14, 10.2);
    const bldgRoofGeo = new THREE.BoxGeometry(6.8, 2.4, 6.2);
    const bldgBaseMat = new THREE.MeshStandardMaterial({
      color: '#6e7680',
      roughness: isWet ? 0.55 : 0.9,
    });
    const bldgRoofMat = new THREE.MeshStandardMaterial({
      color: '#3e4650',
      roughness: 0.72,
      metalness: 0.35,
    });
    disposables.push(
      jpTex.map,
      jpTex.normalMap,
      jpTex.roughnessMap,
      jpTex.emissiveMap,
      jpMat,
      bldgGeo,
      bldgBaseGeo,
      bldgRoofGeo,
      bldgBaseMat,
      bldgRoofMat
    );

    const jpZones = [
      { sCenter: 550, span: 1600, count: 44 },
      { sCenter: 7750, span: 1400, count: 32 },
      { sCenter: 16150, span: 1500, count: 30 },
      { sCenter: 23100, span: 1800, count: 46 },
    ];
    const jpPalette = ['#e6e9ed', '#dcd6cc', '#ced7e0', '#d8d2cb', '#c6cdd6'];
    const jpMats: THREE.Matrix4[] = [];
    const jpBaseMats: THREE.Matrix4[] = [];
    const jpRoofMats: THREE.Matrix4[] = [];
    const jpColors: THREE.Color[] = [];
    for (const jz of jpZones) {
      for (let i = 0; i < jz.count; i++) {
        const s = Math.max(80, Math.min(route.spline.totalLength - 80, jz.sCenter + (hash2(i, jz.sCenter) - 0.5) * jz.span));
        const sp = route.spline.sampleAt(s);
        const side = i % 2 === 0 ? 1 : -1;
        if (side < 0 && s > 6000 && s < 9500) continue;
        const lat = side * (26 + hash2(jz.sCenter, i * 2.4) * 140);
        const rx = Math.cos(sp.heading);
        const rz = Math.sin(sp.heading);
        const wx = sp.x + rx * lat;
        const wz = sp.z + rz * lat;
        const wy = evalTerrainHeight(s, lat, wx, wz, sp.y);
        const sx = 0.8 + hash2(i, 3.1) * 1.1;
        const sy = 0.55 + hash2(i, 5.7) * 1.75;
        const sz = 0.8 + hash2(i, 7.9) * 1.1;

        dummy.position.set(wx, wy - 6.8, wz);
        dummy.rotation.set(0, -sp.heading, 0);
        dummy.scale.set(sx, 1, sz);
        dummy.updateMatrix();
        jpBaseMats.push(dummy.matrix.clone());

        dummy.position.set(wx, wy + 7.0 * sy, wz);
        dummy.rotation.set(0, -sp.heading, 0);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        jpMats.push(dummy.matrix.clone());

        // Rooftop mechanical penthouse / elevator machine room
        dummy.position.set(wx, wy + 16.0 * sy + 1.1, wz);
        dummy.rotation.set(0, -sp.heading, 0);
        dummy.scale.set(sx * 0.72, 1.0, sz * 0.72);
        dummy.updateMatrix();
        jpRoofMats.push(dummy.matrix.clone());

        jpColors.push(new THREE.Color(jpPalette[(i + Math.floor(jz.sCenter)) % jpPalette.length]));
      }
    }
    const jpBaseInst = new THREE.InstancedMesh(bldgBaseGeo, bldgBaseMat, jpBaseMats.length);
    const jpInst = new THREE.InstancedMesh(bldgGeo, jpMat, jpMats.length);
    const jpRoofInst = new THREE.InstancedMesh(bldgRoofGeo, bldgRoofMat, jpRoofMats.length);
    jpBaseMats.forEach((m, i) => jpBaseInst.setMatrixAt(i, m));
    jpMats.forEach((m, i) => {
      jpInst.setMatrixAt(i, m);
      jpInst.setColorAt(i, jpColors[i]);
    });
    jpRoofMats.forEach((m, i) => jpRoofInst.setMatrixAt(i, m));
    jpBaseInst.instanceMatrix.needsUpdate = true;
    jpInst.instanceMatrix.needsUpdate = true;
    jpRoofInst.instanceMatrix.needsUpdate = true;
    if (jpInst.instanceColor) jpInst.instanceColor.needsUpdate = true;
    root.add(jpBaseInst, jpInst, jpRoofInst);

    // 3. Vermilion Shinto Torii Gates overlooking scenic stretches along the Tokaido corridor!
    const toriiMat = new THREE.MeshStandardMaterial({ color: '#d4291e', roughness: 0.48 });
    const toriiCapMat = new THREE.MeshStandardMaterial({ color: '#1b1f24', roughness: 0.5 });
    disposables.push(toriiMat, toriiCapMat);
    for (const tSpec of [
      { s: 3200, lat: 36 },
      { s: 9600, lat: 42 },
      { s: 15100, lat: 38 },
      { s: 17300, lat: -40 },
      { s: 20400, lat: 36 },
    ]) {
      const sp = route.spline.sampleAt(tSpec.s);
      const rx = Math.cos(sp.heading);
      const rz = Math.sin(sp.heading);
      const wx = sp.x + rx * tSpec.lat;
      const wz = sp.z + rz * tSpec.lat;
      const wy = evalTerrainHeight(tSpec.s, tSpec.lat, wx, wz, sp.y);

      const tg = new THREE.Group();
      tg.position.set(wx, wy, wz);
      tg.rotation.y = -sp.heading + Math.PI * 0.5;
      const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 7.5, 8), toriiMat);
      pL.position.set(-2.6, 3.6, 0);
      const pR = pL.clone();
      pR.position.x = 2.6;
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.65, 0.72), toriiMat);
      lintel.position.set(0, 7.3, 0);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(9.1, 0.28, 0.85), toriiCapMat);
      cap.position.set(0, 7.72, 0);
      const tie = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.42, 0.42), toriiMat);
      tie.position.set(0, 5.75, 0);
      tg.add(pL, pR, lintel, cap, tie);
      root.add(tg);
      disposables.push(pL.geometry, lintel.geometry, cap.geometry, tie.geometry);
    }
  } else {
    // Authentic Textured Swiss Alpine Chalets with Overhanging Gable Roofs & Stone Foundations
    const chaletWallMat = new THREE.MeshStandardMaterial({
      map: chaletTex.map,
      bumpMap: chaletTex.bumpMap,
      bumpScale: 0.14,
      emissiveMap: chaletTex.emissiveMap,
      emissive: new THREE.Color('#ffbe63'),
      emissiveIntensity: weather === 'night' ? 1.8 : 0.14,
      roughness: 0.84,
    });
    const chaletBaseMat = new THREE.MeshStandardMaterial({
      map: stoneTex.map,
      normalMap: stoneTex.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      color: '#8f9399',
      roughness: isWet ? 0.52 : 0.92,
    });
    const chaletRoofMat = new THREE.MeshStandardMaterial({
      map: chaletRoofTex,
      roughness: isWet ? 0.42 : 0.78,
    });
    nightEmissiveMaterials.push(chaletWallMat);

    const wallGeo = new THREE.BoxGeometry(7.2, 5.2, 6.6);
    const baseGeo = new THREE.BoxGeometry(7.35, 7.8, 6.75);
    const roofGeo = createGableRoofGeo(9.2, 2.8, 8.2);
    disposables.push(chaletWallMat, chaletBaseMat, chaletRoofMat, wallGeo, baseGeo, roofGeo);

    const villageZones = [
      { sCenter: 320, span: 480, count: 20 },
      { sCenter: 2050, span: 460, count: 16 },
      { sCenter: 6820, span: 280, count: 8 },
      { sCenter: 10650, span: 550, count: 18 },
    ];
    const chaletWallMats: THREE.Matrix4[] = [];
    const chaletBaseMats: THREE.Matrix4[] = [];
    const chaletRoofMats: THREE.Matrix4[] = [];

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
        const sc = 0.78 + hash2(i, 7.7) * 0.44;
        const ry = -sp.heading + (hash2(i, 3.1) - 0.5) * 0.5;

        dummy.position.set(wx, wy - 3.6 * sc, wz);
        dummy.rotation.set(0, ry, 0);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        chaletBaseMats.push(dummy.matrix.clone());

        dummy.position.set(wx, wy + 2.55 * sc, wz);
        dummy.updateMatrix();
        chaletWallMats.push(dummy.matrix.clone());

        dummy.position.set(wx, wy + 5.1 * sc, wz);
        dummy.updateMatrix();
        chaletRoofMats.push(dummy.matrix.clone());
      }
    }

    const baseInst = new THREE.InstancedMesh(baseGeo, chaletBaseMat, chaletBaseMats.length);
    const wallInst = new THREE.InstancedMesh(wallGeo, chaletWallMat, chaletWallMats.length);
    const roofInst = new THREE.InstancedMesh(roofGeo, chaletRoofMat, chaletRoofMats.length);
    for (let i = 0; i < chaletWallMats.length; i++) {
      baseInst.setMatrixAt(i, chaletBaseMats[i]);
      wallInst.setMatrixAt(i, chaletWallMats[i]);
      roofInst.setMatrixAt(i, chaletRoofMats[i]);
    }
    baseInst.instanceMatrix.needsUpdate = true;
    wallInst.instanceMatrix.needsUpdate = true;
    roofInst.instanceMatrix.needsUpdate = true;
    root.add(baseInst, wallInst, roofInst);
  }

  // =========================================================================
  // DYNAMIC UPDATE LOOP (SIGNALS + HALOS, CROSSINGS, ANIMATED WATER, NIGHT GLOW)
  // =========================================================================
  const updateDynamic = (
    playerS: number,
    aspects: Record<string, SignalAspect>,
    isNight: boolean,
    elapsedSec: number,
    dt: number,
    sunDir?: THREE.Vector3
  ): void => {
    // 1. Live signal lens aspects + glowing optical halo position & color
    const haloScale = isNight ? 3.2 : 2.1;
    for (const [id, vis] of signals.entries()) {
      const asp = aspects[id] ?? 'green';
      vis.greenMat.color.set(asp === 'green' ? '#3cff7e' : '#12291c');
      vis.amberMat.color.set(asp === 'amber' ? '#ffbe2e' : '#2e220e');
      vis.redMat.color.set(asp === 'red' ? '#ff3333' : '#2e1010');

      vis.glowMat.color.set(asp === 'red' ? '#ff3333' : asp === 'amber' ? '#ffbe2e' : '#3cff7e');
      vis.glowMat.opacity = isNight ? 0.95 : 0.72;
      vis.glowSprite.position.y = asp === 'green' ? 5.22 : asp === 'amber' ? 4.75 : 4.28;
      vis.glowSprite.scale.set(haloScale, haloScale, 1);
    }

    // 2. Animated level crossing gates & alternating glowing red lights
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
        lc.glowLeftMat.opacity = blink ? 0.9 : 0;
        lc.glowRightMat.opacity = !blink ? 0.9 : 0;
      } else {
        lc.lampLeftMat.color.set('#3a0e0e');
        lc.lampRightMat.color.set('#3a0e0e');
        lc.glowLeftMat.opacity = 0;
        lc.glowRightMat.opacity = 0;
      }
    }

    // 3. Nighttime warm emissive glow on chalets & platform lamps
    const glowTarget = isNight ? 1.85 : 0.22;
    for (const mat of nightEmissiveMaterials) {
      mat.emissiveIntensity = glowTarget;
    }

    // 4. Animate GLSL Alpine Water ripples & sun specular direction
    for (const wm of waterMaterials) {
      wm.uniforms.uTime.value = elapsedSec;
      if (sunDir) {
        (wm.uniforms.uSunDir.value as THREE.Vector3).copy(sunDir);
      }
    }
  };

  return {
    root,
    signals,
    crossings,
    nightEmissiveMaterials,
    platformLights,
    waterMaterials,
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
  const deckProfile = [
    { lat: -6.8, up: -1.4, u: 0 },
    { lat: -6.8, up: -0.22, u: 0.2 },
    { lat: 2.6, up: -0.22, u: 0.8 },
    { lat: 2.6, up: -1.4, u: 1.0 },
  ];
  const deckGeo = buildExtrudedRibbon(route, sStart, sEnd, 8, deckProfile, 0.1, 0, false);
  root.add(new THREE.Mesh(deckGeo, steelMat));
  disposables.push(deckGeo);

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

    if (bayIdx % 3 === 1 && s > sStart + 15 && s < sEnd - 15) {
      const pier = new THREE.Mesh(pierGeo, concreteMat);
      pier.position.set(sp.x + rx * -2.1, sp.y - (drop + 8) * 0.5 - 1.2, sp.z + rz * -2.1);
      pier.rotation.y = -sp.heading;
      root.add(pier);
    }
    bayIdx++;
  }
}

/**
 * Landwasser-style curved masonry stone viaduct with TRUE sculpted semicircular stone arches!
 */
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
  const deckProfile = [
    { lat: -7.2, up: -2.4, u: 0 },
    { lat: -7.2, up: 1.05, u: 0.18 },
    { lat: -6.55, up: 1.05, u: 0.22 },
    { lat: -6.55, up: -0.28, u: 0.3 },
    { lat: 2.35, up: -0.28, u: 0.7 },
    { lat: 2.35, up: 1.05, u: 0.78 },
    { lat: 3.0, up: 1.05, u: 0.82 },
    { lat: 3.0, up: -2.4, u: 1.0 },
  ];
  const deckGeo = buildExtrudedRibbon(route, sStart, sEnd, 7, deckProfile, 1 / 12, 0, false);
  const deckMesh = new THREE.Mesh(deckGeo, stoneMat);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  root.add(deckMesh);
  disposables.push(deckGeo);

  const pierSpacing = 32;
  const pierGeo = new THREE.BoxGeometry(10.0, drop + 12, 4.4);

  // Build TRUE semicircular arched masonry spandrel span (ExtrudeGeometry along local X width = 9.6m!)
  const spanClear = pierSpacing - 3.8;
  const archR = spanClear * 0.5;
  const spandrelH = archR + 2.4;
  const archShape = new THREE.Shape();
  archShape.moveTo(-archR, -spandrelH);
  archShape.lineTo(-archR, 0);
  archShape.lineTo(archR, 0);
  archShape.lineTo(archR, -spandrelH);
  // Semicircular vault underside arc
  archShape.absarc(0, -spandrelH, archR, 0, Math.PI, false);
  archShape.closePath();

  const archGeo = new THREE.ExtrudeGeometry(archShape, {
    depth: 9.6,
    bevelEnabled: false,
    curveSegments: 14,
  });
  // Center extrusion depth along local X (width across tracks) & span along local Z (along track)
  archGeo.translate(0, 0, -4.8);
  archGeo.rotateY(Math.PI / 2);
  disposables.push(pierGeo, archGeo);

  for (let s = sStart + 16; s <= sEnd - 12; s += pierSpacing) {
    const sp = route.spline.sampleAt(s);
    const rx = Math.cos(sp.heading);
    const rz = Math.sin(sp.heading);

    const pier = new THREE.Mesh(pierGeo, stoneMat);
    pier.position.set(sp.x + rx * -2.1, sp.y - (drop + 12) * 0.5 - 2.2, sp.z + rz * -2.1);
    pier.rotation.y = -sp.heading;
    pier.castShadow = true;
    root.add(pier);

    if (s + pierSpacing <= sEnd) {
      const midSp = route.spline.sampleAt(s + pierSpacing * 0.5);
      const mrx = Math.cos(midSp.heading);
      const mrz = Math.sin(midSp.heading);
      const archMesh = new THREE.Mesh(archGeo, stoneMat);
      archMesh.position.set(midSp.x + mrx * -2.1, midSp.y - 1.2, midSp.z + mrz * -2.1);
      archMesh.rotation.y = -midSp.heading;
      archMesh.castShadow = true;
      root.add(archMesh);
    }
  }

  for (const rLat of [-6.88, 2.68]) {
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
  const shedProfile = [
    { lat: -7.1, up: 5.9, u: 0 },
    { lat: 3.1, up: 7.4, u: 0.6 },
    { lat: 3.1, up: -0.5, u: 1.0 },
  ];
  const shedGeo = buildExtrudedRibbon(route, sStart, sEnd, 8, shedProfile, 0.08, 0, false);
  root.add(new THREE.Mesh(shedGeo, concreteMat));
  disposables.push(shedGeo);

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
  glowTex: THREE.Texture,
  root: THREE.Group,
  disposables: Array<{ dispose(): void }>
): void {
  const archPts: Array<{ lat: number; up: number; u: number }> = [];
  const segs = 12;
  const centerLat = -2.1;
  const rxArch = 5.95;
  const ryArch = 5.4;
  const springY = 2.0;

  archPts.push({ lat: centerLat - rxArch, up: -0.5, u: 0 });
  for (let i = 0; i <= segs; i++) {
    const ang = Math.PI - (i / segs) * Math.PI;
    archPts.push({
      lat: centerLat + Math.cos(ang) * rxArch,
      up: springY + Math.sin(ang) * ryArch,
      u: (i + 1) / (segs + 2),
    });
  }
  archPts.push({ lat: centerLat + rxArch, up: -0.5, u: 1 });

  const boreGeo = buildExtrudedRibbon(route, sStart, sEnd, 14, archPts, 1 / 12, 0, false);
  root.add(new THREE.Mesh(boreGeo, tunnelMat));
  disposables.push(boreGeo);

  for (const portalS of [sStart, sEnd]) {
    const sp = route.spline.sampleAt(portalS);
    const pGroup = new THREE.Group();
    pGroup.position.set(sp.x, sp.y, sp.z);
    pGroup.rotation.y = -sp.heading;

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

  const safetyLampMat = new THREE.MeshBasicMaterial({ color: '#ffad42' });
  const lampGeo = new THREE.BoxGeometry(0.18, 0.22, 0.85);
  const tunnelHaloMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: '#ffaa3b',
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(safetyLampMat, lampGeo, tunnelHaloMat);

  const lampMatrices: THREE.Matrix4[] = [];
  for (let s = sStart + 30; s < sEnd - 25; s += 54) {
    const sp = route.spline.sampleAt(s);
    const rx = Math.cos(sp.heading);
    const rz = Math.sin(sp.heading);
    for (const sideLat of [-7.7, 3.5]) {
      const lx = sp.x + rx * sideLat;
      const ly = sp.y + 3.4;
      const lz = sp.z + rz * sideLat;
      lampMatrices.push(
        sampleToMatrix4(lx, ly, lz, rx, 0, rz, 0, 1, 0, sp.tx, 0, sp.tz, new THREE.Matrix4())
      );
      const halo = new THREE.Sprite(tunnelHaloMat);
      halo.position.set(lx, ly, lz);
      halo.scale.set(2.8, 2.8, 1);
      root.add(halo);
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

  const woodMat = new THREE.MeshStandardMaterial({ color: '#6b4930', roughness: 0.86 });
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
