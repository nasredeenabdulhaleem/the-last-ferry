/**
 * A small geometry builder for scenery made in code (town, jetties, props).
 * Everything it makes shares one vertex layout, so a whole shore can be a
 * single draw call with the lit material:
 *
 *   position, normal
 *   aColor  linear rgb
 *   aSurf   x: glow strength (windows and lamps; multiplied by the group's switch)
 *           y: gloss 0..1; add 2 for a thing that floats (it rides the water level and the swell)
 *           z: light group index (see TownState.index), -1 for none
 *           w: when it exists. 0 = always. w > 0: only while its group's switch is at least w.
 *              w < 0: only while the switch is below -w (the thing a state replaces).
 */
import { BufferAttribute, BufferGeometry, Color } from 'three';

type V3 = readonly [number, number, number];

const tmpColor = new Color();

export class MeshBuilder {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly surf: number[] = [];
  private readonly idx: number[] = [];

  private ox = 0;
  private oy = 0;
  private oz = 0;
  private sin = 0;
  private cos = 1;

  private r = 1;
  private g = 1;
  private b = 1;
  private glow = 0;
  private gloss = 0.1;
  private group = -1;
  private when = 0;

  /** Later shapes are placed at this origin, turned about Y. */
  at(x: number, y: number, z: number, rotY = 0): this {
    this.ox = x;
    this.oy = y;
    this.oz = z;
    this.sin = Math.sin(rotY);
    this.cos = Math.cos(rotY);
    return this;
  }

  /** Paint for later shapes. `hex` is sRGB. */
  paint(hex: number, opts: { glow?: number; gloss?: number; group?: number; shade?: number; when?: number; floats?: boolean } = {}): this {
    tmpColor.setHex(hex);
    const k = opts.shade ?? 1;
    this.r = tmpColor.r * k;
    this.g = tmpColor.g * k;
    this.b = tmpColor.b * k;
    this.glow = opts.glow ?? 0;
    this.gloss = (opts.gloss ?? 0.1) + (opts.floats ? 2 : 0);
    this.group = opts.group ?? -1;
    this.when = opts.when ?? 0;
    return this;
  }

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  private world(p: V3): [number, number, number] {
    return [this.ox + p[0] * this.cos + p[2] * this.sin, this.oy + p[1], this.oz - p[0] * this.sin + p[2] * this.cos];
  }

  private push(p: V3, n: V3, shade: number): number {
    const w = this.world(p);
    this.pos.push(w[0], w[1], w[2]);
    this.nor.push(n[0] * this.cos + n[2] * this.sin, n[1], -n[0] * this.sin + n[2] * this.cos);
    this.col.push(this.r * shade, this.g * shade, this.b * shade);
    this.surf.push(this.glow, this.gloss, this.group, this.when);
    return this.pos.length / 3 - 1;
  }

  /** Four corners, counter-clockwise seen from the front. Optional brightness per corner. */
  quad(a: V3, b: V3, c: V3, d: V3, shades: readonly [number, number, number, number] = [1, 1, 1, 1]): this {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = d[0] - a[0];
    const vy = d[1] - a[1];
    const vz = d[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    const n: V3 = [nx, ny, nz];
    const i0 = this.push(a, n, shades[0]);
    const i1 = this.push(b, n, shades[1]);
    const i2 = this.push(c, n, shades[2]);
    const i3 = this.push(d, n, shades[3]);
    this.idx.push(i0, i1, i2, i0, i2, i3);
    return this;
  }

  tri(a: V3, b: V3, c: V3, shade = 1): this {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const n: [number, number, number] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const len = Math.hypot(n[0], n[1], n[2]) || 1;
    n[0] /= len;
    n[1] /= len;
    n[2] /= len;
    const i0 = this.push(a, n, shade);
    const i1 = this.push(b, n, shade);
    const i2 = this.push(c, n, shade);
    this.idx.push(i0, i1, i2);
    return this;
  }

  /**
   * A box centred at (cx, cz) standing on y0, w wide (X), h tall, d deep (Z).
   * Walls are a little darker towards the ground, which grounds them at night.
   */
  box(cx: number, y0: number, cz: number, w: number, h: number, d: number, opts: { bottom?: boolean; top?: boolean; ground?: number } = {}): this {
    const x0 = cx - w / 2;
    const x1 = cx + w / 2;
    const z0 = cz - d / 2;
    const z1 = cz + d / 2;
    const y1 = y0 + h;
    const g = opts.ground ?? 0.72;
    const s: [number, number, number, number] = [g, g, 1, 1];
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], s); // front (+Z)
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], s); // back
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], s); // +X
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], s); // -X
    if (opts.top !== false) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    if (opts.bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    return this;
  }

  /** A ridged roof over a w x d footprint with its eaves at y0. The ridge runs along X. */
  pitchRoof(cx: number, y0: number, cz: number, w: number, d: number, rise: number, overhang = 0.5): this {
    const x0 = cx - w / 2 - overhang;
    const x1 = cx + w / 2 + overhang;
    const z0 = cz - d / 2 - overhang;
    const z1 = cz + d / 2 + overhang;
    const yr = y0 + rise;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, yr, cz], [x0, yr, cz]);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, yr, cz], [x1, yr, cz], [0.8, 0.8, 0.8, 0.8]);
    this.tri([x1 - overhang, y0, z1], [x1 - overhang, y0, z0], [x1 - overhang, yr, cz], 0.85);
    this.tri([x0 + overhang, y0, z0], [x0 + overhang, y0, z1], [x0 + overhang, yr, cz], 0.85);
    return this;
  }

  /** A single-slope roof, high at the back. */
  shedRoof(cx: number, y0: number, cz: number, w: number, d: number, rise: number, overhang = 0.5): this {
    const x0 = cx - w / 2 - overhang;
    const x1 = cx + w / 2 + overhang;
    const z0 = cz - d / 2 - overhang;
    const z1 = cz + d / 2 + overhang;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y0 + rise, z0], [x0, y0 + rise, z0]);
    this.quad([x1, y0 - 0.12, z1], [x0, y0 - 0.12, z1], [x0, y0 + rise - 0.12, z0], [x1, y0 + rise - 0.12, z0], [0.5, 0.5, 0.5, 0.5]);
    return this;
  }

  /** An upright cylinder (or cone, with rTop) with its base at y0. */
  cylinder(cx: number, y0: number, cz: number, radius: number, h: number, sides = 8, rTop = radius, cap = true): this {
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      this.quad(
        [cx + c1 * radius, y0, cz + s1 * radius],
        [cx + c0 * radius, y0, cz + s0 * radius],
        [cx + c0 * rTop, y0 + h, cz + s0 * rTop],
        [cx + c1 * rTop, y0 + h, cz + s1 * rTop],
        [0.7, 0.7, 1, 1],
      );
      if (cap && rTop > 0.01) {
        this.tri([cx, y0 + h, cz], [cx + c1 * rTop, y0 + h, cz + s1 * rTop], [cx + c0 * rTop, y0 + h, cz + s0 * rTop]);
      }
    }
    return this;
  }

  /** A thin beam between two points, square in section. */
  beam(a: V3, b: V3, thick: number): this {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const d: V3 = [dx / len, dy / len, dz / len];
    // Any vector not parallel to d gives a usable side.
    const up: V3 = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let sx = d[1] * up[2] - d[2] * up[1];
    let sy = d[2] * up[0] - d[0] * up[2];
    let sz = d[0] * up[1] - d[1] * up[0];
    const sl = Math.hypot(sx, sy, sz) || 1;
    sx = (sx / sl) * thick * 0.5;
    sy = (sy / sl) * thick * 0.5;
    sz = (sz / sl) * thick * 0.5;
    const tx = (d[1] * sz - d[2] * sy);
    const ty = (d[2] * sx - d[0] * sz);
    const tz = (d[0] * sy - d[1] * sx);
    const corner = (p: V3, i: number, j: number): V3 => [p[0] + sx * i + tx * j, p[1] + sy * i + ty * j, p[2] + sz * i + tz * j];
    const ring: Array<[number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < 4; k++) {
      const [i0, j0] = ring[k] as [number, number];
      const [i1, j1] = ring[(k + 1) % 4] as [number, number];
      this.quad(corner(a, i0, j0), corner(a, i1, j1), corner(b, i1, j1), corner(b, i0, j0));
    }
    return this;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('aColor', new BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute('aSurf', new BufferAttribute(new Float32Array(this.surf), 4));
    const n = this.pos.length / 3;
    g.setIndex(new BufferAttribute(n > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1));
    return g;
  }
}
