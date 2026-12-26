import { describe, expect, it } from 'vitest';
import { InflateError, deflateRaw, deflateRawFixed, inflateRaw } from './deflate';
import { fakeInkState, rng } from './testkit';

async function through(stream: CompressionStream | DecompressionStream, bytes: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return new Uint8Array(await new Response(new Blob([copy]).stream().pipeThrough(stream)).arrayBuffer());
}

function samples(): Uint8Array[] {
  const r = rng(11);
  const enc = new TextEncoder();
  const noise = new Uint8Array(5000);
  for (let i = 0; i < noise.length; i++) noise[i] = Math.floor(r() * 256);
  const lowEntropy = new Uint8Array(70_000);
  for (let i = 0; i < lowEntropy.length; i++) lowEntropy[i] = r() < 0.9 ? 65 : 66 + Math.floor(r() * 3);
  return [
    new Uint8Array(0),
    enc.encode('a'),
    enc.encode('abcabcabcabcabcabcabcabcabcabc'),
    new Uint8Array(300_000).fill(7),
    noise,
    lowEntropy,
    enc.encode(fakeInkState(r, 3)),
    enc.encode(fakeInkState(r, 60)),
  ];
}

describe('deflate', () => {
  it('built-in encoder and decoder round-trip', () => {
    for (const s of samples()) expect(inflateRaw(deflateRawFixed(s), s.length)).toEqual(s);
  });

  it('the browser can read what the built-in encoder writes', async () => {
    for (const s of samples()) expect(await through(new DecompressionStream('deflate-raw'), deflateRawFixed(s))).toEqual(s);
  });

  it('the built-in decoder reads what the browser writes (dynamic and stored blocks)', async () => {
    for (const s of samples()) {
      const packed = await through(new CompressionStream('deflate-raw'), s);
      expect(inflateRaw(packed, s.length)).toEqual(s);
      expect(inflateRaw(await deflateRaw(s), s.length)).toEqual(s);
    }
  });

  it('actually compresses', () => {
    const s = new TextEncoder().encode(fakeInkState(rng(2), 40));
    expect(deflateRawFixed(s).length).toBeLessThan(s.length * 0.6);
  });

  it('reports a cut-off stream as truncated, at every length', async () => {
    const s = new TextEncoder().encode(fakeInkState(rng(5), 2));
    for (const packed of [deflateRawFixed(s), await through(new CompressionStream('deflate-raw'), s)]) {
      for (let n = 0; n < packed.length; n += Math.max(1, Math.floor(packed.length / 200))) {
        let reason = '';
        try {
          inflateRaw(packed.subarray(0, n), s.length);
        } catch (e) {
          expect(e).toBeInstanceOf(InflateError);
          reason = (e as InflateError).reason;
        }
        expect(reason).toBe('truncated');
      }
    }
  });

  it('stops at the size limit', () => {
    const bomb = deflateRawFixed(new Uint8Array(2_000_000));
    expect(bomb.length).toBeLessThan(20_000);
    expect(() => inflateRaw(bomb, 100_000)).toThrowError(InflateError);
    try {
      inflateRaw(bomb, 100_000);
    } catch (e) {
      expect((e as InflateError).reason).toBe('too-large');
    }
  });

  it('only ever throws InflateError on random bytes', () => {
    const r = rng(99);
    for (let i = 0; i < 3000; i++) {
      const junk = new Uint8Array(1 + Math.floor(r() * 80));
      for (let j = 0; j < junk.length; j++) junk[j] = Math.floor(r() * 256);
      try {
        inflateRaw(junk, 50_000);
      } catch (e) {
        expect(e).toBeInstanceOf(InflateError);
      }
    }
  });

  it('rejects bytes after the end of the stream', () => {
    const packed = deflateRawFixed(new TextEncoder().encode('hello hello hello'));
    const longer = new Uint8Array(packed.length + 1);
    longer.set(packed);
    expect(() => inflateRaw(longer, 100)).toThrowError(InflateError);
  });
});
