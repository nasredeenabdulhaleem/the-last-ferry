/**
 * The ledger's objects in real 3D: public/models/items/<id>.glb, shown in the
 * UI's object viewer (turn, tilt, bring close) or placed in the world.
 *
 * The models lie flat on y = 0, in metres (tools/blender/README.md, "Ledger
 * items"). Here each is stood up to face the eye, lit as if held under the
 * ferry's lantern, and fitted to the stage. Nothing animates: a frame is
 * drawn only when the view, the stage size or the model changes.
 *
 * THE WRITING THAT MUST BE EXACT (decal planes, drawn here on a canvas)
 *
 * `decalText` is the single source of what each decal says.
 *
 *  - banknote `year_decal`: "Lagoon Press · Series C · Printed <year + 1>".
 *    `year` is the story's own year, kept in the save (src/game/year.ts); the
 *    note says the year after (ledger.ink: "Year on the note is next year's.").
 *    It is the only writing here that carries a year.
 *
 *  - Dates. The story names no date, so the two dates show only what their
 *    clues need: a day and a month, no weekday and no year. The calendar:
 *
 *        the evening of night N is the (6 + N)th of October
 *        (night 1 = 7 October ... night 12 = 18 October).
 *
 *    October is the height of the flood season on a delta, and the months
 *    people speak of as past (February, March, June) are then behind it.
 *    No weekday is ever written, so the weekdays people mention cannot be
 *    contradicted whatever year the story is begun in.
 *
 *  - ticket: two tickets pinned together (ledger/n06.ink: "One was stamped
 *    on the night. The other, the night after."). `date_decal_tonight` is the
 *    one Tari tore on night 6: "12 OCT". `date_decal` is H. Sani's own, the
 *    one she "paid with" (night06.ink: "Hers is stamped tomorrow"): "13 OCT".
 *
 *  - wristband `date_decal`: written by Nurse Ese on the day of night 11.
 *    Found on night 10 it is "tomorrow's"; read from night 11 it is "today's"
 *    (ledger/n10.ink). So it reads night 11's date: "17/10".
 *
 *    Ink on paper does not change: the dates are the same whichever night
 *    the object is looked at, and `night` does not alter them. It is accepted
 *    so that callers can pass the game's state straight through.
 */
import {
  AmbientLight,
  BackSide,
  Box3,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  FrontSide,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Texture,
  type WebGLRenderTarget,
} from 'three';
import type { ObjectRenderer } from '../game/ports';
import { extrasOf, loadGlb } from './gltf';

export const ITEM_MODEL_IDS: readonly string[] = [
  'banknote',
  'old_page',
  'burned_key',
  'letter',
  'coins',
  'photos',
  'gate_log',
  'old_ledger',
  'ticket',
  'report',
  'sunny_note',
  'transmitter',
  'watch',
  'recording',
  'cap',
  'wristband',
];

export interface ItemOptions {
  baseUrl: string;
  year: number;
  /** the game's current night 1..12, for dates */
  night?: number;
  reducedMotion?: boolean;
}

interface View {
  yaw: number;
  pitch: number;
  zoom: number;
  panX: number;
  panY: number;
}

// ------------------------------------------------------------------ the words

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] as const;
/** Night 1 is the evening of 7 October. */
const FIRST_NIGHT = { month: 9, day: 7 };
/** The tickets: one torn on night 6, one stamped the night after. The band is dated night 11. */
const TICKET_TONIGHT = 6;
const TICKET_NIGHT = 7;
const BAND_NIGHT = 11;

/** Day and month only: the story has its own calendar and no year in it (any non-leap year will do). */
function dateOfNight(night: number): { day: number; month: number } {
  const d = new Date(Date.UTC(2001, FIRST_NIGHT.month, FIRST_NIGHT.day + (night - 1)));
  return { day: d.getUTCDate(), month: d.getUTCMonth() };
}

const two = (n: number): string => String(n).padStart(2, '0');

/**
 * The text each decal shows. Items without a decal give ''.
 * `year` is the story's year (the ledger's); only the banknote prints one, and it prints the year after.
 * `node` picks a decal on an item that has more than one (the ticket); default: the telling one.
 */
export function decalText(itemId: string, o: Pick<ItemOptions, 'year' | 'night'>, node?: string): string {
  const year = Math.round(Number.isFinite(o.year) ? o.year : new Date().getFullYear());
  if (itemId === 'banknote') return `Lagoon Press · Series C · Printed ${year + 1}`;
  if (itemId === 'ticket') {
    const d = dateOfNight(node === 'date_decal_tonight' ? TICKET_TONIGHT : TICKET_NIGHT);
    return `${two(d.day)} ${MONTHS[d.month] ?? 'OCT'}`;
  }
  if (itemId === 'wristband') {
    const d = dateOfNight(BAND_NIGHT);
    return `${two(d.day)}/${two(d.month + 1)}`;
  }
  return '';
}

// ------------------------------------------------------------------ drawing the decals

/** A small fixed-seed random stream, so a stamp is worn the same way every time. */
function stream(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface Drawn {
  canvas: HTMLCanvasElement;
  /** Height of the telling text as a share of the decal's height (for "can it be read"). */
  textShare: number;
}

const DECAL_W = 1024;

function makeCanvas(aspect: number, width = DECAL_W): { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D; w: number; h: number } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.max(32, Math.round(width / Math.max(0.2, aspect)));
  const g = canvas.getContext('2d');
  if (!g) return null;
  return { canvas, g, w: canvas.width, h: canvas.height };
}

/** Shrink a font until `text` fits in `maxW`. Returns the size used. */
function fitFont(g: CanvasRenderingContext2D, text: string, font: (px: number) => string, px: number, maxW: number): number {
  let size = px;
  for (let i = 0; i < 40; i++) {
    g.font = font(size);
    if (g.measureText(text).width <= maxW) break;
    size *= 0.96;
  }
  return size;
}

/** Small print in the note's dark teal ink: one line of capitals, the year a little heavier. */
function drawNoteImprint(text: string, aspect: number): Drawn | null {
  const c = makeCanvas(aspect, 2048);
  if (!c) return null;
  const { g, w, h } = c;
  const body = text.toUpperCase();
  const sp = body.lastIndexOf(' ');
  const lead = sp > 0 ? body.slice(0, sp + 1) : '';
  const yearStr = sp > 0 ? body.slice(sp + 1) : body;
  const sans = (weight: number) => (px: number) => `${weight} ${px.toFixed(1)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  g.fillStyle = '#14302c';
  g.textBaseline = 'alphabetic';
  // Spaced out as engraved small print is; measured with the spacing on.
  const spaced = g as CanvasRenderingContext2D & { letterSpacing?: string };
  const size = fitFont(g, body + '   ', sans(700), h * 0.8, w * 0.985);
  if ('letterSpacing' in spaced) {
    spaced.letterSpacing = `${(size * 0.09).toFixed(1)}px`;
    for (let i = 0; i < 30 && g.measureText(body).width > w * 0.985; i++) spaced.letterSpacing = `${(size * 0.09 * (1 - (i + 1) / 30)).toFixed(1)}px`;
  }
  const base = h * 0.5 + size * 0.36;
  g.font = sans(500)(size);
  g.globalAlpha = 0.88;
  g.fillText(lead, 0, base);
  const x = g.measureText(lead).width;
  g.font = sans(700)(size);
  g.globalAlpha = 1;
  g.fillText(yearStr, x, base);
  return { canvas: c.canvas, textShare: size / h };
}

/** A rubber stamp in violet ink: boxed, a little crooked, unevenly inked. */
function drawStamp(text: string, aspect: number): Drawn | null {
  const c = makeCanvas(aspect);
  if (!c) return null;
  const { g, w, h } = c;
  const rnd = stream(0x7a11);
  const mono = (px: number): string => `700 ${px.toFixed(1)}px "Courier New", Courier, "Liberation Mono", monospace`;
  g.save();
  g.translate(w / 2, h / 2);
  g.rotate(-0.035);
  const bw = w * 0.9;
  const bh = h * 0.74;
  g.strokeStyle = '#4a2f86';
  g.fillStyle = '#4a2f86';
  g.lineWidth = h * 0.045;
  g.lineJoin = 'round';
  g.strokeRect(-bw / 2, -bh / 2, bw, bh);
  const size = fitFont(g, text, mono, bh * 0.74, bw * 0.9);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // Struck twice, a hair apart: the fat edge of a stamp pressed by hand.
  g.fillText(text, 0, bh * 0.03);
  g.globalAlpha = 0.55;
  g.fillText(text, h * 0.008, bh * 0.03 + h * 0.008);
  g.restore();
  // Where the pad was dry: specks and a faint band rubbed out of the ink.
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 2600; i++) {
    const r = (0.4 + rnd() * rnd() * 3.2) * (h / 300);
    g.globalAlpha = 0.25 + rnd() * 0.6;
    g.beginPath();
    g.arc(rnd() * w, rnd() * h, r, 0, Math.PI * 2);
    g.fill();
  }
  const fade = g.createLinearGradient(0, 0, w, h);
  fade.addColorStop(0, 'rgba(0,0,0,0.05)');
  fade.addColorStop(0.55, 'rgba(0,0,0,0.12)');
  fade.addColorStop(0.8, 'rgba(0,0,0,0.42)');
  fade.addColorStop(1, 'rgba(0,0,0,0.2)');
  g.globalAlpha = 1;
  g.fillStyle = fade;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
  return { canvas: c.canvas, textShare: (size / h) * 0.72 };
}

/** Strokes for a square hand, on a unit box (x right, y down). */
const SQUARE_HAND: Record<string, number[][]> = {
  '0': [[0, 0, 1, 0, 1, 1, 0, 1, 0, 0]],
  '1': [[0.15, 0.28, 0.6, 0, 0.6, 1]],
  '2': [[0, 0, 1, 0, 1, 0.5, 0, 0.5, 0, 1, 1, 1]],
  '3': [[0, 0, 1, 0, 1, 1, 0, 1], [0.25, 0.5, 1, 0.5]],
  '4': [[0.05, 0, 0.05, 0.58, 1, 0.58], [0.78, 0, 0.78, 1]],
  '5': [[1, 0, 0, 0, 0, 0.48, 1, 0.48, 1, 1, 0, 1]],
  '6': [[1, 0, 0, 0, 0, 1, 1, 1, 1, 0.5, 0, 0.5]],
  '7': [[0, 0, 1, 0, 0.42, 1]],
  '8': [[0, 0, 1, 0, 1, 1, 0, 1, 0, 0], [0, 0.5, 1, 0.5]],
  '9': [[1, 0.5, 0, 0.5, 0, 0, 1, 0, 1, 1, 0, 1]],
  '/': [[0.95, -0.12, 0.05, 1.12]],
};

/** A date in ballpoint, in a nurse's square, upright hand. */
function drawHandDate(text: string, aspect: number): Drawn | null {
  const c = makeCanvas(aspect);
  if (!c) return null;
  const { g, w, h } = c;
  const rnd = stream(0xe5e);
  const chars = [...text];
  const ch = h * 0.6; // letter height
  const cw = ch * 0.56;
  const gap = ch * 0.3;
  const total = chars.length * cw + (chars.length - 1) * gap;
  const scale = Math.min(1, (w * 0.92) / total);
  const top = (h - ch * scale) / 2;
  let x = (w - total * scale) / 2;
  g.strokeStyle = '#1b2f6e';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const jit = (): number => (rnd() - 0.5) * ch * 0.07 * scale;
  for (const chr of chars) {
    const strokes = SQUARE_HAND[chr] ?? [];
    const lift = jit() * 0.8;
    for (const s of strokes) {
      // two passes: the line, then a thinner darker one, as a ballpoint leaves
      const pts: [number, number][] = [];
      for (let i = 0; i + 1 < s.length; i += 2) {
        const u = s[i] ?? 0;
        const v = s[i + 1] ?? 0;
        // a slight forward lean
        pts.push([x + (u + (0.5 - v) * 0.1) * cw * scale + jit(), top + lift + v * ch * scale + jit()]);
      }
      for (const [width, alpha] of [
        [ch * 0.105 * scale, 0.82],
        [ch * 0.05 * scale, 0.9],
      ] as const) {
        g.lineWidth = width;
        g.globalAlpha = alpha;
        g.beginPath();
        pts.forEach(([px, py], i) => (i === 0 ? g.moveTo(px, py) : g.lineTo(px, py)));
        g.stroke();
      }
    }
    x += (cw + gap) * scale;
  }
  g.globalAlpha = 1;
  return { canvas: c.canvas, textShare: (ch * scale) / h };
}

/**
 * Which nodes carry writing, and how it is drawn. The first of an item is its
 * telling one: "Look closely" goes there.
 */
interface DecalSpec {
  node: string;
  draw: (text: string, aspect: number) => Drawn | null;
  proud?: boolean;
}
const DECALS: Record<string, DecalSpec[]> = {
  banknote: [{ node: 'year_decal', draw: drawNoteImprint }],
  ticket: [
    { node: 'date_decal', draw: drawStamp },
    { node: 'date_decal_tonight', draw: drawStamp },
  ],
  // The band's plane is a flat chord across a curved band: its middle lies under the paper.
  // `proud` draws the writing over the band, and only from the side it is written on.
  wristband: [{ node: 'date_decal', draw: drawHandDate, proud: true }],
};
/**
 * The one object whose small print has to be found: its story text is not
 * given until the year can be read (ledger.ink, examine_banknote). Every other
 * object is read as soon as it is picked up.
 */
const MUST_BE_FOUND = new Set(['banknote']);

/** The decal's corners in its own space, from its UVs. Canvas (0,0) is the top left. */
interface DecalFrame {
  mesh: Mesh;
  /** local positions of canvas corners: top-left, top-right, bottom-left */
  tl: Vector3;
  tr: Vector3;
  bl: Vector3;
  textShare: number;
}

function cornerFrame(mesh: Mesh): { tl: Vector3; tr: Vector3; bl: Vector3 } | null {
  const pos = mesh.geometry.getAttribute('position');
  const uv = mesh.geometry.getAttribute('uv');
  if (!pos || !uv) return null;
  const find = (u: number, v: number): Vector3 | null => {
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < uv.count; i++) {
      const d = Math.abs(uv.getX(i) - u) + Math.abs(uv.getY(i) - v);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best < 0 || bestD > 0.2 ? null : new Vector3(pos.getX(best), pos.getY(best), pos.getZ(best));
  };
  // glTF UVs have v = 0 at the top of the image; the canvas texture is used unflipped.
  const tl = find(0, 0);
  const tr = find(1, 0);
  const bl = find(0, 1);
  return tl && tr && bl ? { tl, tr, bl } : null;
}

/** Writes every decal of the item. Returns the frame of its telling one. */
function applyDecals(itemId: string, root: Object3D, o: Pick<ItemOptions, 'year' | 'night'>): DecalFrame | null {
  const specs = DECALS[itemId] ?? [];
  // A plane marked as a decal that nothing here writes must not show its blank material.
  const known = new Set(specs.map((s) => s.node));
  root.traverse((n) => {
    if ((n as Mesh).isMesh && !known.has(n.name) && !known.has(n.parent?.name ?? '') && (extrasOf(n).decal === true || extrasOf(n.parent ?? n).decal === true)) n.visible = false;
  });
  let first: DecalFrame | null = null;
  specs.forEach((spec, i) => {
    const frame = applyDecal(itemId, spec, root, o);
    if (i === 0) first = frame;
  });
  return first;
}

function applyDecal(itemId: string, spec: DecalSpec, root: Object3D, o: Pick<ItemOptions, 'year' | 'night'>): DecalFrame | null {
  let mesh: Mesh | null = null;
  root.traverse((n) => {
    if (mesh || !(n as Mesh).isMesh) return;
    // The exporter names the node; the mesh under it may carry the name with a suffix.
    if (n.name === spec.node || (n.parent?.name === spec.node && extrasOf(n.parent).decal === true)) mesh = n as Mesh;
  });
  const found = mesh as Mesh | null;
  if (!found) return null;
  const frame = cornerFrame(found);
  const old = found.material as Material | Material[];
  const hide = (): null => {
    found.visible = false;
    return null;
  };
  if (!frame) return hide();
  const aspect = frame.tl.distanceTo(frame.tr) / Math.max(1e-6, frame.tl.distanceTo(frame.bl));
  const drawn = spec.draw(decalText(itemId, o, spec.node), aspect);
  if (!drawn) return hide();
  const map = new CanvasTexture(drawn.canvas);
  map.colorSpace = SRGBColorSpace;
  map.flipY = false;
  map.anisotropy = 16; // three clamps this to what the GPU offers
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.needsUpdate = true;
  // Ink only: the paper underneath is the model's own, so there is no patch around the words.
  const mat = new MeshStandardMaterial({
    name: 'decal',
    map,
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    roughness: 0.9,
    metalness: 0,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  if (spec.proud) {
    // Which winding is the written side? Compare the mesh's own normal with "along × up the writing".
    const normal = found.geometry.getAttribute('normal');
    const out = frame.tr.clone().sub(frame.tl).cross(frame.tl.clone().sub(frame.bl));
    const agrees = !normal || out.dot(new Vector3(normal.getX(0), normal.getY(0), normal.getZ(0))) >= 0;
    mat.side = agrees ? FrontSide : BackSide;
    mat.depthTest = false;
  }
  for (const m of Array.isArray(old) ? old : [old]) m.dispose();
  found.material = mat;
  found.renderOrder = 2;
  return { mesh: found, ...frame, textShare: drawn.textShare };
}

// ------------------------------------------------------------------ loading

const frames = new WeakMap<Object3D, DecalFrame>();

/** The model alone (decals drawn), for showing an object in the 3D world. Caller disposes with disposeItem. */
export async function loadItem(itemId: string, o: ItemOptions): Promise<Object3D> {
  if (!ITEM_MODEL_IDS.includes(itemId)) throw new Error(`No model for ledger object "${itemId}"`);
  const gltf = await loadGlb(o.baseUrl, `models/items/${itemId}.glb`);
  const root = gltf.scene;
  root.name = `item:${itemId}`;
  root.traverse((n) => {
    const mesh = n as Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const std = m as MeshStandardMaterial;
      // No environment in the world scene must not mean black metal: keep coins and clasps a little rough.
      if (std.isMeshStandardMaterial && std.metalness > 0.7) std.metalness = 0.7;
    }
  });
  const frame = applyDecals(itemId, root, o);
  if (frame) frames.set(root, frame);
  return root;
}

export function disposeItem(root: Object3D): void {
  root.removeFromParent();
  const geos = new Set<BufferGeometry>();
  const mats = new Set<Material>();
  root.traverse((n) => {
    const mesh = n as Mesh;
    if (!mesh.isMesh) return;
    geos.add(mesh.geometry);
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) mats.add(m);
  });
  for (const g of geos) g.dispose();
  for (const m of mats) {
    for (const v of Object.values(m as unknown as Record<string, unknown>)) {
      if (v && typeof v === 'object' && (v as Texture).isTexture) (v as Texture).dispose();
    }
    m.dispose();
  }
  frames.delete(root);
}

// ------------------------------------------------------------------ how each object is held

/**
 * How the object is turned from "lying on the table" to "held up to the eye":
 * `tilt` about the horizontal axis (π/2 = its top face straight at the viewer,
 * 0 = seen from the side as it stands), after a `spin` about its own vertical.
 */
const HELD: Record<string, { tilt: number; spin?: number }> = {
  transmitter: { tilt: 0.5, spin: -0.35 },
  cap: { tilt: 0.45, spin: -0.5 },
  coins: { tilt: 1.05 },
  old_ledger: { tilt: 1.32 },
  // The band stands in its loop; the writing is on the long front, facing the eye.
  wristband: { tilt: 0.16 },
};
const FLAT: { tilt: number; spin?: number } = { tilt: Math.PI / 2 };
/** Dark things (soot, navy cloth, a black steel box) get more of the lamp, so their shape can be read. */
const LIFT: Record<string, number> = { burned_key: 1.5, cap: 1.6, transmitter: 0.9, recording: 0.5, old_ledger: 0.4 };

const FOV = 20;
/** Share of the stage the object may fill at zoom 1, and the most CSS pixels its long side gets. */
const FILL_W = 0.8;
const FILL_H = 0.74;
const LONG_SIDE_PX = 680;
/** The detail counts as readable when its letters are this tall on screen. */
const READABLE_PX = 10;
const ZOOM_MAX = 7;

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

/**
 * What is behind the object in the viewer: the open ledger's page in the pool
 * of the lantern, falling away to the dark of the wheelhouse. Plain CSS on
 * the canvas, so it costs nothing to draw and never moves with the object.
 */
const PAGE_UNDER_THE_LAMP = [
  'radial-gradient(ellipse 62% 70% at 46% 44%, rgba(178, 148, 100, 0.5) 0%, rgba(120, 96, 62, 0.4) 34%, rgba(46, 38, 28, 0.3) 62%, rgba(5, 15, 18, 0) 84%)',
  'repeating-linear-gradient(to bottom, rgba(0, 0, 0, 0) 0, rgba(0, 0, 0, 0) 2.35em, rgba(30, 42, 52, 0.2) 2.35em, rgba(30, 42, 52, 0.2) calc(2.35em + 1px))',
  'radial-gradient(ellipse 70% 78% at 46% 44%, #6b563a 0%, #4a3b28 38%, #1d1811 66%, #050f12 88%)',
].join(', ');

/** A dark room with one lantern in it, for what metal reflects and paper catches from all round. */
function lanternRoom(): { scene: Scene; dispose(): void } {
  const scene = new Scene();
  const ball = new SphereGeometry(1, 24, 12);
  const mats: MeshBasicMaterial[] = [];
  const add = (hex: number, gain: number, r: number, x: number, y: number, z: number, side = false): void => {
    const m = new MeshBasicMaterial({ color: new Color(hex).multiplyScalar(gain), side: side ? BackSide : DoubleSide });
    mats.push(m);
    const mesh = new Mesh(ball, m);
    mesh.scale.setScalar(r);
    mesh.position.set(x, y, z);
    scene.add(mesh);
  };
  add(0x16303c, 1, 30, 0, 0, 0, true); // the night all round
  add(0xffb65c, 16, 3.2, -9, 9, 12); // the lantern, up and to the left of the eye
  add(0xffd9a0, 3, 5, 6, 12, 6); // its glow on the canopy
  add(0x6f9fc0, 2.2, 6, 14, -2, 4); // moonlit water, low to the right
  return {
    scene,
    dispose() {
      ball.dispose();
      for (const m of mats) m.dispose();
    },
  };
}

/** The hand, the eye and the lantern: everything but the object and the canvas. */
interface Rig {
  scene: Scene;
  camera: PerspectiveCamera;
  /** the hand: pan, yaw, pitch */
  pivot: Group;
  /** how the object sits in the hand */
  pose: Group;
  /** more lamp from beside the eye, for dark objects (LIFT) */
  lift: DirectionalLight;
}

function makeRig(): Rig {
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.01, 10);
  const pivot = new Group();
  const pose = new Group();
  pivot.rotation.order = 'XYZ';
  pivot.add(pose);
  scene.add(pivot);
  // One warm lamp up and to the left, the night's blue from low on the right, a touch of rim.
  const key = new DirectionalLight(0xffc98c, 1.9);
  key.position.set(-0.55, 0.75, 1.5);
  const fill = new DirectionalLight(0x86a9c9, 0.5);
  fill.position.set(1.2, -0.5, 0.7);
  const rim = new DirectionalLight(0xffc98a, 0.5);
  rim.position.set(0.4, 1.0, -1.2);
  const lift = new DirectionalLight(0xffdcb0, 0);
  lift.position.set(-0.2, 0.35, 1.6);
  scene.add(key, fill, rim, lift, new AmbientLight(0x9aa6ad, 0.8));
  return { scene, camera, pivot, pose, lift };
}

function lightRig(rig: Rig, renderer: WebGLRenderer): WebGLRenderTarget {
  const pmrem = new PMREMGenerator(renderer);
  const room = lanternRoom();
  const target = pmrem.fromScene(room.scene, 0.03, 0.1, 100);
  room.dispose();
  pmrem.dispose();
  rig.scene.environment = target.texture;
  rig.scene.environmentIntensity = 0.55;
  return target;
}

/** Half the object's width and height as held (metres), and the radius of the ball it turns in. */
interface Seat {
  halfW: number;
  halfH: number;
  radius: number;
}

/** Put a loaded model in the hand, turning about its own middle. */
function seat(rig: Rig, itemId: string, root: Object3D): Seat {
  const { pivot, pose } = rig;
  const held = HELD[itemId] ?? FLAT;
  const spun = new Group();
  spun.rotation.y = held.spin ?? 0;
  spun.add(root);
  pose.rotation.x = held.tilt;
  pose.add(spun);
  pose.position.set(0, 0, 0);
  pivot.position.set(0, 0, 0);
  pivot.rotation.set(0, 0, 0);
  pivot.updateMatrixWorld(true);
  const box = new Box3().setFromObject(pose, true);
  const mid = box.getCenter(new Vector3());
  const size = box.getSize(new Vector3());
  pose.position.sub(mid);
  for (const m of metalOf(root)) m.envMapIntensity = 1.5;
  rig.lift.intensity = LIFT[itemId] ?? 0;
  return { halfW: Math.max(1e-4, size.x / 2), halfH: Math.max(1e-4, size.y / 2), radius: Math.max(1e-3, size.length() / 2) };
}

/** CSS pixels per metre at the object's middle, at zoom 1. */
function pxPerMetre(s: Seat, w: number, h: number, fillW = FILL_W, fillH = FILL_H, longSide = LONG_SIDE_PX): number {
  const fit = Math.min((w * fillW) / (2 * s.halfW), (h * fillH) / (2 * s.halfH));
  return Math.max(1, Math.min(fit, longSide / (2 * Math.max(s.halfW, s.halfH))));
}

/** Put the hand and the eye where the view says. No drawing. `ppm`: pixels per metre at zoom 1. */
function placeRig(rig: Rig, s: Seat, view: View, width: number, height: number, ppm: number): void {
  const { camera, pivot, scene } = rig;
  const dist = s.radius * 9;
  camera.aspect = width / height;
  camera.position.set(0, 0, dist);
  camera.near = Math.max(dist * 0.02, dist - s.radius * 3.2);
  camera.far = dist + s.radius * 3.2;
  // Zoom is real closeness: the picture is drawn again at that size, never a stretched one.
  const atOne = height / (2 * dist * Math.tan((FOV * Math.PI) / 360));
  camera.zoom = (ppm * clamp(view.zoom, 0.05, 40)) / atOne;
  camera.updateProjectionMatrix();
  // Pan 1 brings the right (bottom) edge under the eye.
  pivot.position.set(-view.panX * s.halfW, view.panY * s.halfH, 0);
  pivot.rotation.set(-view.pitch, view.yaw, 0);
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
}

/** A renderer for the viewer, or null if there is no model for this id. */
export function createItemRenderer(
  itemId: string,
  o: ItemOptions,
): (ObjectRenderer & { detailView?(host: HTMLElement): { yaw: number; pitch: number; zoom: number; panX: number; panY: number } }) | null {
  if (!ITEM_MODEL_IDS.includes(itemId)) return null;

  let host: HTMLElement | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let renderer: WebGLRenderer | null = null;
  let envTarget: WebGLRenderTarget | null = null;
  let observer: ResizeObserver | null = null;
  let item: Object3D | null = null;
  let frame: DecalFrame | null = null;
  let disposed = false;
  let raf = 0;
  let drawnOnce = false;
  let view: View = { yaw: 0, pitch: 0, zoom: 1, panX: 0, panY: 0 };
  let width = 0;
  let height = 0;
  let held: Seat = { halfW: 0.05, halfH: 0.05, radius: 0.1 };

  const rig = makeRig();
  const { scene, camera } = rig;

  const place = (): void => {
    if (width <= 0 || height <= 0) return;
    placeRig(rig, held, view, width, height, pxPerMetre(held, width, height));
  };

  const draw = (): void => {
    raf = 0;
    if (disposed || !renderer || !item || width <= 0 || height <= 0) return;
    place();
    renderer.render(scene, camera);
    if (!drawnOnce && canvas) {
      drawnOnce = true;
      canvas.dataset.ready = '1';
      canvas.style.opacity = '1';
    }
  };
  const ask = (): void => {
    if (disposed || raf || !item) return;
    raf = requestAnimationFrame(draw);
  };

  const resize = (): void => {
    if (disposed || !host || !renderer) return;
    const w = Math.floor(host.clientWidth);
    const h = Math.floor(host.clientHeight);
    if (w === width && h === height) return;
    width = w;
    height = h;
    if (w <= 0 || h <= 0) return;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(w, h, false);
    // Setting the size clears the canvas: draw now, before the browser paints.
    if (raf) cancelAnimationFrame(raf);
    draw();
  };

  /** The decal's corners in the world, as the view now stands. */
  const decalWorld = (): { tl: Vector3; tr: Vector3; bl: Vector3; br: Vector3; mid: Vector3 } | null => {
    if (!frame) return null;
    const m = frame.mesh.matrixWorld;
    const tl = frame.tl.clone().applyMatrix4(m);
    const tr = frame.tr.clone().applyMatrix4(m);
    const bl = frame.bl.clone().applyMatrix4(m);
    const br = tr.clone().add(bl).sub(tl);
    return { tl, tr, bl, br, mid: tl.clone().add(br).multiplyScalar(0.5) };
  };

  /** Can the telling small print be read as the object is now held? */
  const detailVisible = (): boolean => {
    if (disposed || !item || !frame || width <= 0 || height <= 0) return false;
    place();
    const d = decalWorld();
    if (!d) return false;
    // Facing the eye: along the writing × up the writing points out of the page.
    const along = d.tr.clone().sub(d.tl);
    const up = d.tl.clone().sub(d.bl);
    const out = along.clone().cross(up).normalize();
    const toEye = camera.position.clone().sub(d.mid).normalize();
    if (out.dot(toEye) < 0.75) return false;
    const px = (p: Vector3): { x: number; y: number } => {
      const n = p.clone().project(camera);
      return { x: (n.x * 0.5 + 0.5) * width, y: (0.5 - n.y * 0.5) * height };
    };
    const pts = [d.tl, d.tr, d.bl, d.br].map(px);
    // The line may run off the stage; the end of it, where the year is, may not.
    const [a, b, c, e] = pts;
    if (!a || !b || !c || !e) return false;
    const inside = (p: { x: number; y: number }): boolean => p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height;
    const at = (p: { x: number; y: number }, q: { x: number; y: number }, t: number): { x: number; y: number } => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    if (![b, e, at(a, b, 0.72), at(c, e, 0.72)].every(inside)) return false;
    const tall = Math.hypot(c.x - a.x, c.y - a.y) * frame.textShare;
    return tall >= READABLE_PX - 0.5;
  };

  return {
    mount(el) {
      if (disposed || host) return;
      host = el;
      try {
        canvas = document.createElement('canvas');
        canvas.className = 'lf-item-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        Object.assign(canvas.style, {
          position: 'absolute',
          left: '0',
          top: '0',
          width: '100%',
          height: '100%',
          display: 'block',
          pointerEvents: 'none',
          opacity: '0',
          background: PAGE_UNDER_THE_LAMP,
          transition: o.reducedMotion ? 'none' : 'opacity 240ms ease-out',
        });
        renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' });
        renderer.setClearColor(0x000000, 0);
        renderer.outputColorSpace = SRGBColorSpace;
        envTarget = lightRig(rig, renderer);
        canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
        canvas.addEventListener('webglcontextrestored', ask);
        el.append(canvas);
        if (typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(resize);
          observer.observe(el);
        }
        resize();
      } catch (err) {
        console.warn(`[items] cannot draw "${itemId}" in 3D:`, err);
        canvas?.remove();
        canvas = null;
        renderer = null;
        return;
      }
      loadItem(itemId, o).then(
        (root) => {
          if (disposed || !renderer) {
            disposeItem(root);
            return;
          }
          item = root;
          frame = frames.get(root) ?? null;
          held = seat(rig, itemId, root);
          width = -1; // measure again and draw
          resize();
        },
        (err: unknown) => {
          if (!disposed) console.warn(`[items] could not load the model of "${itemId}":`, err);
        },
      );
    },

    setView(v) {
      view = { yaw: v.yaw, pitch: v.pitch, zoom: v.zoom, panX: v.panX, panY: v.panY };
      ask();
    },

    ...(DECALS[itemId]
      ? {
          ...(MUST_BE_FOUND.has(itemId) ? { detailVisible } : {}),
          detailView(el: HTMLElement): View {
            const w = el.clientWidth || width;
            const h = el.clientHeight || height;
            if (!item || !frame || w <= 0 || h <= 0) return { yaw: 0, pitch: 0, zoom: 3, panX: 0, panY: 0 };
            // Measure with the object held square to the eye.
            const keep = view;
            const [w0, h0] = [width, height];
            width = w;
            height = h;
            view = { yaw: 0, pitch: 0, zoom: 1, panX: 0, panY: 0 };
            place();
            const d = decalWorld();
            view = keep;
            width = w0;
            height = h0;
            place();
            if (!d) return { yaw: 0, pitch: 0, zoom: 3, panX: 0, panY: 0 };
            const ppm = pxPerMetre(held, w, h);
            const letters = d.tl.distanceTo(d.bl) * frame.textShare * ppm; // px tall at zoom 1
            const long = d.tl.distanceTo(d.tr) * ppm; // px wide at zoom 1
            // Large enough to read with ease; if the stage is narrow the start of the line may run off it.
            let zoom = clamp(15 / Math.max(0.1, letters), 1.6, ZOOM_MAX);
            const need = Math.min(ZOOM_MAX, (READABLE_PX + 1.5) / Math.max(0.1, letters));
            zoom = Math.max(Math.min(zoom, (w * 0.9) / Math.max(1, long)), need);
            // Bring the end of the line (where the telling word is) to the middle when it cannot all fit.
            const fits = long * zoom <= w * 0.92;
            const aim = fits ? d.mid : d.tr.clone().add(d.br).multiplyScalar(0.5).lerp(d.mid, Math.min(1, (w * 0.8) / Math.max(1, long * zoom)));
            return {
              yaw: 0,
              pitch: 0,
              zoom,
              panX: clamp(aim.x / held.halfW, -1, 1),
              panY: clamp(-aim.y / held.halfH, -1, 1),
            };
          },
        }
      : {}),

    dispose() {
      if (disposed) return;
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      observer?.disconnect();
      observer = null;
      if (item) disposeItem(item);
      item = null;
      frame = null;
      scene.environment = null;
      envTarget?.dispose();
      envTarget = null;
      if (renderer) {
        renderer.renderLists.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
      }
      renderer = null;
      canvas?.removeEventListener('webglcontextrestored', ask);
      canvas?.remove();
      canvas = null;
      host = null;
    },
  };
}

function metalOf(root: Object3D): MeshStandardMaterial[] {
  const out = new Set<MeshStandardMaterial>();
  root.traverse((n) => {
    const mesh = n as Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const std = m as MeshStandardMaterial;
      if (std.isMeshStandardMaterial && std.metalness > 0.5) out.add(std);
    }
  });
  return [...out];
}

// ------------------------------------------------------------------ small pictures for the objects page

/** Pixels of a thumbnail (drawn at twice the size it is shown at). */
const THUMB_W = 260;
const THUMB_H = 156;
/** How an object is turned for its small picture: a little, so it has a side. */
const THUMB_VIEW: View = { yaw: -0.22, pitch: 0.14, zoom: 1, panX: 0, panY: 0 };

const thumbs = new Map<string, Promise<string | null>>();
/** One small renderer shared by every thumbnail; made when first needed, let go when the queue is empty. */
let thumbShop: { renderer: WebGLRenderer; rig: Rig; env: WebGLRenderTarget } | null = null;
let thumbQueue: Promise<unknown> = Promise.resolve();
let thumbsWaiting = 0;

function closeThumbShop(): void {
  const shop = thumbShop;
  thumbShop = null;
  if (!shop) return;
  shop.rig.scene.environment = null;
  shop.env.dispose();
  shop.renderer.renderLists.dispose();
  shop.renderer.dispose();
  shop.renderer.forceContextLoss();
}

async function drawThumb(itemId: string, o: ItemOptions): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  let root: Object3D | null = null;
  let spun: Object3D | null = null;
  try {
    root = await loadItem(itemId, o);
    if (!thumbShop) {
      const canvas = document.createElement('canvas');
      canvas.width = THUMB_W;
      canvas.height = THUMB_H;
      const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
      renderer.setPixelRatio(1);
      renderer.setSize(THUMB_W, THUMB_H, false);
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = SRGBColorSpace;
      const rig = makeRig();
      thumbShop = { renderer, rig, env: lightRig(rig, renderer) };
    }
    const { renderer, rig } = thumbShop;
    const held = seat(rig, itemId, root);
    spun = root.parent;
    placeRig(rig, held, THUMB_VIEW, THUMB_W, THUMB_H, pxPerMetre(held, THUMB_W, THUMB_H, 0.86, 0.84, THUMB_W));
    renderer.clear();
    renderer.render(rig.scene, rig.camera);
    return renderer.domElement.toDataURL('image/png');
  } catch (err) {
    console.warn(`[items] no small picture of "${itemId}":`, err);
    return null;
  } finally {
    if (root) disposeItem(root);
    spun?.removeFromParent();
  }
}

/**
 * A small still picture of the object (a PNG data URL with a clear
 * background), for the ledger's objects page. Drawn once per object and
 * writing, then kept; the renderer that draws them is disposed as soon as
 * nothing is waiting. null when the object cannot be drawn here.
 */
export function itemThumbnail(itemId: string, o: ItemOptions): Promise<string | null> {
  if (!ITEM_MODEL_IDS.includes(itemId)) return Promise.resolve(null);
  const texts = (DECALS[itemId] ?? []).map((d) => decalText(itemId, o, d.node)).join('|');
  const key = `${itemId}|${texts}`;
  const have = thumbs.get(key);
  if (have) return have;
  thumbsWaiting++;
  const made = thumbQueue.then(() => drawThumb(itemId, o));
  thumbQueue = made.then(() => {
    if (--thumbsWaiting <= 0) closeThumbShop();
  });
  // A failure is not kept: the next opening of the page tries again.
  void made.then((url) => {
    if (url === null) thumbs.delete(key);
  });
  thumbs.set(key, made);
  return made;
}
