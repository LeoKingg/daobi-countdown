import type { EndingKey, GameState } from '../data/types';

const RUN_STORAGE_KEY = 'daobi_v3_active_run';
const PROFILE_STORAGE_KEY = 'daobi_v3_profile';

export interface PlayerProfile {
  unlockedEndings: EndingKey[];
  unlockedAchievements: string[];
  bestCashYuan: number;
  bestDays: number;
  totalRuns: number;
}

const DEFAULT_PROFILE: PlayerProfile = {
  unlockedEndings: [],
  unlockedAchievements: [],
  bestCashYuan: 0,
  bestDays: 0,
  totalRuns: 0,
};

export function loadActiveRun(): GameState | null {
  try {
    const raw = window.localStorage.getItem(RUN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GameState;
    if (
      !parsed ||
      typeof parsed.day !== 'number' ||
      typeof parsed.packId !== 'string' ||
      parsed.endingKey
    ) {
      return null;
    }
    // 补全旧存档字段兜底
    return {
      ...parsed,
      rage: typeof parsed.rage === 'number' ? parsed.rage : 1,
      rageMax: typeof parsed.rageMax === 'number' ? parsed.rageMax : 3,
      streak: typeof parsed.streak === 'number' ? parsed.streak : 0,
      allInLeft: typeof parsed.allInLeft === 'number' ? parsed.allInLeft : 2,
      allInArmed: Boolean(parsed.allInArmed),
    };
  } catch {
    return null;
  }
}

export function saveActiveRun(state: GameState | null): void {
  try {
    if (!state || state.endingKey) {
      window.localStorage.removeItem(RUN_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(RUN_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // 忽略无痕模式或存储空间已满异常
  }
}

export function loadPlayerProfile(): PlayerProfile {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROFILE, unlockedEndings: [], unlockedAchievements: [] };
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    return {
      unlockedEndings: Array.isArray(parsed.unlockedEndings) ? parsed.unlockedEndings : [],
      unlockedAchievements: Array.isArray(parsed.unlockedAchievements)
        ? parsed.unlockedAchievements
        : [],
      bestCashYuan: typeof parsed.bestCashYuan === 'number' ? parsed.bestCashYuan : 0,
      bestDays: typeof parsed.bestDays === 'number' ? parsed.bestDays : 0,
      totalRuns: typeof parsed.totalRuns === 'number' ? parsed.totalRuns : 0,
    };
  } catch {
    return { ...DEFAULT_PROFILE, unlockedEndings: [], unlockedAchievements: [] };
  }
}

export function saveUnlockedAchievements(newIds: string[]): PlayerProfile {
  const prev = loadPlayerProfile();
  if (newIds.length === 0) return prev;
  const merged = Array.from(new Set([...prev.unlockedAchievements, ...newIds]));
  const next: PlayerProfile = { ...prev, unlockedAchievements: merged };
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function recordRunCompletion(
  endingKey: EndingKey,
  daysSurvived: number,
  finalCashYuan: number
): { profile: PlayerProfile; isNewEnding: boolean } {
  const prev = loadPlayerProfile();
  const isNewEnding = !prev.unlockedEndings.includes(endingKey);
  const next: PlayerProfile = {
    unlockedEndings: isNewEnding
      ? [...prev.unlockedEndings, endingKey]
      : prev.unlockedEndings,
    unlockedAchievements: prev.unlockedAchievements,
    bestCashYuan: Math.max(prev.bestCashYuan, finalCashYuan),
    bestDays: Math.max(prev.bestDays, daysSurvived),
    totalRuns: prev.totalRuns + 1,
  };
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return { profile: next, isNewEnding };
}
