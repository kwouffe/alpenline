import * as THREE from 'three';
import type { RouteData } from '../core/route.ts';
import { CONSIST_SPEC } from '../core/physics.ts';
import {
  createCoachLiveryTexture,
  createLightGlowSpriteTexture,
  createLocoSideTexture,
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

/** Build a detailed 2-axle bogie with real steel wheelsets and axleboxes */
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

export function buildAlpineExpressTrain(isAI = false): ArticulatedTrain {
  const root = new THREE.Group();
  const cars: THREE.Group[] = [];
  const disposables: Array<{ dispose(): void }> = [];

  const livery = createCoachLiveryTexture();
  const locoSide = createLocoSideTexture(isAI);
  const glowTex = createLightGlowSpriteTexture();
  disposables.push(livery.map, livery.emissiveMap, locoSide.map, locoSide.bumpMap, glowTex);

  // Glossy painted PBR materials taking full advantage of our PMREM sky IBL!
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

  // =========================================================================
  // CAR 0: STREAMLINED ALPINE ELECTRIC LOCOMOTIVE (Re 460 / Vectron, 19.2m)
  // =========================================================================
  const loco = new THREE.Group();
  const locoLen = CONSIST_SPEC.locoLengthM;
  const bodyW = 3.04;
  const bodyH = 2.86;

  // Underframe & equipment fairings
  const underframe = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.14, 0.68, locoLen - 1.4), darkSlateMat);
  underframe.position.set(0, 0.94, 0);
  loco.add(underframe);

  // Main textured PBR carbody with Re 460 louvers, doors, stripes & fleet number!
  const locoBodyMats = [
    locoSideMat, // +X
    locoSideMat, // -X
    coachRoofMat, // +Y
    bogieMat, // -Y
    locoRedMat, // +Z
    locoRedMat, // -Z
  ];
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, locoLen - 3.2), locoBodyMats);
  mainBody.position.set(0, 2.54, 0);
  mainBody.castShadow = !isAI;
  loco.add(mainBody);

  // Aerodynamic sloped front & rear noses (raked Swiss Re 460 profile)
  const frontLower = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.04, 1.38, 2.15), locoRedMat);
  frontLower.position.set(0, 1.82, -locoLen * 0.5 + 1.05);
  const frontMask = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.1, 1.54, 1.92), darkSlateMat);
  frontMask.position.set(0, 3.06, -locoLen * 0.5 + 1.38);
  frontMask.rotation.x = 0.28;

  // White nose chevron accent bar
  const noseStripe = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.02, 0.22, 0.12), silverTrimMat);
  noseStripe.position.set(0, 1.72, -locoLen * 0.5 - 0.01);

  // Panoramic glossy front windshield catching sky reflections
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.26, 1.12, 0.12), glassMat);
  windshield.position.set(0, 3.12, -locoLen * 0.5 + 0.44);
  windshield.rotation.x = 0.28;

  // Rear nose
  const rearLower = frontLower.clone();
  rearLower.position.z = locoLen * 0.5 - 1.05;
  const rearMask = frontMask.clone();
  rearMask.position.z = locoLen * 0.5 - 1.38;
  rearMask.rotation.x = -0.28;

  // Front plow, buffers & coupler hook
  const plow = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.22, 0.58, 0.62), darkSlateMat);
  plow.position.set(0, 0.54, -locoLen * 0.5 + 0.15);
  const bufGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.58, 10);
  bufGeo.rotateX(Math.PI / 2);
  const bufL = new THREE.Mesh(bufGeo, darkSlateMat);
  bufL.position.set(-0.88, 1.08, -locoLen * 0.5 - 0.14);
  const bufR = bufL.clone();
  bufR.position.x = 0.88;

  // Roof shroud + ceramic high-voltage insulators + busbar + raised diamond pantograph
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

  // Triple Swiss Headlight Cluster + luminous optical glow halos!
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

  // Volumetric soft-gradient headlight light-cones (dark/night/tunnel only)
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

  // Detailed Bo'Bo' Bogies with real steel wheelsets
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

  // =========================================================================
  // CARS 1..3: THREE ARTICULATED PANORAMIC PASSENGER COACHES (24.5m each)
  // =========================================================================
  const coachLen = CONSIST_SPEC.carLengthM;
  const coachGeo = new THREE.BoxGeometry(2.96, 2.95, coachLen);
  const coachMaterials = [
    coachSideMat,
    coachSideMat,
    coachRoofMat,
    bogieMat,
    coachEndMat,
    coachEndMat,
  ];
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
    for (const h of headlightHalos) {
      h.visible = beamMult > 0.01;
    }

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
