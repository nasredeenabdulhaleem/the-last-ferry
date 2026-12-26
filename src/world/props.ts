/**
 * Things that float: canoes at anchor, drifting logs and the floats of the
 * fishing nets. All of them are one mesh whose vertices are re-posed on the
 * CPU each frame (a few hundred vertices), so they ride the same swell as the
 * ferry for one draw call.
 */
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, type ShaderMaterial } from 'three';
import { MeshBuilder } from './build';
import { env } from './env';
import { nightLogPosition } from './hazards';
import { CANOES, LOGS, NETS, netPoles } from './layout';
import type { LightDef } from './lights';
import { LAMP, type TownState } from './town';
import { waveHeight, waveSlope } from './waves';

interface Item {
  /** First vertex and count in the shared buffers. */
  start: number;
  count: number;
  base: Float32Array;
  baseNormal: Float32Array;
  x: number;
  z: number;
  heading: number;
  /** How much it tips with the wave slope. */
  tip: number;
  /** How deep it sits. */
  sink: number;
  log: number;
}

function canoeProto(group: number): MeshBuilder {
  const b = new MeshBuilder();
  const n = 8;
  const L = 2.9;
  const half = (t: number): number => 0.46 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.2)), 0.55);
  const sheer = (t: number): number => 0.34 + 0.3 * t * t;
  for (let i = 0; i < n; i++) {
    const t0 = -1 + (2 * i) / n;
    const t1 = -1 + (2 * (i + 1)) / n;
    const z0 = t0 * L;
    const z1 = t1 * L;
    const w0 = half(t0);
    const w1 = half(t1);
    b.paint(0x4a3a2c, { gloss: 0.2, shade: 0.85 + (i % 2) * 0.2 });
    // Outside of the hull, both sides.
    b.quad([w0, sheer(t0), z0], [w0 * 0.3, -0.22, z0], [w1 * 0.3, -0.22, z1], [w1, sheer(t1), z1]);
    b.quad([-w0 * 0.3, -0.22, z0], [-w0, sheer(t0), z0], [-w1, sheer(t1), z1], [-w1 * 0.3, -0.22, z1]);
    // Inside: darker.
    b.paint(0x2a2018);
    b.quad([w0 * 0.25, 0.02, z0], [w0 * 0.88, sheer(t0) - 0.03, z0], [w1 * 0.88, sheer(t1) - 0.03, z1], [w1 * 0.25, 0.02, z1]);
    b.quad([-w0 * 0.88, sheer(t0) - 0.03, z0], [-w0 * 0.25, 0.02, z0], [-w1 * 0.25, 0.02, z1], [-w1 * 0.88, sheer(t1) - 0.03, z1]);
    b.quad([-w0 * 0.25, 0.02, z0], [w0 * 0.25, 0.02, z0], [w1 * 0.25, 0.02, z1], [-w1 * 0.25, 0.02, z1]);
  }
  // Thwarts, a folded net, a paddle laid across.
  b.paint(0x5d4a36);
  b.box(0, 0.3, -1, 0.8, 0.05, 0.2);
  b.box(0, 0.3, 1.1, 0.7, 0.05, 0.2);
  b.paint(0x55706a);
  b.box(0, 0.05, -1.8, 0.4, 0.22, 0.6);
  b.paint(0x6a5a44);
  b.beam([-0.5, 0.42, 0.3], [0.55, 0.4, 1.9], 0.05);
  // The fisherman, asleep under a cloth: a low dark shape, no more.
  b.paint(0x3a4a52);
  b.box(0, 0.05, 0.1, 0.46, 0.42, 1.2);
  // The lamp on its stick.
  b.paint(0x2e241c);
  b.box(0, 0.3, 0, 0.04, 0.95, 0.04);
  b.paint(LAMP.canoe, { glow: 5, group });
  b.box(0, 1.2, 0, 0.13, 0.19, 0.13);
  return b;
}

function logProto(seed: number): MeshBuilder {
  const b = new MeshBuilder();
  const len = 2 + (seed % 3) * 0.5;
  const sides = 7;
  const r = 0.27;
  b.paint(0x3d3128, { gloss: 0.35 });
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const p = (a: number, z: number, k: number): [number, number, number] => [Math.cos(a) * r * k, Math.sin(a) * r * k, z];
    b.quad(p(a1, -len, 0.9), p(a0, -len, 0.9), p(a0, len, 1.05), p(a1, len, 1.05), [0.8, 0.8, 1, 1]);
    b.tri([0, 0, len], p(a1, len, 1.05), p(a0, len, 1.05), 1.3);
    b.tri([0, 0, -len], p(a0, -len, 0.9), p(a1, -len, 0.9), 1.3);
  }
  b.beam([0.1, 0.1, len * 0.3], [0.5, 0.65, len * 0.5], 0.12);
  return b;
}

function floatProto(red: boolean): MeshBuilder {
  const b = new MeshBuilder();
  b.paint(red ? 0xa2452c : 0xd9cfae, { gloss: 0.3 });
  b.box(0, -0.1, 0, 0.26, 0.24, 0.26);
  return b;
}

export interface Props {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  /** Lamps carried by the props (canoes, net markers). */
  readonly lights: LightDef[];
  update(time: number): void;
  dispose(): void;
}

export function createProps(material: ShaderMaterial, town: TownState): Props {
  const canoeGroup = town.index('canoes');
  const netGroup = town.index('nets');
  const items: Item[] = [];
  const geos: BufferGeometry[] = [];
  const lights: LightDef[] = [];
  let total = 0;

  const add = (proto: MeshBuilder, opts: Omit<Item, 'start' | 'count' | 'base' | 'baseNormal'>): void => {
    const g = proto.build();
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    items.push({
      ...opts,
      start: total,
      count: pos.count,
      base: Float32Array.from(pos.array as Float32Array),
      baseNormal: Float32Array.from(nor.array as Float32Array),
    });
    total += pos.count;
    geos.push(g);
  };

  for (const c of CANOES) {
    add(canoeProto(canoeGroup), { x: c.x, z: c.z, heading: c.heading, tip: 0.9, sink: 0.02, log: -1 });
    lights.push({
      x: c.x,
      y: 1.28,
      z: c.z,
      color: LAMP.canoe,
      size: 0.45,
      power: 2.6,
      shape: 'point',
      rhythm: 'flicker',
      period: 1.3,
      phase: c.heading,
      group: canoeGroup,
      reflect: 1.6,
      casts: true,
      floats: true,
    });
  }
  LOGS.forEach((_, i) => add(logProto(i), { x: 0, z: 0, heading: 0, tip: 0.6, sink: 0.14, log: i }));
  for (const net of NETS) {
    const poles = netPoles(net);
    for (let p = 0; p < poles.length - 1; p++) {
      const a = poles[p] as [number, number];
      const b = poles[p + 1] as [number, number];
      const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2.6));
      for (let k = 1; k < n; k++) {
        const t = k / n;
        add(floatProto(k % 3 === 0), { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, heading: t * 5, tip: 1, sink: 0, log: -1 });
      }
    }
    // A small green-white marker lamp on the last pole of every net.
    const end = poles[poles.length - 1] as [number, number];
    lights.push({
      x: end[0],
      y: 2.6,
      z: end[1],
      color: LAMP.netLamp,
      size: 0.3,
      power: 1.7,
      shape: 'point',
      rhythm: 'blink',
      period: 4.5,
      duty: 0.82,
      phase: end[0] * 0.01,
      group: netGroup,
      reflect: 0.7,
    });
  }

  // One geometry for all of them.
  const position = new Float32Array(total * 3);
  const normal = new Float32Array(total * 3);
  const color = new Float32Array(total * 3);
  const surf = new Float32Array(total * 4);
  const index: number[] = [];
  items.forEach((item, i) => {
    const g = geos[i] as BufferGeometry;
    color.set(g.getAttribute('aColor').array as Float32Array, item.start * 3);
    surf.set(g.getAttribute('aSurf').array as Float32Array, item.start * 4);
    const idx = g.getIndex();
    if (idx) for (let k = 0; k < idx.count; k++) index.push(idx.getX(k) + item.start);
    g.dispose();
  });
  const geometry = new BufferGeometry();
  const posAttr = new BufferAttribute(position, 3).setUsage(DynamicDrawUsage);
  const norAttr = new BufferAttribute(normal, 3).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('normal', norAttr);
  geometry.setAttribute('aColor', new BufferAttribute(color, 3));
  geometry.setAttribute('aSurf', new BufferAttribute(surf, 4));
  geometry.setIndex(index);

  const mesh = new Mesh(geometry, material);
  mesh.name = 'floating-props';
  mesh.frustumCulled = false;

  return {
    mesh,
    lights,
    update(time) {
      const k = env.waveScale;
      for (const item of items) {
        let { x, z, heading } = item;
        if (item.log >= 0) {
          // Tonight's logs: where they lie differs night by night (hazards.ts).
          const p = nightLogPosition(item.log, time);
          x = p.x;
          z = p.z;
          heading = p.heading;
        } else if (item.tip < 1) {
          // Canoes swing a little at anchor.
          heading += Math.sin(time * 0.11 + x) * 0.18;
        }
        const y = env.waterLevel + waveHeight(x, z, time, k) - item.sink;
        const [sx, sz] = waveSlope(x, z, time, k);
        // The surface normal there, softened: small things follow the water's tilt.
        let nx = -sx * item.tip;
        let nz = -sz * item.tip;
        let ny = 1;
        const nl = Math.hypot(nx, ny, nz);
        nx /= nl;
        ny /= nl;
        nz /= nl;
        // Basis: up = n, forward = heading flattened onto the surface, side = up x forward.
        let fx = Math.sin(heading);
        let fz = Math.cos(heading);
        const d = fx * nx + fz * nz;
        fx -= nx * d;
        let fy = -ny * d;
        fz -= nz * d;
        const fl = Math.hypot(fx, fy, fz) || 1;
        fx /= fl;
        fy /= fl;
        fz /= fl;
        const rx = ny * fz - nz * fy;
        const ry = nz * fx - nx * fz;
        const rz = nx * fy - ny * fx;
        const b = item.base;
        const bn = item.baseNormal;
        for (let i = 0; i < item.count; i++) {
          const o = (item.start + i) * 3;
          const lx = b[i * 3] as number;
          const ly = b[i * 3 + 1] as number;
          const lz = b[i * 3 + 2] as number;
          position[o] = x + rx * lx + nx * ly + fx * lz;
          position[o + 1] = y + ry * lx + ny * ly + fy * lz;
          position[o + 2] = z + rz * lx + nz * ly + fz * lz;
          const ax = bn[i * 3] as number;
          const ay = bn[i * 3 + 1] as number;
          const az = bn[i * 3 + 2] as number;
          normal[o] = rx * ax + nx * ay + fx * az;
          normal[o + 1] = ry * ax + ny * ay + fy * az;
          normal[o + 2] = rz * ax + nz * ay + fz * az;
        }
      }
      posAttr.needsUpdate = true;
      norAttr.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
    },
  };
}
