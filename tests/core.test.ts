import { describe, expect, it } from 'vitest';
import { createAlpineRoute } from '../src/core/route.ts';
import { createJapanShinkansenRoute } from '../src/core/japanRoute.ts';
import { SHINKANSEN_MODELS, getTrainModel } from '../src/core/trains.ts';
import {
  createLoftedCoachGeo,
  createLoftedShinkansenNoseGeo,
  getShinkansenNoseLength,
} from '../src/render/trainBuilder.ts';
import {
  RailPhysicsEngine,
  createInitialControls,
  createInitialPhysicsState,
} from '../src/core/physics.ts';
import { SCENARIOS, getScenariosForRegion } from '../src/core/scenarios.ts';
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

describe('Japan Shinkansen Corridor & 6 High-Speed Models', () => {
  const japanRoute = createJapanShinkansenRoute();

  it('builds a valid 24.0 km Tokaido–Fuji Shinkansen spline with level stations and 320 km/h speed zones', () => {
    expect(japanRoute.region).toBe('japan');
    expect(japanRoute.spline.totalLength).toBe(24000);
    expect(japanRoute.stations.length).toBe(4);
    expect(japanRoute.getSpeedLimitAt(3000)).toBe(320);

    for (let s = 0; s <= japanRoute.spline.totalLength; s += 600) {
      const p = japanRoute.spline.sampleAt(s);
      expect(Math.hypot(p.tx, p.ty, p.tz)).toBeCloseTo(1, 4);
      expect(Math.hypot(p.rx, p.ry, p.rz)).toBeCloseTo(1, 4);
      expect(Math.hypot(p.ux, p.uy, p.uz)).toBeCloseTo(1, 4);
      expect(p.tx * p.rx + p.ty * p.ry + p.tz * p.rz).toBeCloseTo(0, 3);
    }

    for (const st of japanRoute.stations) {
      const stop = japanRoute.spline.sampleAt(st.sStop);
      expect(Math.abs(stop.grade)).toBeLessThan(0.002);
    }
  });

  it('provides at least 6 distinct Shinkansen models and 4 Japanese scenarios', () => {
    expect(SHINKANSEN_MODELS.length).toBeGreaterThanOrEqual(6);
    const uniqueNoseStyles = new Set(SHINKANSEN_MODELS.map((m) => m.noseStyle));
    expect(uniqueNoseStyles.size).toBe(6);
    expect(getScenariosForRegion('japan').length).toBe(4);
  });

  it('generates outward-facing lofted 3D fuselage and nose meshes strictly aligned to physics.s for all 6 models', () => {
    for (const m of SHINKANSEN_MODELS) {
      const noseLen = getShinkansenNoseLength(m.noseStyle);
      const noseGeo = createLoftedShinkansenNoseGeo(m.noseStyle, noseLen);
      const coachGeo = createLoftedCoachGeo(24.5, m.noseStyle, 0, 1);

      const nPos = noseGeo.getAttribute('position');
      const nNorm = noseGeo.getAttribute('normal');
      let minZ = Infinity;
      let outwardSum = 0;
      let count = 0;
      for (let i = 0; i < nPos.count; i++) {
        const x = nPos.getX(i);
        const y = nPos.getY(i);
        const z = nPos.getZ(i);
        const nx = nNorm.getX(i);
        const ny = nNorm.getY(i);
        const nz = nNorm.getZ(i);
        expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)).toBe(true);
        expect(Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz)).toBe(true);
        if (z < minZ) minZ = z;
        // Strict outward check: flanks must point outward in X, roof crown must point upward in Y!
        if (ny > -0.5 && Math.abs(x) > 0.35 && y > 1.1 && y < 2.0) {
          expect(nx * Math.sign(x)).toBeGreaterThan(0);
        }
        if (y > 3.3 && Math.abs(x) < 0.4) {
          expect(ny).toBeGreaterThan(0.45);
        }
        if (y > 0.6 && Math.abs(x) > 0.15) {
          const rx = x;
          const ry = y - 1.5;
          const rLen = Math.hypot(rx, ry) || 1;
          outwardSum += (rx * nx + ry * ny) / rLen;
          count++;
        }
      }
      // Exact tip at -noseLen -> placed at seamZ = -12.5 + noseLen -> physical tip strictly at -12.5 (physics.s)
      expect(minZ).toBeCloseTo(-noseLen, 4);
      expect(outwardSum / count).toBeGreaterThan(0.65);

      const cPos = coachGeo.getAttribute('position');
      const cNorm = coachGeo.getAttribute('normal');
      let cOut = 0;
      let cCount = 0;
      for (let i = 0; i < cPos.count; i++) {
        const x = cPos.getX(i);
        const y = cPos.getY(i);
        const z = cPos.getZ(i);
        if (Math.abs(z) < 12.0 && y > 0.6 && Math.abs(x) > 0.2) {
          const rx = x;
          const ry = y - 1.8;
          const rLen = Math.hypot(rx, ry) || 1;
          cOut += (rx * cNorm.getX(i) + ry * cNorm.getY(i)) / rLen;
          cCount++;
        }
      }
      expect(cOut / cCount).toBeGreaterThan(0.85);
      noseGeo.dispose();
      coachGeo.dispose();
    }
  });

  it('accelerates the E5 Hayabusa Shinkansen cleanly above 290 km/h', () => {
    const engine = new RailPhysicsEngine();
    const e5 = getTrainModel('shinkansen_e5');
    engine.setTrainModel(e5);
    const state = createInitialPhysicsState(1600, japanRoute);
    const controls = createInitialControls();
    controls.airBrakeLever = 0;
    controls.powerLever = 1.0;
    engine.reset(state.s);

    for (let i = 0; i < 60 * 140; i++) {
      engine.step(state, controls, japanRoute, 0.34, 1 / 60);
    }
    expect(state.speedKmh).toBeGreaterThan(290);
    expect(state.speedKmh).toBeLessThanOrEqual(322);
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
