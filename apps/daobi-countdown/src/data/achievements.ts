import type { GameState, ShopPack } from './types';

export interface AchievementDef {
  id: string;
  icon: string;
  name: string;
  desc: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'ach_first_flip',
    icon: '💥',
    name: '掀桌艺术家',
    desc: '首次攒满怒气掀桌发疯',
  },
  {
    id: 'ach_rep_boom',
    icon: '🔥',
    name: '全城顶流',
    desc: '口碑攒满 100 触发全城排队爆单',
  },
  {
    id: 'ach_hyg_gold',
    icon: '✨',
    name: '模范金店',
    desc: '卫生攒满 100 拿下街道办补贴',
  },
  {
    id: 'ach_san_zen',
    icon: '😎',
    name: '悟道大师',
    desc: '心态攒满 100 触发老板悟道',
  },
  {
    id: 'ach_combo_2',
    icon: '⚡',
    name: '套娃印钞机',
    desc: '单回合同时触发 2 个以上海克斯',
  },
  {
    id: 'ach_ipo_win',
    icon: '🏆',
    name: '敲钟上市',
    desc: '资金冲上 ¥100,000 暴富上市',
  },
  {
    id: 'ach_survive_30',
    icon: '👑',
    name: '街区常青树',
    desc: '硬扛满 30 天稳健通关',
  },
  {
    id: 'ach_speed_die',
    icon: '🪦',
    name: '创业体验卡',
    desc: '开业 7 天内火速光速倒闭',
  },
  {
    id: 'ach_black_red',
    icon: '😈',
    name: '黑红之王',
    desc: '触发「黑红印钞机」越骂越赚',
  },
  {
    id: 'ach_bbq_boss',
    icon: '🍢',
    name: '夜市扛把子',
    desc: '用「深夜烧烤摊」通关或上市',
  },
];

export function getAchievementById(id: string): AchievementDef | undefined {
  return ACHIEVEMENTS.find((a) => a.id === id);
}

/**
 * 纯函数检测：根据当前状态变化，返回本步新达成的成就 ID 列表
 */
export function evaluateNewAchievements(
  state: GameState,
  pack: ShopPack,
  alreadyUnlocked: string[]
): string[] {
  const has = (id: string) => alreadyUnlocked.includes(id);
  const earned: string[] = [];
  const grant = (id: string) => {
    if (!has(id) && !earned.includes(id)) earned.push(id);
  };

  const res = state.lastResolution;
  if (state.flipsUsed > 0 || res?.action === 'flip') {
    grant('ach_first_flip');
  }
  if (res?.overdriveEvents?.includes('rep_boom')) {
    grant('ach_rep_boom');
  }
  if (res?.overdriveEvents?.includes('hyg_gold')) {
    grant('ach_hyg_gold');
  }
  if (res?.overdriveEvents?.includes('san_zen')) {
    grant('ach_san_zen');
  }
  if ((res?.augmentTriggers?.length ?? 0) >= 2) {
    grant('ach_combo_2');
  }
  if (res?.augmentTriggers?.some((t) => t.includes('黑红印钞'))) {
    grant('ach_black_red');
  }
  if (state.endingKey === 'cash_max') {
    grant('ach_ipo_win');
  }
  if (state.endingKey === 'survived_30') {
    grant('ach_survive_30');
  }
  if (state.endingKey && !pack.endings[state.endingKey].victory && state.day <= 7) {
    grant('ach_speed_die');
  }
  if (state.endingKey && pack.endings[state.endingKey].victory && pack.id === 'bbq') {
    grant('ach_bbq_boss');
  }

  return earned;
}
