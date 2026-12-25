import { AUGMENT_POOL, getAugmentById } from '../data/augments';
import type {
  AugmentDef,
  AugmentOffer,
  AugmentTier,
  Choice,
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
  sanity: { label: '心态', short: '心态', icon: '⚡', color: '#8B5CF6' },
};

const WEATHER_CYCLE: WeatherType[] = ['sunny', 'hot', 'rain', 'night'];

/**
 * v3.0 极简节奏：开局前 2 天零弹窗直接滑卡，第 3 / 10 / 18 / 24 天抽海克斯外挂！
 */
export const AUGMENT_DAYS = [3, 10, 18, 24];

export const CORE_ENDING_KEYS: EndingKey[] = [
  'cash_zero',
  'rep_zero',
  'hygiene_zero',
  'sanity_zero',
  'survived_30',
  'cash_max',
];

/**
 * 正统海克斯定色规则：同一轮 3 选 1 必须 100% 同品阶（全银 / 全金 / 全彩），
 * 免费刷新也严格保持同一品阶，真正让玩家纠结流派而非无脑选高色！
 */
function rollOfferTier(day: number, rngState: number): { tier: AugmentTier; nextState: number } {
  const step = nextRandom(rngState);
  let tier: AugmentTier;
  if (day <= 5) {
    // 前期：45% 银 / 40% 金 / 15% 彩（偶尔天胡彩色开局超爽！）
    tier = step.value < 0.45 ? 'silver' : step.value < 0.85 ? 'gold' : 'prismatic';
  } else if (day <= 14) {
    // 中期：15% 银 / 50% 金 / 35% 彩
    tier = step.value < 0.15 ? 'silver' : step.value < 0.65 ? 'gold' : 'prismatic';
  } else {
    // 后期：45% 金 / 55% 彩
    tier = step.value < 0.45 ? 'gold' : 'prismatic';
  }
  return { tier, nextState: step.nextState };
}

function createAugmentOffer(
  day: number,
  owned: string[],
  exclude: string[],
  rngState: number,
  forcedTier?: AugmentTier
): { offer: AugmentOffer; nextState: number } {
  let state = rngState;
  let tier: AugmentTier;
  if (forcedTier) {
    tier = forcedTier;
  } else {
    const rolled = rollOfferTier(day, state);
    tier = rolled.tier;
    state = rolled.nextState;
  }

  // 若该品阶剩余未拥有不足 3 张，则按同阶优先再补近阶
  const sameTierFresh = AUGMENT_POOL.filter(
    (a) => a.tier === tier && !owned.includes(a.id) && !exclude.includes(a.id)
  );
  const sameTierAny = AUGMENT_POOL.filter((a) => a.tier === tier && !owned.includes(a.id));
  const fallbackAny = AUGMENT_POOL.filter((a) => !owned.includes(a.id));

  const picked: string[] = [];
  for (let i = 0; i < 3; i += 1) {
    const pool =
      sameTierFresh.filter((a) => !picked.includes(a.id)).length > 0
        ? sameTierFresh.filter((a) => !picked.includes(a.id))
        : sameTierAny.filter((a) => !picked.includes(a.id)).length > 0
          ? sameTierAny.filter((a) => !picked.includes(a.id))
          : fallbackAny.filter((a) => !picked.includes(a.id));
    if (pool.length === 0) break;
    const step = nextRandom(state);
    state = step.nextState;
    const chosen = pool[Math.floor(step.value * pool.length)];
    picked.push(chosen.id);
  }

  return {
    offer: { day, tier, choices: picked, rerollsLeft: 1 },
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
    state.rngState,
    offer.tier // 刷新严格保持同一品阶！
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
  let rageMax = state.rageMax;
  let rage = state.rage;

  if (augmentId === 'hex_leverage') {
    stats.cash = clampStat(stats.cash + 25);
  } else if (augmentId === 'hex_startup_grant') {
    stats.cash = clampStat(stats.cash + 10);
  } else if (augmentId === 'hex_clean_freak') {
    stats.hygiene = clampStat(stats.hygiene + 18);
  } else if (augmentId === 'hex_word_of_mouth') {
    stats.rep = clampStat(stats.rep + 12);
  } else if (augmentId === 'hex_flip_king') {
    flipsLeft += 2;
    rageMax = 2;
    rage = 2; // 立刻满怒气，马上就能爽掀一桌！
  } else if (augmentId === 'hex_extra_revive') {
    revivesLeft += 1;
  }

  return {
    ...state,
    stats,
    peakCash: Math.max(state.peakCash, stats.cash),
    flipsLeft,
    revivesLeft,
    rage,
    rageMax,
    augments: [...state.augments, augmentId],
    pendingAugmentOffer: null,
    timelineLog: [
      ...state.timelineLog,
      {
        day: state.day,
        title: `海克斯·${aug.name}`,
        outcomeTag:
          aug.tier === 'prismatic'
            ? '🌈彩色外挂'
            : aug.tier === 'gold'
              ? '🟡金色外挂'
              : '⚪银色外挂',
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
 * 玩家主动按下「🎲 梭哈×3」准备赌命，BGM 立刻切换至 154+ BPM 轮盘心跳节奏！
 */
export function toggleAllIn(state: GameState): GameState {
  if (state.endingKey || state.allInLeft <= 0) return state;
  return {
    ...state,
    allInArmed: !state.allInArmed,
  };
}

/**
 * 明牌赌狗标识：梭哈已上膛，或主动装备了「🎲赌狗狂欢」海克斯
 */
export function isRiskyChoice(choice: Choice, state: GameState): boolean {
  if (state.allInArmed) return true;
  const rawCash = choice.effects.cash ?? 0;
  return state.augments.includes('hex_gambler') && rawCash > 0;
}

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
    rage: 1, // 开局自带 1/3 怒气，让玩家一眼看懂再攒 2 格就能掀桌！
    rageMax: 3,
    streak: 0,
    allInLeft: 2, // 每局自带 2 次「🎲 梭哈×3」心跳豪赌！
    allInArmed: false,
    revivesLeft: 1,
    revivedOnce: false,
    augments: [],
    pendingAugmentOffer: null, // v3.0: 开局零弹窗，直接开滑！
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

  return drawNextEvent(baseState, pack);
}

/**
 * v3.0 极简 1 句话规则：4 项血槽都别归零，资金到 100 或撑过 30 天即上市！
 * 彻底砍掉反直觉的口碑/精神满 100 过热倒闭。
 */
export function evaluateEnding(state: GameState, pack: ShopPack): EndingKey | null {
  const { cash, rep, hygiene, sanity } = state.stats;

  if (cash <= 0) return 'cash_zero';
  if (hygiene <= 0) return 'hygiene_zero';
  if (sanity <= 0) return 'sanity_zero';
  if (rep <= 0) return 'rep_zero';

  if (cash >= 100) return 'cash_max';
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

  // 3. Regular event pool — NEVER repeat an already-used event within a run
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

/**
 * v3.0 极简房租节奏：不再每天暗扣让玩家算账，只在每 5 天交租日统一扣除；
 * 如果拿了「资本对赌」海克斯，每 5 天额外还债 ¥6k。
 */
export function getDailyUpkeep(day: number, augments: string[] = []): number {
  if (day > 0 && day % 5 === 0) {
    const baseRent = day >= 20 ? 21 : day >= 15 ? 18 : day >= 10 ? 15 : 12;
    const debt = augments.includes('hex_leverage') ? 6 : 0;
    return baseRent + debt;
  }
  return 0;
}

export function scaleEffectDelta(key: StatKey, rawDelta: number): number {
  const factor =
    rawDelta < 0
      ? key === 'sanity'
        ? 0.95
        : key === 'cash'
          ? 1.15
          : 1.25
      : key === 'cash'
        ? 0.42
        : 0.62;
  const scaled = Math.round(rawDelta * factor);
  if (scaled === 0) {
    return rawDelta > 0 ? 2 : -2;
  }
  return scaled;
}

/**
 * v3.2 满 100 爆表大福利：
 * 口碑/卫生/心态攒满 100 触发对应狂欢大奖并自动回落至安全高区（可反复刷！）
 */
function applyOverdriveBonuses(
  stats: StatMap,
  rage: number,
  rageMax: number,
  augmentTriggers: string[]
): {
  stats: StatMap;
  rage: number;
  overdriveEvents: Array<'rep_boom' | 'hyg_gold' | 'san_zen'>;
} {
  const next = { ...stats };
  let nextRage = rage;
  const overdriveEvents: Array<'rep_boom' | 'hyg_gold' | 'san_zen'> = [];

  // 仅在未归零倒闭的情况下触发满槽狂欢
  if (next.cash <= 0 || next.rep <= 0 || next.hygiene <= 0 || next.sanity <= 0) {
    return { stats: next, rage: nextRage, overdriveEvents };
  }

  if (next.rep >= 100) {
    next.rep = 70;
    next.cash = clampStat(next.cash + 15);
    overdriveEvents.push('rep_boom');
    augmentTriggers.push('🔥口碑爆表·全城爆单+¥15k');
  }
  if (next.hygiene >= 100) {
    next.hygiene = 75;
    next.cash = clampStat(next.cash + 10);
    next.sanity = clampStat(next.sanity + 15);
    overdriveEvents.push('hyg_gold');
    augmentTriggers.push('✨卫生爆表·模范金店+¥10k');
  }
  if (next.sanity >= 100) {
    next.sanity = 70;
    next.cash = clampStat(next.cash + 8);
    nextRage = rageMax;
    overdriveEvents.push('san_zen');
    augmentTriggers.push('😎心态爆表·悟道满怒+¥8k');
  }

  return { stats: next, rage: nextRage, overdriveEvents };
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

  // 1. 赌狗核心爽感引擎：梭哈×3 / 赌狗狂欢 / 天生暴击！
  const rawCash = effectiveEffects.cash ?? 0;
  let allInLeft = state.allInLeft;
  const didAllIn = state.allInArmed && state.allInLeft > 0;

  if (didAllIn) {
    allInLeft -= 1;
    const aRoll = nextRandom(rngState);
    rngState = aRoll.nextState;
    const winProb = hasAug('hex_lucky_dice') ? 0.72 : 0.56;
    if (aRoll.value < winProb) {
      rollKind = 'crit';
      for (const k of STAT_KEYS) {
        const v = effectiveEffects[k];
        if (typeof v === 'number' && v > 0) {
          effectiveEffects[k] = Math.round(v * 3);
        }
      }
      if ((effectiveEffects.cash ?? 0) <= 0) {
        effectiveEffects.cash = 18;
      }
      augmentTriggers.push('🎲梭哈大捷×3');
      resultText = `💰 梭哈赢麻了！收益直接 ×3！`;
    } else {
      rollKind = 'backfire';
      effectiveEffects.cash = -14;
      effectiveEffects.sanity = (effectiveEffects.sanity ?? 0) - 8;
      augmentTriggers.push('💀梭哈爆雷');
      resultText = `💀 梭哈爆雷！亏麻了！`;
    }
  } else if (hasAug('hex_gambler') && rawCash > 0) {
    const gRoll = nextRandom(rngState);
    rngState = gRoll.nextState;
    const winThreshold = hasAug('hex_lucky_dice') ? 0.7 : 0.5;
    if (gRoll.value < winThreshold) {
      rollKind = 'crit';
      effectiveEffects.cash = Math.round(rawCash * 2);
      augmentTriggers.push('🎲赌狗翻倍×2');
      resultText = `💥 赌狗暴击翻倍！${resultText}`;
    } else {
      rollKind = 'backfire';
      effectiveEffects.cash = -Math.max(4, Math.round(rawCash * 0.45));
      augmentTriggers.push('🎲赌狗翻车');
      resultText = `💀 赌狗翻车倒扣！${resultText}`;
    }
  } else if (rawCash > 0) {
    // 大赢大亏赌狗过山车：24% 天生暴击×1.75；高利贪钱 26% 意外翻车爆雷！
    const cRoll = nextRandom(rngState);
    rngState = cRoll.nextState;
    const critChance = hasAug('hex_lucky_dice') ? 0.38 : 0.24;
    const backfireChance = rawCash >= 10 ? (hasAug('hex_lucky_dice') ? 0.08 : 0.26) : 0;
    if (cRoll.value < critChance) {
      rollKind = 'crit';
      effectiveEffects.cash = Math.round(rawCash * 1.75);
      augmentTriggers.push('💥暴击×1.75');
    } else if (backfireChance > 0 && cRoll.value < critChance + backfireChance) {
      rollKind = 'backfire';
      effectiveEffects.cash = -Math.max(8, Math.round(rawCash * 0.75));
      effectiveEffects.sanity = (effectiveEffects.sanity ?? 0) - 5;
      augmentTriggers.push('💀翻车倒贴');
      resultText = `💀 贪心翻车倒贴一笔！`;
    }
  }

  // 基础卡牌结算
  const { next: cardNext, deltas: cardDeltas } = applyStatEffects(state.stats, effectiveEffects);
  const nextStats: StatMap = { ...cardNext };

  const cardCashDelta = cardDeltas.cash ?? 0;
  const cardRepDelta = cardDeltas.rep ?? 0;
  const cardHygDelta = cardDeltas.hygiene ?? 0;
  const cardSanDelta = cardDeltas.sanity ?? 0;

  // 🔥 连胜倍率：不翻车且有正收益就攒连胜，2连起每连 +12% 进账，3连触发赌狗狂热 BGM！
  const nextStreak =
    rollKind === 'backfire'
      ? 0
      : cardCashDelta > 0 || cardRepDelta > 0 || rollKind === 'crit'
        ? state.streak + 1
        : state.streak;

  if (nextStreak >= 3 && cardCashDelta > 0) {
    const streakBonus = Math.max(
      1,
      Math.round(cardCashDelta * Math.min(nextStreak - 2, 4) * 0.1)
    );
    nextStats.cash = clampStat(nextStats.cash + streakBonus);
    augmentTriggers.push(`🔥${nextStreak}连胜+¥${streakBonus}k`);
  }

  // 2. 真·海克斯套娃引擎（互相联动，记录累计掉口碑以触发黑红印钞！）
  let totalRepLost = cardRepDelta < 0 ? Math.abs(cardRepDelta) : 0;

  // ✂️ 拼多多砍一刀：所有花钱打 5 折，每次扣 2 口碑（可套娃触发黑红印钞！）
  if (hasAug('hex_pdd_discount') && cardCashDelta < 0) {
    const saved = Math.ceil(Math.abs(cardCashDelta) / 2);
    nextStats.cash = clampStat(nextStats.cash + saved);
    nextStats.rep = clampStat(nextStats.rep - 2);
    totalRepLost += 2;
    augmentTriggers.push(`✂️砍一刀省¥${saved}k`);
  }

  // 🔥 黑红印钞机：每掉 1 点口碑（包含砍一刀扣的口碑！）反赚 ¥1k！
  if (hasAug('hex_black_red') && totalRepLost > 0) {
    nextStats.cash = clampStat(nextStats.cash + totalRepLost);
    augmentTriggers.push(`🔥黑红印钞+¥${totalRepLost}k`);
  }

  // ☕ 冰美式续命：花钱或稳妥加心态选择，返现 +¥4k
  if (hasAug('hex_iced_americano') && (cardSanDelta > 0 || cardCashDelta < 0)) {
    nextStats.cash = clampStat(nextStats.cash + 4);
    augmentTriggers.push('☕冰美式+¥4k');
  }

  // 📱 热搜体质：Boss 日或连锁事件白领 +¥10k
  if (hasAug('hex_boss_hunter') && (event.boss || event.chainOnly)) {
    nextStats.cash = clampStat(nextStats.cash + 10);
    augmentTriggers.push('📱热搜白领+¥10k');
  }

  // 🐱 招财肥橘：卫生扣分减半 + 每天 +2 口碑 +1 心态
  if (hasAug('hex_street_cat')) {
    if (cardHygDelta < 0) {
      nextStats.hygiene = clampStat(nextStats.hygiene + Math.floor(Math.abs(cardHygDelta) / 2));
    }
    nextStats.rep = clampStat(nextStats.rep + 2);
    nextStats.sanity = clampStat(nextStats.sanity + 1);
    augmentTriggers.push('🐱肥橘招财');
  }

  // 🛡️ 厚脸皮护甲：所有心态扣分减半
  if (hasAug('hex_thick_skin') && cardSanDelta < 0) {
    const saved = Math.max(1, Math.round(Math.abs(cardSanDelta) * 0.5));
    nextStats.sanity = clampStat(nextStats.sanity + saved);
    augmentTriggers.push(`🛡️厚脸皮+${saved}`);
  }

  // ✨ 点石成金：所有正面现金进账永久 +35%
  if (hasAug('hex_golden_touch') && cardCashDelta > 0) {
    const bonus = Math.max(2, Math.round(cardCashDelta * 0.35));
    nextStats.cash = clampStat(nextStats.cash + bonus);
    augmentTriggers.push(`✨点石成金+¥${bonus}k`);
  }

  // 🍀 好运锦鲤：花钱或受气时 35% 触发意外发财 +¥6k
  if (hasAug('hex_lucky_dice') && (cardCashDelta < 0 || cardSanDelta < 0)) {
    const lRoll = nextRandom(rngState);
    rngState = lRoll.nextState;
    if (lRoll.value < 0.35) {
      nextStats.cash = clampStat(nextStats.cash + 6);
      augmentTriggers.push('🍀锦鲤捡钱+¥6k');
    }
  }

  // 👑 网红打卡地：口碑 ≥ 65 时每天躺赚 ¥4k
  if (hasAug('hex_traffic_king') && nextStats.rep >= 65) {
    nextStats.cash = clampStat(nextStats.cash + 4);
    augmentTriggers.push('👑网红分成+¥4k');
  }

  // 🧤 稳扎稳打：每天稳定多赚 ¥2k 熟客小费
  if (hasAug('hex_steady_hands')) {
    nextStats.cash = clampStat(nextStats.cash + 2);
  }

  // 🧹 强迫症拖把：每 2 天自动打扫 +3 卫生
  if (hasAug('hex_clean_freak') && state.day % 2 === 0) {
    nextStats.hygiene = clampStat(nextStats.hygiene + 3);
    augmentTriggers.push('🧹自动打扫+3');
  }

  // 📣 街坊自来水：低口碑自动撑场 +5
  if (hasAug('hex_word_of_mouth') && nextStats.rep < 35) {
    nextStats.rep = clampStat(nextStats.rep + 5);
    augmentTriggers.push('📣街坊撑场+5');
  }

  // 🎰 混沌大乱斗：每天打烊随机天降奇遇
  if (hasAug('hex_chaotic_aram')) {
    const cRoll = nextRandom(rngState);
    rngState = cRoll.nextState;
    if (cRoll.value < 0.4) {
      nextStats.cash = clampStat(nextStats.cash + 7);
      augmentTriggers.push('🎰天降团购+¥7k');
    } else if (cRoll.value < 0.72) {
      nextStats.rep = clampStat(nextStats.rep + 6);
      nextStats.sanity = clampStat(nextStats.sanity + 4);
      augmentTriggers.push('🎰路人夸爆');
    } else if (cRoll.value < 0.88) {
      nextStats.hygiene = clampStat(nextStats.hygiene - 5);
      nextStats.cash = clampStat(nextStats.cash + 6);
      augmentTriggers.push('🎰爆单乱成一团');
    } else {
      nextStats.cash = clampStat(nextStats.cash - 5);
      augmentTriggers.push('🎰突然跳闸-¥5k');
    }
  }

  // 3. 每 5 天交租日统一结算房租
  if (upkeep > 0) {
    nextStats.cash = clampStat(nextStats.cash - upkeep);
  }

  // 4. 💢 老板怒气槽：受气/掉心态/掉口碑/翻车自动 +1 怒气！
  const preDeltasSan = nextStats.sanity - state.stats.sanity;
  const preDeltasRep = nextStats.rep - state.stats.rep;
  const gotAngry =
    preDeltasSan < 0 ||
    preDeltasRep < 0 ||
    rollKind === 'backfire' ||
    Boolean(event.boss);
  let nextRage = Math.min(state.rageMax, state.rage + (gotAngry ? 1 : 0));

  // 5. 🌟 满 100 爆表大福利检测
  const overdrive = applyOverdriveBonuses(nextStats, nextRage, state.rageMax, augmentTriggers);
  const finalStats = overdrive.stats;
  nextRage = overdrive.rage;

  const deltas: Partial<Record<StatKey, number>> = {};
  for (const k of STAT_KEYS) {
    const diff = finalStats[k] - state.stats[k];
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
    (overdrive.overdriveEvents.length > 0 ? 25 : 0) +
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
  const peakCash = Math.max(state.peakCash, finalStats.cash);

  const tentative: GameState = {
    ...state,
    rngState,
    day: nextDay,
    stats: finalStats,
    peakCash,
    rage: nextRage,
    streak: nextStreak,
    allInLeft,
    allInArmed: false,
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
      overdriveEvents: overdrive.overdriveEvents.length > 0 ? overdrive.overdriveEvents : undefined,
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

/**
 * v3.0 极简掀桌：怒气攒满即可随时一键发疯，零冷却规则负担！
 */
export function canTableFlip(state: GameState): boolean {
  if (state.endingKey) return false;
  return state.rage >= state.rageMax;
}

export function canRefillFlip(state: GameState): boolean {
  if (state.endingKey || state.rage >= state.rageMax) return false;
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
  // 怒气满格发疯：70% 爽爆热搜，30% 砸店翻车；掀桌战神 100% 爆热搜！
  const isViralSuccess = hasFlipKing || riskRoll.value < 0.7;

  let outcome;
  if (isViralSuccess) {
    if (event.flipOutcome) {
      outcome = event.flipOutcome;
    } else if (event.avatarKey === 'cat' || event.mood === 'calm') {
      outcome = {
        label: '花式摇杯·整活出圈！',
        effects: { cash: 10, rep: 14, sanity: 16, hygiene: -4 },
        resultText: '你突然在吧台发疯花式摇杯，路人笑疯拍视频冲上同城热搜！',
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
    outcome = {
      label: '掀桌翻车·砸坏设备！',
      effects: { cash: -10, rep: -6, hygiene: -8, sanity: 14 },
      resultText: '你一怒掀翻操作台，砸坏了设备赔维修费，但骂完瞬间乳腺通了！',
      headline: '#老板当场发飙砸自家摊位 赔了维修费',
      viral: false,
    };
  }

  const { next: afterOutcome, deltas: rawDeltas } = applyStatEffects(state.stats, outcome.effects);
  const nextStats: StatMap = { ...afterOutcome };

  if (hasFlipKing) {
    nextStats.cash = clampStat(nextStats.cash + 8);
    augmentTriggers.push('💥掀桌战神+¥8k');
  }

  if (hasBlackRed && (rawDeltas.rep ?? 0) < 0) {
    const earned = Math.abs(rawDeltas.rep ?? 0);
    nextStats.cash = clampStat(nextStats.cash + earned);
    augmentTriggers.push(`🔥黑红印钞+¥${earned}k`);
  }

  const upkeep = getDailyUpkeep(state.day, state.augments);
  if (upkeep > 0) {
    nextStats.cash = clampStat(nextStats.cash - upkeep);
  }

  const overdrive = applyOverdriveBonuses(nextStats, 0, state.rageMax, augmentTriggers);
  const finalStats = overdrive.stats;

  const deltas: Partial<Record<StatKey, number>> = {};
  for (const k of STAT_KEYS) {
    const diff = finalStats[k] - state.stats[k];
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
  const peakCash = Math.max(state.peakCash, finalStats.cash);

  const tentative: GameState = {
    ...state,
    rngState,
    day: nextDay,
    stats: finalStats,
    peakCash,
    rage: overdrive.rage, // 掀桌清零（若同时心态满 100 悟道则会瞬满）
    flipsUsed: state.flipsUsed + 1,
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
      overdriveEvents: overdrive.overdriveEvents.length > 0 ? overdrive.overdriveEvents : undefined,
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
    resolvedText: '你顶住压力把危机稳住了，店铺起死回生！',
    headline: '#小店绝地翻盘 奇迹续命',
  };

  const rescuedStats: StatMap = { ...state.stats };
  for (const key of STAT_KEYS) {
    if (rescuedStats[key] <= 14) {
      rescuedStats[key] = 35;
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
    rage: state.rageMax,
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
