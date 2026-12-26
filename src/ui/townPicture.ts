/**
 * A small painted picture of how the town looks now, for the start screen.
 * It is the stand-in used when a save has no thumbnail from the 3D world: it
 * reads the same town summary the save carries (lights, water, the shop...).
 */
import type { TownState } from '../save';

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Paints into `canvas` at its current size. */
export function paintTown(canvas: HTMLCanvasElement, town: TownState | null, gold = '#ffb65c'): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const marks = town?.marks ?? {};
  const lights = town ? town.lights : 1;
  const steps = num(marks['water'], 1);
  const shopBurned = num(marks['shop'], 0) === 1;
  const night = num(marks['night'], 1);
  const r = rng(7);

  // Sky and water.
  const horizon = h * (0.6 - (steps - 1) * 0.012);
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#04161c');
  sky.addColorStop(1, '#12404a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizon);
  const water = ctx.createLinearGradient(0, horizon, 0, h);
  water.addColorStop(0, '#0d3a40');
  water.addColorStop(1, '#03141a');
  ctx.fillStyle = water;
  ctx.fillRect(0, horizon, w, h - horizon);

  // Stars.
  ctx.fillStyle = 'rgba(169,200,207,0.7)';
  for (let i = 0; i < 40; i++) ctx.fillRect(r() * w, r() * horizon * 0.7, 1, 1);

  // The town: a low dark bank with roofs.
  ctx.fillStyle = '#061c22';
  ctx.beginPath();
  ctx.moveTo(0, horizon);
  let x = 0;
  const roofs: { x: number; y: number; w: number }[] = [];
  while (x < w) {
    const bw = w * (0.03 + r() * 0.05);
    const bh = h * (0.05 + r() * 0.13);
    ctx.lineTo(x, horizon - bh);
    ctx.lineTo(x + bw * 0.5, horizon - bh - h * 0.02);
    ctx.lineTo(x + bw, horizon - bh);
    roofs.push({ x, y: horizon - bh, w: bw });
    x += bw;
  }
  ctx.lineTo(w, horizon);
  ctx.closePath();
  ctx.fill();

  // Windows. Fewer as the lights go out; a gap where the shop burned.
  const shopIndex = Math.floor(roofs.length * 0.32);
  roofs.forEach((roof, i) => {
    const isShop = i === shopIndex;
    if (isShop && shopBurned) return;
    if (!isShop && r() > lights * 0.75) return;
    const lx = roof.x + roof.w * (0.3 + r() * 0.4);
    const ly = roof.y + (horizon - roof.y) * (0.35 + r() * 0.3);
    const size = Math.max(1.5, w * (isShop ? 0.012 : 0.006));
    ctx.fillStyle = gold;
    ctx.globalAlpha = isShop ? 1 : 0.55 + r() * 0.4;
    ctx.fillRect(lx, ly, size, size);
    // Reflection in the water.
    ctx.globalAlpha *= 0.28;
    ctx.fillRect(lx, horizon + (horizon - ly) * 0.5, size, h * 0.09);
    ctx.globalAlpha = 1;
  });

  // The jetty and its steps; the water climbs them night by night.
  const jx = w * 0.62;
  ctx.fillStyle = '#04121a';
  ctx.fillRect(jx, horizon - h * 0.015, w * 0.3, h * 0.02);
  for (let i = 0; i < 7; i++) {
    if (i < steps - 1) continue;
    ctx.fillRect(jx - (i + 1) * w * 0.012, horizon - h * 0.015 + (i + 1) * h * 0.006, w * 0.012, h * 0.006);
  }
  for (let i = 0; i < 5; i++) ctx.fillRect(jx + w * 0.03 + i * w * 0.06, horizon, w * 0.006, h * 0.07);

  // The ferry's lantern: the one warm light on the water.
  const fx = w * 0.3;
  const fy = horizon + (h - horizon) * 0.45;
  ctx.fillStyle = '#020d11';
  ctx.beginPath();
  ctx.moveTo(fx - w * 0.07, fy);
  ctx.lineTo(fx + w * 0.07, fy);
  ctx.lineTo(fx + w * 0.055, fy + h * 0.035);
  ctx.lineTo(fx - w * 0.055, fy + h * 0.035);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(fx - w * 0.035, fy - h * 0.06, w * 0.07, h * 0.012);
  ctx.fillRect(fx - w * 0.03, fy - h * 0.05, w * 0.004, h * 0.05);
  ctx.fillRect(fx + w * 0.026, fy - h * 0.05, w * 0.004, h * 0.05);
  const glow = ctx.createRadialGradient(fx, fy - h * 0.03, 0, fx, fy - h * 0.03, w * 0.16);
  glow.addColorStop(0, 'rgba(255,182,92,0.75)');
  glow.addColorStop(0.25, 'rgba(255,182,92,0.22)');
  glow.addColorStop(1, 'rgba(255,182,92,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = gold;
  ctx.fillRect(fx - w * 0.004, fy - h * 0.04, w * 0.008, h * 0.016);
  ctx.globalAlpha = 0.25;
  ctx.fillRect(fx - w * 0.006, fy + h * 0.04, w * 0.012, h * 0.2);
  ctx.globalAlpha = 1;

  // The fog bank, far out; thicker as the nights go on.
  const fog = ctx.createLinearGradient(0, horizon - h * 0.05, 0, horizon + h * 0.12);
  const a = Math.min(0.5, 0.16 + night * 0.02);
  fog.addColorStop(0, 'rgba(120,160,165,0)');
  fog.addColorStop(0.5, `rgba(120,160,165,${a})`);
  fog.addColorStop(1, 'rgba(120,160,165,0)');
  ctx.fillStyle = fog;
  ctx.fillRect(0, horizon - h * 0.05, w * 0.55, h * 0.17);
}

/** A canvas with the town painted on it, sized for the device. */
export function townCanvas(town: TownState | null, cssWidth: number, cssHeight: number, gold?: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  canvas.width = Math.round(cssWidth * dpr);
  canvas.height = Math.round(cssHeight * dpr);
  paintTown(canvas, town, gold);
  return canvas;
}
