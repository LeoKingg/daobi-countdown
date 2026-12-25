import { AUGMENT_POOL, getAugmentById } from '../data/augments';
import type {
  AugmentDef,
  AugmentOffer,
  EndingKey,
  GameEvent,
  GameState,
  RunSummary,
  ShopPack,
  StatKey,
  StatMap,
  TimelineEntry,
  WeatherType,
} from '../data/types';
import {
  nextRandom,
  normalizeSeedCode,
  pickWeighted,
  seedCodeToInt,
} from '@dy/shared-rng';

export const STAT_KEYS: StatKey[] = ['cash', 'rep', 'hygiene', 'sanity'];

export const STAT_META: Record<
  StatKey,
  { label: string; short: string; icon: string; color: string }
> = {
  cash: { label: '资金', short: '资金', icon: '¥', color: '#EAB308' },
  rep: { label: '口碑', short: '口碑', icon: '★', color: '#F97316' },
  hygiene: { label: '卫生', short: '卫生', icon: '✦', color: '#10B981' },
  sanity: { label: '精神', short: '心态', icon: '⚡', color: '#8B5CF6' },
};

const WEATHER_CYCLE: WeatherType[] = ['sunny', 'hot', 'rain', 'night'];
export const AUGMENT_DAYS = [1, 7, 14, 21];

function createAugmentOffer(
  day: number,
  owned: string[],
  exclude: string[],
  rngState: number
): { offer: AugmentOffer; nextState: number } {
  let state = rngState;
  // Roll a tier mix weighted like Hextech ARAM: higher days get more Gold/Prismatic!
  const tierRoll = nextRandom(state);
  state = tierRoll.nextState;
  const preferredTiers: Array<'prismatic' | 'gold' | 'silver'> =
    day >= 14
      ? tierRoll.value < 0.55
        ? ['prismatic', 'gold', 'prismatic']
        : ['gold', 'prismatic', 'gold']
      : tierRoll.value < 0.38
        ? ['prismatic', 'gold', 'silver']
        : tierRoll.value < 0.78
          ? ['gold', 'silver', 'gold']
          : ['silver', 'gold', 'prismatic'];

  const picked: string[] = [];
  for (const tier of preferredTiers) {
    const candidates = AUGMENT_POOL.filter(
      (a) =>
        a.tier === tier &&
        !owned.includes(a.id) &&
        !exclude.includes(a.id) &&
        !picked.includes(a.id)
    );
    const fallback = AUGMENT_POOL.filter(
      (a) => !owned.includes(a.id) && !picked.includes(a.id)
    );
    const pool = candidates.length > 0 ? candidates : fallback;
    if (pool.length === 0) break;
    const step = nextRandom(state);
    state = step.nextState;
    const chosen = pool[Math.floor(step.value * pool.length)];
    picked.push(chosen.id);
  }

  return {
    offer: { day, choices: picked, rerollsLeft: 1 },
    nextState: state,
  };
}

export function getPendingAugmentOffer(state: GameState): AugmentOffer | null {
  return state.pendingAugmentOffer;
}

export function rerollAugmentOffer(state: GameState): GameState {
  const offer = state.pendingAugmentOffer;
  if (!offer || offer.rerollsLeft <= 0) return state;
  const { offer: nextOffer, nextState } = createAugmentOffer(
    offer.day,
    state.augments,
    offer.choices,
    state.rngState
  );
  return {
    ...state,
    rngState: nextState,
    pendingAugmentOffer: {
      ...nextOffer,
      rerollsLeft: offer.rerollsLeft - 1,
    },
  };
}

export function selectAugment(state: GameState, augmentId: string): GameState {
  const offer = state.pendingAugmentOffer;
  if (!offer || !offer.choices.includes(augmentId)) return state;
  const aug = getAugmentById(augmentId);
  if (!aug) return state;

  const stats: StatMap = { ...state.stats };
  let flipsLeft = state.flipsLeft;
  let revivesLeft = state.revivesLeft;

  if (augmentId === 'hex_leverage') {
    stats.cash = clampStat(stats.cash + 25);
  } else if (augmentId === 'hex_startup_grant') {
    stats.cash = clampStat(stats.cash + 10);
  } else if (augmentId === 'hex_clean_freak') {
    stats.hygiene = clampStat(stats.hygiene + 18);
  } else if (augmentId === 'hex_word_of_mouth') {
    stats.rep = clampStat(stats.rep + 10);
  } else if (augmentId === 'hex_flip_king') {
    flipsLeft += 2;
  } else if (augmentId === 'hex_extra_revive') {
    revivesLeft += 1;
  }

  return {
    ...state,
    stats,
    peakCash: Math.max(state.peakCash, stats.cash),
    flipsLeft,
    revivesLeft,
    augments: [...state.augments, augmentId],
    pendingAugmentOffer: null,
    timelineLog: [
      ...state.timelineLog,
      {
        day: state.day,
        title: `海克斯·${aug.name}`,
        outcomeTag: aug.tier === 'prismatic' ? '🌈彩色强化' : aug.tier === 'gold' ? '🟡金色强化' : '⚪银色强化',
        priority: aug.tier === 'prismatic' ? 38 : 26,
      },
    ],
  };
}

export interface CreateGameOptions {
  shopName?: string;
  seedCode?: string;
  goldenReceipt?: boolean;
}

export function clampStat(val: number): number {
  return Math.max(0, Math.min(100, Math.round(val)));
}

export function cashStatToYuan(cashStat: number): number {
  return Math.max(0, Math.round(cashStat * 1000));
}

/**
 * Dynamically injects active B2B sponsor name into branded event text
 * so a paying sponsor never collides with a fictional competing brand.
 */
function hydrateSponsorText(text: string, pack: ShopPack): string {
  if (!text.includes('{brand}')) return text;
  const fallback = pack.sceneType === 'bbq' ? '本地精酿啤酒厂' : '知名茶饮供应链';
  const name = pack.sponsor.enabled ? pack.sponsor.brandName : fallback;
  return text.replaceAll('{brand}', name);
}

export function getEventById(pack: ShopPack, id: string | null): GameEvent | null {
  if (!id) return null;
  const raw = pack.events.find((e) => e.id === id);
  if (!raw) return null;

  if (!pack.sponsor.enabled) {
    return {
      ...raw,
      role: hydrateSponsorText(raw.role, pack),
      title: hydrateSponsorText(raw.title, pack),
      body: hydrateSponsorText(raw.body, pack),
      left: {
        ...raw.left,
        label: hydrateSponsorText(raw.left.label, pack),
        resultText: hydrateSponsorText(raw.left.resultText, pack),
        headline: raw.left.headline ? hydrateSponsorText(raw.left.headline, pack) : undefined,
      },
      right: {
        ...raw.right,
        label: hydrateSponsorText(raw.right.label, pack),
        resultText: hydrateSponsorText(raw.right.resultText, pack),
        headline: raw.right.headline ? hydrateSponsorText(raw.right.headline, pack) : undefined,
      },
    };
  }

  return {
    ...raw,
    role: hydrateSponsorText(raw.role, pack),
    title: hydrateSponsorText(raw.title, pack),
    body: hydrateSponsorText(raw.body, pack),
    left: {
      ...raw.left,
      label: hydrateSponsorText(raw.left.label, pack),
      resultText: hydrateSponsorText(raw.left.resultText, pack),
      headline: raw.left.headline ? hydrateSponsorText(raw.left.headline, pack) : undefined,
    },
    right: {
      ...raw.right,
      label: hydrateSponsorText(raw.right.label, pack),
      resultText: hydrateSponsorText(raw.right.resultText, pack),
      headline: raw.right.headline ? hydrateSponsorText(raw.right.headline, pack) : undefined,
    },
  };
}

export function createInitialState(
  pack: ShopPack,
  options: CreateGameOptions = {}
): GameState {
  const seedCode = normalizeSeedCode(options.seedCode);
  const seed = seedCodeToInt(seedCode, pack.id);
  const nameStep = nextRandom(seed);
  const pickedName =
    options.shopName?.trim() ||
    pack.defaultNames[Math.floor(nameStep.value * pack.defaultNames.length)] ||
    pack.name;

  const baseState: GameState = {
    packId: pack.id,
    shopName: pickedName,
    seed,
    seedCode,
    rngState: nameStep.nextState,
    day: 1,
    stats: { ...pack.initialStats },
    initialCash: pack.initialStats.cash,
    peakCash: pack.initialStats.cash,
    flipsLeft: 1,
    flipsUsed: 0,
    flipRefillsUsed: 0,
    flipCooldownUntilDay: 0,
    revivesLeft: 1,
    revivedOnce: false,
    augments: [],
    pendingAugmentOffer: null,
    currentEventId: null,
    usedEventIds: [],
    seenBossIds: [],
    chainQueue: [],
    headlines: [],
    timelineLog: [],
    lastResolution: null,
    endingKey: null,
    weather: pack.sceneType === 'bbq' ? 'night' : 'sunny',
    turnCount: 0,
    goldenReceipt: Boolean(options.goldenReceipt),
  };

  const withEvent = drawNextEvent(baseState, pack);
  const { offer, nextState } = createAugmentOffer(1, [], [], withEvent.rngState);
  return {
    ...withEvent,
    rngState: nextState,
    pendingAugmentOffer: offer,
  };
}

export function evaluateEnding(state: GameState, pack: ShopPack): EndingKey | null {
  const { cash, rep, hygiene, sanity } = state.stats;

  // Bankruptcy & collapses take immediate priority
  if (cash <= 0) return 'cash_zero';
  if (hygiene <= 0) return 'hygiene_zero';
  if (sanity <= 0) return 'sanity_zero';
  if (rep <= 0) return 'rep_zero';

  // Cash max = IPO Victory; Rep/Sanity max = Hardcore Overheat Failures!
  if (cash >= 100) return 'cash_max';
  if (rep >= 100) return 'rep_max';
  if (sanity >= 100 && !state.augments.includes('hex_zen_immune')) return 'sanity_max';

  // Survived target days
  if (state.day > pack.targetDays) {
    return 'survived_30';
  }
  return null;
}

export function drawNextEvent(state: GameState, pack: ShopPack): GameState {
  if (state.endingKey) {
    return { ...state, currentEventId: null };
  }

  let rngState = state.rngState;
  const chainQueue = [...state.chainQueue];
  const seenBossIds = [...state.seenBossIds];
  let chosen: GameEvent | null = null;

  // 1. Boss Day every 5th day (5, 10, 15, 20, 25, 30)
  const isBossDay = state.day > 0 && state.day % 5 === 0;
  if (isBossDay) {
    const bossPool = pack.events.filter(
      (e) => e.boss && !e.chainOnly && (e.minDay ?? 1) <= state.day
    );
    const unseenBosses = bossPool.filter((e) => !seenBossIds.includes(e.id));
    const candidates = unseenBosses.length > 0 ? unseenBosses : bossPool;
    if (candidates.length > 0) {
      const picked = pickWeighted(candidates, (e) => e.weight ?? 1, rngState);
      chosen = picked.item;
      rngState = picked.nextState;
      if (!seenBossIds.includes(chosen.id)) {
        seenBossIds.push(chosen.id);
      }
    }
  }

  // 2. Due Chain Events take priority on non-boss days
  if (!chosen && chainQueue.length > 0) {
    const dueIdx = chainQueue.findIndex((item) => item.dueDay <= state.day);
    if (dueIdx >= 0) {
      const due = chainQueue[dueIdx];
      chainQueue.splice(dueIdx, 1);
      const found = getEventById(pack, due.eventId);
      if (found) {
        chosen = found;
      }
    }
  }

  // 3. Regular event pool — NEVER repeat an already-used event within a run unless pool exhausted
  if (!chosen) {
    const basePool = pack.events.filter(
      (e) => !e.boss && !e.chainOnly && (e.minDay ?? 1) <= state.day
    );
    const unseen = basePool.filter((e) => !state.usedEventIds.includes(e.id));
    const candidates = unseen.length > 0 ? unseen : basePool;
    const picked = pickWeighted(
      candidates,
      (e) => {
        let w = e.weight ?? 1;
        // Encourage hygiene-affecting cards early so hygiene never sits idle
        if (state.day <= 4 && (e.left.effects.hygiene || e.right.effects.hygiene)) {
          w *= 1.5;
        }
        if (state.stats.hygiene < 35 && (e.left.effects.hygiene || e.right.effects.hygiene)) {
          w *= 1.35;
        }
        if (state.stats.cash < 28 && (e.left.effects.cash || e.right.effects.cash)) {
          w *= 1.3;
        }
        return w;
      },
      rngState
    );
    chosen = picked.item;
    rngState = picked.nextState;
  }

  const usedEventIds = state.usedEventIds.includes(chosen.id)
    ? state.usedEventIds
    : [...state.usedEventIds, chosen.id];

  let weather = chosen.weather ?? state.weather;
  if (!chosen.weather && state.day % 3 === 0) {
    const wStep = nextRandom(rngState);
    rngState = wStep.nextState;
    weather =
      pack.sceneType === 'bbq' && wStep.value < 0.55
        ? 'night'
        : WEATHER_CYCLE[Math.floor(wStep.value * WEATHER_CYCLE.length)];
  }

  return {
    ...state,
    rngState,
    currentEventId: chosen.id,
    usedEventIds,
    seenBossIds,
    chainQueue,
    weather,
  };
}

export function getDailyUpkeep(day: number, augments: string[] = []): number {
  let base = day >= 21 ? 4 : day >= 11 ? 3 : 2;
  if (augments.includes('hex_leverage')) base += 3;
  if (augments.includes('hex_cashback')) base -= 2;
  if (augments.includes('hex_power_saver')) base -= 1;
  return Math.max(0, base);
}

export function scaleEffectDelta(key: StatKey, rawDelta: number): number {
  const factor = key === 'cash' && rawDelta < 0 ? 0.72 : 0.6;
  const scaled = Math.round(rawDelta * factor);
  if (scaled === 0) {
    return rawDelta > 0 ? 2 : -2;
  }
  return scaled;
}

function applyStatEffects(
  current: StatMap,
  effects: Partial<Record<StatKey, number>>
): { next: StatMap; deltas: Partial<Record<StatKey, number>> } {
  const next: StatMap = { ...current };
  const deltas: Partial<Record<StatKey, number>> = {};
  for (const key of STAT_KEYS) {
    const rawDelta = effects[key];
    if (typeof rawDelta === 'number' && rawDelta !== 0) {
      const paced = scaleEffectDelta(key, rawDelta);
      const updated = clampStat(current[key] + paced);
      deltas[key] = updated - current[key];
      next[key] = updated;
    }
  }
  return { next, deltas };
}

function summarizeDeltasTag(deltas: Partial<Record<StatKey, number>>, action: string): string {
  if (action === 'flip') return '掀桌热搜';
  const cash = deltas.cash ?? 0;
  const rep = deltas.rep ?? 0;
  const hyg = deltas.hygiene ?? 0;
  if (cash >= 12) return `进账+¥${cash}k`;
  if (cash <= -10) return `大出血-¥${Math.abs(cash)}k`;
  if (rep >= 10) return '口碑暴涨';
  if (rep <= -10) return '惨遭避雷';
  if (hyg <= -10) return '卫生告急';
  return '险过一关';
}

export function applyChoice(
  state: GameState,
  pack: ShopPack,
  side: 'left' | 'right'
): GameState {
  if (state.endingKey) return state;
  const event = getEventById(pack, state.currentEventId);
  if (!event) return state;

  const choice = side === 'left' ? event.left : event.right;
  const augs = state.augments;
  const hasAug = (id: string) => augs.includes(id);
  const augmentTriggers: string[] = [];

  const upkeep = getDailyUpkeep(state.day, augs);
  let rngState = state.rngState;
  const effectiveEffects: Partial<Record<StatKey, number>> = { ...choice.effects };
  let rollKind: 'crit' | 'backfire' | 'normal' | undefined;
  let resultText = choice.resultText;

  // 1. Pre-roll risk / Hextech modifiers
  const rawCash = effectiveEffects.cash ?? 0;
  if (hasAug('hex_gambler') && rawCash > 0) {
    const gRoll = nextRandom(rngState);
    rngState = gRoll.nextState;
    if (gRoll.value < 0.5) {
      rollKind = 'crit';
      effectiveEffects.cash = Math.round(rawCash * 2);
      augmentTriggers.push('🎲赌狗暴击×2');
      resultText = `🎲 赌狗狂欢暴击翻倍！${resultText}`;
    } else {
      rollKind = 'backfire';
      effectiveEffects.cash = -Math.max(4, Math.round(rawCash * 0.4));
      augmentTriggers.push('🎲赌狗翻车');
      resultText = `💀 赌狗狂欢翻车倒扣！${resultText}`;
    }
  } else if (rawCash >= 12) {
    let critChance = 0.24;
    let backfireChance = 0.26;
    if (hasAug('hex_lucky_dice')) {
      critChance = 0.44;
      backfireChance = 0.10;
    }
    if (hasAug('hex_zen_immune') && state.stats.sanity < 40) {
      critChance += 0.22;
      augmentTriggers.push('🧘反骨暴击加成');
    }
    const roll = nextRandom(rngState);
    rngState = roll.nextState;
    if (roll.value < critChance) {
      rollKind = 'crit';
      effectiveEffects.cash = Math.round(rawCash * 1.65);
      resultText = `💥 暴击大赚！${resultText}`;
    } else if (roll.value < critChance + backfireChance) {
      rollKind = 'backfire';
      effectiveEffects.cash = -Math.max(6, Math.round(rawCash * 0.6));
      resultText = `💀 贪心翻车！计划出了意外，不仅没赚到还倒贴了一笔！`;
    } else {
      rollKind = 'normal';
    }
  }

  // Apply scaled card deltas first
  const { next: cardNext, deltas: cardDeltas } = applyStatEffects(state.stats, effectiveEffects);
  const nextStats: StatMap = { ...cardNext };

  // 2. Post-card Hextech synergies (rule-bending modifications!)
  const cardCashDelta = cardDeltas.cash ?? 0;
  const cardRepDelta = cardDeltas.rep ?? 0;
  const cardHygDelta = cardDeltas.hygiene ?? 0;
  const cardSanDelta = cardDeltas.sanity ?? 0;

  // 拼多多砍一刀: halve negative cash cost, -2 rep
  if (hasAug('hex_pdd_discount') && cardCashDelta < 0) {
    const saved = Math.ceil(Math.abs(cardCashDelta) / 2);
    nextStats.cash = clampStat(nextStats.cash + saved);
    nextStats.rep = clampStat(nextStats.rep - 2);
    augmentTriggers.push(`✂️砍一刀省¥${saved}k`);
  }

  // 洁癖高溢价: hygiene >= 75 => cash gain * 1.5; hygiene < 50 => -4 sanity
  if (hasAug('hex_clean_premium')) {
    if (state.stats.hygiene >= 75 && cardCashDelta > 0) {
      const bonus = Math.round(cardCashDelta * 0.5);
      if (bonus > 0) {
        nextStats.cash = clampStat(nextStats.cash + bonus);
        augmentTriggers.push(`✨洁癖溢价+¥${bonus}k`);
      }
    } else if (nextStats.hygiene < 50) {
      nextStats.sanity = clampStat(nextStats.sanity - 4);
      augmentTriggers.push('✨洁癖犯了-4精神');
    }
  }

  // 黑红也是红: every point of rep lost turns into +1 cash!
  if (hasAug('hex_black_red') && cardRepDelta < 0) {
    const earned = Math.abs(cardRepDelta);
    nextStats.cash = clampStat(nextStats.cash + earned);
    augmentTriggers.push(`🔥黑红也是红+¥${earned}k`);
  }

  // 招财肥橘光环: halve hygiene loss + daily +2 rep, +1 sanity
  if (hasAug('hex_street_cat')) {
    if (cardHygDelta < 0) {
      nextStats.hygiene = clampStat(nextStats.hygiene + Math.floor(Math.abs(cardHygDelta) / 2));
    }
    nextStats.rep = clampStat(nextStats.rep + 2);
    nextStats.sanity = clampStat(nextStats.sanity + 1);
    augmentTriggers.push('🐱肥橘+2口碑');
  }

  // 厚脸皮护甲: reduce sanity loss by 35%
  if (hasAug('hex_thick_skin') && cardSanDelta < 0) {
    const saved = Math.max(1, Math.round(Math.abs(cardSanDelta) * 0.35));
    nextStats.sanity = clampStat(nextStats.sanity + saved);
    augmentTriggers.push(`🛡️厚脸皮+${saved}精神`);
  }

  // 冰美式续命: safe/sanity-boosting or spending choice rebates +4 cash
  if (hasAug('hex_iced_americano') && (cardSanDelta > 0 || cardCashDelta < 0)) {
    nextStats.cash = clampStat(nextStats.cash + 4);
    augmentTriggers.push('☕冰美式+¥4k');
  }

  // 热搜体质: Boss day or chain event pays +10 cash
  if (hasAug('hex_boss_hunter') && (event.boss || event.chainOnly)) {
    nextStats.cash = clampStat(nextStats.cash + 10);
    augmentTriggers.push('📱热搜激励+¥10k');
  }

  // 科技与狠活: low hygiene (<45) saves +5 cash/day
  if (hasAug('hex_dark_kitchen') && nextStats.hygiene < 45) {
    nextStats.cash = clampStat(nextStats.cash + 5);
    augmentTriggers.push('🧪狠活省¥5k');
  }

  // 天选流量圣体: rep >= 70 earns +4 cash/day, +3 rep every 3 days
  if (hasAug('hex_traffic_king')) {
    if (nextStats.rep >= 70) {
      nextStats.cash = clampStat(nextStats.cash + 4);
      augmentTriggers.push('👑流量分成+¥4k');
    }
    if (state.day % 3 === 0) {
      nextStats.rep = clampStat(nextStats.rep + 3);
    }
  }

  // 冷处理公关: rep > 80 auto-cools -4 rep and earns +2 cash
  if (hasAug('hex_cool_down') && nextStats.rep > 80) {
    nextStats.rep = clampStat(nextStats.rep - 4);
    nextStats.cash = clampStat(nextStats.cash + 2);
    augmentTriggers.push('🧊冷处理降火-4口碑');
  }

  // 银色护航类海克斯被动
  if (hasAug('hex_clean_freak') && state.day % 2 === 0) {
    nextStats.hygiene = clampStat(nextStats.hygiene + 2);
  }
  if (hasAug('hex_word_of_mouth') && nextStats.rep < 35) {
    nextStats.rep = clampStat(nextStats.rep + 4);
    augmentTriggers.push('📣邻里撑场+4口碑');
  }
  if (hasAug('hex_night_owl') && (state.weather === 'night' || state.weather === 'rain')) {
    nextStats.cash = clampStat(nextStats.cash + 3);
    augmentTriggers.push('🦉夜班溢价+¥3k');
  }
  if (hasAug('hex_steady_hands')) {
    nextStats.cash = clampStat(nextStats.cash + 2);
  }

  // 混沌大乱斗: random street surprise every turn!
  if (hasAug('hex_chaotic_aram')) {
    const cRoll = nextRandom(rngState);
    rngState = cRoll.nextState;
    if (cRoll.value < 0.35) {
      nextStats.cash = clampStat(nextStats.cash + 7);
      augmentTriggers.push('🎰奇遇·天降团购+¥7k');
    } else if (cRoll.value < 0.65) {
      nextStats.rep = clampStat(nextStats.rep + 5);
      nextStats.sanity = clampStat(nextStats.sanity + 4);
      augmentTriggers.push('🎰奇遇·路人夸爆');
    } else if (cRoll.value < 0.85) {
      nextStats.hygiene = clampStat(nextStats.hygiene - 6);
      nextStats.cash = clampStat(nextStats.cash + 5);
      augmentTriggers.push('🎰奇遇·爆单乱成一团');
    } else {
      nextStats.cash = clampStat(nextStats.cash - 5);
      nextStats.sanity = clampStat(nextStats.sanity - 4);
      augmentTriggers.push('🎰奇遇·突然跳闸-¥5k');
    }
  }

  // 3. Deduct daily operating rent/utilities
  nextStats.cash = clampStat(nextStats.cash - upkeep);

  // Recompute exact final net deltas for floating UI badges
  const deltas: Partial<Record<StatKey, number>> = {};
  for (const k of STAT_KEYS) {
    const diff = nextStats[k] - state.stats[k];
    if (diff !== 0) deltas[k] = diff;
  }

  const chainQueue = [...state.chainQueue];
  let chainTriggered = false;
  if (choice.chainEventId && getEventById(pack, choice.chainEventId)) {
    const delay = Math.max(1, choice.chainDelay ?? 2);
    chainQueue.push({
      eventId: choice.chainEventId,
      dueDay: state.day + delay,
    });
    chainTriggered = true;
  }

  const headlines = [...state.headlines];
  if (choice.headline) {
    headlines.push(choice.headline);
  }

  const magnitude = STAT_KEYS.reduce((s, k) => s + Math.abs(deltas[k] ?? 0), 0);
  const priority =
    (event.boss ? 30 : 0) +
    (event.chainOnly ? 22 : 0) +
    (choice.headline ? 18 : 0) +
    magnitude;

  const timelineLog: TimelineEntry[] = [
    ...state.timelineLog,
    {
      day: state.day,
      title: event.title,
      outcomeTag: summarizeDeltasTag(deltas, side),
      priority,
    },
  ];

  const nextDay = state.day + 1;
  const peakCash = Math.max(state.peakCash, nextStats.cash);

  const tentative: GameState = {
    ...state,
    rngState,
    day: nextDay,
    stats: nextStats,
    peakCash,
    chainQueue,
    headlines,
    timelineLog,
    turnCount: state.turnCount + 1,
    lastResolution: {
      action: side,
      day: state.day,
      eventTitle: event.title,
      eventRole: event.role,
      choiceLabel: choice.label,
      resultText,
      deltas,
      upkeepPaid: upkeep,
      rollKind,
      augmentTriggers: augmentTriggers.length > 0 ? augmentTriggers : undefined,
      headline: choice.headline,
      chainTriggered,
    },
  };

  const endingKey = evaluateEnding(tentative, pack);
  if (endingKey) {
    const isVictory = pack.endings[endingKey].victory;
    return {
      ...tentative,
      day: endingKey === 'survived_30' ? pack.targetDays : state.day,
      endingKey,
      goldenReceipt: isVictory ? state.goldenReceipt : false,
      currentEventId: null,
    };
  }

  let drawn = drawNextEvent(tentative, pack);
  if (AUGMENT_DAYS.includes(drawn.day) && drawn.augments.length < AUGMENT_DAYS.length) {
    const { offer, nextState } = createAugmentOffer(
      drawn.day,
      drawn.augments,
      [],
      drawn.rngState
    );
    drawn = {
      ...drawn,
      rngState: nextState,
      pendingAugmentOffer: offer,
    };
  }
  return drawn;
}

export function canTableFlip(state: GameState): boolean {
  if (state.endingKey || state.flipsLeft <= 0) return false;
  return state.day > state.flipCooldownUntilDay;
}

export function canRefillFlip(state: GameState): boolean {
  if (state.endingKey || state.flipsLeft > 0) return false;
  return state.flipRefillsUsed < 1;
}

export function applyTableFlip(state: GameState, pack: ShopPack): GameState {
  if (!canTableFlip(state)) return state;
  const event = getEventById(pack, state.currentEventId);
  if (!event) return state;

  const hasFlipKing = state.augments.includes('hex_flip_king');
  const hasBlackRed = state.augments.includes('hex_black_red');
  const augmentTriggers: string[] = [];

  let rngState = state.rngState;
  const riskRoll = nextRandom(rngState);
  rngState = riskRoll.nextState;
  const isViralSuccess = hasFlipKing || riskRoll.value < 0.55;

  let outcome;
  if (isViralSuccess) {
    if (event.flipOutcome) {
      outcome = event.flipOutcome;
    } else if (event.avatarKey === 'cat' || event.mood === 'calm') {
      outcome = {
        label: '突然花式摇杯·整活出圈！',
        effects: { cash: 10, rep: 14, sanity: 14, hygiene: -6 },
        resultText: '你突然在吧台表演一段发疯式花式摇杯/颠锅，现场路人笑疯疯狂拍视频打卡！',
        headline: '#小店老板突然花式发疯整活 意外爆单',
        viral: true,
      };
    } else {
      const step = nextRandom(rngState);
      rngState = step.nextState;
      const viralFlips = pack.genericFlips.filter((f) => f.viral);
      const pool = viralFlips.length > 0 ? viralFlips : pack.genericFlips;
      outcome = pool[Math.floor(step.value * pool.length)] ?? pack.genericFlips[0];
    }
  } else {
    // 45% high-risk backfire: smashed equipment & fined!
    outcome = {
      label: '掀桌翻车·砸坏设备赔大钱！',
      effects: { cash: -12, rep: -8, hygiene: -10, sanity: 10 },
      resultText: '你一怒之下掀翻操作台，没拍上热搜反而砸坏了设备还得赔清理费，唯一安慰是骂爽了一点！',
      headline: '#老板当场发飙砸自家摊位 赔了维修费',
      viral: false,
    };
  }

  const { next: afterOutcome, deltas: rawDeltas } = applyStatEffects(state.stats, outcome.effects);
  const nextStats: StatMap = { ...afterOutcome };

  // Table Flip vents anger — NEVER pushes sanity past 82 into accidental Zen Overheat!
  if (nextStats.sanity > 82 && state.stats.sanity <= 82) {
    nextStats.sanity = 82;
  } else if (nextStats.sanity > state.stats.sanity && state.stats.sanity > 82) {
    nextStats.sanity = state.stats.sanity;
  }

  // Prismatic synergy: 狂暴掀桌王 grants +8 bonus cash
  if (hasFlipKing) {
    nextStats.cash = clampStat(nextStats.cash + 8);
    augmentTriggers.push('💥掀桌王+¥8k');
  }

  // Prismatic synergy: 黑红也是红 turns flip rep loss into cash!
  if (hasBlackRed && (rawDeltas.rep ?? 0) < 0) {
    const earned = Math.abs(rawDeltas.rep ?? 0);
    nextStats.cash = clampStat(nextStats.cash + earned);
    augmentTriggers.push(`🔥黑红也是红+¥${earned}k`);
  }

  const upkeep = getDailyUpkeep(state.day, state.augments);
  nextStats.cash = clampStat(nextStats.cash - upkeep);

  const deltas: Partial<Record<StatKey, number>> = {};
  for (const k of STAT_KEYS) {
    const diff = nextStats[k] - state.stats[k];
    if (diff !== 0) deltas[k] = diff;
  }

  const headlines = [...state.headlines, outcome.headline];
  const timelineLog: TimelineEntry[] = [
    ...state.timelineLog,
    {
      day: state.day,
      title: `${event.title}·掀桌`,
      outcomeTag: outcome.viral ? '爆上热搜' : '砸店翻车',
      priority: 45,
    },
  ];
  const nextDay = state.day + 1;
  const peakCash = Math.max(state.peakCash, nextStats.cash);

  const tentative: GameState = {
    ...state,
    rngState,
    day: nextDay,
    stats: nextStats,
    peakCash,
    flipsLeft: state.flipsLeft - 1,
    flipsUsed: state.flipsUsed + 1,
    flipCooldownUntilDay: state.day + (hasFlipKing ? 1 : 2),
    headlines,
    timelineLog,
    turnCount: state.turnCount + 1,
    lastResolution: {
      action: 'flip',
      day: state.day,
      eventTitle: event.title,
      eventRole: event.role,
      choiceLabel: outcome.label,
      resultText: outcome.resultText,
      deltas,
      upkeepPaid: upkeep,
      rollKind: outcome.viral ? 'crit' : 'backfire',
      augmentTriggers: augmentTriggers.length > 0 ? augmentTriggers : undefined,
      headline: outcome.headline,
      viral: outcome.viral,
    },
  };

  const endingKey = evaluateEnding(tentative, pack);
  if (endingKey) {
    const isVictory = pack.endings[endingKey].victory;
    return {
      ...tentative,
      day: endingKey === 'survived_30' ? pack.targetDays : state.day,
      endingKey,
      goldenReceipt: isVictory ? state.goldenReceipt : false,
      currentEventId: null,
    };
  }

  let drawn = drawNextEvent(tentative, pack);
  if (AUGMENT_DAYS.includes(drawn.day) && drawn.augments.length < AUGMENT_DAYS.length) {
    const { offer, nextState } = createAugmentOffer(
      drawn.day,
      drawn.augments,
      [],
      drawn.rngState
    );
    drawn = {
      ...drawn,
      rngState: nextState,
      pendingAugmentOffer: offer,
    };
  }
  return drawn;
}

export function canRevive(state: GameState, pack: ShopPack): boolean {
  if (!state.endingKey || state.revivesLeft <= 0) return false;
  const ending = pack.endings[state.endingKey];
  return Boolean(ending && !ending.victory);
}

export function applyRevive(state: GameState, pack: ShopPack): GameState {
  if (!canRevive(state, pack) || !state.endingKey) return state;

  const ending = pack.endings[state.endingKey];
  const rc = ending.reviveCopy ?? {
    title: '关键时刻出现转机！',
    desc: '把危险指标拉回安全区间，保住店铺继续经营！',
    buttonLabel: '立刻救急续命',
    resolvedText: '你顶住压力把危机稳住了，所有危险指标已拉回安全区间！',
    headline: '#小店绝地翻盘 奇迹续命',
  };

  const rescuedStats: StatMap = { ...state.stats };
  for (const key of STAT_KEYS) {
    if (rescuedStats[key] <= 14) {
      rescuedStats[key] = 34;
    } else if (rescuedStats[key] >= 88 && (key === 'rep' || key === 'sanity')) {
      rescuedStats[key] = 64;
    }
  }

  const revived: GameState = {
    ...state,
    stats: rescuedStats,
    revivesLeft: state.revivesLeft - 1,
    revivedOnce: true,
    endingKey: null,
    day: Math.min(pack.targetDays, state.day + 1),
    headlines: [...state.headlines, rc.headline],
    timelineLog: [
      ...state.timelineLog,
      {
        day: state.day,
        title: rc.title.slice(0, 10),
        outcomeTag: '绝地续命',
        priority: 40,
      },
    ],
    lastResolution: {
      action: 'revive',
      day: state.day,
      eventTitle: rc.title,
      eventRole: '救急时刻',
      choiceLabel: rc.buttonLabel,
      resultText: rc.resolvedText,
      deltas: {},
      headline: rc.headline,
    },
  };

  return drawNextEvent(revived, pack);
}

export function grantRefillFlip(state: GameState): GameState {
  if (!canRefillFlip(state)) return state;
  return {
    ...state,
    flipsLeft: state.flipsLeft + 1,
    flipRefillsUsed: state.flipRefillsUsed + 1,
  };
}

export function computeRank(
  daysSurvived: number,
  peakCash: number,
  finalCash: number,
  initialCash: number,
  endingBias: number,
  victory: boolean
): { rank: RunSummary['rank']; title: string; beatPercent: number } {
  const profitable = finalCash >= initialCash;
  const score = daysSurvived * 2.4 + peakCash * 0.45 + endingBias + (victory ? 25 : 0);
  if (victory && score >= 115) {
    return { rank: 'EX', title: '商业鬼才·资本追着投', beatPercent: 99 };
  }
  if (score >= 92) {
    return { rank: 'S', title: '街区霸主·同行噩梦', beatPercent: 94 };
  }
  if (score >= 70) {
    return { rank: 'A', title: '硬核老板·能扛事儿', beatPercent: 81 };
  }
  if (score >= 48) {
    return {
      rank: 'B',
      title: profitable ? '体面收手·净赚离场' : '体面闭店·小亏当赢',
      beatPercent: 62,
    };
  }
  if (score >= 28) {
    return {
      rank: 'C',
      title: profitable ? '见好就收·落袋为安' : '房东最爱·交租慈善家',
      beatPercent: 36,
    };
  }
  return { rank: 'F', title: '冲动韭菜·开业即告别', beatPercent: 12 };
}

export function generateUniqueCouponCode(baseCode: string, seedCode: string, day: number): string {
  const cleanBase = (baseCode || 'VIP').replace(/[^A-Za-z0-9-]/g, '').slice(0, 8).toUpperCase();
  const hash = (((Number.parseInt(seedCode, 10) || 1024) * 31 + day * 97) % 4096)
    .toString(16)
    .toUpperCase()
    .padStart(3, '0');
  return `${cleanBase}-${seedCode.slice(-2)}${hash}`;
}

export function buildRunSummary(state: GameState, pack: ShopPack): RunSummary {
  const key: EndingKey = state.endingKey ?? 'cash_zero';
  const ending = pack.endings[key];
  const daysSurvived = Math.max(1, state.day);
  const finalCashYuan = cashStatToYuan(state.stats.cash);
  const initialCashYuan = cashStatToYuan(state.initialCash);
  const peakCashYuan = cashStatToYuan(state.peakCash);
  const lastEvent = state.lastResolution?.eventTitle || '突如其来的水逆';

  const causeText = ending.causeTemplate
    .replaceAll('{shopName}', state.shopName)
    .replaceAll('{day}', String(daysSurvived))
    .replaceAll('{lastEvent}', lastEvent)
    .replaceAll('{cashYuan}', `¥${finalCashYuan.toLocaleString('zh-CN')}`);

  const { rank, title: rankTitle, beatPercent } = computeRank(
    daysSurvived,
    state.peakCash,
    state.stats.cash,
    state.initialCash,
    ending.rankBias,
    ending.victory
  );

  // Pick top 3 dramatic timeline highlights sorted chronologically
  const highlights = [...state.timelineLog]
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 3)
    .sort((a, b) => a.day - b.day);

  const uniqueCouponCode = generateUniqueCouponCode(
    pack.sponsor.couponCode,
    state.seedCode,
    daysSurvived
  );

  const headlineLine =
    state.headlines.length > 0
      ? `热搜名场面：${state.headlines[state.headlines.length - 1]}`
      : `招牌评价：${ending.roastTags.join(' / ')}`;

  const shareText = [
    `【${ending.stamp}】我在《倒闭倒计时》开的「${state.shopName}」扛了 ${daysSurvived} 天！`,
    `账面 ¥${finalCashYuan.toLocaleString('zh-CN')} · 评级 ${rank}（${rankTitle}），击败 ${beatPercent}% 创业者`,
    headlineLine,
    `挑战口令 #${state.seedCode}，不服来破！`,
  ].join('\n');

  const augments: AugmentDef[] = state.augments
    .map((id) => getAugmentById(id))
    .filter((a): a is AugmentDef => Boolean(a));

  return {
    shopName: state.shopName,
    packName: pack.name,
    daysSurvived,
    finalCashYuan,
    initialCashYuan,
    peakCashYuan,
    ending,
    causeText,
    rank,
    rankTitle,
    beatPercent,
    seedCode: state.seedCode,
    uniqueCouponCode,
    augments,
    headlines: state.headlines,
    highlights,
    flipsUsed: state.flipsUsed,
    revivedOnce: state.revivedOnce,
    goldenReceipt: ending.victory && state.goldenReceipt,
    stats: { ...state.stats },
    sponsor: pack.sponsor,
    shareText,
  };
}
