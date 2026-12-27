import './style.css';
import type {
  RegionId,
  ScenarioDef,
  SignalingState,
  TrainControls,
  TrainModelDef,
  TrainPhysicsState,
} from './types.ts';
import { createAlpineRoute } from './core/route.ts';
import type { RouteData } from './core/route.ts';
import { createJapanShinkansenRoute } from './core/japanRoute.ts';
import { getScenariosForRegion } from './core/scenarios.ts';
import { ALPINE_TRAIN, SHINKANSEN_MODELS, getTrainModel } from './core/trains.ts';
import {
  RailPhysicsEngine,
  createInitialControls,
  createInitialPhysicsState,
} from './core/physics.ts';
import { AITrainDirector, SignalingAndDispatch } from './core/signaling.ts';
import { RailwaySoundEngine } from './audio/soundEngine.ts';
import { SceneManager } from './render/sceneManager.ts';
import { SimHud } from './ui/hud.ts';
import { CabControlsUI } from './ui/controls.ts';
import { MenusUI } from './ui/menus.ts';
import { loadPreferences, recordScenarioRun, savePreferences } from './ui/storage.ts';
import { setLang, t } from './i18n.ts';
import type { Lang } from './i18n.ts';

type AppMode = 'menu' | 'playing' | 'paused' | 'debrief';

function bootstrap(): void {
  const canvas = document.getElementById('sim-canvas') as HTMLCanvasElement;
  const uiRoot = document.getElementById('ui-root') as HTMLElement;

  const prefs = loadPreferences();
  setLang(prefs.lang);

  const routes: Record<RegionId, RouteData> = {
    alpine: createAlpineRoute(),
    japan: createJapanShinkansenRoute(),
  };

  let activeRegion: RegionId = prefs.region === 'japan' ? 'japan' : 'alpine';
  let activeRoute: RouteData = routes[activeRegion];
  let activeTrainModel: TrainModelDef =
    activeRegion === 'japan'
      ? getTrainModel(prefs.shinkansenId)
      : ALPINE_TRAIN;
  if (activeRegion === 'japan' && activeTrainModel.region !== 'japan') {
    activeTrainModel = SHINKANSEN_MODELS[0];
  }
  let activeScenario: ScenarioDef = getScenariosForRegion(activeRegion)[0];

  const physicsEngine = new RailPhysicsEngine();
  physicsEngine.setTrainModel(activeTrainModel);
  const dispatch = new SignalingAndDispatch();
  const aiDirector = new AITrainDirector();
  const sound = new RailwaySoundEngine();
  sound.setProfile(activeRegion === 'japan' ? 'shinkansen' : 'alpine');
  const sceneMgr = new SceneManager(canvas, activeRoute, activeTrainModel);

  sceneMgr.applyQuality(prefs.quality);
  sound.setVolume(prefs.volume);
  sound.setMuted(prefs.muted);

  let mode: AppMode = 'menu';
  let controls: TrainControls = createInitialControls();
  let physics: TrainPhysicsState = createInitialPhysicsState(activeScenario.startS, activeRoute);
  let sigState: SignalingState = dispatch.createInitialState(activeRoute, activeScenario);

  // Load initial scenario environment for the live-3D title screen flyover!
  sceneMgr.setContext(activeRoute, activeScenario, activeTrainModel);

  const toggleDoors = () => {
    sound.unlock();
    if (Math.abs(physics.speedKmh) > 0.8) {
      sigState.recentEvent = {
        text: t().evStopBeforeDoors,
        tone: 'warn',
        id: Math.floor(performance.now()),
      };
      return;
    }
    if (physics.doorState === 'closed' || physics.doorState === 'closing') {
      physics.doorState = 'opening';
      sound.playLeverClick();
    } else {
      physics.doorState = 'closing';
      sound.playLeverClick();
    }
  };

  const ackAws = () => {
    sound.unlock();
    if (dispatch.acknowledgeAWS(sigState)) {
      sound.playAckChime();
    }
  };

  const toggleLights = () => {
    sound.unlock();
    controls.headlights = ((controls.headlights + 1) % 3) as 0 | 1 | 2;
    sound.playLeverClick();
  };

  const toggleWipers = () => {
    sound.unlock();
    controls.wipers = !controls.wipers;
    sound.playLeverClick();
  };

  const toggleMute = () => {
    sound.unlock();
    const next = !sound.isMuted();
    sound.setMuted(next);
    savePreferences({ muted: next });
  };

  const openPause = () => {
    if (mode !== 'playing') return;
    mode = 'paused';
    sound.suspend();
    menus.showPause(loadPreferences());
  };

  const resumeGame = () => {
    if (mode !== 'paused') return;
    mode = 'playing';
    menus.hidePause();
    sound.resume();
  };

  const applySelectionContext = (
    region: RegionId,
    scenario: ScenarioDef,
    trainModel: TrainModelDef
  ) => {
    activeRegion = region;
    activeRoute = routes[region];
    activeScenario = scenario;
    activeTrainModel = trainModel;
    savePreferences({
      region,
      ...(trainModel.region === 'japan' ? { shinkansenId: trainModel.id } : {}),
    });
    sound.setProfile(region === 'japan' ? 'shinkansen' : 'alpine');
    physicsEngine.setTrainModel(trainModel);
    hud.setRoute(activeRoute);
    sceneMgr.setContext(activeRoute, scenario, trainModel);
  };

  const startScenario = (
    region: RegionId,
    scenario: ScenarioDef,
    trainModel: TrainModelDef
  ) => {
    sound.unlock();
    sound.resume();
    applySelectionContext(region, scenario, trainModel);

    const freshControls = createInitialControls();
    Object.assign(controls, freshControls);
    controls.wipers = scenario.weather === 'rain';
    controls.headlights = scenario.weather === 'night' || scenario.weather === 'rain' ? 2 : 1;

    physics = createInitialPhysicsState(scenario.startS, activeRoute);
    physicsEngine.reset(scenario.startS);
    sigState = dispatch.createInitialState(activeRoute, scenario);
    aiDirector.reset(
      scenario.startS,
      activeRoute.spline.totalLength,
      region === 'japan' ? 76.0 : 24.5
    );
    sceneMgr.setCameraMode('cab');

    mode = 'playing';
    menus.hideAll();
    hud.setVisible(true);
    cabControls.setVisible(true);
  };

  const exitToMenu = () => {
    mode = 'menu';
    sound.suspend();
    hud.setVisible(false);
    cabControls.setVisible(false);
    menus.showTitle();
  };

  const hud = new SimHud(activeRoute, {
    onCycleCamera: () => {
      sound.unlock();
      sceneMgr.cycleCameraMode();
      sound.playLeverClick();
    },
    onToggleLights: toggleLights,
    onToggleWipers: toggleWipers,
    onToggleMute: toggleMute,
    onOpenPause: openPause,
    onAckAws: ackAws,
    onToggleDoors: toggleDoors,
  });

  const cabControls = new CabControlsUI(controls, {
    onLeverDetent: () => sound.playLeverClick(),
    onToggleDoors: toggleDoors,
    onAckAws: ackAws,
    onCycleCamera: () => {
      sceneMgr.cycleCameraMode();
      sound.playLeverClick();
    },
    onToggleLights: toggleLights,
    onToggleWipers: toggleWipers,
    onTogglePause: () => {
      if (mode === 'playing') openPause();
      else if (mode === 'paused') resumeGame();
    },
    onUserInteract: () => sound.unlock(),
  });

  const handleLanguageChange = (nextLang: Lang) => {
    setLang(nextLang);
    savePreferences({ lang: nextLang });
    hud.applyLanguage();
    cabControls.applyLanguage();
    hud.update(physics, controls, sigState, activeScenario, sceneMgr.cameraMode, sound.isMuted());
    cabControls.syncVisuals(physics, sigState);
    menus.refreshLanguage();
    sceneMgr.setContext(activeRoute, activeScenario, activeTrainModel);
  };

  const menus = new MenusUI(prefs, {
    onSelectPreview: (region, sc, trainModel) => {
      applySelectionContext(region, sc, trainModel);
    },
    onStartScenario: startScenario,
    onResume: resumeGame,
    onRestart: () => startScenario(activeRegion, activeScenario, activeTrainModel),
    onExitToMenu: exitToMenu,
    onChangeQuality: (q) => {
      sceneMgr.applyQuality(q);
      savePreferences({ quality: q });
    },
    onChangeVolume: (v) => {
      sound.setVolume(v);
      savePreferences({ volume: v });
    },
    onChangeLanguage: handleLanguageChange,
  });

  uiRoot.appendChild(hud.root);
  uiRoot.appendChild(cabControls.root);
  uiRoot.appendChild(menus.root);

  // Touch/Mouse drag directly on the 3D canvas for cab head-look & exterior camera orbit!
  let dragPtr: number | null = null;
  let lastDragX = 0;
  let lastDragY = 0;

  canvas.addEventListener('pointerdown', (e) => {
    if (mode !== 'playing') return;
    sound.unlock();
    dragPtr = e.pointerId;
    lastDragX = e.clientX;
    lastDragY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (dragPtr !== e.pointerId || mode !== 'playing') return;
    const dx = e.clientX - lastDragX;
    const dy = e.clientY - lastDragY;
    lastDragX = e.clientX;
    lastDragY = e.clientY;
    sceneMgr.adjustLook(dx, dy);
  });
  const endDrag = (e: PointerEvent) => {
    if (dragPtr === e.pointerId) dragPtr = null;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  // Main Animation Loop
  let lastTs = performance.now();
  let menuClock = 0;
  let renderedStaticOverlayFrame = false;

  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;

    if (mode === 'menu') {
      renderedStaticOverlayFrame = false;
      menuClock += dt;
      sceneMgr.renderMenuFlyover(menuClock, dt, activeScenario);
      return;
    }

    if (mode === 'playing') {
      renderedStaticOverlayFrame = false;
      cabControls.processKeyboard(dt);

      const physEvents = physicsEngine.step(
        physics,
        controls,
        activeRoute,
        activeScenario.adhesion,
        dt
      );
      if (physEvents.hitJoint) {
        sound.playRailJoint(physics.speedKmh, physics.currentStructure === 'truss_bridge');
      }

      aiDirector.update(physics.s, activeRoute.spline.totalLength, dt);

      const sigEvents = dispatch.update(
        sigState,
        physics,
        controls,
        activeRoute,
        activeScenario,
        physEvents.hitBuffer,
        dt
      );

      if (sigEvents.boardingCompleteJustNow || sigEvents.whistleScored) {
        sound.playBoardingDoneChime();
      }

      sound.update(physics, controls, aiDirector.state, sigState.aws.active, dt);

      sceneMgr.renderSimulation(
        physics,
        controls,
        sigState,
        aiDirector.state,
        activeScenario,
        sigState.elapsedSec,
        dt
      );

      hud.update(physics, controls, sigState, activeScenario, sceneMgr.cameraMode, sound.isMuted());
      cabControls.syncVisuals(physics, sigState);

      if (sigState.finished) {
        mode = 'debrief';
        sound.suspend();
        hud.setVisible(false);
        cabControls.setVisible(false);
        const summary = dispatch.computeSummary(sigState, physics);
        const isNewBest = recordScenarioRun(activeScenario.id, summary);
        menus.showDebrief(
          activeScenario,
          summary,
          isNewBest,
          sigState.finishReason === 'buffer_collision'
        );
      }
      return;
    }

    // Paused or Debrief: render once cleanly and stay idle to save battery and keep UI snappy!
    if (!renderedStaticOverlayFrame) {
      renderedStaticOverlayFrame = true;
      sceneMgr.renderSimulation(
        physics,
        controls,
        sigState,
        aiDirector.state,
        activeScenario,
        sigState.elapsedSec,
        0
      );
    }
  };

  requestAnimationFrame(frame);
}

bootstrap();
