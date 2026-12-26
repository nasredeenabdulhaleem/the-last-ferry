import { describe, expect, it } from 'vitest';
import { PHONE_LIMITS, QUALITY, forPhone, pixelRatioFor, type Quality } from './quality';

/** Triangles of the meshes a tier scales: the sea and the rain at full storm. */
const scaled = (q: Quality): number => q.waterRings * q.waterSpokes * 2 + q.rainStreaks * 2;

describe('quality tiers', () => {
  it('each tier draws a smaller sea and less rain than the one above', () => {
    expect(scaled(QUALITY.low)).toBeLessThan(scaled(QUALITY.medium) * 0.25);
    expect(scaled(QUALITY.medium)).toBeLessThan(scaled(QUALITY.high) * 0.6);
  });

  it('low gives up the town detail and the fog layers as well', () => {
    expect(QUALITY.low.townDetail).toBe(false);
    expect(QUALITY.low.fogDetail).toBe(false);
    expect(QUALITY.low.msaa).toBe(0);
  });
});

describe('a phone', () => {
  const phone = [390, 844, 3] as const;

  it('keeps the tier and its name, and never asks for more than the tier does', () => {
    for (const q of Object.values(QUALITY)) {
      const p = forPhone(q);
      expect(p.name).toBe(q.name);
      expect(p.maxPixelRatio).toBeLessThanOrEqual(q.maxPixelRatio);
      expect(p.pixelBudget).toBeLessThanOrEqual(q.pixelBudget);
      expect(scaled(p)).toBeLessThanOrEqual(scaled(q));
      expect(Object.keys(PHONE_LIMITS[q.name]).length).toBeGreaterThan(0);
    }
  });

  it('medium does not draw the full 780 x 1688 of a dense phone screen', () => {
    const r = pixelRatioFor(forPhone(QUALITY.medium), phone[0], phone[1], phone[2]);
    expect(r).toBeLessThanOrEqual(1.5);
    expect(phone[0] * phone[1] * r * r).toBeLessThan(780 * 1688 * 0.6);
    // ...and is still sharper than one device pixel per CSS pixel.
    expect(r).toBeGreaterThan(1.2);
  });

  it('each tier draws fewer pixels than the one above', () => {
    const px = (q: Quality): number => {
      const r = pixelRatioFor(forPhone(q), phone[0], phone[1], phone[2]);
      return phone[0] * phone[1] * r * r;
    };
    expect(px(QUALITY.low)).toBeLessThan(px(QUALITY.medium) * 0.75);
    expect(px(QUALITY.medium)).toBeLessThan(px(QUALITY.high) * 0.75);
  });

  it('high on a phone has a smaller sea than high on a computer: about 15,000 triangles fewer', () => {
    expect(scaled(QUALITY.high) - scaled(forPhone(QUALITY.high))).toBeGreaterThan(14000);
  });
});
