/**
 * The one material for solid things: the ferry, the town, the jetties and the
 * props. Colour comes from vertices, light from the shared env (sky fill,
 * moon, the lantern, lightning) plus the four lamps nearest the camera, and
 * the air from `airFog`. Windows and lamp glass glow by a per-vertex amount
 * multiplied by their building's switch, so the story can put a light out
 * without touching geometry.
 *
 * It also draws the water line: surfaces go dark and glossy where they are
 * wet and get a thin line of foam where the swell meets them. That is how the
 * rising water reads on the jetty steps and how the hull sits in the water.
 */
import { Color, DoubleSide, FrontSide, ShaderMaterial, Vector4, type IUniform } from 'three';
import { ENV_GLSL, envUniforms } from './env';
import { AIR_GLSL } from './fog';
import { MAX_GROUPS } from './town';
import { WAVES_GLSL } from './waves';

export const MAX_LAMPS = 4;

/** The lamps near the camera that light solid things. `lights.ts` fills them in each frame. */
export const lampUniforms = {
  /** xyz world position, w = reach in metres. */
  uLampPos: { value: Array.from({ length: MAX_LAMPS }, () => new Vector4(0, -1000, 0, 1)) },
  /** Linear colour times strength (0 = unused slot). */
  uLampCol: { value: Array.from({ length: MAX_LAMPS }, () => new Color(0, 0, 0)) },
} satisfies Record<string, IUniform>;

/** One switch per light group (see TownState). 1 = on, 0 = off. */
export const groupUniforms = {
  uGroupLit: { value: new Float32Array(MAX_GROUPS).fill(1) },
  /** 1 = burned black. */
  uGroupChar: { value: new Float32Array(MAX_GROUPS).fill(0) },
} satisfies Record<string, IUniform>;

export const LIT_VERTEX = /* glsl */ `
${ENV_GLSL}
${WAVES_GLSL}
attribute vec3 aColor;
attribute vec4 aSurf;
uniform float uGroupLit[${MAX_GROUPS}];
uniform float uGroupChar[${MAX_GROUPS}];
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColor;
varying vec4 vSurf;
#include <skinning_pars_vertex>
void main() {
  vec3 transformed = position;
  vec3 objectNormal = normal;
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vec4 wp = vec4(transformed, 1.0);
  vec3 n = objectNormal;
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
    n = mat3(instanceMatrix) * n;
  #endif
  wp = modelMatrix * wp;
  // Floating scenery (a gathered boat) rides the water level and the swell.
  float floats = step(1.5, aSurf.y);
  if (floats > 0.5) wp.y += uWaterLevel + waveHeight(wp.xz, uTime) * uWaveScale * 0.7;
  vWorld = wp.xyz;
  vNormal = mat3(modelMatrix) * n;
  vColor = aColor;
  float lit = 1.0;
  float charred = 0.0;
  if (aSurf.z > -0.5) {
    int g = int(aSurf.z + 0.5);
    lit = uGroupLit[g];
    charred = uGroupChar[g];
  }
  vSurf = vec4(aSurf.x * lit, aSurf.y - 2.0 * floats, charred, 0.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
  // Things that exist only in some states of the town (a gathered boat, bunting, a raised shutter).
  if ((aSurf.w > 0.0 && lit < aSurf.w - 0.001) || (aSurf.w < 0.0 && lit >= -aSurf.w - 0.001)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  // Glowing panes sit a hair in front of their wall; far away that hair is
  // smaller than the depth buffer can tell, so nudge them in depth instead.
  if (aSurf.x > 0.0) gl_Position.z -= 8e-7 * gl_Position.w;
}
`;

export const LIT_FRAGMENT = /* glsl */ `
${ENV_GLSL}
${AIR_GLSL}
${WAVES_GLSL}
uniform vec4 uLampPos[${MAX_LAMPS}];
uniform vec3 uLampCol[${MAX_LAMPS}];
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColor;
varying vec4 vSurf;

void main() {
  // A quad pinched to a point (the end of a skiff's deck) has no normal: without this it draws
  // as a black triangle inside a white glow, since nothing can be made of a direction of zero.
  vec3 N = dot(vNormal, vNormal) > 1e-10 ? normalize(vNormal) : vec3(0.0, 1.0, 0.0);
  if (!gl_FrontFacing) N = -N;
  vec3 toCam = cameraPosition - vWorld;
  vec3 V = normalize(toCam);

  // The water line.
  float surface = uWaterLevel + waveHeight(vWorld.xz, uTime) * uWaveScale;
  float above = vWorld.y - surface;
  float wet = 1.0 - smoothstep(0.02, 0.5, above);
  // A thin line of foam where the swell meets the surface: broken, never a painted stripe.
  float lapN = texture2D(uNoise, vWorld.xz * 0.9 + vWorld.yy * 0.4 + vec2(uTime * 0.05, 0.0)).r;
  float foam = (1.0 - smoothstep(0.0, 0.05 + 0.05 * lapN, abs(above - 0.025))) * step(-0.2, above) * (0.45 + 0.75 * lapN);

  vec3 albedo = vColor;
  albedo = mix(albedo, vec3(0.012, 0.011, 0.010), vSurf.z * 0.92);
  albedo *= mix(1.0, 0.5, wet);
  float gloss = mix(vSurf.y, 0.75, wet * 0.7);

  // Fill from the sky above and a little bounce from the water below.
  float up = N.y * 0.5 + 0.5;
  vec3 light = mix(uWaterScatter * 0.35 + uAmbient * 0.3, uAmbient * 1.9, up);

  // Moon.
  float nm = max(dot(N, uMoonDir), 0.0);
  light += uMoonColor * nm * 0.5;

  vec3 spec = uMoonColor * pow(max(dot(N, normalize(uMoonDir + V)), 0.0), mix(10.0, 90.0, gloss)) * gloss * 0.6;

  // The lantern: soft wrap so faces turned half away still catch a little.
  vec3 toL = uLanternPos - vWorld;
  float d2 = dot(toL, toL);
  vec3 L = toL * inversesqrt(max(d2, 1e-4));
  float nl = clamp(dot(N, L) * 0.78 + 0.22, 0.0, 1.0);
  float fall = 1.0 / (1.0 + d2 * 0.11);
  light += uLanternColor * (nl * fall * 3.4);
  spec += uLanternColor * pow(max(dot(N, normalize(L + V)), 0.0), mix(10.0, 90.0, gloss)) * gloss * fall * 4.0;

  #ifdef PERSON
    vec3 personRim = vec3(0.0);
    // The lantern wraps further round a person than round a plank: no black faces under a hood.
    light += uLanternColor * ((1.0 - nl) * fall * 0.9);
  #endif

  // Nearby lamps (jetty lamps, a shop front, a canoe's lamp).
  for (int i = 0; i < ${MAX_LAMPS}; i++) {
    vec3 tl = uLampPos[i].xyz - vWorld;
    float ld2 = dot(tl, tl);
    float reach = uLampPos[i].w;
    float f = 1.0 / (1.0 + ld2 * 4.0 / (reach * reach));
    f *= clamp(1.0 - ld2 / (reach * reach * 9.0), 0.0, 1.0);
    vec3 ldir = tl * inversesqrt(max(ld2, 1e-4));
    #ifdef PERSON
      // People: a lamp reaches a little further and wraps round a face, so somebody
      // standing by the booth bulb or under the jetty lamp is seen from the water.
      float pf = 1.0 / (1.0 + ld2 * 1.6 / (reach * reach));
      pf *= clamp(1.0 - ld2 / (reach * reach * 16.0), 0.0, 1.0);
      light += uLampCol[i] * (clamp(dot(N, ldir) * 0.55 + 0.45, 0.0, 1.0) * pf * 1.25);
      personRim += uLampCol[i] * (pf * clamp(dot(N, ldir) * 0.5 + 0.5, 0.0, 1.0));
    #else
      light += uLampCol[i] * (clamp(dot(N, ldir) * 0.75 + 0.25, 0.0, 1.0) * f);
    #endif
    spec += uLampCol[i] * pow(max(dot(N, normalize(ldir + V)), 0.0), mix(10.0, 90.0, gloss)) * gloss * f;
  }

  // Lightning is far off inside the clouds: it only just touches things here.
  light += vec3(0.5, 0.56, 0.8) * uLightning * (0.35 + 0.65 * up) * 0.1;

  vec3 color = albedo * light + spec;
  // A moonlit rim keeps dark shapes readable against dark water.
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  color += (uAmbient * 0.5 + uMoonColor * 0.05) * rim * (0.35 + 0.65 * up) * (0.25 + albedo * 2.0);

  #ifdef PERSON
    // People read as shapes first: a cool edge from the moon's side of the sky, a warm one
    // from whatever lamp is near, and never quite as dark as the night behind them.
    float edge = pow(1.0 - max(dot(N, V), 0.0), 2.2);
    float moonSide = clamp(dot(N, uMoonDir) * 0.6 + 0.55, 0.0, 1.0);
    color += (uMoonColor * 0.34 + uAmbient * 0.9) * edge * moonSide * (0.35 + albedo * 1.6);
    color += personRim * edge * (0.12 + albedo * 0.9);
    color += albedo * (uAmbient * 0.55 + uMoonColor * 0.05);
  #endif

  // Lit surfaces have a ceiling: white cloth and pale wood under a lamp at first light stay
  // cloth and wood, with their folds and planks, instead of running off the top of the picture.
  // Only things that give light themselves (below) go past it.
  float peak = max(color.r, max(color.g, color.b));
  float over = max(peak - 0.5, 0.0);
  color *= (min(peak, 0.5) + over / (1.0 + over * 2.2)) / max(peak, 1e-4);
  #ifndef PERSON
    // Wood and paint right under the lantern bleach a little, as they do to the eye: a new post
    // by the lamp is pale warm timber, not a bar of saturated yellow-orange. (People keep their
    // colours: the one saturated yellow in the picture is a pair of boots.)
    float hot = smoothstep(0.3, 0.85, min(peak, 0.5) + over / (1.0 + over * 2.2));
    color = mix(color, vec3(dot(color, vec3(0.3, 0.59, 0.11))) * vec3(1.06, 1.0, 0.9), 0.42 * hot);
  #endif

  // Glow (windows, lamp glass, the radio dial).
  color += vColor * vSurf.x;

  // Foam where the swell meets the surface.
  vec3 foamLight = uAmbient * 2.2 + uMoonColor * 0.45 + uLanternColor * fall * 2.2;
  color = mix(color, foamLight * 0.6, clamp(foam, 0.0, 1.0) * 0.7);

  color = airFog(color, vWorld);
  gl_FragColor = vec4(color + envDither(gl_FragCoord.xy), 1.0);
}
`;

export function createLitMaterial(opts: { doubleSided?: boolean; name?: string; person?: boolean } = {}): ShaderMaterial {
  return new ShaderMaterial({
    name: opts.name ?? 'lit',
    // People get a little light of their own (PERSON above): the same uniforms, one more program.
    defines: opts.person ? { PERSON: 1 } : {},
    uniforms: { ...envUniforms, ...lampUniforms, ...groupUniforms },
    vertexShader: LIT_VERTEX,
    fragmentShader: LIT_FRAGMENT,
    side: opts.doubleSided ? DoubleSide : FrontSide,
  });
}
