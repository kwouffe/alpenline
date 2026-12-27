import type { CameraMode, DoorState, ScenarioDef, StationDef } from './types.ts';

export type Lang = 'fr' | 'en';

export interface StationCopy {
  name: string;
  subtitle: string;
}

export interface ScenarioCopy {
  title: string;
  subtitle: string;
  description: string;
  difficulty: string;
  durationLabel: string;
}

export interface Translations {
  pageTitle: string;
  // Title screen
  brandSub: string;
  brandSubJapan: string;
  brandSpec1: string;
  brandSpec2: string;
  brandSpec3: string;
  brandSpecJapan2: string;
  brandSpecJapan3: string;
  regionAlpsTab: string;
  regionAlpsSub: string;
  regionJapanTab: string;
  regionJapanSub: string;
  selectTrainHeading: string;
  selectTrainHint: string;
  selectService: string;
  selectHint: string;
  adhesionLabel: string;
  departService: string;
  touchHintTitle: string;
  touchHintBody: string;
  keysHintTitle: string;
  keysHintBody: string;
  // HUD top & alerts
  nextStop: string;
  camLabel: string;
  lightsLabel: string;
  wipersLabel: string;
  soundOn: string;
  soundMuted: string;
  menuBtn: string;
  camModes: Record<CameraMode, string>;
  lightModes: [string, string, string];
  wiperOn: string;
  wiperOff: string;
  // DMI
  tractionLabel: string;
  gradeLabel: string;
  signalLabel: string;
  bpLabel: string;
  bcLabel: string;
  slipBadge: string;
  emrgBadge: string;
  doorLockBadge: string;
  endLabel: string;
  profileTitle: string;
  profileTitleJapan: string;
  // Controls
  powerTitle: string;
  coastLabel: string;
  coastBtn: string;
  airBrakeTitle: string;
  releaseLabel: string;
  releaseBtn: string;
  emrgShort: string;
  hornBtn: string;
  hornSub: string;
  doorsBtn: string;
  doorStates: Record<DoorState, string>;
  sandBtn: string;
  emrgBtn: string;
  emrgReset: string;
  emrgStop: string;
  // AWS & Boarding banners
  awsTag: string;
  awsTapSuffix: string;
  awsDangerAhead: string;
  awsCautionAhead: string;
  boardingTapDoors: (stationUpper: string) => string;
  boardingCompleteBanner: string;
  boardingProgress: (pct: number) => string;
  // Events & Toasts
  evDepart: (station: string) => string;
  evAwsAck: string;
  evSignalCleared: (sigName: string) => string;
  evSpad: string;
  evAwsMissed: string;
  evWhistleAck: string;
  evRoughJerk: string;
  evMissedStation: (station: string) => string;
  evBufferCollision: string;
  evStopPinpoint: string;
  evStopGood: string;
  evStopAcceptable: string;
  evTerminusArrived: (quality: string, errM: string) => string;
  evStationArrived: (quality: string, station: string, errM: string) => string;
  evServiceComplete: (station: string) => string;
  evBoardingDone: (station: string) => string;
  evNextStop: (station: string, km: string) => string;
  evStopBeforeDoors: string;
  // Pause & Settings
  pauseKicker: string;
  pauseTitle: string;
  resumeBtn: string;
  resumeDriveBtn: string;
  restartBtn: string;
  timetableMenuBtn: string;
  languageLabel: string;
  qualityLabel: string;
  qualityHigh: string;
  qualityMedium: string;
  qualityEco: string;
  volumeLabel: string;
  manualTitle: string;
  manualItems: string[];
  // Debrief
  debriefTerminatedKicker: string;
  debriefCompleteKicker: string;
  debriefSub: (avgErr: string, energy: number) => string;
  newBestBadge: string;
  scorePunctuality: string;
  scorePrecision: string;
  scoreDiscipline: string;
  scoreComfort: string;
  scoreSafety: string;
  thStation: string;
  thDelta: string;
  thStopAcc: string;
  missedCell: string;
  overshotCell: string;
  telemetryHeading: string;
  legendSpeed: string;
  legendLimit: string;
  telemetryEmpty: string;
  driveAgainBtn: string;
  // 3D Signage
  elevationUnit3D: string;
  whistleBoardLetter: 'S' | 'P';
  // Localized stations & scenarios
  stations: Record<string, StationCopy>;
  scenarios: Record<string, ScenarioCopy>;
}

const FR: Translations = {
  pageTitle: 'AlpenLine — Simulateur Ferroviaire 3D (Alpes & Shinkansen Japon)',
  brandSub: 'CORRIDOR ALPIN · SIMULATEUR FERROVIAIRE 11,2 KM',
  brandSubJapan: 'CORRIDOR TOKAIDO–FUJI · SHINKANSEN 24,0 KM · 320 KM/H',
  brandSpec1: 'Re 460 / IC-81 · 6,4 MW',
  brandSpec2: '222 t · Physique 120 Hz',
  brandSpec3: 'ETCS · Frein Westinghouse',
  brandSpecJapan2: 'Ligne Grande Vitesse · 24 km',
  brandSpecJapan3: 'ATC-NS · Frein Régénératif EMU',
  regionAlpsTab: 'ALPES · IC-81',
  regionAlpsSub: '11,2 km · 160 km/h',
  regionJapanTab: 'JAPON · SHINKANSEN',
  regionJapanSub: '24 km · 6 rames · 320 km/h',
  selectTrainHeading: 'CHOISIR UNE RAME SHINKANSEN (6 MODÈLES)',
  selectTrainHint: 'Aperçu 3D en direct · Physique réaliste',
  selectService: 'CHOISIR UN SERVICE',
  selectHint: 'Sélectionnez une mission · Tactile Mobile & Clavier',
  adhesionLabel: 'Adhérence μ =',
  departService: 'PRENDRE LE SERVICE',
  touchHintTitle: 'Tactile :',
  touchHintBody: 'Levier gauche Traction/Dyn · Levier droit Frein Air · Glissez le ciel pour regarder',
  keysHintTitle: 'Clavier :',
  keysHintBody: 'W/S Traction · A/D Frein · Espace Sifflet · O Portes · X Sable · F KVB · V Cam',

  nextStop: 'PROCHAIN ARRÊT',
  camLabel: 'CAM',
  lightsLabel: 'FEUX',
  wipersLabel: 'ESS.',
  soundOn: 'SON',
  soundMuted: 'MUET',
  menuBtn: 'MENU',
  camModes: {
    cab: 'CAB',
    chase: 'SUIVI',
    drone: 'DRONE',
    nose: 'NEZ',
  },
  lightModes: ['OFF', 'CODE', 'FORT'],
  wiperOn: 'ON',
  wiperOff: 'OFF',

  tractionLabel: 'TRACTION',
  gradeLabel: 'PENTE',
  signalLabel: 'SIGNAL',
  bpLabel: 'CG',
  bcLabel: 'CF',
  slipBadge: 'PATIN.',
  emrgBadge: 'FU',
  doorLockBadge: 'PORTE',
  endLabel: 'FIN',
  profileTitle: 'Profil altimétrique, ouvrages et signaux sur 2,2 km',
  profileTitleJapan: 'Profil grande vitesse Tokaido–Fuji sur 4,6 km',

  powerTitle: 'TRAC / DYN',
  coastLabel: 'LIBRE',
  coastBtn: 'LIBRE [0]',
  airBrakeTitle: 'FREIN AIR',
  releaseLabel: 'DESS.',
  releaseBtn: 'DESSERRER',
  emrgShort: 'FU',
  hornBtn: 'SIFFLET',
  hornSub: 'MAINT.',
  doorsBtn: 'PORTES',
  doorStates: {
    closed: 'FERM.',
    opening: 'OUVR.',
    open: 'OUV.',
    closing: 'FERM...',
  },
  sandBtn: 'SABLE',
  emrgBtn: 'URG.',
  emrgReset: 'RÉARM.',
  emrgStop: 'ARRÊT',

  awsTag: 'KVB / ATC',
  awsTapSuffix: 'TOUCHEZ / [F]',
  awsDangerAhead: 'SIGNAL FERMÉ À L’AVANT',
  awsCautionAhead: 'AVERTISSEMENT — ACQUITTER',
  boardingTapDoors: (st) => `À QUAI : ${st} · OUVREZ LES PORTES`,
  boardingCompleteBanner: 'EMBARQUEMENT TERMINÉ · FERMEZ LES PORTES',
  boardingProgress: (pct) => `EMBARQUEMENT VOYAGEURS · ${pct} %`,

  evDepart: (st) => `Départ de ${st} · Desserrez le frein et montez la traction`,
  evAwsAck: 'Avertissement signal acquitté',
  evSignalCleared: (sig) => `Signal ${sig} passé à VOIE LIBRE`,
  evSpad: 'FRANCHISSEMENT CARRÉ ! Freinage d’urgence déclenché',
  evAwsMissed: 'Vigilance KVB/ATC manquée — Freinage d’urgence automatique !',
  evWhistleAck: 'Pancarte Siffler respectée (+25 pts)',
  evRoughJerk: 'Freinage brusque — Assouplissez la commande',
  evMissedStation: (st) => `Arrêt manqué : ${st} !`,
  evBufferCollision: 'HEURT HEURTOIR — Arrêt d’urgence',
  evStopPinpoint: 'ARRÊT AU MILLIMÈTRE !',
  evStopGood: 'Bel arrêt',
  evStopAcceptable: 'Arrêt correct',
  evTerminusArrived: (q, err) => `${q} (±${err} m) · Ouvrez les portes pour clore le service`,
  evStationArrived: (q, st, err) => `${q} à ${st} (±${err} m) · Ouvrez les PORTES`,
  evServiceComplete: (st) => `Service terminé à ${st} !`,
  evBoardingDone: (st) => `Embarquement fini à ${st} · Fermez les PORTES et partez`,
  evNextStop: (st, km) => `Prochain arrêt : ${st} (${km} km)`,
  evStopBeforeDoors: 'Marquez l’arrêt complet avant d’ouvrir les portes',

  pauseKicker: 'SIMULATION EN PAUSE',
  pauseTitle: 'Pupitre & Paramètres',
  resumeBtn: 'REPRENDRE',
  resumeDriveBtn: 'REPRENDRE LA CONDUITE',
  restartBtn: 'RECOMMENCER',
  timetableMenuBtn: 'TABLEAU DE SERVICE',
  languageLabel: 'Langue / Language',
  qualityLabel: 'Qualité graphique (DPR mobile adaptatif)',
  qualityHigh: 'ÉLEVÉE',
  qualityMedium: 'MOYENNE',
  qualityEco: 'ÉCO 60 FPS',
  volumeLabel: 'Volume audio principal',
  manualTitle: 'Mémo du conducteur (Alpes & Shinkansen)',
  manualItems: [
    '<strong>Frein pneumatique Westinghouse :</strong> La pression des cylindres (<code>CF</code>) répond avec un délai à la conduite générale (<code>CG</code>) — anticipez vos freinages 350 à 500 m avant les gares (et 1,5 à 2 km à 320 km/h en Shinkansen).',
    '<strong>Frein rhéostatique / récupératif :</strong> Tirez le levier gauche sous 0 (<code>D1–D3</code>) pour ralentir avec douceur et récupérer de l’énergie.',
    '<strong>Patinage & Sablage :</strong> Sous la pluie ou la neige, réduisez la traction si <code>PATIN.</code> clignote et maintenez <code>SABLE</code> (<code>X</code>) pour retrouver l’adhérence.',
    '<strong>Signalisation & Sifflet :</strong> Acquittez les avertissements jaunes/rouges (<code>F</code> ou touchez la bannière) et actionnez le sifflet aux pancartes <code>S</code>.',
    '<strong>Arrêts en gare :</strong> Immobilisez la tête du train près du repère bleu <code>H</code>, ouvrez les <code>PORTES</code> (<code>O</code>), puis refermez-les pour libérer la traction.',
  ],

  debriefTerminatedKicker: 'SERVICE INTERROMPU · HEURT HEURTOIR',
  debriefCompleteKicker: 'SERVICE TERMINÉ · RAPPORT DE TÉLÉMÉTRIE',
  debriefSub: (err, kwh) => `Précision moyenne : ±${err} m · Énergie nette : ${kwh} kWh`,
  newBestBadge: 'RECORD',
  scorePunctuality: 'Ponctualité',
  scorePrecision: 'Précision d’arrêt',
  scoreDiscipline: 'Respect vitesses',
  scoreComfort: 'Confort voyageurs',
  scoreSafety: 'Signalisation & Sûreté',
  thStation: 'Gare',
  thDelta: 'Écart',
  thStopAcc: 'Précision',
  missedCell: 'MANQUÉ',
  overshotCell: 'DÉPASSÉ',
  telemetryHeading: 'TÉLÉMÉTRIE VITESSE / DISTANCE',
  legendSpeed: 'Vitesse train',
  legendLimit: 'Limite ligne',
  telemetryEmpty: 'Distance parcourue insuffisante pour le graphe.',
  driveAgainBtn: 'REFAIRE CE SERVICE',

  elevationUnit3D: 'm d’alt.',
  whistleBoardLetter: 'S',

  stations: {
    thalbach: { name: 'Val-de-Thal', subtitle: 'Terminus de vallée · 420 m' },
    flussbrucke: { name: 'Pont-du-Torrent', subtitle: 'Bourg fluvial · 442 m' },
    felswand: { name: 'Rochefalaise', subtitle: 'Halte en falaise · 500 m' },
    gletscherpass: { name: 'Col-du-Glacier', subtitle: 'Sommet alpin · 554 m' },
    seeblick: { name: 'Rive-du-Lac', subtitle: 'Terminus lacustre · 458 m' },
    shin_yokohama: { name: 'Shin-Yokohama', subtitle: 'Hub Shinkansen · 新横浜' },
    odawara: { name: 'Odawara', subtitle: 'Baie de Sagami · 小田原' },
    shin_fuji: { name: 'Shin-Fuji', subtitle: 'Vue Mont Fuji · 新富士' },
    shizuoka: { name: 'Shizuoka', subtitle: 'Terminus Tokaido · 静岡' },
  },
  scenarios: {
    morning_express: {
      title: 'Express Matinal IC-81',
      subtitle: 'Aube dorée · Rails secs',
      description:
        'Parcours alpin complet de 11,1 km de Val-de-Thal jusqu’au lac, via le grand viaduc en pierre et le tunnel sommital.',
      difficulty: 'Standard',
      durationLabel: '9 min · 5 arrêts',
    },
    alpine_storm: {
      title: 'Orage Alpin',
      subtitle: 'Forte pluie · Rails glissants',
      description:
        'Adhérence réduite dans la rampe à +2,8 % du viaduc. Activez les essuie-glaces, gérez le patinage et utilisez le sable.',
      difficulty: 'Difficile',
      durationLabel: '10 min · Pluie',
    },
    night_mail: {
      title: 'Express de Nuit',
      subtitle: 'Nuit étoilée · Pleins phares',
      description:
        'Conduite aux signaux lumineux et au pupitre ETCS à travers les vallées alpines nocturnes et le tunnel du glacier.',
      difficulty: 'Difficile',
      durationLabel: '7 min · Nuit',
    },
    winter_summit: {
      title: 'Descente Hivernale',
      subtitle: 'Neige · Pente raide -2,6 %',
      description:
        'Départ au Col-du-Glacier sous la neige : maîtrisez le freinage combiné électrique + air sur rails glacés vers Rive-du-Lac.',
      difficulty: 'Expert',
      durationLabel: '4 min · Neige',
    },
    japan_sakura: {
      title: 'Sakura Fuji Express',
      subtitle: 'Printemps · Mont Fuji · 320 km/h',
      description:
        'Parcours Tokaido–Fuji complet de 23,7 km entre cerisiers en fleurs, baie de Sagami, tunnel d’Hakone et Mont Fuji jusqu’à Shizuoka.',
      difficulty: 'Standard',
      durationLabel: '8 min · 320 km/h',
    },
    japan_typhoon: {
      title: 'Mousson du Pacifique',
      subtitle: 'Forte pluie · Viaduc LGV',
      description:
        'Tenez l’horaire à plus de 280 km/h sous la pluie battante le long du Pacifique et anticipez les longues distances de freinage.',
      difficulty: 'Difficile',
      durationLabel: '8 min · Pluie',
    },
    japan_night: {
      title: 'Dernier Nozomi de Nuit',
      subtitle: 'Nuit étoilée · Tunnel d’Hakone',
      description:
        'Départ d’Odawara sous les étoiles, traversée à haute vitesse du tunnel de 2,1 km et arrêts millimétrés à Shin-Fuji et Shizuoka.',
      difficulty: 'Difficile',
      durationLabel: '5 min · Nuit',
    },
    japan_winter: {
      title: 'Sprint Hivernal du Fuji',
      subtitle: 'Neige · Pont Fujikawa',
      description:
        'Sprint hivernal depuis Shin-Fuji face au Mont Fuji enneigé jusqu’à Shizuoka sur rails glissants avec freinage régénératif.',
      difficulty: 'Expert',
      durationLabel: '3 min · Neige',
    },
  },
};

const EN: Translations = {
  pageTitle: 'AlpenLine — 3D Rail Simulator (Alps & Japan Shinkansen)',
  brandSub: 'GOTTHARD – SEEBLICK CORRIDOR · 11.2 KM ALPINE RAIL SIMULATOR',
  brandSubJapan: 'TOKAIDO–FUJI CORRIDOR · 24.0 KM SHINKANSEN · 320 KM/H',
  brandSpec1: 'Re 460 / IC-81 · 6.4 MW',
  brandSpec2: '222 t · 120 Hz Physics',
  brandSpec3: 'ETCS · Westinghouse Air',
  brandSpecJapan2: 'High-Speed Corridor · 24 km',
  brandSpecJapan3: 'ATC-NS · EMU Regen Brake',
  regionAlpsTab: 'ALPS · IC-81',
  regionAlpsSub: '11.2 km · 160 km/h',
  regionJapanTab: 'JAPAN · SHINKANSEN',
  regionJapanSub: '24 km · 6 trains · 320 km/h',
  selectTrainHeading: 'SELECT SHINKANSEN TRAINSET (6 MODELS)',
  selectTrainHint: 'Live 3D preview · Authentic EMU physics',
  selectService: 'SELECT SERVICE',
  selectHint: 'Tap a timetable run · Mobile Touch & Desktop Ready',
  adhesionLabel: 'Adhesion μ =',
  departService: 'DEPART SERVICE',
  touchHintTitle: 'Touch:',
  touchHintBody: 'Left rail Power/Dyn · Right rail Air Brake · Drag sky to look',
  keysHintTitle: 'Keys:',
  keysHintBody: 'W/S Power · A/D Brake · Space Horn · O Doors · X Sand · F AWS · V Cam',

  nextStop: 'NEXT STOP',
  camLabel: 'CAM',
  lightsLabel: 'LGT',
  wipersLabel: 'WPR',
  soundOn: 'SND',
  soundMuted: 'MUTE',
  menuBtn: 'MENU',
  camModes: {
    cab: 'CAB',
    chase: 'CHASE',
    drone: 'DRONE',
    nose: 'NOSE',
  },
  lightModes: ['OFF', 'DIM', 'HI'],
  wiperOn: 'ON',
  wiperOff: 'OFF',

  tractionLabel: 'TRACTION',
  gradeLabel: 'GRADE',
  signalLabel: 'SIGNAL',
  bpLabel: 'BP',
  bcLabel: 'BC',
  slipBadge: 'SLIP',
  emrgBadge: 'EMRG',
  doorLockBadge: 'DOOR',
  endLabel: 'END',
  profileTitle: '2.2 km Track Elevation, Structures & Speed Profile',
  profileTitleJapan: '4.6 km High-Speed Tokaido–Fuji Track Profile',

  powerTitle: 'PWR / DYN',
  coastLabel: 'COAST',
  coastBtn: 'COAST [0]',
  airBrakeTitle: 'AIR BRAKE',
  releaseLabel: 'REL',
  releaseBtn: 'RELEASE',
  emrgShort: 'EMRG',
  hornBtn: 'HORN',
  hornSub: 'HOLD',
  doorsBtn: 'DOORS',
  doorStates: {
    closed: 'CLOSED',
    opening: 'OPENING',
    open: 'OPEN',
    closing: 'CLOSING',
  },
  sandBtn: 'SAND',
  emrgBtn: 'EMRG',
  emrgReset: 'RESET',
  emrgStop: 'STOP',

  awsTag: 'AWS / ATC',
  awsTapSuffix: 'TAP / [F]',
  awsDangerAhead: 'DANGER SIGNAL AHEAD',
  awsCautionAhead: 'CAUTION ASPECT — ACKNOWLEDGE',
  boardingTapDoors: (st) => `AT ${st} · TAP DOORS TO BOARD`,
  boardingCompleteBanner: 'BOARDING COMPLETE · CLOSE DOORS & DEPART',
  boardingProgress: (pct) => `BOARDING PASSENGERS · ${pct}%`,

  evDepart: (st) => `Depart ${st} · Release brakes & advance power`,
  evAwsAck: 'AWS / ATC Acknowledged',
  evSignalCleared: (sig) => `Signal ${sig} cleared to GREEN`,
  evSpad: 'SPAD — Passed Red Signal! Emergency Brake Applied',
  evAwsMissed: 'AWS/ATC Missed — Automatic Emergency Brake Intervention!',
  evWhistleAck: 'Whistle Board Acknowledged (+25 pts)',
  evRoughJerk: 'Rough Braking / Jerk — Smooth out handle inputs',
  evMissedStation: (st) => `Missed Station: ${st}!`,
  evBufferCollision: 'BUFFER COLLISION — Emergency Halt',
  evStopPinpoint: 'PINPOINT STOP!',
  evStopGood: 'Good Stop',
  evStopAcceptable: 'Acceptable Stop',
  evTerminusArrived: (q, err) => `${q} (±${err} m) · Open doors to complete service`,
  evStationArrived: (q, st, err) => `${q} at ${st} (±${err} m) · Open DOORS`,
  evServiceComplete: (st) => `Service Complete at ${st}!`,
  evBoardingDone: (st) => `Boarding complete at ${st} · Close DOORS & depart`,
  evNextStop: (st, km) => `Next stop: ${st} (${km} km)`,
  evStopBeforeDoors: 'Come to a full stop before opening doors',

  pauseKicker: 'SIMULATION PAUSED',
  pauseTitle: 'Driver Console & Settings',
  resumeBtn: 'RESUME',
  resumeDriveBtn: 'RESUME DRIVE',
  restartBtn: 'RESTART SERVICE',
  timetableMenuBtn: 'TIMETABLE MENU',
  languageLabel: 'Language / Langue',
  qualityLabel: 'Graphics Quality (Adaptive Mobile DPR)',
  qualityHigh: 'HIGH',
  qualityMedium: 'MEDIUM',
  qualityEco: 'ECO 60FPS',
  volumeLabel: 'Master Audio Volume',
  manualTitle: 'Driver Quick Reference (Alps & Shinkansen)',
  manualItems: [
    '<strong>Westinghouse Air Brake:</strong> Brake Cylinder pressure (<code>BC</code>) lags behind Brake Pipe (<code>BP</code>) — start braking 350–500 m before Alpine stops, and 1.5–2.0 km ahead at 320 km/h on Shinkansen.',
    '<strong>Dynamic Regen Brake:</strong> Pull the left lever below 0 (<code>D1–D3</code>) to smoothly decelerate and recover kWh.',
    '<strong>Wheelslip & Sand:</strong> In Rain or Snow, ease power if <code>SLIP</code> flashes and hold <code>SAND</code> (<code>X</code>) for instant grip.',
    '<strong>AWS / ATC & Whistles:</strong> Acknowledge amber/red warnings (<code>F</code> or tap banner) and sound the Horn at <code>P</code> boards.',
    '<strong>Stations:</strong> Stop near the blue <code>H</code> marker, tap <code>DOORS</code> (<code>O</code>) to board, then close doors to release traction lock.',
  ],

  debriefTerminatedKicker: 'SERVICE TERMINATED · BUFFER IMPACT',
  debriefCompleteKicker: 'SERVICE COMPLETE · TELEMETRY REPORT',
  debriefSub: (err, kwh) => `Avg Stop Accuracy: ±${err} m · Net Traction Energy: ${kwh} kWh`,
  newBestBadge: 'NEW BEST',
  scorePunctuality: 'Punctuality',
  scorePrecision: 'Stop Precision',
  scoreDiscipline: 'Speed Discipline',
  scoreComfort: 'Passenger Comfort',
  scoreSafety: 'Signaling & Safety',
  thStation: 'Station',
  thDelta: 'Delta',
  thStopAcc: 'Stop Acc.',
  missedCell: 'MISSED',
  overshotCell: 'OVERSHOT',
  telemetryHeading: 'SPEED vs. DISTANCE TELEMETRY',
  legendSpeed: 'Train Speed',
  legendLimit: 'Line Limit',
  telemetryEmpty: 'Insufficient telemetry distance recorded.',
  driveAgainBtn: 'DRIVE AGAIN',

  elevationUnit3D: 'm ü. M.',
  whistleBoardLetter: 'P',

  stations: {
    thalbach: { name: 'Thalbach Hbf', subtitle: 'Valley Terminus · 420 m' },
    flussbrucke: { name: 'Flussbrücke', subtitle: 'Riverside Town · 442 m' },
    felswand: { name: 'Felswand', subtitle: 'Cliffside Halt · 500 m' },
    gletscherpass: { name: 'Gletscherpass', subtitle: 'Alpine Summit · 554 m' },
    seeblick: { name: 'Seeblick Terminus', subtitle: 'Lakefront Terminal · 458 m' },
    shin_yokohama: { name: 'Shin-Yokohama', subtitle: 'Shinkansen Hub · 新横浜' },
    odawara: { name: 'Odawara', subtitle: 'Sagami Bay · 小田原' },
    shin_fuji: { name: 'Shin-Fuji', subtitle: 'Mount Fuji Vista · 新富士' },
    shizuoka: { name: 'Shizuoka', subtitle: 'Tokaido Terminus · 静岡' },
  },
  scenarios: {
    morning_express: {
      title: 'Morning Express IC-81',
      subtitle: 'Golden Sunrise · Dry Rails',
      description:
        'Full 11.1 km Alpine run from Thalbach Hbf across the Landwasser Viaduct and Summit Tunnel down to Seeblick Lake.',
      difficulty: 'Standard',
      durationLabel: '9 min · 5 stops',
    },
    alpine_storm: {
      title: 'Alpine Storm',
      subtitle: 'Heavy Rain · Low Adhesion',
      description:
        'Slippery wet rails on the +2.8% viaduct ascent. Use your wipers, watch for wheelslip, and deploy sand on the climbs.',
      difficulty: 'Challenging',
      durationLabel: '10 min · Rain',
    },
    night_mail: {
      title: 'Night Express',
      subtitle: 'Starlit Dusk · Twin High-Beams',
      description:
        'Drive strictly by glowing trackside signals and ETCS cab telemetry through the dark Alpine valleys and summit bore.',
      difficulty: 'Challenging',
      durationLabel: '7 min · Night',
    },
    winter_summit: {
      title: 'Winter Descent',
      subtitle: 'Snowfall · Steep -2.6% Grade',
      description:
        'Start high at Gletscherpass in active snowfall and master dynamic + air braking down the icy Alpine descent to Seeblick.',
      difficulty: 'Expert',
      durationLabel: '4 min · Snow',
    },
    japan_sakura: {
      title: 'Sakura Fuji Express',
      subtitle: 'Spring Sunrise · Mount Fuji · 320 km/h',
      description:
        'Full 23.7 km Tokaido–Fuji Shinkansen run from Shin-Yokohama past Sagami Bay, Hakone Tunnel, and Mount Fuji to Shizuoka.',
      difficulty: 'Standard',
      durationLabel: '8 min · 320 km/h',
    },
    japan_typhoon: {
      title: 'Pacific Monsoon Run',
      subtitle: 'Heavy Rain · High-Speed Viaduct',
      description:
        'Hold 280+ km/h schedule through torrential Pacific rain along the elevated viaduct and manage extended braking distances.',
      difficulty: 'Challenging',
      durationLabel: '8 min · Rain',
    },
    japan_night: {
      title: 'Last Nozomi Night',
      subtitle: 'Starlit Tokyo–Shizuoka · ATC',
      description:
        'Depart Odawara under the stars, blast through the 2.1 km Hakone Tunnel, and nail pinpoint station stops at Shin-Fuji & Shizuoka.',
      difficulty: 'Challenging',
      durationLabel: '5 min · Night',
    },
    japan_winter: {
      title: 'Snowy Mount Fuji Sprint',
      subtitle: 'Winter Snow · Fujikawa Bridge',
      description:
        'High-speed winter sprint from Shin-Fuji across the Fujikawa Bridge to Shizuoka in falling snow with reduced rail adhesion.',
      difficulty: 'Expert',
      durationLabel: '3 min · Snow',
    },
  },
};

const DICT: Record<Lang, Translations> = { fr: FR, en: EN };

let currentLang: Lang = 'fr';

export function getLang(): Lang {
  return currentLang;
}

export function setLang(lang: Lang): void {
  currentLang = lang;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
    document.title = DICT[lang].pageTitle;
  }
}

export function t(): Translations {
  return DICT[currentLang];
}

export function getStationName(station: StationDef): string {
  return DICT[currentLang].stations[station.id]?.name ?? station.name;
}

export function getScenarioCopy(scenario: ScenarioDef): ScenarioCopy {
  return (
    DICT[currentLang].scenarios[scenario.id] ?? {
      title: scenario.title,
      subtitle: scenario.subtitle,
      description: scenario.description,
      difficulty: scenario.difficulty,
      durationLabel: scenario.durationLabel,
    }
  );
}
