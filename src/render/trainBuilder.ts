import * as THREE from 'three';
import type { RouteData } from '../core/route.ts';
import { CONSIST_SPEC } from '../core/physics.ts';
import { createCoachLiveryTexture } from './textures.ts';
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

/**
 * Aligns a single rail vehicle of length `carLen` cleanly onto the track spline
 * by placing its front bogie and rear bogie on exact spline points so it articulates
 * around curves and banks accurately with superelevation cant.
 */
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

  // Direction from rear bogie to front bogie
  let tx = pF.x - pR.x;
  let ty = pF.y - pR.y;
  let tz = pF.z - pR.z;
  const tLen = Math.hypot(tx, ty, tz) || 1;
  tx /= tLen;
  ty /= tLen;
  tz /= tLen;

  // Use canted up vector from midpoint sample, re-orthogonalize right = forward x up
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

  // Re-orthogonalize up = right x forward -> Wait: forward x up = right, so up = right x forward?
  // Let's verify: forward=(0,0,-1), up=(0,1,0) -> forward x up = (1,0,0) = right.
  // right x forward = (1,0,0) x (0,0,-1) = (0,1,0) = up! Exact!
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

export function buildAlpineExpressTrain(isAI = false): ArticulatedTrain {
  const root = new THREE.Group();
  const cars: THREE.Group[] = [];
  const disposables: Array<{ dispose(): void }> = [];

  const livery = createCoachLiveryTexture();
  disposables.push(livery.map, livery.emissiveMap);

  // Materials
  const locoRedMat = new THREE.MeshStandardMaterial({
    color: isAI ? '#1f4e7a' : '#cf2e23', // Player = Swiss Vermilion Red, AI Express = Alpine Cobalt Blue!
    roughness: 0.3,
    metalness: 0.25,
  });
  const darkSlateMat = new THREE.MeshStandardMaterial({
    color: '#242a32',
    roughness: 0.55,
    metalness: 0.4,
  });
  const silverTrimMat = new THREE.MeshStandardMaterial({
    color: '#d8dee6',
    roughness: 0.28,
    metalness: 0.72,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#111b26',
    roughness: 0.1,
    metalness: 0.85,
  });
  const bogieMat = new THREE.MeshStandardMaterial({
    color: '#1c2026',
    roughness: 0.82,
    metalness: 0.45,
  });
  const headlightLensMat = new THREE.MeshBasicMaterial({ color: '#fff8db' });
  const taillightLensMat = new THREE.MeshBasicMaterial({ color: '#ff2b2b' });

  const coachSideMat = new THREE.MeshStandardMaterial({
    map: livery.map,
    emissiveMap: livery.emissiveMap,
    emissive: new THREE.Color('#ffcf8a'),
    emissiveIntensity: 0.15,
    roughness: 0.34,
    metalness: 0.2,
  });
  const coachEndMat = new THREE.MeshStandardMaterial({
    color: '#343b44',
    roughness: 0.6,
  });
  const coachRoofMat = new THREE.MeshStandardMaterial({
    color: '#5c6570',
    roughness: 0.48,
    metalness: 0.35,
  });

  disposables.push(
    locoRedMat,
    darkSlateMat,
    silverTrimMat,
    glassMat,
    bogieMat,
    headlightLensMat,
    taillightLensMat,
    coachSideMat,
    coachEndMat,
    coachRoofMat
  );

  // =========================================================================
  // CAR 0: STREAMLINED ALPINE ELECTRIC LOCOMOTIVE (19.2m)
  // Nose faces -Z in local car coordinates!
  // =========================================================================
  const loco = new THREE.Group();
  const locoLen = CONSIST_SPEC.locoLengthM;
  const bodyW = 3.04;
  const bodyH = 2.85;

  // Main chassis & underframe skirt
  const underframe = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.1, 0.72, locoLen - 1.2), darkSlateMat);
  underframe.position.set(0, 0.96, 0);
  loco.add(underframe);

  // Main carbody shell
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, locoLen - 3.0), locoRedMat);
  mainBody.position.set(0, 2.55, 0);
  mainBody.castShadow = !isAI;
  loco.add(mainBody);

  // Aerodynamic sloped front & rear noses (-Z front, +Z rear)
  const noseGeo = new THREE.BoxGeometry(bodyW - 0.06, bodyH - 0.2, 2.0);
  const frontLower = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.04, 1.35, 2.1), locoRedMat);
  frontLower.position.set(0, 1.82, -locoLen * 0.5 + 1.05);
  const frontUpper = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.12, 1.55, 1.9), darkSlateMat);
  frontUpper.position.set(0, 3.05, -locoLen * 0.5 + 1.35);
  frontUpper.rotation.x = 0.26; // Aerodynamic raked windshield angle!

  // Panoramic windshield glass
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.28, 1.15, 0.16), glassMat);
  windshield.position.set(0, 3.12, -locoLen * 0.5 + 0.42);
  windshield.rotation.x = 0.26;

  // Silver accent stripe along sides and nose chevron
  const stripeL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, locoLen - 1.8), silverTrimMat);
  stripeL.position.set(-bodyW * 0.5 - 0.01, 2.05, 0);
  const stripeR = stripeL.clone();
  stripeR.position.x = bodyW * 0.5 + 0.01;

  // Front plow / cowcatcher & twin buffers
  const plow = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.2, 0.62, 0.65), darkSlateMat);
  plow.position.set(0, 0.56, -locoLen * 0.5 + 0.15);
  const bufGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.55, 8);
  bufGeo.rotateX(Math.PI / 2);
  const bufL = new THREE.Mesh(bufGeo, darkSlateMat);
  bufL.position.set(-0.88, 1.08, -locoLen * 0.5 - 0.12);
  const bufR = bufL.clone();
  bufR.position.x = 0.88;

  // Roof shroud + HVAC + High-Voltage Busbar + Raised Pantograph reaching contact wire (+5.35m)
  const roof = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.45, 0.34, locoLen - 3.6), coachRoofMat);
  roof.position.set(0, 4.08, 0);

  // Raised Diamond Pantograph at rear of locomotive roof
  const pantoGroup = new THREE.Group();
  pantoGroup.position.set(0, 4.24, 4.6);
  const pantoBase = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 1.6), darkSlateMat);
  const armLower = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.9), silverTrimMat);
  armLower.position.set(0, 0.45, 0.4);
  armLower.rotation.x = -0.45;
  const armUpper = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.9), silverTrimMat);
  armUpper.position.set(0, 0.92, -0.1);
  armUpper.rotation.x = 0.42;
  const collectorBow = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.07, 0.26), darkSlateMat);
  collectorBow.position.set(0, 1.12, -0.78);
  pantoGroup.add(pantoBase, armLower, armUpper, collectorBow);

  // Triple Swiss/European Headlight Cluster (2 bottom LEDs + 1 upper center lamp)
  const lensGeo = new THREE.CircleGeometry(0.16, 12);
  const hlL = new THREE.Mesh(lensGeo, headlightLensMat);
  hlL.position.set(-0.92, 1.56, -locoLen * 0.5 - 0.02);
  hlL.rotation.y = Math.PI;
  const hlR = hlL.clone();
  hlR.position.x = 0.92;
  const hlTop = new THREE.Mesh(new THREE.CircleGeometry(0.13, 12), headlightLensMat);
  hlTop.position.set(0, 3.82, -locoLen * 0.5 + 0.65);
  hlTop.rotation.y = Math.PI;

  // Volumetric soft-gradient headlight light-cones (only visible in night / tunnel!)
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
  coneGeo.rotateX(-Math.PI / 2); // Point toward -Z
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

  // Real Three.js SpotLights illuminating rails, tunnel walls, and bridges at night!
  const headlightTarget = new THREE.Object3D();
  headlightTarget.position.set(0, 0.4, -locoLen * 0.5 - 55);
  const headlightSpotL = new THREE.SpotLight('#fff0cc', isAI ? 0 : 120, 180, Math.PI / 7, 0.55, 1.35);
  headlightSpotL.position.set(-0.85, 1.6, -locoLen * 0.5 - 0.2);
  headlightSpotL.target = headlightTarget;
  const headlightSpotR = new THREE.SpotLight('#fff0cc', isAI ? 0 : 120, 180, Math.PI / 7, 0.55, 1.35);
  headlightSpotR.position.set(0.85, 1.6, -locoLen * 0.5 - 0.2);
  headlightSpotR.target = headlightTarget;

  // Bogies (front & rear Bo'Bo')
  const bogieGeo = new THREE.BoxGeometry(2.4, 0.72, 3.6);
  const bogieF = new THREE.Mesh(bogieGeo, bogieMat);
  bogieF.position.set(0, 0.48, -5.4);
  const bogieR = new THREE.Mesh(bogieGeo, bogieMat);
  bogieR.position.set(0, 0.48, 5.4);

  loco.add(
    frontLower,
    frontUpper,
    windshield,
    stripeL,
    stripeR,
    plow,
    bufL,
    bufR,
    roof,
    pantoGroup,
    hlL,
    hlR,
    hlTop,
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
    noseGeo,
    frontLower.geometry,
    frontUpper.geometry,
    windshield.geometry,
    stripeL.geometry,
    plow.geometry,
    bufGeo,
    roof.geometry,
    pantoBase.geometry,
    armLower.geometry,
    collectorBow.geometry,
    lensGeo,
    hlTop.geometry,
    coneGeo,
    coneMat,
    bogieGeo
  );

  // =========================================================================
  // CARS 1..3: THREE ARTICULATED PANORAMIC PASSENGER COACHES (24.5m each)
  // =========================================================================
  const coachLen = CONSIST_SPEC.carLengthM;
  const coachGeo = new THREE.BoxGeometry(2.96, 2.95, coachLen);
  const coachMaterials = [
    coachSideMat, // +X right side
    coachSideMat, // -X left side
    coachRoofMat, // +Y roof
    bogieMat, // -Y floor
    coachEndMat, // +Z rear end
    coachEndMat, // -Z front end
  ];
  const coachRoofPodGeo = new THREE.BoxGeometry(2.1, 0.32, 6.2);
  const bellowsGeo = new THREE.BoxGeometry(2.1, 2.55, 1.15);
  const coachBogieGeo = new THREE.BoxGeometry(2.3, 0.68, 3.3);
  disposables.push(coachGeo, coachRoofPodGeo, bellowsGeo, coachBogieGeo);

  const coachCount = isAI ? 2 : CONSIST_SPEC.coachCount;
  for (let i = 0; i < coachCount; i++) {
    const coach = new THREE.Group();
    const shell = new THREE.Mesh(coachGeo, coachMaterials);
    shell.position.set(0, 2.48, 0);
    shell.castShadow = !isAI;

    const hvac1 = new THREE.Mesh(coachRoofPodGeo, coachRoofMat);
    hvac1.position.set(0, 4.05, -5.5);
    const hvac2 = hvac1.clone();
    hvac2.position.z = 5.5;

    const bellows = new THREE.Mesh(bellowsGeo, bogieMat);
    bellows.position.set(0, 2.35, -coachLen * 0.5 - 0.45);

    const bF = new THREE.Mesh(coachBogieGeo, bogieMat);
    bF.position.set(0, 0.48, -8.5);
    const bR = new THREE.Mesh(coachBogieGeo, bogieMat);
    bR.position.set(0, 0.48, 8.5);

    coach.add(shell, hvac1, hvac2, bellows, bF, bR);

    // Twin red tail lights on the very last coach!
    if (i === coachCount - 1) {
      const tlL = new THREE.Mesh(lensGeo, taillightLensMat);
      tlL.position.set(-0.92, 1.65, coachLen * 0.5 + 0.03);
      const tlR = tlL.clone();
      tlR.position.x = 0.92;
      coach.add(tlL, tlR);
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
    // Car 0 (Locomotive) nose is at noseS -> center is noseS - dir * (locoLen * 0.5)
    let cursorRearS = noseS - dir * CONSIST_SPEC.locoLengthM;
    const locoCenterS = noseS - dir * (CONSIST_SPEC.locoLengthM * 0.5);
    alignCarOnSpline(cars[0], route, locoCenterS, 5.4, lateralOffset, facingForward);

    for (let i = 1; i < cars.length; i++) {
      cursorRearS -= dir * CONSIST_SPEC.gapM;
      const carCenterS = cursorRearS - dir * (CONSIST_SPEC.carLengthM * 0.5);
      alignCarOnSpline(cars[i], route, carCenterS, 8.5, lateralOffset, facingForward);
      cursorRearS -= dir * CONSIST_SPEC.carLengthM;
    }

    // Headlight beam intensity & volumetric cone opacity
    const beamMult = headlightsMode === 2 ? 1.0 : headlightsMode === 1 ? 0.42 : 0.0;
    const activeGlow = Math.max(0.15, nightOrTunnelGlow);
    if (!isAI) {
      const spotInt = beamMult * (35 + activeGlow * 260);
      headlightSpotL.intensity = spotInt;
      headlightSpotR.intensity = spotInt;
    }
    const coneOp = beamMult * Math.max(0, nightOrTunnelGlow - 0.35) * 0.14;
    for (const c of headlightCones) {
      c.visible = beamMult > 0.01 && nightOrTunnelGlow > 0.4;
      (c.material as THREE.MeshBasicMaterial).opacity = isAI ? Math.min(0.08, coneOp + 0.04) : coneOp;
    }
    headlightLensMat.color.set(beamMult > 0 ? '#fff7d6' : '#3a3c42');

    // Warm passenger cabin window glow at night / dusk / inside tunnel
    coachSideMat.emissiveIntensity = 0.18 + nightOrTunnelGlow * 1.45;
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
