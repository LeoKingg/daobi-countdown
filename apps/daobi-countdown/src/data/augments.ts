import type { AugmentDef } from './types';

export const AUGMENT_POOL: AugmentDef[] = [
  // ==================== 🌈 PRISMATIC (彩色 · 6 个 · 大白话外挂) ====================
  {
    id: 'hex_gambler',
    name: '赌狗狂欢',
    tier: 'prismatic',
    icon: '🎲',
    buildTag: '暴击',
    desc: '赚钱一半翻倍一半亏',
  },
  {
    id: 'hex_black_red',
    name: '黑红印钞',
    tier: 'prismatic',
    icon: '🔥',
    buildTag: '黑红',
    desc: '掉口碑反而赚钱！',
  },
  {
    id: 'hex_flip_king',
    name: '掀桌战神',
    tier: 'prismatic',
    icon: '💥',
    buildTag: '掀桌',
    desc: '2格怒气必爆热搜！',
  },
  {
    id: 'hex_chaotic_aram',
    name: '随机奇遇',
    tier: 'prismatic',
    icon: '🎰',
    buildTag: '奇遇',
    desc: '每天随机天降惊喜！',
  },
  {
    id: 'hex_leverage',
    name: '先借后还',
    tier: 'prismatic',
    icon: '🏦',
    buildTag: '速通',
    desc: '立刻+2.5万，定期还债',
  },
  {
    id: 'hex_golden_touch',
    name: '点石成金',
    tier: 'prismatic',
    icon: '✨',
    buildTag: '印钞',
    desc: '所有赚钱多拿35%！',
  },

  // ==================== 🟡 GOLD (金色 · 6 个 · 大白话外挂) ====================
  {
    id: 'hex_pdd_discount',
    name: '砍一刀',
    tier: 'gold',
    icon: '✂️',
    buildTag: '省钱',
    desc: '所有花钱打5折！',
  },
  {
    id: 'hex_lucky_dice',
    name: '好运锦鲤',
    tier: 'gold',
    icon: '🍀',
    buildTag: '运气',
    desc: '受气时经常白捡钱！',
  },
  {
    id: 'hex_boss_hunter',
    name: '热搜体质',
    tier: 'gold',
    icon: '📱',
    buildTag: '流量',
    desc: '过交租日白领1万！',
  },
  {
    id: 'hex_street_cat',
    name: '招财肥橘',
    tier: 'gold',
    icon: '🐱',
    buildTag: '萌宠',
    desc: '每天涨口碑，少掉卫生',
  },
  {
    id: 'hex_iced_americano',
    name: '冰美式',
    tier: 'gold',
    icon: '☕',
    buildTag: '稳健',
    desc: '花钱时返现4000！',
  },
  {
    id: 'hex_traffic_king',
    name: '网红神店',
    tier: 'gold',
    icon: '👑',
    buildTag: '网红',
    desc: '口碑高每天白赚4千！',
  },

  // ==================== ⚪ SILVER (银色 · 6 个 · 大白话外挂) ====================
  {
    id: 'hex_startup_grant',
    name: '创业补贴',
    tier: 'silver',
    icon: '🧧',
    buildTag: '领钱',
    desc: '立刻白拿1万元！',
  },
  {
    id: 'hex_clean_freak',
    name: '强迫症',
    tier: 'silver',
    icon: '🧹',
    buildTag: '干净',
    desc: '加卫生且自动打扫！',
  },
  {
    id: 'hex_thick_skin',
    name: '厚脸皮',
    tier: 'silver',
    icon: '🛡️',
    buildTag: '抗压',
    desc: '心态扣分直接减半！',
  },
  {
    id: 'hex_word_of_mouth',
    name: '老客力挺',
    tier: 'silver',
    icon: '📣',
    buildTag: '口碑',
    desc: '加口碑且低谷回血！',
  },
  {
    id: 'hex_extra_revive',
    name: '免死金牌',
    tier: 'silver',
    icon: '🛟',
    buildTag: '保命',
    desc: '多1次救急续命！',
  },
  {
    id: 'hex_steady_hands',
    name: '熟客小费',
    tier: 'silver',
    icon: '🧤',
    buildTag: '稳定',
    desc: '每天多赚2000元！',
  },
];

export function getAugmentById(id: string): AugmentDef | undefined {
  return AUGMENT_POOL.find((a) => a.id === id);
}
