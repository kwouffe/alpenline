import type { AITrainState, TrainControls, TrainPhysicsState } from '../types.ts';

/**
 * 100% Procedural Web Audio API Railway Sound Synthesizer.
 * Synthesizes authentic European electric locomotive acoustics in real time with zero external audio assets:
 * - Taurus / Re 460 stepping three-phase traction inverter harmonics
 * - Speed-proportional rail rolling rumble, bridge hollow resonance & tunnel booming low-pass
 * - Double-axle rail-joint clack-clack impulses
 * - Curve wheel-flange squeal
 * - Dual-tone brassy Swiss Alpine air horn (F4 + A4 chord)
 * - Westinghouse pneumatic air brake hiss & main reservoir compressor thump
 * - AWS/PZB cab alert, acknowledgment chime, door warning beeps, and AI passing Doppler whoosh
 */
export class RailwaySoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private volume = 0.72;
  private muted = false;
  private initialized = false;

  // Continuous synthesis nodes
  private motorOsc1: OscillatorNode | null = null;
  private motorOsc2: OscillatorNode | null = null;
  private motorGain: GainNode | null = null;
  private motorFilter: BiquadFilterNode | null = null;

  private rollGain: GainNode | null = null;
  private rollFilter: BiquadFilterNode | null = null;
  private tunnelBoomGain: GainNode | null = null;

  private squealOsc: OscillatorNode | null = null;
  private squealGain: GainNode | null = null;

  private brakeHissGain: GainNode | null = null;
  private compressorOsc: OscillatorNode | null = null;
  private compressorGain: GainNode | null = null;

  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;

  private dopplerGain: GainNode | null = null;
  private dopplerFilter: BiquadFilterNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private prevBpBar = 5.0;
  private awsBeepTimer = 0;
  private doorBeepTimer = 0;

  // Iconic European electric inverter stepping frequencies (Hz)
  private readonly inverterSteps = [146.8, 164.8, 185.0, 196.0, 220.0, 246.9, 277.2, 293.7];

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.buildGraph();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.syncMasterGain();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncMasterGain();
  }

  isMuted(): boolean {
    return this.muted;
  }

  private syncMasterGain(): void {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
  }

  private buildGraph(): void {
    if (!this.ctx || this.initialized) return;
    const ctx = this.ctx;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;
    this.masterGain.connect(ctx.destination);

    // Pre-generate 3 seconds of rich stereo pink/white noise for rolling, hiss, joints, Doppler
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 3;
    const buf = ctx.createBuffer(1, length, sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.14) * 1.4));
    }
    this.noiseBuffer = buf;

    // 1. Electric Traction Motor Inverter (Dual harmonic oscillators)
    this.motorOsc1 = ctx.createOscillator();
    this.motorOsc2 = ctx.createOscillator();
    this.motorOsc1.type = 'sawtooth';
    this.motorOsc2.type = 'triangle';
    this.motorOsc1.frequency.value = 146.8;
    this.motorOsc2.frequency.value = 293.6;

    this.motorFilter = ctx.createBiquadFilter();
    this.motorFilter.type = 'bandpass';
    this.motorFilter.frequency.value = 420;
    this.motorFilter.Q.value = 2.4;

    this.motorGain = ctx.createGain();
    this.motorGain.gain.value = 0;

    this.motorOsc1.connect(this.motorFilter);
    this.motorOsc2.connect(this.motorFilter);
    this.motorFilter.connect(this.motorGain);
    this.motorGain.connect(this.masterGain);
    this.motorOsc1.start();
    this.motorOsc2.start();

    // 2. Continuous Rail Rolling Rumble
    const rollSrc = ctx.createBufferSource();
    rollSrc.buffer = buf;
    rollSrc.loop = true;
    this.rollFilter = ctx.createBiquadFilter();
    this.rollFilter.type = 'lowpass';
    this.rollFilter.frequency.value = 180;
    this.rollGain = ctx.createGain();
    this.rollGain.gain.value = 0;
    rollSrc.connect(this.rollFilter);
    this.rollFilter.connect(this.rollGain);
    this.rollGain.connect(this.masterGain);
    rollSrc.start();

    // 3. Tunnel Acoustic Boom (deep resonant pressure noise)
    const tunnelSrc = ctx.createBufferSource();
    tunnelSrc.buffer = buf;
    tunnelSrc.loop = true;
    const tunnelFilter = ctx.createBiquadFilter();
    tunnelFilter.type = 'bandpass';
    tunnelFilter.frequency.value = 105;
    tunnelFilter.Q.value = 1.6;
    this.tunnelBoomGain = ctx.createGain();
    this.tunnelBoomGain.gain.value = 0;
    tunnelSrc.connect(tunnelFilter);
    tunnelFilter.connect(this.tunnelBoomGain);
    this.tunnelBoomGain.connect(this.masterGain);
    tunnelSrc.start();

    // 4. Curve Flange Squeal
    this.squealOsc = ctx.createOscillator();
    this.squealOsc.type = 'sine';
    this.squealOsc.frequency.value = 2580;
    this.squealGain = ctx.createGain();
    this.squealGain.gain.value = 0;
    this.squealOsc.connect(this.squealGain);
    this.squealGain.connect(this.masterGain);
    this.squealOsc.start();

    // 5. Westinghouse Pneumatic Air Brake Hiss
    const hissSrc = ctx.createBufferSource();
    hissSrc.buffer = buf;
    hissSrc.loop = true;
    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = 'highpass';
    hissFilter.frequency.value = 2600;
    this.brakeHissGain = ctx.createGain();
    this.brakeHissGain.gain.value = 0;
    hissSrc.connect(hissFilter);
    hissFilter.connect(this.brakeHissGain);
    this.brakeHissGain.connect(this.masterGain);
    hissSrc.start();

    // 6. Main Reservoir Compressor Hum
    this.compressorOsc = ctx.createOscillator();
    this.compressorOsc.type = 'triangle';
    this.compressorOsc.frequency.value = 54;
    this.compressorGain = ctx.createGain();
    this.compressorGain.gain.value = 0;
    this.compressorOsc.connect(this.compressorGain);
    this.compressorGain.connect(this.masterGain);
    this.compressorOsc.start();

    // 7. Twin-Tone Alpine Air Horn (F4 349.2 Hz + A4 440.0 Hz brassy chord)
    this.hornOsc1 = ctx.createOscillator();
    this.hornOsc2 = ctx.createOscillator();
    this.hornOsc1.type = 'sawtooth';
    this.hornOsc2.type = 'sawtooth';
    this.hornOsc1.frequency.value = 349.23;
    this.hornOsc2.frequency.value = 440.0;
    const hornFilter = ctx.createBiquadFilter();
    hornFilter.type = 'bandpass';
    hornFilter.frequency.value = 880;
    hornFilter.Q.value = 1.4;
    this.hornGain = ctx.createGain();
    this.hornGain.gain.value = 0;
    this.hornOsc1.connect(hornFilter);
    this.hornOsc2.connect(hornFilter);
    hornFilter.connect(this.hornGain);
    this.hornGain.connect(this.masterGain);
    this.hornOsc1.start();
    this.hornOsc2.start();

    // 8. Oncoming AI Express Doppler Whoosh
    const dopSrc = ctx.createBufferSource();
    dopSrc.buffer = buf;
    dopSrc.loop = true;
    this.dopplerFilter = ctx.createBiquadFilter();
    this.dopplerFilter.type = 'bandpass';
    this.dopplerFilter.frequency.value = 420;
    this.dopplerFilter.Q.value = 0.9;
    this.dopplerGain = ctx.createGain();
    this.dopplerGain.gain.value = 0;
    dopSrc.connect(this.dopplerFilter);
    this.dopplerFilter.connect(this.dopplerGain);
    this.dopplerGain.connect(this.masterGain);
    dopSrc.start();

    this.initialized = true;
  }

  update(
    physics: TrainPhysicsState,
    controls: TrainControls,
    aiTrain: AITrainState,
    awsActive: boolean,
    dt: number
  ): void {
    if (!this.ctx || !this.initialized || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const speedAbs = Math.abs(physics.speedKmh);
    const speedNorm = Math.min(1, speedAbs / 120);

    // 1. Stepping Electric Traction Motor Inverter
    const effortNorm = Math.min(1, Math.abs(physics.tractiveEffortKn) / 220);
    let baseFreq = 146.8;
    if (speedAbs < 34) {
      const idx = Math.min(this.inverterSteps.length - 1, Math.floor((speedAbs / 34) * this.inverterSteps.length));
      baseFreq = this.inverterSteps[idx];
    } else {
      // Smooth continuous IGBT carrier whine above 34 km/h
      baseFreq = 293.7 + (speedAbs - 34) * 5.2;
    }
    // Wheelslip pitch surge!
    if (physics.isSlipping) {
      baseFreq *= 1 + physics.wheelSlip * 0.55;
    }
    this.motorOsc1?.frequency.setTargetAtTime(baseFreq, t, 0.045);
    this.motorOsc2?.frequency.setTargetAtTime(baseFreq * 2.005, t, 0.045);
    this.motorFilter?.frequency.setTargetAtTime(baseFreq * 1.9, t, 0.05);
    const motorVol = (effortNorm * 0.095 + (physics.isSlipping ? 0.06 : 0)) * (speedAbs > 0.3 || effortNorm > 0.08 ? 1 : 0);
    this.motorGain?.gain.setTargetAtTime(motorVol, t, 0.06);

    // 2. Rail Rolling Bed + Steel Bridge Hollow Resonance
    const bridgeBoost = physics.currentStructure === 'truss_bridge' ? 1.55 : 1.0;
    const rollCut = (110 + speedNorm * 480) * (physics.currentStructure === 'truss_bridge' ? 1.4 : 1.0);
    this.rollFilter?.frequency.setTargetAtTime(rollCut, t, 0.08);
    this.rollGain?.gain.setTargetAtTime(Math.min(0.42, speedNorm * 0.25 * bridgeBoost), t, 0.08);

    // 3. Tunnel Acoustic Boom
    const tunnelVol = physics.tunnelFactor * speedNorm * 0.38;
    this.tunnelBoomGain?.gain.setTargetAtTime(tunnelVol, t, 0.12);

    // 4. Curve Flange Squeal
    const curveFactor = Math.max(0, Math.abs(physics.curvature) * 580 - 0.55);
    const squealVol = Math.min(0.035, curveFactor * speedNorm * 0.04);
    this.squealOsc?.frequency.setTargetAtTime(2420 + speedNorm * 420, t, 0.1);
    this.squealGain?.gain.setTargetAtTime(squealVol, t, 0.12);

    // 5. Westinghouse Air Brake Venting Hiss
    const bpDeltaRate = Math.abs(physics.brakePipeBar - this.prevBpBar) / Math.max(0.008, dt);
    this.prevBpBar = physics.brakePipeBar;
    const hissVol = Math.min(0.24, bpDeltaRate * 0.16);
    this.brakeHissGain?.gain.setTargetAtTime(hissVol, t, 0.035);

    // 6. Main Reservoir Compressor
    this.compressorGain?.gain.setTargetAtTime(physics.compressorActive ? 0.032 : 0, t, 0.15);

    // 7. Dual-Tone Air Horn (with tunnel echo lift!)
    const hornTarget = controls.horn ? 0.22 + physics.tunnelFactor * 0.07 : 0;
    this.hornGain?.gain.setTargetAtTime(hornTarget, t, controls.horn ? 0.025 : 0.11);

    // 8. Oncoming AI Train Doppler Whoosh
    const pass = aiTrain.passingFactor;
    if (this.dopplerFilter && this.dopplerGain) {
      const signed = aiTrain.s - physics.s;
      const dopFreq = signed > 0 ? 520 : 185;
      this.dopplerFilter.frequency.setTargetAtTime(dopFreq, t, 0.09);
      this.dopplerGain.gain.setTargetAtTime(pass * 0.36, t, 0.05);
    }

    // 9. Pulsing AWS / PZB Alert Tone
    if (awsActive) {
      this.awsBeepTimer -= dt;
      if (this.awsBeepTimer <= 0) {
        this.awsBeepTimer = 0.42;
        this.playTone(960, 0.16, 0.14, 'square');
      }
    } else {
      this.awsBeepTimer = 0;
    }

    // 10. Door Closing European Warning Beeps
    if (physics.doorState === 'closing') {
      this.doorBeepTimer -= dt;
      if (this.doorBeepTimer <= 0) {
        this.doorBeepTimer = 0.36;
        this.playTone(1880, 0.12, 0.09, 'sine');
      }
    } else {
      this.doorBeepTimer = 0;
    }
  }

  /** Trigger realistic double-axle "ka-thunk, ka-thunk" rail joint impulse */
  playRailJoint(speedKmh: number, onBridge = false): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const speedNorm = Math.min(1, Math.abs(speedKmh) / 95);
    if (speedNorm < 0.05) return;

    const axleDelay = Math.max(0.055, Math.min(0.24, 2.6 / Math.max(3, Math.abs(speedKmh) / 3.6)));
    for (const offset of [0, axleDelay]) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = onBridge ? 240 : 155;
      filt.Q.value = onBridge ? 2.2 : 1.1;

      const g = this.ctx.createGain();
      const start = this.ctx.currentTime + offset;
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.18 * speedNorm * (onBridge ? 1.45 : 1), start + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.095);

      src.connect(filt);
      filt.connect(g);
      g.connect(this.masterGain);
      src.start(start, Math.random() * 1.5, 0.12);
    }
  }

  playAckChime(): void {
    this.playTone(1480, 0.18, 0.11, 'sine');
  }

  playBoardingDoneChime(): void {
    this.playTone(880, 0.14, 0.1, 'sine', 0);
    this.playTone(1174.66, 0.24, 0.11, 'sine', 0.14);
  }

  playLeverClick(): void {
    this.playTone(210, 0.028, 0.05, 'triangle');
  }

  private playTone(
    freq: number,
    durationSec: number,
    gainVal: number,
    type: OscillatorType,
    delaySec = 0
  ): void {
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + delaySec;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend();
    }
  }

  resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }
}
