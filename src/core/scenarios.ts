import type { ScenarioDef } from '../types.ts';

export const SCENARIOS: ScenarioDef[] = [
  {
    id: 'morning_express',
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
];

export function formatClockTime(totalSeconds: number): string {
  const wrapped = ((Math.floor(totalSeconds) % 86400) + 86400) % 86400;
  const hrs = Math.floor(wrapped / 3600);
  const mins = Math.floor((wrapped % 3600) / 60);
  const secs = wrapped % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
