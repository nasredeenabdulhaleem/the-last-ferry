/**
 * The ferry's wake.
 *
 * The path the bow actually took is kept as a trail of samples. Every frame
 * they are drawn, from straight above, as one ribbon into a small texture
 * that travels with the ferry (one extra draw call). The ribbon's shader lays
 * down, across the wake and along it:
 *
 *   r  foam: born white at the stem and under the stern, peeling away as the
 *      two arms of the V, thinning with age
 *   g  churn: the propeller's wash directly astern
 *   b  height: short feathered wavelets riding the arms (the Kelvin pattern)
 *      and the long slow crests between them
 *
 * The water shader (water.ts) reads that texture: it breaks the foam into
 * lace, lights it (warm by the lantern, cool by the moon further back) and
 * bends its reflections with the height. So the wake is part of the water:
 * it follows turns, fogs with everything else, has no edges and cannot float
 * above the swell.
 */
import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  Camera,
  Color,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  HalfFloatType,
  LinearFilter,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector4,
  WebGLRenderTarget,
  type IUniform,
  type Object3D,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { BOAT, type BoatState } from './boat';

const ROWS = 160;
const ACROSS = [-1, -0.8, -0.55, -0.3, -0.12, 0, 0.12, 0.3, 0.55, 0.8, 1] as const;
/** Seconds a patch of water remembers the ferry. */
const LIFE = 26;
/** Bow on the waterline and stern, measured from the boat's origin towards the bow. */
const BOW = 3.3;
const STERN = -5.5;
/** The square of water the trail texture covers (metres) and its resolution. */
const TRAIL_METRES = 132;
const TRAIL_PIXELS = 384;
/** The ferry sits this far ahead of the texture's middle: the wake is all astern. */
const TRAIL_LEAD = 46;

/** What the water shader needs to read the trail. Spread into its uniforms. */
export const wakeUniforms = {
  uTrail: { value: null as Texture | null },
  /** Centre x, centre z, 1 / size in metres, one texel in uv. */
  uTrailRect: { value: new Vector4(0, 0, 1 / TRAIL_METRES, 1 / TRAIL_PIXELS) },
  /** 0 while there is no wake to read. */
  uTrailOn: { value: 0 },
} satisfies Record<string, IUniform>;

export const WAKE_GLSL = /* glsl */ `
uniform sampler2D uTrail;
uniform vec4 uTrailRect;
uniform float uTrailOn;
/* r foam, g churn, b height (0.5 = level), a = how much to trust it (fades at the texture's edge). */
vec4 wakeAt(vec2 p) {
  vec2 uv = (p - uTrailRect.xy) * uTrailRect.z + 0.5;
  vec2 q = abs(uv - 0.5);
  float inside = uTrailOn * (1.0 - smoothstep(0.42, 0.495, max(q.x, q.y)));
  if (inside <= 0.0) return vec4(0.0, 0.0, 0.5, 0.0);
  vec3 t = texture2D(uTrail, uv).rgb;
  return vec4(t.rg * inside, mix(0.5, t.b, inside), inside);
}
/* Slope of the wake's wavelets (dh/dx, dh/dz), for height in metres = amp * (b - 0.5) * 2. */
vec2 wakeSlope(vec2 p, float here, float amp) {
  vec2 uv = (p - uTrailRect.xy) * uTrailRect.z + 0.5;
  float e = uTrailRect.w;
  float hx = texture2D(uTrail, uv + vec2(e, 0.0)).b;
  float hz = texture2D(uTrail, uv + vec2(0.0, e)).b;
  return vec2(hx - here, hz - here) * (2.0 * amp * uTrailRect.z / e);
}
`;

let drawTrail: ((renderer: WebGLRenderer) => void) | null = null;

/** Draw the trail texture for this frame. The water calls it just before it is drawn itself. */
export function renderWakeTrail(renderer: WebGLRenderer): void {
  drawTrail?.(renderer);
}

const vertexShader = /* glsl */ `
attribute vec4 aData; // metres astern of the bow along the path, metres off the path (+ to port), speed 0..1, across -1..1
attribute float aAge;
uniform vec4 uRect;   // centre x, centre z, 2 / size
varying vec4 vData;
varying float vAge;
void main() {
  vData = aData;
  vAge = aAge;
  gl_Position = vec4((position.xz - uRect.xy) * uRect.z, 0.0, 1.0);
}
`;

const fragmentShader = /* glsl */ `
uniform float uDelay; // seconds between the bow and the stern passing a point
varying vec4 vData;
varying float vAge;

float bell(float x, float width) {
  float q = x / width;
  return exp(-q * q);
}

void main() {
  float d = vData.x;
  float ax = abs(vData.y);
  float sp = smoothstep(0.03, 0.5, vData.z);
  float age = vAge;
  float dS = d - ${(BOW - STERN).toFixed(2)};
  float ageS = max(age - uDelay, 0.0);
  float astern = smoothstep(-0.5, 0.9, dS);

  // The bow wave: it climbs the stem, runs down the side of the hull, then leaves at the V's angle.
  float c1 = 1.65 * (1.0 - exp(-d / 2.2)) + 0.27 * d;
  float w1 = 0.26 + 0.075 * d;
  float arm1 = bell(ax - c1, w1);
  float foam1 = arm1 * (0.55 * exp(-age / 7.5) + 0.45 * exp(-age / 2.2));

  // The quarter wave: a second, shorter-lived pair from the stern.
  float c2 = 1.35 + 0.24 * max(dS, 0.0);
  float w2 = 0.3 + 0.07 * max(dS, 0.0);
  float arm2 = bell(ax - c2, w2) * astern;
  float foam2 = arm2 * exp(-ageS / 3.6) * 0.55;

  // The propeller's wash: dense and white at the transom, spreading and thinning into patches.
  float ww = 0.7 + 0.52 * sqrt(max(dS, 0.0));
  float core = (1.0 - smoothstep(ww * 0.25, ww * 1.35, ax)) * astern;
  float wash = core * (0.17 * exp(-ageS / 9.0) + 0.66 * exp(-ageS / 1.7));
  // The wash's edges keep a thread of foam after its middle has cleared.
  wash += bell(ax - ww, 0.3 + 0.05 * ww) * astern * 0.3 * exp(-ageS / 9.0);

  float foam = clamp(foam1 + foam2 + wash, 0.0, 1.0);
  float churn = clamp(core * exp(-ageS / 6.0) + (arm1 + arm2) * 0.3 * exp(-age / 5.0), 0.0, 1.0);

  // Feathers: short crests lying en echelon along each arm, steeper than the arm itself.
  float feather = cos((0.57 * ax - 0.82 * d) * ${(6.2832 / 2.7).toFixed(4)});
  float env1 = bell(ax - c1, w1 * 2.1 + 0.45) * exp(-age / 9.0);
  float env2 = bell(ax - c2, w2 * 2.1 + 0.45) * exp(-ageS / 7.0) * astern * 0.7;
  // Between the arms, long slow crests square to the track.
  float cross = cos((dS + 0.012 * ax * ax) * ${(6.2832 / 6.5).toFixed(4)});
  float envT = (1.0 - smoothstep(c2 * 0.45, c2, ax)) * smoothstep(0.0, 3.0, dS) * exp(-ageS / 10.0) * 0.32;
  float h = clamp((feather * (env1 + env2) + cross * envT) * sp, -1.0, 1.0);

  float cover = (1.0 - smoothstep(0.8, 1.0, abs(vData.w))) * (1.0 - smoothstep(${(LIFE * 0.7).toFixed(1)}, ${LIFE.toFixed(1)}, age));
  // "Over" blending with alpha = cover: newer water replaces older where the track crosses itself.
  gl_FragColor = vec4(foam * sp * cover, churn * sp * cover, (0.5 + 0.5 * h) * cover, cover);
}
`;

export interface Wake {
  /** A place-holder in the scene graph; the wake itself is drawn by the water. */
  readonly mesh: Object3D;
  /** Record where the bow is and rebuild the ribbon. Call every frame after the boat has moved. */
  update(state: Readonly<BoatState>, time: number): void;
  /** Lay down the wake the boat would have left getting here (for scenes that start mid-crossing). */
  prefill(state: Readonly<BoatState>, turnRate: number, time: number): void;
  dispose(): void;
}

interface Sample {
  x: number;
  z: number;
  heading: number;
  t: number;
  speed: number;
}

export function createWake(): Wake {
  const cols = ACROSS.length;
  const position = new Float32Array(ROWS * cols * 3);
  const data = new Float32Array(ROWS * cols * 4);
  const ages = new Float32Array(ROWS * cols);
  // Oldest rows first in the index, so newer water is drawn over older.
  const perRow = (cols - 1) * 6;
  const index = new Uint16Array((ROWS - 1) * perRow);
  let w = 0;
  for (let r = ROWS - 2; r >= 0; r--) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + cols;
      index[w++] = a;
      index[w++] = b;
      index[w++] = a + 1;
      index[w++] = a + 1;
      index[w++] = b;
      index[w++] = b + 1;
    }
  }
  const geometry = new BufferGeometry();
  const posAttr = new BufferAttribute(position, 3).setUsage(DynamicDrawUsage);
  const dataAttr = new BufferAttribute(data, 4).setUsage(DynamicDrawUsage);
  const ageAttr = new BufferAttribute(ages, 1).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('aData', dataAttr);
  geometry.setAttribute('aAge', ageAttr);
  geometry.setIndex(new BufferAttribute(index, 1));

  const own = { uDelay: { value: 2 }, uRect: { value: new Vector4(0, 0, 2 / TRAIL_METRES, 0) } };
  const material = new ShaderMaterial({
    name: 'wake-trail',
    uniforms: own,
    vertexShader,
    fragmentShader,
    side: DoubleSide,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });
  const ribbon = new Mesh(geometry, material);
  ribbon.name = 'wake-ribbon';
  ribbon.frustumCulled = false;
  const trailScene = new Scene();
  trailScene.add(ribbon);
  const trailCamera = new Camera();
  let target: WebGLRenderTarget | null = null;
  let rows = 0;
  const clearTo = new Color(0, 0, 0.5);
  const savedClear = new Color();

  const holder = new Group();
  holder.name = 'wake';

  /** Newest first. */
  const samples: Sample[] = [];

  const bowOf = (s: Readonly<BoatState>): Sample => ({
    x: s.x + Math.sin(s.heading) * BOW,
    z: s.z + Math.cos(s.heading) * BOW,
    heading: s.heading,
    t: 0,
    speed: Math.max(0, s.speed) / BOAT.maxSpeed,
  });

  const rebuild = (state: Readonly<BoatState>, time: number): void => {
    const head = bowOf(state);
    head.t = time;
    own.uDelay.value = (BOW - STERN) / Math.max(0.4, Math.abs(state.speed));

    // The texture travels with the ferry, snapped to whole texels so the foam does not swim.
    const texel = TRAIL_METRES / TRAIL_PIXELS;
    const cx = Math.round((state.x - Math.sin(state.heading) * TRAIL_LEAD) / texel) * texel;
    const cz = Math.round((state.z - Math.cos(state.heading) * TRAIL_LEAD) / texel) * texel;
    own.uRect.value.set(cx, cz, 2 / TRAIL_METRES, 0);
    wakeUniforms.uTrailRect.value.set(cx, cz, 1 / TRAIL_METRES, 1 / TRAIL_PIXELS);

    const list: Sample[] = [head, ...samples];
    const n = Math.min(ROWS, list.length);
    let along = 0;
    for (let row = 0; row < n; row++) {
      const s = list[row] as Sample;
      const newer = list[Math.max(0, row - 1)] as Sample;
      const older = list[Math.min(n - 1, row + 1)] as Sample;
      if (row > 0) along += Math.hypot(s.x - newer.x, s.z - newer.z);
      // How tightly the track bends here: the ribbon must not fold over on the inside of a turn.
      const run = Math.hypot(newer.x - older.x, newer.z - older.z);
      const bend = run > 0.05 ? (newer.heading - older.heading) / run : 0;
      const limit = Math.abs(bend) > 1e-4 ? 0.8 / Math.abs(bend) : Infinity;
      const age = Math.max(0, time - s.t);
      const half = Math.min(31, 2.6 + 0.42 * along);
      const px = Math.cos(s.heading);
      const pz = -Math.sin(s.heading);
      for (let c = 0; c < cols; c++) {
        const u = ACROSS[c] as number;
        // Heading grows turning to port, so port is the inside of the turn when bend > 0.
        const insideOfTurn = u * bend > 0;
        const off = u * (insideOfTurn ? Math.min(half, limit) : half);
        const i = row * cols + c;
        position[i * 3] = s.x + px * off;
        position[i * 3 + 1] = 0;
        position[i * 3 + 2] = s.z + pz * off;
        data[i * 4] = along;
        data[i * 4 + 1] = off;
        data[i * 4 + 2] = s.speed;
        data[i * 4 + 3] = u;
        ages[i] = age;
      }
    }
    rows = n;
    posAttr.needsUpdate = true;
    dataAttr.needsUpdate = true;
    ageAttr.needsUpdate = true;
    const quads = Math.max(0, n - 1);
    geometry.setDrawRange((ROWS - 1 - quads) * perRow, quads * perRow);
    wakeUniforms.uTrailOn.value = n > 1 ? 1 : 0;
  };

  const draw = (renderer: WebGLRenderer): void => {
    if (rows < 2) return;
    if (!target) {
      const half = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
      target = new WebGLRenderTarget(TRAIL_PIXELS, TRAIL_PIXELS, {
        type: half ? HalfFloatType : UnsignedByteType,
        format: RGBAFormat,
        depthBuffer: false,
        stencilBuffer: false,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        generateMipmaps: false,
      });
      target.texture.name = 'wake-trail';
      wakeUniforms.uTrail.value = target.texture;
    }
    const prevTarget = renderer.getRenderTarget();
    const prevFace = renderer.getActiveCubeFace();
    const prevMip = renderer.getActiveMipmapLevel();
    const prevAuto = renderer.autoClear;
    const prevAlpha = renderer.getClearAlpha();
    renderer.getClearColor(savedClear);
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.setClearColor(clearTo, 0);
    renderer.clear(true, false, false);
    renderer.render(trailScene, trailCamera);
    renderer.setClearColor(savedClear, prevAlpha);
    renderer.autoClear = prevAuto;
    renderer.setRenderTarget(prevTarget, prevFace, prevMip);
  };
  drawTrail = draw;

  return {
    mesh: holder,
    update(state, time) {
      const head = bowOf(state);
      const last = samples[0];
      const moved = last ? Math.hypot(head.x - last.x, head.z - last.z) : Infinity;
      if (state.speed > 0.12 && moved > 0.85) {
        head.t = time;
        samples.unshift(head);
      }
      while (samples.length > 0 && (time - (samples[samples.length - 1] as Sample).t > LIFE || samples.length > ROWS - 1)) samples.pop();
      // Time ran backwards (a tool jumped): drop anything from the future.
      while (samples.length > 0 && (samples[0] as Sample).t > time + 0.001) samples.shift();
      rebuild(state, time);
    },
    prefill(state, turnRate, time) {
      samples.length = 0;
      const speed = state.speed;
      if (speed > 0.3) {
        const ghost = { ...state };
        const step = 0.9 / speed;
        for (let k = 1; k < ROWS - 1 && k * step < LIFE; k++) {
          ghost.heading -= turnRate * step;
          ghost.x -= Math.sin(ghost.heading) * speed * step;
          ghost.z -= Math.cos(ghost.heading) * speed * step;
          const s = bowOf(ghost);
          s.t = time - k * step;
          samples.push(s);
        }
      }
      rebuild(state, time);
    },
    dispose() {
      if (drawTrail === draw) drawTrail = null;
      geometry.dispose();
      material.dispose();
      target?.dispose();
      target = null;
      wakeUniforms.uTrail.value = null;
      wakeUniforms.uTrailOn.value = 0;
    },
  };
}
