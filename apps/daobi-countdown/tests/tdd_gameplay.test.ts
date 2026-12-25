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
import { evaluateNewAchievements } from '../src/data/achievements';
import { getAugmentById } from '../src/data/augments';
import { getPackById } from '../src/data/packs';
import type { GameState } from '../src/data/types';

describe('Seam 1: 极简交租节奏与无突兀豪赌（仅赌狗海克斯触发）', () => {
  it('日常不暗扣房租，仅在每 5 天交租日统一结算，资本对赌额外还债', () => {
    expect(getDailyUpkeep(1)).toBe(0);
    expect(getDailyUpkeep(4)).toBe(0);
    expect(getDailyUpkeep(5)).toBe(11);
    expect(getDailyUpkeep(10)).toBe(14);
    expect(getDailyUpkeep(15)).toBe(17);
    expect(getDailyUpkeep(20)).toBe(20);
    expect(getDailyUpkeep(5, ['hex_leverage'])).toBe(17);

    const pack = getPackById('milktea');
    let state = createInitialState(pack, { seedCode: '1111' });
    state = {
      ...state,
      day: 1,
      stats: { cash: 50, rep: 50, hygiene: 60, sanity: 50 },
      currentEventId: 'mt_06_secret_recipe',
    };
    const next = applyChoice(state, pack, 'left');
    expect(next.stats.cash).toBe(50);
    expect(next.lastResolution?.upkeepPaid).toBe(0);
  });

  it('普通局滑卡不会突兀触发“赌一把”；仅在主动装配「赌狗狂欢」海克斯后变为豪赌暴击/翻车', () => {
    const pack = getPackById('milktea');
    const ev = pack.events.find((e) => e.id === 'mt_01_expired_boba')!;
    const normalState = createInitialState(pack, { seedCode: '1000' });
    expect(isRiskyChoice(ev.right, normalState)).toBe(false);

    // 普通局确定性结算，绝不会随机翻车
    const normalAfter = applyChoice(
      {
        ...normalState,
        day: 2,
        stats: { cash: 50, rep: 50, hygiene: 60, sanity: 50 },
        currentEventId: 'mt_01_expired_boba',
      },
      pack,
      'right'
    );
    expect(normalAfter.lastResolution?.rollKind).toBeUndefined();
    expect(normalAfter.stats.cash).toBeGreaterThan(50);

    // 装备「赌狗狂欢」后，进账选项明确标记 isRiskyChoice=true 并按 50/50 触发暴击或翻车
    const gamblerState: GameState = { ...normalState, augments: ['hex_gambler'] };
    expect(isRiskyChoice(ev.right, gamblerState)).toBe(true);

    const seen = new Set<string>();
    for (let i = 1000; i < 1030; i += 1) {
      const s: GameState = {
        ...createInitialState(pack, { seedCode: String(i) }),
        day: 2,
        augments: ['hex_gambler'],
        stats: { cash: 50, rep: 50, hygiene: 60, sanity: 50 },
        currentEventId: 'mt_01_expired_boba',
      };
      const next = applyChoice(s, pack, 'right');
      if (next.lastResolution?.rollKind) {
        seen.add(next.lastResolution.rollKind);
      }
    }
    expect(seen.has('crit')).toBe(true);
    expect(seen.has('backfire')).toBe(true);
  });
});

describe('Seam 2: 开局零弹窗 + 同色同品阶海克斯三选一 + 真·套娃联动', () => {
  it('第 3 天海克斯 3 选 1 必须 100% 同品阶，且免费刷新后依然保持同一品阶且无重复', () => {
    const pack = getPackById('milktea');
    let state = createInitialState(pack, { seedCode: '4321' });
    expect(getPendingAugmentOffer(state)).toBeNull();

    for (let d = 1; d < 3; d += 1) {
      state = { ...state, stats: { cash: 55, rep: 50, hygiene: 60, sanity: 50 } };
      state = applyChoice(state, pack, 'left');
    }
    expect(state.day).toBe(3);

    const offer = getPendingAugmentOffer(state)!;
    expect(offer).not.toBeNull();
    expect(offer.choices.length).toBe(3);
    expect(new Set(offer.choices).size).toBe(3);
    // 3 张卡 100% 同色同品阶！
    for (const id of offer.choices) {
      expect(getAugmentById(id)?.tier).toBe(offer.tier);
    }

    // 免费刷新：严格保持同品阶，且不与旧选项重复！
    state = rerollAugmentOffer(state);
    const afterReroll = getPendingAugmentOffer(state)!;
    expect(afterReroll.rerollsLeft).toBe(0);
    expect(afterReroll.tier).toBe(offer.tier);
    expect(afterReroll.choices.length).toBe(3);
    for (const id of afterReroll.choices) {
      expect(getAugmentById(id)?.tier).toBe(offer.tier);
      expect(offer.choices).not.toContain(id);
    }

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
      currentEventId: 'mt_12_sealer_broken',
    };

    const next = applyChoice(base, pack, 'left');
    // raw -12 * 1.15 = -14 -> 砍一刀省 7 变 -7 且扣 2 口碑 -> 黑红印钞机反赚 +2 -> 净 -5 => 45!
    expect(next.stats.cash).toBe(45);
    const triggers = next.lastResolution?.augmentTriggers ?? [];
    expect(triggers.some((t) => t.includes('砍一刀'))).toBe(true);
    expect(triggers.some((t) => t.includes('黑红印钞'))).toBe(true);
    expect(evaluateNewAchievements(next, pack, [])).toContain('ach_combo_2');
    expect(evaluateNewAchievements(next, pack, [])).toContain('ach_black_red');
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

    expect(state.rage).toBe(1);
    expect(canTableFlip(state)).toBe(false);

    // 攒满怒气 3/3 -> 可掀桌，掀后怒气归零（常规心态下不触发悟道瞬满）
    state = {
      ...state,
      stats: { cash: 55, rep: 50, hygiene: 60, sanity: 60 },
      rage: 3,
    };
    expect(canTableFlip(state)).toBe(true);
    state = applyTableFlip(state, pack);
    expect(state.rage).toBe(0);
    expect(state.flipsUsed).toBe(1);

    state = {
      ...state,
      stats: { cash: 50, rep: 50, hygiene: 60, sanity: 50 },
      pendingAugmentOffer: {
        day: 3,
        tier: 'prismatic',
        choices: ['hex_flip_king'],
        rerollsLeft: 0,
      },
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

describe('Seam 4: 满 100 爆表大福利与成就系统', () => {
  it('口碑/卫生/心态冲满 100 分别触发全城爆单/模范金店/悟道满怒大奖，并自动解锁对应成就', () => {
    const pack = getPackById('milktea');
    // mt_06_secret_recipe left: rep +6 (scaled +4), sanity +8 (scaled +5)
    const repState: GameState = {
      ...createInitialState(pack, { seedCode: '5050' }),
      day: 2,
      stats: { cash: 40, rep: 98, hygiene: 60, sanity: 98 },
      rage: 0,
      currentEventId: 'mt_06_secret_recipe',
    };

    const next = applyChoice(repState, pack, 'left');
    // 同时触发口碑爆表 (+15 cash, rep->70) + 心态爆表 (+8 cash, sanity->70, rage->3)!
    expect(next.stats.rep).toBe(70);
    expect(next.stats.sanity).toBe(70);
    expect(next.stats.cash).toBe(63);
    expect(next.rage).toBe(next.rageMax);
    expect(next.lastResolution?.overdriveEvents).toContain('rep_boom');
    expect(next.lastResolution?.overdriveEvents).toContain('san_zen');

    const earned = evaluateNewAchievements(next, pack, []);
    expect(earned).toContain('ach_rep_boom');
    expect(earned).toContain('ach_san_zen');
  });
});
