export { drawQrCode, encodeQrMatrix } from './qrcode';

const NO_LINE_START = new Set([
  '！', '。', '，', '、', '？', '；', '：', '）', '】', '」', '』', '”', '’',
  '!', '.', ',', '?', ';', ':', ')', ']',
]);

/**
 * Smart Chinese line wrapper that prevents orphan punctuation or 1-char widows on the final line.
 */
export function wrapChineseLines(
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

export function drawZigzagRect(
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
