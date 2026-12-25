import { STAT_META } from '../core/engine';
import type { RunSummary } from '../data/types';
import { drawQrCode } from './qrcode';

const NO_LINE_START = new Set([
  '！', '。', '，', '、', '？', '；', '：', '）', '】', '」', '』', '”', '’',
  '!', '.', ',', '?', ';', ':', ')', ']',
]);

/**
 * Smart Chinese line wrapper that prevents orphan punctuation or 1-char widows on the final line.
 */
function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const lines: string[] = [];
  let current = '';
  for (const ch of text) {
    if (ch === '\n') {
      lines.push(current);
      current = '';
      continue;
    }
    const candidate = current + ch;
    if (ctx.measureText(candidate).width > maxWidth && current.length > 0) {
      if (NO_LINE_START.has(ch)) {
        // Keep punctuation attached to current line
        lines.push(candidate);
        current = '';
      } else {
        lines.push(current);
        current = ch;
      }
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);

  // Pull one char down if the last line is a 1-2 char widow (e.g. "位" or "赞")
  if (lines.length >= 2) {
    const last = lines[lines.length - 1];
    const prev = lines[lines.length - 2];
    if (last.length <= 2 && prev.length > 6) {
      lines[lines.length - 2] = prev.slice(0, -1);
      lines[lines.length - 1] = prev.slice(-1) + last;
    }
  }
  return lines;
}

function drawZigzagPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  tooth = 18
): void {
  const count = Math.floor(w / tooth);
  const step = w / count;
  ctx.beginPath();
  ctx.moveTo(x, y + 8);
  for (let i = 0; i < count; i += 1) {
    ctx.lineTo(x + i * step + step * 0.5, y);
    ctx.lineTo(x + (i + 1) * step, y + 8);
  }
  ctx.lineTo(x + w, y + h - 8);
  for (let i = count; i > 0; i -= 1) {
    ctx.lineTo(x + i * step - step * 0.5, y + h);
    ctx.lineTo(x + (i - 1) * step, y + h - 8);
  }
  ctx.closePath();
}

function drawReceiptInternal(
  ctx: CanvasRenderingContext2D,
  summary: RunSummary,
  logoImg: HTMLImageElement | null
): void {
  const sp = summary.sponsor;
  const hasSponsor = sp.enabled;
  const hasAugments = summary.augments.length > 0;
  const W = 720;
  const H = (hasSponsor ? 1240 : 1100) + (hasAugments ? 78 : 0);
  ctx.canvas.width = W;
  ctx.canvas.height = H;

  const isGold = summary.goldenReceipt;
  const bgOuter = isGold ? '#1A1614' : '#E7DEC8';
  const paperBg = isGold ? '#231F1B' : '#FFFCF5';
  const ink = isGold ? '#FDE68A' : '#1F1B18';
  const subInk = isGold ? '#D6C3A5' : '#57534E';
  const accent = summary.ending.victory ? '#16A34A' : '#DC2626';
  const sealColor = isGold ? '#F59E0B' : accent;

  const fontStack =
    '"PingFang SC", "Microsoft YaHei", "Noto Sans SC", system-ui, -apple-system, sans-serif';
  const monoStack = '"JetBrains Mono", "Cascadia Mono", Consolas, monospace';

  // Outer backdrop
  ctx.fillStyle = bgOuter;
  ctx.fillRect(0, 0, W, H);

  // Subtle drop shadow under thermal paper
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.22)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  drawZigzagPath(ctx, 44, 28, W - 88, H - 56, 18);
  ctx.fillStyle = paperBg;
  ctx.fill();
  ctx.restore();

  // Crisp paper outline
  drawZigzagPath(ctx, 44, 28, W - 88, H - 56, 18);
  ctx.strokeStyle = isGold ? '#F59E0B' : '#1F1B18';
  ctx.lineWidth = 3;
  ctx.stroke();

  const left = 80;
  const right = W - 80;
  const contentW = right - left;
  let y = 84;

  // Header
  ctx.fillStyle = subInk;
  ctx.font = `700 19px ${monoStack}`;
  ctx.textAlign = 'center';
  ctx.fillText('*** 倒闭倒计时 · 官方结业清算小票 ***', W / 2, y);

  y += 48;
  ctx.fillStyle = ink;
  ctx.font = `900 42px ${fontStack}`;
  ctx.fillText(summary.shopName.slice(0, 12), W / 2, y);

  y += 30;
  ctx.fillStyle = subInk;
  ctx.font = `600 19px ${fontStack}`;
  ctx.fillText(`${summary.packName}  |  挑战口令 #${summary.seedCode}`, W / 2, y);

  const drawDashedLine = (ly: number) => {
    ctx.strokeStyle = subInk;
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(left, ly);
    ctx.lineTo(right, ly);
    ctx.stroke();
    ctx.setLineDash([]);
  };

  y += 24;
  drawDashedLine(y);

  // Big Metrics Row
  y += 38;
  ctx.textAlign = 'left';
  ctx.fillStyle = subInk;
  ctx.font = `700 19px ${fontStack}`;
  ctx.fillText('存活天数', left, y);
  ctx.fillText('最终账面', left + 185, y);
  ctx.fillText('综合评级', left + 395, y);

  y += 46;
  ctx.fillStyle = ink;
  ctx.font = `900 40px ${monoStack}`;
  ctx.fillText(`${summary.daysSurvived}天`, left, y);
  ctx.fillText(`¥${summary.finalCashYuan.toLocaleString('zh-CN')}`, left + 185, y);
  ctx.fillStyle = sealColor;
  ctx.fillText(`${summary.rank} 级`, left + 395, y);

  y += 32;
  ctx.fillStyle = subInk;
  ctx.font = `700 20px ${fontStack}`;
  ctx.fillText(
    `${summary.rankTitle} · 击败全国 ${summary.beatPercent}% 创业者`,
    left,
    y
  );

  y += 24;
  drawDashedLine(y);

  // Ending Narrative
  y += 34;
  ctx.fillStyle = sealColor;
  ctx.font = `900 24px ${fontStack}`;
  ctx.fillText(`【${summary.ending.title}】`, left, y);

  y += 34;
  ctx.fillStyle = ink;
  ctx.font = `600 21px ${fontStack}`;
  const causeLines = wrapLines(ctx, summary.causeText, contentW);
  for (const line of causeLines.slice(0, 3)) {
    ctx.fillText(line, left, y);
    y += 31;
  }

  // Roast Tags Pills
  y += 10;
  let pillX = left;
  for (const tag of summary.ending.roastTags) {
    const label = `#${tag}`;
    ctx.font = `800 19px ${fontStack}`;
    const tw = ctx.measureText(label).width + 26;
    ctx.fillStyle = isGold ? '#3B3026' : '#FEF3C7';
    ctx.strokeStyle = isGold ? '#F59E0B' : '#1F1B18';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(pillX, y - 22, tw, 34, 17);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.fillText(label, pillX + 13, y + 1);
    pillX += tw + 10;
  }

  // Hot Search Highlight (clean 1-2 lines with no widow char)
  y += 40;
  if (summary.headlines.length > 0) {
    const topHeadline = summary.headlines[summary.headlines.length - 1];
    ctx.font = `800 19px ${fontStack}`;
    const hlLines = wrapLines(ctx, `🔥 热搜名场面：${topHeadline}`, contentW - 28).slice(0, 2);
    const boxH = hlLines.length > 1 ? 66 : 44;

    ctx.fillStyle = isGold ? '#332920' : '#FEE2E2';
    ctx.strokeStyle = isGold ? '#F59E0B' : '#EF4444';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(left, y - 22, contentW, boxH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isGold ? '#FDE047' : '#B91C1C';
    ctx.fillText(hlLines[0] ?? '', left + 14, y + 6);
    if (hlLines[1]) {
      ctx.fillText(hlLines[1], left + 14, y + 32);
    }
    y += boxH + 14;
  }

  // Chosen Hextech Augments Showcase
  if (hasAugments) {
    drawDashedLine(y);
    y += 28;
    ctx.fillStyle = subInk;
    ctx.font = `800 18px ${monoStack}`;
    ctx.fillText('HEXTECH BUILDS / 本局海克斯构筑', left, y);
    y += 32;

    let ax = left;
    for (const aug of summary.augments.slice(0, 4)) {
      const tierTag = aug.tier === 'prismatic' ? '彩' : aug.tier === 'gold' ? '金' : '银';
      const label = `[${tierTag}]${aug.name}`;
      ctx.font = `800 17px ${fontStack}`;
      const aw = ctx.measureText(label).width + 20;
      if (ax + aw > right) break;

      ctx.fillStyle =
        aug.tier === 'prismatic'
          ? isGold
            ? '#4C1D95'
            : '#F3E8FF'
          : aug.tier === 'gold'
            ? isGold
              ? '#422006'
              : '#FEF9C3'
            : isGold
              ? '#334155'
              : '#F1F5F9';
      ctx.strokeStyle =
        aug.tier === 'prismatic'
          ? '#9333EA'
          : aug.tier === 'gold'
            ? '#CA8A04'
            : '#64748B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(ax, y - 20, aw, 30, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle =
        aug.tier === 'prismatic'
          ? isGold
            ? '#E9D5FF'
            : '#6B21A8'
          : aug.tier === 'gold'
            ? isGold
              ? '#FDE047'
              : '#854D0E'
            : ink;
      ctx.fillText(label, ax + 10, y + 1);
      ax += aw + 8;
    }
    y += 22;
  }

  // POS Itemized Highlights ("本局名场面流水明细")
  if (summary.highlights.length > 0) {
    drawDashedLine(y);
    y += 28;
    ctx.fillStyle = subInk;
    ctx.font = `800 18px ${monoStack}`;
    ctx.fillText('ITEMIZED LOG / 本局名场面流水', left, y);
    y += 28;

    for (const item of summary.highlights) {
      const dayTag = `DAY${String(item.day).padStart(2, '0')}`;
      ctx.textAlign = 'left';
      ctx.fillStyle = ink;
      ctx.font = `700 19px ${fontStack}`;
      ctx.fillText(`${dayTag}  ${item.title.slice(0, 14)}`, left, y);

      ctx.textAlign = 'right';
      const isNegTag =
        item.outcomeTag.includes('避雷') ||
        item.outcomeTag.includes('出血') ||
        item.outcomeTag.includes('告急') ||
        item.outcomeTag.includes('发疯');
      ctx.fillStyle = isNegTag ? '#DC2626' : isGold ? '#FDE047' : '#16A34A';
      ctx.font = `800 19px ${monoStack}`;
      ctx.fillText(item.outcomeTag, right, y);
      y += 30;
    }
    ctx.textAlign = 'left';
    y += 4;
  }

  // 4-Stat Snapshot Bar
  drawDashedLine(y);
  y += 30;
  const statKeys = ['cash', 'rep', 'hygiene', 'sanity'] as const;
  const colW = contentW / 4;
  statKeys.forEach((k, idx) => {
    const sx = left + idx * colW;
    const val = summary.stats[k];
    ctx.fillStyle = subInk;
    ctx.font = `700 18px ${fontStack}`;
    ctx.fillText(`${STAT_META[k].icon} ${STAT_META[k].label}`, sx, y);
    ctx.fillStyle = ink;
    ctx.font = `900 24px ${monoStack}`;
    ctx.fillText(`${val}/100`, sx, y + 28);
  });

  // B2B Brand Sponsor Block (ONLY rendered when explicitly enabled — ZERO rental copy in C-end mode!)
  if (hasSponsor) {
    y += 58;
    const boxAccent = sp.accentColor || '#EA580C';
    ctx.fillStyle = isGold ? '#2D261F' : '#FFF7ED';
    ctx.strokeStyle = boxAccent;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.roundRect(left, y, contentW, 152, 12);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    const qrSize = 114;
    const qrX = right - qrSize - 16;
    const qrY = y + 19;
    const qrPayload = sp.couponUrl?.trim() || `${sp.brandName}:${summary.uniqueCouponCode}`;
    drawQrCode(ctx, qrPayload, qrX, qrY, qrSize, '#1F1B18', '#FFFFFF');

    let textLeft = left + 16;
    if (logoImg) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(left + 16, y + 18, 44, 44, 8);
      ctx.clip();
      ctx.drawImage(logoImg, left + 16, y + 18, 44, 44);
      ctx.restore();
      textLeft = left + 70;
    }

    const maxTextW = qrX - textLeft - 14;
    ctx.fillStyle = boxAccent;
    ctx.font = `900 19px ${fontStack}`;
    ctx.fillText(`🎁 ${sp.brandName || '合作门店'} · 专属核销券`, textLeft, y + 36);

    ctx.fillStyle = ink;
    ctx.font = `800 22px ${fontStack}`;
    const titleLines = wrapLines(ctx, sp.couponTitle || '凭小票享专属福利', maxTextW);
    ctx.fillText(titleLines[0] ?? '', textLeft, y + 68);

    ctx.fillStyle = subInk;
    ctx.font = `600 17px ${fontStack}`;
    const subLines = wrapLines(ctx, sp.couponSubtitle || '扫码或出示唯一券码核销', maxTextW);
    ctx.fillText(subLines[0] ?? '', textLeft, y + 96);

    // Unique Anti-Fraud Coupon Code Pill
    ctx.fillStyle = boxAccent;
    ctx.beginPath();
    ctx.roundRect(left + 16, y + 108, Math.min(260, qrX - left - 32), 30, 6);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 16px ${monoStack}`;
    ctx.fillText(`券码 ${summary.uniqueCouponCode}`, left + 28, y + 129);
  }

  // Official Tilted Stamp Seal — cleanly positioned above barcode with zero text overlap
  ctx.save();
  ctx.translate(right - 92, H - 186);
  ctx.rotate(-0.16);
  ctx.fillStyle = isGold ? 'rgba(35, 31, 27, 0.94)' : 'rgba(255, 252, 245, 0.94)';
  ctx.fillRect(-82, -32, 164, 64);
  ctx.strokeStyle = sealColor;
  ctx.lineWidth = 5;
  ctx.strokeRect(-80, -30, 160, 60);
  ctx.lineWidth = 2;
  ctx.strokeRect(-73, -23, 146, 46);
  ctx.fillStyle = sealColor;
  ctx.font = `900 29px ${fontStack}`;
  ctx.textAlign = 'center';
  ctx.fillText(summary.ending.stamp, 0, 10);
  ctx.restore();

  // Barcode Footer
  const barY = H - 134;
  ctx.fillStyle = ink;
  let bx = left + 20;
  const seedNum = Number.parseInt(summary.seedCode, 10) || 4821;
  for (let i = 0; i < 66; i += 1) {
    const bw = ((seedNum + i * 17) % 3) * 2 + 2;
    if ((seedNum + i * 7) % 2 === 0) {
      ctx.fillRect(bx, barY, bw, 42);
    }
    bx += bw + 3;
    if (bx > right - 24) break;
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = subInk;
  ctx.font = `700 18px ${monoStack}`;
  ctx.fillText(
    `NO.${summary.seedCode}-${String(summary.daysSurvived).padStart(2, '0')}  ·  截屏发评论区，不服来破！`,
    W / 2,
    H - 64
  );
}

export function renderReceiptDataUrl(summary: RunSummary): string {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  drawReceiptInternal(ctx, summary, null);
  return canvas.toDataURL('image/png');
}

export async function renderReceiptDataUrlAsync(summary: RunSummary): Promise<string> {
  const logoSrc = summary.sponsor.enabled ? summary.sponsor.logoDataUrl : undefined;
  if (!logoSrc) {
    return renderReceiptDataUrl(summary);
  }
  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = logoSrc;
  });
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  drawReceiptInternal(ctx, summary, img);
  return canvas.toDataURL('image/png');
}
