import * as THREE from 'three';
import type {
  AITrainState,
  CameraMode,
  QualityPreset,
  ScenarioDef,
  SignalingState,
  TrainControls,
  TrainModelDef,
  TrainPhysicsState,
} from '../types.ts';
import type { RouteData } from '../core/route.ts';
import { ALPINE_TRAIN, SHINKANSEN_MODELS } from '../core/trains.ts';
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
  private currentTrainModelId: string;
  private quality: QualityPreset = 'high';
  cameraMode: CameraMode = 'cab';

  // User touch/mouse camera look/orbit offsets
  private lookYaw = 0;
  private lookPitch = 0;
  private orbitYaw = 0.45;
  private orbitPitch = 0.24;
  private orbitDistance = 26;

  private route: RouteData;
  private trainModel: TrainModelDef;
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpLook = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, route: RouteData, initialTrain: TrainModelDef = ALPINE_TRAIN) {
    this.route = route;
    this.trainModel = initialTrain;
    this.currentTrainModelId = initialTrain.id;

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
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.12, 4800);
    this.skyWeather = new SkyAndWeatherSystem(this.scene);

    this.playerTrain = buildAlpineExpressTrain(false, initialTrain);
    this.aiTrain = buildAlpineExpressTrain(true, this.pickContrastingAiModel(initialTrain));
    this.cab = buildLocomotiveCab();

    this.scene.add(this.playerTrain.root);
    this.scene.add(this.aiTrain.root);
    this.scene.add(this.cab.root);

    this.applyQuality('high');
    this.handleResize();
    window.addEventListener('resize', this.handleResize);
  }

  private pickContrastingAiModel(playerModel: TrainModelDef): TrainModelDef {
    if (playerModel.region !== 'japan') return ALPINE_TRAIN;
    // Pick a vibrant contrasting Shinkansen livery for oncoming traffic!
    if (playerModel.id === 'shinkansen_e5') return SHINKANSEN_MODELS[0]; // N700S
    return SHINKANSEN_MODELS[1]; // E5 Hayabusa emerald/pink
  }

  setContext(route: RouteData, scenario: ScenarioDef, trainModel: TrainModelDef): void {
    this.route = route;
    this.trainModel = trainModel;
    this.skyWeather.applyScenario(scenario, this.renderer);

    if (this.currentTrainModelId !== trainModel.id) {
      this.scene.remove(this.playerTrain.root);
      this.playerTrain.dispose();
      this.scene.remove(this.aiTrain.root);
      this.aiTrain.dispose();

      this.playerTrain = buildAlpineExpressTrain(false, trainModel);
      this.aiTrain = buildAlpineExpressTrain(true, this.pickContrastingAiModel(trainModel));
      this.scene.add(this.playerTrain.root);
      this.scene.add(this.aiTrain.root);
      this.currentTrainModelId = trainModel.id;
    }

    this.cab.setTrainStyle(route.region === 'japan', trainModel.code);

    // Rebuild static world meshes when region, weather biome, OR language (3D signage) changes
    const biomeKey = `${route.region}:${scenario.weather}:${getLang()}`;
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

  loadScenarioEnvironment(scenario: ScenarioDef): void {
    this.setContext(this.route, scenario, this.trainModel);
  }

  applyQuality(preset: QualityPreset): void {
    this.quality = preset;
    const rawDpr = window.devicePixelRatio || 1;
    const targetDpr =
      preset === 'high' ? Math.min(rawDpr, 2.0) : preset === 'medium' ? Math.min(rawDpr, 1.45) : 1.0;
    this.renderer.setPixelRatio(targetDpr);
    const shadows = preset !== 'eco';
    this.renderer.shadowMap.enabled = shadows;
    this.skyWeather.setShadowsEnabled(shadows, preset === 'high');
    this.handleResize();
  }

  getQuality(): QualityPreset {
    return this.quality;
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.lookYaw = 0;
    this.lookPitch = 0;
    if (mode === 'chase') {
      // Clean slightly-offset elevated chase angle showing sleek flanks + rails ahead
      this.orbitYaw = -0.34;
      this.orbitPitch = 0.22;
    } else if (mode === 'drone') {
      this.orbitYaw = 0;
      this.orbitPitch = 0.2;
    }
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
   * - Alps: glides alongside the Alpine Express crossing the grand curved stone viaduct.
   * - Japan: close-up hero 3/4 view of the sculpted Shinkansen nose streaking past Sakura & Mount Fuji!
   */
  renderMenuFlyover(elapsedSec: number, dt: number, scenario: ScenarioDef): void {
    const isJapan = this.route.region === 'japan';
    const demoS = isJapan
      ? 16440 + ((elapsedSec * 34.0) % 540)
      : 2640 + ((elapsedSec * 16.5) % 420);
    const isNight = scenario.weather === 'night';
    const glow = isNight ? 1.0 : 0.15;

    this.cab.setVisible(false);
    this.playerTrain.setVisible(true);
    for (const car of this.playerTrain.cars) car.visible = true;
    this.playerTrain.updatePose(this.route, demoS, 0, true, 2, glow);
    this.aiTrain.setVisible(true);
    const aiS = isJapan
      ? 17050 - ((elapsedSec * 44) % 720)
      : 3050 - ((elapsedSec * 19) % 480);
    this.aiTrain.updatePose(this.route, aiS, this.route.adjacentTrackOffset, false, 2, glow);

    const sp = this.route.spline.sampleAt(isJapan ? demoS - 6 : demoS - 14);
    const rx = Math.cos(sp.heading);
    const rz = Math.sin(sp.heading);
    const angle = Math.sin(elapsedSec * 0.2) * 0.24;

    if (isJapan) {
      // Hero front-left 3/4 showcase close enough to admire the lofted aerodynamic nose + Mount Fuji behind!
      const camLat = -19.5 - Math.cos(angle) * 4.5;
      const camAhead = 15.5 + Math.sin(angle) * 5.0;
      this.camera.position.set(
        sp.x + rx * camLat + sp.tx * camAhead,
        sp.y + 6.0 + Math.sin(elapsedSec * 0.22) * 1.1,
        sp.z + rz * camLat + sp.tz * camAhead
      );
      this.camera.lookAt(sp.x + rx * 2.5 - sp.tx * 5.5, sp.y + 3.4, sp.z + rz * 2.5 - sp.tz * 5.5);
      this.camera.fov = 50;
    } else {
      const camLat = -32 - Math.cos(angle) * 10;
      const camAhead = 26 + Math.sin(angle) * 14;
      this.camera.position.set(
        sp.x + rx * camLat + sp.tx * camAhead,
        sp.y + 12.5 + Math.sin(elapsedSec * 0.25) * 2.0,
        sp.z + rz * camLat + sp.tz * camAhead
      );
      this.camera.lookAt(sp.x - sp.tx * 8, sp.y + 1.8, sp.z - sp.tz * 8);
      this.camera.fov = 52;
    }
    this.camera.updateProjectionMatrix();

    if (this.world) {
      this.world.updateDynamic(demoS, {}, isNight, elapsedSec, dt, this.skyWeather.getSunDirection());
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
    const isJapan = this.route.region === 'japan';
    const isNight = scenario.weather === 'night';
    const nightOrTunnel = Math.max(isNight ? 1.0 : 0.0, physics.tunnelFactor);

    this.playerTrain.setVisible(true);
    this.playerTrain.updatePose(this.route, physics.s, 0, true, controls.headlights, nightOrTunnel);

    this.aiTrain.setVisible(aiTrain.active);
    if (aiTrain.active) {
      this.aiTrain.updatePose(
        this.route,
        aiTrain.s,
        this.route.adjacentTrackOffset,
        false,
        2,
        Math.max(nightOrTunnel, 0.25)
      );
    }

    const cabBackOffset = isJapan ? 3.2 : 1.5;
    const noseSp = this.route.spline.sampleAt(Math.max(0, physics.s - cabBackOffset));
    const eyeHeight = (isJapan ? 3.22 : 3.12) + physics.cabBounce;
    const eyeLat = physics.cabSway;

    const targetFov =
      this.cameraMode === 'cab' || this.cameraMode === 'nose'
        ? 60 + Math.min(13, Math.abs(physics.speedKmh) * 0.044)
        : 52;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
      this.camera.updateProjectionMatrix();
    }

    if (this.cameraMode === 'cab') {
      this.cab.setVisible(true);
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

      this.cab.root.position.set(eyeX, eyeY, eyeZ);
      this.cab.root.quaternion.copy(this.tmpQuat);
      this.cab.update(
        physics,
        controls,
        sigState.aws.active,
        nightOrTunnel,
        scenario.weather === 'rain',
        elapsedSec
      );

      // Apply user head-look yaw/pitch on top of cab orientation
      this.camera.position.set(eyeX, eyeY, eyeZ);
      this.camera.quaternion.copy(this.tmpQuat);
      if (Math.abs(this.lookYaw) > 0.001 || Math.abs(this.lookPitch) > 0.001) {
        const lookEuler = new THREE.Euler(this.lookPitch, this.lookYaw, 0, 'YXZ');
        const lookQ = new THREE.Quaternion().setFromEuler(lookEuler);
        this.camera.quaternion.multiply(lookQ);
      }
    } else {
      this.cab.setVisible(false);
      for (const car of this.playerTrain.cars) car.visible = true;

      if (this.cameraMode === 'nose') {
        // Strictly ahead of the physical nose tip (physics.s) so NO nose geometry ever clips the lens!
        const bSp = this.route.spline.sampleAt(Math.min(this.route.spline.totalLength - 1, physics.s + 1.15));
        const h = (isJapan ? 1.72 : 1.85) + physics.cabBounce * 0.4;
        this.camera.position.set(
          bSp.x + bSp.ux * h,
          bSp.y + bSp.uy * h,
          bSp.z + bSp.uz * h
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
        if (Math.abs(this.lookYaw) > 0.001 || Math.abs(this.lookPitch) > 0.001) {
          const lookEuler = new THREE.Euler(this.lookPitch, this.lookYaw, 0, 'YXZ');
          const lookQ = new THREE.Quaternion().setFromEuler(lookEuler);
          this.camera.quaternion.multiply(lookQ);
        }
      } else if (this.cameraMode === 'chase') {
        // Spline-aligned 360-orbitable chase camera with automatic tunnel clearance clamping!
        const inTunnel = physics.tunnelFactor > 0.12;
        const anchorS = Math.max(0, physics.s - (isJapan ? 10 : 12));
        const anchor = this.route.spline.sampleAt(anchorS);
        const rx = Math.cos(anchor.heading);
        const rz = Math.sin(anchor.heading);
        // Horizontal forward unit vector (txH, tzH) matching spline convention
        const hLen = Math.hypot(anchor.tx, anchor.tz) || 1;
        const txH = anchor.tx / hLen;
        const tzH = anchor.tz / hLen;

        const dist = inTunnel ? 14 : isJapan ? 24 : this.orbitDistance;
        const elev = inTunnel ? 0.12 : Math.max(0.14, this.orbitPitch);
        const yaw = inTunnel ? -0.1 : this.orbitYaw;
        const horiz = Math.cos(elev) * dist;

        // yaw = 0 -> directly behind anchor (-txH); yaw = PI -> directly in front of nose (+txH)!
        const backComp = Math.cos(yaw) * horiz;
        const sideComp = Math.sin(yaw) * horiz;
        const clampedSide = inTunnel ? Math.max(-2.1, Math.min(2.1, sideComp)) : sideComp;
        const camY = anchor.y + (inTunnel ? 3.85 : 3.4 + Math.sin(elev) * dist);

        this.tmpPos.set(
          anchor.x - txH * backComp + rx * clampedSide,
          camY,
          anchor.z - tzH * backComp + rz * clampedSide
        );
        this.camera.position.copy(this.tmpPos);
        // Look slightly ahead of the lead car so both the sculpted nose and approaching track stay framed!
        const lookSp = this.route.spline.sampleAt(Math.min(this.route.spline.totalLength - 1, physics.s - (isJapan ? 4 : 6)));
        this.tmpLook.set(lookSp.x, lookSp.y + 2.2, lookSp.z);
        this.camera.lookAt(this.tmpLook);
      } else {
        // Cinematic Drone / Hero Tracking View:
        // - Shinkansen: dramatic front 3/4 hero angle showcasing the sculpted bullet nose streaking toward camera!
        // - Alps: elevated sweeping side view of the full consist across viaducts & gorges!
        // - Automatically tucks cleanly inside tunnel bore when underground!
        const inTunnel = physics.tunnelFactor > 0.12;
        if (inTunnel) {
          const aheadSp = this.route.spline.sampleAt(Math.min(this.route.spline.totalLength - 1, physics.s + 14));
          const rx = Math.cos(aheadSp.heading);
          const rz = Math.sin(aheadSp.heading);
          this.camera.position.set(
            aheadSp.x - rx * 1.9,
            aheadSp.y + 3.45,
            aheadSp.z - rz * 1.9
          );
          const noseTarget = this.route.spline.sampleAt(Math.max(0, physics.s - 6));
          this.camera.lookAt(noseTarget.x, noseTarget.y + 2.0, noseTarget.z);
        } else if (isJapan) {
          const leadSp = this.route.spline.sampleAt(Math.max(0, physics.s - 8));
          const rx = Math.cos(leadSp.heading);
          const rz = Math.sin(leadSp.heading);
          const sideSign = Math.cos(this.orbitYaw) >= 0 ? -1 : 1;
          const height = 8.2 + Math.sin(this.orbitPitch) * 14;
          this.camera.position.set(
            leadSp.x + rx * sideSign * 22 + leadSp.tx * 24,
            leadSp.y + height,
            leadSp.z + rz * sideSign * 22 + leadSp.tz * 24
          );
          this.camera.lookAt(leadSp.x - leadSp.tx * 8, leadSp.y + 2.4, leadSp.z - leadSp.tz * 8);
        } else {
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
    }

    // Dedicated cab-view forward headlight SpotLight so tunnels & night rails glow brightly in 1st-person!
    this.updateCabHeadlight(noseSp, controls.headlights, nightOrTunnel);

    // 3. Update dynamic world signals, crossings, animated water, and weather
    if (this.world) {
      this.world.updateDynamic(
        physics.s,
        sigState.aspects,
        isNight,
        elapsedSec,
        dt,
        this.skyWeather.getSunDirection()
      );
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
    this.skyWeather.dispose();
    this.playerTrain.dispose();
    this.aiTrain.dispose();
    this.cab.dispose();
    this.renderer.dispose();
  }
}
