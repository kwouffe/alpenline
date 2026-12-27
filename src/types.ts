export type RegionId = 'alpine' | 'japan';

export type WeatherPreset = 'clear' | 'rain' | 'night' | 'snow';

export type QualityPreset = 'high' | 'medium' | 'eco';

export type CameraMode = 'cab' | 'chase' | 'drone' | 'nose';

export type SignalAspect = 'green' | 'amber' | 'red';

export type DoorState = 'closed' | 'opening' | 'open' | 'closing';

export type StructureKind = 'none' | 'truss_bridge' | 'viaduct' | 'tunnel' | 'snowshed';

export type TrainModelId =
  | 'alpine_re460'
  | 'shinkansen_0'
  | 'shinkansen_500'
  | 'shinkansen_n700s'
  | 'shinkansen_e5'
  | 'shinkansen_e6'
  | 'shinkansen_e7';

export type NoseStyle = 'euro_loco' | 'bullet_0' | 'needle_500' | 'aero_n700s' | 'duckbill_e5' | 'sleek_e6' | 'one_motion_e7';

export interface TrainModelDef {
  id: TrainModelId;
  region: RegionId;
  code: string;
  name: string;
  nicknameFr: string;
  nicknameEn: string;
  year: number;
  maxSpeedKmh: number;
  powerMw: number;
  /** Starting tractive effort (kN) */
  maxTractiveKn: number;
  /** Max regenerative/dynamic brake force (kN) */
  maxDynamicBrakeKn: number;
  /** Max pneumatic/blended brake force (kN) */
  maxPneumaticBrakeKn: number;
  /** Consist total mass in metric tons */
  totalMassTons: number;
  /** Fraction of consist weight on powered driving axles (0.38 loco-hauled, 0.80 Shinkansen EMU) */
  adhesiveRatio: number;
  /** Aerodynamic drag factor (lower for sleek Shinkansen noses) */
  aeroDragCoeff: number;
  /** Number of trailing coaches behind lead power car */
  coachCount: number;
  noseStyle: NoseStyle;
  /** Primary & livery colors */
  bodyColor: string;
  upperColor: string;
  stripeColor: string;
  accentColor: string;
  skirtColor: string;
}

export interface TrackSample {
  s: number;
  x: number;
  y: number;
  z: number;
  /** Unit forward tangent vector */
  tx: number;
  ty: number;
  tz: number;
  /** Unit right vector (including superelevation cant) */
  rx: number;
  ry: number;
  rz: number;
  /** Unit up vector (including superelevation cant) */
  ux: number;
  uy: number;
  uz: number;
  /** Heading in radians (0 = -Z North, +PI/2 = +X East) */
  heading: number;
  /** Grade as rise/run (e.g. 0.025 = +2.5%) */
  grade: number;
  /** Signed horizontal curvature 1/R (+ = right turn, - = left turn) */
  curvature: number;
  /** Superelevation cant angle in radians (+ = lean right) */
  cant: number;
  /** Absolute elevation in meters above sea level */
  elevationASL: number;
}

export interface StationDef {
  id: string;
  name: string;
  subtitle: string;
  /** Center of platform along route (meters) */
  sCenter: number;
  /** Ideal stop marker ("H" board) for locomotive nose */
  sStop: number;
  /** Platform start and end s */
  sStart: number;
  sEnd: number;
  /** Which side the main platform is on (-1 = left, +1 = right) */
  platformSide: -1 | 1;
  /** Elevation ASL in meters */
  elevationASL: number;
  /** Architecture style */
  style: 'terminus_canopy' | 'riverside' | 'cliffside' | 'alpine_chalet' | 'lake_terminal' | 'shinkansen_hub';
  /** Optional Japanese Kanji station name for JR bilingual signs */
  jpName?: string;
  /** Scheduled arrival time from scenario start in seconds (0 for origin) */
  scheduledArrivalSec: number;
  /** Minimum dwell time in seconds once doors open */
  dwellSec: number;
  /** Is final terminus with buffer stop */
  isTerminus?: boolean;
}

export interface SpeedZone {
  sStart: number;
  limitKmh: number;
}

export interface SignalDef {
  id: string;
  s: number;
  /** Base aspect before dynamic simulation */
  initialAspect: SignalAspect;
  /** If dynamic, distance from train at which signal clears from red/amber to clearer aspect */
  clearAtTrainS?: number;
  /** Aspect it transitions to when clear */
  clearedAspect?: SignalAspect;
  /** Whether this is a main block signal protecting a station/junction */
  kind: 'block' | 'home' | 'starter' | 'buffer';
}

export interface StructureSpan {
  id: string;
  kind: Exclude<StructureKind, 'none'>;
  sStart: number;
  sEnd: number;
  /** Valley depth drop below track for bridges/viaducts, or rock cover height for tunnels */
  reliefHeight: number;
  label?: string;
}

export interface LevelCrossingDef {
  id: string;
  s: number;
  roadAngleRad: number;
  whistleBoardS: number;
}

export interface WhistleBoardDef {
  id: string;
  s: number;
  reason: 'crossing' | 'tunnel' | 'viaduct';
}

export interface ScenarioDef {
  id: string;
  region: RegionId;
  title: string;
  subtitle: string;
  description: string;
  weather: WeatherPreset;
  /** Solar elevation angle in degrees */
  sunElevationDeg: number;
  /** Solar azimuth angle in degrees */
  sunAzimuthDeg: number;
  /** Rail adhesion coefficient mu (dry ~0.32, wet ~0.18, snow ~0.12) */
  adhesion: number;
  /** Start distance along route in meters */
  startS: number;
  /** Starting station index */
  startStationIndex: number;
  /** End station index */
  endStationIndex: number;
  /** Timetable clock start formatted (e.g. "07:15") */
  startClockMinutes: number;
  /** Timetable multiplier (1.0 = standard, 0.94 = express tight) */
  schedulePace: number;
  /** Difficulty badge */
  difficulty: 'Standard' | 'Challenging' | 'Expert';
  /** Estimated duration label */
  durationLabel: string;
  /** Badge accent color */
  accentColor: string;
}

export interface TrainControls {
  /** Combined power / dynamic brake lever: -1.0 (max dynamic brake) .. 0 (coast) .. +1.0 (max traction) */
  powerLever: number;
  /** Indirect air brake handle: 0.0 (release) .. 1.0 (full service), > 1.0 (emergency) */
  airBrakeLever: number;
  /** Reverser: -1 reverse, 0 neutral, 1 forward */
  reverser: -1 | 0 | 1;
  /** Emergency brake latched */
  emergency: boolean;
  /** Horn currently pressed */
  horn: boolean;
  /** Sander currently active */
  sander: boolean;
  /** Headlights mode: 0 off, 1 dim, 2 high beam */
  headlights: 0 | 1 | 2;
  /** Windshield wipers active */
  wipers: boolean;
}

export interface TrainPhysicsState {
  /** Nose position along route spline in meters */
  s: number;
  /** Forward velocity in m/s */
  speedMs: number;
  /** Velocity in km/h */
  speedKmh: number;
  /** Longitudinal acceleration in m/s^2 */
  accelMs2: number;
  /** Longitudinal jerk in m/s^3 (for passenger comfort scoring) */
  jerkMs3: number;
  /** Tractive / dynamic braking effort in kN (+ traction, - regen brake) */
  tractiveEffortKn: number;
  /** Pneumatic brake retarding force in kN */
  pneumaticBrakeKn: number;
  /** Main reservoir pressure (bar, ~8.5 - 9.5) */
  mainReservoirBar: number;
  /** Brake pipe pressure (bar, 5.0 release -> 3.5 full service -> 0.0 emergency) */
  brakePipeBar: number;
  /** Brake cylinder pressure (bar, 0.0 release -> 3.8 max) */
  brakeCylinderBar: number;
  /** Compressor currently pumping */
  compressorActive: boolean;
  /** Wheel slip ratio 0..1 */
  wheelSlip: number;
  /** Is currently experiencing wheelslip */
  isSlipping: boolean;
  /** Sand supply remaining 0..1 */
  sandLevel: number;
  /** Current track grade (rise/run) */
  grade: number;
  /** Current curvature 1/R */
  curvature: number;
  /** Current cant angle (rad) */
  cant: number;
  /** Vertical cab suspension bounce displacement (m) & velocity */
  cabBounce: number;
  cabBounceVel: number;
  /** Lateral cab sway (m) & velocity */
  cabSway: number;
  cabSwayVel: number;
  /** Rail joint pulse (0..1 decaying) */
  jointImpulse: number;
  /** Structure currently occupied by loco nose */
  currentStructure: StructureKind;
  /** Tunnel immersion factor 0..1 (for smooth lighting & audio reverb transitions) */
  tunnelFactor: number;
  /** Door state */
  doorState: DoorState;
  /** Door open progress 0..1 */
  doorProgress: number;
  /** Traction interlocked due to doors open or emergency */
  tractionInterlock: boolean;
  /** Wiper blade phase angle */
  wiperPhase: number;
  /** Total regenerative energy recovered (kWh) & traction energy used (kWh) */
  energyUsedKwh: number;
  energyRegenKwh: number;
}

export interface StationStopRecord {
  stationId: string;
  stationName: string;
  scheduledSec: number;
  actualArrivalSec: number | null;
  stopErrorMeters: number | null;
  completed: boolean;
  overshot: boolean;
}

export interface TelemetryPoint {
  s: number;
  speedKmh: number;
  limitKmh: number;
  gradePct: number;
  timeSec: number;
}

export interface AWSState {
  active: boolean;
  reason: string;
  timerSec: number;
  maxTimerSec: number;
}

export interface SignalingState {
  /** Live signal aspects keyed by signal id */
  aspects: Record<string, SignalAspect>;
  /** Current active speed limit (km/h) */
  currentLimitKmh: number;
  /** Next upcoming speed limit change */
  nextSpeedChange: { s: number; limitKmh: number; distanceM: number } | null;
  /** Next upcoming signal */
  nextSignal: { id: string; s: number; aspect: SignalAspect; distanceM: number } | null;
  /** Next upcoming whistle board */
  nextWhistleBoard: { id: string; s: number; distanceM: number; acknowledged: boolean } | null;
  /** Target station index in route.stations */
  targetStationIndex: number;
  /** Distance from train nose to target station stop marker ("H" board) */
  distanceToStopM: number;
  /** Is train aligned cleanly at target platform for boarding */
  atPlatform: boolean;
  /** Current boarding progress 0..1 */
  boardingProgress: number;
  /** Boarding complete and ready to close doors & depart */
  readyToDepart: boolean;
  /** Active AWS/PZB alert requiring driver acknowledgment */
  aws: AWSState;
  /** Overspeed amount in km/h (> 0 means speeding) */
  overspeedKmh: number;
  /** Total elapsed scenario time in seconds */
  elapsedSec: number;
  /** Schedule delta in seconds (+ late, - early) */
  scheduleDeltaSec: number;
  /** Performance tracking */
  spadCount: number;
  overspeedSec: number;
  comfortViolations: number;
  whistleHits: number;
  whistleTotal: number;
  awsAcknowledged: number;
  awsMissed: number;
  maxSpeedKmh: number;
  /** Station stop log */
  stops: StationStopRecord[];
  /** Toast notifications triggered by events */
  recentEvent: { text: string; tone: 'info' | 'good' | 'warn' | 'danger'; id: number } | null;
  /** Run finished flag */
  finished: boolean;
  finishReason: 'completed' | 'buffer_collision' | null;
}

export interface RunScoreSummary {
  totalScore: number;
  grade: 'S' | 'A' | 'B' | 'C' | 'D';
  punctualityScore: number;
  precisionScore: number;
  comfortScore: number;
  disciplineScore: number;
  safetyScore: number;
  avgStopErrorM: number;
  finalDeltaSec: number;
  energyNetKwh: number;
  telemetry: TelemetryPoint[];
  stops: StationStopRecord[];
}

export interface AITrainState {
  /** Position along the adjacent track (s decreases as it travels opposite direction) */
  s: number;
  speedMs: number;
  active: boolean;
  distanceToPlayer: number;
  passingFactor: number;
}
