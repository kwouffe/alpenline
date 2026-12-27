import type {
  CameraMode,
  ScenarioDef,
  SignalingState,
  TrainControls,
  TrainPhysicsState,
} from '../types.ts';
import type { RouteData } from '../core/route.ts';
import { formatClockTime } from '../core/scenarios.ts';
import { getStationName, t } from '../i18n.ts';

export interface HudCallbacks {
  onCycleCamera: () => void;
  onToggleLights: () => void;
  onToggleWipers: () => void;
  onToggleMute: () => void;
  onOpenPause: () => void;
  onAckAws: () => void;
  onToggleDoors: () => void;
}

/**
 * Swiss-railway ETCS Level 2 inspired Driver Machine Interface (DMI) HUD.
 * Fully localized in French (default) and English with authentic railway labels (CG/CF, KVB, etc.).
 */
export class SimHud {
  readonly root: HTMLElement;

  // Cached DOM references for zero-allocation 60fps updates
  private nextStopLabelEl!: HTMLElement;
  private profileWrapEl!: HTMLElement;
  private camKeyEl!: HTMLElement;
  private lightKeyEl!: HTMLElement;
  private wiperKeyEl!: HTMLElement;
  private pauseBtnEl!: HTMLButtonElement;
  private awsTagEl!: HTMLElement;
  private tractionLabelEl!: HTMLElement;
  private gradeLabelEl!: HTMLElement;
  private signalLabelEl!: HTMLElement;
  private bpLabelEl!: HTMLElement;
  private bcLabelEl!: HTMLElement;

  private stationNameEl!: HTMLElement;
  private stationDistEl!: HTMLElement;
  private scheduleDeltaEl!: HTMLElement;
  private clockEl!: HTMLElement;
  private speedValueEl!: HTMLElement;
  private speedArcEl!: SVGPathElement;
  private limitArcEl!: SVGPathElement;
  private speedLimitBadgeEl!: HTMLElement;
  private nextLimitEl!: HTMLElement;
  private gradeEl!: HTMLElement;
  private effortBarEl!: HTMLElement;
  private effortValEl!: HTMLElement;
  private bpValEl!: HTMLElement;
  private bcValEl!: HTMLElement;
  private bpBarEl!: HTMLElement;
  private bcBarEl!: HTMLElement;
  private sigLampEl!: HTMLElement;
  private sigDistEl!: HTMLElement;
  private slipBadgeEl!: HTMLElement;
  private interlockBadgeEl!: HTMLElement;
  private awsBannerEl!: HTMLButtonElement;
  private awsBarEl!: HTMLElement;
  private awsReasonEl!: HTMLElement;
  private boardingBannerEl!: HTMLElement;
  private boardingFillEl!: HTMLElement;
  private boardingTextEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private camBtnEl!: HTMLButtonElement;
  private lightBtnEl!: HTMLButtonElement;
  private wiperBtnEl!: HTMLButtonElement;
  private muteBtnEl!: HTMLButtonElement;
  private profileCanvas!: HTMLCanvasElement;
  private profileCtx!: CanvasRenderingContext2D;

  private route: RouteData;
  private readonly cb: HudCallbacks;
  private lastToastId = -1;
  private toastTimeout: number | null = null;

  constructor(route: RouteData, cb: HudCallbacks) {
    this.route = route;
    this.cb = cb;
    this.root = document.createElement('div');
    this.root.className = 'sim-hud hidden';
    this.root.innerHTML = this.buildMarkup();
    this.bindElements();
    this.applyLanguage();
  }

  setRoute(route: RouteData): void {
    this.route = route;
    this.profileWrapEl.title = route.region === 'japan' ? t().profileTitleJapan : t().profileTitle;
  }

  private buildMarkup(): string {
    return `
      <header class="hud-top">
        <div class="hud-station-card">
          <div class="hud-station-row">
            <span class="hud-label" id="hud-next-stop-label">PROCHAIN ARRÊT</span>
            <span class="hud-clock" id="hud-clock">07:15:00</span>
          </div>
          <div class="hud-station-main">
            <strong id="hud-station-name">Pont-du-Torrent</strong>
            <span id="hud-station-dist" class="hud-mono">1.95 km</span>
            <span id="hud-delta" class="hud-delta on-time">0:00</span>
          </div>
        </div>

        <div class="hud-profile-wrap" id="hud-profile-wrap">
          <canvas id="hud-profile-canvas" width="320" height="58"></canvas>
        </div>

        <div class="hud-actions">
          <button type="button" class="hud-chip" id="hud-btn-cam" aria-label="Caméra">
            <span class="chip-k" id="hud-cam-k">CAM</span><span class="chip-v" id="hud-cam-val">CAB</span>
          </button>
          <button type="button" class="hud-chip" id="hud-btn-lights" aria-label="Phares">
            <span class="chip-k" id="hud-light-k">FEUX</span><span class="chip-v" id="hud-light-val">FORT</span>
          </button>
          <button type="button" class="hud-chip" id="hud-btn-wipers" aria-label="Essuie-glaces">
            <span class="chip-k" id="hud-wiper-k">ESS.</span><span class="chip-v" id="hud-wiper-val">OFF</span>
          </button>
          <button type="button" class="hud-chip icon-only" id="hud-btn-mute" aria-label="Audio">
            SON
          </button>
          <button type="button" class="hud-chip icon-only" id="hud-btn-pause" aria-label="Menu">
            MENU
          </button>
        </div>
      </header>

      <div class="hud-alerts">
        <button type="button" class="hud-aws-banner hidden" id="hud-aws-banner">
          <div class="aws-row">
            <span class="aws-tag" id="hud-aws-tag">KVB / SIGNAL</span>
            <span id="hud-aws-reason">AVERTISSEMENT — TOUCHEZ / [F]</span>
          </div>
          <div class="aws-track"><div class="aws-fill" id="hud-aws-bar"></div></div>
        </button>

        <div class="hud-boarding-banner hidden" id="hud-boarding-banner">
          <span id="hud-boarding-text">À QUAI · OUVREZ LES PORTES</span>
          <div class="boarding-track"><div class="boarding-fill" id="hud-boarding-fill"></div></div>
        </div>

        <div class="hud-toast hidden" id="hud-toast"></div>
      </div>

      <section class="hud-dmi-pod" aria-label="Pupitre ETCS">
        <div class="dmi-col dmi-left">
          <div class="dmi-stat">
            <span class="dmi-k" id="hud-traction-k">TRACTION</span>
            <span class="dmi-v hud-mono" id="hud-effort-val">0 kN</span>
          </div>
          <div class="dmi-effort-track">
            <div class="dmi-effort-center"></div>
            <div class="dmi-effort-fill" id="hud-effort-bar"></div>
          </div>
          <div class="dmi-stat-row">
            <span class="dmi-k" id="hud-grade-k">PENTE</span>
            <span class="dmi-v hud-mono" id="hud-grade">0.0%</span>
          </div>
          <div class="dmi-badges">
            <span class="dmi-badge warn hidden" id="hud-slip-badge">PATIN.</span>
            <span class="dmi-badge info hidden" id="hud-lock-badge">PORTE</span>
          </div>
        </div>

        <div class="dmi-dial-wrap">
          <svg class="dmi-dial" viewBox="0 0 140 120" aria-hidden="true">
            <path class="dial-bg" d="M 24 98 A 54 54 0 1 1 116 98" />
            <path class="dial-limit" id="hud-limit-arc" d="M 24 98 A 54 54 0 1 1 116 98" />
            <path class="dial-speed" id="hud-speed-arc" d="M 24 98 A 54 54 0 1 1 116 98" />
          </svg>
          <div class="dmi-speed-readout">
            <span id="hud-speed-val" class="hud-mono">0</span>
            <span class="dmi-unit">km/h</span>
          </div>
          <div class="dmi-limit-row">
            <span class="limit-sign" id="hud-limit-badge">60</span>
            <span class="next-limit hud-mono" id="hud-next-limit">120 · 230m</span>
          </div>
        </div>

        <div class="dmi-col dmi-right">
          <div class="dmi-signal-box">
            <span class="sig-lamp green" id="hud-sig-lamp"></span>
            <div class="sig-meta">
              <span class="dmi-k" id="hud-signal-k">SIGNAL</span>
              <span class="dmi-v hud-mono" id="hud-sig-dist">110 m</span>
            </div>
          </div>
          <div class="dmi-pneumatic">
            <div class="pneu-row">
              <span class="dmi-k" id="hud-bp-k">CG</span>
              <div class="pneu-track"><div class="pneu-fill bp" id="hud-bp-bar"></div></div>
              <span class="pneu-v hud-mono" id="hud-bp-val">5.0</span>
            </div>
            <div class="pneu-row">
              <span class="dmi-k" id="hud-bc-k">CF</span>
              <div class="pneu-track"><div class="pneu-fill bc" id="hud-bc-bar"></div></div>
              <span class="pneu-v hud-mono" id="hud-bc-val">0.0</span>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  private bindElements(): void {
    const q = <T extends HTMLElement>(sel: string): T => this.root.querySelector(sel) as T;
    this.nextStopLabelEl = q('#hud-next-stop-label');
    this.profileWrapEl = q('#hud-profile-wrap');
    this.camKeyEl = q('#hud-cam-k');
    this.lightKeyEl = q('#hud-light-k');
    this.wiperKeyEl = q('#hud-wiper-k');
    this.pauseBtnEl = q('#hud-btn-pause');
    this.awsTagEl = q('#hud-aws-tag');
    this.tractionLabelEl = q('#hud-traction-k');
    this.gradeLabelEl = q('#hud-grade-k');
    this.signalLabelEl = q('#hud-signal-k');
    this.bpLabelEl = q('#hud-bp-k');
    this.bcLabelEl = q('#hud-bc-k');

    this.stationNameEl = q('#hud-station-name');
    this.stationDistEl = q('#hud-station-dist');
    this.scheduleDeltaEl = q('#hud-delta');
    this.clockEl = q('#hud-clock');
    this.speedValueEl = q('#hud-speed-val');
    this.speedArcEl = this.root.querySelector('#hud-speed-arc') as SVGPathElement;
    this.limitArcEl = this.root.querySelector('#hud-limit-arc') as SVGPathElement;
    this.speedLimitBadgeEl = q('#hud-limit-badge');
    this.nextLimitEl = q('#hud-next-limit');
    this.gradeEl = q('#hud-grade');
    this.effortBarEl = q('#hud-effort-bar');
    this.effortValEl = q('#hud-effort-val');
    this.bpValEl = q('#hud-bp-val');
    this.bcValEl = q('#hud-bc-val');
    this.bpBarEl = q('#hud-bp-bar');
    this.bcBarEl = q('#hud-bc-bar');
    this.sigLampEl = q('#hud-sig-lamp');
    this.sigDistEl = q('#hud-sig-dist');
    this.slipBadgeEl = q('#hud-slip-badge');
    this.interlockBadgeEl = q('#hud-lock-badge');
    this.awsBannerEl = q('#hud-aws-banner');
    this.awsBarEl = q('#hud-aws-bar');
    this.awsReasonEl = q('#hud-aws-reason');
    this.boardingBannerEl = q('#hud-boarding-banner');
    this.boardingFillEl = q('#hud-boarding-fill');
    this.boardingTextEl = q('#hud-boarding-text');
    this.toastEl = q('#hud-toast');
    this.camBtnEl = q('#hud-btn-cam');
    this.lightBtnEl = q('#hud-btn-lights');
    this.wiperBtnEl = q('#hud-btn-wipers');
    this.muteBtnEl = q('#hud-btn-mute');
    this.profileCanvas = q('#hud-profile-canvas');
    this.profileCtx = this.profileCanvas.getContext('2d')!;

    this.camBtnEl.addEventListener('click', () => this.cb.onCycleCamera());
    this.lightBtnEl.addEventListener('click', () => this.cb.onToggleLights());
    this.wiperBtnEl.addEventListener('click', () => this.cb.onToggleWipers());
    this.muteBtnEl.addEventListener('click', () => this.cb.onToggleMute());
    this.pauseBtnEl.addEventListener('click', () => this.cb.onOpenPause());
    this.awsBannerEl.addEventListener('click', () => this.cb.onAckAws());
    this.boardingBannerEl.addEventListener('click', () => this.cb.onToggleDoors());
  }

  applyLanguage(): void {
    const tr = t();
    this.nextStopLabelEl.textContent = tr.nextStop;
    this.profileWrapEl.title = this.route.region === 'japan' ? tr.profileTitleJapan : tr.profileTitle;
    this.camKeyEl.textContent = tr.camLabel;
    this.lightKeyEl.textContent = tr.lightsLabel;
    this.wiperKeyEl.textContent = tr.wipersLabel;
    this.pauseBtnEl.textContent = tr.menuBtn;
    this.awsTagEl.textContent = tr.awsTag;
    this.tractionLabelEl.textContent = tr.tractionLabel;
    this.gradeLabelEl.textContent = tr.gradeLabel;
    this.signalLabelEl.textContent = tr.signalLabel;
    this.bpLabelEl.textContent = tr.bpLabel;
    this.bcLabelEl.textContent = tr.bcLabel;
    this.slipBadgeEl.textContent = tr.slipBadge;
  }

  setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
  }

  update(
    physics: TrainPhysicsState,
    controls: TrainControls,
    sigState: SignalingState,
    scenario: ScenarioDef,
    camMode: CameraMode,
    muted: boolean
  ): void {
    const tr = t();
    const isJapan = this.route.region === 'japan';

    // 1. Station, Distance & Schedule Delta
    const targetSt = this.route.stations[sigState.targetStationIndex];
    const targetName = getStationName(targetSt);
    this.stationNameEl.textContent = targetName;
    const dist = sigState.distanceToStopM;
    this.stationDistEl.textContent =
      Math.abs(dist) >= 1000
        ? `${(dist / 1000).toFixed(2)} km`
        : `${Math.round(dist)} m`;

    const dSec = sigState.scheduleDeltaSec;
    const absD = Math.abs(dSec);
    const sign = dSec > 5 ? '+' : dSec < -5 ? '-' : '';
    const dm = Math.floor(absD / 60);
    const ds = absD % 60;
    this.scheduleDeltaEl.textContent = `${sign}${dm}:${String(ds).padStart(2, '0')}`;
    this.scheduleDeltaEl.className = `hud-delta ${dSec > 25 ? 'late' : dSec < -10 ? 'early' : 'on-time'}`;

    const clockSec = scenario.startClockMinutes * 60 + sigState.elapsedSec;
    this.clockEl.textContent = formatClockTime(clockSec);

    // 2. Speedometer Dial (0–340 km/h for Shinkansen, 0–160 km/h for Alps)
    const maxDial = isJapan ? 340 : 160;
    const arcLen = 236;
    const speedAbs = Math.max(0, Math.abs(physics.speedKmh));
    this.speedValueEl.textContent = String(Math.round(speedAbs));

    const speedRatio = Math.min(1, speedAbs / maxDial);
    const limitRatio = Math.min(1, sigState.currentLimitKmh / maxDial);

    this.speedArcEl.style.strokeDasharray = `${arcLen}`;
    this.speedArcEl.style.strokeDashoffset = `${arcLen * (1 - speedRatio)}`;
    this.speedArcEl.classList.toggle('overspeed', sigState.overspeedKmh > 2.5);
    this.speedArcEl.classList.toggle('warning', sigState.overspeedKmh > 0.5 && sigState.overspeedKmh <= 2.5);

    this.limitArcEl.style.strokeDasharray = `${arcLen}`;
    this.limitArcEl.style.strokeDashoffset = `${arcLen * (1 - limitRatio)}`;

    this.speedLimitBadgeEl.textContent = String(sigState.currentLimitKmh);
    this.speedLimitBadgeEl.classList.toggle('overspeed', sigState.overspeedKmh > 2.5);

    const speedWarnRange = isJapan ? 2600 : 1200;
    if (sigState.nextSpeedChange && sigState.nextSpeedChange.distanceM < speedWarnRange) {
      const arrow = sigState.nextSpeedChange.limitKmh < sigState.currentLimitKmh ? '▼' : '▲';
      const dStr =
        sigState.nextSpeedChange.distanceM >= 1000
          ? `${(sigState.nextSpeedChange.distanceM / 1000).toFixed(1)}km`
          : `${Math.round(sigState.nextSpeedChange.distanceM)}m`;
      this.nextLimitEl.textContent = `${arrow}${sigState.nextSpeedChange.limitKmh} · ${dStr}`;
      this.nextLimitEl.classList.toggle('drop', sigState.nextSpeedChange.limitKmh < sigState.currentLimitKmh);
    } else {
      this.nextLimitEl.textContent = `${Math.round(physics.s / 10) / 100} km`;
      this.nextLimitEl.classList.remove('drop');
    }

    // 3. Tractive Effort, Grade & Warning Badges
    const te = Math.round(physics.tractiveEffortKn);
    this.effortValEl.textContent = `${te > 0 ? '+' : ''}${te} kN`;
    const teScale = isJapan ? 365 : 280;
    const teRatio = Math.max(-1, Math.min(1, te / teScale));
    if (teRatio >= 0) {
      this.effortBarEl.style.left = '50%';
      this.effortBarEl.style.width = `${teRatio * 50}%`;
      this.effortBarEl.className = 'dmi-effort-fill power';
    } else {
      const w = Math.abs(teRatio) * 50;
      this.effortBarEl.style.left = `${50 - w}%`;
      this.effortBarEl.style.width = `${w}%`;
      this.effortBarEl.className = 'dmi-effort-fill regen';
    }

    const gradePct = physics.grade * 100;
    this.gradeEl.textContent = `${gradePct >= 0 ? '+' : ''}${gradePct.toFixed(1)}%`;
    this.gradeEl.classList.toggle('steep-up', gradePct > 1.8);
    this.gradeEl.classList.toggle('steep-down', gradePct < -1.8);

    this.slipBadgeEl.classList.toggle('hidden', !physics.isSlipping);
    this.interlockBadgeEl.classList.toggle('hidden', !physics.tractionInterlock);
    this.interlockBadgeEl.textContent = controls.emergency ? tr.emrgBadge : tr.doorLockBadge;

    // 4. Signal & Pneumatic Brake Gauges
    if (sigState.nextSignal) {
      this.sigLampEl.className = `sig-lamp ${sigState.nextSignal.aspect}`;
      this.sigDistEl.textContent =
        sigState.nextSignal.distanceM >= 1000
          ? `${(sigState.nextSignal.distanceM / 1000).toFixed(1)} km`
          : `${Math.round(sigState.nextSignal.distanceM)} m`;
    } else {
      this.sigLampEl.className = 'sig-lamp red';
      this.sigDistEl.textContent = tr.endLabel;
    }

    this.bpValEl.textContent = physics.brakePipeBar.toFixed(1);
    this.bcValEl.textContent = physics.brakeCylinderBar.toFixed(1);
    this.bpBarEl.style.width = `${Math.max(0, Math.min(100, (physics.brakePipeBar / 5.0) * 100))}%`;
    this.bcBarEl.style.width = `${Math.max(0, Math.min(100, (physics.brakeCylinderBar / 3.8) * 100))}%`;

    // 5. AWS / KVB Alert Banner
    if (sigState.aws.active) {
      this.awsBannerEl.classList.remove('hidden');
      this.awsReasonEl.textContent = `${sigState.aws.reason} · ${tr.awsTapSuffix}`;
      this.awsBarEl.style.width = `${Math.max(0, (sigState.aws.timerSec / sigState.aws.maxTimerSec) * 100)}%`;
    } else {
      this.awsBannerEl.classList.add('hidden');
    }

    // 6. Platform Boarding Banner
    const showBoarding = sigState.atPlatform && !sigState.finished;
    this.boardingBannerEl.classList.toggle('hidden', !showBoarding);
    if (showBoarding) {
      if (physics.doorState === 'closed' && !sigState.readyToDepart) {
        this.boardingTextEl.textContent = tr.boardingTapDoors(targetName.toUpperCase());
        this.boardingFillEl.style.width = '0%';
      } else if (sigState.readyToDepart) {
        this.boardingTextEl.textContent = tr.boardingCompleteBanner;
        this.boardingFillEl.style.width = '100%';
      } else {
        const pct = Math.round(sigState.boardingProgress * 100);
        this.boardingTextEl.textContent = tr.boardingProgress(pct);
        this.boardingFillEl.style.width = `${pct}%`;
      }
    }

    // 7. Event Toast
    if (sigState.recentEvent && sigState.recentEvent.id !== this.lastToastId) {
      this.lastToastId = sigState.recentEvent.id;
      this.toastEl.textContent = sigState.recentEvent.text;
      this.toastEl.className = `hud-toast tone-${sigState.recentEvent.tone}`;
      if (this.toastTimeout) window.clearTimeout(this.toastTimeout);
      this.toastTimeout = window.setTimeout(() => {
        this.toastEl.classList.add('hidden');
      }, 4200);
    }

    // 8. Top Bar Button States
    (this.camBtnEl.querySelector('#hud-cam-val') as HTMLElement).textContent = tr.camModes[camMode];
    (this.lightBtnEl.querySelector('#hud-light-val') as HTMLElement).textContent = tr.lightModes[controls.headlights];
    this.lightBtnEl.classList.toggle('active', controls.headlights > 0);

    (this.wiperBtnEl.querySelector('#hud-wiper-val') as HTMLElement).textContent = controls.wipers
      ? tr.wiperOn
      : tr.wiperOff;
    this.wiperBtnEl.classList.toggle('active', controls.wipers);

    this.muteBtnEl.textContent = muted ? tr.soundMuted : tr.soundOn;
    this.muteBtnEl.classList.toggle('muted', muted);

    // 9. Draw live Track Elevation, Structures & Speed Profile Mini-Map
    this.drawTrackProfile(physics.s, sigState);
  }

  private drawTrackProfile(currentS: number, sigState: SignalingState): void {
    const cssW = Math.max(180, Math.round(this.profileCanvas.clientWidth || 320));
    if (this.profileCanvas.width !== cssW) {
      this.profileCanvas.width = cssW;
    }
    const ctx = this.profileCtx;
    const w = this.profileCanvas.width;
    const h = this.profileCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const lookaheadM = this.route.region === 'japan' ? 4600 : 2200;
    const startSample = this.route.spline.sampleAt(currentS);
    const baseElev = startSample.elevationASL;

    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.68);
    ctx.lineTo(w, h * 0.68);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, h);
    const steps = 44;
    for (let i = 0; i <= steps; i++) {
      const ds = (i / steps) * lookaheadM;
      const sp = this.route.spline.sampleAt(currentS + ds);
      const x = (i / steps) * w;
      const relElev = sp.elevationASL - baseElev;
      const y = h * 0.68 - Math.max(-18, Math.min(24, relElev * 0.36));
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(130, 165, 200, 0.36)');
    grad.addColorStop(1, 'rgba(130, 165, 200, 0.04)');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const ds = (i / steps) * lookaheadM;
      const sp = this.route.spline.sampleAt(currentS + ds);
      const x = (i / steps) * w;
      const relElev = sp.elevationASL - baseElev;
      const y = h * 0.68 - Math.max(-18, Math.min(24, relElev * 0.36));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#9cc0e6';
    ctx.lineWidth = 2;
    ctx.stroke();

    for (const st of this.route.structures) {
      if (st.sEnd < currentS || st.sStart > currentS + lookaheadM) continue;
      const x0 = Math.max(0, ((st.sStart - currentS) / lookaheadM) * w);
      const x1 = Math.min(w, ((st.sEnd - currentS) / lookaheadM) * w);
      ctx.fillStyle =
        st.kind === 'tunnel'
          ? 'rgba(240, 180, 41, 0.62)'
          : st.kind === 'viaduct' || st.kind === 'truss_bridge'
            ? 'rgba(76, 178, 224, 0.62)'
            : 'rgba(180, 190, 200, 0.45)';
      ctx.fillRect(x0, 3, Math.max(3, x1 - x0), 3.5);
    }

    ctx.font = '600 9px "JetBrains Mono", monospace';
    for (const st of this.route.stations) {
      const ds = st.sStop - currentS;
      if (ds < 0 || ds > lookaheadM) continue;
      const x = (ds / lookaheadM) * w;
      ctx.strokeStyle = 'rgba(242, 245, 248, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, 10);
      ctx.lineTo(x, h - 4);
      ctx.stroke();

      const label = getStationName(st).toUpperCase();
      const textW = ctx.measureText(label).width;
      const lx = Math.max(14, Math.min(w - textW - 6, x - textW * 0.5));
      ctx.fillStyle = 'rgba(11, 16, 22, 0.82)';
      ctx.fillRect(lx - 3, 9, textW + 6, 12);
      ctx.fillStyle = '#f2f5f8';
      ctx.fillText(label, lx, 18);
    }

    for (const sig of this.route.signals) {
      const ds = sig.s - currentS;
      if (ds < 0 || ds > lookaheadM) continue;
      const x = (ds / lookaheadM) * w;
      const asp = sigState.aspects[sig.id] ?? 'green';
      ctx.fillStyle = asp === 'red' ? '#ff3b30' : asp === 'amber' ? '#f5b82e' : '#32d977';
      ctx.beginPath();
      ctx.arc(x, h - 9, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.font = '700 10px "Space Grotesk", sans-serif';
    const wbChar = t().whistleBoardLetter;
    for (const wb of this.route.whistleBoards) {
      const ds = wb.s - currentS;
      if (ds < 0 || ds > lookaheadM) continue;
      const x = (ds / lookaheadM) * w;
      ctx.fillStyle = '#f4f5f7';
      ctx.fillText(wbChar, Math.max(12, Math.min(w - 12, x - 3)), h - 16);
    }

    ctx.fillStyle = '#e03b2d';
    ctx.beginPath();
    ctx.arc(6, h * 0.68, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }
}
