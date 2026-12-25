import type {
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
} from './rng';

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
    revivesLeft: 1,
    revivedOnce: false,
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
  if (sanity >= 100) return 'sanity_max';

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
  const { next: nextStats, deltas } = applyStatEffects(state.stats, choice.effects);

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
      resultText: choice.resultText,
      deltas,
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

  return drawNextEvent(tentative, pack);
}

export function applyTableFlip(state: GameState, pack: ShopPack): GameState {
  if (state.endingKey || state.flipsLeft <= 0) return state;
  const event = getEventById(pack, state.currentEventId);
  if (!event) return state;

  let rngState = state.rngState;
  let outcome = event.flipOutcome;
  if (!outcome) {
    const step = nextRandom(rngState);
    rngState = step.nextState;
    outcome =
      pack.genericFlips[Math.floor(step.value * pack.genericFlips.length)] ??
      pack.genericFlips[0];
  }

  const { next: nextStats, deltas } = applyStatEffects(state.stats, outcome.effects);
  const headlines = [...state.headlines, outcome.headline];
  const timelineLog: TimelineEntry[] = [
    ...state.timelineLog,
    {
      day: state.day,
      title: `${event.title}·掀桌`,
      outcomeTag: outcome.viral ? '爆上热搜' : '当场发疯',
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

  return drawNextEvent(tentative, pack);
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
  if (state.endingKey) return state;
  return {
    ...state,
    flipsLeft: state.flipsLeft + 1,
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
