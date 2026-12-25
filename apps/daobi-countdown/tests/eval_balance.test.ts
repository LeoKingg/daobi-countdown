import { describe, expect, it } from 'vitest';
import {
  applyChoice,
  createInitialState,
  getEventById,
  getPendingAugmentOffer,
  selectAugment,
} from '../src/core/engine';
import { getPackById } from '../src/data/packs';
import type { EndingKey, GameState, ShopPack } from '../src/data/types';

type BotStrategy = 'greedy' | 'balanced';

function pickBotSide(state: GameState, pack: ShopPack, strategy: BotStrategy): 'left' | 'right' {
  const ev = getEventById(pack, state.currentEventId);
  if (!ev) return 'left';

  if (strategy === 'greedy') {
    const lc = ev.left.effects.cash ?? 0;
    const rc = ev.right.effects.cash ?? 0;
    return lc >= rc ? 'left' : 'right';
  }

  const score = (eff: Partial<Record<'cash' | 'rep' | 'hygiene' | 'sanity', number>>) => {
    const s = state.stats;
    const cash = s.cash + (eff.cash ?? 0);
    const rep = s.rep + (eff.rep ?? 0);
    const hyg = s.hygiene + (eff.hygiene ?? 0);
    const san = s.sanity + (eff.sanity ?? 0);
    const penalty =
      (cash < 18 ? -65 : 0) +
      (rep < 18 ? -55 : 0) +
      (hyg < 20 ? -55 : 0) +
      (san < 18 ? -55 : 0);
    return cash * 0.7 + (rep + hyg + san) * 0.15 + penalty;
  };
  return score(ev.left.effects) >= score(ev.right.effects) ? 'left' : 'right';
}

function simulateRuns(pack: ShopPack, strategy: BotStrategy, runs: number) {
  let wins = 0;
  let earlyGreedyIpo = 0;
  let totalDays = 0;
  const endings: Partial<Record<EndingKey, number>> = {};

  for (let i = 0; i < runs; i += 1) {
    let s = createInitialState(pack, { seedCode: String((i * 37 + 1000) % 10000) });
    while (!s.endingKey && s.turnCount < 35) {
      const offer = getPendingAugmentOffer(s);
      if (offer) {
        s = selectAugment(s, offer.choices[0]);
      }
      const side = pickBotSide(s, pack, strategy);
      s = applyChoice(s, pack, side);
    }
    totalDays += s.day;
    if (s.endingKey) {
      endings[s.endingKey] = (endings[s.endingKey] ?? 0) + 1;
      if (pack.endings[s.endingKey].victory) {
        wins += 1;
        if (s.endingKey === 'cash_max' && s.day <= 10) {
          earlyGreedyIpo += 1;
        }
      }
    }
  }

  return {
    avgDays: totalDays / runs,
    winRate: wins / runs,
    earlyIpoRate: earlyGreedyIpo / runs,
    endings,
  };
}

describe('蒙特卡洛 1,000 局数值平衡评测（Eval-Driven Dev）', () => {
  it('盲点挣钱机器人无法轻松碾压上市，且 4 维归零失败与爽赢分布均衡', () => {
    const pack = getPackById('milktea');
    const greedy = simulateRuns(pack, 'greedy', 500);
    const balanced = simulateRuns(pack, 'balanced', 500);

    console.info(
      `[Balance Eval] milktea greedy: avgDays=${greedy.avgDays.toFixed(1)}, winRate=${(greedy.winRate * 100).toFixed(1)}%, earlyIPO=${(greedy.earlyIpoRate * 100).toFixed(1)}%`,
      greedy.endings
    );
    console.info(
      `[Balance Eval] milktea balanced: avgDays=${balanced.avgDays.toFixed(1)}, winRate=${(balanced.winRate * 100).toFixed(1)}%`,
      balanced.endings
    );

    expect(greedy.earlyIpoRate).toBeLessThan(0.05);
    expect(balanced.winRate).toBeGreaterThan(greedy.winRate);
    expect(greedy.avgDays).toBeGreaterThanOrEqual(8);
    expect(greedy.avgDays).toBeLessThanOrEqual(25);
    expect(balanced.avgDays).toBeGreaterThanOrEqual(10);
  });
});
