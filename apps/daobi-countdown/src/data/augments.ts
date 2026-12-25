import type { AugmentDef } from './types';

export const AUGMENT_POOL: AugmentDef[] = [
  // ==================== 🌈 PRISMATIC (彩色 · 彻底改写玩法) ====================
  {
    id: 'hex_gambler',
    name: '赌狗狂欢',
    tier: 'prismatic',
    icon: '🎲',
    buildTag: '暴击流',
    desc: '所有进账 50% 直接翻倍，50% 翻车倒扣！',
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

  // ==================== 🟡 GOLD (金色 · 套娃放大器) ====================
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
    name: '欧皇附体',
    tier: 'gold',
    icon: '🍀',
    buildTag: '欧皇流',
    desc: '豪赌选项暴击率翻倍，翻车率暴降！',
  },
  {
    id: 'hex_boss_hunter',
    name: '热搜体质',
    tier: 'gold',
    icon: '📱',
    buildTag: '爆梗流',
    desc: '每过 Boss 日或连锁事件，白领 ¥10,000！',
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

  // ==================== ⚪ SILVER (银色 · 一眼懂的护航) ====================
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
];

export function getAugmentById(id: string): AugmentDef | undefined {
  return AUGMENT_POOL.find((a) => a.id === id);
}
