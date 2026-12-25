export interface RngStep {
  value: number;
  nextState: number;
}

/**
 * Mulberry32 deterministic PRNG step.
 * Pure function so RNG state can live cleanly inside GameState.
 */
export function nextRandom(state: number): RngStep {
  const nextState = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(nextState ^ (nextState >>> 15), 1 | nextState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}

export function normalizeSeedCode(input?: string | number | null): string {
  if (input === undefined || input === null) {
    return getDailySeedCode();
  }
  const digits = String(input).replace(/\D/g, '');
  if (!digits) {
    return getDailySeedCode();
  }
  const num = Number.parseInt(digits.slice(-4), 10) % 10000;
  return String(num).padStart(4, '0');
}

export function seedCodeToInt(seedCode: string, packId = ''): number {
  let hash = 2166136261;
  const raw = `${seedCode}:${packId}`;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function getDailySeedCode(date = new Date()): string {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const mixed = ((y * 10000 + m * 100 + d) * 2654435761) >>> 0;
  return String(mixed % 10000).padStart(4, '0');
}

export function generateRandomSeedCode(): string {
  const n = Math.floor(Math.random() * 9000) + 1000;
  return String(n);
}

export function pickWeighted<T>(
  items: T[],
  getWeight: (item: T) => number,
  rngState: number
): { item: T; nextState: number } {
  const total = items.reduce((sum, item) => sum + Math.max(0.01, getWeight(item)), 0);
  const step = nextRandom(rngState);
  let target = step.value * total;
  for (const item of items) {
    target -= Math.max(0.01, getWeight(item));
    if (target <= 0) {
      return { item, nextState: step.nextState };
    }
  }
  return { item: items[items.length - 1], nextState: step.nextState };
}
