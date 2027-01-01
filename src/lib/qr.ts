// A small QR code encoder: text as bytes, error correction level M, versions 1 to 10 (up to 213 bytes). Enough for
// sign-in setup links and tickets, with no dependency. Follows ISO/IEC 18004.

// For each version: error-correction bytes per block, then the blocks as [how many, data bytes each].
const LEVEL_M: [number, [number, number][]][] = [
  [10, [[1, 16]]], [16, [[1, 28]]], [26, [[1, 44]]], [18, [[2, 32]]], [24, [[2, 43]]],
  [16, [[4, 27]]], [18, [[4, 31]]], [22, [[2, 38], [2, 39]]], [22, [[3, 36], [2, 37]]], [26, [[4, 43], [1, 44]]],
];
const ALIGNMENT = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

// ---------- Reed-Solomon over GF(256) ----------

const EXP: number[] = [];
const LOG: number[] = [];
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x <<= 1;
  if (x > 255) x ^= 0x11d;
}
const mul = (a: number, b: number) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

/** The generator polynomial of the given degree, highest power first. */
function generator(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    poly.forEach((c, j) => {
      next[j] ^= c;
      next[j + 1] ^= mul(c, EXP[i]);
    });
    poly = next;
  }
  return poly;
}

function correctionBytes(data: number[], degree: number): number[] {
  const gen = generator(degree);
  const rest = new Array<number>(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ rest[0];
    rest.shift();
    rest.push(0);
    for (let i = 0; i < degree; i++) rest[i] ^= mul(gen[i + 1], factor);
  }
  return rest;
}

// ---------- Data ----------

const capacity = (version: number) => LEVEL_M[version - 1][1].reduce((sum, [n, size]) => sum + n * size, 0);

/** Mode, length, the bytes themselves and padding, split into blocks with their correction bytes, then interleaved. */
function codewords(bytes: Uint8Array, version: number): number[] {
  const bits: number[] = [];
  const put = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  put(0b0100, 4);
  put(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  const room = capacity(version) * 8;
  put(0, Math.min(4, room - bits.length));
  while (bits.length % 8) bits.push(0);
  for (let pad = 0xec; bits.length < room; pad ^= 0xec ^ 0x11) put(pad, 8);

  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((v, bit) => (v << 1) | bit, 0));

  const [ecLength, groups] = LEVEL_M[version - 1];
  const blocks: number[][] = [];
  let at = 0;
  for (const [count, size] of groups) for (let i = 0; i < count; i++) blocks.push(data.slice(at, (at += size)));
  const corrections = blocks.map((block) => correctionBytes(block, ecLength));
  const out: number[] = [];
  for (let i = 0; i < Math.max(...blocks.map((b) => b.length)); i++) for (const b of blocks) if (i < b.length) out.push(b[i]);
  for (let i = 0; i < ecLength; i++) for (const c of corrections) out.push(c[i]);
  return out;
}

// ---------- The picture ----------

const MASKS: ((row: number, col: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** Remainder for the BCH codes that protect the format and version numbers. */
function bch(value: number, poly: number, bits: number) {
  let rest = value << bits;
  const top = 31 - Math.clz32(poly);
  for (let i = 31 - Math.clz32(rest); i >= top; i = 31 - Math.clz32(rest)) rest ^= poly << (i - top);
  return (value << bits) | rest;
}

function draw(version: number, data: number[], mask: number): boolean[][] {
  const size = 17 + 4 * version;
  const dark = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const fixed = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const set = (r: number, c: number, on: boolean) => {
    dark[r][c] = on;
    fixed[r][c] = true;
  };

  // Finder patterns with their white border.
  for (const [top, left] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        if (top + r < 0 || top + r >= size || left + c < 0 || left + c >= size) continue;
        const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
        set(top + r, left + c, ring !== 2 && ring !== 4);
      }
    }
  }
  // Timing lines.
  for (let i = 8; i < size - 8; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  // Alignment patterns, at every crossing of the listed rows and columns except the three taken by finders.
  const spots = ALIGNMENT[version - 1];
  const last = spots.length - 1;
  spots.forEach((r, i) =>
    spots.forEach((c, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }),
  );
  // Format information (level M is 00) in its two copies, and the module that is always dark.
  const format = bch(mask, 0x537, 10) ^ 0x5412;
  const bit = (v: number, i: number) => ((v >>> i) & 1) === 1;
  for (let i = 0; i < 15; i++) {
    const on = bit(format, i);
    // Beside the top-left finder, then split between the other two.
    if (i < 6) set(i, 8, on);
    else if (i < 8) set(i + 1, 8, on);
    else set(size - 15 + i, 8, on);
    if (i < 8) set(8, size - 1 - i, on);
    else if (i === 8) set(8, 7, on);
    else set(8, 14 - i, on);
  }
  set(size - 8, 8, true);
  if (version >= 7) {
    const info = bch(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      set(a, b, bit(info, i));
      set(b, a, bit(info, i));
    }
  }

  // Data snakes up and down in two-column strips from the right, skipping the vertical timing line.
  let n = 0;
  const total = data.length * 8;
  let upward = true;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) {
      const row = upward ? size - 1 - i : i;
      for (const col of [right, right - 1]) {
        if (fixed[row][col]) continue;
        const on = n < total && ((data[n >> 3] >>> (7 - (n & 7))) & 1) === 1;
        n++;
        dark[row][col] = on !== MASKS[mask](row, col);
      }
    }
    upward = !upward;
  }
  return dark;
}

/** The four penalty rules: long runs, solid squares, finder look-alikes and an uneven share of dark. */
function penalty(m: boolean[][]): number {
  const size = m.length;
  let score = 0;
  let darkCount = 0;
  const lines = [...m, ...m.map((_, c) => m.map((row) => row[c]))];
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && line[i] === line[i - 1]) run++;
      else {
        if (run >= 5) score += run - 2;
        run = 1;
      }
    }
    const text = line.map((v) => (v ? "1" : "0")).join("");
    for (let i = 0; i + 11 <= size; i++) {
      const part = text.slice(i, i + 11);
      if (part === "10111010000" || part === "00001011101") score += 40;
    }
  }
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (m[r][c]) darkCount++;
      if (r + 1 < size && c + 1 < size && m[r][c] === m[r][c + 1] && m[r][c] === m[r + 1][c] && m[r][c] === m[r + 1][c + 1]) score += 3;
    }
  }
  return score + Math.floor(Math.abs((darkCount * 100) / (size * size) - 50) / 5) * 10;
}

/** The modules of a QR code for `text`: true is dark. Throws if the text is too long. */
export function qrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const version = LEVEL_M.findIndex((_, i) => 4 + (i + 1 < 10 ? 8 : 16) + bytes.length * 8 <= capacity(i + 1) * 8) + 1;
  if (!version) throw new Error("Too long for a QR code");
  const data = codewords(bytes, version);
  let best: boolean[][] | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const m = draw(version, data, mask);
    const score = penalty(m);
    if (score < bestScore) [best, bestScore] = [m, score];
  }
  return best!;
}

/** One SVG path for the dark modules, and the size of the square including the required 4-module white margin. */
export function qrPath(text: string): { path: string; size: number } {
  const m = qrMatrix(text);
  const parts: string[] = [];
  m.forEach((row, r) => row.forEach((on, c) => on && parts.push(`M${c + 4} ${r + 4}h1v1h-1z`)));
  return { path: parts.join(""), size: m.length + 8 };
}
