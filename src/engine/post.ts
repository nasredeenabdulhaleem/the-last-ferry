/**
 * The finishing pass. The world is drawn in linear light into a half-float
 * buffer (so dark gradients keep their steps), then:
 *
 *   bloom      a small chain of half-size blurs; lamps glow, they do not flare
 *   drain      colour drains away inside the fog bank (env `uDesaturate`)
 *   tone       exposure and a filmic curve with a soft toe
 *   grade      cool, slightly lifted shadows; warm highlights
 *   vignette   gentle, closing in further inside the fog
 *   encode     to the display's sRGB
 *   dither     triangular noise of about one display step, plus a little grain
 *
 * Anti-aliasing is multisampling of the scene buffer on the tiers that can
 * afford it. There are no history buffers: nothing ghosts when the camera cuts.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  HalfFloatType,
  LinearFilter,
  Mesh,
  NoBlending,
  OrthographicCamera,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type IUniform,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { Quality } from './quality';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** First step down: keeps only what is bright, softly. */
const PREFILTER = /* glsl */ `
uniform sampler2D tSource;
uniform vec2 uTexel;
uniform float uDawn;
varying vec2 vUv;
vec3 tap(vec2 o) {
  vec3 c = min(texture2D(tSource, vUv + o * uTexel).rgb, vec3(24.0));
  float l = max(c.r, max(c.g, c.b));
  // Soft knee: nothing below 0.55, everything above 1.1. At first light the knee moves up past
  // anything a lit surface can reach, so only lamps and windows still glow.
  float k = clamp((l - 0.55 - 0.4 * uDawn) / 0.55, 0.0, 1.0);
  return c * k * k * (3.0 - 2.0 * k);
}
void main() {
  vec3 c = tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0));
  gl_FragColor = vec4(c * 0.25, 1.0);
}
`;

const DOWN = /* glsl */ `
uniform sampler2D tSource;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tSource, vUv).rgb * 4.0;
  c += texture2D(tSource, vUv + vec2(-1.0, -1.0) * uTexel).rgb;
  c += texture2D(tSource, vUv + vec2(1.0, -1.0) * uTexel).rgb;
  c += texture2D(tSource, vUv + vec2(-1.0, 1.0) * uTexel).rgb;
  c += texture2D(tSource, vUv + vec2(1.0, 1.0) * uTexel).rgb;
  gl_FragColor = vec4(c / 8.0, 1.0);
}
`;

/** Tent filter, added onto the level above. */
const UP = /* glsl */ `
uniform sampler2D tSource;
uniform vec2 uTexel;
uniform float uGain;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tSource, vUv + vec2(-2.0, 0.0) * uTexel).rgb;
  c += texture2D(tSource, vUv + vec2(2.0, 0.0) * uTexel).rgb;
  c += texture2D(tSource, vUv + vec2(0.0, -2.0) * uTexel).rgb;
  c += texture2D(tSource, vUv + vec2(0.0, 2.0) * uTexel).rgb;
  c += texture2D(tSource, vUv + vec2(-1.0, 1.0) * uTexel).rgb * 2.0;
  c += texture2D(tSource, vUv + vec2(1.0, 1.0) * uTexel).rgb * 2.0;
  c += texture2D(tSource, vUv + vec2(-1.0, -1.0) * uTexel).rgb * 2.0;
  c += texture2D(tSource, vUv + vec2(1.0, -1.0) * uTexel).rgb * 2.0;
  gl_FragColor = vec4(c / 12.0 * uGain, 1.0);
}
`;

const COMPOSITE = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform float uBloom;
uniform float uExposure;
uniform float uDesaturate;
uniform float uFogDepth;
uniform float uGrain;
uniform float uSeed;
uniform float uFlash;
uniform float uDawn;
uniform vec2 uResolution;
varying vec2 vUv;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 filmic(vec3 x) {
  // A fitted filmic curve: soft toe, long shoulder.
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec3 c = texture2D(tScene, vUv).rgb;
  vec3 bloom = texture2D(tBloom, vUv).rgb;
  // Bloom is added where the picture has room for it: a lit wall or a flight of steps under a lamp
  // keeps its surface instead of going to white.
  float room = 1.0 - 0.75 * smoothstep(0.35, 1.6, max(c.r, max(c.g, c.b)));
  c += bloom * uBloom * room;
  c *= uExposure;
  // A storm's lightning: for an instant the whole lagoon is seen, cold and flat, shadows and all.
  c = c * (1.0 + 0.55 * uFlash) + vec3(0.006, 0.009, 0.016) * uFlash;

  // The fog bank drains colour: everything drifts to a cool grey...
  float drain = max(uDesaturate, 0.3 * smoothstep(0.0, 0.3, uFogDepth) + 0.65 * smoothstep(0.3, 0.95, uFogDepth));
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // ...but a flame stays a flame: what the lantern lights keeps its gold.
  float warm = clamp((c.r - c.b) / max(l, 1e-3), 0.0, 1.0);
  float keep = smoothstep(0.12, 0.55, warm) * smoothstep(0.015, 0.2, l) * 0.9;
  c = mix(c, vec3(l) * vec3(0.92, 1.0, 1.07), drain * (1.0 - keep));

  // The curve works on each channel, which is right for the dark and the middle of the picture
  // but turns a bright orange to yellow as red hits the top first. Bright things keep their own
  // hue instead (lantern gold stays gold, a sodium lamp orange) and only whiten when very bright.
  float peak = max(c.r, max(c.g, c.b));
  vec3 curved = filmic(c);
  float top = filmic(vec3(peak)).r;
  vec3 kept = c * (top / max(peak, 1e-4));
  kept = mix(kept, vec3(top), 0.7 * smoothstep(2.5, 14.0, peak));
  c = mix(curved, kept, 0.85 * smoothstep(0.3, 1.1, peak));

  // Grade: a blue-green floor so blacks are never dead, a touch of warmth at the top.
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  vec3 floorCol = mix(vec3(0.006, 0.016, 0.02), vec3(0.014), uDesaturate);
  c = c * (1.0 - floorCol) + floorCol;
  c *= mix(vec3(0.97, 1.0, 1.03), vec3(1.035, 1.0, 0.955), smoothstep(0.1, 0.8, lum) * (1.0 - uDesaturate));
  // First light: shadows go cool blue, the lit side of things a little rose.
  c *= mix(vec3(1.0), mix(vec3(0.9, 0.99, 1.1), vec3(1.05, 0.99, 0.96), smoothstep(0.12, 0.6, lum)), uDawn);

  // Vignette: gentle, and closing in inside the fog.
  vec2 q = vUv - 0.5;
  q.x *= min(1.0, uResolution.x / uResolution.y);
  float v = dot(q, q);
  c *= 1.0 - (0.5 + 0.55 * uFogDepth) * smoothstep(0.08, 0.75, v);

  // Encode for the display.
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));

  // Dither after encoding: triangular noise one display step wide kills banding.
  vec2 px = gl_FragCoord.xy + uSeed;
  float n = hash12(px) - hash12(px * 1.37 + 71.7);
  c += n / 255.0;
  // A little grain, coarser than the dither, mostly in the shadows.
  float g = hash12(floor(gl_FragCoord.xy * 0.5) + uSeed * 3.1) - 0.5;
  c += g * uGrain * (1.0 - 0.6 * lum);

  gl_FragColor = vec4(c, 1.0);
}
`;

export interface PostUniformSource {
  uExposure: IUniform<number>;
  uDesaturate: IUniform<number>;
  uFogDepth: IUniform<number>;
  /** Optional: with these the pass adds a storm's flash and the first-light grade (the shared env uniforms have them). */
  uLightning?: IUniform<number>;
  uRain?: IUniform<number>;
  uCloud?: IUniform<number>;
  uDawn?: IUniform<number>;
}

export interface Post {
  /** Draw the scene through the whole chain to the screen. */
  render(scene: Scene, camera: Camera, time: number): void;
  /** Match the drawing buffer (real pixels). */
  setSize(width: number, height: number): void;
  /** Bloom strength (1 = default). */
  bloom: number;
  /** Grain strength (1 = default, 0 = off). */
  grain: number;
  dispose(): void;
}

export function createPost(renderer: WebGLRenderer, quality: Quality, shared: PostUniformSource): Post {
  const gl = renderer.getContext();
  const floatOk = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
  const type = floatOk ? HalfFloatType : UnsignedByteType;

  const sceneTarget = new WebGLRenderTarget(4, 4, {
    type,
    format: RGBAFormat,
    samples: quality.msaa,
    depthBuffer: true,
    stencilBuffer: false,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
  });
  sceneTarget.texture.name = 'scene';
  const levels: WebGLRenderTarget[] = [];
  for (let i = 0; i < quality.bloomLevels; i++) {
    const rt = new WebGLRenderTarget(2, 2, {
      type,
      format: RGBAFormat,
      depthBuffer: false,
      stencilBuffer: false,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
    });
    rt.texture.name = `bloom-${i}`;
    levels.push(rt);
  }

  // One big triangle covers the screen.
  const tri = new BufferGeometry();
  tri.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quadScene = new Scene();
  const quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new Mesh(tri);
  quad.frustumCulled = false;
  quadScene.add(quad);

  const pass = (fragmentShader: string, uniforms: Record<string, IUniform>, additive = false): ShaderMaterial =>
    new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader,
      uniforms,
      depthTest: false,
      depthWrite: false,
      blending: additive ? AdditiveBlending : NoBlending,
      transparent: additive,
    });

  const src = { value: null as Texture | null };
  const texel = { value: new Vector2() };
  const prefilter = pass(PREFILTER, { tSource: src, uTexel: texel, uDawn: shared.uDawn ?? { value: 0 } });
  const down = pass(DOWN, { tSource: src, uTexel: texel });
  const upGain = { value: 1 };
  const up = pass(UP, { tSource: src, uTexel: texel, uGain: upGain }, true);
  const compositeUniforms = {
    tScene: { value: sceneTarget.texture as Texture },
    tBloom: { value: (levels[0]?.texture ?? null) as Texture | null },
    uBloom: { value: 0.55 },
    uExposure: shared.uExposure,
    uDesaturate: shared.uDesaturate,
    uFogDepth: shared.uFogDepth,
    uGrain: { value: 0.012 },
    uSeed: { value: 0 },
    uFlash: { value: 0 },
    uDawn: shared.uDawn ?? { value: 0 },
    uResolution: { value: new Vector2(1, 1) },
  };
  const composite = pass(COMPOSITE, compositeUniforms);

  let bloom = 1;
  let grain = 1;

  const draw = (material: ShaderMaterial, target: WebGLRenderTarget | null): void => {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(quadScene, quadCamera);
  };

  return {
    get bloom() {
      return bloom;
    },
    set bloom(v: number) {
      bloom = v;
    },
    get grain() {
      return grain;
    },
    set grain(v: number) {
      grain = v;
    },

    render(scene, camera, time) {
      const autoClear = renderer.autoClear;
      renderer.autoClear = true;
      renderer.setRenderTarget(sceneTarget);
      renderer.render(scene, camera);

      // Bloom: down the chain...
      let from: WebGLRenderTarget = sceneTarget;
      for (let i = 0; i < levels.length; i++) {
        const to = levels[i] as WebGLRenderTarget;
        src.value = from.texture;
        // Sample between the source's texels, so a step down of four still sees every one of them.
        texel.value.set(i === 0 ? 1 / from.width : 0.5 / to.width, i === 0 ? 1 / from.height : 0.5 / to.height);
        draw(i === 0 ? prefilter : down, to);
        from = to;
      }
      // ...and back up, each level added onto the sharper one above it.
      renderer.autoClear = false;
      for (let i = levels.length - 1; i > 0; i--) {
        const small = levels[i] as WebGLRenderTarget;
        const big = levels[i - 1] as WebGLRenderTarget;
        src.value = small.texture;
        texel.value.set(1 / small.width, 1 / small.height);
        upGain.value = 1.15;
        draw(up, big);
      }
      renderer.autoClear = true;

      compositeUniforms.uBloom.value = 0.55 * bloom / Math.max(1, levels.length * 0.45);
      compositeUniforms.uGrain.value = 0.012 * grain;
      // Only a storm's lightning lights the scene; heat lightning stays inside its cloud.
      const st = (v: number, a: number, b: number): number => {
        const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
        return t * t * (3 - 2 * t);
      };
      const storm = st(shared.uRain?.value ?? 0, 0.55, 1) * st(shared.uCloud?.value ?? 0, 0.7, 1);
      compositeUniforms.uFlash.value = Math.min(1.2, shared.uLightning?.value ?? 0) * storm;
      // The noise pattern changes every frame while time runs, and holds still for screenshots.
      compositeUniforms.uSeed.value = Math.floor((time * 60) % 997);
      draw(composite, null);
      renderer.autoClear = autoClear;
    },

    setSize(width, height) {
      const w = Math.max(2, Math.floor(width));
      const h = Math.max(2, Math.floor(height));
      sceneTarget.setSize(w, h);
      compositeUniforms.uResolution.value.set(w, h);
      // The cheap tier starts its bloom at a quarter of the picture: a quarter of the pixels to blur.
      const first = Math.max(1, (quality.bloomDivisor ?? 2) / 2);
      let lw = w / first;
      let lh = h / first;
      for (const rt of levels) {
        lw = Math.max(2, Math.floor(lw / 2));
        lh = Math.max(2, Math.floor(lh / 2));
        rt.setSize(lw, lh);
      }
    },

    dispose() {
      sceneTarget.dispose();
      for (const rt of levels) rt.dispose();
      tri.dispose();
      for (const m of [prefilter, down, up, composite]) m.dispose();
    },
  };
}
