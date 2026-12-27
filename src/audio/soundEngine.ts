import type { AITrainState, TrainControls, TrainPhysicsState } from '../types.ts';

export type SoundProfile = 'alpine' | 'shinkansen';

/**
 * 100% Procedural Web Audio API Railway Sound Synthesizer.
 * Carefully engineered for pleasant, warm, realistic cab acoustics (zero harsh buzz or shrill whine):
 * - Smooth warm sine/triangle traction hum with gentle low-pass filter (75 Hz -> 235 Hz)
 * - Soft transformer/blower bass undertone & high-speed aerodynamic slipstream rush
 * - Realistic wheel-on-rail rolling bed, steel bridge resonance & tunnel acoustic pressure boom
 * - Softened double-axle rail-joint clacks & subtle curve flange shimmer
 * - Region-authentic horns: Alpine warm twin-tone (F4+A4) or Japanese Shinkansen melodic chime-horn
 * - Westinghouse/ATC pneumatic hiss, compressor hum, cab alert chimes, and Doppler whoosh
 */
export class RailwaySoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private volume = 0.68;
  private muted = false;
  private initialized = false;
  private profile: SoundProfile = 'alpine';

  // Smooth electric traction hum (warm fundamental + soft octave harmonic)
  private motorOsc1: OscillatorNode | null = null;
  private motorOsc2: OscillatorNode | null = null;
  private motorGain: GainNode | null = null;
  private motorFilter: BiquadFilterNode | null = null;

  // Low-frequency traction transformer / cooling blower warmth
  private humOsc: OscillatorNode | null = null;
  private humGain: GainNode | null = null;

  // Rail rolling bed & high-speed aerodynamic wind rush
  private rollGain: GainNode | null = null;
  private rollFilter: BiquadFilterNode | null = null;
  private aeroGain: GainNode | null = null;
  private aeroFilter: BiquadFilterNode | null = null;
  private tunnelBoomGain: GainNode | null = null;

  // Subtle curve flange shimmer
  private squealOsc: OscillatorNode | null = null;
  private squealGain: GainNode | null = null;

  // Pneumatics
  private brakeHissGain: GainNode | null = null;
  private compressorOsc: OscillatorNode | null = null;
  private compressorGain: GainNode | null = null;

  // Horn
  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornFilter: BiquadFilterNode | null = null;
  private hornGain: GainNode | null = null;

  // Oncoming train Doppler whoosh
  private dopplerGain: GainNode | null = null;
  private dopplerFilter: BiquadFilterNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private prevBpBar = 5.0;
  private awsBeepTimer = 0;
  private doorBeepTimer = 0;

  setProfile(profile: SoundProfile): void {
    this.profile = profile;
    if (this.ctx && this.hornOsc1 && this.hornOsc2 && this.hornFilter) {
      const t = this.ctx.currentTime;
      if (profile === 'shinkansen') {
        // Authentic warm Japanese Shinkansen harmonic air-horn (E4 + G#4 mellow chord)
        this.hornOsc1.frequency.setTargetAtTime(329.63, t, 0.02);
        this.hornOsc2.frequency.setTargetAtTime(415.3, t, 0.02);
        this.hornFilter.frequency.setTargetAtTime(720, t, 0.02);
      } else {
        // European Alpine twin-tone brass horn (F4 + A4)
        this.hornOsc1.frequency.setTargetAtTime(349.23, t, 0.02);
        this.hornOsc2.frequency.setTargetAtTime(440.0, t, 0.02);
        this.hornFilter.frequency.setTargetAtTime(840, t, 0.02);
      }
    }
  }

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.buildGraph();
      this.setProfile(this.profile);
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

    // Smooth brown/pink noise buffer (warm, never harsh static)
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
      b2 = 0.95 * b2 + white * 0.045;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.08) * 1.35));
    }
    this.noiseBuffer = buf;

    // 1. Warm Smooth Electric Traction Motor (Sine + Soft Triangle through gentle low-pass!)
    // Replaces harsh shrill sawtooth with deep, velvety modern IGBT/SiC cab-insulated acoustics.
    this.motorOsc1 = ctx.createOscillator();
    this.motorOsc2 = ctx.createOscillator();
    this.motorOsc1.type = 'sine';
    this.motorOsc2.type = 'triangle';
    this.motorOsc1.frequency.value = 82;
    this.motorOsc2.frequency.value = 164;

    const osc2Trim = ctx.createGain();
    osc2Trim.gain.value = 0.28; // Keep upper harmonic subtle & silky

    this.motorFilter = ctx.createBiquadFilter();
    this.motorFilter.type = 'lowpass';
    this.motorFilter.frequency.value = 340;
    this.motorFilter.Q.value = 0.7;

    this.motorGain = ctx.createGain();
    this.motorGain.gain.value = 0;

    this.motorOsc1.connect(this.motorFilter);
    this.motorOsc2.connect(osc2Trim);
    osc2Trim.connect(this.motorFilter);
    this.motorFilter.connect(this.motorGain);
    this.motorGain.connect(this.masterGain);
    this.motorOsc1.start();
    this.motorOsc2.start();

    // 1B. Deep Transformer / Traction Power Hum (50-95 Hz warm foundation)
    this.humOsc = ctx.createOscillator();
    this.humOsc.type = 'sine';
    this.humOsc.frequency.value = 62;
    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0;
    this.humOsc.connect(this.humGain);
    this.humGain.connect(this.masterGain);
    this.humOsc.start();

    // 2. Continuous Rail Rolling Rumble
    const rollSrc = ctx.createBufferSource();
    rollSrc.buffer = buf;
    rollSrc.loop = true;
    this.rollFilter = ctx.createBiquadFilter();
    this.rollFilter.type = 'lowpass';
    this.rollFilter.frequency.value = 160;
    this.rollGain = ctx.createGain();
    this.rollGain.gain.value = 0;
    rollSrc.connect(this.rollFilter);
    this.rollFilter.connect(this.rollGain);
    this.rollGain.connect(this.masterGain);
    rollSrc.start();

    // 2B. High-Speed Aerodynamic Slipstream (silky wind rush above 120 km/h — iconic on Shinkansen!)
    const aeroSrc = ctx.createBufferSource();
    aeroSrc.buffer = buf;
    aeroSrc.loop = true;
    this.aeroFilter = ctx.createBiquadFilter();
    this.aeroFilter.type = 'bandpass';
    this.aeroFilter.frequency.value = 320;
    this.aeroFilter.Q.value = 0.65;
    this.aeroGain = ctx.createGain();
    this.aeroGain.gain.value = 0;
    aeroSrc.connect(this.aeroFilter);
    this.aeroFilter.connect(this.aeroGain);
    this.aeroGain.connect(this.masterGain);
    aeroSrc.start();

    // 3. Tunnel Acoustic Boom
    const tunnelSrc = ctx.createBufferSource();
    tunnelSrc.buffer = buf;
    tunnelSrc.loop = true;
    const tunnelFilter = ctx.createBiquadFilter();
    tunnelFilter.type = 'bandpass';
    tunnelFilter.frequency.value = 95;
    tunnelFilter.Q.value = 1.4;
    this.tunnelBoomGain = ctx.createGain();
    this.tunnelBoomGain.gain.value = 0;
    tunnelSrc.connect(tunnelFilter);
    tunnelFilter.connect(this.tunnelBoomGain);
    this.tunnelBoomGain.connect(this.masterGain);
    tunnelSrc.start();

    // 4. Subtle Curve Flange Shimmer (gentle, low volume)
    this.squealOsc = ctx.createOscillator();
    this.squealOsc.type = 'sine';
    this.squealOsc.frequency.value = 1850;
    this.squealGain = ctx.createGain();
    this.squealGain.gain.value = 0;
    this.squealOsc.connect(this.squealGain);
    this.squealGain.connect(this.masterGain);
    this.squealOsc.start();

    // 5. Pneumatic Air Brake Venting Hiss (softened bandpass)
    const hissSrc = ctx.createBufferSource();
    hissSrc.buffer = buf;
    hissSrc.loop = true;
    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = 'bandpass';
    hissFilter.frequency.value = 2100;
    hissFilter.Q.value = 0.8;
    this.brakeHissGain = ctx.createGain();
    this.brakeHissGain.gain.value = 0;
    hissSrc.connect(hissFilter);
    hissFilter.connect(this.brakeHissGain);
    this.brakeHissGain.connect(this.masterGain);
    hissSrc.start();

    // 6. Main Reservoir Compressor Hum
    this.compressorOsc = ctx.createOscillator();
    this.compressorOsc.type = 'sine';
    this.compressorOsc.frequency.value = 52;
    this.compressorGain = ctx.createGain();
    this.compressorGain.gain.value = 0;
    this.compressorOsc.connect(this.compressorGain);
    this.compressorGain.connect(this.masterGain);
    this.compressorOsc.start();

    // 7. Warm Dual-Tone Air Horn (triangle + filtered sawtooth blend for rich mellow brass!)
    this.hornOsc1 = ctx.createOscillator();
    this.hornOsc2 = ctx.createOscillator();
    this.hornOsc1.type = 'triangle';
    this.hornOsc2.type = 'sawtooth';
    this.hornOsc1.frequency.value = 349.23;
    this.hornOsc2.frequency.value = 440.0;
    this.hornFilter = ctx.createBiquadFilter();
    this.hornFilter.type = 'lowpass';
    this.hornFilter.frequency.value = 840;
    this.hornFilter.Q.value = 1.1;
    this.hornGain = ctx.createGain();
    this.hornGain.gain.value = 0;
    this.hornOsc1.connect(this.hornFilter);
    this.hornOsc2.connect(this.hornFilter);
    this.hornFilter.connect(this.hornGain);
    this.hornGain.connect(this.masterGain);
    this.hornOsc1.start();
    this.hornOsc2.start();

    // 8. Oncoming Express Doppler Whoosh
    const dopSrc = ctx.createBufferSource();
    dopSrc.buffer = buf;
    dopSrc.loop = true;
    this.dopplerFilter = ctx.createBiquadFilter();
    this.dopplerFilter.type = 'bandpass';
    this.dopplerFilter.frequency.value = 380;
    this.dopplerFilter.Q.value = 0.85;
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
    const isShinkansen = this.profile === 'shinkansen';
    const refSpeed = isShinkansen ? 300 : 120;
    const speedNorm = Math.min(1, speedAbs / refSpeed);

    // 1. Pleasant, Warm, Low-Frequency Electric Traction Hum (ZERO harsh high-pitched buzzing!)
    const effortNorm = Math.min(1, Math.abs(physics.tractiveEffortKn) / (isShinkansen ? 320 : 240));
    // Smooth logarithmic-feel rise staying strictly inside a warm 72 Hz .. 230 Hz musical range
    const pitchProgress = Math.min(1, speedAbs / (isShinkansen ? 240 : 110));
    let baseFreq = isShinkansen
      ? 74 + Math.pow(pitchProgress, 0.72) * 145 // Silky SiC Shinkansen hum: 74..219 Hz
      : 78 + Math.pow(pitchProgress, 0.78) * 155; // Warm Alpine electric hum: 78..233 Hz

    if (physics.isSlipping) {
      baseFreq *= 1 + physics.wheelSlip * 0.22;
    }

    this.motorOsc1?.frequency.setTargetAtTime(baseFreq, t, 0.08);
    this.motorOsc2?.frequency.setTargetAtTime(baseFreq * 1.5, t, 0.08); // Soft musical fifth instead of shrill octave!
    this.motorFilter?.frequency.setTargetAtTime(240 + pitchProgress * 320, t, 0.09);

    // Very tasteful, non-fatiguing level that fades smoothly at cruise speed
    const activeTraction = effortNorm > 0.03 ? 1 : 0;
    const motorVol = activeTraction * (0.012 + effortNorm * 0.028) * (1 - speedNorm * 0.35);
    this.motorGain?.gain.setTargetAtTime(motorVol, t, 0.1);

    // Warm low-frequency transformer bass under load
    this.humOsc?.frequency.setTargetAtTime(56 + effortNorm * 18, t, 0.12);
    this.humGain?.gain.setTargetAtTime(effortNorm * 0.035, t, 0.12);

    // 2. Rail Rolling Bed + High-Speed Aerodynamic Slipstream
    const bridgeBoost = physics.currentStructure === 'truss_bridge' ? 1.45 : 1.0;
    const rollCut = (105 + speedNorm * (isShinkansen ? 340 : 420)) * (physics.currentStructure === 'truss_bridge' ? 1.3 : 1.0);
    this.rollFilter?.frequency.setTargetAtTime(rollCut, t, 0.09);
    this.rollGain?.gain.setTargetAtTime(Math.min(0.32, speedNorm * (isShinkansen ? 0.19 : 0.22) * bridgeBoost), t, 0.09);

    // Silky wind slipstream building cleanly above 90 km/h (especially rewarding at 280-320 km/h!)
    const aeroNorm = Math.max(0, Math.min(1, (speedAbs - 70) / 250));
    this.aeroFilter?.frequency.setTargetAtTime(240 + aeroNorm * 440, t, 0.12);
    this.aeroGain?.gain.setTargetAtTime(aeroNorm * aeroNorm * 0.24, t, 0.12);

    // 3. Tunnel Acoustic Pressure Boom
    const tunnelVol = physics.tunnelFactor * Math.min(1, speedAbs / 110) * 0.3;
    this.tunnelBoomGain?.gain.setTargetAtTime(tunnelVol, t, 0.14);

    // 4. Subtle Curve Flange Shimmer
    const curveFactor = Math.max(0, Math.abs(physics.curvature) * 580 - 0.65);
    const squealVol = Math.min(0.016, curveFactor * speedNorm * 0.02);
    this.squealOsc?.frequency.setTargetAtTime(1780 + speedNorm * 260, t, 0.12);
    this.squealGain?.gain.setTargetAtTime(squealVol, t, 0.14);

    // 5. Pneumatic Air Brake Venting Hiss
    const bpDeltaRate = Math.abs(physics.brakePipeBar - this.prevBpBar) / Math.max(0.008, dt);
    this.prevBpBar = physics.brakePipeBar;
    const hissVol = Math.min(0.16, bpDeltaRate * 0.11);
    this.brakeHissGain?.gain.setTargetAtTime(hissVol, t, 0.045);

    // 6. Main Reservoir Compressor
    this.compressorGain?.gain.setTargetAtTime(physics.compressorActive ? 0.024 : 0, t, 0.18);

    // 7. Dual-Tone Horn
    const hornTarget = controls.horn ? 0.18 + physics.tunnelFactor * 0.05 : 0;
    this.hornGain?.gain.setTargetAtTime(hornTarget, t, controls.horn ? 0.03 : 0.12);

    // 8. Oncoming Express Doppler Whoosh (dramatic at 600 km/h closing speed!)
    const pass = aiTrain.passingFactor;
    if (this.dopplerFilter && this.dopplerGain) {
      const signed = aiTrain.s - physics.s;
      const dopFreq = signed > 0 ? (isShinkansen ? 620 : 480) : 165;
      this.dopplerFilter.frequency.setTargetAtTime(dopFreq, t, 0.07);
      this.dopplerGain.gain.setTargetAtTime(pass * (isShinkansen ? 0.42 : 0.34), t, 0.045);
    }

    // 9. Gentle Cab Alert Chime (warm sine instead of jarring square wave!)
    if (awsActive) {
      this.awsBeepTimer -= dt;
      if (this.awsBeepTimer <= 0) {
        this.awsBeepTimer = 0.48;
        this.playTone(isShinkansen ? 1046.5 : 880, 0.16, 0.09, 'sine');
      }
    } else {
      this.awsBeepTimer = 0;
    }

    // 10. Door Closing Chime
    if (physics.doorState === 'closing') {
      this.doorBeepTimer -= dt;
      if (this.doorBeepTimer <= 0) {
        this.doorBeepTimer = 0.4;
        this.playTone(isShinkansen ? 1318.5 : 1568, 0.13, 0.07, 'sine');
      }
    } else {
      this.doorBeepTimer = 0;
    }
  }

  /** Trigger realistic double-axle rail joint impulse */
  playRailJoint(speedKmh: number, onBridge = false): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const isShinkansen = this.profile === 'shinkansen';
    const speedNorm = Math.min(1, Math.abs(speedKmh) / (isShinkansen ? 220 : 95));
    if (speedNorm < 0.05) return;

    const axleDelay = Math.max(0.035, Math.min(0.22, 2.5 / Math.max(3, Math.abs(speedKmh) / 3.6)));
    for (const offset of [0, axleDelay]) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = onBridge ? 220 : isShinkansen ? 185 : 145;
      filt.Q.value = onBridge ? 1.8 : 1.0;

      const g = this.ctx.createGain();
      const start = this.ctx.currentTime + offset;
      const peak = (isShinkansen ? 0.11 : 0.15) * speedNorm * (onBridge ? 1.35 : 1);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(peak, start + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.085);

      src.connect(filt);
      filt.connect(g);
      g.connect(this.masterGain);
      src.start(start, Math.random() * 1.5, 0.11);
    }
  }

  playAckChime(): void {
    this.playTone(1318.5, 0.16, 0.09, 'sine');
  }

  playBoardingDoneChime(): void {
    if (this.profile === 'shinkansen') {
      // Iconic pleasant 3-note Japanese station departure chime!
      this.playTone(659.25, 0.14, 0.08, 'sine', 0);
      this.playTone(880.0, 0.14, 0.08, 'sine', 0.13);
      this.playTone(1174.66, 0.26, 0.09, 'sine', 0.26);
    } else {
      this.playTone(880, 0.14, 0.09, 'sine', 0);
      this.playTone(1174.66, 0.24, 0.1, 'sine', 0.14);
    }
  }

  playLeverClick(): void {
    this.playTone(190, 0.025, 0.04, 'sine');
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
