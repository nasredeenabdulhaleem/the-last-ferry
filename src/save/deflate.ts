// Raw DEFLATE (RFC 1951) in plain TypeScript.
//
// Compressing uses the browser's CompressionStream when it has one (better
// ratio) and falls back to the small encoder here. Decompressing always uses
// the decoder here: it is synchronous, it stops at a size limit, and it says
// exactly why a stream is bad, which is what import needs for untrusted input.

export type InflateFailure = 'truncated' | 'invalid' | 'too-large';

export class InflateError extends Error {
  constructor(readonly reason: InflateFailure) {
    super(`inflate: ${reason}`);
  }
}

const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289,
  16385, 24577,
];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CODE_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

interface Huffman {
  count: Uint16Array;
  symbol: Uint16Array;
}

/** Builds a canonical decoding table. Returns how many codes are left unused (negative: too many). */
function construct(lengths: ArrayLike<number>, n: number): { h: Huffman; left: number } {
  const count = new Uint16Array(16);
  const symbol = new Uint16Array(n);
  for (let s = 0; s < n; s++) count[lengths[s]!]!++;
  let left = 1;
  if (count[0] !== n) {
    for (let len = 1; len <= 15; len++) {
      left <<= 1;
      left -= count[len]!;
      if (left < 0) return { h: { count, symbol }, left };
    }
  } else {
    left = 0;
  }
  const offs = new Uint16Array(16);
  for (let len = 1; len < 15; len++) offs[len + 1] = offs[len]! + count[len]!;
  for (let s = 0; s < n; s++) {
    const l = lengths[s]!;
    if (l !== 0) symbol[offs[l]!++] = s;
  }
  return { h: { count, symbol }, left };
}

let fixedTables: { len: Huffman; dist: Huffman } | null = null;
function fixed(): { len: Huffman; dist: Huffman } {
  if (!fixedTables) {
    const l = new Uint8Array(288);
    l.fill(8, 0, 144).fill(9, 144, 256).fill(7, 256, 280).fill(8, 280, 288);
    fixedTables = { len: construct(l, 288).h, dist: construct(new Uint8Array(30).fill(5), 30).h };
  }
  return fixedTables;
}

/**
 * Decompresses a raw DEFLATE stream. Throws InflateError (and nothing else)
 * when the stream ends early, is not valid, has bytes after its end, or would
 * grow past `maxOut` bytes.
 */
export function inflateRaw(src: Uint8Array, maxOut: number): Uint8Array {
  let pos = 0;
  let bitBuf = 0;
  let bitCnt = 0;
  let out = new Uint8Array(Math.min(maxOut, Math.max(1024, src.length * 4)));
  let outLen = 0;

  const bits = (need: number): number => {
    let val = bitBuf;
    while (bitCnt < need) {
      if (pos >= src.length) throw new InflateError('truncated');
      val |= src[pos++]! << bitCnt;
      bitCnt += 8;
    }
    bitBuf = val >>> need;
    bitCnt -= need;
    return val & ((1 << need) - 1);
  };

  const room = (extra: number): void => {
    const want = outLen + extra;
    if (want > maxOut) throw new InflateError('too-large');
    if (want > out.length) {
      const bigger = new Uint8Array(Math.min(maxOut, Math.max(want, out.length * 2)));
      bigger.set(out.subarray(0, outLen));
      out = bigger;
    }
  };

  const decode = (h: Huffman): number => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len <= 15; len++) {
      code |= bits(1);
      const count = h.count[len]!;
      if (code - count < first) return h.symbol[index + (code - first)]!;
      index += count;
      first += count;
      first <<= 1;
      code <<= 1;
    }
    throw new InflateError('invalid');
  };

  const codes = (len: Huffman, dist: Huffman): void => {
    for (;;) {
      let sym = decode(len);
      if (sym < 256) {
        room(1);
        out[outLen++] = sym;
      } else if (sym === 256) {
        return;
      } else {
        sym -= 257;
        if (sym >= 29) throw new InflateError('invalid');
        const length = LEN_BASE[sym]! + bits(LEN_EXTRA[sym]!);
        const dsym = decode(dist);
        if (dsym >= 30) throw new InflateError('invalid');
        const distance = DIST_BASE[dsym]! + bits(DIST_EXTRA[dsym]!);
        if (distance > outLen) throw new InflateError('invalid');
        room(length);
        for (let i = 0; i < length; i++, outLen++) out[outLen] = out[outLen - distance]!;
      }
    }
  };

  let last = 0;
  do {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      bitBuf = 0;
      bitCnt = 0;
      if (pos + 4 > src.length) throw new InflateError('truncated');
      const len = src[pos]! | (src[pos + 1]! << 8);
      const nlen = src[pos + 2]! | (src[pos + 3]! << 8);
      if ((len ^ 0xffff) !== nlen) throw new InflateError('invalid');
      pos += 4;
      if (pos + len > src.length) throw new InflateError('truncated');
      room(len);
      out.set(src.subarray(pos, pos + len), outLen);
      outLen += len;
      pos += len;
    } else if (type === 1) {
      const f = fixed();
      codes(f.len, f.dist);
    } else if (type === 2) {
      const nlen = bits(5) + 257;
      const ndist = bits(5) + 1;
      const ncode = bits(4) + 4;
      if (nlen > 286 || ndist > 30) throw new InflateError('invalid');
      const lengths = new Uint8Array(316);
      for (let i = 0; i < ncode; i++) lengths[CODE_ORDER[i]!] = bits(3);
      const lencode = construct(lengths, 19);
      if (lencode.left !== 0) throw new InflateError('invalid');
      let index = 0;
      lengths.fill(0);
      const all = new Uint8Array(316);
      while (index < nlen + ndist) {
        const sym = decode(lencode.h);
        if (sym < 16) {
          all[index++] = sym;
        } else {
          let prev = 0;
          let repeat: number;
          if (sym === 16) {
            if (index === 0) throw new InflateError('invalid');
            prev = all[index - 1]!;
            repeat = 3 + bits(2);
          } else if (sym === 17) {
            repeat = 3 + bits(3);
          } else {
            repeat = 11 + bits(7);
          }
          if (index + repeat > nlen + ndist) throw new InflateError('invalid');
          while (repeat--) all[index++] = prev;
        }
      }
      if (all[256] === 0) throw new InflateError('invalid');
      const lit = construct(all.subarray(0, nlen), nlen);
      if (lit.left < 0 || (lit.left > 0 && nlen - lit.h.count[0]! !== 1)) throw new InflateError('invalid');
      const dis = construct(all.subarray(nlen, nlen + ndist), ndist);
      if (dis.left < 0 || (dis.left > 0 && ndist - dis.h.count[0]! !== 1)) throw new InflateError('invalid');
      codes(lit.h, dis.h);
    } else {
      throw new InflateError('invalid');
    }
  } while (!last);

  if (pos !== src.length) throw new InflateError('invalid');
  return out.slice(0, outLen);
}

// ---- encoder: one fixed-Huffman block with LZ77 matches ----

class BitWriter {
  private buf = new Uint8Array(1024);
  private len = 0;
  private acc = 0;
  private n = 0;

  /** Writes `count` bits, lowest bit first. */
  write(value: number, count: number): void {
    this.acc |= value << this.n;
    this.n += count;
    while (this.n >= 8) {
      this.push(this.acc & 0xff);
      this.acc >>>= 8;
      this.n -= 8;
    }
  }

  /** Writes a Huffman code, highest bit first. */
  code(value: number, count: number): void {
    let rev = 0;
    for (let i = 0; i < count; i++) rev |= ((value >>> i) & 1) << (count - 1 - i);
    this.write(rev, count);
  }

  private push(byte: number): void {
    if (this.len === this.buf.length) {
      const bigger = new Uint8Array(this.buf.length * 2);
      bigger.set(this.buf);
      this.buf = bigger;
    }
    this.buf[this.len++] = byte;
  }

  finish(): Uint8Array {
    if (this.n > 0) this.push(this.acc & 0xff);
    return this.buf.slice(0, this.len);
  }
}

function literal(w: BitWriter, sym: number): void {
  if (sym < 144) w.code(0x30 + sym, 8);
  else if (sym < 256) w.code(0x190 + (sym - 144), 9);
  else if (sym < 280) w.code(sym - 256, 7);
  else w.code(0xc0 + (sym - 280), 8);
}

function baseIndex(table: readonly number[], value: number): number {
  let i = table.length - 1;
  while (table[i]! > value) i--;
  return i;
}

const WINDOW = 32768;
const MAX_MATCH = 258;
const MAX_CHAIN = 48;

/** Compresses to a raw DEFLATE stream. Works everywhere; ratio is modest. */
export function deflateRawFixed(src: Uint8Array): Uint8Array {
  const w = new BitWriter();
  w.write(1, 1); // last block
  w.write(1, 2); // fixed Huffman
  const n = src.length;
  const head = new Int32Array(1 << 15).fill(-1);
  const prev = new Int32Array(WINDOW);
  const hash = (i: number): number => ((src[i]! << 10) ^ (src[i + 1]! << 5) ^ src[i + 2]!) & 0x7fff;
  const insert = (i: number): void => {
    if (i + 2 >= n) return;
    const h = hash(i);
    prev[i & (WINDOW - 1)] = head[h]!;
    head[h] = i;
  };

  let i = 0;
  while (i < n) {
    let bestLen = 0;
    let bestDist = 0;
    if (i + 2 < n) {
      let cand = head[hash(i)]!;
      const limit = Math.min(MAX_MATCH, n - i);
      for (let chain = 0; chain < MAX_CHAIN && cand >= 0 && i - cand <= WINDOW; chain++) {
        let l = 0;
        while (l < limit && src[cand + l] === src[i + l]) l++;
        if (l > bestLen) {
          bestLen = l;
          bestDist = i - cand;
          if (l === limit) break;
        }
        const next = prev[cand & (WINDOW - 1)]!;
        if (next >= cand) break;
        cand = next;
      }
    }
    if (bestLen >= 3) {
      const li = baseIndex(LEN_BASE, bestLen);
      literal(w, 257 + li);
      w.write(bestLen - LEN_BASE[li]!, LEN_EXTRA[li]!);
      const di = baseIndex(DIST_BASE, bestDist);
      w.code(di, 5);
      w.write(bestDist - DIST_BASE[di]!, DIST_EXTRA[di]!);
      for (let k = 0; k < bestLen; k++) insert(i + k);
      i += bestLen;
    } else {
      literal(w, src[i]!);
      insert(i);
      i++;
    }
  }
  literal(w, 256);
  return w.finish();
}

/** Uses the browser's compressor; null when there is none or it fails. */
async function deflateRawNative(src: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream !== 'function' || typeof Response !== 'function' || typeof Blob !== 'function') return null;
  try {
    const copy = new Uint8Array(src.length);
    copy.set(src);
    const stream = new Blob([copy]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

/** Compresses with the best compressor at hand. Never rejects. */
export async function deflateRaw(src: Uint8Array, options: { native?: boolean } = {}): Promise<Uint8Array> {
  if (options.native !== false) {
    const native = await deflateRawNative(src);
    if (native) return native;
  }
  return deflateRawFixed(src);
}
