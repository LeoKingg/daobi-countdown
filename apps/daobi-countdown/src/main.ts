import './ui/styles.css';

import { bgm, sfx } from '@dy/shared-audio';
import {
  createDemoAdapter,
  loadSponsorOverride,
  saveSponsorOverride,
} from '@dy/shared-monetization';
import { createLocalAnalyticsAdapter } from '@dy/shared-platform';
import {
  generateRandomSeedCode,
  getDailySeedCode,
  normalizeSeedCode,
} from '@dy/shared-rng';
import {
  applyChoice,
  applyRevive,
  applyTableFlip,
  buildRunSummary,
  canRevive,
  canTableFlip,
  cashStatToYuan,
  createInitialState,
  getEventById,
  getPendingAugmentOffer,
  isRiskyChoice,
  rerollAugmentOffer,
  scaleEffectDelta,
  selectAugment,
  STAT_KEYS,
  toggleAllIn,
} from './core/engine';
import {
  loadActiveRun,
  loadPlayerProfile,
  recordRunCompletion,
  saveActiveRun,
  saveUnlockedAchievements,
} from './core/storage';
import {
  ACHIEVEMENTS,
  evaluateNewAchievements,
  getAchievementById,
} from './data/achievements';
import { getAugmentById } from './data/augments';
import { getPackById, resolvePackWithSponsor, SHOP_PACKS } from './data/packs';
import type { GameState, ShopPack, SponsorConfig, StatKey } from './data/types';
import { renderReceiptDataUrlAsync } from './render/receipt';
import { renderShopScene } from './render/scene';

type Screen = 'start' | 'playing' | 'ending';

interface PopFeedback {
  id: number;
  text: string;
  tone: 'pos' | 'neg' | 'crit' | 'flip';
}

interface AppContext {
  screen: Screen;
  selectedPackId: string;
  customShopName: string;
  seedInput: string;
  state: GameState | null;
  showingEndingModal: boolean;
  receiptUrl: string;
  receiptLightboxOpen: boolean;
  settingsDrawerOpen: boolean;
  achievementsDrawerOpen: boolean;
  sponsorOverride: Partial<SponsorConfig> | null;
  sponsorDrawerOpen: boolean;
  pendingLogoDataUrl: string | undefined;
  shakeActive: boolean;
  lastDeltas: Partial<Record<StatKey, number>>;
  popFeedback: PopFeedback | null;
  popSeq: number;
  secretTapCount: number;
  secretTapTimer: number | null;
}

const STAT_ICON: Record<StatKey, string> = {
  cash: '💰',
  rep: '❤️',
  hygiene: '🧹',
  sanity: '🧠',
};

const STAT_LABEL: Record<StatKey, string> = {
  cash: '资金',
  rep: '口碑',
  hygiene: '卫生',
  sanity: '心态',
};

const STAT_TIP: Record<StatKey, string> = {
  cash: '💰 资金：归零破产，攒满 100（¥10万）直接上市！',
  rep: '❤️ 口碑：归零关门，攒满 100 爆单 +¥15,000！',
  hygiene: '🧹 卫生：归零查封，攒满 100 模范奖 +¥10,000！',
  sanity: '🧠 心态：归零跑路，攒满 100 悟道满怒 +¥8,000！',
};

const STAT_COLOR: Record<StatKey, string> = {
  cash: '#EAB308',
  rep: '#EF4444',
  hygiene: '#10B981',
  sanity: '#8B5CF6',
};

const adapter = createDemoAdapter();
const analytics = createLocalAnalyticsAdapter();
const urlParams = new URLSearchParams(window.location.search);
const brandParamOpen = urlParams.get('brand') === '1';

const ctx: AppContext = {
  screen: 'start',
  selectedPackId: SHOP_PACKS[0].id,
  customShopName: SHOP_PACKS[0].defaultNames[0],
  seedInput: getDailySeedCode(),
  state: null,
  showingEndingModal: false,
  receiptUrl: '',
  receiptLightboxOpen: false,
  settingsDrawerOpen: false,
  achievementsDrawerOpen: false,
  sponsorOverride: loadSponsorOverride(),
  sponsorDrawerOpen: brandParamOpen,
  pendingLogoDataUrl: loadSponsorOverride()?.logoDataUrl,
  shakeActive: false,
  lastDeltas: {},
  popFeedback: null,
  popSeq: 0,
  secretTapCount: 0,
  secretTapTimer: null,
};

const appEl = document.getElementById('app')!;

// ==================== 独立 Toast 层（永不触发全局 render） ====================
const toastHost = document.createElement('div');
toastHost.className = 'global-toast-host';
toastHost.innerHTML = `<div class="global-toast-pill" id="global-toast-text"></div>`;
document.body.appendChild(toastHost);
let toastTimer: number | null = null;
let popTimer: number | null = null;

function showToast(text: string, isAchievement = false): void {
  const pill = document.getElementById('global-toast-text');
  if (pill) {
    pill.textContent = text;
    pill.classList.toggle('ach-toast', isAchievement);
  }
  toastHost.classList.add('visible');
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastHost.classList.remove('visible');
  }, isAchievement ? 2800 : 2000);
}

function triggerPop(text: string, tone: PopFeedback['tone']): void {
  ctx.popSeq += 1;
  ctx.popFeedback = { id: ctx.popSeq, text, tone };
  if (popTimer) window.clearTimeout(popTimer);
  const mySeq = ctx.popSeq;
  popTimer = window.setTimeout(() => {
    if (ctx.popSeq === mySeq) {
      ctx.popFeedback = null;
      appEl.querySelector('.comic-float-pop')?.classList.add('fade-out');
    }
  }, 1150);
}

function buildPopFromResolution(state: GameState): { text: string; tone: PopFeedback['tone'] } | null {
  const res = state.lastResolution;
  if (!res) return null;
  if (res.augmentTriggers?.some((t) => t.includes('梭哈大捷'))) {
    return { text: '💰 梭哈×3 赢麻!', tone: 'crit' };
  }
  if (res.augmentTriggers?.some((t) => t.includes('梭哈爆雷'))) {
    return { text: '💀 梭哈爆雷!', tone: 'neg' };
  }
  if (res.overdriveEvents && res.overdriveEvents.length > 0) {
    const first = res.overdriveEvents[0];
    if (first === 'rep_boom') return { text: '🔥 爆单 +1.5万!', tone: 'crit' };
    if (first === 'hyg_gold') return { text: '✨ 金店 +1万!', tone: 'crit' };
    return { text: '😎 悟道满怒!', tone: 'crit' };
  }
  if (res.action === 'flip') {
    return res.viral
      ? { text: '💥 上热搜啦!', tone: 'flip' }
      : { text: '😵 砸坏赔钱!', tone: 'neg' };
  }
  if (res.rollKind === 'crit') {
    const c = res.deltas.cash ?? 0;
    return { text: c > 0 ? `💥 暴击 +¥${c}k!` : '💥 暴击翻倍!', tone: 'crit' };
  }
  if (res.rollKind === 'backfire') return { text: '💀 翻车亏钱!', tone: 'neg' };
  const cash = res.deltas.cash ?? 0;
  if (cash >= 6) return { text: `+¥${cash}k!`, tone: 'pos' };
  if (cash <= -6) return { text: `-¥${Math.abs(cash)}k!`, tone: 'neg' };
  const rep = res.deltas.rep ?? 0;
  if (rep >= 6) return { text: `❤️+${rep}!`, tone: 'pos' };
  if (rep <= -6) return { text: `😡口碑${rep}`, tone: 'neg' };
  const san = res.deltas.sanity ?? 0;
  if (san <= -6) return { text: `🤯心态${san}`, tone: 'neg' };
  if (san >= 6) return { text: `😄心态+${san}`, tone: 'pos' };
  return { text: res.resultText.slice(0, 10), tone: 'pos' };
}

function checkAndNotifyAchievements(state: GameState, pack: ShopPack): void {
  const profile = loadPlayerProfile();
  const newly = evaluateNewAchievements(state, pack, profile.unlockedAchievements);
  if (newly.length === 0) return;
  saveUnlockedAchievements(newly);
  const first = getAchievementById(newly[0]);
  if (first) {
    sfx.playVictory();
    showToast(
      `🏆 新成就：${first.icon} ${first.name}${newly.length > 1 ? ` +${newly.length - 1}` : ''}`,
      true
    );
  }
}

const SVG_MUSIC_ON = `<svg viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>`;
const SVG_MUSIC_OFF = `<svg viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><line x1="2" y1="2" x2="22" y2="22"></line></svg>`;
const SVG_SOUND_ON = `<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>`;
const SVG_SOUND_OFF = `<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>`;
const SVG_HOME = `<svg viewBox="0 0 24 24"><path d="M3 10.5L12 3l9 7.5"></path><path d="M5 9.5V20h14V9.5"></path></svg>`;
const SVG_TROPHY = `<svg viewBox="0 0 24 24"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"></path><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"></path><path d="M4 22h16"></path><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"></path><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"></path><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"></path></svg>`;
const SVG_TUNE = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>`;

function currentPack(): ShopPack {
  return resolvePackWithSponsor(getPackById(ctx.selectedPackId), ctx.sponsorOverride);
}

function syncBgmMood(): void {
  const pack = currentPack();
  bgm.setScene(pack.sceneType);
  if (ctx.screen !== 'playing' || !ctx.state) {
    bgm.setIntensity('normal');
    return;
  }
  if (getPendingAugmentOffer(ctx.state)) {
    bgm.setIntensity('augment');
    return;
  }
  // 1. 按下「🎲 梭哈×3」准备赌命 -> 154+ BPM 轮盘心跳狂飙！
  if (ctx.state.allInArmed) {
    bgm.setIntensity('allin');
    return;
  }
  const ev = getEventById(pack, ctx.state.currentEventId);
  const s = ctx.state.stats;
  const anyDanger =
    Boolean(ev?.boss) || s.cash <= 20 || s.rep <= 20 || s.hygiene <= 20 || s.sanity <= 20;
  // 2. 3连胜 / 资金≥75冲上市 / 赌狗狂欢外挂 -> 144+ BPM 赌狗狂热 Fever Time！
  const isFever =
    ctx.state.streak >= 3 ||
    s.cash >= 75 ||
    ctx.state.augments.includes('hex_gambler');
  if (isFever) {
    bgm.setIntensity('fever');
    return;
  }
  bgm.setIntensity(anyDanger ? 'tense' : 'normal');
}

function triggerShake(): void {
  ctx.shakeActive = true;
  window.setTimeout(() => {
    ctx.shakeActive = false;
    appEl.querySelector('.phone-shell')?.classList.remove('shake');
  }, 360);
}

function applyThemeVars(pack: ShopPack): void {
  const root = document.documentElement;
  root.style.setProperty('--bg', pack.palette.bg);
  root.style.setProperty('--card-bg', pack.palette.cardBg);
  root.style.setProperty('--ink', pack.palette.ink);
  root.style.setProperty(
    '--accent',
    pack.sponsor.enabled && pack.sponsor.accentColor
      ? pack.sponsor.accentColor
      : pack.palette.accent
  );
  root.style.setProperty('--accent-dark', pack.palette.accentDark);
  root.style.setProperty('--secondary', pack.palette.secondary);
}

function startNewGame(opts?: { seedCode?: string; goldenReceipt?: boolean }): void {
  sfx.playClick();
  const pack = currentPack();
  const seedCode = normalizeSeedCode(opts?.seedCode ?? ctx.seedInput);
  ctx.seedInput = seedCode;
  ctx.state = createInitialState(pack, {
    shopName: ctx.customShopName,
    seedCode,
    goldenReceipt: opts?.goldenReceipt ?? false,
  });
  saveActiveRun(ctx.state);
  ctx.screen = 'playing';
  ctx.showingEndingModal = false;
  ctx.receiptUrl = '';
  ctx.receiptLightboxOpen = false;
  ctx.settingsDrawerOpen = false;
  ctx.achievementsDrawerOpen = false;
  ctx.lastDeltas = {};
  ctx.popFeedback = null;

  analytics.track('game_start', { packId: pack.id, seedCode });
  bgm.setScene(pack.sceneType);
  bgm.start();
  syncBgmMood();
  render();
}

function resumeSavedGame(): void {
  const saved = loadActiveRun();
  if (!saved) {
    startNewGame();
    return;
  }
  sfx.playClick();
  ctx.selectedPackId = saved.packId;
  ctx.customShopName = saved.shopName;
  ctx.seedInput = saved.seedCode;
  ctx.state = saved;
  ctx.screen = 'playing';
  ctx.showingEndingModal = false;
  ctx.receiptUrl = '';
  ctx.lastDeltas = {};
  ctx.popFeedback = null;

  bgm.setScene(currentPack().sceneType);
  bgm.start();
  syncBgmMood();
  showToast(`回到第 ${saved.day} 天！`);
  render();
}

function handleChoice(side: 'left' | 'right'): void {
  if (!ctx.state || ctx.showingEndingModal || ctx.state.endingKey) return;
  if (getPendingAugmentOffer(ctx.state)) return;

  const pack = currentPack();
  sfx.playSwipe();
  const next = applyChoice(ctx.state, pack, side);
  ctx.lastDeltas = next.lastResolution?.deltas ?? {};
  ctx.state = next;
  saveActiveRun(next);

  const pop = buildPopFromResolution(next);
  if (pop) triggerPop(pop.text, pop.tone);

  const rk = next.lastResolution?.rollKind;
  const cashDelta = ctx.lastDeltas.cash ?? 0;
  const isAllInWin = Boolean(next.lastResolution?.augmentTriggers?.some((t) => t.includes('梭哈大捷')));
  if (isAllInWin) {
    sfx.playJackpot();
    triggerShake();
  } else if (rk === 'crit') {
    sfx.playCrit();
  } else if (rk === 'backfire') {
    sfx.playDanger();
    triggerShake();
  } else if (next.streak >= 2 && next.streak > ctx.state.streak - 1 && cashDelta > 0) {
    sfx.playStreakUp(next.streak);
  } else if (cashDelta >= 8) {
    sfx.playCash();
  } else if (cashDelta <= -8 || (ctx.lastDeltas.hygiene ?? 0) <= -8) {
    sfx.playDanger();
    triggerShake();
  }

  if (next.day === 3) {
    analytics.track('day_3_reached', { packId: pack.id });
  }

  if (next.endingKey) {
    ctx.showingEndingModal = true;
    const isWin = pack.endings[next.endingKey].victory;
    if (isWin) sfx.playVictory();
    else sfx.playBankrupt();
    analytics.track('run_end', {
      packId: pack.id,
      endingKey: next.endingKey,
      days: next.day,
      victory: isWin,
    });
  } else if (getPendingAugmentOffer(next)) {
    sfx.playAugmentOpen();
  } else {
    const nextEv = getEventById(pack, next.currentEventId);
    if (nextEv?.boss) sfx.playBossAlert();
  }

  if (next.lastResolution?.overdriveEvents && next.lastResolution.overdriveEvents.length > 0) {
    sfx.playVictory();
    triggerShake();
  }
  checkAndNotifyAchievements(next, pack);
  syncBgmMood();
  render();
}

function handleToggleAllIn(): void {
  if (!ctx.state || ctx.showingEndingModal || ctx.state.endingKey) return;
  if (getPendingAugmentOffer(ctx.state)) return;
  if (ctx.state.allInLeft <= 0) {
    showToast('本局梭哈次数已用完！');
    return;
  }
  ctx.state = toggleAllIn(ctx.state);
  saveActiveRun(ctx.state);
  if (ctx.state.allInArmed) {
    sfx.playAllInArm();
    showToast('🎲 梭哈已上膛！点左右选项 56% 直接 ×3！');
  } else {
    sfx.playClick();
    showToast('已取消梭哈');
  }
  syncBgmMood();
  render();
}

function handleTableFlip(): void {
  if (!ctx.state || ctx.showingEndingModal || ctx.state.endingKey) return;
  if (getPendingAugmentOffer(ctx.state)) return;
  const pack = currentPack();

  if (!canTableFlip(ctx.state)) {
    showToast(`再受 ${ctx.state.rageMax - ctx.state.rage} 次气就能掀桌！`);
    return;
  }

  sfx.playTableFlip();
  triggerShake();
  const next = applyTableFlip(ctx.state, pack);
  ctx.lastDeltas = next.lastResolution?.deltas ?? {};
  ctx.state = next;
  saveActiveRun(next);

  const pop = buildPopFromResolution(next);
  if (pop) triggerPop(pop.text, pop.tone);

  analytics.track('table_flip', { day: ctx.state.day, viral: Boolean(next.lastResolution?.viral) });

  if (next.endingKey) {
    ctx.showingEndingModal = true;
    if (pack.endings[next.endingKey].victory) sfx.playVictory();
    else sfx.playBankrupt();
  } else if (getPendingAugmentOffer(next)) {
    sfx.playAugmentOpen();
  }
  checkAndNotifyAchievements(next, pack);
  syncBgmMood();
  render();
}

function handleSelectAugment(augmentId: string): void {
  if (!ctx.state) return;
  const aug = getAugmentById(augmentId);
  ctx.state = selectAugment(ctx.state, augmentId);
  saveActiveRun(ctx.state);
  sfx.playAugmentPick();
  analytics.track('augment_pick', { augmentId, day: ctx.state.day });
  syncBgmMood();
  render();
  showToast(aug ? `${aug.icon} ${aug.name}！` : '外挂已生效！');
}

function handleRerollAugment(): void {
  if (!ctx.state) return;
  const offer = getPendingAugmentOffer(ctx.state);
  if (!offer || offer.rerollsLeft <= 0) return;
  ctx.state = rerollAugmentOffer(ctx.state);
  saveActiveRun(ctx.state);
  sfx.playAugmentOpen();
  render();
  showToast('🎲 已刷新！');
}

async function enterEndingScreen(): Promise<void> {
  if (!ctx.state) return;
  const pack = currentPack();
  ctx.showingEndingModal = false;
  saveActiveRun(null);
  const summary = buildRunSummary(ctx.state, pack);
  const { isNewEnding } = recordRunCompletion(
    summary.ending.key,
    summary.daysSurvived,
    summary.finalCashYuan
  );
  ctx.receiptUrl = await renderReceiptDataUrlAsync(summary);
  ctx.screen = 'ending';
  syncBgmMood();
  sfx.playReceiptPrint();
  render();
  if (isNewEnding) {
    showToast(`📖 新结局：${summary.ending.title}`);
  }
}

function handleRevive(): void {
  if (!ctx.state) return;
  const pack = currentPack();
  if (!canRevive(ctx.state, pack)) return;
  void adapter.requestReward('revive').then((res) => {
    if (res.granted && ctx.state) {
      ctx.state = applyRevive(ctx.state, pack);
      saveActiveRun(ctx.state);
      ctx.screen = 'playing';
      ctx.showingEndingModal = false;
      ctx.receiptUrl = '';
      ctx.lastDeltas = {};
      syncBgmMood();
      sfx.playVictory();
      render();
      showToast('🙏 续命成功！');
    }
  });
}

async function handleToggleGoldenReceipt(): Promise<void> {
  if (!ctx.state) return;
  const pack = currentPack();
  const ending = ctx.state.endingKey ? pack.endings[ctx.state.endingKey] : null;
  if (!ending?.victory) {
    showToast('通关或上市解锁黑金框！');
    return;
  }
  ctx.state = { ...ctx.state, goldenReceipt: !ctx.state.goldenReceipt };
  ctx.receiptUrl = await renderReceiptDataUrlAsync(buildRunSummary(ctx.state, pack));
  sfx.playCash();
  render();
}

function isTouchDevice(): boolean {
  return window.matchMedia('(hover: none), (pointer: coarse)').matches;
}

function downloadReceipt(): void {
  if (!ctx.receiptUrl || !ctx.state) return;
  analytics.track('receipt_save', { packId: ctx.state.packId, touch: isTouchDevice() });
  sfx.playCash();

  if (isTouchDevice()) {
    ctx.receiptLightboxOpen = true;
    render();
    showToast('👆 长按图片存相册！');
    return;
  }

  const a = document.createElement('a');
  a.href = ctx.receiptUrl;
  a.download = `清算小票-${ctx.state.shopName}-${ctx.state.seedCode}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  showToast('已下载小票 PNG！');
}

async function copyTextSafe(text: string, okMsg: string, fallbackMsg: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    sfx.playClick();
    showToast(okMsg);
    return;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) {
        sfx.playClick();
        showToast(okMsg);
        return;
      }
    } catch {
      // fall through
    }
    showToast(fallbackMsg);
  }
}

function escapeHtml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderTopHeader(showRunMeta: boolean): string {
  const pack = currentPack();
  const s = ctx.state;
  const ev = s ? getEventById(pack, s.currentEventId) : null;
  const isBoss = Boolean(ev?.boss);

  return `
    <header class="top-bar v4-topbar">
      ${
        showRunMeta && s
          ? `<div class="v4-top-left">
               <div class="day-pill ${isBoss ? 'boss' : ''}">
                 ${isBoss ? '🚨 交租!' : `第 ${s.day}/${pack.targetDays} 天`}
               </div>
               ${
                 s.streak >= 2
                   ? `<div class="streak-pill ${s.streak >= 3 ? 'fever' : ''}">🔥${s.streak}连</div>`
                   : ''
               }
             </div>`
          : `<span id="secret-brand-trigger" style="width:1px;height:1px;opacity:0;"></span>`
      }
      <div class="icon-actions">
        ${
          ctx.screen === 'start'
            ? `<button class="icon-btn" id="btn-open-ach" title="成就" aria-label="成就">${SVG_TROPHY}</button>
               <button class="icon-btn" id="btn-tune-icon" title="改店名" aria-label="改店名">${SVG_TUNE}</button>`
            : ''
        }
        <button class="icon-btn ${bgm.isMuted() ? 'muted' : ''}" id="btn-bgm" title="音乐" aria-label="音乐">
          ${bgm.isMuted() ? SVG_MUSIC_OFF : SVG_MUSIC_ON}
        </button>
        <button class="icon-btn ${sfx.isMuted() ? 'muted' : ''}" id="btn-mute" title="音效" aria-label="音效">
          ${sfx.isMuted() ? SVG_SOUND_OFF : SVG_SOUND_ON}
        </button>
        ${
          ctx.screen !== 'start'
            ? `<button class="icon-btn" id="btn-home" title="首页" aria-label="首页">${SVG_HOME}</button>`
            : ''
        }
      </div>
    </header>
  `;
}

/**
 * v4.0 极简首页：全屏 ≤ 15 个字，巨幕动态门店占屏主角，0 表单墙！
 */
function renderStartScreen(): string {
  const pack = currentPack();
  const saved = loadActiveRun();
  const previewState = createInitialState(pack, {
    shopName: ctx.customShopName || pack.defaultNames[0],
    seedCode: ctx.seedInput,
  });
  const previewNpc =
    pack.events.find((e) => e.avatarKey === 'cat') ?? pack.events[0] ?? null;

  const tagline = pack.sceneType === 'bbq' ? '摆烧烤摊，别干黄！' : '开奶茶店，别干黄！';

  return `
    ${renderTopHeader(false)}
    <main class="start-v4">
      <div class="start-v4-title-wrap">
        <h1 class="start-v4-title" id="hero-title-tap">倒闭倒计时</h1>
        <p class="start-v4-sub">${tagline}</p>
      </div>

      <section class="start-v4-stage" aria-label="门店画面">
        ${renderShopScene(previewState, pack, previewNpc)}
      </section>

      <div class="shop-toggle-v4" role="tablist" aria-label="选店">
        ${SHOP_PACKS.map(
          (p) => `
          <button class="shop-pill-v4 ${p.id === ctx.selectedPackId ? 'active' : ''}" data-pack="${p.id}">
            ${p.sceneType === 'bbq' ? '🍢 烧烤摊' : '🧋 奶茶店'}
          </button>
        `
        ).join('')}
      </div>

      <div class="start-v4-cta">
        ${
          saved
            ? `<button class="resume-btn-v4" id="btn-resume">▶ 继续第 ${saved.day} 天</button>`
            : ''
        }
        <button class="start-cta-big v4-cta" id="btn-start">🚀 立刻开业！</button>
      </div>
    </main>
  `;
}

/**
 * v4.0 局内三区极简布局：
 * 1. 顶部 4 条纯图标血条（无小字）
 * 2. 中间巨幕漫画舞台 + 角色头顶大白话对白气泡 + 瞬时飘字
 * 3. 底部 2 个大按钮 + 细长怒气条
 */
function renderPlayingScreen(): string {
  const s = ctx.state!;
  const pack = currentPack();
  const ev = getEventById(pack, s.currentEventId);
  const triggeredNames = s.lastResolution?.augmentTriggers?.join(' ') ?? '';

  // 1. 4 维血条（名称 + 0死/满奖直白提示，一眼看懂！）
  const statsHtml = STAT_KEYS.map((k) => {
    const val = s.stats[k];
    const lowDanger = val <= 20;
    const highGlow = val >= 80;
    const d = ctx.lastDeltas[k];
    const deltaHtml =
      typeof d === 'number' && d !== 0
        ? `<span class="v4-stat-delta ${d > 0 ? 'pos' : 'neg'}">${d > 0 ? '+' : ''}${d}</span>`
        : '';

    let subHint =
      k === 'cash'
        ? '满100赢'
        : k === 'rep'
          ? '满+1.5万'
          : k === 'hygiene'
            ? '满+1万'
            : '满+8千';
    if (lowDanger) subHint = '⚠要倒闭!';
    else if (highGlow) {
      subHint =
        k === 'cash'
          ? '🏆快上市!'
          : k === 'rep'
            ? '🔥快爆单!'
            : k === 'hygiene'
              ? '✨快拿奖!'
              : '😎快悟道!';
    }

    return `
      <button type="button" class="v4-stat ${lowDanger ? 'danger' : ''} ${highGlow ? 'glow' : ''}" data-stat-box="${k}" data-stat-tip="${k}">
        ${deltaHtml}
        <div class="v4-stat-top">
          <span class="v4-stat-name">${STAT_ICON[k]}${STAT_LABEL[k]}</span>
          <span class="v4-stat-val">${val}</span>
          <span class="stat-dot"></span>
        </div>
        <div class="v4-bar-bg">
          <div class="v4-bar-fill" style="width:${val}%;background:${STAT_COLOR[k]}"></div>
        </div>
        <div class="v4-stat-sub">${subHint}</div>
      </button>
    `;
  }).join('');

  // 迷你外挂图标栏（仅 emoji，点击看大白话说明）
  const augIconsHtml =
    s.augments.length > 0
      ? `<div class="v4-aug-strip">
           ${s.augments
             .map((id) => {
               const a = getAugmentById(id);
               if (!a) return '';
               const hit = triggeredNames.includes(a.icon);
               return `<button class="v4-aug-icon ${a.tier} ${hit ? 'triggered' : ''}" data-aug-info="${a.id}" title="${escapeHtml(a.name)}">${a.icon}</button>`;
             })
             .join('')}
         </div>`
      : '';

  const leftRisky = ev ? isRiskyChoice(ev.left, s) : false;
  const rightRisky = ev ? isRiskyChoice(ev.right, s) : false;

  const popHtml = ctx.popFeedback
    ? `<div class="comic-float-pop ${ctx.popFeedback.tone}" key="${ctx.popFeedback.id}">${escapeHtml(ctx.popFeedback.text)}</div>`
    : '';

  // 2. 巨幕漫画舞台 + 角色头顶对白气泡
  const stageHtml = ev
    ? `
      <section class="comic-stage-v4 ${ev.boss ? 'boss-stage' : ''}" id="comic-stage">
        <div class="swipe-stamp left" id="stamp-left">← ${escapeHtml(ev.left.label)}</div>
        <div class="swipe-stamp right" id="stamp-right">${escapeHtml(ev.right.label)} →</div>

        <div class="comic-bubble-v4 ${ev.boss ? 'boss-bubble' : ''}">
          <span class="comic-role-tag">${ev.boss ? '🚨 ' : ''}${escapeHtml(ev.role)}</span>
          <div class="comic-speech-text">${escapeHtml(ev.body)}</div>
          <span class="comic-bubble-tail" aria-hidden="true"></span>
        </div>

        <div class="comic-scene-v4">
          ${renderShopScene(s, pack, ev)}
          ${popHtml}
        </div>
      </section>
    `
    : '';

  // 3. 底部黄金区：2 个超大漫画按钮 + 赌狗双技能条（🎲 梭哈×3 + 💢 怒气掀桌）
  const flipReady = canTableFlip(s);
  const ragePct = Math.min(100, Math.round((s.rage / s.rageMax) * 100));

  const actionsHtml = ev
    ? `
      <footer class="v4-bottom">
        <div class="v4-choices">
          <button class="v4-choice-btn left-btn ${s.allInArmed ? 'allin-armed' : ''}" id="btn-left">
            ${leftRisky ? `<span class="v4-risk-dot">${s.allInArmed ? '🎲×3' : '🎲'}</span>` : ''}
            <span>${escapeHtml(ev.left.label)}</span>
          </button>
          <button class="v4-choice-btn right-btn ${s.allInArmed ? 'allin-armed' : ''}" id="btn-right">
            ${rightRisky ? `<span class="v4-risk-dot">${s.allInArmed ? '🎲×3' : '🎲'}</span>` : ''}
            <span>${escapeHtml(ev.right.label)}</span>
          </button>
        </div>

        <div class="v4-skill-row">
          <button class="v4-allin-btn ${s.allInArmed ? 'armed' : ''} ${s.allInLeft <= 0 ? 'empty' : ''}" id="btn-allin" ${s.allInLeft <= 0 ? 'disabled' : ''}>
            ${s.allInArmed ? '🔥 已梭哈×3！' : `🎲 梭哈×3 (${s.allInLeft})`}
          </button>
          <button class="v4-rage-btn ${flipReady ? 'ready' : ''}" id="btn-flip" aria-label="怒气掀桌">
            <span class="v4-rage-fill" style="width:${ragePct}%"></span>
            <span class="v4-rage-label">${flipReady ? '💥 掀桌！' : `💢 怒气 ${s.rage}/${s.rageMax}`}</span>
          </button>
        </div>
      </footer>
    `
    : '';

  return `
    ${renderTopHeader(true)}
    <section class="v4-stats-row">${statsHtml}</section>
    ${augIconsHtml}
    <main class="v4-play-main">${stageHtml}</main>
    ${actionsHtml}
    ${renderAugmentOverlay(s)}
    ${renderEndingModal(s, pack)}
  `;
}

function renderAugmentOverlay(s: GameState): string {
  const offer = getPendingAugmentOffer(s);
  if (!offer) return '';

  const tierTitle = {
    prismatic: '🌈 彩外挂 · 3选1',
    gold: '🟡 金外挂 · 3选1',
    silver: '⚪ 银外挂 · 3选1',
  }[offer.tier];

  const cardsHtml = offer.choices
    .map((id) => {
      const aug = getAugmentById(id);
      if (!aug) return '';
      return `
        <button class="augment-card ${aug.tier}" data-aug-pick="${aug.id}">
          <div class="augment-card-top">
            <span class="augment-name">${aug.icon} ${escapeHtml(aug.name)}</span>
            <span class="augment-tier-pill">${escapeHtml(aug.buildTag)}</span>
          </div>
          <div class="augment-desc">${escapeHtml(aug.desc)}</div>
        </button>
      `;
    })
    .join('');

  return `
    <div class="augment-overlay" id="augment-overlay">
      <div class="augment-sheet tier-${offer.tier}">
        <div class="augment-header">
          <h2 class="augment-title">${tierTitle}</h2>
        </div>
        <div class="augment-cards">${cardsHtml}</div>
        <button class="reroll-btn" id="btn-reroll-aug" ${offer.rerollsLeft <= 0 ? 'disabled' : ''}>
          ${offer.rerollsLeft > 0 ? '🎲 换一批（免费1次）' : '选一个开干'}
        </button>
      </div>
    </div>
  `;
}

function renderEndingModal(s: GameState, pack: ShopPack): string {
  if (!ctx.showingEndingModal || !s.endingKey) return '';
  const ending = pack.endings[s.endingKey];
  const reviveAllowed = canRevive(s, pack);
  const rc = ending.reviveCopy;
  const causeText = ending.causeTemplate
    .replaceAll('{shopName}', s.shopName)
    .replaceAll('{day}', String(Math.max(1, s.day)))
    .replaceAll('{lastEvent}', s.lastResolution?.eventTitle || '')
    .replaceAll('{cashYuan}', `¥${cashStatToYuan(s.stats.cash).toLocaleString('zh-CN')}`);

  return `
    <div class="result-overlay">
      <div class="result-modal ${ending.victory ? 'victory' : 'collapse'}">
        <div class="v4-big-stamp">${ending.victory ? '🏆 上市啦！' : `第 ${s.day} 天倒闭！`}</div>
        <h2 class="result-title">${escapeHtml(ending.title)}</h2>
        <p class="result-text">${escapeHtml(causeText)}</p>
        ${
          reviveAllowed && rc
            ? `<button class="primary-btn" id="btn-revive">${escapeHtml(rc.buttonLabel)}</button>`
            : ''
        }
        <button class="${reviveAllowed ? 'secondary-btn' : 'primary-btn'}" id="btn-print-receipt">
          🖨️ 看战报小票
        </button>
      </div>
    </div>
  `;
}

function renderEndingScreen(): string {
  const s = ctx.state!;
  const pack = currentPack();
  const summary = buildRunSummary(s, pack);
  const canGold = summary.ending.victory;
  const sp = summary.sponsor;

  return `
    ${renderTopHeader(true)}
    <main class="ending-screen">
      <div>
        <div class="receipt-printer-slot"></div>
        <div class="receipt-frame">
          <img
            class="receipt-img"
            id="receipt-preview-img"
            src="${ctx.receiptUrl}"
            alt="清算小票海报"
          />
        </div>
        <div class="receipt-save-tip">👆 长按存图发评论区！</div>
      </div>

      ${
        sp.enabled
          ? `
          <section class="sponsor-cta-bar">
            <button class="primary-btn" id="btn-copy-coupon" style="font-size:13px;padding:9px 10px;">
              📋 复制券码 ${escapeHtml(summary.uniqueCouponCode)}
            </button>
            ${
              sp.couponUrl
                ? `<a class="secondary-btn" href="${escapeHtml(sp.couponUrl)}" target="_blank" rel="noopener noreferrer" style="text-align:center;text-decoration:none;display:flex;align-items:center;justify-content:center;font-size:13px;">
                     🎫 去领券
                   </a>`
                : `<button class="secondary-btn" id="btn-sponsor-tip" style="font-size:13px;">
                     📱 扫码核销
                   </button>`
            }
          </section>
        `
          : ''
      }

      <section class="ending-actions">
        <button class="primary-btn" id="btn-download">💾 保存小票</button>
        <button class="secondary-btn" id="btn-copy">📋 复制战绩</button>
        <button class="secondary-btn" id="btn-gold-receipt">
          ${!canGold ? '🔒 通关解锁' : s.goldenReceipt ? '经典纸' : '✨ 黑金框'}
        </button>
        <button class="secondary-btn" id="btn-replay-same">🔁 同题重来</button>
      </section>

      <button class="start-cta-big v4-cta" id="btn-replay-new" style="background:#1f1b18;color:#fde047;">
        🎲 再开一局！
      </button>
    </main>
    ${
      ctx.receiptLightboxOpen
        ? `
        <div class="lightbox-backdrop" id="lightbox-backdrop">
          <div class="lightbox-tip">👆 长按小票保存发评论区！</div>
          <img class="lightbox-img" src="${ctx.receiptUrl}" alt="高清清算小票" />
          <button class="lightbox-close" id="btn-close-lightbox">返回</button>
        </div>
      `
        : ''
    }
  `;
}

function renderSettingsDrawer(): string {
  if (!ctx.settingsDrawerOpen) return '';
  return `
    <div class="drawer-backdrop" id="settings-backdrop">
      <div class="drawer-sheet">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:15.5px;">⚙️ 店名 & 好友 PK</strong>
          <button class="mini-btn" id="btn-close-settings">完成</button>
        </div>
        <section class="field-group">
          <div class="field-label">
            <span>你的店名</span>
            <button class="mini-btn" id="btn-rand-name">🎲 换一个</button>
          </div>
          <input
            class="text-input"
            id="input-shop-name"
            type="text"
            maxlength="12"
            value="${escapeHtml(ctx.customShopName)}"
            placeholder="输入店名"
          />
        </section>
        <section class="field-group">
          <div class="field-label">
            <span>好友同题口令</span>
            <button class="mini-btn" id="btn-daily-seed">今日同题</button>
          </div>
          <div class="field-row">
            <input
              class="text-input"
              id="input-seed"
              type="text"
              inputmode="numeric"
              maxlength="4"
              value="${escapeHtml(ctx.seedInput)}"
              placeholder="4位数字"
            />
            <button class="mini-btn" id="btn-rand-seed">随机</button>
          </div>
        </section>
      </div>
    </div>
  `;
}

function renderAchievementsDrawer(): string {
  if (!ctx.achievementsDrawerOpen) return '';
  const profile = loadPlayerProfile();
  const unlockedSet = new Set(profile.unlockedAchievements);

  return `
    <div class="drawer-backdrop" id="ach-backdrop">
      <div class="drawer-sheet">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:15.5px;">🏆 成就（${unlockedSet.size}/${ACHIEVEMENTS.length}）</strong>
          <button class="mini-btn" id="btn-close-ach">关闭</button>
        </div>
        <div class="ach-grid">
          ${ACHIEVEMENTS.map((a) => {
            const ok = unlockedSet.has(a.id);
            return `
              <div class="ach-card ${ok ? 'unlocked' : ''}">
                <div class="ach-card-top">
                  <span>${a.icon} ${escapeHtml(a.name)}</span>
                  <span>${ok ? '✅' : '🔒'}</span>
                </div>
                <div class="ach-card-desc">${escapeHtml(a.desc)}</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;
}

function renderSponsorDrawer(): string {
  if (!ctx.sponsorDrawerOpen) return '';
  const sp = currentPack().sponsor;
  const logoPreview = ctx.pendingLogoDataUrl ?? sp.logoDataUrl;
  return `
    <div class="drawer-backdrop" id="drawer-backdrop">
      <div class="drawer-sheet" id="drawer-sheet">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:15.5px;">🏷️ 品牌定制工作台</strong>
          <button class="mini-btn" id="btn-close-drawer">关闭</button>
        </div>
        <label class="toggle-row">
          <span>启用品牌专属定制</span>
          <input type="checkbox" id="sp-enabled" ${sp.enabled ? 'checked' : ''} style="width:20px;height:20px;" />
        </label>
        <div class="field-group">
          <div class="field-label"><span>品牌名 & 主题色</span></div>
          <div class="field-row">
            <input class="text-input" id="sp-brand" value="${escapeHtml(sp.brandName)}" placeholder="如：青岛鲜啤" />
            <input type="color" id="sp-color" value="${sp.accentColor || '#EA580C'}" style="width:44px;height:38px;border:2px solid #1f1b18;border-radius:9px;padding:2px;" />
          </div>
        </div>
        <div class="field-group">
          <div class="field-label">
            <span>品牌 Logo</span>
            ${logoPreview ? `<button class="mini-btn" id="btn-clear-logo">清除</button>` : ''}
          </div>
          <div class="field-row" style="align-items:center;">
            ${logoPreview ? `<img src="${logoPreview}" alt="Logo" style="width:36px;height:36px;border-radius:8px;border:2px solid #1f1b18;object-fit:cover;" />` : ''}
            <input type="file" id="sp-logo-file" accept="image/*" style="font-size:12px;flex:1;" />
          </div>
        </div>
        <div class="field-group">
          <div class="field-label"><span>店头霓虹灯牌</span></div>
          <input class="text-input" id="sp-awning" value="${escapeHtml(sp.awningText)}" style="width:100%;" />
        </div>
        <div class="field-group">
          <div class="field-label"><span>福利标题</span></div>
          <input class="text-input" id="sp-title" value="${escapeHtml(sp.couponTitle)}" style="width:100%;" />
        </div>
        <div class="field-group">
          <div class="field-label"><span>核销说明 + 券码前缀</span></div>
          <div class="field-row">
            <input class="text-input" id="sp-sub" value="${escapeHtml(sp.couponSubtitle)}" />
            <input class="text-input" id="sp-code" value="${escapeHtml(sp.couponCode)}" style="max-width:96px;" />
          </div>
        </div>
        <div class="field-group">
          <div class="field-label"><span>领券链接</span></div>
          <input class="text-input" id="sp-url" value="${escapeHtml(sp.couponUrl || '')}" style="width:100%;" />
        </div>
        <div class="ending-actions">
          <button class="primary-btn" id="btn-sp-save">✅ 保存</button>
          <button class="secondary-btn" id="btn-sp-reset">↩ 重置</button>
        </div>
      </div>
    </div>
  `;
}

function bindStageSwipe(): void {
  const stage = document.getElementById('comic-stage');
  if (!stage || !ctx.state || ctx.showingEndingModal || getPendingAugmentOffer(ctx.state)) return;
  const pack = currentPack();
  const ev = getEventById(pack, ctx.state.currentEventId);
  if (!ev) return;

  const leftStamp = document.getElementById('stamp-left');
  const rightStamp = document.getElementById('stamp-right');

  let dragging = false;
  let startX = 0;
  let dx = 0;

  const updatePreviewStats = (side: 'left' | 'right' | null) => {
    const eff = side ? (side === 'left' ? ev.left.effects : ev.right.effects) : {};
    STAT_KEYS.forEach((k) => {
      const el = appEl.querySelector(`[data-stat-box="${k}"]`);
      if (!el) return;
      const raw = eff[k];
      if (typeof raw === 'number' && raw !== 0) {
        const mag = Math.abs(scaleEffectDelta(k, raw));
        el.classList.toggle('preview-big', mag >= 8);
        el.classList.toggle('preview-small', mag < 8);
      } else {
        el.classList.remove('preview-big', 'preview-small');
      }
    });
  };

  stage.addEventListener('pointerdown', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    dragging = true;
    startX = e.clientX;
    dx = 0;
    stage.classList.add('dragging');
    stage.setPointerCapture(e.pointerId);
  });

  stage.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    dx = e.clientX - startX;
    const rot = Math.max(-8, Math.min(8, dx * 0.04));
    stage.style.transform = `translate3d(${dx * 0.65}px, 0, 0) rotate(${rot}deg)`;

    const ratio = Math.min(1, Math.abs(dx) / 60);
    if (dx < -14) {
      if (leftStamp) leftStamp.style.opacity = String(ratio);
      if (rightStamp) rightStamp.style.opacity = '0';
      updatePreviewStats('left');
    } else if (dx > 14) {
      if (rightStamp) rightStamp.style.opacity = String(ratio);
      if (leftStamp) leftStamp.style.opacity = '0';
      updatePreviewStats('right');
    } else {
      if (leftStamp) leftStamp.style.opacity = '0';
      if (rightStamp) rightStamp.style.opacity = '0';
      updatePreviewStats(null);
    }
  });

  const finishDrag = () => {
    if (!dragging) return;
    dragging = false;
    stage.classList.remove('dragging');
    updatePreviewStats(null);

    if (dx <= -60) {
      stage.style.transform = 'translate3d(-240px, 0, 0) rotate(-10deg)';
      window.setTimeout(() => handleChoice('left'), 90);
    } else if (dx >= 60) {
      stage.style.transform = 'translate3d(240px, 0, 0) rotate(10deg)';
      window.setTimeout(() => handleChoice('right'), 90);
    } else {
      stage.style.transform = '';
      if (leftStamp) leftStamp.style.opacity = '0';
      if (rightStamp) rightStamp.style.opacity = '0';
    }
  };

  stage.addEventListener('pointerup', finishDrag);
  stage.addEventListener('pointercancel', finishDrag);
}

function handleSecretBrandTap(): void {
  ctx.secretTapCount += 1;
  if (ctx.secretTapTimer) window.clearTimeout(ctx.secretTapTimer);
  if (ctx.secretTapCount >= 5) {
    ctx.secretTapCount = 0;
    ctx.sponsorDrawerOpen = true;
    ctx.pendingLogoDataUrl = currentPack().sponsor.logoDataUrl;
    sfx.playCash();
    render();
    return;
  }
  ctx.secretTapTimer = window.setTimeout(() => {
    ctx.secretTapCount = 0;
  }, 1500);
}

function bindEvents(): void {
  document.getElementById('btn-bgm')?.addEventListener('click', () => {
    if (!bgm.isPlaying()) {
      bgm.setScene(currentPack().sceneType);
      bgm.start();
      if (bgm.isMuted()) bgm.toggleMute();
      render();
      showToast('🎵 音乐已开');
      return;
    }
    const muted = bgm.toggleMute();
    render();
    showToast(muted ? '🔇 音乐已关' : '🎵 音乐已开');
  });

  document.getElementById('btn-mute')?.addEventListener('click', () => {
    const muted = sfx.toggleMute();
    render();
    showToast(muted ? '🔇 音效已关' : '🔊 音效已开');
  });

  document.getElementById('btn-home')?.addEventListener('click', () => {
    sfx.playClick();
    ctx.screen = 'start';
    ctx.showingEndingModal = false;
    ctx.receiptLightboxOpen = false;
    syncBgmMood();
    render();
  });

  const openSettings = () => {
    sfx.playClick();
    ctx.settingsDrawerOpen = true;
    render();
  };
  document.getElementById('btn-tune-icon')?.addEventListener('click', openSettings);
  document.getElementById('settings-backdrop')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) {
      ctx.settingsDrawerOpen = false;
      render();
    }
  });
  document.getElementById('btn-close-settings')?.addEventListener('click', () => {
    sfx.playClick();
    ctx.settingsDrawerOpen = false;
    render();
  });

  const openAch = () => {
    sfx.playClick();
    ctx.achievementsDrawerOpen = true;
    render();
  };
  document.getElementById('btn-open-ach')?.addEventListener('click', openAch);
  document.getElementById('ach-backdrop')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) {
      ctx.achievementsDrawerOpen = false;
      render();
    }
  });
  document.getElementById('btn-close-ach')?.addEventListener('click', () => {
    sfx.playClick();
    ctx.achievementsDrawerOpen = false;
    render();
  });

  document.getElementById('hero-title-tap')?.addEventListener('click', handleSecretBrandTap);
  document.getElementById('secret-brand-trigger')?.addEventListener('click', handleSecretBrandTap);

  appEl.querySelectorAll<HTMLButtonElement>('[data-pack]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.pack;
      if (!id) return;
      sfx.playClick();
      ctx.selectedPackId = id;
      const p = getPackById(id);
      ctx.customShopName = p.defaultNames[0];
      bgm.setScene(p.sceneType);
      render();
    });
  });

  document.getElementById('input-shop-name')?.addEventListener('input', (e) => {
    ctx.customShopName = (e.target as HTMLInputElement).value;
  });
  document.getElementById('btn-rand-name')?.addEventListener('click', () => {
    sfx.playClick();
    const list = currentPack().defaultNames;
    ctx.customShopName = list[(list.indexOf(ctx.customShopName) + 1) % list.length];
    render();
  });
  document.getElementById('input-seed')?.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    el.value = el.value.replace(/\D/g, '').slice(0, 4);
    ctx.seedInput = el.value;
  });
  document.getElementById('btn-daily-seed')?.addEventListener('click', () => {
    sfx.playClick();
    ctx.seedInput = getDailySeedCode();
    render();
    showToast(`今日同题 #${ctx.seedInput}`);
  });
  document.getElementById('btn-rand-seed')?.addEventListener('click', () => {
    sfx.playClick();
    ctx.seedInput = generateRandomSeedCode();
    render();
  });

  document.getElementById('btn-start')?.addEventListener('click', () => startNewGame());
  document.getElementById('btn-resume')?.addEventListener('click', () => resumeSavedGame());

  appEl.querySelectorAll<HTMLButtonElement>('[data-aug-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.augPick;
      if (id) handleSelectAugment(id);
    });
  });
  document.getElementById('btn-reroll-aug')?.addEventListener('click', () => handleRerollAugment());
  appEl.querySelectorAll<HTMLButtonElement>('[data-aug-info]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const a = btn.dataset.augInfo ? getAugmentById(btn.dataset.augInfo) : undefined;
      if (a) {
        sfx.playClick();
        showToast(`${a.icon} ${a.name}：${a.desc}`);
      }
    });
  });

  appEl.querySelectorAll<HTMLButtonElement>('[data-stat-tip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.statTip as StatKey | undefined;
      if (key && STAT_TIP[key]) {
        sfx.playClick();
        showToast(STAT_TIP[key]);
      }
    });
  });

  document.getElementById('btn-left')?.addEventListener('click', () => handleChoice('left'));
  document.getElementById('btn-right')?.addEventListener('click', () => handleChoice('right'));
  document.getElementById('btn-allin')?.addEventListener('click', () => handleToggleAllIn());
  document.getElementById('btn-flip')?.addEventListener('click', () => handleTableFlip());
  document.getElementById('btn-revive')?.addEventListener('click', () => handleRevive());
  document.getElementById('btn-print-receipt')?.addEventListener('click', () => {
    void enterEndingScreen();
  });

  if (ctx.screen === 'playing') bindStageSwipe();

  document.getElementById('btn-download')?.addEventListener('click', () => downloadReceipt());
  document.getElementById('receipt-preview-img')?.addEventListener('click', () => {
    ctx.receiptLightboxOpen = true;
    render();
  });
  document.getElementById('lightbox-backdrop')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) {
      ctx.receiptLightboxOpen = false;
      render();
    }
  });
  document.getElementById('btn-close-lightbox')?.addEventListener('click', () => {
    ctx.receiptLightboxOpen = false;
    render();
  });
  document.getElementById('btn-copy')?.addEventListener('click', () => {
    if (!ctx.state) return;
    const summary = buildRunSummary(ctx.state, currentPack());
    analytics.track('share_copy', { packId: ctx.state.packId, seedCode: summary.seedCode });
    void copyTextSafe(summary.shareText, '战绩已复制！', `口令 #${summary.seedCode}`);
  });
  document.getElementById('btn-copy-coupon')?.addEventListener('click', () => {
    if (!ctx.state) return;
    const summary = buildRunSummary(ctx.state, currentPack());
    void copyTextSafe(summary.uniqueCouponCode, `已复制 ${summary.uniqueCouponCode}`, summary.uniqueCouponCode);
  });
  document.getElementById('btn-sponsor-tip')?.addEventListener('click', () => {
    showToast('长按小票存图，到店扫码核销！');
  });
  document.getElementById('btn-gold-receipt')?.addEventListener('click', () => {
    void handleToggleGoldenReceipt();
  });
  document.getElementById('btn-replay-same')?.addEventListener('click', () =>
    startNewGame({ seedCode: ctx.state?.seedCode })
  );
  document.getElementById('btn-replay-new')?.addEventListener('click', () =>
    startNewGame({ seedCode: generateRandomSeedCode() })
  );

  // Sponsor Drawer
  document.getElementById('drawer-backdrop')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) {
      ctx.sponsorDrawerOpen = false;
      render();
    }
  });
  document.getElementById('btn-close-drawer')?.addEventListener('click', () => {
    ctx.sponsorDrawerOpen = false;
    render();
  });
  document.getElementById('btn-clear-logo')?.addEventListener('click', () => {
    ctx.pendingLogoDataUrl = undefined;
    render();
  });
  document.getElementById('sp-logo-file')?.addEventListener('change', (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        ctx.pendingLogoDataUrl = reader.result;
        render();
      }
    };
    reader.readAsDataURL(file);
  });
  document.getElementById('btn-sp-save')?.addEventListener('click', () => {
    ctx.sponsorOverride = {
      enabled: (document.getElementById('sp-enabled') as HTMLInputElement)?.checked,
      brandName: (document.getElementById('sp-brand') as HTMLInputElement)?.value || '',
      accentColor: (document.getElementById('sp-color') as HTMLInputElement)?.value || '',
      awningText: (document.getElementById('sp-awning') as HTMLInputElement)?.value || '',
      couponTitle: (document.getElementById('sp-title') as HTMLInputElement)?.value || '',
      couponSubtitle: (document.getElementById('sp-sub') as HTMLInputElement)?.value || '',
      couponCode: (document.getElementById('sp-code') as HTMLInputElement)?.value || '',
      couponUrl: (document.getElementById('sp-url') as HTMLInputElement)?.value || '',
      logoDataUrl: ctx.pendingLogoDataUrl,
    };
    saveSponsorOverride(ctx.sponsorOverride);
    ctx.sponsorDrawerOpen = false;
    if (ctx.screen === 'ending' && ctx.state) {
      void renderReceiptDataUrlAsync(buildRunSummary(ctx.state, currentPack())).then((url) => {
        ctx.receiptUrl = url;
        render();
      });
    } else {
      render();
    }
    sfx.playCash();
    showToast('已保存！');
  });
  document.getElementById('btn-sp-reset')?.addEventListener('click', () => {
    ctx.sponsorOverride = null;
    ctx.pendingLogoDataUrl = undefined;
    saveSponsorOverride(null);
    ctx.sponsorDrawerOpen = false;
    if (ctx.screen === 'ending' && ctx.state) {
      void renderReceiptDataUrlAsync(buildRunSummary(ctx.state, currentPack())).then((url) => {
        ctx.receiptUrl = url;
        render();
      });
    } else {
      render();
    }
    sfx.playClick();
    showToast('已重置！');
  });
}

function render(): void {
  const pack = currentPack();
  applyThemeVars(pack);

  let inner = '';
  if (ctx.screen === 'start') inner = renderStartScreen();
  else if (ctx.screen === 'playing') inner = renderPlayingScreen();
  else inner = renderEndingScreen();

  const isFeverShell =
    ctx.screen === 'playing' &&
    Boolean(ctx.state && (ctx.state.allInArmed || ctx.state.streak >= 3));

  appEl.innerHTML = `
    <div class="phone-shell ${ctx.shakeActive ? 'shake' : ''} ${isFeverShell ? 'fever-shell' : ''}">
      ${inner}
      ${renderSettingsDrawer()}
      ${renderAchievementsDrawer()}
      ${renderSponsorDrawer()}
    </div>
  `;
  bindEvents();
}

document.addEventListener('visibilitychange', () => {
  bgm.setPaused(document.hidden);
});

window.addEventListener('keydown', (e) => {
  if (ctx.sponsorDrawerOpen || ctx.settingsDrawerOpen || ctx.receiptLightboxOpen || ctx.achievementsDrawerOpen) return;
  const activeTag = (document.activeElement?.tagName || '').toLowerCase();
  if (activeTag === 'input' || activeTag === 'textarea') return;

  if (ctx.screen === 'playing') {
    if (ctx.showingEndingModal) {
      if (e.key === 'Enter') {
        e.preventDefault();
        void enterEndingScreen();
      }
      return;
    }
    if (ctx.state && getPendingAugmentOffer(ctx.state)) return;

    if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') {
      e.preventDefault();
      handleChoice('left');
    } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') {
      e.preventDefault();
      handleChoice('right');
    } else if (e.key === ' ') {
      e.preventDefault();
      handleTableFlip();
    }
  }
});

render();
