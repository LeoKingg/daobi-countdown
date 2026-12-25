import { describe, expect, it } from 'vitest';
import {
  applyChoice,
  applyTableFlip,
  buildRunSummary,
  canTableFlip,
  createInitialState,
  evaluateEnding,
  getDailyUpkeep,
  getPendingAugmentOffer,
  isRiskyChoice,
  rerollAugmentOffer,
  selectAugment,
} from '../src/core/engine';
import { getPackById } from '../src/data/packs';
import type { GameState } from '../src/data/types';

describe('Seam 1: 极简交租节奏与明牌豪赌博弈', () => {
  it('日常不暗扣房租，仅在每 5 天交租日统一结算，资本对赌额外还债', () => {
    expect(getDailyUpkeep(1)).toBe(0);
    expect(getDailyUpkeep(4)).toBe(0);
    expect(getDailyUpkeep(5)).toBe(8);
    expect(getDailyUpkeep(10)).toBe(11);
    expect(getDailyUpkeep(20)).toBe(14);
    expect(getDailyUpkeep(5, ['hex_leverage'])).toBe(14);

    const pack = getPackById('milktea');
    let state = createInitialState(pack, { seedCode: '1111' });
    state = {
      ...state,
      day: 1,
      stats: { cash: 50, rep: 50, hygiene: 60, sanity: 50 },
      currentEventId: 'mt_06_secret_recipe', // left: cash 0
    };
    const next = applyChoice(state, pack, 'left');
    expect(next.stats.cash).toBe(50);
    expect(next.lastResolution?.upkeepPaid).toBe(0);
  });

  it('高利润选项明牌标出「赌一把」，按确定性随机触发暴击、常规或翻车倒扣', () => {
    const pack = getPackById('milktea');
    const seen = new Map<string, number>();
    const sampleState = createInitialState(pack, { seedCode: '1000' });
    const ev = pack.events.find((e) => e.id === 'mt_01_expired_boba')!;
    expect(isRiskyChoice(ev.right, sampleState)).toBe(true);
    expect(isRiskyChoice(ev.left, sampleState)).toBe(false);

    for (let i = 1000; i < 1045; i += 1) {
      let state = createInitialState(pack, { seedCode: String(i) });
      state = {
        ...state,
        day: 2,
        stats: { cash: 50, rep: 50, hygiene: 60, sanity: 50 },
        currentEventId: 'mt_01_expired_boba',
      };
      const next = applyChoice(state, pack, 'right');
      const kind = next.lastResolution?.rollKind ?? 'none';
      if (!seen.has(kind)) {
        seen.set(kind, next.stats.cash);
      }
    }

    expect(seen.has('crit')).toBe(true);
    expect(seen.has('normal')).toBe(true);
    expect(seen.has('backfire')).toBe(true);
    expect(seen.get('crit')!).toBeGreaterThan(seen.get('normal')!);
    expect(seen.get('backfire')!).toBeLessThan(50);
  });
});

describe('Seam 2: 开局零弹窗 + Day 3 抽海克斯 + 真·套娃联动', () => {
  it('开局第 1 天零弹窗直接开滑，第 3 天弹出 3 选 1 海克斯并支持免费刷新', () => {
    const pack = getPackById('milktea');
    let state = createInitialState(pack, { seedCode: '4321' });
    expect(getPendingAugmentOffer(state)).toBeNull();

    // Advance Day 1 -> Day 2 -> Day 3
    for (let d = 1; d < 3; d += 1) {
      state = { ...state, stats: { cash: 55, rep: 50, hygiene: 60, sanity: 50 } };
      state = applyChoice(state, pack, 'left');
    }
    expect(state.day).toBe(3);

    const offer = getPendingAugmentOffer(state);
    expect(offer).not.toBeNull();
    expect(offer!.choices.length).toBe(3);
    expect(offer!.rerollsLeft).toBe(1);

    state = rerollAugmentOffer(state);
    const afterReroll = getPendingAugmentOffer(state)!;
    expect(afterReroll.rerollsLeft).toBe(0);

    const pickedId = afterReroll.choices[0];
    state = selectAugment(state, pickedId);
    expect(getPendingAugmentOffer(state)).toBeNull();
    expect(state.augments).toContain(pickedId);

    const summary = buildRunSummary({ ...state, endingKey: 'cash_zero' }, pack);
    expect(summary.augments.map((a) => a.id)).toContain(pickedId);
  });

  it('真·套娃联动：拼多多砍一刀扣 2 口碑可自动触发黑红印钞机反赚 ¥2k！', () => {
    const pack = getPackById('milktea');
    const base: GameState = {
      ...createInitialState(pack, { seedCode: '2026' }),
      day: 2,
      stats: { cash: 50, rep: 50, hygiene: 60, sanity: 50 },
      augments: ['hex_pdd_discount', 'hex_black_red'],
      currentEventId: 'mt_12_sealer_broken', // left: cash -12 (scaled -9), rep +6
    };

    const next = applyChoice(base, pack, 'left');
    // 原本 -10 -> 砍一刀省 5 变 -5 且扣 2 口碑 -> 黑红印钞机感知到掉 2 口碑立刻反赚 +2 -> 净 -3 => 47!
    expect(next.stats.cash).toBe(47);
    const triggers = next.lastResolution?.augmentTriggers ?? [];
    expect(triggers.some((t) => t.includes('砍一刀'))).toBe(true);
    expect(triggers.some((t) => t.includes('黑红印钞'))).toBe(true);
  });
});

describe('Seam 3: 极简怒气槽掀桌与极简 1 句话规则', () => {
  it('口碑/心态冲到 100 不再暴毙；怒气攒满 3 格可随时一键掀桌，掀桌战神 2 格即满且必爆热搜', () => {
    const pack = getPackById('milktea');
    let state: GameState = {
      ...createInitialState(pack, { seedCode: '3030' }),
      day: 3,
      stats: { cash: 55, rep: 100, hygiene: 100, sanity: 100 },
      currentEventId: 'mt_boss_rent',
    };
    expect(evaluateEnding(state, pack)).toBeNull();

    // 开局怒气 1/3 -> 不能掀桌
    expect(state.rage).toBe(1);
    expect(canTableFlip(state)).toBe(false);

    // 攒满怒气 3/3 -> 可掀桌，掀后怒气归零
    state = { ...state, rage: 3 };
    expect(canTableFlip(state)).toBe(true);
    state = applyTableFlip(state, pack);
    expect(state.rage).toBe(0);
    expect(state.flipsUsed).toBe(1);

    // 选「掀桌战神」立刻 2/2 满怒气且 100% 爆热搜 +¥8k
    state = {
      ...state,
      stats: { cash: 50, rep: 50, hygiene: 60, sanity: 50 },
      pendingAugmentOffer: { day: 3, choices: ['hex_flip_king'], rerollsLeft: 0 },
    };
    state = selectAugment(state, 'hex_flip_king');
    expect(state.rageMax).toBe(2);
    expect(state.rage).toBe(2);
    expect(canTableFlip(state)).toBe(true);
    const afterKingFlip = applyTableFlip(state, pack);
    expect(afterKingFlip.lastResolution?.viral).toBe(true);
    expect(afterKingFlip.stats.cash).toBeGreaterThan(50);
  });
});
