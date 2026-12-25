import type { AugmentDef } from './types';

export const AUGMENT_POOL: AugmentDef[] = [
  // ==================== 🌈 PRISMATIC (彩色 · 6 个 · 明确数字公式) ====================
  {
    id: 'hex_gambler',
    name: '赌狗狂欢',
    tier: 'prismatic',
    icon: '🎲',
    buildTag: '暴击',
    desc: '进账50%翻倍，50%倒扣45%',
  },
  {
    id: 'hex_black_red',
    name: '黑红印钞',
    tier: 'prismatic',
    icon: '🔥',
    buildTag: '黑红',
    desc: '每掉 1 点口碑，反赚 ¥1,000',
  },
  {
    id: 'hex_flip_king',
    name: '掀桌战神',
    tier: 'prismatic',
    icon: '💥',
    buildTag: '掀桌',
    desc: '2 格怒气必上热搜，再赚 ¥8,000',
  },
  {
    id: 'hex_chaotic_aram',
    name: '随机奇遇',
    tier: 'prismatic',
    icon: '🎰',
    buildTag: '奇遇',
    desc: '每天随机 ±¥7k / 口碑 / 心态',
  },
  {
    id: 'hex_leverage',
    name: '先借后还',
    tier: 'prismatic',
    icon: '🏦',
    buildTag: '速通',
    desc: '立刻 +¥25k，每 5 天还债 ¥6k',
  },
  {
    id: 'hex_golden_touch',
    name: '点石成金',
    tier: 'prismatic',
    icon: '✨',
    buildTag: '印钞',
    desc: '所有资金进账永久额外 +35%',
  },

  // ==================== 🟡 GOLD (金色 · 6 个 · 明确数字公式) ====================
  {
    id: 'hex_pdd_discount',
    name: '砍一刀',
    tier: 'gold',
    icon: '✂️',
    buildTag: '省钱',
    desc: '花钱打 5 折，每次扣 2 点口碑',
  },
  {
    id: 'hex_lucky_dice',
    name: '好运锦鲤',
    tier: 'gold',
    icon: '🍀',
    buildTag: '运气',
    desc: '花钱/受气时 35% 白捡 ¥6,000',
  },
  {
    id: 'hex_boss_hunter',
    name: '热搜体质',
    tier: 'gold',
    icon: '📱',
    buildTag: '流量',
    desc: '过交租日/连锁事件白领 ¥10k',
  },
  {
    id: 'hex_street_cat',
    name: '招财肥橘',
    tier: 'gold',
    icon: '🐱',
    buildTag: '萌宠',
    desc: '每天口碑+2 心态+1，卫生少扣半',
  },
  {
    id: 'hex_iced_americano',
    name: '冰美式',
    tier: 'gold',
    icon: '☕',
    buildTag: '稳健',
    desc: '花钱或回心态时，返现 ¥4,000',
  },
  {
    id: 'hex_traffic_king',
    name: '网红神店',
    tier: 'gold',
    icon: '👑',
    buildTag: '网红',
    desc: '口碑 ≥65 时，每天躺赚 ¥4,000',
  },

  // ==================== ⚪ SILVER (银色 · 6 个 · 明确数字公式) ====================
  {
    id: 'hex_startup_grant',
    name: '创业补贴',
    tier: 'silver',
    icon: '🧧',
    buildTag: '领钱',
    desc: '立刻白拿 ¥10,000 启动金',
  },
  {
    id: 'hex_clean_freak',
    name: '强迫症',
    tier: 'silver',
    icon: '🧹',
    buildTag: '干净',
    desc: '立刻卫生 +18，每 2 天再 +3',
  },
  {
    id: 'hex_thick_skin',
    name: '厚脸皮',
    tier: 'silver',
    icon: '🛡️',
    buildTag: '抗压',
    desc: '所有心态扣分直接减少 50%',
  },
  {
    id: 'hex_word_of_mouth',
    name: '老客力挺',
    tier: 'silver',
    icon: '📣',
    buildTag: '口碑',
    desc: '立刻口碑 +12，低于35自动 +5',
  },
  {
    id: 'hex_extra_revive',
    name: '免死金牌',
    tier: 'silver',
    icon: '🛟',
    buildTag: '保命',
    desc: '本局救急续命机会额外 +1 次',
  },
  {
    id: 'hex_steady_hands',
    name: '熟客小费',
    tier: 'silver',
    icon: '🧤',
    buildTag: '稳定',
    desc: '每天打烊固定多赚 ¥2,000',
  },
];

export function getAugmentById(id: string): AugmentDef | undefined {
  return AUGMENT_POOL.find((a) => a.id === id);
}
