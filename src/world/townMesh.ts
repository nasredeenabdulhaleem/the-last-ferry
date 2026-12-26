/**
 * Turns the town data (town.ts) into one mesh and a list of lamps.
 *
 * The whole of Kelewe (both shores, both jetties, Gate Nine, hills, palms,
 * reeds and net poles) is a single geometry drawn with the lit material: one
 * draw call. Windows carry their building's switch number, so lights go out
 * without rebuilding anything.
 */
import type { BufferGeometry } from 'three';
import { MeshBuilder } from './build';
import { JETTY_DECK_Y, NETS, SANDBANKS, STEPS, netPoles, stepTopY } from './layout';
import type { LightDef } from './lights';
import { BUILDINGS, GROUND, LAMP, SHORE, type BuildingDef, type LampDef, type TownState } from './town';

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Building-local point to world. */
function place(b: { x: number; z: number; rot: number }, lx: number, lz: number): [number, number] {
  const s = Math.sin(b.rot);
  const c = Math.cos(b.rot);
  return [b.x + lx * c + lz * s, b.z - lx * s + lz * c];
}

const GLASS_DARK = 0x10202a;

class TownBuilder {
  readonly m = new MeshBuilder();
  readonly lights: LightDef[] = [];

  constructor(private readonly state: TownState) {}

  groupOf(b: BuildingDef): number {
    return this.state.index(b.group ?? b.id);
  }

  lamp(b: BuildingDef, l: LampDef, group = this.groupOf(b)): void {
    const [x, z] = place(b, l.at[0], l.at[2]);
    this.lights.push({
      x,
      y: b.ground + l.at[1],
      z,
      color: l.color,
      size: l.size,
      power: l.power,
      shape: l.shape,
      rhythm: l.rhythm,
      period: l.period,
      duty: l.duty,
      phase: l.phase,
      group,
      reflect: l.reflect,
      spread: l.spread,
      casts: l.casts,
    });
  }

  /** A grid of windows on the front (+Z local) face at depth z. Lit ones glow and get a small lamp. */
  windows(b: BuildingDef, z: number, opts: { y0?: number; floor?: number; sprite?: number } = {}): void {
    const w = b.windows;
    if (!w) return;
    const rand = rng(w.seed);
    const [ww, wh] = w.size ?? [1.0, 1.15];
    const group = this.groupOf(b);
    const floor = opts.floor ?? b.h / w.rows;
    const y0 = opts.y0 ?? Math.max(0.9, floor * 0.5 - wh * 0.5);
    for (let r = 0; r < w.rows; r++) {
      for (let c = 0; c < w.cols; c++) {
        const x = ((c + 0.5) / w.cols - 0.5) * (b.w - 1.2);
        const y = y0 + r * floor;
        const on = rand() < w.lit;
        const dim = 0.65 + rand() * 0.5;
        if (on) this.m.paint(w.color, { glow: 1.3 * dim, group, gloss: 0.3, shade: 0.9 });
        else this.m.paint(GLASS_DARK, { gloss: 0.7 });
        this.m.quad([x - ww / 2, y, z], [x + ww / 2, y, z], [x + ww / 2, y + wh, z], [x - ww / 2, y + wh, z]);
        if (on) {
          const [wx, wz] = place(b, x, z + 0.2);
          this.lights.push({
            x: wx,
            y: b.ground + y + wh / 2,
            z: wz,
            color: w.color,
            size: Math.max(ww, wh) * 0.42,
            power: (opts.sprite ?? 0.5) * dim,
            shape: 'point',
            rhythm: w.color === LAMP.tvBlue ? 'flicker' : 'steady',
            period: 0.5 + rand() * 0.6,
            phase: rand(),
            group,
          });
        }
      }
    }
  }

  house(b: BuildingDef): void {
    const m = this.m;
    m.at(b.x, b.ground, b.z, b.rot);
    m.paint(b.wall);
    m.box(0, -1.4, 0, b.w, b.h + 1.4, b.d, { top: false });
    m.paint(b.roof, { gloss: 0.3 });
    if (b.roofKind === 'pitch') m.pitchRoof(0, b.h, 0, b.w, b.d, 1.1 + b.d * 0.16, 0.55);
    else m.shedRoof(0, b.h, 0, b.w, b.d, 0.9, 0.5);
    // A dark doorway.
    m.paint(0x1a1512);
    const dx = (((b.windows?.seed ?? 1) % 5) - 2) * 0.4;
    m.quad([dx - 0.45, 0, b.d / 2 + 0.03], [dx + 0.45, 0, b.d / 2 + 0.03], [dx + 0.45, 1.95, b.d / 2 + 0.03], [dx - 0.45, 1.95, b.d / 2 + 0.03]);
    this.windows(b, b.d / 2 + 0.06, { floor: 2.7, y0: 1.1 });
  }

  shop(b: BuildingDef): void {
    const m = this.m;
    const g = this.groupOf(b);
    m.at(b.x, b.ground, b.z, b.rot);
    m.paint(b.wall);
    m.box(0, -1.4, 0, b.w, b.h + 1.4, b.d, { top: false });
    m.paint(b.roof, { gloss: 0.3 });
    m.shedRoof(0, b.h, 0, b.w, b.d, 0.8, 0.4);
    const f = b.d / 2;
    // The open shop front: the inside glows with kerosene light.
    m.paint(0xffa45c, { glow: 1.5, group: g });
    m.quad([-3.3, 0.95, f + 0.05], [3.3, 0.95, f + 0.05], [3.3, 2.55, f + 0.05], [-3.3, 2.55, f + 0.05], [0.55, 0.55, 1, 1]);
    // Shelves and things seen against the glow.
    m.paint(0x2a1c12);
    for (let i = 0; i < 6; i++) {
      const x = -2.9 + i * 1.16;
      m.quad([x - 0.3, 0.95, f + 0.08], [x + 0.3, 0.95, f + 0.08], [x + 0.3, 1.25 + (i % 3) * 0.16, f + 0.08], [x - 0.3, 1.25 + (i % 3) * 0.16, f + 0.08]);
    }
    m.quad([-3.3, 1.92, f + 0.08], [3.3, 1.92, f + 0.08], [3.3, 1.98, f + 0.08], [-3.3, 1.98, f + 0.08]);
    // Counter.
    m.paint(0x6a4a30);
    m.box(0, 0, f + 0.55, 6.8, 0.95, 0.7);
    // The awning: rust and cream stripes on two posts.
    for (let i = 0; i < 8; i++) {
      m.paint(i % 2 === 0 ? 0xa2452c : 0xd9cfae, { gloss: 0.15 });
      const x0 = -4 + i;
      m.quad([x0, 2.35, f + 3.1], [x0 + 1, 2.35, f + 3.1], [x0 + 1, 3.05, f], [x0, 3.05, f]);
      m.quad([x0 + 1, 2.33, f + 3.1], [x0, 2.33, f + 3.1], [x0, 3.03, f], [x0 + 1, 3.03, f], [0.6, 0.6, 0.6, 0.6]);
    }
    m.paint(0x3a2c20);
    m.box(-3.9, 0, f + 3, 0.12, 2.35, 0.12);
    m.box(3.9, 0, f + 3, 0.12, 2.35, 0.12);
    // Crates and a bench outside.
    m.paint(0x5d4a36);
    m.box(-4.9, 0, f + 1.2, 0.9, 0.7, 0.9);
    m.box(-4.8, 0.7, f + 1.2, 0.6, 0.5, 0.6);
    m.box(4.6, 0, f + 2, 1.8, 0.45, 0.4);
    // Two hanging lamps.
    m.paint(LAMP.kerosene, { glow: 4, group: g });
    m.box(-2.6, 2.15, f + 0.35, 0.16, 0.24, 0.16);
    m.box(2.4, 2.15, f + 0.35, 0.16, 0.24, 0.16);
    for (const l of b.lamps) this.lamp(b, l);
  }

  clinic(b: BuildingDef): void {
    const m = this.m;
    const g = this.groupOf(b);
    m.at(b.x, b.ground, b.z, b.rot);
    m.paint(b.wall);
    m.box(0, -1.4, 0, b.w, b.h + 1.4, b.d);
    m.paint(b.roof);
    m.box(0, b.h, 0, b.w + 0.5, 0.35, b.d + 0.5);
    // Porch roof over the door.
    m.paint(0x8fa39c);
    m.box(0, 2.6, b.d / 2 + 1, 4.4, 0.14, 2);
    m.paint(0x25323a);
    m.quad([-0.7, 0, b.d / 2 + 0.04], [0.7, 0, b.d / 2 + 0.04], [0.7, 2.1, b.d / 2 + 0.04], [-0.7, 2.1, b.d / 2 + 0.04]);
    this.windows(b, b.d / 2 + 0.06, { y0: 1.3, sprite: 1.0 });
    // The cross on a short mast above the roof.
    m.paint(0x3a4446);
    m.box(0, b.h + 0.3, 2.4, 0.2, 1.3, 0.2);
    m.paint(LAMP.clinicGreen, { glow: 3.2, group: g });
    m.box(0, 5.9, 2.6, 0.62, 1.9, 0.16);
    m.box(0, 6.54, 2.6, 1.9, 0.62, 0.16);
    for (const l of b.lamps) this.lamp(b, l);
  }

  station(b: BuildingDef): void {
    const m = this.m;
    const g = this.groupOf(b);
    m.at(b.x, b.ground, b.z, b.rot);
    m.paint(b.wall);
    m.box(0, -1.6, 0, b.w, b.h + 1.6, b.d);
    m.paint(b.roof);
    m.box(0, b.h, 0, b.w + 0.4, 0.3, b.d + 0.4);
    // A studio window with a dim blue glow and the red ON AIR bar over the door.
    m.paint(0x7fa6d8, { glow: 0.9, group: g });
    m.quad([1.2, 1.2, b.d / 2 + 0.05], [4.4, 1.2, b.d / 2 + 0.05], [4.4, 2.5, b.d / 2 + 0.05], [1.2, 2.5, b.d / 2 + 0.05]);
    m.paint(0x1a1512);
    m.quad([-2.4, 0, b.d / 2 + 0.05], [-1.2, 0, b.d / 2 + 0.05], [-1.2, 2.1, b.d / 2 + 0.05], [-2.4, 2.1, b.d / 2 + 0.05]);
    m.paint(LAMP.onAir, { glow: 3.2, group: g });
    m.box(-1.8, 2.35, b.d / 2 + 0.12, 1.5, 0.3, 0.1);
    // The mast: four legs leaning in, ringed and braced.
    m.paint(0x8a9296, { gloss: 0.4 });
    const mx = 5.5;
    const H = 52;
    const half = (y: number): number => 2.6 * (1 - y / H) + 0.25;
    const corners: Array<[number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [sx, sz] of corners) m.beam([mx + sx * half(0), 0, sz * half(0)], [mx + sx * half(H), H, sz * half(H)], 0.3);
    for (let y = 6.5; y < H; y += 6.5) {
      for (let k = 0; k < 4; k++) {
        const [ax, az] = corners[k] as [number, number];
        const [bx, bz] = corners[(k + 1) % 4] as [number, number];
        m.beam([mx + ax * half(y), y, az * half(y)], [mx + bx * half(y), y, bz * half(y)], 0.16);
        m.beam([mx + ax * half(y - 6.5), y - 6.5, az * half(y - 6.5)], [mx + bx * half(y), y, bz * half(y)], 0.12);
      }
    }
    m.box(mx, H, 0, 0.5, 1.6, 0.5);
    m.paint(LAMP.mastRed, { glow: 4, group: g });
    m.box(mx, H + 1.6, 0, 0.4, 0.4, 0.4);
    for (const l of b.lamps) this.lamp(b, l);
  }

  market(b: BuildingDef): void {
    const m = this.m;
    const g = this.groupOf(b);
    m.at(b.x, b.ground, b.z, b.rot);
    const tins = [0x4d5a5c, 0x6a5148, 0x55605a, 0x70594a, 0x4a5356];
    for (let i = 0; i < 5; i++) {
      const cx = -25 + i * 12.5;
      const w = 10.5;
      m.paint(0x3a2c20);
      for (const sx of [-1, 1]) {
        m.box(cx + (sx * w) / 2, 0, 3.5, 0.16, 2.6, 0.16);
        m.box(cx + (sx * w) / 2, 0, -3.5, 0.16, 3.4, 0.16);
      }
      m.paint(tins[i] as number, { gloss: 0.35 });
      m.shedRoof(cx, 2.6, 0, w, 7, 0.8, 0.5);
      // Tables with covered goods.
      m.paint(0x5d4a36);
      m.box(cx - 2, 0, 1.5, 3.6, 0.8, 1.3);
      m.paint(i % 2 === 0 ? 0x6f8a84 : 0x8c5a44);
      m.box(cx - 2, 0.8, 1.5, 3.2, 0.3, 1.1);
      m.paint(0x4a3a2e);
      m.box(cx + 2.6, 0, -1, 2.4, 0.7, 2.2);
    }
    // Poles and the string of bulbs between them.
    m.paint(0x2e241c);
    for (let i = 0; i < 5; i++) m.box(-29 + i * 14.5, 0, 5.6, 0.14, 4.9, 0.14);
    const bulbs = b.lamps.filter((l) => l.shape === 'point');
    for (let i = 0; i < bulbs.length; i++) {
      const l = bulbs[i] as LampDef;
      const next = bulbs[i + 1];
      if (next) {
        m.paint(0x14100c);
        m.beam([l.at[0], l.at[1] + 0.12, l.at[2]], [next.at[0], next.at[1] + 0.12, next.at[2]], 0.035);
      }
      m.paint(l.color, { glow: 4, group: g });
      m.box(l.at[0], l.at[1] - 0.1, l.at[2], 0.16, 0.2, 0.16);
    }
    for (const l of b.lamps) this.lamp(b, l);
  }

  booth(b: BuildingDef): void {
    const m = this.m;
    const g = this.groupOf(b);
    m.at(b.x, b.ground, b.z, b.rot);
    m.paint(b.wall);
    m.box(0, 0, 0, b.w, b.h, b.d, { top: false });
    m.paint(b.roof, { gloss: 0.3 });
    m.shedRoof(0, b.h, 0.2, b.w, b.d + 0.6, 0.45, 0.35);
    const f = b.d / 2;
    // The ticket window: dark inside, a pale sill, a board above.
    m.paint(0x0e1a1e);
    m.quad([-0.75, 1.05, f + 0.03], [0.75, 1.05, f + 0.03], [0.75, 1.95, f + 0.03], [-0.75, 1.95, f + 0.03]);
    m.paint(0xd9cfae);
    m.box(0, 0.98, f + 0.16, 1.7, 0.07, 0.3);
    m.box(0, 2.05, f + 0.05, 1.6, 0.26, 0.05);
    // The bare bulb on its flex.
    m.paint(0x14100c);
    m.box(0, 2.24, 1.5, 0.02, 0.5, 0.02);
    m.paint(LAMP.bareBulb, { glow: 5, group: g });
    m.box(0, 2.08, 1.5, 0.11, 0.16, 0.11);
    for (const l of b.lamps) this.lamp(b, l);
  }

  school(b: BuildingDef): void {
    const m = this.m;
    m.at(b.x, b.ground, b.z, b.rot);
    // A levelled yard on the hill.
    m.paint(0x26352c);
    m.box(0, -9, 1, b.w + 24, 9, b.d + 22);
    m.paint(b.wall);
    m.box(0, 0, 0, b.w, b.h, b.d, { top: false });
    m.paint(b.roof, { gloss: 0.3 });
    m.pitchRoof(0, b.h, 0, b.w, b.d, 2.2, 0.7);
    // An open gallery along the upper floor.
    m.paint(0x8f8a7a);
    m.box(0, 3.1, b.d / 2 + 0.7, b.w, 0.14, 1.4);
    this.windows(b, b.d / 2 + 0.06, { floor: 3.2, y0: 1.2, sprite: 1.0 });
    m.paint(0x8a9296);
    m.cylinder(b.w / 2 + 5, 0, 5, 0.07, 9, 5);
    for (const l of b.lamps) this.lamp(b, l);
  }

  tank(b: BuildingDef): void {
    const m = this.m;
    m.at(b.x, b.ground, b.z, b.rot);
    m.paint(0x3a4042);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      m.beam([sx * 2.6, -2, sz * 2.6], [sx * 2, b.h - 4, sz * 2], 0.3);
    }
    m.beam([-2.4, 5, -2.4], [2.2, 9, 2.2], 0.14);
    m.beam([2.4, 5, -2.4], [-2.2, 9, 2.2], 0.14);
    m.paint(b.wall, { gloss: 0.35 });
    m.cylinder(0, b.h - 4, 0, 3.1, 4, 10);
    m.paint(b.roof);
    m.cylinder(0, b.h, 0, 3.3, 1.1, 10, 0.1);
  }

  /** A pier with steps down to the water on its +X side. `dir` +1: runs out towards +Z; -1: towards -Z. */
  jetty(b: BuildingDef, dir: 1 | -1, concrete: boolean): void {
    const m = this.m;
    const g = this.groupOf(b);
    m.at(b.x, 0, b.z, 0);
    const half = b.d / 2;
    const zEnd = dir * half;
    const zShore = -dir * half;
    const deck = JETTY_DECK_Y;
    const hw = b.w / 2;

    // Deck.
    if (concrete) {
      m.paint(b.roof, { gloss: 0.12 });
      m.box(0, deck - 0.45, 0, b.w, 0.45, b.d);
      m.paint(0x6f7674);
      m.box(0, deck - 0.9, 0, b.w - 0.8, 0.45, b.d);
    } else {
      // Planks: every one a slightly different, weathered tone.
      const rand = rng(77);
      const count = Math.round(b.d / 0.46);
      for (let i = 0; i < count; i++) {
        const z0 = -half + (i * b.d) / count;
        const z1 = z0 + b.d / count - 0.03;
        m.paint(rand() < 0.08 ? 0xb08f62 : 0x7d6b58, { shade: 0.75 + rand() * 0.45, gloss: 0.12 });
        m.quad([-hw, deck, z1], [hw, deck, z1], [hw, deck, z0], [-hw, deck, z0]);
      }
      m.paint(0x4a3a2e);
      m.box(-hw + 0.15, deck - 0.3, 0, 0.3, 0.3, b.d);
      m.box(hw - 0.15, deck - 0.3, 0, 0.3, 0.3, b.d);
      m.box(0, deck - 0.3, 0, 0.3, 0.28, b.d);
    }

    // Piles, darker and greener towards the bottom, with braces between.
    const stepsFrom = zEnd - dir * 10.6;
    const stepsTo = zEnd - dir * 1.8;
    const zLo = Math.min(stepsFrom, stepsTo);
    const zHi = Math.max(stepsFrom, stepsTo);
    for (let z = -half + 1; z <= half - 0.5; z += 4.4) {
      for (const sx of [-1, 1]) {
        const underSteps = sx === 1 && z > zLo - 0.6 && z < zHi + 0.6;
        if (underSteps) continue;
        m.paint(concrete ? 0x7b8280 : 0x3d3128);
        if (concrete) m.box(sx * (hw - 0.45), -4, z, 0.7, deck + 4 - 0.45, 0.7, { ground: 0.4 });
        else m.cylinder(sx * (hw - 0.2), -4, z, 0.2, deck + 4 + (sx === -1 && Math.round(z) % 3 === 0 ? 0.55 : -0.05), 7);
      }
      if (!concrete) {
        m.paint(0x34291f);
        m.beam([-(hw - 0.2), 0.5, z], [hw - 0.2, deck - 0.4, z], 0.14);
      }
    }

    // The steps: solid masonry, each tread edged with a pale painted line so they can be counted.
    const length = zHi - zLo;
    const zc = (zLo + zHi) / 2;
    for (let n = STEPS.top - 1; n >= 1 - STEPS.below; n--) {
      const top = stepTopY(n);
      const x0 = hw + (STEPS.top - 1 - n) * STEPS.run;
      // Lower steps have spent years under water: darker and greener.
      const age = Math.max(0, Math.min(1, (3.5 - n) / 4));
      const stone = concrete ? 0x8b918e : 0x77746a;
      m.paint(stone, { shade: (n % 2 === 0 ? 1 : 0.9) * (1 - age * 0.45), gloss: 0.1 + age * 0.2 });
      m.box(x0 + STEPS.run / 2, -4, zc, STEPS.run, top + 4, length, { ground: 0.55 });
      m.paint(0xe6e0cc, { shade: 1 - age * 0.5, gloss: 0.15 });
      m.box(x0 + STEPS.run - 0.045, top - 0.07, zc, 0.09, 0.075, length - 0.1, { ground: 1 });
    }
    // Side walls of the stair so it reads as one block.
    m.paint(concrete ? 0x7b8280 : 0x5f5a50);
    m.box(hw + 0.2, -4, zLo - 0.2, 0.4 + (STEPS.top - 1) * STEPS.run * 0.02, deck + 4, 0.4);
    m.box(hw + 0.2, -4, zHi + 0.2, 0.4, deck + 4, 0.4);

    // The tide gauge: a board with bands one step high, on a post beside the steps.
    const gz = zEnd - dir * 0.9;
    const gx = hw + 0.45;
    m.paint(0x3d3128);
    m.cylinder(gx, -4, gz, 0.16, deck + 4.9, 7);
    for (let n = 1 - 2; n <= STEPS.top + 1; n++) {
      const y0 = stepTopY(n) - STEPS.rise;
      m.paint(n % 2 === 0 ? 0xe6e0cc : 0xa2452c, { gloss: 0.2 });
      m.box(gx + 0.2, y0, gz, 0.07, STEPS.rise, 0.34, { ground: 1 });
      m.box(gx, y0, gz - dir * 0.2, 0.34, STEPS.rise, 0.07, { ground: 1 });
    }

    // Mooring posts and a rail on the far side.
    m.paint(concrete ? 0x4a5052 : 0x3d3128);
    for (const z of [zEnd - dir * 11.6, zEnd - dir * 0.6]) m.cylinder(hw - 0.35, deck, z, 0.16, 0.75, 7);
    m.paint(concrete ? 0x9aa0a0 : 0x4a3a2e, { gloss: concrete ? 0.5 : 0.1 });
    for (let z = -half + 0.5; z <= half; z += 3) m.box(-hw + 0.08, deck, z, 0.09, 1.05, 0.09);
    m.box(-hw + 0.08, deck + 1.02, 0, 0.09, 0.08, b.d);
    m.box(-hw + 0.08, deck + 0.55, 0, 0.05, 0.05, b.d);

    // The lamp post at the end.
    const main = b.lamps[0];
    if (main) {
      const lx = main.at[0];
      const lz = main.at[2];
      const ly = main.at[1];
      m.paint(concrete ? 0x9aa0a0 : 0x2e2a26, { gloss: 0.4 });
      m.cylinder(lx - 0.75, deck, lz, concrete ? 0.08 : 0.1, ly - deck + 0.35, 7, 0.06);
      m.beam([lx - 0.75, ly + 0.3, lz], [lx, ly + 0.3, lz], 0.07);
      m.paint(0x23201c);
      m.cylinder(lx, ly + 0.12, lz, 0.34, 0.14, 8, 0.1);
      m.paint(main.color, { glow: 6, group: g });
      m.cylinder(lx, ly - 0.22, lz, 0.13, 0.34, 8, 0.17);
    }
    // Bollard lights (the concrete pier).
    for (const l of b.lamps.slice(1)) {
      m.paint(0x5a6062);
      m.cylinder(l.at[0], deck, l.at[2], 0.09, l.at[1] - deck - 0.1, 6);
      m.paint(l.color, { glow: 4, group: g });
      m.cylinder(l.at[0], l.at[1] - 0.1, l.at[2], 0.11, 0.2, 6);
    }
    // A bench and coiled rope on the timber jetty; tyres as fenders by the steps.
    if (!concrete) {
      m.paint(0x5d4a36);
      m.box(-0.9, deck, zShore + dir * 17, 0.5, 0.45, 2.2);
      m.paint(0xbca982);
      m.cylinder(0.9, deck, zEnd - dir * 12.4, 0.36, 0.14, 9);
    }
    m.paint(0x15171a, { gloss: 0.3 });
    for (const z of [zLo - 0.75, zHi + 0.75]) m.cylinder(hw + 0.62, 0.2, z, 0.42, 0.26, 9);

    for (const l of b.lamps) this.lamp(b, l);
  }

  resortWing(b: BuildingDef): void {
    const m = this.m;
    m.at(b.x, b.ground, b.z, b.rot);
    m.paint(b.wall, { gloss: 0.15 });
    m.box(0, -3, 0, b.w, b.h + 3, b.d);
    m.paint(b.roof);
    m.box(0, b.h, 0, b.w + 0.6, 0.5, b.d + 0.6);
    const floor = b.h / 4;
    // Balcony slabs: the rows read as ruled lines even before the windows resolve.
    m.paint(0xeee8d8, { gloss: 0.2 });
    for (let r = 0; r < 4; r++) m.box(0, r * floor + 0.35, b.d / 2 + 0.75, b.w, 0.16, 1.5);
    m.paint(0x9aa0a0, { gloss: 0.5 });
    for (let r = 1; r < 4; r++) m.box(0, r * floor + 1.35, b.d / 2 + 1.46, b.w, 0.05, 0.05);
    this.windows(b, b.d / 2 + 0.07, { floor, y0: 0.8, sprite: 1.05 });
    for (const l of b.lamps) this.lamp(b, l);
  }

  resortLobby(b: BuildingDef): void {
    const m = this.m;
    const g = this.groupOf(b);
    m.at(b.x, b.ground, b.z, b.rot);
    m.paint(b.wall, { gloss: 0.15 });
    m.box(0, -3, 0, b.w, b.h + 3, b.d);
    m.paint(b.roof);
    m.box(0, b.h, 0, b.w + 0.8, 0.6, b.d + 0.8);
    m.box(0, b.h + 0.6, 0, 9, 2.4, 8);
    m.paint(0x9aa0a0, { gloss: 0.5 });
    m.cylinder(0, b.h + 3, 0, 0.09, 2.6, 5);
    // Tall glass doors at the bottom.
    this.windows(b, b.d / 2 + 0.07, { y0: 0.6, floor: 6, sprite: 1.3 });
    // The canopy over the entrance.
    m.paint(0xeee8d8);
    m.box(0, 6.1, b.d / 2 + 2.2, b.w - 4, 0.3, 4.4);
    // The balcony: one wide warm opening high up, a slab and a rail.
    m.paint(LAMP.balcony, { glow: 2.6, group: g });
    m.quad([-7, 15.4, b.d / 2 + 0.07], [7, 15.4, b.d / 2 + 0.07], [7, 19, b.d / 2 + 0.07], [-7, 19, b.d / 2 + 0.07], [0.7, 0.7, 1, 1]);
    m.paint(0x2a2622);
    for (let i = -2; i <= 2; i++) m.box(i * 2.8, 15.4, b.d / 2 + 0.1, 0.14, 3.6, 0.06);
    m.paint(0xeee8d8, { gloss: 0.2 });
    m.box(0, 14.9, b.d / 2 + 2, 17, 0.4, 4);
    m.paint(0xb9bfbd, { gloss: 0.5 });
    m.box(0, 16.35, b.d / 2 + 3.95, 17, 0.07, 0.07);
    for (let i = -8; i <= 8; i += 2) m.box(i, 15.3, b.d / 2 + 3.95, 0.05, 1.05, 0.05);
    // Dark window bands on the other floors, a few lit.
    const rand = rng(31);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 8; c++) {
        const on = rand() < 0.3;
        if (on) m.paint(LAMP.champagne, { glow: 1.8, group: g });
        else m.paint(GLASS_DARK, { gloss: 0.7 });
        const x = -12.2 + c * 3.5;
        const y = 8 + r * 2.4 + (r === 2 ? 5.2 : 0);
        if (r === 2 && Math.abs(x) < 8) continue;
        m.quad([x - 1.3, y, b.d / 2 + 0.07], [x + 1.3, y, b.d / 2 + 0.07], [x + 1.3, y + 1.6, b.d / 2 + 0.07], [x - 1.3, y + 1.6, b.d / 2 + 0.07]);
      }
    }
    for (const l of b.lamps) this.lamp(b, l);
  }

  promenade(b: BuildingDef): void {
    const m = this.m;
    const g = this.groupOf(b);
    m.at(b.x, b.ground, b.z, b.rot);
    // A low sea wall with lamp posts on it.
    m.paint(0x8f8d80);
    m.box(0, -2, 0, b.w, 2.6, 1.2);
    for (const l of b.lamps) {
      if (l.reflect) continue;
      m.paint(0x3a4446, { gloss: 0.4 });
      m.cylinder(l.at[0], 0.6, 0, 0.07, l.at[1] - 0.75, 5);
      m.paint(l.color, { glow: 4, group: g });
      m.cylinder(l.at[0], l.at[1] - 0.15, 0, 0.17, 0.3, 6);
    }
    for (const l of b.lamps) this.lamp(b, l);
  }

  road(b: BuildingDef): void {
    const m = this.m;
    const g = this.groupOf(b);
    m.at(b.x, b.ground, b.z, b.rot);
    // An embankment that climbs to the left as you look from the water.
    const x0 = -b.w / 2;
    const x1 = b.w / 2;
    const rise = (x: number): number => ((x1 - x) / b.w) * 12.6;
    m.paint(0x25302c);
    const seg = 12;
    for (let i = 0; i < seg; i++) {
      const a = x0 + (b.w * i) / seg;
      const c = x0 + (b.w * (i + 1)) / seg;
      m.quad([a, -6, 6], [c, -6, 6], [c, rise(c) + 1.2, 1.5], [a, rise(a) + 1.2, 1.5], [0.6, 0.6, 1, 1]);
      m.paint(0x2e3436);
      m.quad([a, rise(a) + 1.2, 1.5], [c, rise(c) + 1.2, 1.5], [c, rise(c) + 1.2, -5], [a, rise(a) + 1.2, -5]);
      m.paint(0x25302c);
    }
    for (const l of b.lamps) {
      m.paint(0x3a4446, { gloss: 0.4 });
      m.cylinder(l.at[0], rise(l.at[0]) + 1.2, -1, 0.09, l.at[1] - rise(l.at[0]) - 1.2, 5);
      m.beam([l.at[0], l.at[1], -1], [l.at[0], l.at[1], 0.4], 0.07);
      m.paint(l.color, { glow: 4, group: g });
      m.box(l.at[0], l.at[1] - 0.2, 0.2, 0.5, 0.14, 0.22);
      this.lamp(b, l);
    }
    // Traffic: a few cars. White lamps coming, red going.
    const traffic = this.state.index('traffic');
    const cars = [
      { phase: 0.1, period: 46, forward: true },
      { phase: 0.55, period: 58, forward: true },
      { phase: 0.3, period: 52, forward: false },
    ];
    for (const car of cars) {
      for (const side of [-0.7, 0.7]) {
        const fromX = car.forward ? x0 + 6 : x1 - 6;
        const toX = car.forward ? x1 - 6 : x0 + 6;
        const lz = car.forward ? 0.6 : -2.2;
        const [ax, az] = place(b, fromX + side, lz);
        const [bx, bz] = place(b, toX + side, lz);
        this.lights.push({
          x: ax,
          y: b.ground + rise(fromX) + 1.9,
          z: az,
          color: car.forward ? LAMP.headlight : LAMP.tail,
          size: car.forward ? 0.5 : 0.35,
          power: car.forward ? 2.6 : 1.5,
          shape: 'point',
          rhythm: 'steady',
          phase: car.phase,
          group: traffic,
          move: [bx - ax, rise(toX) - rise(fromX), bz - az],
          movePeriod: car.period,
        });
      }
    }
  }

  gate(b: BuildingDef): void {
    const m = this.m;
    const g = this.groupOf(b);
    m.at(b.x, 0, b.z, b.rot);
    const bays = 9;
    const span = b.w / (bays + 1) + 1.4;
    const firstPier = -((bays * span) / 2);
    // The dam wall behind the gates.
    m.paint(b.wall);
    m.box(0, -6, -4, b.w, 30 + 6, b.d - 8, { ground: 0.5 });
    // Piers.
    for (let i = 0; i <= bays; i++) {
      const x = firstPier + i * span;
      m.paint(0x565f60, { shade: 0.9 + (i % 2) * 0.12 });
      m.box(x, -6, 2, 8.5, b.h + 6, b.d + 4, { ground: 0.45 });
      // Hoist housing on top of each pier.
      m.paint(0x3f4849);
      m.box(x, b.h + 1.2, 2, 6, 3.4, 7);
    }
    // The gates themselves: dark ribbed steel between the piers, streaked with rust.
    for (let i = 0; i < bays; i++) {
      const x = firstPier + (i + 0.5) * span;
      const w = span - 8.5;
      m.paint(0x232a2c, { gloss: 0.35 });
      m.quad([x - w / 2, -2, 9], [x + w / 2, -2, 9], [x + w / 2, 23, 9], [x - w / 2, 23, 9], [0.5, 0.5, 1, 1]);
      m.paint(0x4a3226, { gloss: 0.3 });
      for (let r = 0; r < 5; r++) m.box(x, 2 + r * 4.6, 9.2, w, 0.5, 0.4);
      // The number plate over each bay, one of them paler: Gate Nine.
      m.paint(i === bays - 1 ? 0xd9d2bc : 0x6a7270);
      m.box(x, 25.2, 9.4, 3.2, 2.2, 0.2);
    }
    // The walkway along the top and its rail.
    m.paint(b.roof);
    m.box(0, b.h, 9, b.w, 1.2, 6);
    m.paint(0x7a8284, { gloss: 0.4 });
    m.box(0, b.h + 2.2, 11.9, b.w, 0.1, 0.1);
    for (let x = -b.w / 2; x <= b.w / 2; x += 6) m.box(x, b.h + 1.2, 11.9, 0.1, 1.05, 0.1);
    // The tower.
    m.paint(0x4a5354);
    m.box(0, b.h + 1.2, -2, 9, 18, 9, { ground: 0.7 });
    m.paint(0x3a4244);
    m.box(0, b.h + 19.2, -2, 10, 0.8, 10);
    m.cylinder(0, b.h + 20, -2, 0.12, 2.2, 5);
    // Work-light posts.
    for (const l of b.lamps) {
      if (l.shape !== 'star') continue;
      m.paint(0x3a4244);
      m.cylinder(l.at[0], b.h + 1.2, l.at[2], 0.1, l.at[1] - b.h - 1.2, 5);
      m.paint(l.color, { glow: 5, group: g });
      m.box(l.at[0], l.at[1] - 0.2, l.at[2] + 0.2, 0.7, 0.3, 0.4);
    }
    // Earth banks running away on both sides.
    m.paint(0x202c27);
    for (const sx of [-1, 1]) {
      const a = sx * (b.w / 2);
      const c = sx * (b.w / 2 + 900);
      const lo = Math.min(a, c);
      const hi = Math.max(a, c);
      m.quad([lo, -4, 22], [hi, -4, 22], [hi, 15, -4], [lo, 15, -4], [0.5, 0.5, 1, 1]);
      m.quad([lo, 15, -4], [hi, 15, -4], [hi, 15, -30], [lo, 15, -30]);
    }
    for (const l of b.lamps) this.lamp(b, l);
  }

  gateCabin(b: BuildingDef): void {
    const m = this.m;
    m.at(b.x, b.ground, b.z, b.rot);
    m.paint(b.wall);
    m.box(0, 0, 0, b.w, b.h, b.d, { top: false });
    m.paint(b.roof, { gloss: 0.3 });
    m.shedRoof(0, b.h, 0, b.w, b.d, 0.7, 0.5);
    this.windows(b, b.d / 2 + 0.06, { y0: 1.4, sprite: 1.2 });
    for (const l of b.lamps) this.lamp(b, l);
  }

  /** A palm: a leaning trunk and a crown of drooping fronds. */
  palm(x: number, y: number, z: number, height: number, lean: number, seed: number): void {
    const m = this.m;
    const rand = rng(seed);
    m.at(x, y, z, rand() * 6.28);
    m.paint(0x3a3026);
    const midX = lean * 0.35;
    const topX = lean;
    m.beam([0, -1, 0], [midX, height * 0.55, 0], 0.34);
    m.beam([midX, height * 0.55, 0], [topX, height, 0], 0.26);
    const fronds = 8;
    for (let i = 0; i < fronds; i++) {
      const a = (i / fronds) * Math.PI * 2 + rand() * 0.5;
      const len = 2.6 + rand() * 1.5;
      const droop = 0.9 + rand() * 1.3;
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      const px = -cz * 0.42;
      const pz = cx * 0.42;
      m.paint(0x1d3a2c, { shade: 0.7 + rand() * 0.6, gloss: 0.25 });
      const base: [number, number, number] = [topX, height, 0];
      const mid: [number, number, number] = [topX + cx * len * 0.55, height + 0.55, cz * len * 0.55];
      const tip: [number, number, number] = [topX + cx * len, height - droop, cz * len];
      m.quad([base[0] - px * 0.4, base[1], base[2] - pz * 0.4], [base[0] + px * 0.4, base[1], base[2] + pz * 0.4], [mid[0] + px, mid[1], mid[2] + pz], [mid[0] - px, mid[1], mid[2] - pz]);
      m.tri([mid[0] - px, mid[1], mid[2] - pz], [mid[0] + px, mid[1], mid[2] + pz], tip);
    }
  }

  /** A round-headed tree as a few stacked rings. */
  tree(x: number, y: number, z: number, height: number, seed: number): void {
    const m = this.m;
    const rand = rng(seed);
    m.at(x, y, z, rand() * 6.28);
    m.paint(0x2e261e);
    m.cylinder(0, -1, 0, 0.3, height * 0.5 + 1, 5, 0.2, false);
    const r = height * (0.32 + rand() * 0.12);
    m.paint(0x18301f, { shade: 0.8 + rand() * 0.5 });
    m.cylinder(0, height * 0.42, 0, r * 0.75, height * 0.2, 7, r, false);
    m.cylinder(0, height * 0.62, 0, r, height * 0.22, 7, r * 0.78, false);
    m.cylinder(0, height * 0.84, 0, r * 0.78, height * 0.18, 7, r * 0.15, true);
  }

  /**
   * A dark ridge of land seen side on: a wall whose top follows `height(x)`,
   * with a slope running back from it. Runs along local X, faces local +Z.
   */
  ridge(x0: number, x1: number, step: number, base: number, height: (x: number) => number, color: number, back = 80): void {
    const m = this.m;
    m.paint(color);
    for (let x = x0; x < x1; x += step) {
      const a = x;
      const c = Math.min(x1, x + step);
      const ha = height(a);
      const hc = height(c);
      m.quad([a, base, 0], [c, base, 0], [c, hc, -4], [a, ha, -4], [0.55, 0.55, 1, 1]);
      m.quad([a, ha, -4], [c, hc, -4], [c, hc * 0.9, -back], [a, ha * 0.9, -back], [1, 1, 0.8, 0.8]);
    }
  }
}

const bump = (x: number, centre: number, width: number): number => Math.exp(-(((x - centre) / width) ** 2));
const wobble = (x: number, seed: number): number =>
  Math.sin(x * 0.013 + seed) * 0.5 + Math.sin(x * 0.031 + seed * 2.1) * 0.3 + Math.sin(x * 0.071 + seed * 3.7) * 0.2;

export interface TownBuild {
  readonly geometry: BufferGeometry;
  readonly lights: LightDef[];
}

export function buildTown(state: TownState): TownBuild {
  const t = new TownBuilder(state);
  const m = t.m;
  const rand = rng(2150);

  // ---- Old Jetty side: land ------------------------------------------------
  m.at(0, 0, 0, 0);
  m.paint(0x232f29);
  m.box(0, -6, SHORE.oldZ - 320, 2400, GROUND.old + 6, 640, { ground: 0.6 });
  // A stone bank down to the water.
  m.paint(0x3d4744);
  m.quad([-1200, -2.5, SHORE.oldZ + 7], [1200, -2.5, SHORE.oldZ + 7], [1200, GROUND.old, SHORE.oldZ], [-1200, GROUND.old, SHORE.oldZ], [0.45, 0.45, 1, 1]);
  // Terraces under the back rows of houses.
  m.paint(0x25322b);
  for (let row = 1; row < 4; row++) m.box(0, 0, SHORE.oldZ - 16 - row * 27 - 150, 760, GROUND.old + row * 0.9, 300 + 14, { ground: 0.8 });
  // The hill behind the town, highest under the school; and a further one.
  m.at(0, 0, SHORE.oldZ - 150, 0);
  t.ridge(-1100, 1100, 28, 0, (x) => 9 + 22.5 * bump(x, 208, 150) + 9 * bump(x, -420, 240) + wobble(x, 1) * 3.5, 0x1b2823, 200);
  m.at(0, 0, SHORE.oldZ - 420, 0);
  t.ridge(-1500, 1500, 40, 0, (x) => 34 + 26 * bump(x, -160, 420) + 16 * bump(x, 620, 300) + wobble(x, 5) * 7, 0x14201e, 300);

  // ---- Far Shore: land -----------------------------------------------------
  m.at(0, 0, 0, 0);
  m.paint(0x232f29);
  m.box(0, -6, SHORE.farZ + 320, 2400, GROUND.far + 6, 640, { ground: 0.6 });
  // The beach.
  m.paint(0x8f8a70);
  m.quad([1200, -2, SHORE.farZ - 14], [-1200, -2, SHORE.farZ - 14], [-1200, GROUND.far, SHORE.farZ + 2], [1200, GROUND.far, SHORE.farZ + 2], [0.5, 0.5, 1, 1]);
  m.paint(0x2a3832);
  m.box(20, 0, SHORE.farZ + 80, 300, GROUND.far + 1.5, 110, { ground: 0.8 });
  m.at(0, 0, SHORE.farZ + 190, Math.PI);
  t.ridge(-1100, 1100, 28, 0, (x) => 16 + 18 * bump(x, -260, 260) + 12 * bump(x, 420, 200) + wobble(x, 9) * 4, 0x1b2823, 200);
  m.at(0, 0, SHORE.farZ + 470, Math.PI);
  t.ridge(-1500, 1500, 40, 0, (x) => 46 + 34 * bump(x, 260, 420) + 20 * bump(x, -700, 300) + wobble(x, 13) * 8, 0x14201e, 300);

  // ---- The lagoon's long sides: low mangrove ---------------------------------
  m.at(770, 0, 1080, -Math.PI / 2);
  t.ridge(-1500, 1500, 22, -1, (x) => 6 + wobble(x * 3.1, 2) * 2.6 + wobble(x * 9.7, 7) * 1.2, 0x13221d, 60);
  m.at(-930, 0, 1960, Math.PI / 2);
  t.ridge(-700, 700, 22, -1, (x) => 6 + wobble(x * 3.3, 4) * 2.6 + wobble(x * 8.9, 8) * 1.2, 0x13221d, 60);
  m.at(-930, 0, -420, Math.PI / 2);
  t.ridge(-380, 380, 22, -1, (x) => 6 + wobble(x * 3.3, 6) * 2.6, 0x13221d, 60);

  // ---- Buildings -------------------------------------------------------------
  for (const b of BUILDINGS) {
    switch (b.kind) {
      case 'house':
        t.house(b);
        break;
      case 'shop':
        t.shop(b);
        break;
      case 'clinic':
        t.clinic(b);
        break;
      case 'station':
        t.station(b);
        break;
      case 'market':
        t.market(b);
        break;
      case 'booth':
        t.booth(b);
        break;
      case 'school':
        t.school(b);
        break;
      case 'tank':
        t.tank(b);
        break;
      case 'jetty':
        t.jetty(b, b.side === 'old' ? 1 : -1, b.side === 'far');
        break;
      case 'resort-wing':
        t.resortWing(b);
        break;
      case 'resort-lobby':
        t.resortLobby(b);
        break;
      case 'promenade':
        t.promenade(b);
        break;
      case 'road':
        t.road(b);
        break;
      case 'gate':
        t.gate(b);
        break;
      case 'gate-cabin':
        t.gateCabin(b);
        break;
    }
  }

  // ---- Trees -------------------------------------------------------------------
  for (let i = 0; i < 34; i++) {
    const x = -340 + rand() * 680;
    const row = Math.floor(rand() * 4);
    const z = SHORE.oldZ - 6 - row * 27 - rand() * 8;
    if (Math.abs(x + 6) < 14 && row === 0) continue;
    if (rand() < 0.62) t.palm(x, GROUND.old + row * 0.9, z, 7 + rand() * 6, (rand() - 0.5) * 3.4, i * 7 + 1);
    else t.tree(x, GROUND.old + row * 0.9, z, 6 + rand() * 5, i * 7 + 2);
  }
  for (let i = 0; i < 12; i++) t.tree(60 + rand() * 300, 22 + rand() * 6, SHORE.oldZ - 160 - rand() * 20, 8 + rand() * 6, i * 5 + 3);
  // Palms along the resort beach: tidy, evenly spaced, unlike the Old Jetty side.
  for (let i = 0; i < 16; i++) {
    const x = -128 + i * 19 + (rand() - 0.5) * 3;
    if (Math.abs(x + 6) < 10) continue;
    t.palm(x, GROUND.far, SHORE.farZ + 24 + rand() * 6, 9 + rand() * 3, (rand() - 0.5) * 1.6, i * 11 + 5);
  }
  for (let i = 0; i < 14; i++) t.tree(-420 + rand() * 300 + (i % 2) * 560, GROUND.far, SHORE.farZ + 40 + rand() * 60, 7 + rand() * 6, i * 3 + 9);

  // ---- Reeds on the sandbanks -----------------------------------------------------
  m.at(0, 0, 0, 0);
  for (const s of SANDBANKS) {
    for (let i = 0; i < 46; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * 0.8;
      const cx = s.x + Math.cos(a) * s.rx * r;
      const cz = s.z + Math.sin(a) * s.rz * r;
      for (let k = 0; k < 5; k++) {
        const bx = cx + (rand() - 0.5) * 1.6;
        const bz = cz + (rand() - 0.5) * 1.6;
        const h = 1.6 + rand() * 1.7;
        const lx = (rand() - 0.5) * 0.9;
        const lz = (rand() - 0.5) * 0.9;
        const wa = rand() * Math.PI;
        const wx = Math.cos(wa) * 0.07;
        const wz = Math.sin(wa) * 0.07;
        m.paint(0x3f5a3c, { shade: 0.6 + rand() * 0.8, gloss: 0.3 });
        m.tri([bx - wx, -1, bz - wz], [bx + wx, -1, bz + wz], [bx + lx, h, bz + lz]);
      }
    }
  }

  // ---- Net poles -------------------------------------------------------------------
  for (const net of NETS) {
    for (const [x, z] of netPoles(net)) {
      m.paint(0x3a3026, { shade: 0.8 + rand() * 0.4 });
      const lean = (rand() - 0.5) * 0.5;
      m.beam([x, -3, z], [x + lean, 2.3 + rand() * 0.7, z + lean * 0.6], 0.13);
    }
  }

  return { geometry: m.build(), lights: t.lights };
}
