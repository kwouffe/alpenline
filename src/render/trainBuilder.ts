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

/**
 * Build a distinctive sculpted 3D aerodynamic nose cone for each of the 6 Shinkansen models!
 * Oriented facing -Z (front of car), positioned starting at z = -bodyHalfLen.
 */
function buildShinkansenNose(
  model: TrainModelDef,
  bodyMat: THREE.Material,
  upperMat: THREE.Material,
  stripeMat: THREE.Material,
  glassMat: THREE.Material,
  headlightMat: THREE.Material,
  isTail: boolean,
  disposables: Array<{ dispose(): void }>
): THREE.Group {
  const g = new THREE.Group();
  const style = model.noseStyle;

  if (style === 'bullet_0') {
    // 1964 Series 0: Iconic rounded half-ellipsoid bullet nose with white light dome!
    const domeGeo = new THREE.SphereGeometry(1.52, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);
    domeGeo.rotateX(-Math.PI / 2);
    domeGeo.scale(1.0, 0.94, 2.35);
    const dome = new THREE.Mesh(domeGeo, bodyMat);
    dome.position.set(0, 2.1, 0);

    // Classic glowing white ivory nose tip cap
    const tipGeo = new THREE.SphereGeometry(0.48, 14, 10);
    tipGeo.scale(1, 0.95, 1.1);
    const tip = new THREE.Mesh(tipGeo, new THREE.MeshStandardMaterial({ color: '#f7f8fa', roughness: 0.2 }));
    tip.position.set(0, 1.72, -3.28);

    // Wrap-around Tokaido blue stripe collar
    const bandGeo = new THREE.CylinderGeometry(1.42, 1.54, 1.6, 16, 1, true);
    bandGeo.rotateX(Math.PI / 2);
    bandGeo.scale(1.02, 0.35, 1);
    const band = new THREE.Mesh(bandGeo, stripeMat);
    band.position.set(0, 2.15, -0.8);

    // Panoramic curved 1964 cab glass
    const cabGeo = new THREE.BoxGeometry(2.1, 0.72, 1.35);
    const cab = new THREE.Mesh(cabGeo, glassMat);
    cab.position.set(0, 2.95, -0.95);
    cab.rotation.x = 0.38;

    // Signature twin twin-lamp housings
    const lampGeo = new THREE.CircleGeometry(0.18, 12);
    const lL = new THREE.Mesh(lampGeo, headlightMat);
    lL.position.set(-0.88, 1.98, -2.55);
    lL.rotation.y = Math.PI;
    const lR = lL.clone();
    lR.position.x = 0.88;

    g.add(dome, tip, band, cab, lL, lR);
    disposables.push(domeGeo, tipGeo, bandGeo, cabGeo, lampGeo);
  } else if (style === 'needle_500') {
    // Series 500: Ultra-long 7.5m fighter-jet circular needle nose!
    const needleGeo = new THREE.CylinderGeometry(0.24, 1.52, 7.2, 18);
    needleGeo.rotateX(-Math.PI / 2);
    needleGeo.scale(1.0, 0.88, 1.0);
    const needle = new THREE.Mesh(needleGeo, bodyMat);
    needle.position.set(0, 1.96, -3.6);

    const tipGeo = new THREE.SphereGeometry(0.26, 12, 10);
    tipGeo.scale(1, 0.9, 2.2);
    const tip = new THREE.Mesh(tipGeo, upperMat);
    tip.position.set(0, 1.85, -7.25);

    // Deep blue fighter-jet dorsal canopy ridge
    const dorsalGeo = new THREE.BoxGeometry(1.45, 0.45, 5.2);
    const dorsal = new THREE.Mesh(dorsalGeo, upperMat);
    dorsal.position.set(0, 2.75, -2.35);
    dorsal.rotation.x = 0.18;

    const canopyGeo = new THREE.BoxGeometry(1.36, 0.62, 1.65);
    const canopy = new THREE.Mesh(canopyGeo, glassMat);
    canopy.position.set(0, 3.05, -1.6);
    canopy.rotation.x = 0.34;

    const lampGeo = new THREE.BoxGeometry(0.42, 0.14, 0.14);
    const lL = new THREE.Mesh(lampGeo, headlightMat);
    lL.position.set(-0.62, 2.15, -4.4);
    const lR = lL.clone();
    lR.position.x = 0.62;

    g.add(needle, tip, dorsal, canopy, lL, lR);
    disposables.push(needleGeo, tipGeo, dorsalGeo, canopyGeo, lampGeo);
  } else if (style === 'duckbill_e5' || style === 'sleek_e6') {
    // E5 Hayabusa (Emerald) & E6 Komachi (Crimson): Long 7m sculpted duckbill aero-nose!
    const noseLen = style === 'duckbill_e5' ? 7.0 : 6.2;
    const baseCone = new THREE.CylinderGeometry(0.52, 1.52, noseLen, 16);
    baseCone.rotateX(-Math.PI / 2);
    baseCone.scale(1.02, 0.62, 1.0);
    const lowerHull = new THREE.Mesh(baseCone, bodyMat);
    lowerHull.position.set(0, 1.48, -noseLen * 0.5);

    // Signature colored upper hood sweeping forward to tip
    const hoodGeo = new THREE.CylinderGeometry(0.46, 1.48, noseLen * 0.92, 16);
    hoodGeo.rotateX(-Math.PI / 2);
    hoodGeo.scale(0.96, 0.44, 1.0);
    const hood = new THREE.Mesh(hoodGeo, upperMat);
    hood.position.set(0, 2.16, -noseLen * 0.44);
    hood.rotation.x = 0.11;

    // Rounded aerodynamic prow cap
    const prowGeo = new THREE.SphereGeometry(0.55, 14, 10);
    prowGeo.scale(1.15, 0.52, 1.65);
    const prow = new THREE.Mesh(prowGeo, upperMat);
    prow.position.set(0, 1.45, -noseLen);

    // Recessed jet cockpit canopy sitting high behind the long duckbill
    const cabGeo = new THREE.BoxGeometry(1.72, 0.72, 1.6);
    const cab = new THREE.Mesh(cabGeo, glassMat);
    cab.position.set(0, 3.04, -1.35);
    cab.rotation.x = 0.36;

    // Accent waist stripe wrapping onto nose flanks
    const stripeGeo = new THREE.BoxGeometry(2.35, 0.14, noseLen * 0.68);
    const stripe = new THREE.Mesh(stripeGeo, stripeMat);
    stripe.position.set(0, 1.98, -noseLen * 0.34);

    // Sleek angled LED headlights on nose shoulders
    const lampGeo = new THREE.BoxGeometry(0.38, 0.16, 0.18);
    const lL = new THREE.Mesh(lampGeo, headlightMat);
    lL.position.set(-0.78, 2.15, -noseLen * 0.56);
    const lR = lL.clone();
    lR.position.x = 0.78;

    g.add(lowerHull, hood, prow, cab, stripe, lL, lR);
    disposables.push(baseCone, hoodGeo, prowGeo, cabGeo, stripeGeo, lampGeo);
  } else {
    // N700S Dual Supreme Wing & E7/W7 One-Motion: Sculpted modern tapered aero nose (5.6m)
    const noseLen = 5.6;
    const hullGeo = new THREE.CylinderGeometry(0.66, 1.54, noseLen, 16);
    hullGeo.rotateX(-Math.PI / 2);
    hullGeo.scale(1.0, 0.78, 1.0);
    const hull = new THREE.Mesh(hullGeo, bodyMat);
    hull.position.set(0, 1.82, -noseLen * 0.5);

    const upperSlopeGeo = new THREE.BoxGeometry(2.32, 0.72, noseLen * 0.75);
    const upperSlope = new THREE.Mesh(upperSlopeGeo, style === 'one_motion_e7' ? upperMat : bodyMat);
    upperSlope.position.set(0, 2.48, -noseLen * 0.36);
    upperSlope.rotation.x = 0.24;

    const prowGeo = new THREE.SphereGeometry(0.68, 14, 10);
    prowGeo.scale(1.12, 0.68, 1.35);
    const prow = new THREE.Mesh(prowGeo, bodyMat);
    prow.position.set(0, 1.48, -noseLen);

    const cabGeo = new THREE.BoxGeometry(2.05, 0.82, 1.5);
    const cab = new THREE.Mesh(cabGeo, glassMat);
    cab.position.set(0, 3.04, -1.15);
    cab.rotation.x = 0.4;

    const stripeGeo = new THREE.BoxGeometry(2.65, 0.16, noseLen * 0.65);
    const stripe = new THREE.Mesh(stripeGeo, stripeMat);
    stripe.position.set(0, 1.92, -noseLen * 0.32);

    const lampGeo = new THREE.BoxGeometry(0.46, 0.16, 0.18);
    const lL = new THREE.Mesh(lampGeo, headlightMat);
    lL.position.set(-0.92, 2.02, -noseLen * 0.62);
    const lR = lL.clone();
    lR.position.x = 0.92;

    g.add(hull, upperSlope, prow, cab, stripe, lL, lR);
    disposables.push(hullGeo, upperSlopeGeo, prowGeo, cabGeo, stripeGeo, lampGeo);
  }

  if (isTail) {
    // Mirror tail nose to face +Z (rear of final car!)
    g.rotation.y = Math.PI;
  }
  return g;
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

  const livery = createShinkansenCoachTexture(model);
  const glowTex = createLightGlowSpriteTexture();
  disposables.push(livery.map, livery.emissiveMap, glowTex);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: model.bodyColor,
    roughness: 0.2,
    metalness: 0.28,
  });
  const upperMat = new THREE.MeshStandardMaterial({
    color: model.upperColor,
    roughness: 0.22,
    metalness: 0.32,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: model.stripeColor,
    roughness: 0.26,
    metalness: 0.3,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: model.noseStyle === 'duckbill_e5' || model.noseStyle === 'sleek_e6' || model.noseStyle === 'one_motion_e7'
      ? model.upperColor
      : '#c2cbd4',
    roughness: 0.34,
    metalness: 0.35,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#0e1722',
    roughness: 0.05,
    metalness: 0.94,
  });
  const bogieMat = new THREE.MeshStandardMaterial({
    color: '#262c34',
    roughness: 0.72,
    metalness: 0.48,
  });
  const steelWheelMat = new THREE.MeshStandardMaterial({
    color: '#9aa4b0',
    roughness: 0.26,
    metalness: 0.88,
  });
  const coachSideMat = new THREE.MeshStandardMaterial({
    map: livery.map,
    emissiveMap: livery.emissiveMap,
    emissive: new THREE.Color('#ffda99'),
    emissiveIntensity: 0.16,
    roughness: 0.22,
    metalness: 0.26,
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
    bodyMat,
    upperMat,
    stripeMat,
    roofMat,
    glassMat,
    bogieMat,
    steelWheelMat,
    coachSideMat,
    headlightLensMat,
    taillightLensMat,
    headlightGlowMat,
    taillightGlowMat,
    wheelGeo
  );

  // Shinkansen 5-car articulated streamliner (Lead Nose Car + 3 Intermediate Coaches + Tail Nose Car)
  const totalCars = isAI ? 4 : model.coachCount + 1; // 5 cars for player
  const carLen = 24.0;
  const bodyW = 3.16; // Real wide 3.38m Shinkansen loading gauge feel!
  const bodyH = 2.9;

  const carBoxGeo = new THREE.BoxGeometry(bodyW, bodyH, carLen);
  const leadBoxGeo = new THREE.BoxGeometry(bodyW, bodyH, carLen - 5.2);
  const bellowsGeo = new THREE.BoxGeometry(2.65, 2.6, 1.08);
  const carMats = [coachSideMat, coachSideMat, roofMat, bogieMat, bodyMat, bodyMat];
  disposables.push(carBoxGeo, leadBoxGeo, bellowsGeo);

  // Spotlights & volumetric cones mounted on Lead Car (Car 0)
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
  const coneGeo = new THREE.ConeGeometry(3.4, 38, 16, 1, true);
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
  const headlightSpotL = new THREE.SpotLight('#eef6ff', isAI ? 0 : 140, 220, Math.PI / 7, 0.52, 1.28);
  headlightSpotL.position.set(-0.8, 1.9, -13);
  headlightSpotL.target = headlightTarget;
  const headlightSpotR = new THREE.SpotLight('#eef6ff', isAI ? 0 : 140, 220, Math.PI / 7, 0.52, 1.28);
  headlightSpotR.position.set(0.8, 1.9, -13);
  headlightSpotR.target = headlightTarget;

  const coneL = new THREE.Mesh(coneGeo, coneMat);
  coneL.position.set(-0.85, 1.95, -31);
  const coneR = new THREE.Mesh(coneGeo, coneMat);
  coneR.position.set(0.85, 1.95, -31);
  const headlightCones = [coneL, coneR];

  const headlightHalos: THREE.Sprite[] = [];

  for (let i = 0; i < totalCars; i++) {
    const car = new THREE.Group();
    const isLead = i === 0;
    const isTail = i === totalCars - 1;

    if (isLead) {
      const shell = new THREE.Mesh(leadBoxGeo, carMats);
      shell.position.set(0, 2.28, 2.6);
      shell.castShadow = !isAI;

      const nose = buildShinkansenNose(model, bodyMat, upperMat, stripeMat, glassMat, headlightLensMat, false, disposables);
      nose.position.set(0, 0.15, -(carLen - 5.2) * 0.5 + 2.6);

      // Luminous front LED halos
      const hL = new THREE.Sprite(headlightGlowMat);
      hL.position.set(-0.85, 2.05, -10.8);
      hL.scale.set(2.0, 2.0, 1);
      const hR = new THREE.Sprite(headlightGlowMat);
      hR.position.set(0.85, 2.05, -10.8);
      hR.scale.set(2.0, 2.0, 1);
      headlightHalos.push(hL, hR);

      car.add(shell, nose, hL, hR, coneL, coneR, headlightTarget, headlightSpotL, headlightSpotR);
    } else if (isTail) {
      const shell = new THREE.Mesh(leadBoxGeo, carMats);
      shell.position.set(0, 2.28, -2.6);
      shell.castShadow = !isAI;

      const tailNose = buildShinkansenNose(model, bodyMat, upperMat, stripeMat, glassMat, taillightLensMat, true, disposables);
      tailNose.position.set(0, 0.15, (carLen - 5.2) * 0.5 - 2.6);

      const tL = new THREE.Sprite(taillightGlowMat);
      tL.position.set(-0.85, 2.05, 10.8);
      tL.scale.set(1.8, 1.8, 1);
      const tR = new THREE.Sprite(taillightGlowMat);
      tR.position.set(0.85, 2.05, 10.8);
      tR.scale.set(1.8, 1.8, 1);

      const bellows = new THREE.Mesh(bellowsGeo, bogieMat);
      bellows.position.set(0, 2.25, -carLen * 0.5 - 0.35);

      car.add(shell, tailNose, tL, tR, bellows);
    } else {
      const shell = new THREE.Mesh(carBoxGeo, carMats);
      shell.position.set(0, 2.28, 0);
      shell.castShadow = !isAI;

      const bellows = new THREE.Mesh(bellowsGeo, bogieMat);
      bellows.position.set(0, 2.25, -carLen * 0.5 - 0.35);
      car.add(shell, bellows);

      // Single-arm aerodynamic acoustic pantograph + shroud on Car 1
      if (i === 1) {
        const shroud = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.34, 4.4), roofMat);
        shroud.position.set(0, 3.9, 0);
        const arm1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 2.2), steelWheelMat);
        arm1.position.set(0, 4.45, 0.25);
        arm1.rotation.x = -0.45;
        const bow = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.07, 0.22), bogieMat);
        bow.position.set(0, 5.22, -0.45);
        car.add(shroud, arm1, bow);
        disposables.push(shroud.geometry, arm1.geometry, bow.geometry);
      }
    }

    const bF = createDetailedBogie(bogieMat, steelWheelMat, wheelGeo, disposables);
    bF.position.z = -7.8;
    const bR = createDetailedBogie(bogieMat, steelWheelMat, wheelGeo, disposables);
    bR.position.z = 7.8;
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
    let cursorRearS = noseS;
    for (let i = 0; i < cars.length; i++) {
      const centerS = cursorRearS - dir * (carLen * 0.5);
      alignCarOnSpline(cars[i], route, centerS, 7.8, lateralOffset, facingForward);
      cursorRearS -= dir * (carLen + 0.75);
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
