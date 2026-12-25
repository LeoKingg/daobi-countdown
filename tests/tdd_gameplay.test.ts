import { describe, expect, it } from 'vitest';
import {
  applyChoice,
  applyTableFlip,
  buildRunSummary,
  canRefillFlip,
  canTableFlip,
  createInitialState,
  evaluateEnding,
  getDailyUpkeep,
  getPendingAugmentOffer,
  grantRefillFlip,
  rerollAugmentOffer,
  selectAugment,
} from '../src/core/engine';
import { getPackById } from '../src/data/packs';
import type { GameState } from '../src/data/types';

describe('Seam 1: 日常运营消耗与风险博弈', () => {
  it('每日营业扣除递增的固定房租水电（Day 1-10: -2, Day 11-20: -3, Day 21+: -4）', () => {
    const pack = getPackById('milktea');
    expect(getDailyUpkeep(1)).toBe(2);
    expect(getDailyUpkeep(10)).toBe(2);
    expect(getDailyUpkeep(11)).toBe(3);
    expect(getDailyUpkeep(21)).toBe(4);

    // Pick a choice with zero cash effect (mt_06_secret_recipe left: sanity +8, rep +6)
    let state = createInitialState(pack, { seedCode: '1111' });
    state = {
      ...state,
      day: 1,
      stats: { cash: 50, rep: 50, hygiene: 60, sanity: 50 },
      currentEventId: 'mt_06_secret_recipe',
    };
    const next = applyChoice(state, pack, 'left');
    // Zero cash card minus Day 1 upkeep (-2) => 48
    expect(next.stats.cash).toBe(48);
    expect(next.lastResolution?.upkeepPaid).toBe(2);
  });

  it('高利润贪婪选项不再 100% 稳赚，按确定性随机触发暴击、常规或翻车倒扣', () => {
    const pack = getPackById('milktea');
    const seen = new Map<string, number>();

    for (let i = 1000; i < 1040; i += 1) {
      let state = createInitialState(pack, { seedCode: String(i) });
      state = {
        ...state,
        day: 2,
        stats: { cash: 50, rep: 50, hygiene: 60, sanity: 50 },
        currentEventId: 'mt_01_expired_boba', // right: raw cash +14 (greedy)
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

describe('Seam 2: 海克斯强化三选一与流派构筑', () => {
  it('开局第 1 天与第 7 天弹出 3 选 1 海克斯，支持每轮 1 次刷新，选择后记录并写入结业摘要', () => {
    const pack = getPackById('milktea');
    let state = createInitialState(pack, { seedCode: '4321' });

    const offer1 = getPendingAugmentOffer(state);
    expect(offer1).not.toBeNull();
    expect(offer1!.choices.length).toBe(3);
    expect(new Set(offer1!.choices).size).toBe(3);
    expect(offer1!.rerollsLeft).toBe(1);

    // Reroll once -> gets 3 valid choices, rerollsLeft becomes 0
    state = rerollAugmentOffer(state);
    const afterReroll = getPendingAugmentOffer(state)!;
    expect(afterReroll.rerollsLeft).toBe(0);
    expect(afterReroll.choices.length).toBe(3);

    // Second reroll is a no-op
    const sameOffer = rerollAugmentOffer(state);
    expect(getPendingAugmentOffer(sameOffer)?.choices).toEqual(afterReroll.choices);

    // Select first offered augment
    const pickedId = afterReroll.choices[0];
    state = selectAugment(state, pickedId);
    expect(getPendingAugmentOffer(state)).toBeNull();
    expect(state.augments).toContain(pickedId);

    // Summary exposes selected augments for the receipt
    const summary = buildRunSummary({ ...state, endingKey: 'cash_zero' }, pack);
    expect(summary.augments.map((a) => a.id)).toContain(pickedId);

    // Advance cleanly to Day 7 -> triggers second augment offer without duplicates
    for (let d = 1; d < 7; d += 1) {
      state = {
        ...state,
        stats: { cash: 55, rep: 50, hygiene: 60, sanity: 50 },
      };
      state = applyChoice(state, pack, 'left');
    }
    expect(state.day).toBe(7);
    const offer2 = getPendingAugmentOffer(state);
    expect(offer2).not.toBeNull();
    expect(offer2!.choices).not.toContain(pickedId);
  });

  it('海克斯真实改写核心规则：黑红吃钱、已读乱回免佛系、高利贷加日耗、洁癖高溢价、砍一刀半价', () => {
    const pack = getPackById('milktea');
    const base = {
      ...createInitialState(pack, { seedCode: '2026' }),
      pendingAugmentOffer: null,
      day: 2,
      stats: { cash: 50, rep: 50, hygiene: 60, sanity: 50 },
    };

    // 1. 黑红也是红: mt_08_zero_sugar_sweet right has rep -8 (scaled -5), cash 0
    // Normally cash: 50 - 2 upkeep = 48. With hex_black_red: +5 cash => 53!
    const blackRed = applyChoice(
      { ...base, augments: ['hex_black_red'], currentEventId: 'mt_08_zero_sugar_sweet' },
      pack,
      'right'
    );
    expect(blackRed.stats.cash).toBe(53);
    expect(blackRed.lastResolution?.augmentTriggers?.some((t) => t.includes('黑红'))).toBe(true);

    // 2. 已读乱回: sanity=100 no longer triggers sanity_max collapse
    expect(
      evaluateEnding(
        { ...base, augments: ['hex_zen_immune'], stats: { ...base.stats, sanity: 100 } },
        pack
      )
    ).toBeNull();

    // 3. 高利贷杠杆: daily upkeep +3 (Day 1: 2 + 3 = 5)
    expect(getDailyUpkeep(1, ['hex_leverage'])).toBe(5);

    // 4. 洁癖高溢价: hygiene 85 + positive cash card (mt_16_tiktok_groupbuy right: raw cash +10 -> scaled +6)
    // Normal: 50 + 6 - 2 = 54; With 1.5x clean premium (+9): 50 + 9 - 2 = 57
    const cleanRich = applyChoice(
      {
        ...base,
        augments: ['hex_clean_premium'],
        stats: { cash: 50, rep: 50, hygiene: 85, sanity: 50 },
        currentEventId: 'mt_16_tiktok_groupbuy',
      },
      pack,
      'right'
    );
    expect(cleanRich.stats.cash).toBe(57);

    // 5. 拼多多砍一刀: mt_12_sealer_broken left has raw cash -12 (scaled -9)
    // Halved cost -> -4, minus 2 upkeep -> 44 instead of 39!
    const discounted = applyChoice(
      {
        ...base,
        augments: ['hex_pdd_discount'],
        currentEventId: 'mt_12_sealer_broken',
      },
      pack,
      'left'
    );
    expect(discounted.stats.cash).toBe(44);
  });
});

describe('Seam 3: 掀桌发疯限次、冷却、55/45 风险与防佛系封顶', () => {
  it('普通局最多补卡 1 次，掀桌后触发 2 天冷却且精神恢复封顶 82 不触发佛系暴毙', () => {
    const pack = getPackById('milktea');
    let state: GameState = {
      ...createInitialState(pack, { seedCode: '3030' }),
      pendingAugmentOffer: null,
      day: 3,
      stats: { cash: 55, rep: 50, hygiene: 65, sanity: 80 },
      currentEventId: 'mt_boss_rent',
    };

    expect(canTableFlip(state)).toBe(true);
    state = applyTableFlip(state, pack);
    expect(state.flipsLeft).toBe(0);
    // Sanity must never exceed 82 from flipping (no accidental Zen Overheat!)
    expect(state.stats.sanity).toBeLessThanOrEqual(82);
    expect(state.endingKey).toBeNull();

    // Refill once works, but during 2-day cooldown canTableFlip is false!
    expect(canRefillFlip(state)).toBe(true);
    state = grantRefillFlip(state);
    expect(state.flipsLeft).toBe(1);
    expect(canTableFlip(state)).toBe(false);
    const blocked = applyTableFlip(state, pack);
    expect(blocked.turnCount).toBe(state.turnCount);

    // Advance past cooldown -> can flip again, then second refill is blocked!
    state = { ...state, day: state.flipCooldownUntilDay + 1, stats: { cash: 55, rep: 50, hygiene: 65, sanity: 50 } };
    expect(canTableFlip(state)).toBe(true);
    state = applyTableFlip(state, pack);
    expect(state.flipsLeft).toBe(0);
    expect(canRefillFlip(state)).toBe(false);
    expect(grantRefillFlip(state).flipsLeft).toBe(0);
  });

  it('无海克斯掀桌存在 55/45 爆热搜与砸店翻车双分支；有「狂暴掀桌王」则 100% 暴击热搜并加钱', () => {
    const pack = getPackById('milktea');
    let sawViral = false;
    let sawDisaster = false;

    for (let i = 2000; i < 2040; i += 1) {
      const s = {
        ...createInitialState(pack, { seedCode: String(i) }),
        pendingAugmentOffer: null,
        day: 3,
        stats: { cash: 55, rep: 50, hygiene: 65, sanity: 50 },
        currentEventId: 'mt_03_overnight_return',
      };
      const res = applyTableFlip(s, pack);
      if (res.lastResolution?.viral) sawViral = true;
      else sawDisaster = true;
    }
    expect(sawViral).toBe(true);
    expect(sawDisaster).toBe(true);

    // With hex_flip_king: 100% guaranteed viral across all tested seeds!
    for (let i = 2000; i < 2015; i += 1) {
      const s = {
        ...createInitialState(pack, { seedCode: String(i) }),
        pendingAugmentOffer: null,
        day: 3,
        flipsLeft: 2,
        augments: ['hex_flip_king'],
        stats: { cash: 50, rep: 50, hygiene: 65, sanity: 50 },
        currentEventId: 'mt_03_overnight_return',
      };
      const res = applyTableFlip(s, pack);
      expect(res.lastResolution?.viral).toBe(true);
      expect(res.stats.cash).toBeGreaterThan(50);
    }
  });
});
