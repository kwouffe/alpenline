import * as THREE from 'three';
import type {
  AITrainState,
  CameraMode,
  QualityPreset,
  ScenarioDef,
  SignalingState,
  TrainControls,
  TrainPhysicsState,
} from '../types.ts';
import type { RouteData } from '../core/route.ts';
import { SkyAndWeatherSystem } from './skyWeather.ts';
import { buildAlpineWorld, sampleToMatrix4 } from './worldBuilder.ts';
import type { BuiltWorld } from './worldBuilder.ts';
import { buildAlpineExpressTrain } from './trainBuilder.ts';
import type { ArticulatedTrain } from './trainBuilder.ts';
import { buildLocomotiveCab } from './cabBuilder.ts';
import type { LocomotiveCab } from './cabBuilder.ts';
import { getLang } from '../i18n.ts';

export class SceneManager {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly skyWeather: SkyAndWeatherSystem;

  private world: BuiltWorld | null = null;
  private playerTrain: ArticulatedTrain;
  private aiTrain: ArticulatedTrain;
  private cab: LocomotiveCab;

  private currentWeatherBuilt: string | null = null;
  private quality: QualityPreset = 'high';
  cameraMode: CameraMode = 'cab';

  // User touch/mouse camera look/orbit offsets
  private lookYaw = 0;
  private lookPitch = 0;
  private orbitYaw = 0.45;
  private orbitPitch = 0.24;
  private orbitDistance = 26;

  private readonly route: RouteData;
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpLook = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, route: RouteData) {
    this.route = route;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.12, 3400);
    this.skyWeather = new SkyAndWeatherSystem(this.scene);

    this.playerTrain = buildAlpineExpressTrain(false);
    this.aiTrain = buildAlpineExpressTrain(true);
    this.cab = buildLocomotiveCab();

    this.scene.add(this.playerTrain.root);
    this.scene.add(this.aiTrain.root);
    this.scene.add(this.cab.root);

    this.applyQuality('high');
    this.handleResize();
    window.addEventListener('resize', this.handleResize);
  }

  loadScenarioEnvironment(scenario: ScenarioDef): void {
    this.skyWeather.applyScenario(scenario);

    // Rebuild static world meshes when weather biome OR language (3D signage) changes
    const biomeKey = `${scenario.weather}:${getLang()}`;
    if (this.currentWeatherBuilt !== biomeKey) {
      if (this.world) {
        this.scene.remove(this.world.root);
        this.world.dispose();
      }
      this.world = buildAlpineWorld(this.route, scenario.weather);
      this.scene.add(this.world.root);
      this.currentWeatherBuilt = biomeKey;
    }
  }

  applyQuality(preset: QualityPreset): void {
    this.quality = preset;
    const rawDpr = window.devicePixelRatio || 1;
    const targetDpr =
      preset === 'high' ? Math.min(rawDpr, 2.0) : preset === 'medium' ? Math.min(rawDpr, 1.45) : 1.0;
    this.renderer.setPixelRatio(targetDpr);
    const shadows = preset === 'high';
    this.renderer.shadowMap.enabled = shadows;
    this.skyWeather.setShadowsEnabled(shadows);
    this.handleResize();
  }

  getQuality(): QualityPreset {
    return this.quality;
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.lookYaw = 0;
    this.lookPitch = 0;
  }

  cycleCameraMode(): CameraMode {
    const order: CameraMode[] = ['cab', 'chase', 'drone', 'nose'];
    const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.setCameraMode(next);
    return next;
  }

  adjustLook(dx: number, dy: number): void {
    if (this.cameraMode === 'cab' || this.cameraMode === 'nose') {
      this.lookYaw = Math.max(-0.65, Math.min(0.65, this.lookYaw - dx * 0.004));
      this.lookPitch = Math.max(-0.28, Math.min(0.32, this.lookPitch - dy * 0.003));
    } else {
      this.orbitYaw -= dx * 0.006;
      this.orbitPitch = Math.max(0.06, Math.min(0.95, this.orbitPitch + dy * 0.0045));
    }
  }

  /**
   * Live scenic 3D background camera for the Title / Scenario Selection Screen:
   * glides gracefully alongside the Alpine Express crossing the grand curved stone viaduct!
   */
  renderMenuFlyover(elapsedSec: number, dt: number, scenario: ScenarioDef): void {
    const demoS = 2640 + ((elapsedSec * 16.5) % 420);
    const isNight = scenario.weather === 'night';
    const glow = isNight ? 1.0 : 0.15;

    this.cab.setVisible(false);
    this.playerTrain.setVisible(true);
    this.playerTrain.updatePose(this.route, demoS, 0, true, 2, glow);
    this.aiTrain.setVisible(true);
    this.aiTrain.updatePose(this.route, 3050 - ((elapsedSec * 19) % 480), this.route.adjacentTrackOffset, false, 2, glow);

    const sp = this.route.spline.sampleAt(demoS - 14);
    const rx = Math.cos(sp.heading);
    const rz = Math.sin(sp.heading);
    const angle = Math.sin(elapsedSec * 0.18) * 0.35;

    const camLat = -32 - Math.cos(angle) * 10;
    const camAhead = 26 + Math.sin(angle) * 14;
    this.camera.position.set(
      sp.x + rx * camLat + sp.tx * camAhead,
      sp.y + 12.5 + Math.sin(elapsedSec * 0.25) * 2.0,
      sp.z + rz * camLat + sp.tz * camAhead
    );
    // Slight look offset frames the train & stone viaduct heroically in the open right side on desktop
    this.camera.lookAt(sp.x - sp.tx * 8, sp.y + 1.8, sp.z - sp.tz * 8);
    this.camera.fov = 52;
    this.camera.updateProjectionMatrix();

    if (this.world) {
      this.world.updateDynamic(demoS, {}, isNight, elapsedSec, dt);
    }
    this.skyWeather.update(this.camera.position, 0, dt, elapsedSec);
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Main simulation frame render update.
   */
  renderSimulation(
    physics: TrainPhysicsState,
    controls: TrainControls,
    sigState: SignalingState,
    aiTrain: AITrainState,
    scenario: ScenarioDef,
    elapsedSec: number,
    dt: number
  ): void {
    const isNight = scenario.weather === 'night';
    const nightOrTunnel = Math.max(isNight ? 1.0 : 0.0, physics.tunnelFactor);

    // 1. Update player & AI train poses
    this.playerTrain.setVisible(this.cameraMode !== 'cab');
    this.playerTrain.updatePose(this.route, physics.s, 0, true, controls.headlights, nightOrTunnel);

    this.aiTrain.setVisible(aiTrain.active);
    if (aiTrain.active) {
      this.aiTrain.updatePose(
        this.route,
        aiTrain.s,
        this.route.adjacentTrackOffset,
        false,
        2,
        Math.max(nightOrTunnel, 0.3)
      );
    }

    // 2. Position Camera & 3D Cab based on active CameraMode
    const noseSp = this.route.spline.sampleAt(physics.s - 1.5);
    const eyeHeight = 3.12 + physics.cabBounce;
    const eyeLat = physics.cabSway;

    // Gentle speed-responsive FOV boost (60° -> 68°) for thrilling sense of speed
    const targetFov =
      this.cameraMode === 'cab' || this.cameraMode === 'nose'
        ? 60 + Math.min(8, Math.abs(physics.speedKmh) * 0.065)
        : 54;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
      this.camera.updateProjectionMatrix();
    }

    if (this.cameraMode === 'cab') {
      this.cab.setVisible(true);
      // Keep player locomotive headlights active even while loco exterior shell is hidden!
      this.playerTrain.setVisible(true);
      // Hide only car 0 exterior shell mesh inside cab view? Keep loco hidden except headlights by positioning camera cleanly ahead of loco nose interior!
      this.playerTrain.cars[0].visible = false;
      for (let i = 1; i < this.playerTrain.cars.length; i++) {
        this.playerTrain.cars[i].visible = true;
      }

      const eyeX = noseSp.x + noseSp.rx * eyeLat + noseSp.ux * eyeHeight;
      const eyeY = noseSp.y + noseSp.ry * eyeLat + noseSp.uy * eyeHeight;
      const eyeZ = noseSp.z + noseSp.rz * eyeLat + noseSp.uz * eyeHeight;

      this.tmpMat.copy(
        sampleToMatrix4(
          eyeX,
          eyeY,
          eyeZ,
          noseSp.rx,
          noseSp.ry,
          noseSp.rz,
          noseSp.ux,
          noseSp.uy,
          noseSp.uz,
          noseSp.tx,
          noseSp.ty,
          noseSp.tz,
          this.tmpMat
        )
      );
      this.tmpQuat.setFromRotationMatrix(this.tmpMat);

      // Mount 3D cab rigidly to loco frame (with suspension bounce & sway)
      this.cab.root.position.set(eyeX, eyeY, eyeZ);
      this.cab.root.quaternion.copy(this.tmpQuat);
      this.cab.update(physics, controls, sigState.aws.active, nightOrTunnel);

      // Apply user head-look yaw/pitch on top of cab orientation
      this.camera.position.set(eyeX, eyeY, eyeZ);
      this.camera.quaternion.copy(this.tmpQuat);
      if (Math.abs(this.lookYaw) > 0.001 || Math.abs(this.lookPitch) > 0.001) {
        const lookEuler = new THREE.Euler(this.lookPitch, this.lookYaw, 0, 'YXZ');
        const lookQ = new THREE.Quaternion().setFromEuler(lookEuler);
        this.camera.quaternion.multiply(lookQ);
      }

      // Keep headlight spotlights illuminating the track ahead from the cab!
      this.playerTrain.cars[0].visible = false;
      this.playerTrain.headlightSpotL.position.set(eyeX - noseSp.rx * 0.8, eyeY - 1.3, eyeZ - noseSp.rz * 0.8);
      this.playerTrain.headlightSpotR.position.set(eyeX + noseSp.rx * 0.8, eyeY - 1.3, eyeZ + noseSp.rz * 0.8);
      this.playerTrain.headlightTarget.position.set(
        eyeX + noseSp.tx * 55,
        eyeY + noseSp.ty * 55 - 2.6,
        eyeZ + noseSp.tz * 55
      );
      // Reparent lights temporarily to scene? Simpler: keep loco visible in exterior views and move a dedicated cab headlight!
    } else {
      this.cab.setVisible(false);
      this.playerTrain.setVisible(true);
      for (const car of this.playerTrain.cars) car.visible = true;
      // Restore local headlight positions on loco
      this.playerTrain.headlightSpotL.position.set(-0.85, 1.6, -9.8);
      this.playerTrain.headlightSpotR.position.set(0.85, 1.6, -9.8);
      this.playerTrain.headlightTarget.position.set(0, 0.4, -64.6);

      if (this.cameraMode === 'nose') {
        const bSp = this.route.spline.sampleAt(physics.s + 0.6);
        this.camera.position.set(
          bSp.x + bSp.ux * (1.85 + physics.cabBounce * 0.5),
          bSp.y + bSp.uy * (1.85 + physics.cabBounce * 0.5),
          bSp.z + bSp.uz * (1.85 + physics.cabBounce * 0.5)
        );
        this.tmpMat.copy(
          sampleToMatrix4(
            0, 0, 0,
            bSp.rx, bSp.ry, bSp.rz,
            bSp.ux, bSp.uy, bSp.uz,
            bSp.tx, bSp.ty, bSp.tz,
            this.tmpMat
          )
        );
        this.camera.quaternion.setFromRotationMatrix(this.tmpMat);
      } else if (this.cameraMode === 'chase') {
        // Dynamic trailing chase camera following the train around curves
        const anchor = this.route.spline.sampleAt(Math.max(0, physics.s - 18));
        const dist = this.orbitDistance;
        const heading = anchor.heading + this.orbitYaw;
        const elev = this.orbitPitch;
        this.tmpPos.set(
          anchor.x - Math.sin(heading) * Math.cos(elev) * dist,
          anchor.y + 3.2 + Math.sin(elev) * dist,
          anchor.z + Math.cos(heading) * Math.cos(elev) * dist
        );
        this.camera.position.copy(this.tmpPos);
        this.tmpLook.set(anchor.x, anchor.y + 2.6, anchor.z);
        this.camera.lookAt(this.tmpLook);
      } else {
        // Elevated scenic drone camera showing full 4-car consist snaking across viaducts & valleys
        const midTrain = this.route.spline.sampleAt(Math.max(0, physics.s - 34));
        const rx = Math.cos(midTrain.heading);
        const rz = Math.sin(midTrain.heading);
        const sideSign = Math.cos(this.orbitYaw) >= 0 ? -1 : 1;
        this.camera.position.set(
          midTrain.x + rx * sideSign * 42 + midTrain.tx * 24,
          midTrain.y + 22,
          midTrain.z + rz * sideSign * 42 + midTrain.tz * 24
        );
        this.camera.lookAt(midTrain.x, midTrain.y + 2.5, midTrain.z);
      }
    }

    // Dedicated cab-view forward headlight SpotLight so tunnels & night rails glow brightly in 1st-person!
    this.updateCabHeadlight(noseSp, controls.headlights, nightOrTunnel);

    // 3. Update dynamic world signals, crossings, and weather
    if (this.world) {
      this.world.updateDynamic(physics.s, sigState.aspects, isNight, elapsedSec, dt);
    }
    this.skyWeather.update(this.camera.position, physics.tunnelFactor, dt, elapsedSec);

    this.renderer.render(this.scene, this.camera);
  }

  private cabSpotLight: THREE.SpotLight | null = null;
  private cabSpotTarget: THREE.Object3D | null = null;

  private updateCabHeadlight(
    noseSp: ReturnType<RouteData['spline']['sampleAt']>,
    headlightsMode: 0 | 1 | 2,
    nightOrTunnel: number
  ): void {
    if (!this.cabSpotLight) {
      this.cabSpotLight = new THREE.SpotLight('#fff0c8', 0, 220, Math.PI / 5.5, 0.55, 1.2);
      this.cabSpotTarget = new THREE.Object3D();
      this.cabSpotLight.target = this.cabSpotTarget;
      this.scene.add(this.cabSpotLight, this.cabSpotTarget);
    }
    const active = this.cameraMode === 'cab' && headlightsMode > 0;
    const mult = headlightsMode === 2 ? 1.0 : 0.45;
    this.cabSpotLight.intensity = active ? mult * (55 + nightOrTunnel * 340) : 0;
    if (active && this.cabSpotTarget) {
      this.cabSpotLight.position.set(
        noseSp.x + noseSp.ux * 2.0 + noseSp.tx * 1.4,
        noseSp.y + noseSp.uy * 2.0 + noseSp.ty * 1.4,
        noseSp.z + noseSp.uz * 2.0 + noseSp.tz * 1.4
      );
      this.cabSpotTarget.position.set(
        noseSp.x + noseSp.tx * 65,
        noseSp.y + noseSp.ty * 65 + 0.5,
        noseSp.z + noseSp.tz * 65
      );
      this.cabSpotTarget.updateMatrixWorld();
    }
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  };

  dispose(): void {
    window.removeEventListener('resize', this.handleResize);
    this.world?.dispose();
    this.playerTrain.dispose();
    this.aiTrain.dispose();
    this.cab.dispose();
    this.renderer.dispose();
  }
}
