/**
 * Quality tiers. One place decides how much the device is asked to draw.
 *
 * When frames are slow the order of cuts is: resolution first (automatic, see
 * dynres.ts), then reflections (fewer lamp streaks on the water), then fog
 * layers (fewer mist sheets). `degrade()` walks the last two.
 *
 * Budgets, measured with `npm run shots` (stats.json): computer under 120 draw
 * calls and 400,000 triangles; phone under 70 and 150,000.
 *
 * A phone (a touch screen) gets the same three tiers with tighter limits on
 * top (`forPhone`): fewer pixels, and a sea mesh that keeps even `?q=high`
 * inside the phone's triangle budget.
 */
export type QualityName = 'low' | 'medium' | 'high';

export interface Quality {
  readonly name: QualityName;
  /** Upper limit for devicePixelRatio. */
  readonly maxPixelRatio: number;
  /** Upper limit for the number of pixels drawn per frame, whatever the screen. */
  readonly pixelBudget: number;
  /** Water mesh: rings from the camera to the horizon, and cells round each ring. */
  readonly waterRings: number;
  readonly waterSpokes: number;
  /** Multisampling of the scene buffer (0 = off). */
  readonly msaa: number;
  /** Steps in the bloom chain. */
  readonly bloomLevels: number;
  /** Lamp streaks the water draws. */
  readonly reflections: number;
  /** Drifting mist sheets. */
  readonly mistSheets: number;
  /** Rain streaks at full storm. */
  readonly rainStreaks: number;
  /** The first bloom level is this fraction of the picture (2 = half size, 4 = quarter). */
  readonly bloomDivisor: number;
  /** Drifting layers inside the fog bank and fine detail in its edge. Off: one soft layer. */
  readonly fogDetail: boolean;
  /** The town keeps its small parts (window frames, rails, posts). Off: walls, roofs and lights only. */
  readonly townDetail: boolean;
}

/**
 * The three tiers. `low` is a different picture, not a slightly smaller one: in
 * the owner's order it gives up resolution first (fewer pixels, quarter-size
 * bloom, no multisampling), then reflections (four lamp streaks, and the water
 * shader only loops over four), then fog layers (four sheets, one layer in the
 * bank), and it draws a coarser sea and a plainer town.
 */
export const QUALITY: Readonly<Record<QualityName, Quality>> = {
  low: {
    name: 'low',
    maxPixelRatio: 1.5,
    pixelBudget: 620_000,
    waterRings: 40,
    waterSpokes: 56,
    msaa: 0,
    bloomLevels: 3,
    reflections: 4,
    mistSheets: 4,
    rainStreaks: 500,
    bloomDivisor: 4,
    fogDetail: false,
    townDetail: false,
  },
  medium: {
    name: 'medium',
    maxPixelRatio: 2,
    pixelBudget: 1_700_000,
    waterRings: 96,
    waterSpokes: 128,
    msaa: 2,
    bloomLevels: 4,
    reflections: 8,
    mistSheets: 12,
    rainStreaks: 2200,
    bloomDivisor: 2,
    fogDetail: true,
    townDetail: true,
  },
  high: {
    name: 'high',
    maxPixelRatio: 2,
    pixelBudget: 4_200_000,
    waterRings: 132,
    waterSpokes: 192,
    msaa: 4,
    bloomLevels: 5,
    reflections: 12,
    mistSheets: 22,
    rainStreaks: 4400,
    bloomDivisor: 2,
    fogDetail: true,
    townDetail: true,
  },
};

/**
 * What a phone is allowed on top of its tier. A phone screen is small and dense: past about one
 * and a half device pixels per CSS pixel the picture does not get sharper to the eye, only
 * slower, so medium stops there (a 390 x 844 screen draws 585 x 1266, not 780 x 1688). The sea
 * is the one mesh that scales, and `high` on a phone gets a smaller one, which keeps the worst
 * frame (a full boat in the fog) under the phone's 150,000 triangles.
 */
export const PHONE_LIMITS: Readonly<Record<QualityName, Partial<Quality>>> = {
  low: { maxPixelRatio: 1.25, pixelBudget: 520_000 },
  medium: { maxPixelRatio: 1.5, pixelBudget: 800_000 },
  high: { maxPixelRatio: 2, pixelBudget: 1_400_000, waterRings: 112, waterSpokes: 160, msaa: 2 },
};

/** The same tier as a phone draws it. */
export function forPhone(quality: Quality): Quality {
  return { ...quality, ...PHONE_LIMITS[quality.name] };
}

/** `?q=low|medium|high` wins; otherwise guess from the device. A touch screen gets the phone's limits either way. */
export function pickQuality(params: URLSearchParams): Quality {
  const asked = params.get('q');
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const fit = (q: Quality): Quality => (coarse ? forPhone(q) : q);
  if (asked === 'low' || asked === 'medium' || asked === 'high') return fit(QUALITY[asked]);
  const cores = navigator.hardwareConcurrency ?? 4;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  if (coarse) return fit(cores >= 6 && memory >= 4 ? QUALITY.medium : QUALITY.low);
  return cores >= 8 ? QUALITY.high : QUALITY.medium;
}

/** The pixel ratio that keeps a w x h (CSS pixels) screen inside the tier's limits. */
export function pixelRatioFor(quality: Quality, cssWidth: number, cssHeight: number, devicePixelRatio: number): number {
  const byBudget = Math.sqrt(quality.pixelBudget / Math.max(1, cssWidth * cssHeight));
  return Math.max(0.5, Math.min(devicePixelRatio || 1, quality.maxPixelRatio, byBudget));
}
