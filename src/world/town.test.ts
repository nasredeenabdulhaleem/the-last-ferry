import { describe, expect, it } from 'vitest';
import { PALETTE, env, resetEnv, setEnv } from './env';
import { rhythmAt } from './lights';
import { BUILDINGS, DEFAULT_OFF, LAMP, MAST, MAX_GROUPS, STATE_EXTRAS, TownState, allLampColors, extraId, gateSignalAt, tooCloseToNengiYellow } from './town';
import { buildTown } from './townMesh';
import { calmedSwell, lightningAt, motionScale, setMotionCalm } from './weather';

describe('town state', () => {
  it('starts with every light on, and the things that have not happened yet off', () => {
    const town = new TownState();
    const extras = new Set<string>();
    for (const [id, states] of Object.entries(STATE_EXTRAS)) for (const s of states) extras.add(extraId(id, s));
    for (const id of town.ids) {
      const off = extras.has(id) || (DEFAULT_OFF as readonly string[]).includes(id);
      expect(town.get(id), id).toEqual(off ? { lit: 0, state: 'dark' } : { lit: 1, state: 'lit' });
    }
    expect(town.ids.length).toBeLessThanOrEqual(MAX_GROUPS - 2);
    for (const id of ['wedding-hall', 'resort-pool', 'gate-lamp', 'boats', 'jetty-crowd']) expect(town.has(id)).toBe(true);
  });

  it('a state brings its own scenery and takes it away again', () => {
    const town = new TownState();
    const on = (id: string): number => town.get(id).lit;
    town.set('resort-lobby', { state: 'party' });
    expect(on('resort-lobby:party')).toBe(1);
    expect(on('resort-lobby')).toBe(1);
    town.set('resort-lobby', { state: 'candle' });
    expect(on('resort-lobby:party')).toBe(0);
    expect(on('resort-lobby:candle')).toBe(1);
    // One candle means the house lights are out.
    expect(on('resort-lobby')).toBe(0);
    town.set('resort-lobby', { state: 'flooded' });
    expect(on('resort-lobby:candle')).toBe(0);
    expect(on('resort-lobby:flooded')).toBe(1);
    town.set('mama-risi', { state: 'burned' });
    expect(on('mama-risi:burned')).toBe(1);
    town.set('gate-nine', { state: 'open' });
    expect(on('gate-nine:open')).toBe(1);
    expect(town.statesOf('resort-lobby')).toEqual(['party', 'candle', 'flooded']);
    town.reset();
    for (const [id, states] of Object.entries(STATE_EXTRAS)) for (const s of states) expect(on(extraId(id, s)), `${id}:${s}`).toBe(0);
    expect(on('resort-lobby')).toBe(1);
  });

  it('the boats and the crowd gather one at a time', () => {
    const town = new TownState();
    town.set('boats', { lit: 4 / 9 });
    expect(town.get('boats').lit).toBeCloseTo(4 / 9);
    const built = buildTown(town);
    const boats = built.lights.filter((l) => l.group === town.index('boats'));
    expect(boats.length).toBe(9);
    expect(boats.filter((l) => (l.after ?? 0) <= 4 / 9 + 0.001).length).toBe(4);
    expect(built.lights.filter((l) => l.group === town.index('jetty-crowd')).length).toBe(12);
  });

  it('the gate lamp signals with two flashes and then stays dark', () => {
    let flashes = 0;
    let was = 0;
    for (let t = -1; t < 6; t += 0.01) {
      const v = gateSignalAt(t);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      if (v > 0.5 && was <= 0.5) flashes++;
      was = v;
    }
    expect(flashes).toBe(2);
    expect(gateSignalAt(-0.5)).toBe(0);
    expect(gateSignalAt(5)).toBe(0);
  });

  it('switches a building off and on, and tells listeners', () => {
    const town = new TownState();
    const seen: string[] = [];
    town.onChange((id, s) => seen.push(`${id}:${s.lit}`));
    town.set('clinic', { lit: false });
    expect(town.get('clinic')).toEqual({ lit: 0, state: 'dark' });
    town.set('clinic', { lit: 0.4 });
    expect(town.get('clinic')).toEqual({ lit: 0.4, state: 'lit' });
    town.set('clinic', { lit: true });
    expect(town.get('clinic').lit).toBe(1);
    expect(seen).toEqual(['clinic:0', 'clinic:0.4', 'clinic:1']);
  });

  it('a burned shop is dark until it is restored', () => {
    const town = new TownState();
    town.set('mama-risi', { state: 'burned' });
    expect(town.get('mama-risi')).toEqual({ lit: 0, state: 'burned' });
    expect(town.snapshot()['mama-risi']).toEqual({ lit: 0, state: 'burned' });
    town.reset();
    expect(town.get('mama-risi')).toEqual({ lit: 1, state: 'lit' });
  });

  it('rejects unknown buildings so typos in the story fail loudly', () => {
    const town = new TownState();
    expect(() => town.set('mama-rissi', { lit: false })).toThrow(/Unknown building/);
    expect(() => town.index('nowhere')).toThrow(/Unknown building/);
  });

  it('gives houses a neighbourhood switch and every landmark its own', () => {
    const town = new TownState();
    for (const id of ['mama-risi', 'clinic', 'market', 'radio-station', 'ticket-booth', 'school', 'old-jetty-lamp', 'far-jetty-lamp', 'resort-west', 'resort-east', 'resort-lobby', 'gate-nine', 'gate-cabin', 'homes-west', 'homes-centre', 'homes-east', 'canoes', 'traffic']) {
      expect(town.has(id)).toBe(true);
    }
    expect(BUILDINGS.filter((b) => b.kind === 'house').length).toBeGreaterThan(40);
  });
});

describe('landmark lights', () => {
  it('every landmark light is described, and differs from the others in more than colour', () => {
    const marks = BUILDINGS.filter((b) => b.signature);
    expect(marks.length).toBeGreaterThanOrEqual(12);
    const keys = marks.map((b) => {
      const main = b.lamps[0];
      return `${main?.shape}/${main?.rhythm}/${Math.round((main?.at[1] ?? 0) + b.ground)}`;
    });
    // Shape + rhythm + height together are unique for the Old Jetty landmarks.
    const old = marks.map((b, i) => (b.side === 'old' ? keys[i] : null)).filter(Boolean);
    expect(new Set(old).size).toBe(old.length);
  });

  it("no lamp or window uses Nengi's yellow", () => {
    expect(tooCloseToNengiYellow(PALETTE.nengiYellow)).toBe(true);
    for (const c of allLampColors()) expect(tooCloseToNengiYellow(c), `#${c.toString(16)}`).toBe(false);
    expect(tooCloseToNengiYellow(PALETTE.lanternGold)).toBe(false);
  });

  it('rhythms stay between 0 and 1', () => {
    for (const rhythm of ['steady', 'blink', 'flicker', 'pulse', 'double'] as const) {
      for (let t = 0; t < 20; t += 0.07) {
        const v = rhythmAt({ rhythm, period: 3.2, duty: 0.5, phase: 0.3 }, t);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
    expect(rhythmAt({ rhythm: 'blink', period: 2, duty: 0.5 }, 0.5)).toBe(1);
    expect(rhythmAt({ rhythm: 'blink', period: 2, duty: 0.5 }, 1.5)).toBe(0);
    // Two short flashes, then dark for the rest of the period.
    expect(rhythmAt({ rhythm: 'double', period: 4.5 }, 0.1)).toBe(1);
    expect(rhythmAt({ rhythm: 'double', period: 4.5 }, 0.45)).toBe(0);
    expect(rhythmAt({ rhythm: 'double', period: 4.5 }, 0.75)).toBe(1);
    expect(rhythmAt({ rhythm: 'double', period: 4.5 }, 2.5)).toBe(0);
  });
});

describe('town geometry', () => {
  const built = buildTown(new TownState());

  it('is one sound mesh, small enough for a phone', () => {
    const pos = built.geometry.getAttribute('position');
    let bad = 0;
    for (let i = 0; i < pos.array.length; i++) if (!Number.isFinite(pos.array[i] as number)) bad++;
    expect(bad).toBe(0);
    const nor = built.geometry.getAttribute('normal');
    for (let i = 0; i < nor.array.length; i++) expect(Number.isFinite(nor.array[i] as number)).toBe(true);
    const triangles = (built.geometry.getIndex()?.count ?? 0) / 3;
    expect(triangles).toBeGreaterThan(3000);
    expect(triangles).toBeLessThan(40000);
  });

  it('gives every lamp a valid switch', () => {
    const town = new TownState();
    expect(built.lights.length).toBeGreaterThan(150);
    for (const l of built.lights) {
      expect(l.group).toBeGreaterThanOrEqual(0);
      expect(l.group).toBeLessThan(town.ids.length);
      expect(Number.isFinite(l.x + l.y + l.z)).toBe(true);
    }
  });
});

describe('lightning', () => {
  it('only flashes in the weathers that have it, and repeats exactly', () => {
    let peak = 0;
    for (let t = 0; t < 120; t += 0.02) {
      expect(lightningAt('clear', t).value).toBe(0);
      const f = lightningAt('heat-lightning', t);
      expect(f.value).toBeGreaterThanOrEqual(0);
      expect(f.value).toBe(lightningAt('heat-lightning', t).value);
      peak = Math.max(peak, f.value);
    }
    expect(peak).toBeGreaterThan(0.5);
  });
});

describe('landmarks seen from the water', () => {
  const town = new TownState();
  const built = buildTown(town);
  const of = (id: string) => built.lights.filter((l) => l.group === town.index(id));

  it('Gate Nine is nine sodium work-lights in a level line, with the one white gate lamp beyond its end', () => {
    const sodium = of('gate-nine').filter((l) => l.color === LAMP.sodium && l.shape === 'star');
    expect(sodium.length).toBe(9);
    expect(new Set(sodium.map((l) => l.y)).size).toBe(1);
    const white = of('gate-lamp');
    expect(white.length).toBe(1);
    const zs = sodium.map((l) => l.z);
    // Shutter nine is the downstream end bay: the white lamp hangs past the last work-light.
    expect(Math.min(...zs.map((z) => Math.abs(z - white[0]!.z)))).toBeGreaterThan(15);
    expect(white[0]!.z < Math.min(...zs) || white[0]!.z > Math.max(...zs)).toBe(true);
    expect(white[0]!.y).toBeLessThan(sodium[0]!.y);
    // The lamp alone is the bigger landmark.
    expect(white[0]!.minPixels ?? 0).toBeGreaterThan(sodium[0]!.minPixels ?? 0);
  });

  it('the mast is the tallest light in town, blinks on top and carries lamps down its guy wires', () => {
    const mast = of('radio-station');
    const top = mast.reduce((a, b) => (b.y > a.y ? b : a));
    expect(top.rhythm).toBe('blink');
    expect(top.y).toBeGreaterThan(MAST.height);
    for (const b of BUILDINGS) if (b.side === 'old' && b.id !== 'radio-station') for (const l of b.lamps) expect(b.ground + l.at[1]).toBeLessThan(top.y);
    expect(mast.filter((l) => l.color === LAMP.guyAmber).length).toBe(6);
  });

  it('the school is a row of windows above every roof in town', () => {
    const row = of('school').filter((l) => l.shape === 'point' && l.minPixels);
    expect(row.length).toBe(7);
    expect(new Set(row.map((l) => l.y.toFixed(3))).size).toBe(1);
    const homes = BUILDINGS.filter((b) => b.kind === 'house').map((b) => b.ground + b.h + 3);
    expect(row[0]!.y).toBeGreaterThan(Math.max(...homes));
  });

  it("Mama Risi's glow is the widest landmark light; burned, it leaves one ember and a column of smoke", () => {
    const shop = of('mama-risi').reduce((a, b) => ((b.minPixels ?? 0) > (a.minPixels ?? 0) ? b : a));
    for (const id of ['clinic', 'radio-station', 'school', 'old-jetty-lamp']) for (const l of of(id)) expect(l.minPixels ?? 0).toBeLessThan(shop.minPixels ?? 0);
    const after = of('mama-risi:burned');
    expect(after.filter((l) => l.color === LAMP.ember && l.shape === 'point').length).toBe(1);
    const smoke = after.filter((l) => l.color === LAMP.smoke || l.color === LAMP.smokeWarm);
    expect(smoke.length).toBeGreaterThanOrEqual(8);
    expect(Math.max(...smoke.map((l) => l.y))).toBeGreaterThan(30);
  });

  it('the resort candle, the lobby flood and the open gate each have lights of their own', () => {
    expect(of('resort-lobby:candle').some((l) => (l.reflect ?? 0) > 2)).toBe(true);
    expect(of('resort-lobby:flooded').length).toBeGreaterThanOrEqual(3);
    const open = of('gate-nine:open');
    expect(open.filter((l) => l.color === LAMP.spill && l.shape === 'bar').length).toBe(9);
    expect(open.filter((l) => l.rhythm === 'blink').length).toBe(2);
  });

  it('the cheap tier builds a plainer town with exactly the same lights', () => {
    const plain = buildTown(new TownState(), { townDetail: false });
    expect(plain.lights.length).toBe(built.lights.length);
    expect(plain.geometry.getIndex()!.count).toBeLessThan(built.geometry.getIndex()!.count * 0.93);
  });
});

describe('reduced motion', () => {
  it('lowers the swell at its source, storms most of all, and gives it back', () => {
    expect(calmedSwell(2.3, false)).toBe(2.3);
    expect(calmedSwell(1, true)).toBeCloseTo(0.6, 9);
    expect(calmedSwell(2.3, true)).toBeLessThan(0.8);
    try {
      setEnv({ weather: 'storm' });
      const storm = env.waveScale;
      setMotionCalm(true);
      expect(env.waveScale).toBeLessThan(storm * 0.4);
      expect(motionScale()).toBeLessThan(1);
      // A change of weather while calm is calmed too.
      setEnv({ weather: 'clear' });
      expect(env.waveScale).toBeCloseTo(0.6, 9);
      setEnv({ weather: 'storm' });
      setMotionCalm(false);
      expect(env.waveScale).toBe(storm);
      expect(motionScale()).toBe(1);
    } finally {
      setMotionCalm(false);
      resetEnv();
    }
  });
});
