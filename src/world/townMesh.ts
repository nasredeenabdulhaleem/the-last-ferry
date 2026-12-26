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
import { GATE } from './places';
import { BUILDINGS, GATHERING, GROUND, JETTY_OFFSET, LAMP, MAST, SHORE, extraId, type BuildingDef, type BuildingState, type LampDef, type TownState } from './town';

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
  /** False on the cheap tier: homes lose their posts, rails and unlit panes (never anything that carries a light). */
  fine = true;

  constructor(private readonly state: TownState) {}

  groupOf(b: BuildingDef): number {
    return this.state.index(b.group ?? b.id);
  }

  /** The switch for one of a building's special states (see STATE_EXTRAS). */
  extra(b: BuildingDef, state: BuildingState): number {
    return this.state.index(extraId(b.id, state));
  }

  lamp(b: BuildingDef, l: LampDef, group = l.when ? this.extra(b, l.when) : this.groupOf(b)): void {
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
      minPixels: l.minPixels,
    });
  }

  /**
   * A painted numeral 1..8, built like a seven-bar display. `o` is its lower
   * left corner, `r` and `u` the unit directions across and up, `h` its height.
   */
  digit(n: number, o: readonly [number, number, number], r: readonly [number, number, number], u: readonly [number, number, number], h: number): void {
    const w = h * 0.56;
    const t = h * 0.17;
    const bars: Record<string, [number, number, number, number]> = {
      a: [0, h - t, w, h],
      b: [w - t, h / 2, w, h],
      c: [w - t, 0, w, h / 2],
      d: [0, 0, w, t],
      e: [0, 0, t, h / 2],
      f: [0, h / 2, t, h],
      g: [0, h / 2 - t / 2, w, h / 2 + t / 2],
    };
    const shapes = ['', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgecd', 'abc', 'abcdefg'];
    const at = (x: number, y: number): [number, number, number] => [o[0] + r[0] * x + u[0] * y, o[1] + r[1] * x + u[1] * y, o[2] + r[2] * x + u[2] * y];
    for (const k of shapes[n] ?? '') {
      const [x0, y0, x1, y1] = bars[k] as [number, number, number, number];
      this.m.quad(at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1));
    }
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
        if (on || this.fine || b.kind !== 'house') this.m.quad([x - ww / 2, y, z], [x + ww / 2, y, z], [x + ww / 2, y + wh, z], [x - ww / 2, y + wh, z]);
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
    // Most homes have a veranda: a tin lean-to on posts, sometimes with a bulb left on.
    const seed = b.windows?.seed ?? 1;
    const f = b.d / 2;
    if (seed % 5 !== 0) {
      const vw = b.w * (0.55 + (seed % 4) * 0.12);
      const vx = ((seed % 3) - 1) * (b.w - vw) * 0.5;
      m.paint(b.roof, { gloss: 0.3, shade: 0.8 + (seed % 7) * 0.06 });
      m.quad([vx - vw / 2, 2.15, f + 2.1], [vx + vw / 2, 2.15, f + 2.1], [vx + vw / 2, 2.6, f], [vx - vw / 2, 2.6, f]);
      m.quad([vx + vw / 2, 2.12, f + 2.1], [vx - vw / 2, 2.12, f + 2.1], [vx - vw / 2, 2.57, f], [vx + vw / 2, 2.57, f], [0.5, 0.5, 0.5, 0.5]);
      if (this.fine) {
        m.paint(0x3a2c20);
        m.box(vx - vw / 2 + 0.15, 0, f + 2, 0.12, 2.15, 0.12);
        m.box(vx + vw / 2 - 0.15, 0, f + 2, 0.12, 2.15, 0.12);
        m.paint(0x4a4038);
        m.box(vx, -0.2, f + 1.05, vw, 0.3, 2.1);
      }
      if (seed % 4 === 1) {
        const g = this.groupOf(b);
        m.paint(LAMP.bareBulb, { glow: 4, group: g });
        m.box(vx, 2.2, f + 1.2, 0.1, 0.14, 0.1);
        const [wx, wz] = place(b, vx, f + 1.2);
        this.lights.push({ x: wx, y: b.ground + 2.2, z: wz, color: LAMP.bareBulb, size: 0.5, power: 1.5, shape: 'point', rhythm: 'steady', group: g });
      }
    }
    // What breaks the row of boxes close up: a black water tank on the ridge, a drum on a stand
    // by the wall, a store built on at one end. Each home has its own mix, and many have none.
    if (this.fine) {
      if (seed % 3 === 0 && b.roofKind === 'pitch') {
        m.paint(0x15191b, { gloss: 0.45 });
        m.cylinder(((seed % 2) - 0.5) * b.w * 0.5, b.h + (1.1 + b.d * 0.16) * 0.45, 0, 0.6, 1.05, 6);
      }
      const end = seed % 2 === 0 ? 1 : -1;
      if (seed % 4 === 2) {
        const sw = 2.2 + (seed % 3) * 0.4;
        m.paint(b.wall, { shade: 0.78 });
        m.box(end * (b.w / 2 + sw / 2), -1.4, -b.d * 0.12, sw, 3.5, b.d * 0.6, { top: false });
        m.paint(b.roof, { gloss: 0.3, shade: 0.85 });
        m.shedRoof(end * (b.w / 2 + sw / 2), 2.1, -b.d * 0.12, sw, b.d * 0.6, 0.45, 0.25);
      } else if (seed % 7 === 3) {
        m.paint(0x3a2c20);
        m.box(end * (b.w / 2 + 0.9), 0, f - 0.9, 0.9, 1.1, 0.9, { top: false });
        m.paint(0x2f5a5c, { gloss: 0.4 });
        m.cylinder(end * (b.w / 2 + 0.9), 1.1, f - 0.9, 0.42, 0.95, 6);
      }
    }
    // Two-storey homes carry a balcony across the front.
    if (b.h > 5) {
      m.paint(0x4a3a2e);
      m.box(0, 2.72, f + 0.6, b.w, 0.12, 1.2);
      m.box(0, 3.6, f + 1.17, b.w, 0.06, 0.06);
      if (this.fine) for (let x = -b.w / 2 + 0.1; x <= b.w / 2; x += 1.3) m.box(x, 2.84, f + 1.17, 0.05, 0.8, 0.05);
    }
  }

  shop(b: BuildingDef): void {
    const m = this.m;
    const g = this.groupOf(b);
    // Everything that burns hangs on the "burned" switch: there until the fire, gone after it.
    const fire = this.extra(b, 'burned');
    const whole = { group: fire, when: -1 };
    const ruin = { group: fire, when: 1 };
    m.at(b.x, b.ground, b.z, b.rot);
    const f = b.d / 2;
    // Walls: they stand after the fire too, charred (the group makes them blacken).
    m.paint(b.wall, { group: g });
    m.box(0, -1.4, 0, b.w, 1.4 + 1.2, b.d, { top: false });
    m.paint(b.wall, { ...whole });
    m.box(0, 1.2, 0, b.w, b.h - 1.2, b.d, { top: false });
    m.paint(b.roof, { gloss: 0.3, ...whole });
    m.shedRoof(0, b.h, 0, b.w, b.d, 0.8, 0.4);
    // The open shop front: the inside glows with kerosene light.
    m.paint(0xffa45c, { glow: 1.7, group: g, when: 0.01 });
    m.quad([-3.3, 0.95, f + 0.05], [3.3, 0.95, f + 0.05], [3.3, 2.55, f + 0.05], [-3.3, 2.55, f + 0.05], [0.55, 0.55, 1, 1]);
    // Shelves and things seen against the glow.
    m.paint(0x2a1c12, { ...whole });
    for (let i = 0; i < 6; i++) {
      const x = -2.9 + i * 1.16;
      m.quad([x - 0.3, 0.95, f + 0.08], [x + 0.3, 0.95, f + 0.08], [x + 0.3, 1.25 + (i % 3) * 0.16, f + 0.08], [x - 0.3, 1.25 + (i % 3) * 0.16, f + 0.08]);
    }
    m.quad([-3.3, 1.92, f + 0.08], [3.3, 1.92, f + 0.08], [3.3, 1.98, f + 0.08], [-3.3, 1.98, f + 0.08]);
    // Counter.
    m.paint(0x6a4a30, { group: g });
    m.box(0, 0, f + 0.55, 6.8, 0.95, 0.7);
    // The awning: rust and cream stripes on two posts.
    for (let i = 0; i < 8; i++) {
      m.paint(i % 2 === 0 ? 0xa2452c : 0xd9cfae, { gloss: 0.15, ...whole });
      const x0 = -4 + i;
      m.quad([x0, 2.35, f + 3.1], [x0 + 1, 2.35, f + 3.1], [x0 + 1, 3.05, f], [x0, 3.05, f]);
      m.quad([x0 + 1, 2.33, f + 3.1], [x0, 2.33, f + 3.1], [x0, 3.03, f], [x0 + 1, 3.03, f], [0.6, 0.6, 0.6, 0.6]);
    }
    m.paint(0x3a2c20, { ...whole });
    m.box(-3.9, 0, f + 3, 0.12, 2.35, 0.12);
    m.box(3.9, 0, f + 3, 0.12, 2.35, 0.12);
    // Crates and a bench outside.
    m.paint(0x5d4a36, { group: g });
    m.box(-4.9, 0, f + 1.2, 0.9, 0.7, 0.9);
    m.box(-4.8, 0.7, f + 1.2, 0.6, 0.5, 0.6);
    m.box(4.6, 0, f + 2, 1.8, 0.45, 0.4);
    // Two hanging lamps.
    m.paint(LAMP.kerosene, { glow: 4, group: g, when: 0.01 });
    m.box(-2.6, 2.15, f + 0.35, 0.16, 0.24, 0.16);
    m.box(2.4, 2.15, f + 0.35, 0.16, 0.24, 0.16);
    // After the fire: a broken wall line, fallen roof sheets, black posts leaning, the ember.
    m.paint(0x0c0b0a, { ...ruin });
    m.box(-3.4, 1.2, -f + 0.15, 2.2, 1.5, 0.3);
    m.box(3.1, 1.2, -f + 0.15, 1.6, 0.9, 0.3);
    m.box(-b.w / 2 + 0.15, 1.2, -1, 0.3, 1.9, 2.4);
    m.beam([-3.9, 0, f + 3], [-2.6, 2.6, f + 1.2], 0.14);
    m.beam([3.9, 0, f + 3], [3.2, 1.7, f + 2.2], 0.14);
    m.beam([-3.6, 2.4, -2.6], [1.8, 0.5, 1.6], 0.18);
    m.beam([3.8, 2.1, -3], [-0.6, 0.4, 0.6], 0.16);
    m.paint(0x16130f, { gloss: 0.3, ...ruin });
    m.quad([-3.6, 0.5, 2.6], [0.4, 0.35, 3.4], [0.9, 1.5, -1.2], [-3.2, 1.9, -1.8]);
    m.quad([1.2, 0.3, 2.2], [3.9, 0.6, 1.2], [3.6, 1.1, -2.6], [1.5, 0.45, -1.4]);
    m.paint(LAMP.ember, { glow: 3, ...ruin });
    m.box(1.2, 0.3, 1.5, 0.5, 0.14, 0.4);
    m.box(-1.4, 0.25, 0.4, 0.22, 0.1, 0.2);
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
    // A short tower over the door, with the clinic's cross-shaped window in it.
    m.paint(b.wall, { shade: 0.92 });
    m.box(0, b.h + 0.35, 1.3, 4, 3.9, 3.2, { ground: 0.9 });
    m.paint(b.roof);
    m.pitchRoof(0, b.h + 4.25, 1.3, 4, 3.2, 0.9, 0.3);
    m.paint(LAMP.clinicGreen, { glow: 3.4, group: g });
    m.box(0, 5.55, 2.93, 0.72, 2.5, 0.06);
    m.box(0, 6.44, 2.93, 2.5, 0.72, 0.06);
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
    const H = MAST.height;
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
    for (const l of b.lamps) if (l.color === LAMP.mastRed && l.at[1] < H) m.box(mx, l.at[1] - 0.15, half(l.at[1]) + 0.2, 0.3, 0.3, 0.3);
    // Guy wires, and a dish on the roof.
    m.paint(0x20262a);
    for (const [sx, sz] of corners) m.beam([mx + sx * 0.6, H * MAST.guyTop, sz * 0.6], [mx + sx * MAST.guyReach, 0, sz * MAST.guyReach], 0.06);
    // The small lamps on the two guys that face the water.
    m.paint(LAMP.guyAmber, { glow: 3, group: g });
    for (const l of b.lamps) if (l.color === LAMP.guyAmber) m.box(l.at[0], l.at[1] - 0.12, l.at[2], 0.24, 0.24, 0.24);
    m.paint(0xa9b0b2, { gloss: 0.5 });
    m.cylinder(-3.4, b.h + 0.3, -1, 0.9, 0.35, 8, 1.3);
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

  hall(b: BuildingDef): void {
    const m = this.m;
    m.at(b.x, b.ground, b.z, b.rot);
    const f = b.d / 2;
    const hw = b.w / 2;
    m.paint(b.wall);
    m.box(0, -1.4, 0, b.w, b.h + 1.4, b.d, { top: false });
    // A steep roof with its gable to the water.
    const ridge = b.h + 4.4;
    m.paint(b.roof, { gloss: 0.3 });
    m.quad([hw + 0.5, b.h - 0.2, f + 0.6], [hw + 0.5, b.h - 0.2, -f - 0.6], [0, ridge, -f - 0.6], [0, ridge, f + 0.6]);
    m.quad([-hw - 0.5, b.h - 0.2, -f - 0.6], [-hw - 0.5, b.h - 0.2, f + 0.6], [0, ridge, f + 0.6], [0, ridge, -f - 0.6], [0.8, 0.8, 0.8, 0.8]);
    m.paint(b.wall, { shade: 0.9 });
    m.tri([-hw, b.h, f], [hw, b.h, f], [0, ridge - 0.25, f]);
    m.tri([hw, b.h, -f], [-hw, b.h, -f], [0, ridge - 0.25, -f]);
    // A round window in the gable, a porch and two steps.
    m.paint(LAMP.warmWindow, { glow: 1.6, group: this.groupOf(b) });
    m.cylinder(0, b.h + 1.3, f - 0.12, 0.6, 0.2, 8);
    m.quad([-0.55, b.h + 1.0, f + 0.05], [0.55, b.h + 1.0, f + 0.05], [0.55, b.h + 2.1, f + 0.05], [-0.55, b.h + 2.1, f + 0.05]);
    m.paint(0x5d4a36);
    m.box(0, 0, f + 0.6, 4.4, 0.3, 1.2);
    m.box(0, 0, f + 1.5, 3.6, 0.15, 0.7);
    this.windows(b, f + 0.06, { y0: 1.0, sprite: 0.9 });
    // The wedding: poles by the water, strings of bulbs up to the gable, flags along them.
    const wed = this.extra(b, 'wedding');
    const bulbs = b.lamps.filter((l) => l.when === 'wedding' && l.shape === 'point');
    for (const side of [-1, 1]) {
      const run = bulbs.filter((l) => Math.sign(l.at[0]) === side);
      const last = run[run.length - 1];
      if (!last) continue;
      m.paint(0x2e241c, { group: wed, when: 1 });
      m.box(side * 12.6, 0, last.at[2] + 0.6, 0.14, 4.2, 0.14);
      let prev: readonly [number, number, number] = [side * 0.4, ridge - 0.3, f + 0.5];
      run.forEach((l, i) => {
        m.paint(0x14100c, { group: wed, when: 1 });
        m.beam([prev[0], prev[1], prev[2]], [l.at[0], l.at[1] + 0.12, l.at[2]], 0.04);
        m.paint(l.color, { glow: 4, group: wed, when: 1 });
        m.box(l.at[0], l.at[1] - 0.1, l.at[2], 0.16, 0.2, 0.16);
        // A flag between each pair of bulbs.
        m.paint([0xc8553a, 0xe6e0cc, 0x3f8f8a, 0xd9a24a][i % 4] as number, { group: wed, when: 1 });
        const mx = (prev[0] + l.at[0]) / 2;
        const my = (prev[1] + l.at[1]) / 2;
        const mz = (prev[2] + l.at[2]) / 2;
        m.tri([mx - 0.28 * side, my + 0.06, mz - 0.2], [mx + 0.28 * side, my + 0.06, mz + 0.2], [mx, my - 0.55, mz]);
        prev = l.at;
      });
    }
    for (const l of b.lamps) this.lamp(b, l);
  }

  pool(b: BuildingDef): void {
    const m = this.m;
    const g = this.groupOf(b);
    m.at(b.x, b.ground, b.z, b.rot);
    // A pale terrace, the lit water set into it, loungers and two closed umbrellas.
    m.paint(b.wall, { gloss: 0.15 });
    m.box(0, -2, 0, b.w + 8, 2.25, b.d + 7, { ground: 0.6 });
    m.paint(b.roof, { glow: 0.85, group: g, gloss: 0.8 });
    m.quad([-b.w / 2, 0.3, b.d / 2], [b.w / 2, 0.3, b.d / 2], [b.w / 2, 0.3, -b.d / 2], [-b.w / 2, 0.3, -b.d / 2], [1, 1, 0.75, 0.75]);
    m.paint(0xeee8d8);
    for (let i = 0; i < 6; i++) m.box(-b.w / 2 + 2.5 + i * 5, 0.25, -b.d / 2 - 1.9, 0.8, 0.3, 1.9);
    for (const x of [-9, 8]) {
      m.paint(0x8a8f8c);
      m.cylinder(x, 0.25, b.d / 2 + 2, 0.05, 2.4, 5);
      m.paint(0xc8553a);
      m.cylinder(x, 1.5, b.d / 2 + 2, 0.22, 1.3, 6, 0.05);
    }
    for (const l of b.lamps) this.lamp(b, l);
  }

  gateLamp(b: BuildingDef): void {
    const m = this.m;
    m.at(b.x, b.ground, b.z, b.rot);
    const main = b.lamps[0];
    if (!main) return;
    const y = main.at[1];
    // A rod down from the walkway, a hood, and the lamp glass (lit in either state).
    m.paint(0x2a2f30, { gloss: 0.4 });
    m.box(0, y + 0.4, -0.5, 0.12, 6.2, 0.12);
    m.beam([0, y + 0.5, -0.5], [0, y + 0.5, 0.2], 0.1);
    m.cylinder(0, y + 0.18, 0, 0.5, 0.2, 8, 0.14);
    m.paint(LAMP.gateLamp, { glow: 6, group: this.groupOf(b) });
    m.cylinder(0, y - 0.3, 0, 0.18, 0.46, 8, 0.24);
    m.paint(LAMP.gateLamp, { glow: 6, group: this.extra(b, 'signal'), when: 1 });
    m.cylinder(0, y - 0.32, 0, 0.2, 0.5, 8, 0.26);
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
    // Step numbers 1..8: on every riser (seen from the ferry) and on the end of every step
    // (seen from off the pier's end), so the water's height can be read at a glance.
    for (let n = 1; n <= STEPS.top; n++) {
      const top = stepTopY(n);
      const x0 = hw + (STEPS.top - 1 - n) * STEPS.run;
      const endZ = dir > 0 ? zHi : zLo;
      // On the end of the step: a pale plate with a dark numeral.
      m.paint(0xe6e0cc, { gloss: 0.15 });
      m.quad(
        dir > 0 ? [x0 + 0.04, top - 0.255, endZ + 0.012] : [x0 + STEPS.run - 0.04, top - 0.255, endZ - 0.012],
        dir > 0 ? [x0 + STEPS.run - 0.04, top - 0.255, endZ + 0.012] : [x0 + 0.04, top - 0.255, endZ - 0.012],
        dir > 0 ? [x0 + STEPS.run - 0.04, top - 0.02, endZ + 0.012] : [x0 + 0.04, top - 0.02, endZ - 0.012],
        dir > 0 ? [x0 + 0.04, top - 0.02, endZ + 0.012] : [x0 + STEPS.run - 0.04, top - 0.02, endZ - 0.012],
      );
      m.paint(0x1c1a18);
      if (dir > 0) this.digit(n, [x0 + 0.135, top - 0.235, endZ + 0.02], [1, 0, 0], [0, 1, 0], 0.195);
      else this.digit(n, [x0 + STEPS.run - 0.135, top - 0.235, endZ - 0.02], [-1, 0, 0], [0, 1, 0], 0.195);
      // On the riser, twice along its length.
      m.paint(0xe6e0cc, { gloss: 0.15 });
      for (const k of [-0.3, 0.3]) this.digit(n, [x0 + STEPS.run + 0.012, top - 0.25, zc + k * length + 0.06], [0, 0, -1], [0, 1, 0], 0.17);
    }
    // Side walls of the stair so it reads as one block.
    m.paint(concrete ? 0x7b8280 : 0x5f5a50);
    m.box(hw + 0.2, -4, (dir > 0 ? zLo : zHi) - dir * 0.2, 0.4, deck + 4, 0.4);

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

    // The crowd that gathers on the Old Jetty on the last night: dark figures, each with a lantern.
    if (!concrete) {
      const crowd = this.state.index('jetty-crowd');
      const rand = rng(905);
      const cloth = [0x3a4a52, 0x4a3a3a, 0x55503c, 0x2f4a44, 0x4a4458];
      for (let k = 0; k < GATHERING.crowd; k++) {
        const when = (k + 1) / GATHERING.crowd;
        // Filling the pier from its seaward end back towards the shore.
        const z = zEnd - dir * (12.6 + k * 2.3 + rand() * 1.2);
        const x = -hw + 0.6 + rand() * (b.w - 1.6);
        const tall = 1.05 + rand() * 0.25;
        m.paint(cloth[k % cloth.length] as number, { group: crowd, when, shade: 0.7 + rand() * 0.5 });
        m.box(x, deck, z, 0.44, tall, 0.3);
        m.paint(0x2a1e18, { group: crowd, when });
        m.box(x, deck + tall, z, 0.24, 0.27, 0.24);
        const lx = x + (rand() < 0.5 ? -0.34 : 0.34);
        m.paint(LAMP.crowdLantern, { glow: 4, group: crowd, when });
        m.box(lx, deck + 0.72, z + dir * 0.15, 0.12, 0.18, 0.12);
        const [wx, wz] = place(b, lx, z + dir * 0.15);
        this.lights.push({
          x: wx,
          y: deck + 0.8,
          z: wz,
          color: LAMP.crowdLantern,
          size: 0.5,
          power: 2.2,
          shape: 'point',
          rhythm: 'flicker',
          period: 0.7 + rand() * 0.6,
          phase: rand(),
          group: crowd,
          after: when,
          minPixels: 1.7,
          reflect: k % 4 === 0 ? 1.2 : 0,
          spread: 6,
          casts: k % 6 === 0,
        });
      }
    }

    for (const l of b.lamps) this.lamp(b, l);
  }

  resortWing(b: BuildingDef): void {
    const m = this.m;
    const w = b.windows;
    if (!w) return;
    const g = this.groupOf(b);
    m.at(b.x, b.ground, b.z, b.rot);
    const floors = w.rows;
    const floor = b.h / floors;
    const f = b.d / 2;
    // The block steps down away from the lobby: four floors, then three, then two.
    // Local +X points away from the lobby for the west wing, towards it for the east.
    const away = Math.cos(b.rot) * (b.x < 17 ? -1 : 1) > 0 ? 1 : -1;
    const tiers = [
      { from: -0.5, to: -0.08, floors },
      { from: -0.08, to: 0.26, floors: floors - 1 },
      { from: 0.26, to: 0.5, floors: floors - 2 },
    ];
    const tierAt = (x: number): number => {
      const t = (x * away) / b.w;
      for (const tier of tiers) if (t >= tier.from && t < tier.to) return tier.floors;
      return floors - 2;
    };
    for (const tier of tiers) {
      const x0 = tier.from * b.w * away;
      const x1 = tier.to * b.w * away;
      const cx = (x0 + x1) / 2;
      const tw = Math.abs(x1 - x0);
      const th = tier.floors * floor;
      m.paint(b.wall, { gloss: 0.15, shade: 0.82 + tier.floors * 0.045 });
      m.box(cx, -3, 0, tw, th + 3, b.d);
      // A parapet, and on the lower roofs a terrace with a pergola and a lamp or two.
      m.paint(b.roof);
      m.box(cx, th, 0, tw + 0.5, 0.5, b.d + 0.6);
      if (tier.floors < floors) {
        m.paint(0x4a3a2e);
        for (const px of [-0.3, 0.3]) for (const pz of [-3, 3]) m.box(cx + px * tw, th + 0.5, pz, 0.14, 2.5, 0.14);
        m.box(cx, th + 3, 0, tw * 0.72, 0.12, 7);
        m.paint(LAMP.balcony, { glow: 4, group: g });
        m.box(cx, th + 2.75, 3.2, 0.14, 0.18, 0.14);
        const [lx, lz] = place(b, cx, 3.2);
        this.lights.push({ x: lx, y: b.ground + th + 2.75, z: lz, color: LAMP.balcony, size: 0.7, power: 1.9, shape: 'point', rhythm: 'steady', group: g, minPixels: 1.6 });
      } else {
        // Plant on the top roof: tanks and boxes break the ruler line.
        m.paint(0x70777a);
        m.box(cx - tw * 0.2, th + 0.5, -2, 3.2, 1.6, 2.6);
        m.cylinder(cx + tw * 0.22, th + 0.5, -1, 1.1, 1.9, 8);
      }
    }
    // Balconies: a slab and a rail in front of every room, and the door behind it.
    const rand = rng(w.seed);
    const [ww, wh] = w.size ?? [1.7, 1.9];
    const tints = [w.color, w.color, w.color, LAMP.balcony, LAMP.warmWindow, LAMP.tvBlue];
    for (let c = 0; c < w.cols; c++) {
      const x = ((c + 0.5) / w.cols - 0.5) * (b.w - 1.6);
      const n = tierAt(x);
      for (let r = 0; r < n; r++) {
        const y = r * floor + 0.75;
        const on = rand() < w.lit;
        const tint = tints[Math.floor(rand() * tints.length)] as number;
        const dim = 0.45 + rand() * 0.6;
        // Curtains half drawn: the lit part of a door is rarely the whole door.
        const open = 0.45 + rand() * 0.55;
        m.paint(GLASS_DARK, { gloss: 0.7 });
        m.quad([x - ww / 2, y, f + 0.07], [x + ww / 2, y, f + 0.07], [x + ww / 2, y + wh, f + 0.07], [x - ww / 2, y + wh, f + 0.07]);
        if (on) {
          const lw = ww * open;
          const lx0 = x - ww / 2 + (rand() < 0.5 ? 0 : ww - lw);
          m.paint(tint, { glow: 1.05 * dim, group: g, gloss: 0.3 });
          m.quad([lx0, y, f + 0.09], [lx0 + lw, y, f + 0.09], [lx0 + lw, y + wh, f + 0.09], [lx0, y + wh, f + 0.09], [0.7, 0.7, 1, 1]);
          const [wx, wz] = place(b, lx0 + lw / 2, f + 0.3);
          this.lights.push({
            x: wx,
            y: b.ground + y + wh / 2,
            z: wz,
            color: tint,
            size: 0.8,
            power: 0.62 * dim * (0.6 + open * 0.5),
            shape: 'point',
            rhythm: tint === LAMP.tvBlue ? 'flicker' : 'steady',
            period: 0.5 + rand() * 0.6,
            phase: rand(),
            group: g,
          });
        }
      }
    }
    for (let r = 0; r < floors; r++) {
      // Slabs and rails run only as far as that floor does.
      const xs = Array.from({ length: w.cols }, (_, c) => ((c + 0.5) / w.cols - 0.5) * (b.w - 1.6)).filter((x) => tierAt(x) > r);
      if (xs.length === 0) continue;
      const lo = Math.min(...xs) - 2.6;
      const hi = Math.max(...xs) + 2.6;
      m.paint(0xeee8d8, { gloss: 0.2 });
      m.box((lo + hi) / 2, r * floor + 0.45, f + 0.8, hi - lo, 0.18, 1.6);
      m.paint(0x3a4042, { gloss: 0.5 });
      m.box((lo + hi) / 2, r * floor + 1.6, f + 1.56, hi - lo, 0.07, 0.07);
      m.box((lo + hi) / 2, r * floor + 1.1, f + 1.56, hi - lo, 0.05, 0.05);
      for (const x of xs) m.box(x + 2.6, r * floor + 0.6, f + 1.2, 0.14, floor - 0.2, 0.8);
    }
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
    // The banner over the terrace, between two flagpoles: pale cloth with a red band.
    const fz = b.d / 2 + 9;
    m.paint(0x9aa0a0, { gloss: 0.5 });
    m.cylinder(-11, 0, fz, 0.09, 9.6, 5);
    m.cylinder(11, 0, fz, 0.09, 9.6, 5);
    m.paint(0xe6dfc8, { glow: 0.12, group: g });
    m.quad([-10.8, 7.2, fz], [10.8, 7.2, fz], [10.8, 9.2, fz], [-10.8, 9.2, fz]);
    m.paint(0xb5442e, { glow: 0.1, group: g });
    m.quad([-10.8, 7.9, fz + 0.02], [10.8, 7.9, fz + 0.02], [10.8, 8.5, fz + 0.02], [-10.8, 8.5, fz + 0.02]);
    // The party: bulbs on a wire along the terrace.
    const party = this.extra(b, 'party');
    const bulbs = b.lamps.filter((l) => l.when === 'party' && l.shape === 'point');
    bulbs.forEach((l, i) => {
      const next = bulbs[i + 1];
      if (next) {
        m.paint(0x14100c, { group: party, when: 1 });
        m.beam([l.at[0], l.at[1] + 0.14, l.at[2]], [next.at[0], next.at[1] + 0.14, next.at[2]], 0.04);
      }
      if (i % 4 === 0) {
        m.paint(0x3a4446, { group: party, when: 1 });
        m.box(l.at[0], 0, l.at[2], 0.1, l.at[1] + 0.2, 0.1);
      }
      m.paint(l.color, { glow: 4, group: party, when: 1 });
      m.box(l.at[0], l.at[1] - 0.1, l.at[2], 0.2, 0.24, 0.2);
    });
    // The candle in the doorway.
    m.paint(LAMP.candle, { glow: 5, group: this.extra(b, 'candle'), when: 1 });
    m.box(-3, 2.0, b.d / 2 + 0.5, 0.08, 0.2, 0.08);
    // The flood: black water across the terrace and through the doors, chairs adrift in it.
    const flood = this.extra(b, 'flooded');
    m.paint(0x0a1c22, { gloss: 0.95, group: flood, when: 1 });
    m.quad([-34, 1.05, b.d / 2 + 30], [34, 1.05, b.d / 2 + 30], [34, 1.05, b.d / 2 - 2], [-34, 1.05, b.d / 2 - 2]);
    m.paint(0xeee8d8, { group: flood, when: 1 });
    for (const [x, z, r] of [[-8, 6, 0.4], [5, 11, 1.2], [13, 4, 2.1], [-15, 14, 0.9], [1, 19, 2.8]] as const) {
      m.beam([x, 1.12, b.d / 2 + z], [x + Math.cos(r) * 1.7, 1.2, b.d / 2 + z + Math.sin(r) * 1.7], 0.5);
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
    const open = this.extra(b, 'open');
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
      this.hoist(b, x, i === 0, g);
    }
    // The gates themselves: dark ribbed steel between the piers, streaked with rust.
    for (let i = 0; i < bays; i++) {
      const x = firstPier + (i + 0.5) * span;
      const w = span - 8.5;
      // The dark of the sluice behind, then the shutter: down, or raised with the water coming under it.
      m.paint(0x05090b);
      m.quad([x - w / 2, -2, 8.2], [x + w / 2, -2, 8.2], [x + w / 2, 23, 8.2], [x - w / 2, 23, 8.2]);
      const shut = { group: open, when: -1 };
      const up = { group: open, when: 1 };
      m.paint(0x232a2c, { gloss: 0.35, ...shut });
      m.quad([x - w / 2, -2, 9], [x + w / 2, -2, 9], [x + w / 2, 23, 9], [x - w / 2, 23, 9], [0.5, 0.5, 1, 1]);
      m.paint(0x4a3226, { gloss: 0.3, ...shut });
      for (let r = 0; r < 5; r++) m.box(x, 2 + r * 4.6, 9.2, w, 0.5, 0.4);
      m.paint(0x232a2c, { gloss: 0.35, ...up });
      m.quad([x - w / 2, 11, 9], [x + w / 2, 11, 9], [x + w / 2, 30, 9], [x - w / 2, 30, 9], [0.6, 0.6, 1, 1]);
      m.paint(0x4a3226, { gloss: 0.3, ...up });
      for (let r = 0; r < 4; r++) m.box(x, 12 + r * 4.6, 9.2, w, 0.5, 0.4);
      m.paint(0x9fb4b8, { gloss: 0.6, ...up });
      m.quad([x - w / 2, -1, 18], [x + w / 2, -1, 18], [x + w / 2, 4.5, 8.6], [x - w / 2, 4.5, 8.6], [1, 1, 0.55, 0.55]);
      // The number plate over each bay, one of them paler: Gate Nine.
      m.paint(i === bays - 1 ? 0xd9d2bc : 0x6a7270, { glow: i === bays - 1 ? 0.16 : 0.07, group: g });
      m.box(x, 24.6, 9.4, 3.4, 3.4, 0.2);
      // Raised: white water boiling out from under the shutter.
      m.paint(LAMP.spill, { glow: 0.5, ...up });
      m.quad([x - w / 2, -1, 19], [x + w / 2, -1, 19], [x + w / 2, 3.6, 9.6], [x - w / 2, 3.6, 9.6], [1, 1, 0.5, 0.5]);
      m.paint(0x14181a);
      this.digit(i + 1 > 8 ? 8 : i + 1, [x - 0.75, 25.1, 9.52], [1, 0, 0], [0, 1, 0], 2.4);
      if (i === bays - 1) {
        // Nine: an eight with its lower left bar painted out.
        m.paint(0xd9d2bc);
        m.quad([x - 0.78, 25.5, 9.53], [x - 0.3, 25.5, 9.53], [x - 0.3, 26.1, 9.53], [x - 0.78, 26.1, 9.53]);
      }
    }
    // The iron walkway along the top: a deck on a lattice girder from pier to pier, railed on the water side.
    m.paint(0x2c3233, { gloss: 0.35 });
    m.box(0, b.h + 0.9, 9, b.w, 0.3, 6);
    m.box(0, b.h - 2.2, 11.8, b.w, 0.22, 0.22);
    for (let i = 0; i < bays; i++) {
      const x0 = firstPier + i * span + 4.25;
      const x1 = firstPier + (i + 1) * span - 4.25;
      const n = 4;
      for (let k = 0; k < n; k++) {
        const a = x0 + ((x1 - x0) * k) / n;
        const c = x0 + ((x1 - x0) * (k + 1)) / n;
        m.beam(k % 2 === 0 ? [a, b.h - 2.2, 11.8] : [a, b.h + 0.9, 11.8], k % 2 === 0 ? [c, b.h + 0.9, 11.8] : [c, b.h - 2.2, 11.8], 0.16);
      }
    }
    if (this.fine) {
      // Plate joints across the deck and a worn runner down its middle: iron, not one slab.
      m.paint(0x191e1f);
      const y = b.h + 1.212;
      for (let x = -b.w / 2 + 1.5; x < b.w / 2; x += 3) m.quad([x - 0.035, y, 11.95], [x + 0.035, y, 11.95], [x + 0.035, y, 6.05], [x - 0.035, y, 6.05]);
      m.paint(0x384042, { gloss: 0.45 });
      m.quad([-b.w / 2, y - 0.004, 9.6], [b.w / 2, y - 0.004, 9.6], [b.w / 2, y - 0.004, 8.4], [-b.w / 2, y - 0.004, 8.4]);
    }
    // The rail on the water side. Between two posts by the first pier it is gone (places.ts hangs the
    // torn length there): the rails stop at those posts.
    m.paint(0x7a8284, { gloss: 0.4 });
    const gap0 = b.z - GATE.gapTo - 0.5;
    const gap1 = b.z - GATE.gapFrom + 0.5;
    for (const [from, to] of [[-b.w / 2, gap0], [gap1, b.w / 2]] as const) {
      m.box((from + to) / 2, b.h + 2.25, 11.9, to - from, 0.1, 0.1);
      m.box((from + to) / 2, b.h + 1.7, 11.9, to - from, 0.06, 0.06);
    }
    for (let x = -b.w / 2; x <= b.w / 2; x += 6) m.box(x, b.h + 1.2, 11.9, 0.1, 1.05, 0.1);
    // The tower.
    m.paint(0x4a5354);
    m.box(0, b.h + 1.2, -2, 9, 18, 9, { ground: 0.7 });
    m.paint(0x3a4244);
    m.box(0, b.h + 19.2, -2, 10, 0.8, 10);
    m.cylinder(0, b.h + 20, -2, 0.12, 2.2, 5);
    // Each work-light washes the pier under it.
    for (let i = 0; i < bays; i++) {
      const x = firstPier + i * span;
      m.paint(LAMP.sodium, { glow: 0.2, group: g });
      m.quad([x - 4.2, b.h - 17, 17.06], [x + 4.2, b.h - 17, 17.06], [x + 4.2, b.h + 1, 17.06], [x - 4.2, b.h + 1, 17.06], [0, 0, 1, 1]);
    }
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

  /**
   * What makes a hoist housing a building and not a block: a plinth, a cap, a joint line and a
   * vent on every pier. The first pier's, which the bank and the walkway look straight at, also
   * has its door, a step, a lamp over the door (lantern gold), pipework and a number plate.
   */
  hoist(b: BuildingDef, x: number, near: boolean, g: number): void {
    if (!this.fine && !near) return;
    const m = this.m;
    const y = b.h + 1.2;
    m.paint(0x565f60, { shade: 0.8 });
    m.box(x, y, 2, 6.3, 0.22, 7.3);
    m.paint(0x2c3233, { gloss: 0.3 });
    m.box(x, y + 3.4, 2, 6.5, 0.2, 7.5);
    m.paint(0x2e3637);
    m.box(x, y + 2.05, 2, 6.05, 0.07, 7.05);
    // A louvred vent on the walkway face, over the hand wheel.
    m.paint(0x222829, { gloss: 0.3 });
    for (let k = 0; k < 3; k++) m.box(x, y + 2.45 + k * 0.24, 5.52, 2.2, 0.11, 0.07);
    if (!near) return;
    // The end that faces the bank: a steel door in its frame, a concrete step, a vent, a pipe, rust under the vent.
    const face = x - 3;
    m.paint(0x1a2022);
    m.box(face - 0.02, y + 0.22, 3.4, 0.05, 2.12, 1.14);
    m.paint(0x2f4a4c, { gloss: 0.35 });
    m.box(face - 0.04, y + 0.22, 3.4, 0.06, 2.0, 0.96);
    m.paint(0x9aa0a0, { gloss: 0.7 });
    m.box(face - 0.09, y + 1.15, 3.74, 0.04, 0.14, 0.05);
    m.paint(0x565f60, { shade: 0.9 });
    m.box(face - 0.45, y, 3.4, 0.8, 0.2, 1.5);
    m.paint(0x222829, { gloss: 0.3 });
    for (let k = 0; k < 4; k++) m.box(face - 0.04, y + 2.3 + k * 0.2, 0.2, 0.07, 0.1, 1.5);
    m.paint(0x4a3226, { shade: 0.85 });
    m.box(face - 0.012, y + 1.2, -0.2, 0.02, 1.05, 0.1);
    m.box(face - 0.012, y + 0.7, 0.55, 0.02, 1.55, 0.07);
    m.paint(0x3a4244, { gloss: 0.4 });
    m.cylinder(face - 0.12, y + 0.22, -1.05, 0.055, 3.3, 5);
    m.beam([face - 0.12, y + 2.95, -1.05], [face - 0.12, y + 2.95, 2.6], 0.05);
    // The number plate by the door, like the ones over the shutters.
    m.paint(0xd9d2bc, { glow: 0.12, group: g });
    m.box(face - 0.03, y + 1.25, 4.75, 0.04, 0.62, 0.62);
    m.paint(0x14181a);
    this.digit(1, [face - 0.06, y + 1.36, 4.62], [0, 0, 1], [0, 1, 0], 0.4);
    // The lamp over the door.
    m.paint(0x23201c);
    m.box(face - 0.14, y + 2.52, 3.4, 0.3, 0.06, 0.44);
    m.paint(LAMP.poleLamp, { glow: 5, group: g });
    m.box(face - 0.12, y + 2.36, 3.4, 0.13, 0.16, 0.26);
    const [wx, wz] = place(b, face - 0.3, 3.4);
    this.lights.push({ x: wx, y: y + 2.4, z: wz, color: LAMP.poleLamp, size: 0.5, power: 1.6, shape: 'point', rhythm: 'steady', group: g, casts: true, minPixels: 1.6 });
  }

  /**
   * A lamp on a post with an arm, lantern gold, lighting the ground under it: the gate road and
   * the road out, where the story stands people at night.
   */
  streetLamp(x: number, y: number, z: number, height: number, arm: readonly [number, number], group: number, power = 2.2, size = 1.4): void {
    const m = this.m;
    m.at(x, y, z, 0);
    m.paint(0x2e2a26, { gloss: 0.4 });
    m.cylinder(0, -0.3, 0, 0.09, height + 0.6, 6, 0.06);
    m.beam([0, height + 0.25, 0], [arm[0], height + 0.25, arm[1]], 0.07);
    m.paint(0x23201c);
    m.cylinder(arm[0], height + 0.08, arm[1], 0.32, 0.13, 7, 0.1);
    m.paint(LAMP.poleLamp, { glow: 5, group });
    m.cylinder(arm[0], height - 0.2, arm[1], 0.12, 0.3, 6, 0.16);
    this.lights.push({ x: x + arm[0], y: y + height - 0.1, z: z + arm[1], color: LAMP.poleLamp, size, power, shape: 'point', rhythm: 'steady', group, casts: true, minPixels: 1.8 });
  }

  gateCabin(b: BuildingDef): void {
    const m = this.m;
    m.at(b.x, b.ground, b.z, b.rot);
    m.paint(b.wall);
    m.box(0, 0, 0, b.w, b.h, b.d, { top: false });
    // Trim: a dark plinth, pale corner boards, a painted band under the eave, a notice by the door.
    m.paint(0x3a4244);
    m.box(0, 0, 0, b.w + 0.05, 0.55, b.d + 0.05, { top: false });
    m.paint(0xd9d2bc, { shade: 0.5 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box((sx * b.w) / 2, 0, (sz * b.d) / 2, 0.16, b.h, 0.16, { top: false });
    m.paint(0x2f4a4c, { gloss: 0.2 });
    m.box(0, b.h - 0.24, 0, b.w + 0.1, 0.24, b.d + 0.1, { top: false });
    m.paint(0xd9d2bc, { glow: 0.1, group: this.groupOf(b) });
    m.box(-b.w / 2 - 0.03, 1.5, -1.5, 0.04, 0.6, 1.5);
    m.paint(0x14181a);
    m.box(-b.w / 2 - 0.05, 1.87, -1.5, 0.02, 0.07, 1.1);
    m.box(-b.w / 2 - 0.05, 1.68, -1.65, 0.02, 0.05, 0.8);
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
    const fronds = this.fine ? 8 : 5;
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
    const sides = this.fine ? 7 : 5;
    m.cylinder(0, -1, 0, 0.3, height * 0.5 + 1, this.fine ? 5 : 3, 0.2, false);
    const r = height * (0.32 + rand() * 0.12);
    m.paint(0x18301f, { shade: 0.8 + rand() * 0.5 });
    m.cylinder(0, height * 0.42, 0, r * 0.75, height * 0.2, sides, r, false);
    m.cylinder(0, height * 0.62, 0, r, height * 0.22, sides, r * 0.78, false);
    m.cylinder(0, height * 0.84, 0, r * 0.78, height * 0.18, sides, r * 0.15, true);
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

/** `detail.townDetail` false leaves out the small parts (the cheap tier). */
export function buildTown(state: TownState, detail?: { readonly townDetail?: boolean }): TownBuild {
  const t = new TownBuilder(state);
  t.fine = detail?.townDetail !== false;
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
      case 'hall':
        t.hall(b);
        break;
      case 'pool':
        t.pool(b);
        break;
      case 'gate-lamp':
        t.gateLamp(b);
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

  // ---- Lamps where the story stands people ashore at night ----------------------
  {
    // The gate road, going west from the staff gate along the Far Shore: three lamps on the water
    // side, their arms over the road, and the watchman's window left on.
    const far = state.index('far-jetty-lamp');
    const roadZ = SHORE.farZ + 8.2;
    const wob = (x: number): number => Math.sin(x * 0.05) * 1.3;
    for (const x of [-13.5, -27, -43]) t.streetLamp(x, GROUND.far, roadZ - 2.7 + wob(x), 4.1, [0, 1.5], far);
    m.at(-JETTY_OFFSET, GROUND.far, SHORE.farZ + 4.4, 0);
    m.paint(LAMP.warmWindow, { glow: 1.1, group: far, gloss: 0.3 });
    m.quad([-3.25, 1.05, -1.085], [-4.35, 1.05, -1.085], [-4.35, 1.75, -1.085], [-3.25, 1.75, -1.085]);
    t.lights.push({ x: -JETTY_OFFSET - 3.8, y: GROUND.far + 1.4, z: SHORE.farZ + 4.4 - 1.35, color: LAMP.warmWindow, size: 0.7, power: 1.3, shape: 'point', rhythm: 'steady', group: far, casts: true });
    // The road out, where the buses stop: four lamps on the landward kerb.
    const road = BUILDINGS.find((b) => b.id === 'road');
    if (road) {
      const g = state.index('road');
      for (const lx of [122, 141, 160, 178]) {
        const [x, z] = place(road, lx, -5.3);
        const [ax, az] = place(road, lx, -2.9);
        t.streetLamp(x, road.ground + ((road.w / 2 - lx) / road.w) * 12.6 + 1.2, z, 4.3, [ax - x, az - z], g, 3.2, 1.9);
      }
    }
  }

  // ---- The boats that gather off the Old Jetty on the last night ---------------
  {
    const boats = state.index('boats');
    const brand = rng(4410);
    for (let k = 0; k < GATHERING.boats; k++) {
      const when = (k + 1) / GATHERING.boats;
      // A loose row east of the pier, bows to the shore; the first to come lie nearest the jetty.
      const x = 7 + (k % 5) * 4.6 + Math.floor(k / 5) * 2.4 + (brand() - 0.5) * 1.6;
      const z = SHORE.oldZ + 17 + Math.floor(k / 5) * 8 + (brand() - 0.5) * 3;
      const len = 2.6 + brand() * 1.2;
      const rot = Math.PI + (brand() - 0.5) * 0.7;
      m.at(x, 0, z, rot);
      const paintHull = [0x4a3a2c, 0x2f5a5c, 0x6a4034, 0x3d4a52][k % 4] as number;
      const n = 6;
      const halfW = (t: number): number => 0.62 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.4)), 0.55);
      const sheer = (t: number): number => 0.4 + 0.28 * t * t;
      for (let i = 0; i < n; i++) {
        const t0 = -1 + (2 * i) / n;
        const t1 = -1 + (2 * (i + 1)) / n;
        const z0 = t0 * len;
        const z1 = t1 * len;
        const w0 = halfW(t0);
        const w1 = halfW(t1);
        m.paint(paintHull, { gloss: 0.2, shade: 0.85 + (i % 2) * 0.2, group: boats, when, floats: true });
        m.quad([w0, sheer(t0), z0], [w0 * 0.3, -0.3, z0], [w1 * 0.3, -0.3, z1], [w1, sheer(t1), z1]);
        m.quad([-w0 * 0.3, -0.3, z0], [-w0, sheer(t0), z0], [-w1, sheer(t1), z1], [-w1 * 0.3, -0.3, z1]);
        m.paint(0x2a2018, { group: boats, when, floats: true });
        m.quad([-w0 * 0.85, sheer(t0) - 0.12, z0], [w0 * 0.85, sheer(t0) - 0.12, z0], [w1 * 0.85, sheer(t1) - 0.12, z1], [-w1 * 0.85, sheer(t1) - 0.12, z1]);
      }
      // Whoever brought it, sitting aft; and the lamp on its pole at the bow.
      m.paint([0x3a4a52, 0x4a3a3a, 0x55503c][k % 3] as number, { group: boats, when, floats: true });
      m.box(0, 0.3, -len * 0.45, 0.46, 0.75, 0.4);
      m.paint(0x2a1e18, { group: boats, when, floats: true });
      m.box(0, 1.05, -len * 0.45, 0.24, 0.26, 0.24);
      const poleH = 2.3 + brand() * 0.7;
      m.paint(0x2e241c, { group: boats, when, floats: true });
      m.box(0, 0.3, len * 0.55, 0.06, poleH, 0.06);
      m.paint(LAMP.poleLamp, { glow: 5, group: boats, when, floats: true });
      m.box(0, 0.3 + poleH, len * 0.55, 0.16, 0.22, 0.16);
      t.lights.push({
        x: x + Math.sin(rot) * len * 0.55,
        y: 0.42 + poleH,
        z: z + Math.cos(rot) * len * 0.55,
        color: LAMP.poleLamp,
        size: 0.5,
        power: 1.3,
        shape: 'point',
        rhythm: 'flicker',
        period: 0.9 + brand() * 0.7,
        phase: brand(),
        group: boats,
        after: when,
        floats: true,
        minPixels: 2.1,
        reflect: 0.45,
        casts: k === 0,
      });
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
        // (the cheap tier keeps three blades of each clump: the random numbers are still drawn, so the rest of the town is the same)
        const keep = t.fine || k < 3;
        const bx = cx + (rand() - 0.5) * 1.6;
        const bz = cz + (rand() - 0.5) * 1.6;
        const h = 1.6 + rand() * 1.7;
        const lx = (rand() - 0.5) * 0.9;
        const lz = (rand() - 0.5) * 0.9;
        const wa = rand() * Math.PI;
        const wx = Math.cos(wa) * 0.07;
        const wz = Math.sin(wa) * 0.07;
        m.paint(0x3f5a3c, { shade: 0.6 + rand() * 0.8, gloss: 0.3 });
        if (keep) m.tri([bx - wx, -1, bz - wz], [bx + wx, -1, bz + wz], [bx + lx, h, bz + lz]);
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
