import type { AugmentDef } from './types';

export const AUGMENT_POOL: AugmentDef[] = [
  // ==================== 🌈 PRISMATIC (彩色 · 6 个 · 彻底改写玩法) ====================
  {
    id: 'hex_gambler',
    name: '赌狗狂欢',
    tier: 'prismatic',
    icon: '🎲',
    buildTag: '暴击流',
    desc: '所有进账变豪赌：50% 暴击翻倍，50% 翻车倒扣！',
  },
  {
    id: 'hex_black_red',
    name: '黑红印钞机',
    tier: 'prismatic',
    icon: '🔥',
    buildTag: '黑红流',
    desc: '每掉 1 点口碑，反而白赚 ¥1,000！',
  },
  {
    id: 'hex_flip_king',
    name: '掀桌战神',
    tier: 'prismatic',
    icon: '💥',
    buildTag: '掀桌流',
    desc: '2 格怒气就能掀桌，必爆热搜并暴赚 ¥8,000！',
  },
  {
    id: 'hex_chaotic_aram',
    name: '混沌大乱斗',
    tier: 'prismatic',
    icon: '🎰',
    buildTag: '奇遇流',
    desc: '每天打烊额外抽一次随机天降奇遇！',
  },
  {
    id: 'hex_leverage',
    name: '资本对赌',
    tier: 'prismatic',
    icon: '🏦',
    buildTag: '速通流',
    desc: '立刻到账 ¥25,000，每 5 天额外还债 ¥6,000！',
  },
  {
    id: 'hex_golden_touch',
    name: '点石成金',
    tier: 'prismatic',
    icon: '✨',
    buildTag: '印钞流',
    desc: '所有现金进账永久额外暴涨 +35%！',
  },

  // ==================== 🟡 GOLD (金色 · 6 个 · 流派套娃放大器) ====================
  {
    id: 'hex_pdd_discount',
    name: '拼多多砍一刀',
    tier: 'gold',
    icon: '✂️',
    buildTag: '抠门流',
    desc: '所有花钱直接打 5 折，每次扣 2 点口碑！',
  },
  {
    id: 'hex_lucky_dice',
    name: '好运锦鲤',
    tier: 'gold',
    icon: '🍀',
    buildTag: '欧皇流',
    desc: '花钱或受气时 35% 捡钱 +¥6k（赌狗胜率飙升）！',
  },
  {
    id: 'hex_boss_hunter',
    name: '热搜体质',
    tier: 'gold',
    icon: '📱',
    buildTag: '爆梗流',
    desc: '每过交租大考或连锁事件，白领 ¥10,000！',
  },
  {
    id: 'hex_street_cat',
    name: '招财肥橘',
    tier: 'gold',
    icon: '🐱',
    buildTag: '萌宠流',
    desc: '每天 +2 口碑 +1 心态，卫生扣分减半！',
  },
  {
    id: 'hex_iced_americano',
    name: '冰美式续命',
    tier: 'gold',
    icon: '☕',
    buildTag: '稳健流',
    desc: '每次花钱或稳妥选择，返现 ¥4,000！',
  },
  {
    id: 'hex_traffic_king',
    name: '网红打卡地',
    tier: 'gold',
    icon: '👑',
    buildTag: '网红流',
    desc: '口碑 ≥ 65 时，每天打烊躺赚 ¥4,000！',
  },

  // ==================== ⚪ SILVER (银色 · 6 个 · 一眼懂的护航) ====================
  {
    id: 'hex_startup_grant',
    name: '创业补贴',
    tier: 'silver',
    icon: '🧧',
    buildTag: '启动金',
    desc: '立刻白拿 ¥10,000 启动金！',
  },
  {
    id: 'hex_clean_freak',
    name: '强迫症拖把',
    tier: 'silver',
    icon: '🧹',
    buildTag: '卫生流',
    desc: '立刻 +18 卫生，每 2 天自动打扫 +3 卫生！',
  },
  {
    id: 'hex_thick_skin',
    name: '厚脸皮护甲',
    tier: 'silver',
    icon: '🛡️',
    buildTag: '抗压流',
    desc: '所有心态扣分直接减半！',
  },
  {
    id: 'hex_word_of_mouth',
    name: '街坊自来水',
    tier: 'silver',
    icon: '📣',
    buildTag: '口碑流',
    desc: '立刻 +12 口碑，低口碑时自动回血！',
  },
  {
    id: 'hex_extra_revive',
    name: '多一条后路',
    tier: 'silver',
    icon: '🛟',
    buildTag: '保命流',
    desc: '本局救急续命机会额外 +1 次！',
  },
  {
    id: 'hex_steady_hands',
    name: '稳扎稳打',
    tier: 'silver',
    icon: '🧤',
    buildTag: '小费流',
    desc: '每天打烊稳定多赚 ¥2,000 熟客小费！',
  },
];

export function getAugmentById(id: string): AugmentDef | undefined {
  return AUGMENT_POOL.find((a) => a.id === id);
}
