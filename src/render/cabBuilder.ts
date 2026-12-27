import * as THREE from 'three';
import type { TrainControls, TrainPhysicsState } from '../types.ts';
import { createConsoleTexture } from './textures.ts';

export interface LocomotiveCab {
  root: THREE.Group;
  update(physics: TrainPhysicsState, controls: TrainControls, awsActive: boolean, nightFactor: number): void;
  setVisible(visible: boolean): void;
  dispose(): void;
}

/**
 * First-person 3D Locomotive Driver Cab mounted directly in front of the driver's eye point.
 * Features sculpted dark-metallic windshield pillars, sun visor, dual animated windshield wipers,
 * brushed slate control desk, animated 3D Power/Dynamic & Air Brake handles, and glowing status LEDs.
 */
export function buildLocomotiveCab(): LocomotiveCab {
  const root = new THREE.Group();
  const disposables: Array<{ dispose(): void }> = [];

  const consoleTex = createConsoleTexture();
  disposables.push(consoleTex);

  const frameMat = new THREE.MeshStandardMaterial({
    color: '#1b2027',
    roughness: 0.62,
    metalness: 0.35,
  });
  const deskMat = new THREE.MeshStandardMaterial({
    map: consoleTex,
    roughness: 0.55,
    metalness: 0.38,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#9aa4b0',
    roughness: 0.3,
    metalness: 0.8,
  });
  const throttleGripMat = new THREE.MeshStandardMaterial({
    color: '#c93326',
    roughness: 0.42,
    metalness: 0.15,
  });
  const brakeGripMat = new THREE.MeshStandardMaterial({
    color: '#2e6da4',
    roughness: 0.42,
    metalness: 0.15,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: '#0e1114',
    roughness: 0.85,
  });

  disposables.push(frameMat, deskMat, steelMat, throttleGripMat, brakeGripMat, rubberMat);

  // Subtle cab interior desk ambient fill light so levers & console read clearly at night & in tunnels
  const cabLamp = new THREE.PointLight('#ffdca8', 0.45, 3.2, 1.5);
  cabLamp.position.set(0, 0.35, -0.55);
  root.add(cabLamp);

  // =========================================================================
  // 1. PANORAMIC WINDSHIELD MULLIONS, ROOF HEADER & SUN VISOR
  // Camera sits at local (0, 0, 0), looking toward -Z!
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

  // Slim center mullion bar (offset subtly so central track view stays crystal clear!)
  const sunVisor = new THREE.Mesh(
    new THREE.BoxGeometry(1.05, 0.12, 0.02),
    new THREE.MeshStandardMaterial({ color: '#11161d', transparent: true, opacity: 0.72, roughness: 0.2 })
  );
  sunVisor.position.set(0, 0.56, -0.96);
  sunVisor.rotation.x = 0.18;

  root.add(headerBar, pillarL, pillarR, sunVisor);
  disposables.push(headerBar.geometry, pillarL.geometry, sunVisor.geometry, sunVisor.material as THREE.Material);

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
  // 3. SCULPTED DRIVER DESK & BACKLIT INSTRUMENT GLOW
  // =========================================================================
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.14, 0.76), deskMat);
  deskTop.position.set(0, -0.44, -0.92);
  deskTop.rotation.x = 0.1;

  const instrumentHood = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.18, 0.34), frameMat);
  instrumentHood.position.set(0, -0.33, -1.06);
  instrumentHood.rotation.x = 0.22;

  // Embedded glowing ETCS screen bezel on the physical desk
  const etcsScreenMat = new THREE.MeshBasicMaterial({ color: '#112233' });
  const etcsScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.14), etcsScreenMat);
  etcsScreen.position.set(0, -0.32, -0.885);
  etcsScreen.rotation.x = -0.35;

  // Physical glowing annunciator LEDs along console brow
  const ledGeo = new THREE.BoxGeometry(0.055, 0.022, 0.015);
  const slipLedMat = new THREE.MeshBasicMaterial({ color: '#2b2010' });
  const awsLedMat = new THREE.MeshBasicMaterial({ color: '#2e1c10' });
  const doorLedMat = new THREE.MeshBasicMaterial({ color: '#102b20' });
  const emrgLedMat = new THREE.MeshBasicMaterial({ color: '#331010' });

  const ledSlip = new THREE.Mesh(ledGeo, slipLedMat);
  ledSlip.position.set(-0.34, -0.305, -0.885);
  const ledAws = new THREE.Mesh(ledGeo, awsLedMat);
  ledAws.position.set(-0.26, -0.305, -0.885);
  const ledDoor = new THREE.Mesh(ledGeo, doorLedMat);
  ledDoor.position.set(0.26, -0.305, -0.885);
  const ledEmrg = new THREE.Mesh(ledGeo, emrgLedMat);
  ledEmrg.position.set(0.34, -0.305, -0.885);

  root.add(deskTop, instrumentHood, etcsScreen, ledSlip, ledAws, ledDoor, ledEmrg);
  disposables.push(
    deskTop.geometry,
    instrumentHood.geometry,
    etcsScreen.geometry,
    etcsScreenMat,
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
  const powerSlot = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.02, 0.24), rubberMat);
  powerSlot.position.set(-0.46, -0.37, -0.78);
  const powerStem = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.16, 8), steelMat);
  powerStem.position.set(0, 0.08, 0);
  const powerHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.13, 10), throttleGripMat);
  powerHandle.rotation.z = Math.PI / 2;
  powerHandle.position.set(0, 0.16, 0);
  powerPivot.add(powerStem, powerHandle);

  const brakePivot = new THREE.Group();
  brakePivot.position.set(0.46, -0.39, -0.78);
  const brakeSlot = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.02, 0.24), rubberMat);
  brakeSlot.position.set(0.46, -0.37, -0.78);
  const brakeStem = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.16, 8), steelMat);
  brakeStem.position.set(0, 0.08, 0);
  const brakeHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.13, 10), brakeGripMat);
  brakeHandle.rotation.z = Math.PI / 2;
  brakeHandle.position.set(0, 0.16, 0);
  brakePivot.add(brakeStem, brakeHandle);

  root.add(powerSlot, powerPivot, brakeSlot, brakePivot);
  disposables.push(
    powerSlot.geometry,
    powerStem.geometry,
    powerHandle.geometry,
    brakeSlot.geometry,
    brakeStem.geometry,
    brakeHandle.geometry
  );

  const update = (
    physics: TrainPhysicsState,
    controls: TrainControls,
    awsActive: boolean,
    nightFactor: number
  ): void => {
    // Animate 3D levers smoothly mirroring real handle inputs
    powerPivot.rotation.x = -controls.powerLever * 0.58;
    const brakeVisual = controls.emergency ? 1.25 : controls.airBrakeLever;
    brakePivot.rotation.x = -0.35 + brakeVisual * 0.82;

    // Opposed pantograph-style windshield wipers: parked flat outward along bottom sill (±1.42 rad)
    // leaving 100% of the windshield unobstructed when OFF, sweeping smoothly inward when ON!
    const sweep = Math.sin(physics.wiperPhase * 0.5); // 0 -> 1 -> 0
    wiperPivotL.rotation.z = 1.42 - sweep * 1.65;
    wiperPivotR.rotation.z = -1.42 + sweep * 1.65;

    // Console status LEDs
    const blinkFast = Math.floor(performance.now() / 220) % 2 === 0;
    slipLedMat.color.set(physics.isSlipping && blinkFast ? '#ffb82e' : '#2b2010');
    awsLedMat.color.set(awsActive && blinkFast ? '#ff9d24' : '#2e1c10');
    doorLedMat.color.set(physics.doorState === 'closed' ? '#1c6e46' : '#3cff96');
    emrgLedMat.color.set(controls.emergency ? '#ff2d2d' : '#331010');

    // Cab ambient backlight subtly brighter in tunnels/night
    cabLamp.intensity = 0.25 + nightFactor * 0.65;
    etcsScreenMat.color.set(nightFactor > 0.4 ? '#193b59' : '#122536');
  };

  return {
    root,
    update,
    setVisible: (v: boolean) => {
      root.visible = v;
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
