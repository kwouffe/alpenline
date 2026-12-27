import type {
  LevelCrossingDef,
  SignalDef,
  SpeedZone,
  StationDef,
  StructureKind,
  StructureSpan,
  WhistleBoardDef,
} from '../types.ts';
import { TrackSpline } from './spline.ts';
import type { HorizontalSegment, VerticalControlPoint } from './spline.ts';
import type { RouteData } from './route.ts';

/**
 * Tokaido–Fuji High-Speed Shinkansen Corridor (24.0 km, up to 320 km/h):
 * Wide-radius high-speed curves (R = 2600m – 4200m), elevated prestressed concrete viaducts,
 * Pacific Sagami Bay coast, majestic Mount Fuji vista, Fujikawa truss bridge, and Hakone summit bore!
 */
const JAPAN_HORIZONTAL: HorizontalSegment[] = [
  { length: 1800, radius: null }, // 0..1800: Shin-Yokohama elevated hub & departure
  { length: 2400, radius: 3400, spiralLength: 260 }, // 1800..4200: High-speed acceleration sweep (280-320 km/h)
  { length: 2600, radius: -3200, spiralLength: 260 }, // 4200..6800: Approach to Sagami Bay coast
  { length: 2000, radius: null }, // 6800..8800: Odawara coastal station (sStop = 7860)
  { length: 2800, radius: 2900, spiralLength: 280 }, // 8800..11600: Hakone foothills & Tunnel approach
  { length: 3000, radius: null }, // 11600..14600: Hakone–Fuji High-Speed Tunnel (2.1 km)
  { length: 2600, radius: -3800, spiralLength: 240 }, // 14600..17200: Shin-Fuji station facing Mount Fuji (sStop = 16260)
  { length: 2500, radius: 3200, spiralLength: 260 }, // 17200..19700: Fujikawa River Bridge & tea valley 320 km/h sprint
  { length: 2300, radius: -3600, spiralLength: 240 }, // 19700..22000: Shizuoka approach viaduct
  { length: 2000, radius: null }, // 22000..24000: Shizuoka Terminus (sStop = 23680, buffer = 23820)
];

const JAPAN_BASE_ASL = 22;

const JAPAN_VERTICAL: VerticalControlPoint[] = [
  { s: 0, elevationASL: 22, curveHalfLen: 0 },
  { s: 1200, elevationASL: 22, curveHalfLen: 260 }, // Shin-Yokohama level
  { s: 6900, elevationASL: 36, curveHalfLen: 300 }, // Gentle coastal rise
  { s: 8500, elevationASL: 36, curveHalfLen: 300 }, // Odawara station level
  { s: 13800, elevationASL: 82, curveHalfLen: 340 }, // +1.0% high-speed climb into Hakone bore
  { s: 15500, elevationASL: 54, curveHalfLen: 320 }, // -1.6% emergence toward Fuji plain
  { s: 16900, elevationASL: 54, curveHalfLen: 300 }, // Shin-Fuji level
  { s: 22600, elevationASL: 32, curveHalfLen: 320 }, // Gentle descent into Shizuoka
  { s: 24000, elevationASL: 32, curveHalfLen: 0 }, // Shizuoka Terminus level
];

export const JAPAN_STATIONS: StationDef[] = [
  {
    id: 'shin_yokohama',
    name: 'Shin-Yokohama',
    jpName: '新横浜',
    subtitle: 'Hub Shinkansen · 22 m',
    sCenter: 320,
    sStop: 460,
    sStart: 120,
    sEnd: 520,
    platformSide: 1,
    elevationASL: 22,
    style: 'shinkansen_hub',
    scheduledArrivalSec: 0,
    dwellSec: 0,
  },
  {
    id: 'odawara',
    name: 'Odawara',
    jpName: '小田原',
    subtitle: 'Baie de Sagami · 36 m',
    sCenter: 7720,
    sStop: 7860,
    sStart: 7520,
    sEnd: 7920,
    platformSide: 1,
    elevationASL: 36,
    style: 'shinkansen_hub',
    scheduledArrivalSec: 155,
    dwellSec: 12,
  },
  {
    id: 'shin_fuji',
    name: 'Shin-Fuji',
    jpName: '新富士',
    subtitle: 'Vue Mont Fuji · 54 m',
    sCenter: 16120,
    sStop: 16260,
    sStart: 15920,
    sEnd: 16320,
    platformSide: 1,
    elevationASL: 54,
    style: 'shinkansen_hub',
    scheduledArrivalSec: 325,
    dwellSec: 12,
  },
  {
    id: 'shizuoka',
    name: 'Shizuoka',
    jpName: '静岡',
    subtitle: 'Terminus Tokaido · 32 m',
    sCenter: 23540,
    sStop: 23680,
    sStart: 23340,
    sEnd: 23760,
    platformSide: 1,
    elevationASL: 32,
    style: 'shinkansen_hub',
    scheduledArrivalSec: 490,
    dwellSec: 0,
    isTerminus: true,
  },
];

export const JAPAN_SPEED_ZONES: SpeedZone[] = [
  { sStart: 0, limitKmh: 90 }, // Station throat
  { sStart: 850, limitKmh: 220 },
  { sStart: 1600, limitKmh: 320 }, // Full Shinkansen high-speed corridor!
  { sStart: 6200, limitKmh: 220 }, // Odawara ATC step-down
  { sStart: 7050, limitKmh: 120 },
  { sStart: 7450, limitKmh: 70 }, // Platform entry
  { sStart: 8250, limitKmh: 240 },
  { sStart: 9200, limitKmh: 300 }, // Hakone approach & tunnel
  { sStart: 14650, limitKmh: 220 }, // Shin-Fuji ATC step-down
  { sStart: 15450, limitKmh: 120 },
  { sStart: 15850, limitKmh: 70 },
  { sStart: 16650, limitKmh: 240 },
  { sStart: 17500, limitKmh: 320 }, // Fujikawa 320 km/h sprint!
  { sStart: 21700, limitKmh: 220 }, // Shizuoka terminal ATC braking curve
  { sStart: 22650, limitKmh: 120 },
  { sStart: 23180, limitKmh: 60 },
];

export const JAPAN_STRUCTURES: StructureSpan[] = [
  {
    id: 'sagami_bridge',
    kind: 'truss_bridge',
    sStart: 5100,
    sEnd: 5620,
    reliefHeight: 20,
    label: 'Sagami River Bridge',
  },
  {
    id: 'hakone_tunnel',
    kind: 'tunnel',
    sStart: 11850,
    sEnd: 13950,
    reliefHeight: 110,
    label: 'New Tanna / Hakone Tunnel',
  },
  {
    id: 'fujikawa_bridge',
    kind: 'truss_bridge',
    sStart: 18150,
    sEnd: 18850,
    reliefHeight: 22,
    label: 'Fujikawa Shinkansen Bridge',
  },
];

// Real Shinkansen lines have ZERO road level crossings (100% grade-separated!)
export const JAPAN_CROSSINGS: LevelCrossingDef[] = [];

export const JAPAN_WHISTLE_BOARDS: WhistleBoardDef[] = [
  { id: 'wb_jp_sagami', s: 4820, reason: 'viaduct' },
  { id: 'wb_jp_tanna', s: 11520, reason: 'tunnel' },
  { id: 'wb_jp_fuji', s: 17850, reason: 'viaduct' },
];

export const JAPAN_SIGNALS: SignalDef[] = [
  { id: 'sig_jp_yokohama_out', s: 680, initialAspect: 'green', kind: 'starter' },
  { id: 'sig_jp_block1', s: 3400, initialAspect: 'green', kind: 'block' },
  {
    id: 'sig_jp_odawara_home',
    s: 6750,
    initialAspect: 'amber',
    clearAtTrainS: 6150,
    clearedAspect: 'green',
    kind: 'home',
  },
  { id: 'sig_jp_odawara_out', s: 8060, initialAspect: 'green', kind: 'starter' },
  { id: 'sig_jp_tunnel_in', s: 11650, initialAspect: 'green', kind: 'block' },
  { id: 'sig_jp_fuji_home', s: 15250, initialAspect: 'amber', kind: 'home' },
  { id: 'sig_jp_fuji_out', s: 16460, initialAspect: 'green', kind: 'starter' },
  {
    id: 'sig_jp_fujikawa',
    s: 19900,
    initialAspect: 'amber',
    clearAtTrainS: 19100,
    clearedAspect: 'green',
    kind: 'block',
  },
  { id: 'sig_jp_shizuoka_home', s: 22550, initialAspect: 'amber', kind: 'home' },
  { id: 'sig_jp_shizuoka_buf', s: 23780, initialAspect: 'red', kind: 'buffer' },
];

export function createJapanShinkansenRoute(): RouteData {
  const spline = new TrackSpline(JAPAN_HORIZONTAL, JAPAN_VERTICAL, JAPAN_BASE_ASL);

  const getStructureAt = (s: number): { kind: StructureKind; span: StructureSpan | null } => {
    for (const span of JAPAN_STRUCTURES) {
      if (s >= span.sStart && s <= span.sEnd) {
        return { kind: span.kind, span };
      }
    }
    return { kind: 'none', span: null };
  };

  const getSpeedLimitAt = (s: number): number => {
    let limit = JAPAN_SPEED_ZONES[0].limitKmh;
    for (let i = 0; i < JAPAN_SPEED_ZONES.length; i++) {
      if (s >= JAPAN_SPEED_ZONES[i].sStart) {
        limit = JAPAN_SPEED_ZONES[i].limitKmh;
      } else {
        break;
      }
    }
    return limit;
  };

  const getTunnelFactorAt = (s: number): number => {
    let factor = 0;
    for (const span of JAPAN_STRUCTURES) {
      if (span.kind !== 'tunnel') continue;
      const fade = 38;
      if (s >= span.sStart - fade && s <= span.sEnd + fade) {
        const inBlend = Math.max(0, Math.min(1, (s - (span.sStart - fade)) / (fade * 2)));
        const outBlend = Math.max(0, Math.min(1, (span.sEnd + fade - s) / (fade * 2)));
        factor = Math.max(factor, Math.min(inBlend, outBlend));
      }
    }
    return factor;
  };

  return {
    region: 'japan',
    name: 'Tokaido–Fuji Shinkansen Line',
    code: 'NOZOMI',
    spline,
    adjacentTrackOffset: -4.3, // Real 4.3m Shinkansen standard gauge double-track spacing!
    stations: JAPAN_STATIONS,
    speedZones: JAPAN_SPEED_ZONES,
    signals: JAPAN_SIGNALS,
    structures: JAPAN_STRUCTURES,
    levelCrossings: JAPAN_CROSSINGS,
    whistleBoards: JAPAN_WHISTLE_BOARDS,
    bufferStopS: 23782,
    getStructureAt,
    getSpeedLimitAt,
    getTunnelFactorAt,
  };
}
