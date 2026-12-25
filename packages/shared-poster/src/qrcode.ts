/**
 * Minimal zero-dependency QR Code Version 2 / 3 (Byte mode, ECC Level L) encoder
 * for drawing crisp, real scannable QR codes onto the HTML5 Canvas receipt.
 * Supports up to 53 UTF-8 bytes (ideal for coupon codes & short promo URLs).
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(function initGalois() {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data: number[], eccCount: number): number[] {
  const gen = rsGeneratorPoly(eccCount);
  const buf = [...data, ...new Array<number>(eccCount).fill(0)];
  for (let i = 0; i < data.length; i += 1) {
    const factor = buf[i];
    if (factor !== 0) {
      for (let j = 0; j < gen.length; j += 1) {
        buf[i + j] ^= gfMul(gen[j], factor);
      }
    }
  }
  return buf.slice(data.length);
}

interface QrVersionSpec {
  version: number;
  size: number;
  dataBytes: number;
  eccBytes: number;
  alignPos: number[];
}

const VERSIONS: QrVersionSpec[] = [
  { version: 1, size: 21, dataBytes: 19, eccBytes: 7, alignPos: [] },
  { version: 2, size: 25, dataBytes: 34, eccBytes: 10, alignPos: [18] },
  { version: 3, size: 29, dataBytes: 55, eccBytes: 15, alignPos: [22] },
  { version: 4, size: 33, dataBytes: 80, eccBytes: 20, alignPos: [26] },
];

export function encodeQrMatrix(input: string): boolean[][] {
  const rawBytes = Array.from(new TextEncoder().encode(input.slice(0, 72)));
  const spec =
    VERSIONS.find((v) => rawBytes.length + 2 <= v.dataBytes) ??
    VERSIONS[VERSIONS.length - 1];
  const bytes = rawBytes.slice(0, spec.dataBytes - 2);

  // Bitstream: Byte mode (0100) + 8-bit length + payload + terminator
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >>> i) & 1);
    }
  };

  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);
  pushBits(0, Math.min(4, spec.dataBytes * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) byte = (byte << 1) | bits[i + j];
    codewords.push(byte);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (codewords.length < spec.dataBytes) {
    codewords.push(padBytes[padIdx % 2]);
    padIdx += 1;
  }

  const ecc = rsComputeEcc(codewords, spec.eccBytes);
  const allCodewords = [...codewords, ...ecc];
  const allBits: number[] = [];
  for (const cw of allCodewords) {
    for (let i = 7; i >= 0; i -= 1) allBits.push((cw >>> i) & 1);
  }

  const N = spec.size;
  const grid: boolean[][] = Array.from({ length: N }, () => Array(N).fill(false));
  const reserved: boolean[][] = Array.from({ length: N }, () => Array(N).fill(false));

  const setModule = (r: number, c: number, dark: boolean, isReserved = true) => {
    if (r < 0 || r >= N || c < 0 || c >= N) return;
    grid[r][c] = dark;
    if (isReserved) reserved[r][c] = true;
  };

  const drawFinder = (r0: number, c0: number) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || r >= N || c < 0 || c >= N) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inOuter &&
          (dr === 0 ||
            dr === 6 ||
            dc === 0 ||
            dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setModule(r, c, dark, true);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, N - 7);
  drawFinder(N - 7, 0);

  // Alignment pattern for v2+
  for (const pos of spec.alignPos) {
    for (let dr = -2; dr <= 2; dr += 1) {
      for (let dc = -2; dc <= 2; dc += 1) {
        const dark =
          Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
        setModule(pos + dr, pos + dc, dark, true);
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < N - 8; i += 1) {
    setModule(6, i, i % 2 === 0, true);
    setModule(i, 6, i % 2 === 0, true);
  }

  // Reserve format info strips + dark module
  for (let i = 0; i < 9; i += 1) {
    reserved[8][i] = true;
    reserved[i][8] = true;
  }
  for (let i = N - 8; i < N; i += 1) {
    reserved[8][i] = true;
    reserved[i][8] = true;
  }
  setModule(N - 8, 8, true, true);

  // Place data bits in zigzag columns with Mask 0 ((r + c) % 2 === 0)
  let bitIdx = 0;
  let upward = true;
  for (let col = N - 1; col >= 1; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < N; step += 1) {
      const r = upward ? N - 1 - step : step;
      for (const c of [col, col - 1]) {
        if (!reserved[r][c]) {
          const bit = bitIdx < allBits.length ? allBits[bitIdx] : 0;
          bitIdx += 1;
          const masked = (r + c) % 2 === 0 ? bit ^ 1 : bit;
          grid[r][c] = masked === 1;
        }
      }
    }
    upward = !upward;
  }

  // Format information for ECC Level L (01) + Mask 0 (000) -> 15-bit BCH + XOR mask 101010000010010
  // Precomputed exact ISO/IEC 18004 format string for (L, Mask 0): 0x77C4 (111011111000100)
  const formatBits = 0b111011111000100;
  const fbit = (i: number) => ((formatBits >>> (14 - i)) & 1) === 1;

  // Around top-left finder
  const tlCoords: [number, number][] = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  tlCoords.forEach(([r, c], idx) => {
    grid[r][c] = fbit(idx);
  });

  // Bottom-left + top-right copies
  for (let i = 0; i < 7; i += 1) {
    grid[N - 1 - i][8] = fbit(i);
  }
  for (let i = 0; i < 8; i += 1) {
    grid[8][N - 8 + i] = fbit(7 + i);
  }

  return grid;
}

export function drawQrCode(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  sizePx: number,
  fg = '#1F1B18',
  bg = '#FFFFFF'
): void {
  const matrix = encodeQrMatrix(text);
  const n = matrix.length;
  const quiet = 2;
  const cell = sizePx / (n + quiet * 2);

  ctx.fillStyle = bg;
  ctx.fillRect(x, y, sizePx, sizePx);

  ctx.fillStyle = fg;
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (matrix[r][c]) {
        ctx.fillRect(
          x + (c + quiet) * cell,
          y + (r + quiet) * cell,
          Math.ceil(cell),
          Math.ceil(cell)
        );
      }
    }
  }
}
