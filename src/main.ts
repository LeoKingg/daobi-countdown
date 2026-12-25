import './ui/styles.css';

import { sfx } from './audio/sfx';
import {
  applyChoice,
  applyRevive,
  applyTableFlip,
  buildRunSummary,
  canRevive,
  cashStatToYuan,
  createInitialState,
  getEventById,
  grantRefillFlip,
  scaleEffectDelta,
  STAT_KEYS,
  STAT_META,
} from './core/engine';
import {
  createDemoAdapter,
  loadSponsorOverride,
  saveSponsorOverride,
} from './core/monetization';
import {
  generateRandomSeedCode,
  getDailySeedCode,
  normalizeSeedCode,
} from './core/rng';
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
  sponsorOverride: Partial<SponsorConfig> | null;
  sponsorDrawerOpen: boolean;
  pendingLogoDataUrl: string | undefined;
  toastText: string;
  toastTimer: number | null;
  shakeActive: boolean;
  lastDeltas: Partial<Record<StatKey, number>>;
  secretTapCount: number;
  secretTapTimer: number | null;
}

const adapter = createDemoAdapter();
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
  sponsorOverride: loadSponsorOverride(),
  sponsorDrawerOpen: brandParamOpen,
  pendingLogoDataUrl: loadSponsorOverride()?.logoDataUrl,
  toastText: '',
  toastTimer: null,
  shakeActive: false,
  lastDeltas: {},
  secretTapCount: 0,
  secretTapTimer: null,
};

const appEl = document.getElementById('app')!;

const SVG_SOUND_ON = `<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>`;
const SVG_SOUND_OFF = `<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>`;
const SVG_HOME = `<svg viewBox="0 0 24 24"><path d="M3 10.5L12 3l9 7.5"></path><path d="M5 9.5V20h14V9.5"></path></svg>`;

function currentPack(): ShopPack {
  return resolvePackWithSponsor(getPackById(ctx.selectedPackId), ctx.sponsorOverride);
}

function showToast(text: string): void {
  ctx.toastText = text;
  if (ctx.toastTimer) window.clearTimeout(ctx.toastTimer);
  render();
  ctx.toastTimer = window.setTimeout(() => {
    ctx.toastText = '';
    render();
  }, 2200);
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
  ctx.screen = 'playing';
  ctx.showingEndingModal = false;
  ctx.receiptUrl = '';
  ctx.lastDeltas = {};
  render();
}

function handleChoice(side: 'left' | 'right'): void {
  if (!ctx.state || ctx.showingEndingModal || ctx.state.endingKey) return;
  const pack = currentPack();
  sfx.playSwipe();
  const next = applyChoice(ctx.state, pack, side);
  ctx.lastDeltas = next.lastResolution?.deltas ?? {};
  ctx.state = next;

  const cashDelta = ctx.lastDeltas.cash ?? 0;
  if (cashDelta >= 8) {
    sfx.playCash();
  } else if (cashDelta <= -8 || (ctx.lastDeltas.hygiene ?? 0) <= -8) {
    sfx.playDanger();
    triggerShake();
  }

  if (next.endingKey) {
    ctx.showingEndingModal = true;
    const isWin = pack.endings[next.endingKey].victory;
    if (isWin) sfx.playVictory();
    else sfx.playBankrupt();
  } else {
    const nextEv = getEventById(pack, next.currentEventId);
    if (nextEv?.boss) {
      sfx.playBossAlert();
    }
  }
  render();
}

function handleTableFlip(): void {
  if (!ctx.state || ctx.showingEndingModal || ctx.state.endingKey) return;
  const pack = currentPack();

  if (ctx.state.flipsLeft <= 0) {
    void adapter.requestReward('refillFlip').then((res) => {
      if (res.granted && ctx.state) {
        ctx.state = grantRefillFlip(ctx.state);
        sfx.playCash();
        showToast(res.message);
      }
    });
    return;
  }

  sfx.playTableFlip();
  triggerShake();
  const next = applyTableFlip(ctx.state, pack);
  ctx.lastDeltas = next.lastResolution?.deltas ?? {};
  ctx.state = next;

  if (next.endingKey) {
    ctx.showingEndingModal = true;
    const isWin = pack.endings[next.endingKey].victory;
    if (isWin) sfx.playVictory();
    else sfx.playBankrupt();
  }
  render();
}

async function enterEndingScreen(): Promise<void> {
  if (!ctx.state) return;
  const pack = currentPack();
  ctx.showingEndingModal = false;
  const summary = buildRunSummary(ctx.state, pack);
  ctx.receiptUrl = await renderReceiptDataUrlAsync(summary);
  ctx.screen = 'ending';
  sfx.playReceiptPrint();
  render();
}

function handleRevive(): void {
  if (!ctx.state) return;
  const pack = currentPack();
  if (!canRevive(ctx.state, pack)) return;
  void adapter.requestReward('revive').then((res) => {
    if (res.granted && ctx.state) {
      ctx.state = applyRevive(ctx.state, pack);
      ctx.screen = 'playing';
      ctx.showingEndingModal = false;
      ctx.receiptUrl = '';
      ctx.lastDeltas = {};
      sfx.playVictory();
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
  showToast(ctx.state.goldenReceipt ? '已切换黑金上市纪念框！' : '已切回经典热敏纸！');
}

function downloadReceipt(): void {
  if (!ctx.receiptUrl || !ctx.state) return;
  const a = document.createElement('a');
  a.href = ctx.receiptUrl;
  a.download = `清算小票-${ctx.state.shopName}-${ctx.state.seedCode}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  sfx.playCash();
  showToast('已保存清算小票 PNG！');
}

async function copyTextSafe(text: string, okMsg: string, fallbackMsg: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    sfx.playClick();
    showToast(okMsg);
  } catch {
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
    <header class="top-bar">
      ${
        showRunMeta && s
          ? `<div class="day-pill ${isBoss ? 'boss' : ''}">
               ${isBoss ? '🚨 BOSS日' : '📅'} 第 ${s.day}/${pack.targetDays} 天
             </div>
             <div class="cash-pill">¥${cashStatToYuan(s.stats.cash).toLocaleString('zh-CN')}</div>`
          : `<div class="day-pill" id="secret-brand-trigger">🔥 倒闭倒计时</div>
             <div class="cash-pill">#${ctx.seedInput}</div>`
      }
      <div class="icon-actions">
        <button class="icon-btn" id="btn-mute" title="开关音效" aria-label="开关音效">
          ${sfx.isMuted() ? SVG_SOUND_OFF : SVG_SOUND_ON}
        </button>
        ${
          ctx.screen !== 'start'
            ? `<button class="icon-btn" id="btn-home" title="返回首页" aria-label="返回首页">${SVG_HOME}</button>`
            : ''
        }
      </div>
    </header>
  `;
}

function renderStartScreen(): string {
  return `
    ${renderTopHeader(false)}
    <main class="start-screen">
      <section class="hero-card">
        <span class="hero-stamp">30天硬核挑战</span>
        <h1 class="hero-title" id="hero-title-tap">倒闭倒计时</h1>
        <p class="hero-sub">
          辞职带积蓄开街边小店！四项<strong>归 0 必倒闭</strong>，<strong>口碑/精神冲到 100 也会乐极生悲</strong>；死死控在安全区扛满 30 天，或滚到 <strong>¥100,000</strong> 直接上市！
        </p>
        <div class="rule-pills">
          <div class="rule-pill">¥资金 100上市</div>
          <div class="rule-pill">★口碑 控1~99</div>
          <div class="rule-pill">✦卫生 防归零</div>
          <div class="rule-pill">⚡精神 控1~99</div>
        </div>
      </section>

      <section class="pack-list" aria-label="选择门店包">
        ${SHOP_PACKS.map(
          (p) => `
          <button class="pack-card ${p.id === ctx.selectedPackId ? 'active' : ''}" data-pack="${p.id}">
            <span class="pack-badge">${escapeHtml(p.badge)}</span>
            <div class="pack-name">${escapeHtml(p.name)}</div>
            <div class="pack-desc">${escapeHtml(p.subtitle)}</div>
          </button>
        `
        ).join('')}
      </section>

      <section class="field-group">
        <div class="field-label">
          <span>🪧 你的店名（直接印在门头招牌和清算小票上）</span>
          <button class="mini-btn" id="btn-rand-name">🎲 换一个</button>
        </div>
        <div class="field-row">
          <input
            class="text-input"
            id="input-shop-name"
            type="text"
            maxlength="12"
            value="${escapeHtml(ctx.customShopName)}"
            placeholder="输入你的店名"
          />
        </div>
      </section>

      <section class="field-group">
        <div class="field-label">
          <span>⚔️ 4位挑战口令（同口令抽到相同牌局节奏）</span>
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
          <button class="mini-btn" id="btn-rand-seed">换一局</button>
        </div>
      </section>

      <button class="primary-btn" id="btn-start">🚀 砸锅卖铁，立刻开业！</button>
    </main>
  `;
}

function renderLiveTicker(s: GameState): string {
  const res = s.lastResolution;
  if (!res) {
    return `<div class="live-ticker idle">👆 左右滑动卡片或直接点击下方选项，开干第一天！</div>`;
  }

  const deltaHtml = STAT_KEYS.map((k) => {
    const v = res.deltas[k];
    if (!v) return '';
    return `<span class="ticker-pill ${v > 0 ? 'pos' : 'neg'}">${STAT_META[k].label}${v > 0 ? '+' : ''}${v}</span>`;
  }).join('');

  const prefix =
    res.action === 'flip'
      ? `💥 DAY${res.day} 掀桌热搜`
      : res.action === 'revive'
        ? `⚡ DAY${res.day} 绝地续命`
        : `DAY${res.day} · ${escapeHtml(res.choiceLabel)}`;

  const extra = res.headline
    ? ` 🔥 ${escapeHtml(res.headline)}`
    : res.chainTriggered
      ? ' ⛓️ 已埋伏笔'
      : '';

  return `
    <section class="live-ticker ${res.viral || res.action === 'flip' ? 'viral' : ''}">
      <div class="ticker-head">
        <span class="ticker-badge">${prefix}</span>
        <div class="ticker-deltas">${deltaHtml}</div>
      </div>
      <div class="ticker-text">${escapeHtml(res.resultText)}${extra}</div>
    </section>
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
        <span class="result-tag">${ending.victory ? '🏆 达成真结局！' : `🚨 第 ${s.day} 天触发结业！`}</span>
        <h2 class="result-title">${escapeHtml(ending.title)}</h2>
        ${
          s.lastResolution
            ? `<p class="result-text" style="color:#57534e;font-size:13px;">上一拍：${escapeHtml(s.lastResolution.resultText)}</p>`
            : ''
        }
        <p class="result-text">${escapeHtml(causeText)}</p>
        ${
          reviveAllowed && rc
            ? `
            <div class="revive-inline-box">
              <div class="revive-inline-title">💡 还有一次救急机会：${escapeHtml(rc.title)}</div>
              <div class="revive-inline-desc">${escapeHtml(rc.desc)}</div>
              <button class="primary-btn" id="btn-revive">${escapeHtml(rc.buttonLabel)}</button>
            </div>
          `
            : ''
        }
        <button class="${reviveAllowed ? 'secondary-btn' : 'primary-btn'}" id="btn-print-receipt">
          🖨️ 打印官方结业清算小票
        </button>
      </div>
    </div>
  `;
}

function renderPlayingScreen(): string {
  const s = ctx.state!;
  const pack = currentPack();
  const ev = getEventById(pack, s.currentEventId);

  const statsHtml = STAT_KEYS.map((k) => {
    const val = s.stats[k];
    const meta = STAT_META[k];
    const hasOverheat = k === 'rep' || k === 'sanity';
    const lowDanger = val <= 20;
    const highDanger = hasOverheat && val >= 84;
    const ipoNear = k === 'cash' && val >= 80;
    const danger = lowDanger || highDanger;
    const d = ctx.lastDeltas[k];
    const deltaBadge =
      typeof d === 'number' && d !== 0
        ? `<span class="stat-delta ${d > 0 ? 'pos' : 'neg'}">${d > 0 ? '+' : ''}${d}</span>`
        : '';

    let hint = hasOverheat ? '控 1~99' : k === 'cash' ? '100 上市' : '防归零';
    if (lowDanger) hint = '⚠ 告急!';
    else if (highDanger) hint = k === 'rep' ? '🔥 过热!' : '🫠 太佛!';
    else if (ipoNear) hint = '🏆 冲上市!';

    return `
      <div class="stat-box ${danger ? 'danger' : ''} ${ipoNear ? 'ipo-near' : ''}" data-stat-box="${k}">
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

  const cardHtml = ev
    ? `
      <article class="decision-card ${ev.boss ? 'boss-card' : ''}" id="decision-card">
        <div class="swipe-stamp left" id="stamp-left">← ${escapeHtml(ev.left.label)}</div>
        <div class="swipe-stamp right" id="stamp-right">${escapeHtml(ev.right.label)} →</div>

        <div class="card-meta">
          <span class="role-chip">👤 ${escapeHtml(ev.role)}</span>
          ${
            ev.boss
              ? `<span class="boss-chip">🚨 每5天大考</span>`
              : ev.chainOnly
                ? `<span class="boss-chip" style="background:#7c3aed">⛓️ 连锁后果</span>`
                : `<span style="font-size:11.5px;font-weight:800;color:#78716c">#${s.seedCode}</span>`
          }
        </div>

        <h2 class="card-title">${escapeHtml(ev.title)}</h2>
        <p class="card-body">${escapeHtml(ev.body)}</p>

        <div class="choice-buttons">
          <button class="choice-btn left-btn" id="btn-left">
            <span class="choice-dir">← 左滑<span class="kbd-only"> / A</span></span>
            <span class="choice-label">${escapeHtml(ev.left.label)}</span>
            ${ev.left.preview ? `<span class="choice-preview">${escapeHtml(ev.left.preview)}</span>` : ''}
          </button>
          <button class="choice-btn right-btn" id="btn-right">
            <span class="choice-dir">右滑<span class="kbd-only"> / D</span> →</span>
            <span class="choice-label">${escapeHtml(ev.right.label)}</span>
            ${ev.right.preview ? `<span class="choice-preview">${escapeHtml(ev.right.preview)}</span>` : ''}
          </button>
        </div>
      </article>
      <div class="swipe-hint">按住卡片左右微拖，可看顶部大小圆点预测影响力度<span class="kbd-only"> · 空格掀桌</span></div>
    `
    : '';

  return `
    ${renderTopHeader(true)}
    <section class="stats-grid">${statsHtml}</section>
    <section class="scene-wrap">${renderShopScene(s, pack, ev)}</section>
    ${renderLiveTicker(s)}
    <main class="card-stage">${cardHtml}</main>
    <footer class="bottom-bar">
      <button class="flip-btn ${s.flipsLeft <= 0 ? 'refill' : ''}" id="btn-flip">
        ${
          s.flipsLeft > 0
            ? `💥 忍无可忍 · 掀桌发疯（剩 ${s.flipsLeft} 次）`
            : '🔥 憋不住了？重新蓄满 1 次掀桌机会'
        }
      </button>
    </footer>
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
            src="${ctx.receiptUrl}"
            alt="清算小票海报"
          />
        </div>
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
        🎲 换新口令再开一家店
      </button>
    </main>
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
  if (!card || !ctx.state || ctx.showingEndingModal) return;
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
        el.classList.toggle('preview-big', mag >= 9);
        el.classList.toggle('preview-small', mag < 9);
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
  document.getElementById('btn-mute')?.addEventListener('click', () => {
    const muted = sfx.toggleMute();
    showToast(muted ? '音效已静音' : '音效已开启');
  });

  document.getElementById('btn-home')?.addEventListener('click', () => {
    sfx.playClick();
    ctx.screen = 'start';
    ctx.showingEndingModal = false;
    render();
  });

  // Secret 5-tap entry on title for B2B brand workbench (invisible to regular players & reviewers)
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
    showToast(`已切回今日同题 #${ctx.seedInput}`);
  });

  document.getElementById('btn-rand-seed')?.addEventListener('click', () => {
    sfx.playClick();
    ctx.seedInput = generateRandomSeedCode();
    render();
  });

  document.getElementById('btn-start')?.addEventListener('click', () => startNewGame());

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
  document.getElementById('btn-copy')?.addEventListener('click', () => {
    if (!ctx.state) return;
    const summary = buildRunSummary(ctx.state, currentPack());
    void copyTextSafe(
      summary.shareText,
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
    showToast('保存小票海报，到店出示二维码或券码即可核销！');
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
    }
    sfx.playClick();
    showToast('已恢复纯净默认模式');
  });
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
      ${renderSponsorDrawer()}
      ${ctx.toastText ? `<div class="toast">${escapeHtml(ctx.toastText)}</div>` : ''}
    </div>
  `;
  bindEvents();
}

// Desktop keyboard controls
window.addEventListener('keydown', (e) => {
  if (ctx.sponsorDrawerOpen) return;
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
