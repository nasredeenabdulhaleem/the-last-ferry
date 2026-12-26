/**
 * Quality tiers. One place decides how much the device is asked to draw.
 * When a frame budget is missed, lower resolution first, then reflections and
 * fog layers (those two arrive in phase 2 and must read their settings here).
 */
export type QualityName = 'low' | 'medium' | 'high';

export interface Quality {
  readonly name: QualityName;
  /** Upper limit for devicePixelRatio. */
  readonly maxPixelRatio: number;
  /** Water grid cells per side. */
  readonly waterSegments: number;
  readonly antialias: boolean;
}

export const QUALITY: Readonly<Record<QualityName, Quality>> = {
  low: { name: 'low', maxPixelRatio: 1, waterSegments: 96, antialias: false },
  medium: { name: 'medium', maxPixelRatio: 1.5, waterSegments: 144, antialias: true },
  high: { name: 'high', maxPixelRatio: 2, waterSegments: 200, antialias: true },
};

/** `?q=low|medium|high` wins; otherwise guess from the device. */
export function pickQuality(params: URLSearchParams): Quality {
  const asked = params.get('q');
  if (asked === 'low' || asked === 'medium' || asked === 'high') return QUALITY[asked];
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency ?? 4;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  if (coarse) return cores >= 6 && memory >= 4 ? QUALITY.medium : QUALITY.low;
  return cores >= 8 ? QUALITY.high : QUALITY.medium;
}
