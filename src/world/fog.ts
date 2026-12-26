/**
 * The air: everything between the eye and a surface, and the sky behind it.
 *
 * `AIR_GLSL` goes after `ENV_GLSL` in every shader that draws the world. It
 * reads the shared env uniforms and gives:
 *
 *  - `airSky(dir)`       the night sky in a direction: gradient, haze, moon glow,
 *                        clouds and lightning inside them. The water reflects exactly this.
 *  - `airHorizon(dir)`   the colour far things fade to
 *  - `airBank(ro, rd, dist, col)`  how much of the fog bank lies along a ray, and its colour there
 *  - `airFog(color, worldPos)`     distance haze, the bank and the lantern's glow in the air
 *  - `airLightFog(worldPos)`       how much of a lamp survives the same air
 *  - `airBankAt(xz)`     0 well outside the bank .. 1 inside it, for things that care where they are
 *
 * The fog bank is a place in the middle of the lagoon (FOG_BANK in env.ts): an
 * ellipse on the map whose edge bulges and bays. From outside it is a soft wall
 * with lumps at several depths and a top that thins away; it has no dark foot:
 * where it meets the water it is the colour of its own reflection, and a skirt
 * of low mist creeps out over the water in front of it (`airSkirt`). From inside
 * it is the dark closing in, in drifting layers the lantern lights as a warm
 * room; moon, stars and far lamps are swallowed (`airOpen`).
 *
 * The same chunk draws the weather's air: low haze hugging the water
 * (env.haze: mist), the cloud bank on the horizon that heat lightning lives in
 * (env.cloudBank), a storm's overhead flash, and first light (env.timeOfNight:
 * a rose band behind the Old Jetty side, mist on the water).
 *
 * This file also makes the mist sheets: soft cards low over the water that
 * drift, plus long thin wisps that reach out from the bank over the water and
 * cross the ferry as she goes in. One draw call; the first thing a slow device
 * gives up.
 */
import { BufferAttribute, BufferGeometry, Mesh, NormalBlending, ShaderMaterial } from 'three';
import { ENV_GLSL, envUniforms } from './env';

export const AIR_GLSL = /* glsl */ `
float airLuma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

/* 0 at the bank's edge and just inside, 1 deep in it: the fog closes in gradually. */
float airDeep() { return smoothstep(0.3, 0.95, uFogDepth); }

/* 1 outside the bank, 0 once the ferry is properly in it: what the bank swallows (moon, stars, far lamps). */
float airOpen() {
  // Already on the bank's doorstep the sky is going: the moon dims as the ferry comes under its edge.
  vec2 d = (cameraPosition.xz - uBankCenter) / uBankRadii;
  float doorstep = uBankDensity > 0.0 ? 1.0 - smoothstep(0.92, 1.3, dot(d, d)) : 0.0;
  return (1.0 - smoothstep(0.0, 0.2, uFogDepth)) * (1.0 - 0.92 * doorstep);
}

/* 0..1 how much of a storm this is: heavy rain under a closed sky. */
float airStorm() { return smoothstep(0.55, 1.0, uRain) * smoothstep(0.7, 1.0, uCloud); }

vec3 airMoonGlow(float m) {
  // Soft glow round the moon, scattered wider when the air is thick.
  float wide = clamp(uFogDensity * 260.0 + uHaze * 0.6, 0.0, 1.0);
  return uMoonColor * (pow(m, 220.0) * 0.1 + pow(m, 14.0) * (0.03 + 0.07 * wide) + pow(m, 3.0) * 0.011) * airOpen();
}

/* Clouds: x = how much cloud, y = how thick. Flattened towards the horizon. */
vec2 airCloud(vec3 dir) {
  float y = max(dir.y, 0.0);
  vec2 uv = dir.xz / (y + 0.24);
  vec2 drift = vec2(0.006, 0.0025) * uTime * (0.25 + uWind);
  float a = texture2D(uNoise, uv * 0.1 + drift).r;
  float b = texture2D(uNoise, uv * 0.29 - drift * 1.7 + 0.37).g;
  float n = a * 0.66 + b * 0.34;
  float edge = 1.02 - uCloud * 0.92;
  float c = smoothstep(edge, edge + 0.38, n + uCloud * 0.12);
  // On a clear night what cloud there is rides high: nothing sits on the horizon as a shelf.
  float low = smoothstep(-0.02, 0.1, dir.y);
  float high = smoothstep(0.1, 0.42, dir.y);
  c *= mix(high, low, smoothstep(0.35, 0.8, uCloud));
  return vec2(c, n);
}

/*
 * The low bank of cloud on the far horizon (env.cloudBank): heaped heads standing
 * on the edge of the world. x = cover, y = 1 along its upper edge, z = lumps inside.
 */
vec3 airCloudBank(vec3 dir) {
  if (uCloudBank <= 0.001) return vec3(0.0);
  float az = atan(dir.x, dir.z) / 6.2831853;
  float drift = uTime * 0.0006 * (0.3 + uWind);
  float big = texture2D(uNoise, vec2(az * 2.0 + drift, 0.13)).r;
  float mid = texture2D(uNoise, vec2(az * 7.0 - drift * 2.0, 0.57)).g;
  float fine = texture2D(uNoise, vec2(az * 23.0 + drift * 3.0, dir.y * 3.0 + 0.3)).r;
  float top = (0.03 + 0.12 * big * big + 0.05 * mid + 0.018 * fine) * uCloudBank;
  float cover = 1.0 - smoothstep(top * 0.86, top, dir.y);
  float rim = smoothstep(top * 0.5, top * 0.92, dir.y) * cover;
  float lumps = texture2D(uNoise, vec2(az * 11.0 + drift, dir.y * 4.5)).g;
  return vec3(cover * smoothstep(-0.01, 0.004, dir.y), rim, lumps);
}

/*
 * Lightning. Heat lightning is silent and far: it lives inside the cloud bank on the
 * horizon, on one bearing, lighting the heads from within and along their edges.
 * A storm's lightning is overhead: the whole deck of cloud jumps.
 */
vec3 airFlash(vec3 dir) {
  if (uLightning <= 0.001) return vec3(0.0);
  vec2 h = normalize(dir.xz + vec2(1e-5));
  float toward = max(dot(h, uLightningDir), 0.0);
  float y = max(dir.y, 0.0);
  vec3 tint = vec3(0.56, 0.6, 0.95);
  vec3 cb = airCloudBank(dir);
  float lobe = pow(toward, 46.0);
  float inside = cb.x * (0.1 + 1.15 * smoothstep(0.3, 0.75, cb.z)) + cb.y * 1.5;
  // A breath of it in the clear air just over the heads.
  float above = exp(-y * 16.0) * 0.1 * (1.0 - cb.x);
  vec3 flash = tint * uLightning * uCloudBank * lobe * (inside + above) * 0.4;
  float storm = airStorm();
  if (storm > 0.0) {
    vec2 uv = dir.xz / (y + 0.3);
    float cells = texture2D(uNoise, uv * 0.07 + uLightningDir * 0.31).r;
    float sheet = 0.2 + 0.8 * pow(toward, 2.0) * smoothstep(0.25, 0.8, cells);
    flash += tint * uLightning * storm * sheet * (0.12 + 0.2 * exp(-y * 3.0));
  }
  return flash;
}

/* First light: a thin band of warm rose low behind the Old Jetty side (-Z), cool everywhere else. */
vec3 airDawn(vec3 dir) {
  if (uDawn <= 0.001) return vec3(0.0);
  vec2 h = normalize(dir.xz + vec2(1e-5));
  float toward = max(-h.y, 0.0);
  float side = 0.12 + 0.88 * toward * toward;
  float y = max(dir.y, 0.0);
  vec3 rose = vec3(0.62, 0.25, 0.2);
  vec3 peach = vec3(0.95, 0.5, 0.26);
  float band = exp(-y * 7.5);
  float core = exp(-y * y * 70.0) * toward * toward * toward;
  // A pale green-blue lift higher up, where the night starts to let go.
  vec3 lift = vec3(0.05, 0.1, 0.12) * exp(-y * 3.2) * (0.4 + 0.6 * side);
  // Opposite the dawn, over the Far Shore, the night's shadow has a faint mauve edge above it.
  float belt = (y - 0.11) / 0.075;
  vec3 mauve = vec3(0.3, 0.2, 0.27) * exp(-belt * belt) * (1.0 - toward) * max(h.y, 0.0) * 0.3;
  return uDawn * (rose * band * side * 0.42 + peach * core * 0.3 + lift + mauve);
}

vec3 airSky(vec3 dir) {
  float y = max(dir.y, 0.0);
  vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(y, 0.45));
  float m = max(dot(dir, uMoonDir), 0.0);
  vec3 glow = airMoonGlow(m);
  sky += glow;
  vec3 dawn = airDawn(dir);
  sky += dawn;

  vec2 cl = airCloud(dir);
  float storm = airStorm();
  // Night cloud is a little darker than the sky behind it, never a black slab,
  // and silvered where it thins out near the moon. A storm's deck is heavy and dark.
  vec3 cloudCol = sky * (0.5 + 0.22 * cl.y - 0.3 * storm * (1.0 - cl.y)) + uAmbient * 0.03;
  cloudCol += uMoonColor * (0.01 + pow(m, 4.0) * 0.07 + pow(m, 10.0) * 0.22 * (1.0 - cl.x)) * airOpen();
  // First light catches the undersides nearest the dawn.
  cloudCol += dawn * 0.5 * cl.y;
  sky = mix(sky, cloudCol, cl.x * 0.9);

  vec3 cb = airCloudBank(dir);
  vec3 bankCol = mix(uSkyZenith, uSkyHorizon, 0.5) * (0.42 + 0.3 * cb.z) + uMoonColor * (0.006 + 0.05 * cb.y * (0.3 + pow(m, 3.0))) + dawn * 0.3 * cb.y;
  sky = mix(sky, bankCol, cb.x * 0.94);

  vec3 flash = airFlash(dir);
  // Haze: the horizon is exactly the fog colour, and thicker fog climbs higher.
  float hazeTop = clamp(0.2 + uFogDensity * 70.0, 0.2, 0.9);
  float haze = 1.0 - smoothstep(0.0, hazeTop, y);
  haze *= haze;
  haze *= haze;
  // The cloud bank stands in front of most of that haze: it keeps its shape down to the water.
  haze *= 1.0 - 0.72 * cb.x;
  vec3 hazeCol = uFogColor + glow * 0.55 + dawn * 0.8;
  return mix(sky, hazeCol, haze) + flash;
}

/* The horizon colour in a compass direction: what distant things fade to. */
vec3 airHorizon(vec3 dir) {
  vec3 level = normalize(vec3(dir.x, 0.0, dir.z) + vec3(0.0, 1e-4, 0.0));
  float m = max(dot(level, uMoonDir), 0.0);
  return uFogColor + airMoonGlow(m) * 0.55 + airFlash(level) * 0.4 + airDawn(level) * 0.8;
}

/* 0 well outside the fog bank, 1 on its edge and inside. Reaches about a third of its depth out over the water. */
float airBankAt(vec2 xz) {
  if (uBankDensity <= 0.0) return 0.0;
  vec2 d = (xz - uBankCenter) / uBankRadii;
  return 1.0 - smoothstep(1.0, 1.75, dot(d, d));
}

/* The bank's edge on the map is not an ellipse drawn with a compass: it bulges and bays, slowly. */
float airBankWarp(vec2 xz) {
  float n = texture2D(uNoise, xz * 0.00115 + vec2(uTime * 0.0004, 0.0)).g;
  #ifdef AIR_LOW
  return 0.89 + 0.26 * n;
  #else
  float f = texture2D(uNoise, xz * 0.0052 - vec2(0.0, uTime * 0.0011)).r;
  return 0.84 + 0.26 * n + 0.1 * f;
  #endif
}

float airBankTop(vec2 xz, float fine) {
  float n = texture2D(uNoise, xz * 0.0009 + vec2(uTime * 0.0005, 0.0)).r;
  n = mix(n, texture2D(uNoise, xz * 0.0043 - vec2(0.0, uTime * 0.0013)).g, 0.34 * fine);
  vec2 d = (xz - uBankCenter) / uBankRadii;
  // The wall climbs out of the water over the first stretch instead of standing on it.
  float rise = smoothstep(1.05, 0.6, dot(d, d));
  return uBankTop * (0.5 + 1.25 * n) * (0.06 + 0.94 * rise);
}

/*
 * Low mist lying on the water. Two things make it: the weather (env.haze, and a
 * little at first light), and the fog bank's skirt, tongues of it creeping out
 * over the water in front of the wall. x = how much there is at a place.
 */
float airSkirt(vec2 xz) {
  float fringe = airBankAt(xz);
  if (fringe <= 0.001) return 0.0;
  vec2 drift = vec2(0.9, 0.35) * uTime;
  float a = texture2D(uNoise, xz * 0.0031 + drift * 0.0012).r;
  #ifdef AIR_LOW
  float b = a;
  #else
  float b = texture2D(uNoise, xz * 0.0113 - drift.yx * 0.0031 + 0.4).g;
  #endif
  // Long tongues, eaten into: none of it an even band.
  float tongues = smoothstep(0.34, 0.72, a * 0.7 + b * 0.3 + fringe * 0.3);
  return fringe * tongues * (1.0 - 0.6 * airDeep());
}

float airMistAt(vec2 xz) {
  float n = texture2D(uNoise, xz * 0.0023 + vec2(uTime * 0.0016, uTime * 0.0007)).r;
  return max(uHaze, uDawn * 0.42) * (0.62 + 0.76 * n);
}

/*
 * Optical depth of the low mist along a ray. Its density falls off with height
 * above the water (scale height H), which integrates exactly along a straight line.
 */
float airLowTau(vec3 ro, vec3 rd, float dist, out float skirt) {
  float reach = min(dist, 5000.0);
  vec3 end = ro + rd * reach;
  // Judged where the ray ends (a patch of water, a wall) or a few hundred metres out (the sky).
  // Looking up, the ray is out of the mist within a few metres: only the mist right here counts.
  float inLayer = rd.y > 0.0 ? min(reach, 16.0 / max(rd.y, 1e-3)) : reach;
  vec2 at = ro.xz + rd.xz * min(inLayer, 420.0);
  skirt = airSkirt(dist < 5000.0 && rd.y <= 0.02 ? end.xz : at);
  float amount = airMistAt(at) * 0.011 + skirt * 0.03;
  if (amount <= 1e-5) return 0.0;
  float H = 7.0;
  float h0 = max(ro.y - uWaterLevel, 0.0) / H;
  float h1 = max(end.y - uWaterLevel, 0.0) / H;
  float dh = h1 - h0;
  float mean = abs(dh) < 1e-3 ? exp(-h0) : (exp(-h0) - exp(-h1)) / dh;
  return amount * reach * mean;
}

/*
 * The bank along a ray. Its thickness on the map is density * (1 - r^2), r = 0
 * at the centre and 1 on the edge, which integrates exactly along a straight
 * line; the uneven top is judged at three depths, so nearer lumps slide across
 * further ones as the ferry moves. Returns the optical depth; col is the
 * bank's colour as seen along this ray.
 */
float airBank(vec3 ro, vec3 rd, float dist, out vec3 col) {
  col = uFogColor;
  if (uBankDensity <= 0.0) return 0.0;
  // Which stretch of the edge this ray meets decides how far out the edge is there.
  vec2 o0 = (ro.xz - uBankCenter) / uBankRadii;
  vec2 d0 = rd.xz / uBankRadii;
  float a0 = dot(d0, d0);
  if (a0 < 1e-12) return 0.0;
  float tm0 = -dot(o0, d0) / a0;
  float near0 = max(tm0 - sqrt(max(1.0 - (dot(o0, o0) - tm0 * tm0 * a0), 0.0) / a0), 0.0);
  float warp = mix(airBankWarp(ro.xz + rd.xz * near0), 1.0, airDeep());
  vec2 radii = uBankRadii * warp;
  vec2 o = (ro.xz - uBankCenter) / radii;
  vec2 d = rd.xz / radii;
  float a = dot(d, d);
  float tm = -dot(o, d) / a;
  float rmin2 = dot(o, o) - tm * tm * a;
  if (rmin2 >= 1.0) return 0.0;
  float halfChord = sqrt((1.0 - rmin2) / a);
  float t0 = max(tm - halfChord, 0.0);
  float t1 = min(tm + halfChord, dist);
  float ceiling = uBankTop * 2.6 + uWaterLevel;
  if (rd.y > 1e-4) t1 = min(t1, (ceiling - ro.y) / rd.y);
  else if (ro.y > ceiling) {
    if (rd.y > -1e-4) return 0.0;
    t0 = max(t0, (ceiling - ro.y) / rd.y);
  }
  if (t1 <= t0) return 0.0;

  float span = t1 - t0;
  float k = 1.0 - rmin2;
  // Antiderivative of (1 - r^2) along the ray, measured from the chord's middle.
  #define AIR_F(u) (k * (u) - a * (u) * (u) * (u) / 3.0)
  float ua = t0 - tm;
  float ub = ua + span * 0.2;
  float uc = ua + span * 0.55;
  float ud = t1 - tm;
  float s1 = max(AIR_F(ub) - AIR_F(ua), 0.0);
  float s2 = max(AIR_F(uc) - AIR_F(ub), 0.0);
  float s3 = max(AIR_F(ud) - AIR_F(uc), 0.0);

  float ta = t0 + span * 0.1;
  float tb = t0 + span * 0.36;
  float tc = t0 + span * 0.76;
  float deep = airDeep();
  float inside = deep * 0.92;
  float topA = airBankTop(ro.xz + rd.xz * ta, 1.0);
  float topB = airBankTop(ro.xz + rd.xz * tb, 1.0);
  float topC = airBankTop(ro.xz + rd.xz * tc, 0.0);
  float hA = ro.y + rd.y * ta - uWaterLevel;
  float hB = ro.y + rd.y * tb - uWaterLevel;
  float hC = ro.y + rd.y * tc - uWaterLevel;
  // Soft top: full below a third of the height, gone at the top.
  // The falloff is never thinner than a few metres, so where the bank is low (its ends, its foot) it is still a soft thing.
  float wA = 1.0 - smoothstep(topA * 0.12, topA * 1.15 + 16.0, hA);
  float wB = 1.0 - smoothstep(topB * 0.12, topB * 1.15 + 16.0, hB);
  float wC = 1.0 - smoothstep(topC * 0.12, topC * 1.15 + 16.0, hC);
  wA *= wA * wA;
  wB *= wB * wB;
  wC *= wC;
  // Deep inside there is no way out upwards either: the sky closes too.
  wA = mix(wA, 1.0, inside);
  wB = mix(wB, 1.0, inside);
  wC = mix(wC, 1.0, inside);

  // --- the fog as a place: slow layers at three depths, drifting past each other ---
  float layers = 0.5;
  if (uFogDepth > 0.001) {
    vec3 p2 = ro + rd * min(dist, 30.0);
    float l2 = texture2D(uNoise, p2.xz * 0.0085 + vec2(-uTime * 0.006, p2.y * 0.028 + 0.3)).g;
    #ifdef AIR_LOW
    // The cheap tier keeps one layer: the first thing after resolution and reflections to go.
    layers = smoothstep(0.22, 0.78, l2);
    #else
    vec3 p1 = ro + rd * min(dist, 11.0);
    vec3 p3 = ro + rd * min(dist, 80.0);
    float l1 = texture2D(uNoise, p1.xz * 0.019 + vec2(uTime * 0.011, p1.y * 0.045)).r;
    float l3 = texture2D(uNoise, p3.xz * 0.0036 + vec2(uTime * 0.003, p3.y * 0.012 + 0.7)).r;
    layers = smoothstep(0.22, 0.78, l1 * 0.36 + l2 * 0.36 + l3 * 0.28);
    #endif
  }
  // Thicker for whoever is in it: the world shrinks to a few boat lengths, further in the thin places.
  float tau = uBankDensity * (s1 * wA + s2 * wB + s3 * wC) * (1.0 + 2.4 * deep) * mix(1.0, 0.5 + 1.1 * layers, uFogDepth);

  // --- colour -----------------------------------------------------------------
  float grey = airLuma(uFogColor);
  vec3 base = mix(uFogColor, vec3(grey), 0.45);
  float sw = s1 * wA + s2 * wB + s3 * wC + 1e-5;
  // How high up the wall this ray meets it (0 at the water, 1 at the top).
  float hf = clamp((s1 * wA * hA / max(topA, 1.0) + s2 * wB * hB / max(topB, 1.0) + s3 * wC * hC / max(topC, 1.0)) / sw, 0.0, 1.0);
  // The thinning top edge is where the moon catches it.
  float rim = (s1 * wA * (1.0 - wA) + s2 * wB * (1.0 - wB) + s3 * wC * (1.0 - wC)) * 4.0 / sw;
  // Lumps: slow, large, lit from the moon's side.
  vec2 at = ro.xz + rd.xz * tb;
  float lump = texture2D(uNoise, vec2(at.x * 0.0031 + uTime * 0.0009, hB * 0.012 + at.y * 0.0027)).g;
  vec2 mh = normalize(uMoonDir.xz + vec2(1e-5));
  float toMoon = max(dot(normalize(rd.xz + vec2(1e-5)), mh), 0.0);
  // Night fog is only a little paler than the night. It has no dark foot: where it
  // meets the water it is the same pale as its own reflection, so no line is drawn there.
  vec3 foot = base * 1.7 + uMoonColor * 0.012;
  vec3 body = base * 1.9 + uMoonColor * (0.016 + 0.024 * toMoon * toMoon);
  vec3 outside = mix(foot, body, smoothstep(0.0, 0.8, hf)) * (0.84 + 0.32 * lump);
  outside += uMoonColor * rim * (0.006 + 0.03 * toMoon * toMoon);
  outside += airDawn(rd) * 0.5 + vec3(0.03, 0.05, 0.06) * uDawn;
  outside += vec3(0.5, 0.58, 0.9) * uLightning * (0.05 * pow(max(dot(normalize(rd.xz + vec2(1e-5)), uLightningDir), 0.0), 8.0) + 0.12 * airStorm());
  // From inside it is not a pale wall but the dark closing in, in drifting layers.
  vec3 within = base * (0.13 + 0.75 * layers * layers + 0.06 * lump) + vec3(0.02, 0.035, 0.04) * uDawn;
  col = mix(outside, within, deep);
  return tau;
}

vec3 airLanternGlow(vec3 ro, vec3 rd, float dist) {
  vec3 q = ro - uLanternPos;
  float b = dot(q, rd);
  float deep = airDeep();
  float thick = max(deep, uHaze * 0.5);
  // In thick air the flame itself is veiled: no hard core, a wide soft room of light instead.
  float h = sqrt(max(dot(q, q) - b * b, 0.0) + 0.04 + 1.6 * thick);
  float integral = (atan((dist + b) / h) - atan(b / h)) / h;
  float tight = 1.0 / (1.0 + h * h * (0.004 + 0.006 * thick));
  float gain = 0.7 + 1.5 * thick;
  if (uFogDepth > 0.001) {
    // The fog is not even: the light shows its layers as they drift through.
    vec3 c = ro + rd * clamp(-b, 0.0, dist);
    float n = texture2D(uNoise, c.xz * 0.045 + vec2(uTime * 0.016, c.y * 0.09)).r * 0.6
      + texture2D(uNoise, c.xz * 0.014 - vec2(uTime * 0.007, c.y * 0.04)).g * 0.4;
    gain *= mix(1.0, 0.25 + 1.5 * n * n * 1.6, uFogDepth * smoothstep(1.0, 6.0, h));
  }
  return uLanternColor * (integral * uLanternScatter * gain * tight);
}

vec3 airAir(vec3 color, vec3 rd, float dist) {
  float f = uFogDensity * dist;
  float clear = exp(-f * f);
  color = mix(airHorizon(rd), color, clear);
  vec3 bankCol;
  float bank = airBank(cameraPosition, rd, dist, bankCol);
  // Seen from outside the bank stands behind whatever mist lies on the water.
  float behind = 1.0 - smoothstep(0.0, 0.3, uFogDepth);
  color = mix(bankCol, color, exp(-bank * behind));
  bank *= 1.0 - behind;
  // Low mist: paler than the night and lying on the water; the bank's skirt is the bank's own colour.
  float skirt;
  float low = airLowTau(cameraPosition, rd, dist, skirt);
  if (low > 0.0) {
    float grey = airLuma(uFogColor);
    vec3 mistCol = mix(uFogColor, vec3(grey), 0.4) * (1.55 + 0.5 * uHaze) + uMoonColor * 0.03 * airOpen() + airDawn(rd) * 0.7 + uAmbient * 0.05 * uHaze;
    mistCol = mix(mistCol, bankCol * 1.02, clamp(skirt * 4.0, 0.0, 1.0) * (1.0 - uHaze));
    color = mix(mistCol, color, exp(-low));
  }
  color = mix(bankCol, color, exp(-bank));
  return color + airLanternGlow(cameraPosition, rd, dist) * (1.0 + 1.2 * uHaze);
}

vec3 airFog(vec3 color, vec3 worldPos) {
  vec3 rd = worldPos - cameraPosition;
  float dist = length(rd);
  return airAir(color, rd / max(dist, 1e-4), dist);
}

/* Lamps carry further through haze than surfaces do, or a town across a lagoon would not exist. */
float airLightFog(vec3 worldPos) {
  vec3 rd = worldPos - cameraPosition;
  float dist = length(rd);
  float f = uFogDensity * dist * 0.62;
  vec3 unused;
  vec3 dir = rd / max(dist, 1e-4);
  float bank = airBank(cameraPosition, dir, dist, unused);
  float skirt;
  float low = airLowTau(cameraPosition, dir, dist, skirt);
  // Inside the bank nothing far off gets through at all.
  float swallowed = mix(1.0, exp(-dist * 0.03), smoothstep(0.1, 0.6, uFogDepth));
  return exp(-f * f) * exp(-bank * 0.8 - low * 0.5) * swallowed;
}
`;

const vertexShader = /* glsl */ `
${ENV_GLSL}
${AIR_GLSL}
attribute vec2 aCorner;
attribute vec4 aSeed;   // x, z in the wrap box (0..1), height, random
attribute float aKind;  // 0 = sheet, 1 = wisp
uniform float uBox;
varying vec2 vUv;
varying vec3 vWorld;
varying float vFade;
varying float vSeed;
varying float vKind;
void main() {
  float box = mix(uBox, uBox * 0.42, aKind);
  // Drift with the wind, wrap around the camera.
  vec2 drift = vec2(0.8, 0.6) * uTime * (0.25 + 1.6 * uWind) * (0.5 + aSeed.w);
  vec2 cell = fract(aSeed.xy + (drift - cameraPosition.xz) / box) - 0.5;
  vec3 centre = vec3(cameraPosition.x + cell.x * box, uWaterLevel + aSeed.z, cameraPosition.z + cell.y * box);

  // Face the camera, upright.
  vec3 toCam = cameraPosition - centre;
  float dist = length(toCam.xz);
  vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x) + vec3(1e-4, 0.0, 0.0));
  float w = mix(70.0 + 80.0 * aSeed.w, 26.0 + 34.0 * aSeed.w, aKind);
  float h = mix(5.0 + 9.0 * fract(aSeed.w * 7.3), 1.1 + 1.7 * fract(aSeed.w * 7.3), aKind);
  float base = mix(0.0, -0.25, aKind);
  vec3 wp = centre + right * (aCorner.x * w) + vec3(0.0, base + (aCorner.y * 0.5 + 0.5) * h, 0.0);

  vUv = aCorner;
  vWorld = wp;
  vSeed = aSeed.w;
  vKind = aKind;
  // Never a wall in your face, never popping at the edge of the box.
  float edge = 1.0 - smoothstep(0.3, 0.5, max(abs(cell.x), abs(cell.y)));
  float nearFade = mix(smoothstep(18.0, 70.0, dist), smoothstep(5.0, 16.0, dist), aKind);
  vFade = nearFade * edge;
  // Inside the bank only the near ones can be seen at all.
  vFade *= mix(1.0, 1.0 - smoothstep(40.0, 130.0, dist), uFogDepth);
  // Near the bank the air is full of it; wisps exist only there.
  float fringe = airBankAt(centre.xz);
  vFade *= mix(1.0 + 1.6 * fringe, fringe * (1.0 - 0.45 * uFogDepth), aKind);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  if (vFade < 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const fragmentShader = /* glsl */ `
${ENV_GLSL}
${AIR_GLSL}
uniform float uStrength;
varying vec2 vUv;
varying vec3 vWorld;
varying float vFade;
varying float vSeed;
varying float vKind;
void main() {
  // A soft lens shape, eaten into by slow noise. Wisps are long streaks of the same.
  float ends = 1.0 - vUv.x * vUv.x;
  float body = ends * ends * (1.0 - abs(vUv.y)) * smoothstep(-1.0, mix(-0.5, 0.1, vKind), vUv.y);
  vec2 q = vec2(vUv.x * mix(1.3, 2.6, vKind) + vSeed * 9.0, vUv.y * mix(0.35, 0.16, vKind) + vSeed * 3.0);
  float n = texture2D(uNoise, q * 0.35 + vec2(uTime * 0.004, 0.0)).r * 0.65 + texture2D(uNoise, q * 1.1 - vec2(uTime * 0.007, 0.0)).g * 0.35;
  float a = body * smoothstep(0.3, 0.75, n + body * 0.35);
  float inBank = uFogDepth;
  a *= vFade * uStrength * mix((0.16 + 0.26 * inBank) * (0.35 + uFogLayers), 0.5, vKind);
  if (a < 0.002) discard;

  vec3 rd = vWorld - cameraPosition;
  float dist = length(rd);
  rd /= dist;
  // Mist is the horizon colour, paler near the bank, lifted where the moon is behind it and warmed by the lantern.
  float grey = airLuma(uFogColor);
  vec3 pale = mix(uFogColor, vec3(grey), 0.45) * mix(1.25, 0.6, airDeep());
  vec3 color = mix(airHorizon(rd) * 1.15, pale, max(0.35 + 0.5 * inBank, vKind * 0.85));
  color += uMoonColor * 0.02 * (1.0 - inBank);
  color += airLanternGlow(cameraPosition, rd, dist) * 2.4;
  gl_FragColor = vec4(color + envDither(gl_FragCoord.xy), a);
}
`;

export interface Mist {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  /** 0 hides the sheets (quality), 1 is full strength. */
  setStrength(v: number): void;
  dispose(): void;
}

/** What a draw of the air may cost: `fogDetail` false builds the one-layer version (shader define AIR_LOW). */
export interface AirDetail {
  readonly fogDetail?: boolean;
}

/** The `defines` for a material that includes AIR_GLSL. */
export function airDefines(detail?: AirDetail): Record<string, string> {
  return detail?.fogDetail === false ? { AIR_LOW: '1' } : {};
}

/** `count` drifting sheets and as many wisps round the fog bank. */
export function createMist(count: number): Mist {
  const total = count * 2;
  const corners = [-1, -1, 1, -1, 1, 1, -1, 1];
  const corner = new Float32Array(total * 8);
  const seed = new Float32Array(total * 16);
  const kind = new Float32Array(total * 4);
  const position = new Float32Array(total * 12);
  const index = new Uint16Array(total * 6);
  // A fixed, even-ish scatter.
  for (let i = 0; i < total; i++) {
    const wisp = i >= count;
    const u = (i * 0.61803398875) % 1;
    const v = (i * 0.75487766625) % 1;
    const r = (i * 0.41421356237 + 0.13) % 1;
    for (let k = 0; k < 4; k++) {
      corner.set([corners[k * 2] as number, corners[k * 2 + 1] as number], (i * 4 + k) * 2);
      seed.set([u, v, wisp ? 0 : -0.4 + r * 1.6, r], (i * 4 + k) * 4);
      kind[i * 4 + k] = wisp ? 1 : 0;
    }
    index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('aCorner', new BufferAttribute(corner, 2));
  geometry.setAttribute('aSeed', new BufferAttribute(seed, 4));
  geometry.setAttribute('aKind', new BufferAttribute(kind, 1));
  geometry.setIndex(new BufferAttribute(index, 1));

  const own = { uBox: { value: 520 }, uStrength: { value: 1 } };
  const material = new ShaderMaterial({
    name: 'mist',
    uniforms: { ...envUniforms, ...own },
    vertexShader,
    fragmentShader,
    transparent: true,
    blending: NormalBlending,
    depthWrite: false,
    depthTest: true,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'mist';
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  return {
    mesh,
    setStrength(v) {
      own.uStrength.value = v;
      mesh.visible = v > 0.001 && count > 0;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
