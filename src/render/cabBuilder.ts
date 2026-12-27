import * as THREE from 'three';
import type { TrainControls, TrainPhysicsState } from '../types.ts';
import { createCabDmiScreenTexture, createConsoleTexture } from './textures.ts';

export interface LocomotiveCab {
  root: THREE.Group;
  setTrainStyle(isJapan: boolean, trainCode: string): void;
  update(
    physics: TrainPhysicsState,
    controls: TrainControls,
    awsActive: boolean,
    nightFactor: number,
    isRaining: boolean,
    elapsedSec: number
  ): void;
  setVisible(visible: boolean): void;
  dispose(): void;
}

/**
 * High-detail 1st-person 3D Locomotive Driver Cab:
 * - Sculpted brushed-aluminum driver desk with high-res backlit ETCS / ATC-NS DMI display & dual analog dials
 * - Chrome grab handles, beveled windshield mullions, sun visor, dual outward-parked windshield wipers
 * - Animated 3D Power/Dynamic & Air Brake handles with notched guide gates
 * - Real-time GLSL windshield raindrop shader that dynamically clears along the wiper arc!
 */
export function buildLocomotiveCab(): LocomotiveCab {
  const root = new THREE.Group();
  const disposables: Array<{ dispose(): void }> = [];

  const consoleTex = createConsoleTexture();
  let dmiScreenTex = createCabDmiScreenTexture(false, 'IC-81');
  let activeCabStyleKey = 'alpine:IC-81';
  disposables.push(consoleTex);

  const frameMat = new THREE.MeshStandardMaterial({
    color: '#1b2027',
    roughness: 0.52,
    metalness: 0.42,
  });
  const deskMat = new THREE.MeshStandardMaterial({
    map: consoleTex,
    roughness: 0.48,
    metalness: 0.46,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#b8c3cf',
    roughness: 0.22,
    metalness: 0.88,
  });
  const throttleGripMat = new THREE.MeshStandardMaterial({
    color: '#c93326',
    roughness: 0.36,
    metalness: 0.2,
  });
  const brakeGripMat = new THREE.MeshStandardMaterial({
    color: '#2e6da4',
    roughness: 0.36,
    metalness: 0.2,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: '#0e1114',
    roughness: 0.85,
  });

  disposables.push(frameMat, deskMat, steelMat, throttleGripMat, brakeGripMat, rubberMat);

  const cabLamp = new THREE.PointLight('#ffdca8', 0.45, 3.2, 1.5);
  cabLamp.position.set(0, 0.35, -0.55);
  root.add(cabLamp);

  // =========================================================================
  // 1. PANORAMIC WINDSHIELD MULLIONS, CHROME GRAB HANDLES & SUN VISOR
  // =========================================================================
  const headerBar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 0.38), frameMat);
  headerBar.position.set(0, 0.68, -1.05);

  const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.35, 0.18), frameMat);
  pillarL.position.set(-1.18, 0.05, -1.05);
  pillarL.rotation.x = 0.24;
  pillarL.rotation.z = -0.06;

  const pillarR = pillarL.clone();
  pillarR.position.x = 1.18;
  pillarR.rotation.z = 0.06;

  // Sleek metallic cab grab handles along left & right pillars
  const grabGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.42, 8);
  const grabL = new THREE.Mesh(grabGeo, steelMat);
  grabL.position.set(-1.07, 0.06, -0.98);
  grabL.rotation.x = 0.24;
  const grabR = grabL.clone();
  grabR.position.x = 1.07;

  const sunVisor = new THREE.Mesh(
    new THREE.BoxGeometry(1.05, 0.11, 0.02),
    new THREE.MeshStandardMaterial({ color: '#10151c', transparent: true, opacity: 0.72, roughness: 0.18 })
  );
  sunVisor.position.set(0, 0.56, -0.96);
  sunVisor.rotation.x = 0.18;

  // =========================================================================
  // 1B. GLSL WINDSHIELD RAINDROP GLASS OVERLAY (CLEARS WITH WIPER SWEEP!)
  // =========================================================================
  const rainGlassUniforms = {
    uTime: { value: 0 },
    uRainIntensity: { value: 0 },
    uWiperActive: { value: 0 },
  };
  const rainGlassMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: rainGlassUniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uRainIntensity;
      uniform float uWiperActive;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(234.34, 435.345));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      void main() {
        if (uRainIntensity < 0.01) discard;

        // Fine glassy raindrops streaking down the windshield
        vec2 grid = vec2(44.0, 22.0);
        vec2 uv = vUv * grid;
        float colShift = hash21(vec2(floor(uv.x), 1.0));
        uv.y += uTime * (1.6 + colShift * 1.1) + colShift * 12.0;

        vec2 cellId = floor(uv);
        vec2 f = fract(uv) - 0.5;
        float rnd = hash21(cellId);
        float dropMask = 0.0;
        if (rnd > 0.62) {
          float dx = (rnd - 0.8) * 0.4;
          vec2 dPos = f - vec2(dx, 0.0);
          dPos.y *= 0.36; // Sleek vertical water droplet streak
          float dist = length(dPos);
          dropMask = smoothstep(0.11, 0.02, dist) * 0.28;
        }

        // Wiper clear zone across center windshield when wipers are ON
        vec2 cUv = vUv - vec2(0.5, 0.15);
        float inWiperArc = 1.0 - smoothstep(0.32, 0.48, length(cUv * vec2(0.85, 1.1)));
        float wipeFactor = 1.0 - uWiperActive * inWiperArc * 0.88;

        float alpha = (dropMask + 0.035 * (1.0 - inWiperArc)) * uRainIntensity * wipeFactor;
        gl_FragColor = vec4(0.84, 0.91, 0.98, alpha);
      }
    `,
  });
  const windshieldOverlay = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 1.08), rainGlassMat);
  windshieldOverlay.position.set(0, 0.16, -1.12);
  windshieldOverlay.rotation.x = 0.24;

  root.add(headerBar, pillarL, pillarR, grabL, grabR, sunVisor, windshieldOverlay);
  disposables.push(
    headerBar.geometry,
    pillarL.geometry,
    grabGeo,
    sunVisor.geometry,
    sunVisor.material as THREE.Material,
    windshieldOverlay.geometry,
    rainGlassMat
  );

  // =========================================================================
  // 2. DUAL ANIMATED WINDSHIELD WIPERS (parked flat along bottom sill when OFF)
  // =========================================================================
  const wiperPivotL = new THREE.Group();
  wiperPivotL.position.set(-0.56, -0.35, -1.14);
  wiperPivotL.rotation.x = 0.24;

  const wiperPivotR = new THREE.Group();
  wiperPivotR.position.set(0.56, -0.35, -1.14);
  wiperPivotR.rotation.x = 0.24;

  const armGeo = new THREE.BoxGeometry(0.011, 0.44, 0.01);
  const bladeGeo = new THREE.BoxGeometry(0.015, 0.36, 0.014);

  for (const pivot of [wiperPivotL, wiperPivotR]) {
    const arm = new THREE.Mesh(armGeo, rubberMat);
    arm.position.set(0, 0.22, 0);
    const blade = new THREE.Mesh(bladeGeo, rubberMat);
    blade.position.set(0, 0.42, -0.008);
    pivot.add(arm, blade);
    root.add(pivot);
  }
  disposables.push(armGeo, bladeGeo);

  // =========================================================================
  // 3. SCULPTED DRIVER DESK, HIGH-RES 3D ETCS DISPLAY & ANALOG MANOMETERS
  // =========================================================================
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.14, 0.78), deskMat);
  deskTop.position.set(0, -0.44, -0.92);
  deskTop.rotation.x = 0.1;

  const instrumentHood = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.19, 0.36), frameMat);
  instrumentHood.position.set(0, -0.33, -1.06);
  instrumentHood.rotation.x = 0.22;

  const etcsScreenMat = new THREE.MeshBasicMaterial({ map: dmiScreenTex });
  const etcsScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.16), etcsScreenMat);
  etcsScreen.position.set(0, -0.318, -0.875);
  etcsScreen.rotation.x = -0.35;

  // Flanking chrome-bezel analog pneumatic pressure dials (CG / CF)
  const dialBezelGeo = new THREE.CylinderGeometry(0.044, 0.044, 0.016, 14);
  dialBezelGeo.rotateX(Math.PI / 2 - 0.35);
  const dialFaceMat = new THREE.MeshBasicMaterial({ color: '#1b2c3d' });
  for (const dx of [-0.42, 0.42]) {
    const bezel = new THREE.Mesh(dialBezelGeo, steelMat);
    bezel.position.set(dx, -0.325, -0.89);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.036, 12), dialFaceMat);
    face.position.set(dx, -0.321, -0.881);
    face.rotation.x = -0.35;
    root.add(bezel, face);
    disposables.push(face.geometry);
  }

  // Physical glowing annunciator LEDs along console brow
  const ledGeo = new THREE.BoxGeometry(0.055, 0.022, 0.015);
  const slipLedMat = new THREE.MeshBasicMaterial({ color: '#2b2010' });
  const awsLedMat = new THREE.MeshBasicMaterial({ color: '#2e1c10' });
  const doorLedMat = new THREE.MeshBasicMaterial({ color: '#102b20' });
  const emrgLedMat = new THREE.MeshBasicMaterial({ color: '#331010' });

  const ledSlip = new THREE.Mesh(ledGeo, slipLedMat);
  ledSlip.position.set(-0.34, -0.295, -0.885);
  const ledAws = new THREE.Mesh(ledGeo, awsLedMat);
  ledAws.position.set(-0.26, -0.295, -0.885);
  const ledDoor = new THREE.Mesh(ledGeo, doorLedMat);
  ledDoor.position.set(0.26, -0.295, -0.885);
  const ledEmrg = new THREE.Mesh(ledGeo, emrgLedMat);
  ledEmrg.position.set(0.34, -0.295, -0.885);

  root.add(deskTop, instrumentHood, etcsScreen, ledSlip, ledAws, ledDoor, ledEmrg);
  disposables.push(
    deskTop.geometry,
    instrumentHood.geometry,
    etcsScreen.geometry,
    etcsScreenMat,
    dialBezelGeo,
    dialFaceMat,
    ledGeo,
    slipLedMat,
    awsLedMat,
    doorLedMat,
    emrgLedMat
  );

  // =========================================================================
  // 4. ANIMATED 3D POWER/DYNAMIC LEVER (LEFT) & AIR BRAKE HANDLE (RIGHT)
  // =========================================================================
  const powerPivot = new THREE.Group();
  powerPivot.position.set(-0.46, -0.39, -0.78);
  const powerSlot = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.022, 0.25), rubberMat);
  powerSlot.position.set(-0.46, -0.37, -0.78);
  const powerPlate = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.012, 0.28), steelMat);
  powerPlate.position.set(-0.46, -0.375, -0.78);
  const powerStem = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.16, 8), steelMat);
  powerStem.position.set(0, 0.08, 0);
  const powerHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.13, 10), throttleGripMat);
  powerHandle.rotation.z = Math.PI / 2;
  powerHandle.position.set(0, 0.16, 0);
  powerPivot.add(powerStem, powerHandle);

  const brakePivot = new THREE.Group();
  brakePivot.position.set(0.46, -0.39, -0.78);
  const brakeSlot = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.022, 0.25), rubberMat);
  brakeSlot.position.set(0.46, -0.37, -0.78);
  const brakePlate = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.012, 0.28), steelMat);
  brakePlate.position.set(0.46, -0.375, -0.78);
  const brakeStem = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.16, 8), steelMat);
  brakeStem.position.set(0, 0.08, 0);
  const brakeHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.13, 10), brakeGripMat);
  brakeHandle.rotation.z = Math.PI / 2;
  brakeHandle.position.set(0, 0.16, 0);
  brakePivot.add(brakeStem, brakeHandle);

  root.add(powerPlate, powerSlot, powerPivot, brakePlate, brakeSlot, brakePivot);
  disposables.push(
    powerSlot.geometry,
    powerPlate.geometry,
    powerStem.geometry,
    powerHandle.geometry,
    brakeSlot.geometry,
    brakePlate.geometry,
    brakeStem.geometry,
    brakeHandle.geometry
  );

  const update = (
    physics: TrainPhysicsState,
    controls: TrainControls,
    awsActive: boolean,
    nightFactor: number,
    isRaining: boolean,
    elapsedSec: number
  ): void => {
    powerPivot.rotation.x = -controls.powerLever * 0.58;
    const brakeVisual = controls.emergency ? 1.25 : controls.airBrakeLever;
    brakePivot.rotation.x = -0.35 + brakeVisual * 0.82;

    const sweep = Math.sin(physics.wiperPhase * 0.5);
    wiperPivotL.rotation.z = 1.42 - sweep * 1.65;
    wiperPivotR.rotation.z = -1.42 + sweep * 1.65;

    // Update animated windshield raindrop shader (clears inside tunnels and along wiper arc!)
    rainGlassUniforms.uTime.value = elapsedSec;
    const rainOnGlass = isRaining ? Math.max(0, 1 - physics.tunnelFactor * 1.1) : 0;
    rainGlassUniforms.uRainIntensity.value = rainOnGlass;
    rainGlassUniforms.uWiperActive.value = controls.wipers ? 1.0 : 0.0;
    windshieldOverlay.visible = rainOnGlass > 0.02;

    const blinkFast = Math.floor(performance.now() / 220) % 2 === 0;
    slipLedMat.color.set(physics.isSlipping && blinkFast ? '#ffb82e' : '#2b2010');
    awsLedMat.color.set(awsActive && blinkFast ? '#ff9d24' : '#2e1c10');
    doorLedMat.color.set(physics.doorState === 'closed' ? '#1c6e46' : '#3cff96');
    emrgLedMat.color.set(controls.emergency ? '#ff2d2d' : '#331010');

    cabLamp.intensity = 0.28 + nightFactor * 0.68;
  };

  const setTrainStyle = (isJapan: boolean, trainCode: string): void => {
    const key = `${isJapan ? 'japan' : 'alpine'}:${trainCode}`;
    if (key === activeCabStyleKey) return;
    activeCabStyleKey = key;
    const prev = dmiScreenTex;
    dmiScreenTex = createCabDmiScreenTexture(isJapan, trainCode);
    etcsScreenMat.map = dmiScreenTex;
    etcsScreenMat.needsUpdate = true;
    prev.dispose();
  };

  return {
    root,
    setTrainStyle,
    update,
    setVisible: (v: boolean) => {
      root.visible = v;
    },
    dispose: () => {
      dmiScreenTex.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
