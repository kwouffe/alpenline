import type { RegionId, ScenarioDef } from '../types.ts';

export const SCENARIOS: ScenarioDef[] = [
  // =========================================================================
  // ALPS CORRIDOR (11.25 km · Re 460 IC-81)
  // =========================================================================
  {
    id: 'morning_express',
    region: 'alpine',
    title: 'Morning Express IC-81',
    subtitle: 'Golden Sunrise · Dry Rails',
    description:
      'Full 11.1 km Alpine run from Thalbach Hbf across the Landwasser Viaduct and Summit Tunnel down to Seeblick Lake.',
    weather: 'clear',
    sunElevationDeg: 18,
    sunAzimuthDeg: 58,
    adhesion: 0.33,
    startS: 225,
    startStationIndex: 0,
    endStationIndex: 4,
    startClockMinutes: 7 * 60 + 15,
    schedulePace: 1.0,
    difficulty: 'Standard',
    durationLabel: '9 min · 5 stops',
    accentColor: '#e08e36',
  },
  {
    id: 'alpine_storm',
    region: 'alpine',
    title: 'Alpine Storm',
    subtitle: 'Heavy Rain · Low Adhesion',
    description:
      'Slippery wet rails on the +2.8% viaduct ascent. Use your wipers, watch for wheelslip, and deploy sand on the climbs.',
    weather: 'rain',
    sunElevationDeg: 26,
    sunAzimuthDeg: 140,
    adhesion: 0.17,
    startS: 225,
    startStationIndex: 0,
    endStationIndex: 4,
    startClockMinutes: 14 * 60 + 40,
    schedulePace: 1.04,
    difficulty: 'Challenging',
    durationLabel: '10 min · Rain',
    accentColor: '#4c8cb5',
  },
  {
    id: 'night_mail',
    region: 'alpine',
    title: 'Night Express',
    subtitle: 'Starlit Dusk · Twin High-Beams',
    description:
      'Drive strictly by glowing trackside signals and ETCS cab telemetry through the dark Alpine valleys and summit bore.',
    weather: 'night',
    sunElevationDeg: -10,
    sunAzimuthDeg: 280,
    adhesion: 0.28,
    startS: 2170,
    startStationIndex: 1,
    endStationIndex: 4,
    startClockMinutes: 21 * 60 + 25,
    schedulePace: 0.98,
    difficulty: 'Challenging',
    durationLabel: '7 min · Night',
    accentColor: '#d9483b',
  },
  {
    id: 'winter_summit',
    region: 'alpine',
    title: 'Winter Descent',
    subtitle: 'Snowfall · Steep -2.6% Grade',
    description:
      'Start high at Gletscherpass in active snowfall and master dynamic + air braking down the icy Alpine descent to Seeblick.',
    weather: 'snow',
    sunElevationDeg: 21,
    sunAzimuthDeg: 215,
    adhesion: 0.13,
    startS: 6885,
    startStationIndex: 3,
    endStationIndex: 4,
    startClockMinutes: 16 * 60 + 10,
    schedulePace: 1.02,
    difficulty: 'Expert',
    durationLabel: '4 min · Snow',
    accentColor: '#7eb6d9',
  },

  // =========================================================================
  // JAPAN SHINKANSEN CORRIDOR (24.0 km · Up to 320 km/h · Mount Fuji)
  // =========================================================================
  {
    id: 'japan_sakura',
    region: 'japan',
    title: 'Sakura Fuji Express',
    subtitle: 'Spring Sunrise · Mount Fuji · 320 km/h',
    description:
      'Full 23.7 km Tokaido–Fuji Shinkansen run from Shin-Yokohama past Sagami Bay, Hakone Tunnel, and Mount Fuji to Shizuoka.',
    weather: 'clear',
    sunElevationDeg: 20,
    sunAzimuthDeg: 68,
    adhesion: 0.34,
    startS: 440,
    startStationIndex: 0,
    endStationIndex: 3,
    startClockMinutes: 7 * 60 + 30,
    schedulePace: 1.0,
    difficulty: 'Standard',
    durationLabel: '8 min · 320 km/h',
    accentColor: '#e87a9e',
  },
  {
    id: 'japan_typhoon',
    region: 'japan',
    title: 'Pacific Monsoon Run',
    subtitle: 'Heavy Rain · High-Speed Viaduct',
    description:
      'Hold 280+ km/h schedule through torrential Pacific rain along the elevated viaduct and manage extended braking distances.',
    weather: 'rain',
    sunElevationDeg: 24,
    sunAzimuthDeg: 135,
    adhesion: 0.2,
    startS: 440,
    startStationIndex: 0,
    endStationIndex: 3,
    startClockMinutes: 15 * 60 + 10,
    schedulePace: 1.04,
    difficulty: 'Challenging',
    durationLabel: '8 min · Rain',
    accentColor: '#3b82b8',
  },
  {
    id: 'japan_night',
    region: 'japan',
    title: 'Last Nozomi Night',
    subtitle: 'Starlit Tokyo–Shizuoka · ATC',
    description:
      'Depart Odawara under the stars, blast through the 2.1 km Hakone Tunnel, and nail pinpoint station stops at Shin-Fuji & Shizuoka.',
    weather: 'night',
    sunElevationDeg: -11,
    sunAzimuthDeg: 265,
    adhesion: 0.3,
    startS: 7850,
    startStationIndex: 1,
    endStationIndex: 3,
    startClockMinutes: 22 * 60 + 5,
    schedulePace: 0.98,
    difficulty: 'Challenging',
    durationLabel: '5 min · Night',
    accentColor: '#d9483b',
  },
  {
    id: 'japan_winter',
    region: 'japan',
    title: 'Snowy Mount Fuji Sprint',
    subtitle: 'Winter Snow · Fujikawa Bridge',
    description:
      'High-speed winter sprint from Shin-Fuji across the Fujikawa Bridge to Shizuoka in falling snow with reduced rail adhesion.',
    weather: 'snow',
    sunElevationDeg: 22,
    sunAzimuthDeg: 205,
    adhesion: 0.16,
    startS: 16250,
    startStationIndex: 2,
    endStationIndex: 3,
    startClockMinutes: 16 * 60 + 20,
    schedulePace: 1.0,
    difficulty: 'Expert',
    durationLabel: '3 min · Snow',
    accentColor: '#7eb6d9',
  },
];

export function getScenariosForRegion(region: RegionId): ScenarioDef[] {
  return SCENARIOS.filter((s) => s.region === region);
}

export function formatClockTime(totalSeconds: number): string {
  const wrapped = ((Math.floor(totalSeconds) % 86400) + 86400) % 86400;
  const hrs = Math.floor(wrapped / 3600);
  const mins = Math.floor((wrapped % 3600) / 60);
  const secs = wrapped % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
