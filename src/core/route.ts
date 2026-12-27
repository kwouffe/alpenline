import type {
  LevelCrossingDef,
  RegionId,
  SignalDef,
  SpeedZone,
  StationDef,
  StructureKind,
  StructureSpan,
  WhistleBoardDef,
} from '../types.ts';
import { TrackSpline } from './spline.ts';
import type { HorizontalSegment, VerticalControlPoint } from './spline.ts';

export interface RouteData {
  region: RegionId;
  name: string;
  code: string;
  spline: TrackSpline;
  /** Lateral offset of adjacent double-track centerline (m, negative = left) */
  adjacentTrackOffset: number;
  stations: StationDef[];
  speedZones: SpeedZone[];
  signals: SignalDef[];
  structures: StructureSpan[];
  levelCrossings: LevelCrossingDef[];
  whistleBoards: WhistleBoardDef[];
  /** Buffer stop exact position at Seeblick Terminus */
  bufferStopS: number;
  getStructureAt(s: number): { kind: StructureKind; span: StructureSpan | null };
  getSpeedLimitAt(s: number): number;
  getTunnelFactorAt(s: number): number;
}

const HORIZONTAL_SEGMENTS: HorizontalSegment[] = [
  { length: 600, radius: null }, // 0..600: Thalbach Hbf & yard
  { length: 550, radius: 920, spiralLength: 80 }, // 600..1150: Valley sweep + LC #1
  { length: 500, radius: null }, // 1150..1650: Steel truss river bridge
  { length: 700, radius: -780, spiralLength: 85 }, // 1650..2350: Flussbrücke riverside station
  { length: 760, radius: 540, spiralLength: 90 }, // 2350..3110: Grand Stone Spiral Viaduct #1
  { length: 1090, radius: -520, spiralLength: 95 }, // 3110..4200: Mountain granite shelf S-curve
  { length: 650, radius: null }, // 4200..4850: Felswand cliffside station
  { length: 450, radius: 860, spiralLength: 75 }, // 4850..5300: Snow-shed gallery & tunnel approach
  { length: 1150, radius: null }, // 5300..6450: Gotthard-style Summit Tunnel
  { length: 700, radius: -1550, spiralLength: 80 }, // 6450..7150: Gletscherpass high alpine summit
  { length: 900, radius: 620, spiralLength: 95 }, // 7150..8050: High alpine descent sweep
  { length: 850, radius: -640, spiralLength: 95 }, // 8050..8900: Gorge Viaduct #2
  { length: 950, radius: 760, spiralLength: 85 }, // 8900..9850: Lower valley curves & LC #2
  { length: 700, radius: -940, spiralLength: 80 }, // 9850..10550: Lakeshore approach
  { length: 700, radius: null }, // 10550..11250: Seeblick Terminus & buffer stop
];

const BASE_ELEVATION_ASL = 420;

const VERTICAL_POINTS: VerticalControlPoint[] = [
  { s: 0, elevationASL: 420, curveHalfLen: 0 },
  { s: 440, elevationASL: 420, curveHalfLen: 120 }, // Thalbach Hbf flat
  { s: 1160, elevationASL: 432, curveHalfLen: 110 }, // +1.67% climb to river bridge
  { s: 1520, elevationASL: 432, curveHalfLen: 110 }, // River bridge level
  { s: 1930, elevationASL: 442, curveHalfLen: 100 }, // +2.44% approach to Flussbrücke
  { s: 2300, elevationASL: 442, curveHalfLen: 110 }, // Flussbrücke station level
  { s: 4360, elevationASL: 500, curveHalfLen: 130 }, // +2.82% sustained mountain climb over viaduct
  { s: 4720, elevationASL: 500, curveHalfLen: 120 }, // Felswand cliffside station level
  { s: 6620, elevationASL: 554, curveHalfLen: 130 }, // +2.84% climb through summit tunnel
  { s: 7040, elevationASL: 554, curveHalfLen: 130 }, // Gletscherpass summit level
  { s: 10720, elevationASL: 458, curveHalfLen: 140 }, // -2.61% alpine descent to lake basin
  { s: 11250, elevationASL: 458, curveHalfLen: 0 }, // Seeblick Terminus level
];

export const STATIONS: StationDef[] = [
  {
    id: 'thalbach',
    name: 'Thalbach Hbf',
    subtitle: 'Valley Terminus · 420 m',
    sCenter: 170,
    sStop: 240,
    sStart: 60,
    sEnd: 280,
    platformSide: 1,
    elevationASL: 420,
    style: 'terminus_canopy',
    scheduledArrivalSec: 0,
    dwellSec: 0,
  },
  {
    id: 'flussbrucke',
    name: 'Flussbrücke',
    subtitle: 'Riverside Town · 442 m',
    sCenter: 2110,
    sStop: 2175,
    sStart: 2005,
    sEnd: 2215,
    platformSide: 1,
    elevationASL: 442,
    style: 'riverside',
    scheduledArrivalSec: 115,
    dwellSec: 12,
  },
  {
    id: 'felswand',
    name: 'Felswand',
    subtitle: 'Cliffside Halt · 500 m',
    sCenter: 4535,
    sStop: 4595,
    sStart: 4445,
    sEnd: 4625,
    platformSide: 1,
    elevationASL: 500,
    style: 'cliffside',
    scheduledArrivalSec: 255,
    dwellSec: 12,
  },
  {
    id: 'gletscherpass',
    name: 'Gletscherpass',
    subtitle: 'Alpine Summit · 554 m',
    sCenter: 6825,
    sStop: 6890,
    sStart: 6720,
    sEnd: 6930,
    platformSide: 1,
    elevationASL: 554,
    style: 'alpine_chalet',
    scheduledArrivalSec: 390,
    dwellSec: 14,
  },
  {
    id: 'seeblick',
    name: 'Seeblick Terminus',
    subtitle: 'Lakefront Terminal · 458 m',
    sCenter: 10975,
    sStop: 11065,
    sStart: 10855,
    sEnd: 11110,
    platformSide: 1,
    elevationASL: 458,
    style: 'lake_terminal',
    scheduledArrivalSec: 590,
    dwellSec: 0,
    isTerminus: true,
  },
];

export const SPEED_ZONES: SpeedZone[] = [
  { sStart: 0, limitKmh: 60 }, // Yard exit
  { sStart: 460, limitKmh: 120 }, // Valley express stretch
  { sStart: 1850, limitKmh: 85 }, // Flussbrücke approach
  { sStart: 2380, limitKmh: 80 }, // Curved spiral stone viaduct
  { sStart: 3150, limitKmh: 90 }, // Mountain ledge climb
  { sStart: 4250, limitKmh: 70 }, // Felswand cliffside approach
  { sStart: 4780, limitKmh: 110 }, // Summit tunnel straightaway
  { sStart: 6500, limitKmh: 80 }, // Gletscherpass approach
  { sStart: 7150, limitKmh: 85 }, // Alpine descent
  { sStart: 8150, limitKmh: 75 }, // Gorge Viaduct #2
  { sStart: 8980, limitKmh: 100 }, // Lower valley run
  { sStart: 10200, limitKmh: 65 }, // Lakeshore approach
  { sStart: 10720, limitKmh: 40 }, // Terminal throat into buffer stop
];

export const STRUCTURES: StructureSpan[] = [
  {
    id: 'river_bridge',
    kind: 'truss_bridge',
    sStart: 1210,
    sEnd: 1470,
    reliefHeight: 24,
    label: 'Thalbach River Bridge',
  },
  {
    id: 'spiral_viaduct',
    kind: 'viaduct',
    sStart: 2560,
    sEnd: 3040,
    reliefHeight: 46,
    label: 'Landwasser Viaduct',
  },
  {
    id: 'rock_gallery',
    kind: 'snowshed',
    sStart: 4930,
    sEnd: 5110,
    reliefHeight: 16,
    label: 'Felswand Avalanche Gallery',
  },
  {
    id: 'summit_tunnel',
    kind: 'tunnel',
    sStart: 5340,
    sEnd: 6380,
    reliefHeight: 92,
    label: 'Gletscher Summit Tunnel',
  },
  {
    id: 'gorge_viaduct',
    kind: 'viaduct',
    sStart: 8300,
    sEnd: 8680,
    reliefHeight: 42,
    label: 'Klamm Gorge Viaduct',
  },
];

export const LEVEL_CROSSINGS: LevelCrossingDef[] = [
  {
    id: 'lc_valley',
    s: 840,
    roadAngleRad: 0.14,
    whistleBoardS: 640,
  },
  {
    id: 'lc_lake',
    s: 9660,
    roadAngleRad: -0.18,
    whistleBoardS: 9460,
  },
];

export const WHISTLE_BOARDS: WhistleBoardDef[] = [
  { id: 'wb_lc1', s: 640, reason: 'crossing' },
  { id: 'wb_tunnel', s: 5170, reason: 'tunnel' },
  { id: 'wb_lc2', s: 9460, reason: 'crossing' },
];

export const SIGNALS: SignalDef[] = [
  { id: 'sig_thalbach_out', s: 330, initialAspect: 'green', kind: 'starter' },
  { id: 'sig_river', s: 1080, initialAspect: 'green', kind: 'block' },
  {
    id: 'sig_fluss_home',
    s: 1820,
    initialAspect: 'amber',
    clearAtTrainS: 1580,
    clearedAspect: 'green',
    kind: 'home',
  },
  { id: 'sig_fluss_out', s: 2295, initialAspect: 'green', kind: 'starter' },
  { id: 'sig_viaduct_exit', s: 3320, initialAspect: 'amber', kind: 'block' }, // Caution for Felswand grade & stop
  {
    id: 'sig_felswand_home',
    s: 4280,
    initialAspect: 'red',
    clearAtTrainS: 3960,
    clearedAspect: 'amber',
    kind: 'home',
  },
  { id: 'sig_felswand_out', s: 4700, initialAspect: 'green', kind: 'starter' },
  { id: 'sig_tunnel_in', s: 5260, initialAspect: 'green', kind: 'block' },
  { id: 'sig_pass_home', s: 6530, initialAspect: 'amber', kind: 'home' },
  { id: 'sig_pass_out', s: 7020, initialAspect: 'green', kind: 'starter' },
  { id: 'sig_descent_1', s: 7950, initialAspect: 'green', kind: 'block' },
  {
    id: 'sig_descent_2',
    s: 9120,
    initialAspect: 'amber',
    clearAtTrainS: 8820,
    clearedAspect: 'green',
    kind: 'block',
  },
  { id: 'sig_seeblick_home', s: 10460, initialAspect: 'amber', kind: 'home' }, // Caution approaching terminal buffers!
  { id: 'sig_seeblick_buf', s: 11124, initialAspect: 'red', kind: 'buffer' },
];

export function createAlpineRoute(): RouteData {
  const spline = new TrackSpline(HORIZONTAL_SEGMENTS, VERTICAL_POINTS, BASE_ELEVATION_ASL);

  const getStructureAt = (s: number): { kind: StructureKind; span: StructureSpan | null } => {
    for (const span of STRUCTURES) {
      if (s >= span.sStart && s <= span.sEnd) {
        return { kind: span.kind, span };
      }
    }
    return { kind: 'none', span: null };
  };

  const getSpeedLimitAt = (s: number): number => {
    let limit = SPEED_ZONES[0].limitKmh;
    for (let i = 0; i < SPEED_ZONES.length; i++) {
      if (s >= SPEED_ZONES[i].sStart) {
        limit = SPEED_ZONES[i].limitKmh;
      } else {
        break;
      }
    }
    return limit;
  };

  const getTunnelFactorAt = (s: number): number => {
    let factor = 0;
    for (const span of STRUCTURES) {
      if (span.kind !== 'tunnel' && span.kind !== 'snowshed') continue;
      const maxVal = span.kind === 'tunnel' ? 1.0 : 0.45;
      const fade = 26; // meters smooth acoustic/lighting transition across portal
      if (s >= span.sStart - fade && s <= span.sEnd + fade) {
        const inBlend = Math.max(0, Math.min(1, (s - (span.sStart - fade)) / (fade * 2)));
        const outBlend = Math.max(0, Math.min(1, (span.sEnd + fade - s) / (fade * 2)));
        factor = Math.max(factor, Math.min(inBlend, outBlend) * maxVal);
      }
    }
    return factor;
  };

  return {
    region: 'alpine',
    name: 'AlpenLine · Gotthard–Seeblick Corridor',
    code: 'IC-81',
    spline,
    adjacentTrackOffset: -4.2,
    stations: STATIONS,
    speedZones: SPEED_ZONES,
    signals: SIGNALS,
    structures: STRUCTURES,
    levelCrossings: LEVEL_CROSSINGS,
    whistleBoards: WHISTLE_BOARDS,
    bufferStopS: 11126,
    getStructureAt,
    getSpeedLimitAt,
    getTunnelFactorAt,
  };
}
