import type {
  AITrainState,
  RunScoreSummary,
  ScenarioDef,
  SignalAspect,
  SignalingState,
  StationStopRecord,
  TelemetryPoint,
  TrainControls,
  TrainPhysicsState,
} from '../types.ts';
import type { RouteData } from './route.ts';

export class SignalingAndDispatch {
  private eventCounter = 0;
  private triggeredSignals = new Set<string>();
  private passedSignals = new Set<string>();
  private ackedWhistleBoards = new Set<string>();
  private missedWhistleBoards = new Set<string>();
  private telemetry: TelemetryPoint[] = [];
  private lastTelemetryS = -999;
  private comfortCooldown = 0;

  createInitialState(route: RouteData, scenario: ScenarioDef): SignalingState {
    this.eventCounter = 0;
    this.triggeredSignals.clear();
    this.passedSignals.clear();
    this.ackedWhistleBoards.clear();
    this.missedWhistleBoards.clear();
    this.telemetry = [];
    this.lastTelemetryS = -999;
    this.comfortCooldown = 0;

    const aspects: Record<string, SignalAspect> = {};
    for (const sig of route.signals) {
      aspects[sig.id] = sig.initialAspect;
    }

    const startStation = route.stations[scenario.startStationIndex];
    const baseTimeOffset = startStation.scheduledArrivalSec;

    const stops: StationStopRecord[] = [];
    for (let i = scenario.startStationIndex + 1; i <= scenario.endStationIndex; i++) {
      const st = route.stations[i];
      stops.push({
        stationId: st.id,
        stationName: st.name,
        scheduledSec: Math.round((st.scheduledArrivalSec - baseTimeOffset) * scenario.schedulePace),
        actualArrivalSec: null,
        stopErrorMeters: null,
        completed: false,
        overshot: false,
      });
    }

    // Count whistle boards ahead of startS
    const whistleTotal = route.whistleBoards.filter((wb) => wb.s > scenario.startS + 30).length;

    const targetStationIndex = Math.min(scenario.endStationIndex, scenario.startStationIndex + 1);
    const targetStation = route.stations[targetStationIndex];

    return {
      aspects,
      currentLimitKmh: route.getSpeedLimitAt(scenario.startS),
      nextSpeedChange: null,
      nextSignal: null,
      nextWhistleBoard: null,
      targetStationIndex,
      distanceToStopM: targetStation.sStop - scenario.startS,
      atPlatform: false,
      boardingProgress: 0,
      readyToDepart: false,
      aws: {
        active: false,
        reason: '',
        timerSec: 0,
        maxTimerSec: 4.5,
      },
      overspeedKmh: 0,
      elapsedSec: 0,
      scheduleDeltaSec: 0,
      spadCount: 0,
      overspeedSec: 0,
      comfortViolations: 0,
      whistleHits: 0,
      whistleTotal,
      awsAcknowledged: 0,
      awsMissed: 0,
      maxSpeedKmh: 0,
      stops,
      recentEvent: {
        text: `Depart ${startStation.name} · Release brakes & advance power`,
        tone: 'info',
        id: ++this.eventCounter,
      },
      finished: false,
      finishReason: null,
    };
  }

  acknowledgeAWS(sigState: SignalingState): boolean {
    if (!sigState.aws.active) return false;
    sigState.aws.active = false;
    sigState.aws.timerSec = 0;
    sigState.awsAcknowledged += 1;
    this.pushEvent(sigState, 'AWS / PZB Acknowledged', 'good');
    return true;
  }

  update(
    sigState: SignalingState,
    physics: TrainPhysicsState,
    controls: TrainControls,
    route: RouteData,
    scenario: ScenarioDef,
    hitBuffer: boolean,
    dt: number
  ): {
    awsTriggered: boolean;
    spadTriggered: boolean;
    boardingCompleteJustNow: boolean;
    whistleScored: boolean;
  } {
    let awsTriggered = false;
    let spadTriggered = false;
    let boardingCompleteJustNow = false;
    let whistleScored = false;

    if (sigState.finished) {
      return { awsTriggered, spadTriggered, boardingCompleteJustNow, whistleScored };
    }

    sigState.elapsedSec += dt;
    sigState.maxSpeedKmh = Math.max(sigState.maxSpeedKmh, physics.speedKmh);

    // Check catastrophic buffer collision
    if (hitBuffer) {
      sigState.finished = true;
      sigState.finishReason = 'buffer_collision';
      controls.emergency = true;
      this.pushEvent(sigState, 'BUFFER COLLISION — Emergency Halt', 'danger');
      return { awsTriggered, spadTriggered: true, boardingCompleteJustNow, whistleScored };
    }

    // 1. Dynamic signal clearing
    for (const sig of route.signals) {
      if (sig.clearAtTrainS !== undefined && sig.clearedAspect && physics.s >= sig.clearAtTrainS) {
        if (sigState.aspects[sig.id] !== sig.clearedAspect) {
          sigState.aspects[sig.id] = sig.clearedAspect;
          if (sig.clearedAspect === 'green') {
            this.pushEvent(sigState, `Signal ${sig.id.replace('sig_', '').toUpperCase()} cleared to GREEN`, 'info');
          }
        }
      }
    }

    // 2. Speed limit & upcoming speed zone
    sigState.currentLimitKmh = route.getSpeedLimitAt(physics.s);
    sigState.overspeedKmh = Math.max(0, physics.speedKmh - sigState.currentLimitKmh);
    if (sigState.overspeedKmh > 2.5) {
      sigState.overspeedSec += dt;
    }

    let nextSpeedChange: SignalingState['nextSpeedChange'] = null;
    for (const z of route.speedZones) {
      if (z.sStart > physics.s) {
        nextSpeedChange = {
          s: z.sStart,
          limitKmh: z.limitKmh,
          distanceM: z.sStart - physics.s,
        };
        break;
      }
    }
    sigState.nextSpeedChange = nextSpeedChange;

    // 3. Next signal, AWS/PZB magnet induction (180m before amber/red signals), and SPAD detection
    let nextSignal: SignalingState['nextSignal'] = null;
    for (const sig of route.signals) {
      const dist = sig.s - physics.s;
      const aspect = sigState.aspects[sig.id];

      // AWS magnet triggers ~190m prior to a restrictive (amber/red) signal while moving
      if (
        dist > 0 &&
        dist < 190 &&
        physics.speedMs > 2.0 &&
        (aspect === 'amber' || aspect === 'red') &&
        !this.triggeredSignals.has(sig.id)
      ) {
        this.triggeredSignals.add(sig.id);
        sigState.aws = {
          active: true,
          reason: aspect === 'red' ? 'DANGER SIGNAL AHEAD' : 'CAUTION ASPECT — ACKNOWLEDGE',
          timerSec: 4.5,
          maxTimerSec: 4.5,
        };
        awsTriggered = true;
      }

      // Check passing signal
      if (dist <= 0 && !this.passedSignals.has(sig.id) && sig.s > scenario.startS + 10) {
        this.passedSignals.add(sig.id);
        if (aspect === 'red' && sig.kind !== 'buffer') {
          sigState.spadCount += 1;
          controls.emergency = true;
          controls.powerLever = 0;
          spadTriggered = true;
          this.pushEvent(sigState, 'SPAD — Passed Red Signal! Emergency Brake Applied', 'danger');
        }
      }

      if (dist > 0 && !nextSignal) {
        nextSignal = { id: sig.id, s: sig.s, aspect, distanceM: dist };
      }
    }
    sigState.nextSignal = nextSignal;

    // AWS watchdog countdown: if not acknowledged in time -> emergency intervention
    if (sigState.aws.active) {
      sigState.aws.timerSec -= dt;
      if (sigState.aws.timerSec <= 0) {
        sigState.aws.active = false;
        sigState.awsMissed += 1;
        controls.emergency = true;
        controls.powerLever = 0;
        spadTriggered = true;
        this.pushEvent(sigState, 'AWS Missed — Automatic Emergency Brake Intervention!', 'danger');
      }
    }

    // 4. Whistle Boards ("P") compliance
    let nextWb: SignalingState['nextWhistleBoard'] = null;
    for (const wb of route.whistleBoards) {
      if (wb.s <= scenario.startS + 20) continue;
      const dist = wb.s - physics.s;
      const acked = this.ackedWhistleBoards.has(wb.id);

      // Award if horn sounded within [-35m .. +130m] of whistle board
      if (!acked && dist <= 135 && dist >= -35 && controls.horn && physics.speedMs > 2) {
        this.ackedWhistleBoards.add(wb.id);
        sigState.whistleHits += 1;
        whistleScored = true;
        this.pushEvent(sigState, 'Whistle Board Acknowledged (+25 pts)', 'good');
      } else if (!acked && dist < -40 && !this.missedWhistleBoards.has(wb.id)) {
        this.missedWhistleBoards.add(wb.id);
      }

      if (dist > -30 && !nextWb) {
        nextWb = {
          id: wb.id,
          s: wb.s,
          distanceM: Math.max(0, dist),
          acknowledged: this.ackedWhistleBoards.has(wb.id),
        };
      }
    }
    sigState.nextWhistleBoard = nextWb;

    // 5. Passenger Comfort / Jerk Monitoring
    this.comfortCooldown = Math.max(0, this.comfortCooldown - dt);
    if (
      this.comfortCooldown <= 0 &&
      !controls.emergency &&
      (Math.abs(physics.accelMs2) > 1.38 || Math.abs(physics.jerkMs3) > 3.6) &&
      physics.speedMs > 1.5
    ) {
      sigState.comfortViolations += 1;
      this.comfortCooldown = 2.8;
      this.pushEvent(sigState, 'Rough Braking / Jerk — Smooth out handle inputs', 'warn');
    }

    // 6. Station Stopping, Doors & Boarding Lifecycle
    const targetStation = route.stations[sigState.targetStationIndex];
    const stopIdx = sigState.targetStationIndex - (scenario.startStationIndex + 1);
    const stopRecord = sigState.stops[stopIdx];

    sigState.distanceToStopM = targetStation.sStop - physics.s;
    const stopErr = Math.abs(sigState.distanceToStopM);

    // Train is aligned at platform if nose is within [sStart + 50, sEnd + 15]
    const alignedAtPlatform =
      physics.s >= targetStation.sStart + 30 && physics.s <= targetStation.sEnd + 18;
    sigState.atPlatform = alignedAtPlatform && Math.abs(physics.speedKmh) < 0.6;

    // Update live schedule delta against upcoming stop
    if (stopRecord) {
      // Smooth estimate based on remaining time vs scheduled arrival
      const estEtaSec =
        sigState.elapsedSec +
        Math.max(0, sigState.distanceToStopM) / Math.max(12, Math.abs(physics.speedMs) || 20);
      sigState.scheduleDeltaSec = stopRecord.actualArrivalSec !== null
        ? stopRecord.actualArrivalSec - stopRecord.scheduledSec
        : Math.round(estEtaSec - stopRecord.scheduledSec);
    }

    // Check if train overshot a non-terminus station without stopping
    if (
      !targetStation.isTerminus &&
      physics.s > targetStation.sEnd + 65 &&
      stopRecord &&
      !stopRecord.completed
    ) {
      stopRecord.overshot = true;
      stopRecord.completed = true;
      stopRecord.stopErrorMeters = Math.round(physics.s - targetStation.sStop);
      this.pushEvent(sigState, `Missed Station: ${targetStation.name}!`, 'danger');
      if (sigState.targetStationIndex < scenario.endStationIndex) {
        sigState.targetStationIndex += 1;
        sigState.boardingProgress = 0;
        sigState.readyToDepart = false;
      }
    }

    // Boarding when stopped at platform with doors open
    if (sigState.atPlatform && stopRecord && !stopRecord.completed) {
      if (stopRecord.actualArrivalSec === null) {
        stopRecord.actualArrivalSec = Math.round(sigState.elapsedSec);
        stopRecord.stopErrorMeters = Math.round(stopErr * 10) / 10;
        const quality =
          stopErr <= 6 ? 'PINPOINT STOP!' : stopErr <= 18 ? 'Good Stop' : 'Acceptable Stop';
        if (targetStation.isTerminus) {
          this.pushEvent(
            sigState,
            `${quality} (±${stopErr.toFixed(1)} m) · Open doors to complete service`,
            stopErr <= 10 ? 'good' : 'info'
          );
        } else {
          this.pushEvent(
            sigState,
            `${quality} at ${targetStation.name} (±${stopErr.toFixed(1)} m) · Open DOORS`,
            stopErr <= 10 ? 'good' : 'info'
          );
        }
      }

      if (physics.doorState === 'open') {
        if (targetStation.isTerminus) {
          sigState.boardingProgress = Math.min(1, sigState.boardingProgress + dt / 3.0);
          if (sigState.boardingProgress >= 1) {
            stopRecord.completed = true;
            sigState.finished = true;
            sigState.finishReason = 'completed';
            boardingCompleteJustNow = true;
            this.pushEvent(sigState, `Service Complete at ${targetStation.name}!`, 'good');
          }
        } else {
          const dwell = Math.max(6, targetStation.dwellSec);
          const prevProg = sigState.boardingProgress;
          sigState.boardingProgress = Math.min(1, sigState.boardingProgress + dt / dwell);
          if (prevProg < 1 && sigState.boardingProgress >= 1) {
            sigState.readyToDepart = true;
            boardingCompleteJustNow = true;
            this.pushEvent(
              sigState,
              `Boarding complete at ${targetStation.name} · Close DOORS & depart`,
              'good'
            );
          }
        }
      }
    }

    // Advance to next target station once boarding completed & doors closed
    if (
      stopRecord &&
      !stopRecord.completed &&
      sigState.readyToDepart &&
      physics.doorState === 'closed'
    ) {
      stopRecord.completed = true;
      if (sigState.targetStationIndex < scenario.endStationIndex) {
        sigState.targetStationIndex += 1;
        sigState.boardingProgress = 0;
        sigState.readyToDepart = false;
        const nextSt = route.stations[sigState.targetStationIndex];
        this.pushEvent(sigState, `Next stop: ${nextSt.name} (${((nextSt.sStop - physics.s) / 1000).toFixed(1)} km)`, 'info');
      }
    }

    // 7. Record Telemetry point every 35m
    if (Math.abs(physics.s - this.lastTelemetryS) >= 35) {
      this.lastTelemetryS = physics.s;
      this.telemetry.push({
        s: Math.round(physics.s),
        speedKmh: Math.round(physics.speedKmh * 10) / 10,
        limitKmh: sigState.currentLimitKmh,
        gradePct: Math.round(physics.grade * 1000) / 10,
        timeSec: Math.round(sigState.elapsedSec),
      });
    }

    return { awsTriggered, spadTriggered, boardingCompleteJustNow, whistleScored };
  }

  getTelemetry(): TelemetryPoint[] {
    return this.telemetry;
  }

  computeSummary(sigState: SignalingState, physics: TrainPhysicsState): RunScoreSummary {
    const completedStops = sigState.stops.filter((s) => s.actualArrivalSec !== null && !s.overshot);
    const missedStops = sigState.stops.filter((s) => s.overshot).length;

    // 1. Punctuality (220 pts max)
    let punctualityScore = 220;
    let finalDeltaSec = 0;
    if (completedStops.length > 0) {
      const avgAbsDelta =
        completedStops.reduce(
          (acc, st) => acc + Math.abs((st.actualArrivalSec ?? st.scheduledSec) - st.scheduledSec),
          0
        ) / completedStops.length;
      const lastStop = completedStops[completedStops.length - 1];
      finalDeltaSec = (lastStop.actualArrivalSec ?? lastStop.scheduledSec) - lastStop.scheduledSec;
      // Within 15s = full marks; linear decay after
      punctualityScore = Math.max(0, Math.round(220 - Math.max(0, avgAbsDelta - 15) * 1.8));
    }
    punctualityScore = Math.max(0, punctualityScore - missedStops * 70);

    // 2. Stopping Precision (220 pts max)
    let precisionScore = 220;
    let avgStopErrorM = 0;
    if (completedStops.length > 0) {
      avgStopErrorM =
        completedStops.reduce((acc, st) => acc + Math.abs(st.stopErrorMeters ?? 25), 0) /
        completedStops.length;
      precisionScore = Math.max(0, Math.round(220 - Math.max(0, avgStopErrorM - 4) * 5.2));
    }
    precisionScore = Math.max(0, precisionScore - missedStops * 80);

    // 3. Speed Discipline (200 pts max)
    const disciplineScore = Math.max(0, Math.round(200 - sigState.overspeedSec * 8.5));

    // 4. Passenger Comfort (160 pts max)
    const comfortScore = Math.max(0, Math.round(160 - sigState.comfortViolations * 22));

    // 5. Safety & Signaling (200 pts max)
    const whistleRatio =
      sigState.whistleTotal > 0 ? sigState.whistleHits / sigState.whistleTotal : 1;
    let safetyScore = Math.round(
      140 + whistleRatio * 60 - sigState.spadCount * 110 - sigState.awsMissed * 60
    );
    if (sigState.finishReason === 'buffer_collision') safetyScore = 0;
    safetyScore = Math.max(0, Math.min(200, safetyScore));

    const totalScore = Math.max(
      0,
      Math.min(1000, punctualityScore + precisionScore + disciplineScore + comfortScore + safetyScore)
    );

    const grade: RunScoreSummary['grade'] =
      sigState.finishReason === 'buffer_collision'
        ? 'D'
        : totalScore >= 900
          ? 'S'
          : totalScore >= 780
            ? 'A'
            : totalScore >= 640
              ? 'B'
              : totalScore >= 480
                ? 'C'
                : 'D';

    return {
      totalScore,
      grade,
      punctualityScore,
      precisionScore,
      comfortScore,
      disciplineScore,
      safetyScore,
      avgStopErrorM: Math.round(avgStopErrorM * 10) / 10,
      finalDeltaSec,
      energyNetKwh: Math.round((physics.energyUsedKwh - physics.energyRegenKwh) * 10) / 10,
      telemetry: [...this.telemetry],
      stops: sigState.stops.map((s) => ({ ...s })),
    };
  }

  private pushEvent(
    sigState: SignalingState,
    text: string,
    tone: 'info' | 'good' | 'warn' | 'danger'
  ): void {
    sigState.recentEvent = { text, tone, id: ++this.eventCounter };
  }
}

/**
 * Manages the oncoming AI Alpine Express running on the adjacent track (-4.2m)
 * so the player experiences realistic opposing traffic meets with Doppler audio!
 */
export class AITrainDirector {
  state: AITrainState = {
    s: 3650,
    speedMs: 25.5, // ~92 km/h opposing express
    active: true,
    distanceToPlayer: 9999,
    passingFactor: 0,
  };

  reset(playerStartS: number, routeLength: number): void {
    this.state.s = Math.min(routeLength - 220, playerStartS + 2650);
    this.state.speedMs = 24.5;
    this.state.active = true;
    this.state.distanceToPlayer = Math.abs(this.state.s - playerStartS);
    this.state.passingFactor = 0;
  }

  update(playerS: number, routeLength: number, dt: number): void {
    this.state.s -= this.state.speedMs * dt;
    // Once AI train has passed 900m behind the player, schedule the next opposing train ahead!
    if (this.state.s < playerS - 950 || this.state.s < 120) {
      const nextSpawn = playerS + 3200;
      if (nextSpawn < routeLength - 200) {
        this.state.s = nextSpawn;
        this.state.active = true;
      } else {
        this.state.active = false;
      }
    }

    const signedDist = this.state.s - playerS;
    this.state.distanceToPlayer = Math.abs(signedDist);
    // Passing factor peaks sharply when noses overlap (-110m .. +60m)
    if (this.state.active && signedDist < 75 && signedDist > -120) {
      const center = -22;
      const halfSpan = 85;
      this.state.passingFactor = Math.max(0, 1 - Math.abs(signedDist - center) / halfSpan);
    } else {
      this.state.passingFactor = 0;
    }
  }
}
