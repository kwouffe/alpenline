import type { QualityPreset, RegionId, RunScoreSummary, TrainModelId } from '../types.ts';
import type { Lang } from '../i18n.ts';

export interface SavedScenarioBest {
  bestScore: number;
  bestGrade: RunScoreSummary['grade'];
  completedCount: number;
}

export interface UserPreferences {
  lang: Lang;
  quality: QualityPreset;
  volume: number;
  muted: boolean;
  showTips: boolean;
  region: RegionId;
  shinkansenId: TrainModelId;
}

const STORAGE_KEY = 'alpenline_save_v1';

interface PersistedData {
  bests: Record<string, SavedScenarioBest>;
  prefs: UserPreferences;
}

const DEFAULT_PREFS: UserPreferences = {
  lang: 'fr',
  quality: 'high',
  volume: 0.72,
  muted: false,
  showTips: true,
  region: 'alpine',
  shinkansenId: 'shinkansen_n700s',
};

function loadRaw(): PersistedData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { bests: {}, prefs: { ...DEFAULT_PREFS } };
    const parsed = JSON.parse(raw) as Partial<PersistedData>;
    return {
      bests: parsed.bests ?? {},
      prefs: { ...DEFAULT_PREFS, ...(parsed.prefs ?? {}) },
    };
  } catch {
    return { bests: {}, prefs: { ...DEFAULT_PREFS } };
  }
}

function saveRaw(data: PersistedData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors in restricted/private browsers
  }
}

export function getScenarioBest(scenarioId: string): SavedScenarioBest | null {
  return loadRaw().bests[scenarioId] ?? null;
}

export function getAllScenarioBests(): Record<string, SavedScenarioBest> {
  return loadRaw().bests;
}

export function recordScenarioRun(scenarioId: string, summary: RunScoreSummary): boolean {
  const data = loadRaw();
  const prev = data.bests[scenarioId];
  const isNewBest = !prev || summary.totalScore > prev.bestScore;
  data.bests[scenarioId] = {
    bestScore: isNewBest ? summary.totalScore : prev.bestScore,
    bestGrade: isNewBest ? summary.grade : prev.bestGrade,
    completedCount: (prev?.completedCount ?? 0) + 1,
  };
  saveRaw(data);
  return isNewBest;
}

export function loadPreferences(): UserPreferences {
  return loadRaw().prefs;
}

export function savePreferences(partial: Partial<UserPreferences>): UserPreferences {
  const data = loadRaw();
  data.prefs = { ...data.prefs, ...partial };
  saveRaw(data);
  return data.prefs;
}
