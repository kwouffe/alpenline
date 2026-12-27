import type { SignalingState, TrainControls, TrainPhysicsState } from '../types.ts';

export interface ControlCallbacks {
  onLeverDetent: () => void;
  onToggleDoors: () => void;
  onAckAws: () => void;
  onCycleCamera: () => void;
  onToggleLights: () => void;
  onToggleWipers: () => void;
  onTogglePause: () => void;
  onUserInteract: () => void;
}

/**
 * Ergonomic Multi-Touch Mobile + Desktop Cab Controls.
 * - Left thumb rail: Combined Power (+1.0) / Coast (0) / Dynamic Brake (-1.0) with detent haptics
 * - Right thumb rail: Westinghouse Indirect Air Brake (0.0 REL .. 1.0 FULL)
 * - Right thumb tactile cluster: HORN (hold), DOORS, SAND (hold), EMRG
 * - Full Desktop keyboard shortcuts (W/S power, A/D brake, Space horn, O doors, X sand, F AWS, L lights, R wipers, V cam, E emrg, Esc/P pause)
 */
export class CabControlsUI {
  readonly root: HTMLElement;

  private powerRailEl!: HTMLElement;
  private powerThumbEl!: HTMLElement;
  private powerFillEl!: HTMLElement;
  private powerValEl!: HTMLElement;

  private brakeRailEl!: HTMLElement;
  private brakeThumbEl!: HTMLElement;
  private brakeFillEl!: HTMLElement;
  private brakeValEl!: HTMLElement;

  private hornBtnEl!: HTMLButtonElement;
  private doorsBtnEl!: HTMLButtonElement;
  private sandBtnEl!: HTMLButtonElement;
  private emrgBtnEl!: HTMLButtonElement;

  private activePowerPtr: number | null = null;
  private activeBrakePtr: number | null = null;
  private lastPowerNotch = 0;
  private lastBrakeNotch = 2;

  private readonly controls: TrainControls;
  private readonly cb: ControlCallbacks;
  private keysHeld = new Set<string>();

  constructor(controls: TrainControls, cb: ControlCallbacks) {
    this.controls = controls;
    this.cb = cb;
    this.root = document.createElement('div');
    this.root.className = 'cab-controls hidden';
    this.root.innerHTML = this.buildMarkup();
    this.bindElements();
    this.bindPointerLevers();
    this.bindKeyboard();
  }

  private buildMarkup(): string {
    return `
      <div class="lever-dock dock-left" aria-label="Power and Dynamic Brake Lever">
        <div class="lever-header">
          <span class="lever-title">PWR / DYN</span>
          <span class="lever-readout hud-mono" id="ctrl-power-val">COAST</span>
        </div>
        <div class="lever-rail power-rail" id="ctrl-power-rail" role="slider" aria-label="Power and Dynamic Brake" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0">
          <div class="rail-ticks">
            <span>MAX</span>
            <span>P3</span>
            <span>P1</span>
            <span class="zero-tick">0</span>
            <span>D1</span>
            <span>D3</span>
          </div>
          <div class="rail-center-line"></div>
          <div class="rail-fill power-fill" id="ctrl-power-fill"></div>
          <div class="lever-thumb power-thumb" id="ctrl-power-thumb">
            <span class="thumb-grip"></span>
          </div>
        </div>
        <button type="button" class="lever-quick-btn" id="ctrl-coast-btn">COAST [0]</button>
      </div>

      <div class="lever-dock dock-right" aria-label="Air Brake and Cab Actions">
        <div class="action-cluster">
          <button type="button" class="cab-btn btn-horn" id="ctrl-btn-horn">
            <span class="btn-main">HORN</span>
            <span class="btn-sub">HOLD</span>
          </button>
          <button type="button" class="cab-btn btn-doors" id="ctrl-btn-doors">
            <span class="btn-main">DOORS</span>
            <span class="btn-sub" id="ctrl-doors-sub">CLOSED</span>
          </button>
          <button type="button" class="cab-btn btn-sand" id="ctrl-btn-sand">
            <span class="btn-main">SAND</span>
            <span class="btn-sub" id="ctrl-sand-sub">100%</span>
          </button>
          <button type="button" class="cab-btn btn-emrg" id="ctrl-btn-emrg">
            <span class="btn-main">EMRG</span>
            <span class="btn-sub" id="ctrl-emrg-sub">ARMED</span>
          </button>
        </div>

        <div class="brake-column">
          <div class="lever-header">
            <span class="lever-title">AIR BRAKE</span>
            <span class="lever-readout hud-mono" id="ctrl-brake-val">35%</span>
          </div>
          <div class="lever-rail brake-rail" id="ctrl-brake-rail" role="slider" aria-label="Air Brake" aria-valuemin="0" aria-valuemax="100" aria-valuenow="35">
            <div class="rail-ticks">
              <span>REL</span>
              <span>MIN</span>
              <span>SRV</span>
              <span>MAX</span>
            </div>
            <div class="rail-fill brake-fill" id="ctrl-brake-fill"></div>
            <div class="lever-thumb brake-thumb" id="ctrl-brake-thumb">
              <span class="thumb-grip"></span>
            </div>
          </div>
          <button type="button" class="lever-quick-btn" id="ctrl-rel-btn">RELEASE</button>
        </div>
      </div>
    `;
  }

  private bindElements(): void {
    const q = <T extends HTMLElement>(sel: string): T => this.root.querySelector(sel) as T;
    this.powerRailEl = q('#ctrl-power-rail');
    this.powerThumbEl = q('#ctrl-power-thumb');
    this.powerFillEl = q('#ctrl-power-fill');
    this.powerValEl = q('#ctrl-power-val');

    this.brakeRailEl = q('#ctrl-brake-rail');
    this.brakeThumbEl = q('#ctrl-brake-thumb');
    this.brakeFillEl = q('#ctrl-brake-fill');
    this.brakeValEl = q('#ctrl-brake-val');

    this.hornBtnEl = q('#ctrl-btn-horn');
    this.doorsBtnEl = q('#ctrl-btn-doors');
    this.sandBtnEl = q('#ctrl-btn-sand');
    this.emrgBtnEl = q('#ctrl-btn-emrg');

    q('#ctrl-coast-btn').addEventListener('click', () => {
      this.cb.onUserInteract();
      this.controls.powerLever = 0;
      this.triggerHaptic(10);
      this.cb.onLeverDetent();
    });

    q('#ctrl-rel-btn').addEventListener('click', () => {
      this.cb.onUserInteract();
      this.controls.airBrakeLever = 0;
      if (this.controls.emergency) this.controls.emergency = false;
      this.triggerHaptic(10);
      this.cb.onLeverDetent();
    });

    // Holdable HORN button (pointer events work seamlessly on mobile touch & mouse)
    const setHorn = (on: boolean) => {
      this.cb.onUserInteract();
      this.controls.horn = on;
      this.hornBtnEl.classList.toggle('pressed', on);
      if (on) this.triggerHaptic(12);
    };
    this.hornBtnEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.hornBtnEl.setPointerCapture(e.pointerId);
      setHorn(true);
    });
    this.hornBtnEl.addEventListener('pointerup', () => setHorn(false));
    this.hornBtnEl.addEventListener('pointercancel', () => setHorn(false));

    // Holdable SAND button
    const setSand = (on: boolean) => {
      this.cb.onUserInteract();
      this.controls.sander = on;
      this.sandBtnEl.classList.toggle('pressed', on);
      if (on) this.triggerHaptic(8);
    };
    this.sandBtnEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.sandBtnEl.setPointerCapture(e.pointerId);
      setSand(true);
    });
    this.sandBtnEl.addEventListener('pointerup', () => setSand(false));
    this.sandBtnEl.addEventListener('pointercancel', () => setSand(false));

    // DOORS toggle
    this.doorsBtnEl.addEventListener('click', () => {
      this.cb.onUserInteract();
      this.triggerHaptic(12);
      this.cb.onToggleDoors();
    });

    // EMERGENCY brake toggle/latch
    this.emrgBtnEl.addEventListener('click', () => {
      this.cb.onUserInteract();
      this.controls.emergency = !this.controls.emergency;
      if (this.controls.emergency) {
        this.controls.powerLever = 0;
        this.controls.airBrakeLever = 1.0;
        this.triggerHaptic(35);
      } else {
        this.controls.airBrakeLever = 0.35;
        this.triggerHaptic(12);
      }
      this.cb.onLeverDetent();
    });
  }

  private bindPointerLevers(): void {
    const updatePowerFromClientY = (clientY: number) => {
      const rect = this.powerRailEl.getBoundingClientRect();
      const normTop = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
      // Top = +1.0 (Max Power), Middle = 0.0 (Coast), Bottom = -1.0 (Max Dynamic Brake)
      let val = 1 - normTop * 2;
      // Gentle magnetic center detent around Coast (0)
      if (Math.abs(val) < 0.075) val = 0;
      this.controls.powerLever = Math.max(-1, Math.min(1, val));

      const notch = Math.round(this.controls.powerLever * 5);
      if (notch !== this.lastPowerNotch) {
        this.lastPowerNotch = notch;
        this.triggerHaptic(notch === 0 ? 14 : 6);
        this.cb.onLeverDetent();
      }
    };

    this.powerRailEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.cb.onUserInteract();
      this.activePowerPtr = e.pointerId;
      this.powerRailEl.setPointerCapture(e.pointerId);
      updatePowerFromClientY(e.clientY);
    });
    this.powerRailEl.addEventListener('pointermove', (e) => {
      if (this.activePowerPtr !== e.pointerId) return;
      e.preventDefault();
      updatePowerFromClientY(e.clientY);
    });
    const endPower = (e: PointerEvent) => {
      if (this.activePowerPtr === e.pointerId) this.activePowerPtr = null;
    };
    this.powerRailEl.addEventListener('pointerup', endPower);
    this.powerRailEl.addEventListener('pointercancel', endPower);

    // Air Brake vertical rail: Top = 0.0 (Release), Bottom = 1.0 (Full Service)
    const updateBrakeFromClientY = (clientY: number) => {
      const rect = this.brakeRailEl.getBoundingClientRect();
      let val = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
      if (val < 0.06) val = 0;
      this.controls.airBrakeLever = val;
      if (val < 0.85 && this.controls.emergency) {
        this.controls.emergency = false;
      }

      const notch = Math.round(val * 5);
      if (notch !== this.lastBrakeNotch) {
        this.lastBrakeNotch = notch;
        this.triggerHaptic(notch === 0 ? 12 : 6);
        this.cb.onLeverDetent();
      }
    };

    this.brakeRailEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.cb.onUserInteract();
      this.activeBrakePtr = e.pointerId;
      this.brakeRailEl.setPointerCapture(e.pointerId);
      updateBrakeFromClientY(e.clientY);
    });
    this.brakeRailEl.addEventListener('pointermove', (e) => {
      if (this.activeBrakePtr !== e.pointerId) return;
      e.preventDefault();
      updateBrakeFromClientY(e.clientY);
    });
    const endBrake = (e: PointerEvent) => {
      if (this.activeBrakePtr === e.pointerId) this.activeBrakePtr = null;
    };
    this.brakeRailEl.addEventListener('pointerup', endBrake);
    this.brakeRailEl.addEventListener('pointercancel', endBrake);
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (this.root.classList.contains('hidden')) return;
      const code = e.code;
      this.keysHeld.add(code);
      this.cb.onUserInteract();

      if (code === 'Space' || code === 'KeyH') {
        e.preventDefault();
        this.controls.horn = true;
        this.hornBtnEl.classList.add('pressed');
      } else if (code === 'KeyX') {
        this.controls.sander = true;
        this.sandBtnEl.classList.add('pressed');
      } else if (code === 'KeyO' && !e.repeat) {
        this.cb.onToggleDoors();
      } else if ((code === 'KeyF' || code === 'Enter') && !e.repeat) {
        this.cb.onAckAws();
      } else if (code === 'KeyV' && !e.repeat) {
        this.cb.onCycleCamera();
      } else if (code === 'KeyL' && !e.repeat) {
        this.cb.onToggleLights();
      } else if (code === 'KeyR' && !e.repeat) {
        this.cb.onToggleWipers();
      } else if (code === 'KeyE' && !e.repeat) {
        this.controls.emergency = !this.controls.emergency;
        if (this.controls.emergency) {
          this.controls.powerLever = 0;
          this.controls.airBrakeLever = 1.0;
        } else {
          this.controls.airBrakeLever = 0.25;
        }
        this.cb.onLeverDetent();
      } else if ((code === 'Escape' || code === 'KeyP') && !e.repeat) {
        this.cb.onTogglePause();
      } else if (code === 'Digit0' && !e.repeat) {
        this.controls.powerLever = 0;
        this.cb.onLeverDetent();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keysHeld.delete(e.code);
      if (e.code === 'Space' || e.code === 'KeyH') {
        this.controls.horn = false;
        this.hornBtnEl.classList.remove('pressed');
      } else if (e.code === 'KeyX') {
        this.controls.sander = false;
        this.sandBtnEl.classList.remove('pressed');
      }
    });
  }

  /** Process smooth continuous desktop keyboard inputs (W/S throttle, D/A brake) */
  processKeyboard(dt: number): void {
    const rate = 0.85 * dt;
    if (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp')) {
      this.controls.powerLever = Math.min(1, this.controls.powerLever + rate);
    }
    if (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown')) {
      this.controls.powerLever = Math.max(-1, this.controls.powerLever - rate);
    }
    if (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight')) {
      this.controls.airBrakeLever = Math.min(1, this.controls.airBrakeLever + rate);
    }
    if (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft')) {
      this.controls.airBrakeLever = Math.max(0, this.controls.airBrakeLever - rate);
      if (this.controls.airBrakeLever < 0.8 && this.controls.emergency) {
        this.controls.emergency = false;
      }
    }
  }

  setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
    if (!visible) {
      this.keysHeld.clear();
      this.controls.horn = false;
      this.controls.sander = false;
    }
  }

  syncVisuals(physics: TrainPhysicsState, sigState: SignalingState): void {
    // 1. Power / Dynamic lever thumb & fill
    const p = this.controls.powerLever; // -1 .. +1
    const pTopPct = (1 - p) * 50; // +1 -> 0%, 0 -> 50%, -1 -> 100%
    this.powerThumbEl.style.top = `${pTopPct}%`;
    if (p >= 0) {
      this.powerFillEl.style.top = `${pTopPct}%`;
      this.powerFillEl.style.height = `${p * 50}%`;
      this.powerFillEl.className = 'rail-fill power-fill is-power';
    } else {
      this.powerFillEl.style.top = '50%';
      this.powerFillEl.style.height = `${Math.abs(p) * 50}%`;
      this.powerFillEl.className = 'rail-fill power-fill is-dyn';
    }
    this.powerValEl.textContent =
      Math.abs(p) < 0.03 ? 'COAST' : p > 0 ? `P ${Math.round(p * 100)}%` : `DYN ${Math.round(-p * 100)}%`;

    // 2. Air Brake lever thumb & fill
    const b = this.controls.emergency ? 1.0 : this.controls.airBrakeLever;
    this.brakeThumbEl.style.top = `${b * 100}%`;
    this.brakeFillEl.style.top = '0%';
    this.brakeFillEl.style.height = `${b * 100}%`;
    this.brakeValEl.textContent = this.controls.emergency
      ? 'EMRG'
      : b < 0.03
        ? 'REL'
        : `${Math.round(b * 100)}%`;

    // 3. Action button dynamic cues
    const wbNear =
      sigState.nextWhistleBoard !== null &&
      !sigState.nextWhistleBoard.acknowledged &&
      sigState.nextWhistleBoard.distanceM < 135;
    this.hornBtnEl.classList.toggle('cue-pulse', wbNear);

    const doorCue =
      sigState.atPlatform &&
      ((physics.doorState === 'closed' && !sigState.readyToDepart) ||
        (physics.doorState === 'open' && sigState.readyToDepart));
    this.doorsBtnEl.classList.toggle('cue-ready', doorCue);
    this.doorsBtnEl.classList.toggle('active-open', physics.doorState !== 'closed');
    (this.doorsBtnEl.querySelector('#ctrl-doors-sub') as HTMLElement).textContent =
      physics.doorState === 'open'
        ? 'OPEN'
        : physics.doorState === 'opening'
          ? 'OPENING'
          : physics.doorState === 'closing'
            ? 'CLOSING'
            : 'CLOSED';

    this.sandBtnEl.classList.toggle('cue-warn', physics.isSlipping);
    (this.sandBtnEl.querySelector('#ctrl-sand-sub') as HTMLElement).textContent = `${Math.round(physics.sandLevel * 100)}%`;

    this.emrgBtnEl.classList.toggle('latched', this.controls.emergency);
    (this.emrgBtnEl.querySelector('#ctrl-emrg-sub') as HTMLElement).textContent = this.controls.emergency
      ? 'RESET'
      : 'STOP';
  }

  private triggerHaptic(ms: number): void {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(ms);
      } catch {
        // Ignore browsers blocking vibrate before user gesture
      }
    }
  }
}
