import * as THREE from 'three';
import type { TrainModelDef } from '../types.ts';
import type { RouteData } from '../core/route.ts';
import { CONSIST_SPEC } from '../core/physics.ts';
import { ALPINE_TRAIN } from '../core/trains.ts';
import {
  createCoachLiveryTexture,
  createLightGlowSpriteTexture,
  createLocoSideTexture,
  createShinkansenCoachTexture,
  createShinkansenNoseTexture,
} from './textures.ts';
import { sampleToMatrix4 } from './worldBuilder.ts';

export interface ArticulatedTrain {
  root: THREE.Group;
  cars: THREE.Group[];
  headlightSpotL: THREE.SpotLight;
  headlightSpotR: THREE.SpotLight;
  headlightTarget: THREE.Object3D;
  headlightCones: THREE.Mesh[];
  headlightLensMat: THREE.MeshBasicMaterial;
  coachWindowMat: THREE.MeshStandardMaterial;
  setVisible(visible: boolean): void;
  updatePose(
    route: RouteData,
    noseS: number,
    lateralOffset: number,
    facingForward: boolean,
    headlightsMode: 0 | 1 | 2,
    nightOrTunnelGlow: number
  ): void;
  dispose(): void;
}

function alignCarOnSpline(
  car: THREE.Object3D,
  route: RouteData,
  centerS: number,
  bogieHalfSpan: number,
  lateralOffset: number,
  facingForward: boolean
): void {
  const sFront = facingForward ? centerS + bogieHalfSpan : centerS - bogieHalfSpan;
  const sRear = facingForward ? centerS - bogieHalfSpan : centerS + bogieHalfSpan;

  const pF = route.spline.sampleOffset(sFront, lateralOffset, 0.14);
  const pR = route.spline.sampleOffset(sRear, lateralOffset, 0.14);
  const mid = route.spline.sampleOffset(centerS, lateralOffset, 0.14);

  let tx = pF.x - pR.x;
  let ty = pF.y - pR.y;
  let tz = pF.z - pR.z;
  const tLen = Math.hypot(tx, ty, tz) || 1;
  tx /= tLen;
  ty /= tLen;
  tz /= tLen;

  const ux0 = mid.sample.ux;
  const uy0 = mid.sample.uy;
  const uz0 = mid.sample.uz;

  let rx = ty * uz0 - tz * uy0;
  let ry = tz * ux0 - tx * uz0;
  let rz = tx * uy0 - ty * ux0;
  const rLen = Math.hypot(rx, ry, rz) || 1;
  rx /= rLen;
  ry /= rLen;
  rz /= rLen;

  const ux = ry * tz - rz * ty;
  const uy = rz * tx - rx * tz;
  const uz = rx * ty - ry * tx;

  const cx = (pF.x + pR.x) * 0.5;
  const cy = (pF.y + pR.y) * 0.5;
  const cz = (pF.z + pR.z) * 0.5;

  const m = sampleToMatrix4(cx, cy, cz, rx, ry, rz, ux, uy, uz, tx, ty, tz);
  car.position.set(cx, cy, cz);
  car.quaternion.setFromRotationMatrix(m);
}

function createDetailedBogie(
  frameMat: THREE.Material,
  wheelMat: THREE.Material,
  wheelGeo: THREE.BufferGeometry,
  disposables: Array<{ dispose(): void }>
): THREE.Group {
  const g = new THREE.Group();
  const frameGeo = new THREE.BoxGeometry(2.26, 0.42, 3.25);
  const frame = new THREE.Mesh(frameGeo, frameMat);
  frame.position.y = 0.52;
  g.add(frame);
  disposables.push(frameGeo);

  for (const az of [-1.05, 1.05]) {
    for (const ax of [-0.74, 0.74]) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.position.set(ax, 0.46, az);
      g.add(wheel);
    }
  }
  return g;
}

// ============================================================================
// PARAMETRIC AEROSPACE-GRADE LOFTED 3D SHINKANSEN FUSELAGE & NOSE GENERATOR
// ============================================================================

interface ProfilePoint {
  hw: number; // Half-width (meters)
  y: number;  // Height above railhead (meters)
}

const SHINKANSEN_CTRL_STANDARD: Array<[number, number, number]> = [
  // [v, halfW, y] from bottom skirt (v=0) up rounded flank & cantrail to vaulted roof (v=1)
  [0.0, 1.38, 0.46],
  [0.12, 1.59, 0.86],
  [0.25, 1.66, 1.38],
  [0.44, 1.65, 2.04],
  [0.62, 1.58, 2.66],
  [0.75, 1.42, 3.12],
  [0.86, 1.04, 3.48],
  [0.94, 0.54, 3.67],
  [1.0, 0.0, 3.74],
];

function evalShinkansenProfile(v: number, style: TrainModelDef['noseStyle']): ProfilePoint {
  const vc = Math.max(0, Math.min(1, v));
  if (style === 'needle_500') {
    // Series 500: Famous circular aircraft-fuselage cross-section!
    const theta = -0.40 * Math.PI + vc * (0.90 * Math.PI);
    const hw = vc >= 0.999 ? 0 : Math.max(0, 1.62 * Math.cos(theta));
    const y = 2.05 + 1.62 * Math.sin(theta);
    return { hw, y };
  }

  const widthMult = style === 'sleek_e6' ? 0.93 : 1.0;
  const pts = SHINKANSEN_CTRL_STANDARD;
  let i = 0;
  while (i < pts.length - 2 && vc > pts[i + 1][0]) i++;
  const p0 = pts[Math.max(0, i - 1)];
  const p1 = pts[i];
  const p2 = pts[Math.min(pts.length - 1, i + 1)];
  const p3 = pts[Math.min(pts.length - 1, i + 2)];
  const span = Math.max(1e-5, p2[0] - p1[0]);
  const t = Math.max(0, Math.min(1, (vc - p1[0]) / span));
  const t2 = t * t;
  const t3 = t2 * t;

  // Catmull-Rom smooth interpolation for C1-continuous fuselage curvature
  const cr = (a: number, b: number, c: number, d: number) =>
    0.5 *
    (2 * b +
      (-a + c) * t +
      (2 * a - 5 * b + 4 * c - d) * t2 +
      (-a + 3 * b - 3 * c + d) * t3);

  const hw = vc >= 0.999 ? 0 : Math.max(0, cr(p0[1], p1[1], p2[1], p3[1]) * widthMult);
  const y = cr(p0[2], p1[2], p2[2], p3[2]);
  return { hw, y };
}

export function getShinkansenNoseLength(style: TrainModelDef['noseStyle']): number {
  switch (style) {
    case 'bullet_0':
      return 5.8;
    case 'needle_500':
      return 10.4;
    case 'duckbill_e5':
      return 10.2;
    case 'sleek_e6':
      return 9.0;
    case 'one_motion_e7':
      return 8.2;
    case 'aero_n700s':
    default:
      return 8.6;
  }
}

/**
 * Create a smooth lofted aerodynamic Shinkansen coach fuselage matching evalShinkansenProfile
 * vertex-for-vertex with the nose shell (zero box edges, curved tumblehome & vaulted roof).
 */
export function createLoftedCoachGeo(
  length: number,
  style: TrainModelDef['noseStyle'],
  uStart = 0,
  uEnd = 1
): THREE.BufferGeometry {
  const profSteps = 18;
  const zSteps = 2;
  const halfLen = length * 0.5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const emitSide = (sideSign: 1 | -1) => {
    const baseIdx = positions.length / 3;
    for (let iz = 0; iz <= zSteps; iz++) {
      const zFrac = iz / zSteps;
      const z = -halfLen + zFrac * length;
      // Keep side lettering readable left-to-right on BOTH flanks!
      const u = sideSign > 0
        ? uStart + zFrac * (uEnd - uStart)
        : uEnd - zFrac * (uEnd - uStart);
      for (let iv = 0; iv <= profSteps; iv++) {
        const v = iv / profSteps;
        const p = evalShinkansenProfile(v, style);
        positions.push(sideSign * p.hw, p.y, z);
        uvs.push(u, v);
      }
    }
    const stride = profSteps + 1;
    for (let iz = 0; iz < zSteps; iz++) {
      for (let iv = 0; iv < profSteps; iv++) {
        const a = baseIdx + iz * stride + iv;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        if (sideSign > 0) {
          indices.push(a, b, c, b, d, c);
        } else {
          indices.push(a, c, b, b, c, d);
        }
      }
    }
  };

  emitSide(1);
  emitSide(-1);

  // Flat aerodynamic underbody belly plate closing the bottom of the fuselage
  const bot = evalShinkansenProfile(0, style);
  const bBase = positions.length / 3;
  positions.push(
    -bot.hw, bot.y, -halfLen,
     bot.hw, bot.y, -halfLen,
    -bot.hw, bot.y,  halfLen,
     bot.hw, bot.y,  halfLen
  );
  uvs.push(0, 0.01, 0, 0.01, 1, 0.01, 1, 0.01);
  indices.push(bBase, bBase + 1, bBase + 2, bBase + 1, bBase + 3, bBase + 2);

  // Solid front & rear fuselage bulkhead end-caps so no hollow interior is ever visible around gangways
  const emitCap = (zCap: number, facePositiveZ: boolean) => {
    const centerIdx = positions.length / 3;
    positions.push(0, 2.0, zCap);
    uvs.push(0.02, 0.1);
    const ring: number[] = [];
    // Trace right bottom -> top -> left bottom around the cross-section
    for (let iv = 0; iv <= profSteps; iv++) {
      const p = evalShinkansenProfile(iv / profSteps, style);
      ring.push(positions.length / 3);
      positions.push(p.hw, p.y, zCap);
      uvs.push(0.02, iv / profSteps);
    }
    for (let iv = profSteps - 1; iv >= 0; iv--) {
      const p = evalShinkansenProfile(iv / profSteps, style);
      ring.push(positions.length / 3);
      positions.push(-p.hw, p.y, zCap);
      uvs.push(0.02, iv / profSteps);
    }
    for (let k = 0; k < ring.length; k++) {
      const n = (k + 1) % ring.length;
      if (facePositiveZ) indices.push(centerIdx, ring[k], ring[n]);
      else indices.push(centerIdx, ring[n], ring[k]);
    }
  };
  emitCap(-halfLen, false);
  emitCap(halfLen, true);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Create a smooth, continuous contoured inter-car gangway fairing (zero blocky dark gaps!).
 */
function createContouredGangwayGeo(length: number, style: TrainModelDef['noseStyle']): THREE.BufferGeometry {
  const profSteps = 14;
  const halfLen = length * 0.5;
  const scale = 0.965;
  const positions: number[] = [];
  const indices: number[] = [];

  const emitSide = (sideSign: 1 | -1) => {
    const baseIdx = positions.length / 3;
    for (let iz = 0; iz <= 1; iz++) {
      const z = iz === 0 ? -halfLen : halfLen;
      for (let iv = 0; iv <= profSteps; iv++) {
        const v = iv / profSteps;
        const p = evalShinkansenProfile(v, style);
        positions.push(sideSign * p.hw * scale, 0.48 + (p.y - 0.46) * scale, z);
      }
    }
    const stride = profSteps + 1;
    for (let iv = 0; iv < profSteps; iv++) {
      const a = baseIdx + iv;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      if (sideSign > 0) indices.push(a, b, c, b, d, c);
      else indices.push(a, c, b, b, c, d);
    }
  };
  emitSide(1);
  emitSide(-1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Exact parametric surface evaluator for all 6 sculpted Shinkansen noses (shared by lofted mesh,
 * flush cockpit canopy, headlight pods, and LED halos so zero parts ever float or clip!).
 */
function evalShinkansenNoseSurface(
  style: TrainModelDef['noseStyle'],
  t: number,
  v: number
): { hw: number; y: number } {
  const baseTop = evalShinkansenProfile(1, style).y;
  const baseBot = evalShinkansenProfile(0, style).y;
  const baseSpan = baseTop - baseBot;
  const base = evalShinkansenProfile(v, style);
  const yNorm = Math.max(0, Math.min(1, (base.y - baseBot) / baseSpan));

  let wScale = 1.0;
  let topY = baseTop;
  let botY = baseBot;
  let cheekSculpt = 0;

  if (style === 'bullet_0') {
    // 1964 Series 0: Classic DC-8 rounded half-ellipsoid bullet dome
    wScale = Math.pow(Math.max(0, 1 - Math.pow(t, 2.05)), 0.52);
    topY = 1.62 + (baseTop - 1.62) * Math.pow(Math.max(0, 1 - Math.pow(t, 1.95)), 0.56);
    botY = baseBot + 1.06 * Math.pow(t, 2.6);
  } else if (style === 'needle_500') {
    // Series 500: Ultra-sleek supersonic jet needle cone!
    wScale = Math.pow(Math.max(0, 1 - Math.pow(t, 1.32)), 0.72);
    topY = 1.32 + (baseTop - 1.32) * Math.pow(Math.max(0, 1 - t), 1.48);
    botY = baseBot + 0.80 * Math.pow(t, 2.1);
    if (v > 0.72 && t < 0.45) {
      topY += Math.sin((t / 0.45) * Math.PI) * 0.14;
    }
  } else if (style === 'duckbill_e5') {
    // E5 Hayabusa: Iconic 15m-style long aerodynamic duckbill prow!
    wScale = Math.pow(Math.max(0, 1 - Math.pow(t, 1.75)), 0.50);
    const dropProfile = 0.48 * Math.pow(1 - t, 2.95) + 0.52 * Math.pow(1 - t, 1.05);
    topY = 1.06 + (baseTop - 1.06) * dropProfile;
    botY = baseBot + 0.42 * Math.pow(t, 3.0);
    cheekSculpt = Math.sin(t * Math.PI) * 0.12 * Math.exp(-Math.pow((v - 0.36) / 0.22, 2));
  } else if (style === 'sleek_e6') {
    // E6 Komachi: Ferrari-designer sculpted crimson aero hood with twin athletic side cheeks!
    wScale = Math.pow(Math.max(0, 1 - Math.pow(t, 1.68)), 0.54);
    const dropProfile = 0.40 * Math.pow(1 - t, 2.5) + 0.60 * Math.pow(1 - t, 1.18);
    topY = 1.08 + (baseTop - 1.08) * dropProfile;
    botY = baseBot + 0.44 * Math.pow(t, 2.8);
    cheekSculpt = Math.sin(t * Math.PI) * 0.10 * Math.exp(-Math.pow((v - 0.42) / 0.2, 2));
  } else if (style === 'one_motion_e7') {
    // E7/W7 Kagayaki: Continuous unbroken One-Motion parabolic sweep!
    wScale = Math.pow(Math.max(0, 1 - Math.pow(t, 1.8)), 0.52);
    topY = 1.12 + (baseTop - 1.12) * Math.pow(1 - t, 1.36);
    botY = baseBot + 0.46 * Math.pow(t, 2.7);
  } else {
    // N700S Dual Supreme Wing: Broad duckbill nose with sculpted twin lateral aero-wing cheek ridges!
    wScale = Math.pow(Math.max(0, 1 - Math.pow(t, 1.92)), 0.48);
    const dropProfile = 0.36 * Math.pow(1 - t, 2.4) + 0.64 * Math.pow(1 - t, 1.16);
    topY = 1.08 + (baseTop - 1.08) * dropProfile;
    botY = baseBot + 0.42 * Math.pow(t, 2.9);
    cheekSculpt = Math.sin(Math.pow(t, 0.85) * Math.PI) * 0.15 * Math.exp(-Math.pow((v - 0.44) / 0.22, 2));
  }

  const hw = t >= 0.999 ? 0 : Math.max(0, base.hw * wScale + cheekSculpt * (1 - t * 0.6));
  const centerDip =
    (style === 'aero_n700s' || style === 'duckbill_e5') && v > 0.72 && t > 0.28 && t < 0.92
      ? -0.07 * Math.sin(((t - 0.28) / 0.64) * Math.PI) * ((v - 0.72) / 0.28)
      : 0;
  const y = botY + yNorm * (topY - botY) + centerDip;
  return { hw, y };
}

/**
 * Create a seamless 32x18 parametric lofted 3D Shinkansen aerodynamic nose cone starting at z = 0
 * (matching the coach fuselage profile vertex-for-vertex!) and sweeping forward to z = -noseLen.
 */
export function createLoftedShinkansenNoseGeo(
  style: TrainModelDef['noseStyle'],
  noseLen: number
): THREE.BufferGeometry {
  const tSteps = 32;
  const vSteps = 18;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const emitSide = (sideSign: 1 | -1) => {
    const baseIdx = positions.length / 3;
    for (let it = 0; it <= tSteps; it++) {
      // Slightly denser stations near the curved nose tip for silky specular highlights!
      const rawFrac = it / tSteps;
      const t = rawFrac < 0.75 ? rawFrac : 0.75 + 0.25 * Math.sin(((rawFrac - 0.75) / 0.25) * (Math.PI * 0.5));
      const z = -t * noseLen;
      for (let iv = 0; iv <= vSteps; iv++) {
        const v = iv / vSteps;
        const pt = evalShinkansenNoseSurface(style, t, v);
        positions.push(sideSign * pt.hw, pt.y, z);
        uvs.push(t, v);
      }
    }

    const stride = vSteps + 1;
    for (let it = 0; it < tSteps; it++) {
      for (let iv = 0; iv < vSteps; iv++) {
        const a = baseIdx + it * stride + iv;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        if (sideSign > 0) {
          // (+t = -Z) x (+v = +Y) = +X outward right!
          indices.push(a, c, b, b, c, d);
        } else {
          // (+v = +Y) x (+t = -Z) = -X outward left!
          indices.push(a, b, c, b, d, c);
        }
      }
    }
  };

  emitSide(1);
  emitSide(-1);

  // Close the curved underbody skirt belly smoothly along the nose
  const bellyBase = positions.length / 3;
  for (let it = 0; it <= tSteps; it++) {
    const rawFrac = it / tSteps;
    const t = rawFrac < 0.75 ? rawFrac : 0.75 + 0.25 * Math.sin(((rawFrac - 0.75) / 0.25) * (Math.PI * 0.5));
    const z = -t * noseLen;
    const pt = evalShinkansenNoseSurface(style, t, 0);
    positions.push(-pt.hw, pt.y, z, pt.hw, pt.y, z);
    uvs.push(t, 0.01, t, 0.01);
  }
  for (let it = 0; it < tSteps; it++) {
    const a = bellyBase + it * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b, b, c, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Add 3D sculpted cockpit glass canopy (strictly oriented facing -Z forward!),
 * surface-locked headlight nacelles, snowplow spoiler, and roof antenna onto the lofted nose!
 */
function buildShinkansenNoseAssembly(
  model: TrainModelDef,
  noseLen: number,
  noseMat: THREE.Material,
  glassMat: THREE.Material,
  trimMat: THREE.Material,
  headlightMat: THREE.Material,
  isTail: boolean,
  disposables: Array<{ dispose(): void }>
): { group: THREE.Group; lightPos: { x: number; y: number; z: number } } {
  const g = new THREE.Group();
  const style = model.noseStyle;

  // 1. Primary Seamless Lofted 3D Aerodynamic Nose Shell
  const noseGeo = createLoftedShinkansenNoseGeo(style, noseLen);
  const noseMesh = new THREE.Mesh(noseGeo, noseMat);
  noseMesh.castShadow = true;
  g.add(noseMesh);
  disposables.push(noseGeo);

  // 2. Sculpted 3D Forward-Facing (-Z) Wrap-Around Tinted Cockpit Glass Canopy!
  // In Three.js SphereGeometry, phi = 1.5 * PI points strictly along -Z (forward)!
  const arcSpan = Math.PI * 0.78;
  const canopyGeo = new THREE.SphereGeometry(
    1.0,
    22,
    12,
    Math.PI * 1.5 - arcSpan * 0.5,
    arcSpan,
    0.16,
    Math.PI * 0.36
  );

  const cabT = style === 'bullet_0' ? 0.34 : style === 'needle_500' ? 0.20 : 0.21;
  const cabCrown = evalShinkansenNoseSurface(style, cabT, 1.0);
  const cabShoulder = evalShinkansenNoseSurface(style, cabT, 0.72);

  if (style === 'needle_500') {
    // Sleek raised fighter-jet teardrop canopy perched on Series 500 dorsal ridge
    canopyGeo.scale(Math.min(1.02, cabShoulder.hw * 0.82), 0.68, 2.05);
    const canopy = new THREE.Mesh(canopyGeo, glassMat);
    canopy.position.set(0, cabCrown.y - 0.36, -noseLen * cabT);
    g.add(canopy);
  } else if (style === 'duckbill_e5' || style === 'sleek_e6') {
    // Raised aerodynamic fighter-style cockpit dome behind long E5/E6 duckbill
    canopyGeo.scale(Math.min(1.22, cabShoulder.hw * 0.90), 0.72, 1.85);
    const canopy = new THREE.Mesh(canopyGeo, glassMat);
    canopy.position.set(0, cabCrown.y - 0.42, -noseLen * cabT);
    g.add(canopy);
  } else if (style === 'bullet_0') {
    // Iconic 1964 panoramic wrap-around elevated cockpit glass
    canopyGeo.scale(Math.min(1.36, cabShoulder.hw * 0.96), 0.68, 1.48);
    const canopy = new THREE.Mesh(canopyGeo, glassMat);
    canopy.position.set(0, cabCrown.y - 0.52, -noseLen * cabT);
    g.add(canopy);
  } else {
    // N700S & E7/W7: Swept panoramic wrap-around dark glass cockpit visor
    canopyGeo.scale(Math.min(1.28, cabShoulder.hw * 0.92), 0.72, 1.72);
    const canopy = new THREE.Mesh(canopyGeo, glassMat);
    canopy.position.set(0, cabCrown.y - 0.46, -noseLen * cabT);
    g.add(canopy);
  }
  disposables.push(canopyGeo);

  // 3. Surface-Locked 3D Headlight / Taillight Housings (zero floating parts!)
  const lightT = style === 'bullet_0' ? 0.66 : style === 'needle_500' ? 0.56 : 0.54;
  const lightV = style === 'bullet_0' ? 0.50 : style === 'duckbill_e5' ? 0.58 : 0.56;
  const lightSurf = evalShinkansenNoseSurface(style, lightT, lightV);
  const lightPos = { x: lightSurf.hw, y: lightSurf.y, z: -noseLen * lightT };

  if (style === 'bullet_0') {
    // Classic Series 0 twin round chrome "cat-eye" headlight housings!
    const bezelGeo = new THREE.CylinderGeometry(0.22, 0.24, 0.24, 16);
    bezelGeo.rotateX(Math.PI / 2);
    const lensGeo = new THREE.CircleGeometry(0.18, 16);
    for (const sx of [-1, 1]) {
      const bezel = new THREE.Mesh(bezelGeo, trimMat);
      bezel.position.set(sx * (lightPos.x * 0.92), lightPos.y, lightPos.z);
      bezel.rotation.y = sx < 0 ? 0.26 : -0.26;
      const lens = new THREE.Mesh(lensGeo, headlightMat);
      lens.position.set(sx * (lightPos.x * 0.92), lightPos.y, lightPos.z - 0.13);
      lens.rotation.y = Math.PI + (sx < 0 ? 0.26 : -0.26);
      g.add(bezel, lens);
    }
    disposables.push(bezelGeo, lensGeo);
  } else {
    // Modern recessed aerodynamic LED headlight pods hugging the lofted cheeks
    const podGeo = new THREE.BoxGeometry(0.36, 0.14, 0.52);
    const lensGeo = new THREE.BoxGeometry(0.28, 0.09, 0.10);
    for (const sx of [-1, 1]) {
      const pod = new THREE.Mesh(podGeo, trimMat);
      pod.position.set(sx * (lightPos.x * 0.94), lightPos.y, lightPos.z);
      pod.rotation.y = sx < 0 ? 0.24 : -0.24;
      pod.rotation.x = 0.22;
      const lens = new THREE.Mesh(lensGeo, headlightMat);
      lens.position.set(sx * (lightPos.x * 0.95), lightPos.y, lightPos.z - 0.23);
      lens.rotation.y = sx < 0 ? 0.24 : -0.24;
      g.add(pod, lens);
    }
    disposables.push(podGeo, lensGeo);
  }

  // 4. Lower Aerodynamic Snowplow / Cowcatcher Spoiler tucked under nose tip
  const plowSurf = evalShinkansenNoseSurface(style, 0.80, 0.0);
  const plowGeo = new THREE.BoxGeometry(Math.max(1.1, plowSurf.hw * 1.45), 0.20, 0.65);
  const plow = new THREE.Mesh(plowGeo, trimMat);
  plow.position.set(0, plowSurf.y - 0.04, -noseLen * 0.80);
  g.add(plow);
  disposables.push(plowGeo);

  // 5. Roof Shark-Fin High-Speed Radio Antenna behind Cab
  const antSurf = evalShinkansenNoseSurface(style, 0.06, 1.0);
  const antGeo = new THREE.BoxGeometry(0.08, 0.30, 0.62);
  const ant = new THREE.Mesh(antGeo, trimMat);
  ant.position.set(0, antSurf.y + 0.12, -noseLen * 0.06);
  g.add(ant);
  disposables.push(antGeo);

  if (isTail) {
    g.rotation.y = Math.PI;
  }
  return { group: g, lightPos };
}

export function buildAlpineExpressTrain(isAI = false, model: TrainModelDef = ALPINE_TRAIN): ArticulatedTrain {
  if (model.region === 'japan') {
    return buildShinkansenTrain(model, isAI);
  }
  return buildEuropeanAlpineTrain(isAI);
}

function buildShinkansenTrain(model: TrainModelDef, isAI: boolean): ArticulatedTrain {
  const root = new THREE.Group();
  const cars: THREE.Group[] = [];
  const disposables: Array<{ dispose(): void }> = [];

  const coachTex = createShinkansenCoachTexture(model);
  const noseFrontTex = createShinkansenNoseTexture(model, false);
  const noseTailTex = createShinkansenNoseTexture(model, true);
  const glowTex = createLightGlowSpriteTexture();
  disposables.push(
    coachTex.map,
    coachTex.bumpMap,
    coachTex.emissiveMap,
    noseFrontTex.map,
    noseFrontTex.emissiveMap,
    noseTailTex.map,
    noseTailTex.emissiveMap,
    glowTex
  );

  // Glossy automotive-grade Shinkansen clearcoat enamel materials!
  const coachSideMat = new THREE.MeshPhysicalMaterial({
    map: coachTex.map,
    bumpMap: coachTex.bumpMap,
    bumpScale: 0.025,
    emissiveMap: coachTex.emissiveMap,
    emissive: new THREE.Color('#ffda99'),
    emissiveIntensity: 0.16,
    roughness: 0.24,
    metalness: model.noseStyle === 'needle_500' ? 0.36 : 0.14,
    clearcoat: 0.72,
    clearcoatRoughness: 0.14,
  });
  const noseFrontMat = new THREE.MeshPhysicalMaterial({
    map: noseFrontTex.map,
    emissiveMap: noseFrontTex.emissiveMap,
    emissive: new THREE.Color('#eef7ff'),
    emissiveIntensity: 0.9,
    roughness: 0.20,
    metalness: model.noseStyle === 'needle_500' ? 0.38 : 0.15,
    clearcoat: 0.8,
    clearcoatRoughness: 0.11,
  });
  const noseTailMat = new THREE.MeshPhysicalMaterial({
    map: noseTailTex.map,
    emissiveMap: noseTailTex.emissiveMap,
    emissive: new THREE.Color('#ff3535'),
    emissiveIntensity: 1.1,
    roughness: 0.20,
    metalness: model.noseStyle === 'needle_500' ? 0.38 : 0.15,
    clearcoat: 0.8,
    clearcoatRoughness: 0.11,
  });

  const roofAccentMat = new THREE.MeshStandardMaterial({
    color:
      model.noseStyle === 'duckbill_e5' ||
      model.noseStyle === 'sleek_e6' ||
      model.noseStyle === 'one_motion_e7'
        ? model.upperColor
        : '#d5dde6',
    roughness: 0.34,
    metalness: 0.28,
  });
  const gangwayMat = new THREE.MeshStandardMaterial({
    color: '#2c333c',
    roughness: 0.78,
    metalness: 0.12,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0b1420',
    roughness: 0.04,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    reflectivity: 1.0,
  });
  const trimDarkMat = new THREE.MeshStandardMaterial({
    color: '#1b222b',
    roughness: 0.42,
    metalness: 0.55,
  });
  const bogieMat = new THREE.MeshStandardMaterial({
    color: '#222830',
    roughness: 0.75,
    metalness: 0.48,
  });
  const steelWheelMat = new THREE.MeshStandardMaterial({
    color: '#9aa4b0',
    roughness: 0.26,
    metalness: 0.88,
  });
  const ceramicInsMat = new THREE.MeshStandardMaterial({
    color: '#7a2b1d',
    roughness: 0.28,
    metalness: 0.15,
  });

  const headlightLensMat = new THREE.MeshBasicMaterial({ color: '#f2f9ff' });
  const taillightLensMat = new THREE.MeshBasicMaterial({ color: '#ff2b2b' });
  const headlightGlowMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: '#eef6ff',
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const taillightGlowMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: '#ff2d2d',
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const wheelGeo = new THREE.CylinderGeometry(0.43, 0.43, 0.16, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  disposables.push(
    coachSideMat,
    noseFrontMat,
    noseTailMat,
    roofAccentMat,
    gangwayMat,
    glassMat,
    trimDarkMat,
    bogieMat,
    steelWheelMat,
    ceramicInsMat,
    headlightLensMat,
    taillightLensMat,
    headlightGlowMat,
    taillightGlowMat,
    wheelGeo
  );

  // 5-car articulated Shinkansen streamliner (25.0m exact pitch; nose tip strictly at z = -12.5 -> s = physics.s!)
  const totalCars = isAI ? 4 : model.coachCount + 1;
  const carPitch = 25.0;
  const interBodyLen = 24.5;
  const noseLen = getShinkansenNoseLength(model.noseStyle);
  const leadBodyLen = carPitch - noseLen; // So leadBody + noseLen === 25.0m EXACTLY!

  const interCoachGeo = createLoftedCoachGeo(interBodyLen, model.noseStyle, 0, 1);
  const leadCoachGeo = createLoftedCoachGeo(leadBodyLen, model.noseStyle, 0.12, 1);
  const tailCoachGeo = createLoftedCoachGeo(leadBodyLen, model.noseStyle, 0, 0.88);
  const gangwayGeo = createContouredGangwayGeo(0.75, model.noseStyle);
  const roofSpineGeo = new THREE.BoxGeometry(0.72, 0.14, interBodyLen - 1.2);
  disposables.push(interCoachGeo, leadCoachGeo, tailCoachGeo, gangwayGeo, roofSpineGeo);

  // Spotlights & volumetric cones mounted cleanly at the nose headlights
  const coneGradCanvas = document.createElement('canvas');
  coneGradCanvas.width = 16;
  coneGradCanvas.height = 128;
  const cgCtx = coneGradCanvas.getContext('2d')!;
  const cg = cgCtx.createLinearGradient(0, 0, 0, 128);
  cg.addColorStop(0, 'rgba(235,246,255,0.0)');
  cg.addColorStop(0.55, 'rgba(235,246,255,0.28)');
  cg.addColorStop(1, 'rgba(235,246,255,0.85)');
  cgCtx.fillStyle = cg;
  cgCtx.fillRect(0, 0, 16, 128);
  const coneAlphaTex = new THREE.CanvasTexture(coneGradCanvas);
  const coneGeo = new THREE.ConeGeometry(3.2, 36, 16, 1, true);
  coneGeo.rotateX(-Math.PI / 2);
  const coneMat = new THREE.MeshBasicMaterial({
    color: '#eef6ff',
    alphaMap: coneAlphaTex,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  disposables.push(coneAlphaTex, coneGeo, coneMat);

  const headlightTarget = new THREE.Object3D();
  headlightTarget.position.set(0, 0.5, -75);
  const headlightSpotL = new THREE.SpotLight('#eef6ff', isAI ? 0 : 120, 220, Math.PI / 7, 0.52, 1.28);
  headlightSpotL.position.set(-0.85, 1.9, -12.6);
  headlightSpotL.target = headlightTarget;
  const headlightSpotR = new THREE.SpotLight('#eef6ff', isAI ? 0 : 120, 220, Math.PI / 7, 0.52, 1.28);
  headlightSpotR.position.set(0.85, 1.9, -12.6);
  headlightSpotR.target = headlightTarget;

  const coneL = new THREE.Mesh(coneGeo, coneMat);
  coneL.position.set(-0.85, 1.9, -30);
  const coneR = new THREE.Mesh(coneGeo, coneMat);
  coneR.position.set(0.85, 1.9, -30);
  const headlightCones = [coneL, coneR];
  const headlightHalos: THREE.Sprite[] = [];

  const seamZ = -carPitch * 0.5 + noseLen; // Nose starts here and extends to EXACTLY -carPitch * 0.5 (-12.5)!

  for (let i = 0; i < totalCars; i++) {
    const car = new THREE.Group();
    const isLead = i === 0;
    const isTail = i === totalCars - 1;

    if (isLead) {
      // Rear passenger half of lead car: [seamZ .. +12.5], centered at (seamZ + 12.5)/2 = noseLen * 0.5
      const shell = new THREE.Mesh(leadCoachGeo, coachSideMat);
      shell.position.set(0, 0, noseLen * 0.5);
      shell.castShadow = !isAI;

      const { group: nose, lightPos } = buildShinkansenNoseAssembly(
        model,
        noseLen,
        noseFrontMat,
        glassMat,
        trimDarkMat,
        headlightLensMat,
        false,
        disposables
      );
      nose.position.set(0, 0, seamZ);

      // Luminous front LED halos locked directly onto the surface-mounted headlight pods!
      const hL = new THREE.Sprite(headlightGlowMat);
      hL.position.set(-lightPos.x * 0.96, lightPos.y, seamZ + lightPos.z - 0.35);
      hL.scale.set(1.65, 1.65, 1);
      const hR = new THREE.Sprite(headlightGlowMat);
      hR.position.set(lightPos.x * 0.96, lightPos.y, seamZ + lightPos.z - 0.35);
      hR.scale.set(1.65, 1.65, 1);
      headlightHalos.push(hL, hR);

      car.add(shell, nose, hL, hR, coneL, coneR, headlightTarget, headlightSpotL, headlightSpotR);
    } else if (isTail) {
      const shell = new THREE.Mesh(tailCoachGeo, coachSideMat);
      shell.position.set(0, 0, -noseLen * 0.5);
      shell.castShadow = !isAI;

      const { group: tailNose, lightPos } = buildShinkansenNoseAssembly(
        model,
        noseLen,
        noseTailMat,
        glassMat,
        trimDarkMat,
        taillightLensMat,
        true,
        disposables
      );
      tailNose.position.set(0, 0, -seamZ);

      const tL = new THREE.Sprite(taillightGlowMat);
      tL.position.set(-lightPos.x * 0.96, lightPos.y, -seamZ - lightPos.z + 0.35);
      tL.scale.set(1.55, 1.55, 1);
      const tR = new THREE.Sprite(taillightGlowMat);
      tR.position.set(lightPos.x * 0.96, lightPos.y, -seamZ - lightPos.z + 0.35);
      tR.scale.set(1.55, 1.55, 1);

      const gangway = new THREE.Mesh(gangwayGeo, gangwayMat);
      gangway.position.set(0, 0, -carPitch * 0.5);

      car.add(shell, tailNose, tL, tR, gangway);
    } else {
      const shell = new THREE.Mesh(interCoachGeo, coachSideMat);
      shell.castShadow = !isAI;

      const spine = new THREE.Mesh(roofSpineGeo, roofAccentMat);
      spine.position.set(0, 3.74, 0);

      const gangway = new THREE.Mesh(gangwayGeo, gangwayMat);
      gangway.position.set(0, 0, -carPitch * 0.5);

      car.add(shell, spine, gangway);

      // Authentic Shinkansen Single-Arm Pantograph + Sculpted Acoustic Noise Shields on Car 1 & Car 3!
      if (i === 1 || (totalCars >= 5 && i === 3)) {
        const panto = new THREE.Group();
        panto.position.set(0, 3.74, 0);

        // Twin wedge-shaped Shinkansen aerodynamic pantograph noise baffles flanking the base
        const shieldGeo = new THREE.BoxGeometry(0.14, 0.52, 4.6);
        const sL = new THREE.Mesh(shieldGeo, roofAccentMat);
        sL.position.set(-0.98, 0.24, 0);
        const sR = sL.clone();
        sR.position.x = 0.98;
        panto.add(sL, sR);
        disposables.push(shieldGeo);

        // Ceramic high-voltage roof insulators
        const insGeo = new THREE.CylinderGeometry(0.08, 0.1, 0.22, 8);
        for (const iz of [-0.65, 0.65]) {
          for (const ix of [-0.36, 0.36]) {
            const ins = new THREE.Mesh(insGeo, ceramicInsMat);
            ins.position.set(ix, 0.11, iz);
            panto.add(ins);
          }
        }
        disposables.push(insGeo);

        if (model.noseStyle === 'needle_500') {
          // Iconic Series 500 sleek T-wing owl-feather pantograph!
          const mastGeo = new THREE.BoxGeometry(0.14, 1.48, 0.42);
          const mast = new THREE.Mesh(mastGeo, steelWheelMat);
          mast.position.set(0, 0.84, 0);
          mast.rotation.x = -0.18;
          const wingGeo = new THREE.BoxGeometry(1.72, 0.08, 0.34);
          const wing = new THREE.Mesh(wingGeo, trimDarkMat);
          wing.position.set(0, 1.56, -0.16);
          panto.add(mast, wing);
          disposables.push(mastGeo, wingGeo);
        } else {
          // Modern single-arm high-speed acoustic pantograph touching 5.35m wire!
          const lowerArmGeo = new THREE.BoxGeometry(0.08, 0.08, 1.95);
          const lowerArm = new THREE.Mesh(lowerArmGeo, steelWheelMat);
          lowerArm.position.set(0, 0.56, 0.32);
          lowerArm.rotation.x = -0.44;
          const upperArmGeo = new THREE.BoxGeometry(0.06, 0.06, 1.95);
          const upperArm = new THREE.Mesh(upperArmGeo, steelWheelMat);
          upperArm.position.set(0, 1.24, 0.22);
          upperArm.rotation.x = 0.38;
          const bowGeo = new THREE.BoxGeometry(1.56, 0.07, 0.26);
          const bow = new THREE.Mesh(bowGeo, trimDarkMat);
          bow.position.set(0, 1.58, -0.45);
          panto.add(lowerArm, upperArm, bow);
          disposables.push(lowerArmGeo, upperArmGeo, bowGeo);
        }
        car.add(panto);
      }
    }

    const bF = createDetailedBogie(bogieMat, steelWheelMat, wheelGeo, disposables);
    bF.position.z = isLead ? -3.8 : -8.5;
    const bR = createDetailedBogie(bogieMat, steelWheelMat, wheelGeo, disposables);
    bR.position.z = isTail ? 3.8 : 8.5;
    car.add(bF, bR);

    root.add(car);
    cars.push(car);
  }

  const updatePose = (
    route: RouteData,
    noseS: number,
    lateralOffset: number,
    facingForward: boolean,
    headlightsMode: 0 | 1 | 2,
    nightOrTunnelGlow: number
  ): void => {
    const dir = facingForward ? 1 : -1;
    let cursorFrontS = noseS;
    for (let i = 0; i < cars.length; i++) {
      const centerS = cursorFrontS - dir * (carPitch * 0.5);
      alignCarOnSpline(cars[i], route, centerS, 8.2, lateralOffset, facingForward);
      cursorFrontS -= dir * carPitch;
    }

    const beamMult = headlightsMode === 2 ? 1.0 : headlightsMode === 1 ? 0.45 : 0.0;
    if (!isAI) {
      const spotInt = beamMult * (6 + nightOrTunnelGlow * 300);
      headlightSpotL.intensity = spotInt;
      headlightSpotR.intensity = spotInt;
    }

    headlightGlowMat.opacity = beamMult * (0.45 + nightOrTunnelGlow * 0.55);
    for (const h of headlightHalos) h.visible = beamMult > 0.01;

    const coneOp = beamMult * Math.max(0, nightOrTunnelGlow - 0.35) * 0.14;
    for (const c of headlightCones) {
      c.visible = beamMult > 0.01 && nightOrTunnelGlow > 0.4;
      (c.material as THREE.MeshBasicMaterial).opacity = isAI ? Math.min(0.08, coneOp + 0.04) : coneOp;
    }
    headlightLensMat.color.set(beamMult > 0 ? '#f2f9ff' : '#3a424d');
    coachSideMat.emissiveIntensity = 0.16 + nightOrTunnelGlow * 1.48;
  };

  return {
    root,
    cars,
    headlightSpotL,
    headlightSpotR,
    headlightTarget,
    headlightCones,
    headlightLensMat,
    coachWindowMat: coachSideMat,
    setVisible: (v: boolean) => {
      root.visible = v;
    },
    updatePose,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

function buildEuropeanAlpineTrain(isAI: boolean): ArticulatedTrain {
  const root = new THREE.Group();
  const cars: THREE.Group[] = [];
  const disposables: Array<{ dispose(): void }> = [];

  const livery = createCoachLiveryTexture();
  const locoSide = createLocoSideTexture(isAI);
  const glowTex = createLightGlowSpriteTexture();
  disposables.push(livery.map, livery.emissiveMap, locoSide.map, locoSide.bumpMap, glowTex);

  const locoRedMat = new THREE.MeshStandardMaterial({
    color: isAI ? '#1d4f80' : '#cc291e',
    roughness: 0.24,
    metalness: 0.3,
  });
  const locoSideMat = new THREE.MeshStandardMaterial({
    map: locoSide.map,
    bumpMap: locoSide.bumpMap,
    bumpScale: 0.04,
    roughness: 0.26,
    metalness: 0.28,
  });
  const darkSlateMat = new THREE.MeshStandardMaterial({
    color: '#222830',
    roughness: 0.45,
    metalness: 0.48,
  });
  const silverTrimMat = new THREE.MeshStandardMaterial({
    color: '#dfe6ee',
    roughness: 0.22,
    metalness: 0.85,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#0f1924',
    roughness: 0.06,
    metalness: 0.92,
  });
  const bogieMat = new THREE.MeshStandardMaterial({
    color: '#1b1f25',
    roughness: 0.78,
    metalness: 0.5,
  });
  const steelWheelMat = new THREE.MeshStandardMaterial({
    color: '#8f98a3',
    roughness: 0.28,
    metalness: 0.88,
  });
  const ceramicInsMat = new THREE.MeshStandardMaterial({
    color: '#7a2b1d',
    roughness: 0.28,
    metalness: 0.15,
  });

  const headlightLensMat = new THREE.MeshBasicMaterial({ color: '#fff8db' });
  const taillightLensMat = new THREE.MeshBasicMaterial({ color: '#ff2b2b' });
  const headlightGlowMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: '#fff3c4',
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const taillightGlowMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: '#ff2d2d',
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const coachSideMat = new THREE.MeshStandardMaterial({
    map: livery.map,
    emissiveMap: livery.emissiveMap,
    emissive: new THREE.Color('#ffcf8a'),
    emissiveIntensity: 0.15,
    roughness: 0.26,
    metalness: 0.26,
  });
  const coachEndMat = new THREE.MeshStandardMaterial({
    color: '#343b44',
    roughness: 0.55,
    metalness: 0.35,
  });
  const coachRoofMat = new THREE.MeshStandardMaterial({
    color: '#636d78',
    roughness: 0.38,
    metalness: 0.45,
  });

  const wheelGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.16, 14);
  wheelGeo.rotateZ(Math.PI / 2);

  disposables.push(
    locoRedMat,
    locoSideMat,
    darkSlateMat,
    silverTrimMat,
    glassMat,
    bogieMat,
    steelWheelMat,
    ceramicInsMat,
    headlightLensMat,
    taillightLensMat,
    headlightGlowMat,
    taillightGlowMat,
    coachSideMat,
    coachEndMat,
    coachRoofMat,
    wheelGeo
  );

  const loco = new THREE.Group();
  const locoLen = CONSIST_SPEC.locoLengthM;
  const bodyW = 3.04;
  const bodyH = 2.86;

  const underframe = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.14, 0.68, locoLen - 1.4), darkSlateMat);
  underframe.position.set(0, 0.94, 0);
  loco.add(underframe);

  const locoBodyMats = [locoSideMat, locoSideMat, coachRoofMat, bogieMat, locoRedMat, locoRedMat];
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, locoLen - 3.2), locoBodyMats);
  mainBody.position.set(0, 2.54, 0);
  mainBody.castShadow = !isAI;
  loco.add(mainBody);

  const frontLower = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.04, 1.38, 2.15), locoRedMat);
  frontLower.position.set(0, 1.82, -locoLen * 0.5 + 1.05);
  const frontMask = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.1, 1.54, 1.92), darkSlateMat);
  frontMask.position.set(0, 3.06, -locoLen * 0.5 + 1.38);
  frontMask.rotation.x = 0.28;

  const noseStripe = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.02, 0.22, 0.12), silverTrimMat);
  noseStripe.position.set(0, 1.72, -locoLen * 0.5 - 0.01);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.26, 1.12, 0.12), glassMat);
  windshield.position.set(0, 3.12, -locoLen * 0.5 + 0.44);
  windshield.rotation.x = 0.28;

  const rearLower = frontLower.clone();
  rearLower.position.z = locoLen * 0.5 - 1.05;
  const rearMask = frontMask.clone();
  rearMask.position.z = locoLen * 0.5 - 1.38;
  rearMask.rotation.x = -0.28;

  const plow = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.22, 0.58, 0.62), darkSlateMat);
  plow.position.set(0, 0.54, -locoLen * 0.5 + 0.15);
  const bufGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.58, 10);
  bufGeo.rotateX(Math.PI / 2);
  const bufL = new THREE.Mesh(bufGeo, darkSlateMat);
  bufL.position.set(-0.88, 1.08, -locoLen * 0.5 - 0.14);
  const bufR = bufL.clone();
  bufR.position.x = 0.88;

  const roof = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.42, 0.34, locoLen - 3.6), coachRoofMat);
  roof.position.set(0, 4.08, 0);

  const busbar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, locoLen - 5.5, 6), ceramicInsMat);
  busbar.rotation.x = Math.PI / 2;
  busbar.position.set(0.55, 4.38, 0);
  for (const iz of [-5.2, -1.2, 2.8]) {
    const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.28, 8), ceramicInsMat);
    ins.position.set(0.55, 4.3, iz);
    loco.add(ins);
    disposables.push(ins.geometry);
  }

  const pantoGroup = new THREE.Group();
  pantoGroup.position.set(0, 4.24, 4.5);
  const pantoBase = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 1.6), darkSlateMat);
  const armLower = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.9), silverTrimMat);
  armLower.position.set(0, 0.45, 0.4);
  armLower.rotation.x = -0.45;
  const armUpper = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.9), silverTrimMat);
  armUpper.position.set(0, 0.92, -0.1);
  armUpper.rotation.x = 0.42;
  const collectorBow = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.07, 0.26), darkSlateMat);
  collectorBow.position.set(0, 1.12, -0.78);
  pantoGroup.add(pantoBase, armLower, armUpper, collectorBow);

  const lensGeo = new THREE.CircleGeometry(0.16, 12);
  const hlL = new THREE.Mesh(lensGeo, headlightLensMat);
  hlL.position.set(-0.92, 1.56, -locoLen * 0.5 - 0.03);
  hlL.rotation.y = Math.PI;
  const hlR = hlL.clone();
  hlR.position.x = 0.92;
  const hlTop = new THREE.Mesh(new THREE.CircleGeometry(0.13, 12), headlightLensMat);
  hlTop.position.set(0, 3.82, -locoLen * 0.5 + 0.65);
  hlTop.rotation.y = Math.PI;

  const haloL = new THREE.Sprite(headlightGlowMat);
  haloL.position.set(-0.92, 1.56, -locoLen * 0.5 - 0.18);
  haloL.scale.set(2.1, 2.1, 1);
  const haloR = new THREE.Sprite(headlightGlowMat);
  haloR.position.set(0.92, 1.56, -locoLen * 0.5 - 0.18);
  haloR.scale.set(2.1, 2.1, 1);
  const haloTop = new THREE.Sprite(headlightGlowMat);
  haloTop.position.set(0, 3.82, -locoLen * 0.5 + 0.52);
  haloTop.scale.set(1.5, 1.5, 1);
  const headlightHalos = [haloL, haloR, haloTop];

  const coneGradCanvas = document.createElement('canvas');
  coneGradCanvas.width = 16;
  coneGradCanvas.height = 128;
  const cgCtx = coneGradCanvas.getContext('2d')!;
  const cg = cgCtx.createLinearGradient(0, 0, 0, 128);
  cg.addColorStop(0, 'rgba(255,244,210,0.0)');
  cg.addColorStop(0.55, 'rgba(255,244,210,0.28)');
  cg.addColorStop(1, 'rgba(255,244,210,0.85)');
  cgCtx.fillStyle = cg;
  cgCtx.fillRect(0, 0, 16, 128);
  const coneAlphaTex = new THREE.CanvasTexture(coneGradCanvas);
  disposables.push(coneAlphaTex);

  const coneGeo = new THREE.ConeGeometry(3.2, 34, 16, 1, true);
  coneGeo.rotateX(-Math.PI / 2);
  const coneMat = new THREE.MeshBasicMaterial({
    color: '#fff1c7',
    alphaMap: coneAlphaTex,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const coneL = new THREE.Mesh(coneGeo, coneMat);
  coneL.position.set(-0.9, 1.55, -locoLen * 0.5 - 17);
  const coneR = new THREE.Mesh(coneGeo, coneMat);
  coneR.position.set(0.9, 1.55, -locoLen * 0.5 - 17);
  const headlightCones = [coneL, coneR];

  const headlightTarget = new THREE.Object3D();
  headlightTarget.position.set(0, 0.4, -locoLen * 0.5 - 55);
  const headlightSpotL = new THREE.SpotLight('#fff0cc', isAI ? 0 : 120, 185, Math.PI / 7, 0.55, 1.35);
  headlightSpotL.position.set(-0.85, 1.6, -locoLen * 0.5 - 0.2);
  headlightSpotL.target = headlightTarget;
  const headlightSpotR = new THREE.SpotLight('#fff0cc', isAI ? 0 : 120, 185, Math.PI / 7, 0.55, 1.35);
  headlightSpotR.position.set(0.85, 1.6, -locoLen * 0.5 - 0.2);
  headlightSpotR.target = headlightTarget;

  const bogieF = createDetailedBogie(bogieMat, steelWheelMat, wheelGeo, disposables);
  bogieF.position.z = -5.4;
  const bogieR = createDetailedBogie(bogieMat, steelWheelMat, wheelGeo, disposables);
  bogieR.position.z = 5.4;

  loco.add(
    frontLower,
    frontMask,
    noseStripe,
    windshield,
    rearLower,
    rearMask,
    plow,
    bufL,
    bufR,
    roof,
    busbar,
    pantoGroup,
    hlL,
    hlR,
    hlTop,
    haloL,
    haloR,
    haloTop,
    coneL,
    coneR,
    headlightTarget,
    headlightSpotL,
    headlightSpotR,
    bogieF,
    bogieR
  );
  root.add(loco);
  cars.push(loco);
  disposables.push(
    underframe.geometry,
    mainBody.geometry,
    frontLower.geometry,
    frontMask.geometry,
    noseStripe.geometry,
    windshield.geometry,
    plow.geometry,
    bufGeo,
    roof.geometry,
    busbar.geometry,
    pantoBase.geometry,
    armLower.geometry,
    collectorBow.geometry,
    lensGeo,
    hlTop.geometry,
    coneGeo,
    coneMat
  );

  const coachLen = CONSIST_SPEC.carLengthM;
  const coachGeo = new THREE.BoxGeometry(2.96, 2.95, coachLen);
  const coachMaterials = [coachSideMat, coachSideMat, coachRoofMat, bogieMat, coachEndMat, coachEndMat];
  const coachRoofPodGeo = new THREE.BoxGeometry(2.1, 0.3, 6.2);
  const bellowsGeo = new THREE.BoxGeometry(2.1, 2.55, 1.15);
  disposables.push(coachGeo, coachRoofPodGeo, bellowsGeo);

  const coachCount = isAI ? 2 : CONSIST_SPEC.coachCount;
  for (let i = 0; i < coachCount; i++) {
    const coach = new THREE.Group();
    const shell = new THREE.Mesh(coachGeo, coachMaterials);
    shell.position.set(0, 2.48, 0);
    shell.castShadow = !isAI;

    const hvac1 = new THREE.Mesh(coachRoofPodGeo, coachRoofMat);
    hvac1.position.set(0, 4.04, -5.5);
    const hvac2 = hvac1.clone();
    hvac2.position.z = 5.5;

    const bellows = new THREE.Mesh(bellowsGeo, bogieMat);
    bellows.position.set(0, 2.35, -coachLen * 0.5 - 0.45);

    const bF = createDetailedBogie(bogieMat, steelWheelMat, wheelGeo, disposables);
    bF.position.z = -8.5;
    const bR = createDetailedBogie(bogieMat, steelWheelMat, wheelGeo, disposables);
    bR.position.z = 8.5;

    coach.add(shell, hvac1, hvac2, bellows, bF, bR);

    if (i === coachCount - 1) {
      const tlL = new THREE.Mesh(lensGeo, taillightLensMat);
      tlL.position.set(-0.92, 1.65, coachLen * 0.5 + 0.03);
      const tlR = tlL.clone();
      tlR.position.x = 0.92;
      const thL = new THREE.Sprite(taillightGlowMat);
      thL.position.set(-0.92, 1.65, coachLen * 0.5 + 0.16);
      thL.scale.set(1.6, 1.6, 1);
      const thR = new THREE.Sprite(taillightGlowMat);
      thR.position.set(0.92, 1.65, coachLen * 0.5 + 0.16);
      thR.scale.set(1.6, 1.6, 1);
      coach.add(tlL, tlR, thL, thR);
    }

    root.add(coach);
    cars.push(coach);
  }

  const updatePose = (
    route: RouteData,
    noseS: number,
    lateralOffset: number,
    facingForward: boolean,
    headlightsMode: 0 | 1 | 2,
    nightOrTunnelGlow: number
  ): void => {
    const dir = facingForward ? 1 : -1;
    let cursorRearS = noseS - dir * CONSIST_SPEC.locoLengthM;
    const locoCenterS = noseS - dir * (CONSIST_SPEC.locoLengthM * 0.5);
    alignCarOnSpline(cars[0], route, locoCenterS, 5.4, lateralOffset, facingForward);

    for (let i = 1; i < cars.length; i++) {
      cursorRearS -= dir * CONSIST_SPEC.gapM;
      const carCenterS = cursorRearS - dir * (CONSIST_SPEC.carLengthM * 0.5);
      alignCarOnSpline(cars[i], route, carCenterS, 8.5, lateralOffset, facingForward);
      cursorRearS -= dir * CONSIST_SPEC.carLengthM;
    }

    const beamMult = headlightsMode === 2 ? 1.0 : headlightsMode === 1 ? 0.42 : 0.0;
    const activeGlow = Math.max(0.15, nightOrTunnelGlow);
    if (!isAI) {
      const spotInt = beamMult * (35 + activeGlow * 270);
      headlightSpotL.intensity = spotInt;
      headlightSpotR.intensity = spotInt;
    }

    headlightGlowMat.opacity = beamMult * (0.42 + nightOrTunnelGlow * 0.58);
    for (const h of headlightHalos) h.visible = beamMult > 0.01;

    const coneOp = beamMult * Math.max(0, nightOrTunnelGlow - 0.35) * 0.14;
    for (const c of headlightCones) {
      c.visible = beamMult > 0.01 && nightOrTunnelGlow > 0.4;
      (c.material as THREE.MeshBasicMaterial).opacity = isAI ? Math.min(0.08, coneOp + 0.04) : coneOp;
    }
    headlightLensMat.color.set(beamMult > 0 ? '#fff7d6' : '#3a3c42');
    coachSideMat.emissiveIntensity = 0.18 + nightOrTunnelGlow * 1.48;
  };

  return {
    root,
    cars,
    headlightSpotL,
    headlightSpotR,
    headlightTarget,
    headlightCones,
    headlightLensMat,
    coachWindowMat: coachSideMat,
    setVisible: (v: boolean) => {
      root.visible = v;
    },
    updatePose,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
