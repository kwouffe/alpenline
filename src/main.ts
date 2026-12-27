import './style.css';
import type { ScenarioDef, SignalingState, TrainControls, TrainPhysicsState } from './types.ts';
import { createAlpineRoute } from './core/route.ts';
import { SCENARIOS } from './core/scenarios.ts';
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

  const route = createAlpineRoute();
  const physicsEngine = new RailPhysicsEngine();
  const dispatch = new SignalingAndDispatch();
  const aiDirector = new AITrainDirector();
  const sound = new RailwaySoundEngine();
  const sceneMgr = new SceneManager(canvas, route);

  sceneMgr.applyQuality(prefs.quality);
  sound.setVolume(prefs.volume);
  sound.setMuted(prefs.muted);

  let mode: AppMode = 'menu';
  let activeScenario: ScenarioDef = SCENARIOS[0];
  let controls: TrainControls = createInitialControls();
  let physics: TrainPhysicsState = createInitialPhysicsState(activeScenario.startS, route);
  let sigState: SignalingState = dispatch.createInitialState(route, activeScenario);

  // Load initial sunrise scenario for the live-3D title screen viaduct flyover!
  sceneMgr.loadScenarioEnvironment(activeScenario);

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

  const startScenario = (scenario: ScenarioDef) => {
    sound.unlock();
    sound.resume();
    activeScenario = scenario;
    sceneMgr.loadScenarioEnvironment(scenario);

    const freshControls = createInitialControls();
    Object.assign(controls, freshControls);
    controls.wipers = scenario.weather === 'rain';
    controls.headlights = scenario.weather === 'night' || scenario.weather === 'rain' ? 2 : 1;

    physics = createInitialPhysicsState(scenario.startS, route);
    physicsEngine.reset(scenario.startS);
    sigState = dispatch.createInitialState(route, scenario);
    aiDirector.reset(scenario.startS, route.spline.totalLength);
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

  const hud = new SimHud(route, {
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
    sceneMgr.loadScenarioEnvironment(activeScenario);
  };

  const menus = new MenusUI(prefs, {
    onSelectPreviewScenario: (sc) => {
      activeScenario = sc;
      sceneMgr.loadScenarioEnvironment(sc);
    },
    onStartScenario: startScenario,
    onResume: resumeGame,
    onRestart: () => startScenario(activeScenario),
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

      const physEvents = physicsEngine.step(physics, controls, route, activeScenario.adhesion, dt);
      if (physEvents.hitJoint) {
        sound.playRailJoint(physics.speedKmh, physics.currentStructure === 'truss_bridge');
      }

      aiDirector.update(physics.s, route.spline.totalLength, dt);

      const sigEvents = dispatch.update(
        sigState,
        physics,
        controls,
        route,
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
