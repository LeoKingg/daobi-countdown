import { describe, expect, it } from 'vitest';
import {
  applyChoice,
  applyRevive,
  applyTableFlip,
  buildRunSummary,
  canRevive,
  createInitialState,
  evaluateEnding,
  getEventById,
  grantRefillFlip,
  STAT_KEYS,
} from '../src/core/engine';
import { createDemoAdapter } from '@dy/shared-monetization';
import { encodeQrMatrix } from '@dy/shared-poster';
import { normalizeSeedCode } from '@dy/shared-rng';
import {
  getPackById,
  resolvePackWithSponsor,
  SHOP_PACKS,
} from '../src/data/packs';
import type { EndingKey } from '../src/data/types';

const ALL_ENDING_KEYS: EndingKey[] = [
  'cash_zero',
  'cash_max',
  'rep_zero',
  'rep_max',
  'hygiene_zero',
  'sanity_zero',
  'sanity_max',
  'survived_30',
];

describe('ShopPack 数据完整性与防重校验', () => {
  it('内置门店包事件规模足够撑满 30 天不撞车', () => {
    expect(SHOP_PACKS.length).toBeGreaterThanOrEqual(2);
    const mt = getPackById('milktea');
    const bbq = getPackById('bbq');
    expect(mt.events.length).toBeGreaterThanOrEqual(60);
    expect(bbq.events.length).toBeGreaterThanOrEqual(38);
  });

  it('所有门店包均无重复 ID、无悬空连锁引用，且所有翻车结局均配有专属续命剧情', () => {
    for (const pack of SHOP_PACKS) {
      const ids = new Set<string>();
      for (const ev of pack.events) {
        expect(ids.has(ev.id), `重复事件 ID: ${ev.id}`).toBe(false);
        ids.add(ev.id);
        expect(ev.title.trim().length).toBeGreaterThan(0);
        expect(ev.body.trim().length).toBeGreaterThan(0);
        expect(ev.left.label.trim().length).toBeGreaterThan(0);
        expect(ev.right.label.trim().length).toBeGreaterThan(0);
      }

      for (const ev of pack.events) {
        for (const choice of [ev.left, ev.right]) {
          if (choice.chainEventId) {
            expect(
              ids.has(choice.chainEventId),
              `悬空连锁引用: ${ev.id} -> ${choice.chainEventId}`
            ).toBe(true);
          }
        }
      }

      for (const key of ALL_ENDING_KEYS) {
        const ending = pack.endings[key];
        expect(ending).toBeDefined();
        expect(ending.roastTags.length).toBe(3);
        if (!ending.victory) {
          expect(ending.reviveCopy?.title.length).toBeGreaterThan(0);
          expect(ending.reviveCopy?.buttonLabel.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('30 天完整对局内不重复抽取常规事件（奶茶店 & 烧烤摊）', () => {
    for (const pack of SHOP_PACKS) {
      let state = createInitialState(pack, { seedCode: '8848' });
      const seenRegular = new Set<string>();
      for (let i = 0; i < 29; i += 1) {
        const ev = getEventById(pack, state.currentEventId);
        expect(ev).not.toBeNull();
        if (ev && !ev.boss && !ev.chainOnly) {
          expect(seenRegular.has(ev.id), `${pack.id} 抽到重复事件: ${ev.id}`).toBe(false);
          seenRegular.add(ev.id);
        }
        state = {
          ...state,
          stats: { cash: 50, rep: 50, hygiene: 60, sanity: 50 },
        };
        state = applyChoice(state, pack, i % 2 === 0 ? 'left' : 'right');
      }
      expect(state.day).toBe(30);
    }
  });
});

describe('确定性 PRNG 与挑战口令', () => {
  it('相同挑战口令应抽到完全一致的事件序列', () => {
    const pack = getPackById('milktea');
    let a = createInitialState(pack, { seedCode: '4821', shopName: '测试茶铺' });
    let b = createInitialState(pack, { seedCode: '4821', shopName: '测试茶铺' });

    for (let i = 0; i < 6; i += 1) {
      expect(a.currentEventId).toBe(b.currentEventId);
      expect(a.stats).toEqual(b.stats);
      a = applyChoice(a, pack, i % 2 === 0 ? 'left' : 'right');
      b = applyChoice(b, pack, i % 2 === 0 ? 'left' : 'right');
    }
  });

  it('normalizeSeedCode 正确补零并过滤非数字', () => {
    expect(normalizeSeedCode('#42')).toBe('0042');
    expect(normalizeSeedCode('abc98765')).toBe('8765');
  });
});

describe('核心状态机：Boss日、连锁、掀桌、复活与盈利评级', () => {
  it('第 5 天准确调度 Boss 大事件', () => {
    const pack = getPackById('milktea');
    let state = createInitialState(pack, { seedCode: '1234' });
    for (let i = 0; i < 4; i += 1) {
      state = {
        ...state,
        stats: { cash: 50, rep: 50, hygiene: 60, sanity: 50 },
      };
      state = applyChoice(state, pack, 'left');
    }
    expect(state.day).toBe(5);
    expect(getEventById(pack, state.currentEventId)?.boss).toBe(true);
  });

  it('连锁事件按延迟天数弹出', () => {
    const pack = getPackById('milktea');
    let state = createInitialState(pack, { seedCode: '2026' });
    state = {
      ...state,
      day: 1,
      stats: { cash: 50, rep: 50, hygiene: 60, sanity: 50 },
      currentEventId: 'mt_01_expired_boba',
    };
    state = applyChoice(state, pack, 'right');
    expect(state.lastResolution?.chainTriggered).toBe(true);

    state = { ...state, stats: { cash: 50, rep: 50, hygiene: 60, sanity: 50 } };
    state = applyChoice(state, pack, 'left');
    expect(state.day).toBe(3);
    expect(state.currentEventId).toBe('mt_chain_spoiled');
  });

  it('掀桌 Joker 房东涨租写入流水明细，且持有掀桌战神时稳赚进账', () => {
    const pack = getPackById('milktea');
    let state = createInitialState(pack, { seedCode: '7777' });
    state = {
      ...state,
      pendingAugmentOffer: null,
      augments: ['hex_flip_king'],
      rage: 2,
      rageMax: 2,
      currentEventId: 'mt_boss_rent',
      stats: { cash: 50, rep: 50, hygiene: 60, sanity: 50 },
    };

    state = applyTableFlip(state, pack);
    expect(state.rage).toBe(0);
    expect(state.stats.cash).toBeGreaterThan(50);
    expect(state.timelineLog.length).toBeGreaterThan(0);
    expect(grantRefillFlip(state).rage).toBe(2);
  });

  it('极简结局规则、专属复活文案与盈利不喊“小亏”校验', () => {
    const pack = getPackById('bbq');
    const base = createInitialState(pack, { seedCode: '9001' });

    // v3.0 极简规则：口碑/卫生/心态满 100 均不倒闭，只有归零才倒闭！
    expect(evaluateEnding({ ...base, stats: { ...base.stats, hygiene: 100 } }, pack)).toBeNull();
    expect(evaluateEnding({ ...base, stats: { ...base.stats, rep: 100 } }, pack)).toBeNull();
    expect(evaluateEnding({ ...base, stats: { ...base.stats, sanity: 100 } }, pack)).toBeNull();
    expect(evaluateEnding({ ...base, stats: { ...base.stats, rep: 0 } }, pack)).toBe('rep_zero');
    expect(evaluateEnding({ ...base, stats: { ...base.stats, cash: 100 } }, pack)).toBe('cash_max');

    // Rep 0 failure with ¥47,000 net profit (> ¥35,000 initial) must NOT say 小亏当赢
    const collapsed = {
      ...base,
      day: 12,
      peakCash: 47,
      stats: { cash: 47, rep: 0, hygiene: 60, sanity: 50 },
      endingKey: 'rep_zero' as const,
    };
    expect(canRevive(collapsed, pack)).toBe(true);
    const summary = buildRunSummary(collapsed, pack);
    expect(summary.rankTitle).not.toContain('小亏');
    expect(summary.goldenReceipt).toBe(false);

    const revived = applyRevive(collapsed, pack);
    expect(revived.stats.rep).toBeGreaterThanOrEqual(35);
    for (const k of STAT_KEYS) {
      expect(revived.stats[k]).toBeGreaterThanOrEqual(35);
    }
  });
});

describe('品牌定制动态注入、防刷核销码与真实二维码', () => {
  it('赞助品牌动态注入事件文案并生成唯一防刷码与有效二维码矩阵', async () => {
    const basePack = getPackById('bbq');
    const sponsored = resolvePackWithSponsor(basePack, {
      enabled: true,
      brandName: '青岛鲜啤',
      awningText: '青岛鲜啤 · 撸串必配冰啤',
      couponTitle: '凭小票免费领 1 瓶精酿',
      couponCode: 'BEER',
      couponUrl: 'https://example.com/beer',
    });

    const promoEv = getEventById(sponsored, 'bbq_03_beer_promo');
    expect(promoEv?.title).toContain('青岛鲜啤');
    expect(promoEv?.body).toContain('青岛鲜啤');

    const s = {
      ...createInitialState(sponsored, { seedCode: '5566', shopName: '夜市大王' }),
      day: 16,
      peakCash: 78,
      endingKey: 'cash_zero' as const,
    };
    const summary = buildRunSummary(s, sponsored);
    expect(summary.uniqueCouponCode).toMatch(/^BEER-66[0-9A-F]{3}$/);

    const qr = encodeQrMatrix(sponsored.sponsor.couponUrl || summary.uniqueCouponCode);
    expect(qr.length).toBeGreaterThanOrEqual(21);
    expect(qr[0].length).toBe(qr.length);
    // Top-left finder corner must be dark
    expect(qr[0][0]).toBe(true);
    expect(qr[3][3]).toBe(true);

    const adapter = createDemoAdapter();
    expect((await adapter.requestReward('revive')).granted).toBe(true);
  });
});
