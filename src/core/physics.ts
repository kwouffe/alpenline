import type { TrainControls, TrainPhysicsState } from '../types.ts';
import type { RouteData } from './route.ts';

/**
 * Physical constants modeled after a modern European 4-car Alpine InterCity consist:
 * 1x Bo'Bo' Electric Locomotive (Re 460 / Vectron class: 84t, 6.4 MW, 300 kN starting TE)
 * 3x Panoramic EW IV / EuroCity Coaches (3 x 46t = 138t)
 * Total consist mass: 222 metric tons (222,000 kg)
 * Total consist length: ~101 meters
 */
export const CONSIST_SPEC = {
  locoMassKg: 84_000,
  coachMassKg: 46_000,
  coachCount: 3,
  totalMassKg: 222_000,
  // Rotational inertia factor (wheels, traction motors, gears) ~6%
  effectiveMassKg: 235_320,
  maxPowerWatts: 6_400_000, // 6.4 MW continuous electric traction
  maxTractiveEffortN: 300_000, // 300 kN starting tractive effort
  maxDynamicBrakeN: 165_000, // 165 kN regenerative braking
  maxPneumaticBrakeN: 260_000, // 260 kN full service/emergency disc + tread braking
  adhesiveWeightN: 84_000 * 9.80665, // Powered Bo'Bo' loco axle load
  maxSpeedMs: 160 / 3.6, // 160 km/h design ceiling
  carLengthM: 24.5,
  locoLengthM: 19.2,
  gapM: 1.0,
} as const;

const GRAVITY = 9.80665;
const RAIL_JOINT_SPACING_M = 36.0; // Continuous welded rail expansion joints / bridges

export function createInitialControls(): TrainControls {
  return {
    powerLever: 0,
    airBrakeLever: 0.35, // Parked safely with holding brake applied
    reverser: 1,
    emergency: false,
    horn: false,
    sander: false,
    headlights: 2,
    wipers: false,
  };
}

export function createInitialPhysicsState(startS: number, route: RouteData): TrainPhysicsState {
  const sample = route.spline.sampleAt(startS);
  const struct = route.getStructureAt(startS);
  return {
    s: startS,
    speedMs: 0,
    speedKmh: 0,
    accelMs2: 0,
    jerkMs3: 0,
    tractiveEffortKn: 0,
    pneumaticBrakeKn: 92,
    mainReservoirBar: 9.0,
    brakePipeBar: 4.48,
    brakeCylinderBar: 1.35,
    compressorActive: false,
    wheelSlip: 0,
    isSlipping: false,
    sandLevel: 1.0,
    grade: sample.grade,
    curvature: sample.curvature,
    cant: sample.cant,
    cabBounce: 0,
    cabBounceVel: 0,
    cabSway: 0,
    cabSwayVel: 0,
    jointImpulse: 0,
    currentStructure: struct.kind,
    tunnelFactor: route.getTunnelFactorAt(startS),
    doorState: 'closed',
    doorProgress: 0,
    tractionInterlock: false,
    wiperPhase: 0,
    energyUsedKwh: 0,
    energyRegenKwh: 0,
  };
}

export class RailPhysicsEngine {
  private accumulator = 0;
  private readonly fixedDt = 1 / 120; // 120 Hz substeps for rock-solid spring & brake stability
  private lastJointIndex = 0;
  private prevAccel = 0;
  private smoothedTeN = 0;

  reset(startS: number): void {
    this.accumulator = 0;
    this.lastJointIndex = Math.floor(startS / RAIL_JOINT_SPACING_M);
    this.prevAccel = 0;
    this.smoothedTeN = 0;
  }

  /**
   * Advance train physics by `frameDt` seconds (clamped to avoid spiral of death on tab switch).
   */
  step(
    state: TrainPhysicsState,
    controls: TrainControls,
    route: RouteData,
    adhesionMu: number,
    frameDt: number
  ): { hitJoint: boolean; hitBuffer: boolean } {
    const clampedDt = Math.min(frameDt, 0.1);
    this.accumulator += clampedDt;
    let hitJoint = false;
    let hitBuffer = false;

    while (this.accumulator >= this.fixedDt) {
      const res = this.substep(state, controls, route, adhesionMu, this.fixedDt);
      if (res.hitJoint) hitJoint = true;
      if (res.hitBuffer) hitBuffer = true;
      this.accumulator -= this.fixedDt;
    }

    return { hitJoint, hitBuffer };
  }

  private substep(
    state: TrainPhysicsState,
    controls: TrainControls,
    route: RouteData,
    baseAdhesionMu: number,
    dt: number
  ): { hitJoint: boolean; hitBuffer: boolean } {
    const sample = route.spline.sampleAt(state.s);
    state.grade = sample.grade;
    state.curvature = sample.curvature;
    state.cant = sample.cant;
    const struct = route.getStructureAt(state.s);
    state.currentStructure = struct.kind;
    state.tunnelFactor = route.getTunnelFactorAt(state.s);

    // 1. Doors animation & traction interlock
    if (state.doorState === 'opening') {
      state.doorProgress = Math.min(1, state.doorProgress + dt * 0.62);
      if (state.doorProgress >= 1) state.doorState = 'open';
    } else if (state.doorState === 'closing') {
      state.doorProgress = Math.max(0, state.doorProgress - dt * 0.62);
      if (state.doorProgress <= 0) state.doorState = 'closed';
    }

    const doorsNotClosed = state.doorState !== 'closed' || state.doorProgress > 0.01;
    state.tractionInterlock = doorsNotClosed || controls.emergency;

    // 2. Westinghouse Indirect Air Brake System (MR / BP / BC pneumatic dynamics)
    const targetBpBar = controls.emergency
      ? 0.0
      : 5.0 - Math.max(0, Math.min(1, controls.airBrakeLever)) * 1.5; // 5.0 release .. 3.5 full service

    // Emergency dumps BP fast (~2.4 bar/s); service applies at ~0.75 bar/s; release recharges slower (~0.52 bar/s)
    const bpRate = controls.emergency
      ? 2.8
      : targetBpBar < state.brakePipeBar
        ? 0.78
        : 0.55;
    const bpDiff = targetBpBar - state.brakePipeBar;
    const maxBpStep = bpRate * dt;
    if (Math.abs(bpDiff) <= maxBpStep) {
      state.brakePipeBar = targetBpBar;
    } else {
      state.brakePipeBar += Math.sign(bpDiff) * maxBpStep;
    }

    // Recharging brake pipe consumes air from Main Reservoir
    if (bpDiff > 0.02) {
      state.mainReservoirBar = Math.max(7.4, state.mainReservoirBar - 0.14 * dt);
    }

    // Compressor hysteresis cycle: turns on below 8.3 bar, fills to 9.2 bar
    if (state.mainReservoirBar < 8.3) state.compressorActive = true;
    if (state.mainReservoirBar >= 9.2) state.compressorActive = false;
    if (state.compressorActive) {
      state.mainReservoirBar = Math.min(9.25, state.mainReservoirBar + 0.19 * dt);
    }

    // Triple valve maps BP drop below 5.0 bar into Brake Cylinder pressure (up to 3.8 bar)
    const bpDrop = Math.max(0, 5.0 - state.brakePipeBar);
    const targetBcBar = Math.min(3.8, bpDrop * 2.45);
    const bcRate = targetBcBar > state.brakeCylinderBar ? 1.45 : 1.05;
    const bcDiff = targetBcBar - state.brakeCylinderBar;
    if (Math.abs(bcDiff) <= bcRate * dt) {
      state.brakeCylinderBar = targetBcBar;
    } else {
      state.brakeCylinderBar += Math.sign(bcDiff) * bcRate * dt;
    }

    // 3. Electric Traction & Regenerative Dynamic Braking
    const vAbs = Math.abs(state.speedMs);
    let desiredTeN = 0;

    if (!state.tractionInterlock && controls.reverser !== 0) {
      const lever = controls.powerLever;
      if (lever > 0.01) {
        // Hyperbolic power envelope: F = min(F_max, P_max / v)
        const powerLimitedF = vAbs > 1.2 ? CONSIST_SPEC.maxPowerWatts / vAbs : CONSIST_SPEC.maxTractiveEffortN;
        const availableMaxF = Math.min(CONSIST_SPEC.maxTractiveEffortN, powerLimitedF);
        // Smooth high-speed taper above 155 km/h
        const speedTaper = Math.max(0, Math.min(1, (CONSIST_SPEC.maxSpeedMs - vAbs) / 5.5));
        desiredTeN = lever * availableMaxF * speedTaper * controls.reverser;
      } else if (lever < -0.01) {
        // Dynamic / regenerative brake opposes current motion, fades cleanly below 4 m/s (~14 km/h)
        const lowSpeedFade = Math.min(1, vAbs / 3.5);
        const dynMag = Math.abs(lever) * CONSIST_SPEC.maxDynamicBrakeN * lowSpeedFade;
        const motionDir = Math.abs(state.speedMs) > 0.05 ? Math.sign(state.speedMs) : 0;
        desiredTeN = -motionDir * dynMag;
      }
    }

    // Traction inverter ramp rate limit (~280 kN/s) for authentic smooth electrical build-up
    const teRamp = 280_000 * dt;
    const teDiff = desiredTeN - this.smoothedTeN;
    if (Math.abs(teDiff) <= teRamp) {
      this.smoothedTeN = desiredTeN;
    } else {
      this.smoothedTeN += Math.sign(teDiff) * teRamp;
    }

    // 4. Wheel-Rail Adhesion, Sander & Wheelslip Simulation
    const sandActive =
      controls.sander &&
      state.sandLevel > 0.001 &&
      (vAbs > 0.05 || Math.abs(this.smoothedTeN) > 5000);
    if (sandActive) {
      state.sandLevel = Math.max(0, state.sandLevel - dt * 0.014); // ~70 sec continuous sand reserve
    }
    // Tunnel dries the rails slightly!
    const tunnelDryBonus = state.tunnelFactor * 0.11;
    const sandBonus = sandActive ? 0.12 : 0;
    // Slight velocity drop in adhesion (Curtius-Kniffler effect)
    const effectiveMu = Math.min(0.42, (baseAdhesionMu + tunnelDryBonus + sandBonus) / (1 + 0.011 * vAbs));
    const adhesionLimitN = CONSIST_SPEC.adhesiveWeightN * effectiveMu;

    let appliedTeN = this.smoothedTeN;
    const absTe = Math.abs(appliedTeN);
    if (absTe > adhesionLimitN && desiredTeN * state.speedMs >= -1000) {
      // Wheelslip! Excess torque spins wheels and drops kinetic friction slightly
      const excessRatio = (absTe - adhesionLimitN) / Math.max(1, adhesionLimitN);
      state.wheelSlip = Math.min(1, state.wheelSlip + (excessRatio * 2.6 + 0.35) * dt);
      state.isSlipping = true;
      const slipPenalty = 1 - 0.34 * state.wheelSlip;
      appliedTeN = Math.sign(appliedTeN) * adhesionLimitN * slipPenalty;
    } else {
      state.wheelSlip = Math.max(0, state.wheelSlip - 2.4 * dt);
      state.isSlipping = state.wheelSlip > 0.08;
    }

    state.tractiveEffortKn = appliedTeN / 1000;

    // 5. Pneumatic Braking Force
    const brakeRatio = state.brakeCylinderBar / 3.8;
    // Slightly higher shoe friction at very low speed
    const lowSpeedGrip = 1 + 0.14 * Math.exp(-vAbs / 6);
    const pneumaticBrakeMaxN = brakeRatio * CONSIST_SPEC.maxPneumaticBrakeN * lowSpeedGrip;
    state.pneumaticBrakeKn = pneumaticBrakeMaxN / 1000;

    // 6. Resistances: Davis Equation + Grade Force + Curve Resistance
    // Davis: R = A + B*v + C*v^2 (realistic streamlined European IC trainset)
    const massTons = CONSIST_SPEC.totalMassKg / 1000;
    const tunnelAeroMult = 1 + 0.55 * state.tunnelFactor; // Piston effect inside single/double bore tunnel
    const davisN =
      vAbs > 0.01
        ? massTons * (11.5 + 0.24 * vAbs) + 4.8 * tunnelAeroMult * vAbs * vAbs
        : 0;

    // Curve flange drag: R_curve ≈ (650 / R_meters) N per ton -> 650 * |k| * massTons
    const curveDragN = vAbs > 0.01 ? 620 * Math.abs(sample.curvature) * massTons : 0;

    // Gravitational grade force along track tangent (+grade pulls backward)
    const sinTheta = sample.grade / Math.sqrt(1 + sample.grade * sample.grade);
    const gradeForceN = -CONSIST_SPEC.totalMassKg * GRAVITY * sinTheta;

    // Combine forces and handle static friction hold cleanly at standstill
    const drivingForceN = appliedTeN + gradeForceN;
    const resistiveMagN = pneumaticBrakeMaxN + davisN + curveDragN;

    let netForceN = 0;
    if (vAbs < 0.04 && Math.abs(drivingForceN) <= resistiveMagN + 1200) {
      // Static hold at zero speed (prevents micro-creep on slopes when brakes are held!)
      state.speedMs = 0;
      netForceN = 0;
    } else {
      const motionDir = vAbs >= 0.04 ? Math.sign(state.speedMs) : Math.sign(drivingForceN);
      netForceN = drivingForceN - motionDir * resistiveMagN;
      const nextV = state.speedMs + (netForceN / CONSIST_SPEC.effectiveMassKg) * dt;
      // Prevent braking from reversing direction in a single substep
      if (state.speedMs !== 0 && Math.sign(nextV) !== Math.sign(state.speedMs) && Math.abs(appliedTeN) < resistiveMagN) {
        state.speedMs = 0;
      } else {
        state.speedMs = Math.max(-25 / 3.6, Math.min(CONSIST_SPEC.maxSpeedMs, nextV));
      }
    }

    const accel = netForceN / CONSIST_SPEC.effectiveMassKg;
    state.jerkMs3 = (accel - this.prevAccel) / dt;
    this.prevAccel = accel;
    state.accelMs2 = accel;
    state.speedKmh = state.speedMs * 3.6;

    // Track energy accounting (traction kWh vs regenerative kWh)
    const mechPowerKw = (appliedTeN * state.speedMs) / 1000;
    if (mechPowerKw > 0) {
      state.energyUsedKwh += (mechPowerKw / 0.89) * (dt / 3600);
    } else if (mechPowerKw < 0) {
      state.energyRegenKwh += (Math.abs(mechPowerKw) * 0.82) * (dt / 3600);
    }

    // 7. Integrate Position along spline & check buffer stop / start boundary
    state.s += state.speedMs * dt;
    let hitBuffer = false;
    if (state.s < 80) {
      state.s = 80;
      if (state.speedMs < 0) state.speedMs = 0;
    }
    if (state.s >= route.bufferStopS - 1.2) {
      if (state.speedMs > 1.0) hitBuffer = true;
      state.s = route.bufferStopS - 1.2;
      state.speedMs = 0;
      state.speedKmh = 0;
      state.accelMs2 = 0;
    }

    // 8. Rail Joint Impulse & Cab Spring-Damper Suspension
    let hitJoint = false;
    const jointIndex = Math.floor(state.s / RAIL_JOINT_SPACING_M);
    if (jointIndex !== this.lastJointIndex && vAbs > 1.5) {
      this.lastJointIndex = jointIndex;
      hitJoint = true;
      const intensity = Math.min(1, vAbs / 32);
      state.jointImpulse = Math.min(1, state.jointImpulse + 0.55 * intensity);
      state.cabBounceVel -= (0.09 + Math.random() * 0.05) * intensity;
      state.cabSwayVel += (Math.random() - 0.5) * 0.07 * intensity;
    }
    state.jointImpulse = Math.max(0, state.jointImpulse - dt * 6.5);

    // Continuous track micro-roughness excitation proportional to speed
    const roughness = Math.min(1, vAbs / 35);
    const wave =
      Math.sin(state.s * 0.42) * 0.5 +
      Math.sin(state.s * 1.17 + 1.3) * 0.3 +
      Math.sin(state.s * 2.63) * 0.2;

    // Vertical secondary coil spring-damper (natural freq ~1.6 Hz)
    const kVert = 95.0;
    const cVert = 11.5;
    const bridgeBoom = struct.kind === 'truss_bridge' ? 1.5 : 1.0;
    const vertForce = -kVert * state.cabBounce - cVert * state.cabBounceVel + wave * 0.28 * roughness * bridgeBoom;
    state.cabBounceVel += vertForce * dt;
    state.cabBounce += state.cabBounceVel * dt;

    // Lateral suspension: uncompensated centrifugal acceleration on curves (a_lat = v^2 * k - g * sin(cant))
    const uncompensatedLat = state.speedMs * state.speedMs * sample.curvature - GRAVITY * Math.sin(sample.cant);
    const targetLatSway = Math.max(-0.08, Math.min(0.08, -uncompensatedLat * 0.028));
    const kLat = 48.0;
    const cLat = 9.0;
    const latForce = -kLat * (state.cabSway - targetLatSway) - cLat * state.cabSwayVel + Math.cos(state.s * 0.31) * 0.06 * roughness;
    state.cabSwayVel += latForce * dt;
    state.cabSway += state.cabSwayVel * dt;

    // 9. Windshield Wiper oscillation
    if (controls.wipers) {
      state.wiperPhase = (state.wiperPhase + dt * 3.1) % (Math.PI * 2);
    } else if (state.wiperPhase > 0.01) {
      // Park smoothly back at 0
      const stepBack = dt * 3.4;
      if (state.wiperPhase > Math.PI) {
        state.wiperPhase = Math.min(Math.PI * 2, state.wiperPhase + stepBack);
        if (state.wiperPhase >= Math.PI * 2 - 0.02) state.wiperPhase = 0;
      } else {
        state.wiperPhase = Math.max(0, state.wiperPhase - stepBack);
      }
    }

    return { hitJoint, hitBuffer };
  }
}
