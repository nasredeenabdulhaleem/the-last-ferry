import { describe, expect, it } from 'vitest';
import { SWELL_MAX_HEIGHT, SWELL_TERMS, WAVES_GLSL, waveHeight, waveSlope } from './waves';

/**
 * Evaluate the generated GLSL `waveHeight` by reading its numbers back out of
 * the shader text. If somebody edits the GLSL generator or the TS function so
 * that they disagree, the boat would float above or below the drawn water;
 * this test catches that.
 */
function glslHeight(x: number, z: number, t: number): number {
  const body = /float waveHeight\(vec2 p, float t\) \{([\s\S]*?)\n\}/.exec(WAVES_GLSL)?.[1];
  if (!body) throw new Error('waveHeight not found in WAVES_GLSL');
  const line =
    /h \+= ([-\d.]+) \* sin\(dot\(p, vec2\(([-\d.]+), ([-\d.]+)\)\) - ([-\d.]+) \* t \+ ([-\d.]+)\);/g;
  let h = 0;
  let count = 0;
  for (const m of body.matchAll(line)) {
    const [amp, kx, kz, omega, phase] = m.slice(1).map(Number) as [number, number, number, number, number];
    h += amp * Math.sin(x * kx + z * kz - omega * t + phase);
    count++;
  }
  expect(count).toBe(SWELL_TERMS.length);
  return h;
}

describe('waves', () => {
  it('TypeScript and GLSL heights agree', () => {
    for (let i = 0; i < 200; i++) {
      const x = Math.sin(i * 12.9898) * 400;
      const z = Math.cos(i * 78.233) * 400;
      const t = i * 1.37;
      expect(waveHeight(x, z, t)).toBeCloseTo(glslHeight(x, z, t), 9);
    }
  });

  it('never exceeds the summed amplitude and scales linearly', () => {
    for (let i = 0; i < 500; i++) {
      const h = waveHeight(i * 3.7, i * -1.3, i * 0.21);
      expect(Math.abs(h)).toBeLessThanOrEqual(SWELL_MAX_HEIGHT + 1e-9);
      expect(waveHeight(i * 3.7, i * -1.3, i * 0.21, 2)).toBeCloseTo(h * 2, 9);
    }
  });

  it('slope matches a finite difference of the height', () => {
    const e = 1e-4;
    for (let i = 0; i < 50; i++) {
      const x = i * 5.1;
      const z = i * -2.3;
      const t = i * 0.9;
      const [dx, dz] = waveSlope(x, z, t);
      expect(dx).toBeCloseTo((waveHeight(x + e, z, t) - waveHeight(x - e, z, t)) / (2 * e), 5);
      expect(dz).toBeCloseTo((waveHeight(x, z + e, t) - waveHeight(x, z - e, t)) / (2 * e), 5);
    }
  });
});
