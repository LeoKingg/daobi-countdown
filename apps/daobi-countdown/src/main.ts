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
  CORE_ENDING_KEYS,
  createInitialState,
  getEventById,
  getPendingAugmentOffer,
  isRiskyChoice,
  rerollAugmentOffer,
  scaleEffectDelta,
  selectAugment,
  STAT_KEYS,
  STAT_META,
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
  secretTapCount: number;
  secretTapTimer: number | null;
}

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
  secretTapCount: 0,
  secretTapTimer: null,
};

const appEl = document.getElementById('app')!;

// ==================== 独立 Toast 层（永不触发全局 render，不打断拖拽！） ====================
const toastHost = document.createElement('div');
toastHost.className = 'global-toast-host';
toastHost.innerHTML = `<div class="global-toast-pill" id="global-toast-text"></div>`;
document.body.appendChild(toastHost);
let toastTimer: number | null = null;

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
  }, isAchievement ? 3000 : 2200);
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
      `🏆 解锁成就：${first.icon} ${first.name}${newly.length > 1 ? ` (+${newly.length - 1})` : ''}`,
      true
    );
  }
}

const SVG_MUSIC_ON = `<svg viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>`;
const SVG_MUSIC_OFF = `<svg viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle><line x1="2" y1="2" x2="22" y2="22"></line></svg>`;
const SVG_SOUND_ON = `<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>`;
const SVG_SOUND_OFF = `<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>`;
const SVG_HOME = `<svg viewBox="0 0 24 24"><path d="M3 10.5L12 3l9 7.5"></path><path d="M5 9.5V20h14V9.5"></path></svg>`;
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
  const ev = getEventById(pack, ctx.state.currentEventId);
  const s = ctx.state.stats;
  const anyDanger =
    Boolean(ev?.boss) ||
    s.cash <= 20 ||
    s.rep <= 20 ||
    s.hygiene <= 20 ||
    s.sanity <= 20;
  bgm.setIntensity(anyDanger ? 'tense' : 'normal');
}

function triggerShake(): void {
  ctx.shakeActive = true;
  window.setTimeout(() => {
    ctx.shakeActive = false;
    appEl.querySelector('.phone-shell')?.classList.remove('shake');
  }, 380);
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
  ctx.lastDeltas = {};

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

  bgm.setScene(currentPack().sceneType);
  bgm.start();
  syncBgmMood();
  showToast(`已恢复「${saved.shopName}」第 ${saved.day} 天营业！`);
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

  const rk = next.lastResolution?.rollKind;
  const cashDelta = ctx.lastDeltas.cash ?? 0;
  if (rk === 'crit') {
    sfx.playCrit();
  } else if (rk === 'backfire') {
    sfx.playDanger();
    triggerShake();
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
    if (nextEv?.boss) {
      sfx.playBossAlert();
    }
  }
  if (next.lastResolution?.overdriveEvents && next.lastResolution.overdriveEvents.length > 0) {
    sfx.playVictory();
    triggerShake();
  }
  checkAndNotifyAchievements(next, pack);
  syncBgmMood();
  render();
}

function handleTableFlip(): void {
  if (!ctx.state || ctx.showingEndingModal || ctx.state.endingKey) return;
  if (getPendingAugmentOffer(ctx.state)) return;
  const pack = currentPack();

  if (!canTableFlip(ctx.state)) {
    const need = ctx.state.rageMax - ctx.state.rage;
    showToast(`再受 ${need} 次气攒满怒气，就能一键掀桌发疯！`);
    return;
  }

  sfx.playTableFlip();
  triggerShake();
  const next = applyTableFlip(ctx.state, pack);
  ctx.lastDeltas = next.lastResolution?.deltas ?? {};
  ctx.state = next;
  saveActiveRun(next);
  analytics.track('table_flip', { day: ctx.state.day, viral: Boolean(next.lastResolution?.viral) });

  if (next.endingKey) {
    ctx.showingEndingModal = true;
    const isWin = pack.endings[next.endingKey].victory;
    if (isWin) sfx.playVictory();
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
  showToast(aug ? `✨ 已装备【${aug.name}】！` : '外挂已生效！');
}

function handleRerollAugment(): void {
  if (!ctx.state) return;
  const offer = getPendingAugmentOffer(ctx.state);
  if (!offer || offer.rerollsLeft <= 0) return;
  ctx.state = rerollAugmentOffer(ctx.state);
  saveActiveRun(ctx.state);
  sfx.playAugmentOpen();
  render();
  showToast('🎲 已刷新 3 个全新海克斯！');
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
    showToast(`📖 解锁新结局图鉴：【${summary.ending.title}】！`);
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
      showToast(res.message);
    }
  });
}

async function handleToggleGoldenReceipt(): Promise<void> {
  if (!ctx.state) return;
  const pack = currentPack();
  const ending = ctx.state.endingKey ? pack.endings[ctx.state.endingKey] : null;
  if (!ending?.victory) {
    showToast('仅限 30 天通关或 ¥100,000 上市解锁黑金框！');
    return;
  }
  ctx.state = { ...ctx.state, goldenReceipt: !ctx.state.goldenReceipt };
  ctx.receiptUrl = await renderReceiptDataUrlAsync(buildRunSummary(ctx.state, pack));
  sfx.playCash();
  render();
  showToast(ctx.state.goldenReceipt ? '已切换黑金上市纪念框！' : '已切回经典热敏纸！');
}

function isTouchDevice(): boolean {
  return window.matchMedia('(hover: none), (pointer: coarse)').matches;
}

function downloadReceipt(): void {
  if (!ctx.receiptUrl || !ctx.state) return;
  analytics.track('receipt_save', { packId: ctx.state.packId, touch: isTouchDevice() });
  sfx.playCash();

  // 抖音/微信/iOS 真机兜底：打开全屏纯净大图引导长按保存，绝不出现“假保存”！
  if (isTouchDevice()) {
    ctx.receiptLightboxOpen = true;
    render();
    showToast('👆 请长按上方小票图片，直接存相册发评论区！');
    return;
  }

  const a = document.createElement('a');
  a.href = ctx.receiptUrl;
  a.download = `清算小票-${ctx.state.shopName}-${ctx.state.seedCode}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  showToast('已下载小票 PNG！手机端也可长按图片保存');
}

async function copyTextSafe(text: string, okMsg: string, fallbackMsg: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    sfx.playClick();
    showToast(okMsg);
    return;
  } catch {
    // WebView 剪贴板降级方案：临时 textarea + execCommand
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
  const profile = loadPlayerProfile();

  return `
    <header class="top-bar">
      ${
        showRunMeta && s
          ? `<div class="day-pill ${isBoss ? 'boss' : ''}">
               ${isBoss ? '🚨 交租大考' : '📅'} ${s.day}/${pack.targetDays}天
             </div>
             <div class="cash-pill">¥${cashStatToYuan(s.stats.cash).toLocaleString('zh-CN')}</div>`
          : `<div class="day-pill" id="secret-brand-trigger">🔥 倒闭倒计时</div>
             <button class="shop-preview-pill" id="btn-open-ach" title="查看成就勋章墙">
               🏆 成就 ${profile.unlockedAchievements.length}/${ACHIEVEMENTS.length}
             </button>`
      }
      <div class="icon-actions">
        <button class="icon-btn ${bgm.isMuted() ? 'muted' : ''}" id="btn-bgm" title="开关BGM" aria-label="开关BGM">
          ${bgm.isMuted() ? SVG_MUSIC_OFF : SVG_MUSIC_ON}
        </button>
        <button class="icon-btn ${sfx.isMuted() ? 'muted' : ''}" id="btn-mute" title="开关音效" aria-label="开关音效">
          ${sfx.isMuted() ? SVG_SOUND_OFF : SVG_SOUND_ON}
        </button>
        ${
          ctx.screen === 'start'
            ? `<button class="icon-btn" id="btn-tune-icon" title="改店名与口令" aria-label="改店名与口令">${SVG_TUNE}</button>`
            : `<button class="icon-btn" id="btn-home" title="返回首页" aria-label="返回首页">${SVG_HOME}</button>`
        }
      </div>
    </header>
  `;
}

function renderStartScreen(): string {
  const pack = currentPack();
  const saved = loadActiveRun();
  const profile = loadPlayerProfile();
  const unlockedCore = CORE_ENDING_KEYS.filter((k) => profile.unlockedEndings.includes(k));

  // 首屏实时动态漫画门店舞台：切店型、改店名瞬间同步到门头招牌！
  const previewState = createInitialState(pack, {
    shopName: ctx.customShopName || pack.defaultNames[0],
    seedCode: ctx.seedInput,
  });
  const previewNpc =
    pack.events.find((e) => e.avatarKey === 'cat') ?? pack.events[0] ?? null;

  return `
    ${renderTopHeader(false)}
    <main class="start-v3">
      <section class="hero-v3">
        <div class="hero-v3-row">
          <h1 class="hero-v3-title" id="hero-title-tap">倒闭倒计时</h1>
          <span class="hero-pill-tag">街边漫画 · 海克斯</span>
        </div>
        <p class="hero-v3-tagline">
          4 项<strong>别归零</strong>，攒满 <strong>100</strong> 触发爆表大奖，扛过 30 天或赚 <strong>10 万</strong>上市！
        </p>
      </section>

      <section class="start-stage-card" aria-label="门店实景预览">
        ${renderShopScene(previewState, pack, previewNpc)}
        <div class="start-stage-footer">
          <span>${pack.sceneType === 'bbq' ? '🌙' : '☀️'} 招牌：<strong>${escapeHtml(ctx.customShopName || pack.defaultNames[0])}</strong></span>
          <button class="mini-btn" id="btn-inline-rename">✏️ 改店名</button>
        </div>
      </section>

      <section class="pack-list" aria-label="选择门店">
        ${SHOP_PACKS.map(
          (p) => `
          <button class="pack-card ${p.id === ctx.selectedPackId ? 'active' : ''}" data-pack="${p.id}">
            <span class="pack-badge">${escapeHtml(p.badge)}</span>
            <div class="pack-name">${escapeHtml(p.name)}</div>
            <div class="pack-desc">${escapeHtml(p.subtitle)}</div>
            <div class="pack-init-tags">
              <span>¥${p.initialStats.cash}k</span>
              <span>★${p.initialStats.rep}</span>
              <span>✦${p.initialStats.hygiene}</span>
              <span>⚡${p.initialStats.sanity}</span>
            </div>
          </button>
        `
        ).join('')}
      </section>

      <button class="dex-strip dex-strip-btn" id="btn-dex-ach">
        <span>📖 结局 ${unlockedCore.length}/${CORE_ENDING_KEYS.length} · 🏆 成就 ${profile.unlockedAchievements.length}/${ACHIEVEMENTS.length}</span>
        <div class="dex-dots" aria-label="结局收集进度">
          ${CORE_ENDING_KEYS.map((k) => {
            const hit = profile.unlockedEndings.includes(k);
            const isWin = k === 'survived_30' || k === 'cash_max';
            return `<span class="dex-dot ${hit ? (isWin ? 'win' : 'unlocked') : ''}"></span>`;
          }).join('')}
        </div>
      </button>

      <div class="start-cta-group">
        ${
          saved
            ? `<button class="resume-btn" id="btn-resume">
                 ▶ 继续营业：${escapeHtml(saved.shopName)}（第 ${saved.day} 天）
               </button>`
            : ''
        }
        <button class="start-cta-big" id="btn-start">🚀 1 秒开业，直接开滑！</button>
      </div>
    </main>
  `;
}

function renderSettingsDrawer(): string {
  if (!ctx.settingsDrawerOpen) return '';
  return `
    <div class="drawer-backdrop" id="settings-backdrop">
      <div class="drawer-sheet">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:15.5px;">🪧 店名 & 好友同题 PK</strong>
          <button class="mini-btn" id="btn-close-settings">完成</button>
        </div>
        <section class="field-group">
          <div class="field-label">
            <span>你的店名（印在招牌和小票上）</span>
            <button class="mini-btn" id="btn-rand-name">🎲 换一个</button>
          </div>
          <input
            class="text-input"
            id="input-shop-name"
            type="text"
            maxlength="12"
            value="${escapeHtml(ctx.customShopName)}"
            placeholder="输入你的店名"
          />
        </section>
        <section class="field-group">
          <div class="field-label">
            <span>⚔️ 好友同题口令（输同口令打同一副牌）</span>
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

function renderAugmentOverlay(s: GameState): string {
  const offer = getPendingAugmentOffer(s);
  if (!offer) return '';

  const tierMeta = {
    prismatic: {
      badge: '🌈 彩色棱镜',
      title: '🌈 彩色棱镜局 · 三选一',
      sub: '本轮 3 个全是顶级彩色外挂，选出你的核心流派！',
    },
    gold: {
      badge: '🟡 金色强化',
      title: '🟡 金色海克斯局 · 三选一',
      sub: '本轮 3 个全是金色流派外挂，自由搭配套娃！',
    },
    silver: {
      badge: '⚪ 银色强化',
      title: '⚪ 银色海克斯局 · 三选一',
      sub: '本轮 3 个全是实用银色护航，稳住前期节奏！',
    },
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
          <span class="augment-kicker">✨ 第 ${offer.day} 天 · ${tierMeta.badge}</span>
          <h2 class="augment-title">${tierMeta.title}</h2>
          <p class="augment-sub">${tierMeta.sub}</p>
        </div>
        <div class="augment-cards">${cardsHtml}</div>
        <button class="reroll-btn" id="btn-reroll-aug" ${offer.rerollsLeft <= 0 ? 'disabled' : ''}>
          ${offer.rerollsLeft > 0 ? `🎲 同品阶免费刷新（剩 ${offer.rerollsLeft} 次）` : '🎲 本轮刷新已用完，选一个开干'}
        </button>
      </div>
    </div>
  `;
}

function renderComicPopBanner(s: GameState): string {
  const res = s.lastResolution;
  if (!res) {
    return `
      <div class="comic-strip-bar idle">
        <span class="comic-pop-tag">📢 开业首日</span>
        <span class="comic-pop-text">左右滑卡接客赚钱，第 3 天解锁首个海克斯外挂！</span>
      </div>
    `;
  }

  const deltaHtml = STAT_KEYS.map((k) => {
    const v = res.deltas[k];
    if (!v) return '';
    return `<span class="ticker-pill ${v > 0 ? 'pos' : 'neg'}">${STAT_META[k].label}${v > 0 ? '+' : ''}${v}</span>`;
  }).join('');

  const tone =
    res.rollKind === 'crit' || res.viral
      ? 'crit'
      : res.rollKind === 'backfire'
        ? 'backfire'
        : '';

  const tag =
    res.action === 'flip'
      ? res.viral
        ? '💥 掀桌爆上热搜'
        : '💀 掀桌砸坏设备'
      : res.rollKind === 'crit'
        ? '💥 赌狗暴击×2'
        : res.rollKind === 'backfire'
          ? '💀 赌狗翻车了'
          : `DAY${res.day} · ${escapeHtml(res.choiceLabel)}`;

  const combos =
    res.augmentTriggers && res.augmentTriggers.length > 0
      ? `<div class="combo-chips">${res.augmentTriggers
          .map((t) => `<span class="combo-chip">${escapeHtml(t)}</span>`)
          .join('')}</div>`
      : '';

  return `
    <div class="comic-strip-bar ${tone}">
      <div class="comic-pop-top">
        <span class="comic-pop-tag">${tag}</span>
        <div class="comic-pop-deltas">${deltaHtml}</div>
      </div>
      <div class="comic-pop-text">${escapeHtml(res.resultText)}</div>
      ${combos}
    </div>
  `;
}

function renderEndingModal(s: GameState, pack: ShopPack): string {
  if (!ctx.showingEndingModal || !s.endingKey) return '';
  const ending = pack.endings[s.endingKey];
  const reviveAllowed = canRevive(s, pack);
  const rc = ending.reviveCopy;
  const lastEvent = s.lastResolution?.eventTitle || '突如其来的变故';
  const causeText = ending.causeTemplate
    .replaceAll('{shopName}', s.shopName)
    .replaceAll('{day}', String(Math.max(1, s.day)))
    .replaceAll('{lastEvent}', lastEvent)
    .replaceAll('{cashYuan}', `¥${cashStatToYuan(s.stats.cash).toLocaleString('zh-CN')}`);

  return `
    <div class="result-overlay">
      <div class="result-modal ${ending.victory ? 'victory' : 'collapse'}">
        <span class="result-tag">${ending.victory ? '🏆 上市大捷！' : `🚨 第 ${s.day} 天倒闭！`}</span>
        <h2 class="result-title">${escapeHtml(ending.title)}</h2>
        <p class="result-text">${escapeHtml(causeText)}</p>
        ${
          reviveAllowed && rc
            ? `
            <div class="revive-inline-box">
              <div class="revive-inline-title">💡 救急翻盘（剩 ${s.revivesLeft} 次）：${escapeHtml(rc.title)}</div>
              <button class="primary-btn" id="btn-revive">${escapeHtml(rc.buttonLabel)}</button>
            </div>
          `
            : ''
        }
        <button class="${reviveAllowed ? 'secondary-btn' : 'primary-btn'}" id="btn-print-receipt">
          🖨️ 打印官方清算小票
        </button>
      </div>
    </div>
  `;
}

function renderPlayingScreen(): string {
  const s = ctx.state!;
  const pack = currentPack();
  const ev = getEventById(pack, s.currentEventId);
  const triggeredNames = s.lastResolution?.augmentTriggers?.join(' ') ?? '';

  const statsHtml = STAT_KEYS.map((k) => {
    const val = s.stats[k];
    const meta = STAT_META[k];
    const lowDanger = val <= 20;
    const ipoNear = k === 'cash' && val >= 80;
    const d = ctx.lastDeltas[k];
    const deltaBadge =
      typeof d === 'number' && d !== 0
        ? `<span class="stat-delta ${d > 0 ? 'pos' : 'neg'}">${d > 0 ? '+' : ''}${d}</span>`
        : '';

    let hint =
      k === 'cash'
        ? '100上市'
        : k === 'rep'
          ? '满100爆单'
          : k === 'hygiene'
            ? '满100金店'
            : '满100悟道';
    const nearFull = val >= 84;
    if (lowDanger) hint = '⚠告急!';
    else if (ipoNear) hint = '🏆冲上市!';
    else if (nearFull) {
      hint = k === 'rep' ? '🔥快爆单!' : k === 'hygiene' ? '✨快拿奖!' : '😎快悟道!';
    }

    return `
      <div class="stat-box ${lowDanger ? 'danger' : ''} ${ipoNear ? 'ipo-near' : ''}" data-stat-box="${k}">
        ${deltaBadge}
        <div class="stat-head">
          <span>${meta.icon}${meta.label}</span>
          <span class="stat-val">${val}</span>
          <span class="stat-dot"></span>
        </div>
        <div class="stat-bar-bg">
          <div class="stat-bar-fill" style="width:${val}%;background:${meta.color}"></div>
        </div>
        <div class="stat-cap-hint">${hint}</div>
      </div>
    `;
  }).join('');

  const augBarHtml =
    s.augments.length > 0
      ? `<div class="aug-bar">
           ${s.augments
             .map((id) => {
               const a = getAugmentById(id);
               if (!a) return '';
               const hit = triggeredNames.includes(a.icon);
               return `<button class="aug-chip ${a.tier} ${hit ? 'triggered' : ''}" data-aug-info="${a.id}">${a.icon} ${escapeHtml(a.name)}</button>`;
             })
             .join('')}
         </div>`
      : '';

  const leftRisky = ev ? isRiskyChoice(ev.left, s) : false;
  const rightRisky = ev ? isRiskyChoice(ev.right, s) : false;

  const avatarBadgeMap: Record<string, { icon: string; stamp: string }> = {
    landlord: { icon: '🏠', stamp: '催租!' },
    influencer: { icon: '📸', stamp: '探店!' },
    inspector: { icon: '🚨', stamp: '抽查!' },
    rider: { icon: '🛵', stamp: '急单!' },
    auntie: { icon: '🛍️', stamp: '砍价!' },
    office_lady: { icon: '☕', stamp: '续命!' },
    uncle: { icon: '🍺', stamp: '唠嗑!' },
    staff: { icon: '🧑‍🍳', stamp: '摸鱼!' },
    rival: { icon: '👀', stamp: '内卷!' },
    vip: { icon: '💼', stamp: '大单!' },
    supplier: { icon: '📦', stamp: '进货!' },
    student: { icon: '🎒', stamp: '打卡!' },
    cat: { icon: '🐱', stamp: '招财!' },
  };
  const badge = ev ? (avatarBadgeMap[ev.avatarKey] ?? { icon: '👤', stamp: '来客!' }) : null;

  const cardHtml = ev
    ? `
      <div class="card-stack">
        <div class="card-stack-layer layer-2" aria-hidden="true"></div>
        <div class="card-stack-layer layer-1" aria-hidden="true"></div>
        <article class="decision-card ${ev.boss ? 'boss-card' : ''}" id="decision-card">
          <div class="swipe-stamp left" id="stamp-left">← ${escapeHtml(ev.left.label)}</div>
          <div class="swipe-stamp right" id="stamp-right">${escapeHtml(ev.right.label)} →</div>

          <div class="card-meta">
            <span class="role-chip">${badge?.icon ?? '👤'} ${escapeHtml(ev.role)}</span>
            ${
              ev.boss
                ? `<span class="boss-chip">🚨 交租大考</span>`
                : ev.chainOnly
                  ? `<span class="boss-chip" style="background:#7c3aed">⛓️ 连锁后果</span>`
                  : `<span class="mood-stamp-chip">${badge?.stamp ?? '来客!'}</span>`
            }
          </div>

          <h2 class="card-title">${escapeHtml(ev.title)}</h2>
          <p class="card-body">${escapeHtml(ev.body)}</p>

          <div class="choice-buttons">
            <button class="choice-btn left-btn" id="btn-left">
              <span class="choice-dir">← 左滑<span class="kbd-only"> / A</span>${leftRisky ? `<span class="risk-badge">🎲赌狗×2</span>` : ''}</span>
              <span class="choice-label">${escapeHtml(ev.left.label)}</span>
            </button>
            <button class="choice-btn right-btn" id="btn-right">
              <span class="choice-dir">右滑<span class="kbd-only"> / D</span> →${rightRisky ? `<span class="risk-badge">🎲赌狗×2</span>` : ''}</span>
              <span class="choice-label">${escapeHtml(ev.right.label)}</span>
            </button>
          </div>
        </article>
      </div>
      <div class="swipe-hint">左右滑卡或点击决定 · 顶栏圆点看影响<span class="kbd-only"> · 空格掀桌</span></div>
    `
    : '';

  const flipReady = canTableFlip(s);
  const ragePips = Array.from({ length: s.rageMax }, (_, idx) => {
    return `<span class="rage-pip ${idx < s.rage ? 'filled' : ''}"></span>`;
  }).join('');

  return `
    ${renderTopHeader(true)}
    <section class="stats-grid">${statsHtml}</section>
    ${augBarHtml}
    <section class="scene-stage-v3">
      ${renderShopScene(s, pack, ev)}
      ${renderComicPopBanner(s)}
    </section>
    <main class="card-stage">${cardHtml}</main>
    <footer class="bottom-bar">
      <button class="rage-flip-btn ${flipReady ? 'ready' : ''}" id="btn-flip">
        <span>${flipReady ? '💥 怒气爆表！一键掀桌发疯！' : `💢 老板怒气 ${s.rage}/${s.rageMax}（受气攒满可掀桌）`}</span>
        <span class="rage-pips">${ragePips}</span>
      </button>
    </footer>
    ${renderAugmentOverlay(s)}
    ${renderEndingModal(s, pack)}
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
        <div class="receipt-save-tip">👆 长按上方小票直接存相册，去评论区晒你的奇葩死法！</div>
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
                     🎫 前往领券核销
                   </a>`
                : `<button class="secondary-btn" id="btn-sponsor-tip" style="font-size:13px;">
                     📱 到店出示二维码
                   </button>`
            }
          </section>
        `
          : ''
      }

      <section class="ending-actions">
        <button class="primary-btn" id="btn-download">💾 保存小票海报</button>
        <button class="secondary-btn" id="btn-copy">📋 复制战绩口令</button>
        <button class="secondary-btn" id="btn-gold-receipt" ${canGold ? '' : 'title="通关或上市后解锁"'}>
          ${
            !canGold
              ? '🔒 通关解锁黑金框'
              : s.goldenReceipt
                ? '🧾 换回经典纸'
                : '✨ 黑金上市框'
          }
        </button>
        <button class="secondary-btn" id="btn-replay-same">🔁 同口令 #${summary.seedCode}</button>
      </section>

      <button class="primary-btn" id="btn-replay-new" style="background:#1f1b18;color:#fde047;">
        🎲 再开一局冲新结局
      </button>
    </main>
    ${
      ctx.receiptLightboxOpen
        ? `
        <div class="lightbox-backdrop" id="lightbox-backdrop">
          <div class="lightbox-tip">👆 长按下方小票保存到相册，发评论区踢馆！</div>
          <img class="lightbox-img" src="${ctx.receiptUrl}" alt="高清清算小票" />
          <button class="lightbox-close" id="btn-close-lightbox">返回战报</button>
        </div>
      `
        : ''
    }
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
          <strong style="font-size:15.5px;">🏷️ 品牌定制工作台（隐藏模式）</strong>
          <button class="mini-btn" id="btn-close-drawer">关闭</button>
        </div>
        <div style="font-size:11.5px;color:#57534e;line-height:1.45;">
          支持上传品牌 Logo、定制主题色、店头灯牌、防刷唯一核销码与真实可扫二维码；关闭时玩家端保持 100% 纯净无广告。
        </div>
        <label class="toggle-row">
          <span>启用品牌专属定制模式</span>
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
            <span>品牌 Logo（同步印上招牌和小票）</span>
            ${logoPreview ? `<button class="mini-btn" id="btn-clear-logo">清除</button>` : ''}
          </div>
          <div class="field-row" style="align-items:center;">
            ${
              logoPreview
                ? `<img src="${logoPreview}" alt="Logo" style="width:36px;height:36px;border-radius:8px;border:2px solid #1f1b18;object-fit:cover;" />`
                : ''
            }
            <input type="file" id="sp-logo-file" accept="image/*" style="font-size:12px;flex:1;" />
          </div>
        </div>
        <div class="field-group">
          <div class="field-label"><span>店头霓虹灯牌文案</span></div>
          <input class="text-input" id="sp-awning" value="${escapeHtml(sp.awningText)}" placeholder="如：青岛鲜啤 · 撸串必配冰啤" style="width:100%;" />
        </div>
        <div class="field-group">
          <div class="field-label"><span>小票福利标题</span></div>
          <input class="text-input" id="sp-title" value="${escapeHtml(sp.couponTitle)}" placeholder="如：凭小票到店免费领 1 瓶精酿" style="width:100%;" />
        </div>
        <div class="field-group">
          <div class="field-label"><span>核销说明 + 券码前缀</span></div>
          <div class="field-row">
            <input class="text-input" id="sp-sub" value="${escapeHtml(sp.couponSubtitle)}" placeholder="满50可用·扫码核销" />
            <input class="text-input" id="sp-code" value="${escapeHtml(sp.couponCode)}" placeholder="BEER" style="max-width:96px;" />
          </div>
        </div>
        <div class="field-group">
          <div class="field-label"><span>领券跳转链接（自动生成小票二维码）</span></div>
          <input class="text-input" id="sp-url" value="${escapeHtml(sp.couponUrl || '')}" placeholder="https://example.com/coupon" style="width:100%;" />
        </div>
        <div class="ending-actions">
          <button class="primary-btn" id="btn-sp-save">✅ 保存并生效</button>
          <button class="secondary-btn" id="btn-sp-reset">↩ 退出定制</button>
        </div>
      </div>
    </div>
  `;
}

function bindCardSwipe(): void {
  const card = document.getElementById('decision-card');
  if (!card || !ctx.state || ctx.showingEndingModal || getPendingAugmentOffer(ctx.state)) return;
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

  card.addEventListener('pointerdown', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    dragging = true;
    startX = e.clientX;
    dx = 0;
    card.classList.add('dragging');
    card.setPointerCapture(e.pointerId);
  });

  card.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    dx = e.clientX - startX;
    const rot = Math.max(-13, Math.min(13, dx * 0.06));
    card.style.transform = `translate3d(${dx}px, ${Math.abs(dx) * 0.035}px, 0) rotate(${rot}deg)`;

    const ratio = Math.min(1, Math.abs(dx) / 68);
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
    card.classList.remove('dragging');
    updatePreviewStats(null);

    if (dx <= -68) {
      card.style.transform = 'translate3d(-360px, 24px, 0) rotate(-18deg)';
      window.setTimeout(() => handleChoice('left'), 100);
    } else if (dx >= 68) {
      card.style.transform = 'translate3d(360px, 24px, 0) rotate(18deg)';
      window.setTimeout(() => handleChoice('right'), 100);
    } else {
      card.style.transform = '';
      if (leftStamp) leftStamp.style.opacity = '0';
      if (rightStamp) rightStamp.style.opacity = '0';
    }
  };

  card.addEventListener('pointerup', finishDrag);
  card.addEventListener('pointercancel', finishDrag);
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
      showToast('🎵 背景音乐已开启');
      return;
    }
    const muted = bgm.toggleMute();
    render();
    showToast(muted ? '🔇 背景音乐已关闭' : '🎵 背景音乐已开启');
  });

  document.getElementById('btn-mute')?.addEventListener('click', () => {
    const muted = sfx.toggleMute();
    render();
    showToast(muted ? '交互音效已静音' : '交互音效已开启');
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
  document.getElementById('btn-open-settings')?.addEventListener('click', openSettings);
  document.getElementById('btn-tune-icon')?.addEventListener('click', openSettings);
  document.getElementById('btn-inline-rename')?.addEventListener('click', openSettings);

  const openAch = () => {
    sfx.playClick();
    ctx.achievementsDrawerOpen = true;
    render();
  };
  document.getElementById('btn-open-ach')?.addEventListener('click', openAch);
  document.getElementById('btn-dex-ach')?.addEventListener('click', openAch);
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

  document.getElementById('hero-title-tap')?.addEventListener('click', handleSecretBrandTap);
  document.getElementById('secret-brand-trigger')?.addEventListener('click', handleSecretBrandTap);

  // Start screen bindings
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
    const idx = (list.indexOf(ctx.customShopName) + 1) % list.length;
    ctx.customShopName = list[idx];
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
    showToast(`已切回今日同题 #${ctx.seedInput}`);
  });

  document.getElementById('btn-rand-seed')?.addEventListener('click', () => {
    sfx.playClick();
    ctx.seedInput = generateRandomSeedCode();
    render();
  });

  document.getElementById('btn-start')?.addEventListener('click', () => startNewGame());
  document.getElementById('btn-resume')?.addEventListener('click', () => resumeSavedGame());

  // Hextech Augment 3-pick bindings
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

  // Playing screen bindings
  document.getElementById('btn-left')?.addEventListener('click', () => handleChoice('left'));
  document.getElementById('btn-right')?.addEventListener('click', () => handleChoice('right'));
  document.getElementById('btn-flip')?.addEventListener('click', () => handleTableFlip());
  document.getElementById('btn-revive')?.addEventListener('click', () => handleRevive());
  document.getElementById('btn-print-receipt')?.addEventListener('click', () => {
    void enterEndingScreen();
  });

  if (ctx.screen === 'playing') {
    bindCardSwipe();
  }

  // Ending screen bindings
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
    const augLine =
      summary.augments.length > 0
        ? `\n海克斯外挂：${summary.augments.map((a) => `${a.icon}${a.name}`).join(' + ')}`
        : '';
    analytics.track('share_copy', { packId: ctx.state.packId, seedCode: summary.seedCode });
    void copyTextSafe(
      `${summary.shareText}${augLine}`,
      '战绩与挑战口令已复制，去评论区踢馆吧！',
      `挑战口令 #${summary.seedCode}，可长按小票直接保存`
    );
  });
  document.getElementById('btn-copy-coupon')?.addEventListener('click', () => {
    if (!ctx.state) return;
    const summary = buildRunSummary(ctx.state, currentPack());
    void copyTextSafe(
      summary.uniqueCouponCode,
      `已复制专属核销码 ${summary.uniqueCouponCode}！`,
      `专属核销码：${summary.uniqueCouponCode}`
    );
  });
  document.getElementById('btn-sponsor-tip')?.addEventListener('click', () => {
    showToast('长按保存小票海报，到店出示二维码即可核销！');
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

  // Hidden B2B Sponsor Drawer bindings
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
    const enabled = (document.getElementById('sp-enabled') as HTMLInputElement)?.checked;
    const brandName = (document.getElementById('sp-brand') as HTMLInputElement)?.value || '';
    const accentColor = (document.getElementById('sp-color') as HTMLInputElement)?.value || '';
    const awningText = (document.getElementById('sp-awning') as HTMLInputElement)?.value || '';
    const couponTitle = (document.getElementById('sp-title') as HTMLInputElement)?.value || '';
    const couponSubtitle = (document.getElementById('sp-sub') as HTMLInputElement)?.value || '';
    const couponCode = (document.getElementById('sp-code') as HTMLInputElement)?.value || '';
    const couponUrl = (document.getElementById('sp-url') as HTMLInputElement)?.value || '';

    ctx.sponsorOverride = {
      enabled,
      brandName,
      accentColor,
      awningText,
      couponTitle,
      couponSubtitle,
      couponCode,
      couponUrl,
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
    showToast(enabled ? '品牌专属模式已生效！' : '已切回纯净玩家模式');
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
    showToast('已恢复纯净默认模式');
  });
}

function renderAchievementsDrawer(): string {
  if (!ctx.achievementsDrawerOpen) return '';
  const profile = loadPlayerProfile();
  const unlockedSet = new Set(profile.unlockedAchievements);

  return `
    <div class="drawer-backdrop" id="ach-backdrop">
      <div class="drawer-sheet">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:15.5px;">🏆 老板成就勋章墙（${unlockedSet.size}/${ACHIEVEMENTS.length}）</strong>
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

function render(): void {
  const pack = currentPack();
  applyThemeVars(pack);

  let inner = '';
  if (ctx.screen === 'start') {
    inner = renderStartScreen();
  } else if (ctx.screen === 'playing') {
    inner = renderPlayingScreen();
  } else {
    inner = renderEndingScreen();
  }

  appEl.innerHTML = `
    <div class="phone-shell ${ctx.shakeActive ? 'shake' : ''}">
      ${inner}
      ${renderSettingsDrawer()}
      ${renderAchievementsDrawer()}
      ${renderSponsorDrawer()}
    </div>
  `;
  bindEvents();
}

// Auto-pause BGM when user switches tabs or locks screen
document.addEventListener('visibilitychange', () => {
  bgm.setPaused(document.hidden);
});

// Desktop keyboard controls
window.addEventListener('keydown', (e) => {
  if (ctx.sponsorDrawerOpen || ctx.settingsDrawerOpen || ctx.receiptLightboxOpen) return;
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
