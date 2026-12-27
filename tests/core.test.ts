import { describe, expect, it } from 'vitest';
import { createAlpineRoute } from '../src/core/route.ts';
import {
  RailPhysicsEngine,
  createInitialControls,
  createInitialPhysicsState,
} from '../src/core/physics.ts';
import { SCENARIOS } from '../src/core/scenarios.ts';
import { SignalingAndDispatch } from '../src/core/signaling.ts';

describe('TrackSpline & Alpine Route Civil Engineering', () => {
  const route = createAlpineRoute();

  it('maintains orthonormal right-handed frames along the entire 11.25 km route', () => {
    expect(route.spline.totalLength).toBe(11250);
    for (let s = 0; s <= route.spline.totalLength; s += 250) {
      const p = route.spline.sampleAt(s);
      const tLen = Math.hypot(p.tx, p.ty, p.tz);
      const rLen = Math.hypot(p.rx, p.ry, p.rz);
      const uLen = Math.hypot(p.ux, p.uy, p.uz);
      expect(tLen).toBeCloseTo(1, 4);
      expect(rLen).toBeCloseTo(1, 4);
      expect(uLen).toBeCloseTo(1, 4);

      // Orthogonality checks
      expect(p.tx * p.rx + p.ty * p.ry + p.tz * p.rz).toBeCloseTo(0, 3);
      expect(p.tx * p.ux + p.ty * p.uy + p.tz * p.uz).toBeCloseTo(0, 3);
      expect(p.rx * p.ux + p.ry * p.uy + p.rz * p.uz).toBeCloseTo(0, 3);
    }
  });

  it('keeps every station platform level (grade ~ 0%)', () => {
    for (const st of route.stations) {
      const mid = route.spline.sampleAt(st.sCenter);
      const stop = route.spline.sampleAt(st.sStop);
      expect(Math.abs(mid.grade)).toBeLessThan(0.002);
      expect(Math.abs(stop.grade)).toBeLessThan(0.002);
    }
  });

  it('banks superelevation inward on both right and left curves', () => {
    // Right curve on Landwasser viaduct (~s=2800)
    const rightCurve = route.spline.sampleAt(2800);
    expect(rightCurve.curvature).toBeGreaterThan(0);
    expect(rightCurve.cant).toBeGreaterThan(0.02);
    expect(rightCurve.ry).toBeLessThan(0); // right (inner) rail is lower

    // Left curve on mountain ledge (~s=3650)
    const leftCurve = route.spline.sampleAt(3650);
    expect(leftCurve.curvature).toBeLessThan(0);
    expect(leftCurve.cant).toBeLessThan(-0.02);
    expect(leftCurve.ry).toBeGreaterThan(0); // right (outer) rail is higher
  });

  it('computes realistic Alpine mountain climbs and descents', () => {
    const climb = route.spline.sampleAt(3400);
    expect(climb.grade).toBeGreaterThan(0.022);
    const descent = route.spline.sampleAt(8500);
    expect(descent.grade).toBeLessThan(-0.022);
  });
});

describe('RailPhysicsEngine', () => {
  const route = createAlpineRoute();

  it('accelerates smoothly with traction and propagates Westinghouse air brakes realistically', () => {
    const engine = new RailPhysicsEngine();
    const state = createInitialPhysicsState(225, route);
    const controls = createInitialControls();
    engine.reset(state.s);

    // Release brakes and apply 70% power
    controls.airBrakeLever = 0;
    controls.powerLever = 0.7;

    for (let i = 0; i < 600; i++) {
      engine.step(state, controls, route, 0.33, 1 / 60); // 10 seconds
    }
    expect(state.brakePipeBar).toBeCloseTo(5.0, 2);
    expect(state.brakeCylinderBar).toBeCloseTo(0.0, 2);
    expect(state.speedKmh).toBeGreaterThan(25);
    expect(state.s).toBeGreaterThan(260);

    // Apply full service air brake & coast power
    controls.powerLever = 0;
    controls.airBrakeLever = 1.0;
    const speedBeforeBrake = state.speedKmh;
    for (let i = 0; i < 600; i++) {
      engine.step(state, controls, route, 0.33, 1 / 60);
    }
    expect(state.brakePipeBar).toBeCloseTo(3.5, 1);
    expect(state.brakeCylinderBar).toBeGreaterThan(3.0);
    expect(state.speedKmh).toBeLessThan(speedBeforeBrake - 15);
  });

  it('triggers wheelslip in snowy low-adhesion conditions and recovers with sander', () => {
    const engine = new RailPhysicsEngine();
    const state = createInitialPhysicsState(2600, route); // Steep climb
    const controls = createInitialControls();
    controls.airBrakeLever = 0;
    controls.powerLever = 1.0;
    engine.reset(state.s);

    for (let i = 0; i < 180; i++) {
      engine.step(state, controls, route, 0.12, 1 / 60); // Icy snow rails
    }
    expect(state.isSlipping).toBe(true);
    const slipBeforeSand = state.wheelSlip;

    // Back off slightly and apply sand
    controls.powerLever = 0.55;
    controls.sander = true;
    for (let i = 0; i < 120; i++) {
      engine.step(state, controls, route, 0.12, 1 / 60);
    }
    expect(state.wheelSlip).toBeLessThan(slipBeforeSand);
    expect(state.sandLevel).toBeLessThan(1.0);
  });

  it('enforces door traction interlock', () => {
    const engine = new RailPhysicsEngine();
    const state = createInitialPhysicsState(225, route);
    const controls = createInitialControls();
    controls.airBrakeLever = 0;
    controls.powerLever = 1.0;
    state.doorState = 'open';
    state.doorProgress = 1;
    engine.reset(state.s);

    for (let i = 0; i < 120; i++) {
      engine.step(state, controls, route, 0.33, 1 / 60);
    }
    expect(state.tractionInterlock).toBe(true);
    expect(state.tractiveEffortKn).toBeCloseTo(0, 2);
  });
});

describe('SignalingAndDispatch', () => {
  const route = createAlpineRoute();
  const scenario = SCENARIOS[0];

  it('triggers AWS before caution signal and accepts acknowledgment', () => {
    const dispatch = new SignalingAndDispatch();
    const sigState = dispatch.createInitialState(route, scenario);
    const physics = createInitialPhysicsState(3220, route); // 100m before amber sig_viaduct_exit at 3320
    physics.speedMs = 20;
    physics.speedKmh = 72;
    const controls = createInitialControls();

    const res = dispatch.update(sigState, physics, controls, route, scenario, false, 0.1);
    expect(res.awsTriggered).toBe(true);
    expect(sigState.aws.active).toBe(true);

    expect(dispatch.acknowledgeAWS(sigState)).toBe(true);
    expect(sigState.aws.active).toBe(false);
    expect(sigState.awsAcknowledged).toBe(1);
  });
});
