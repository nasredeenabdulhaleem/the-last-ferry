/**
 * The night sky: a dome drawn behind everything. Colour comes from `airSky`,
 * the same function the water reflects, so the horizon always matches the fog
 * and the water. On top of that: stars, the moon's disc, the fog bank seen
 * from outside, and the lantern's glow in the air.
 */
import { BackSide, Mesh, ShaderMaterial, SphereGeometry } from 'three';
import { ENV_GLSL, envUniforms } from './env';
import { AIR_GLSL, airDefines, type AirDetail } from './fog';

const vertexShader = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  // Rotate with the camera but never move with it, and sit on the far plane.
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
}
`;

const fragmentShader = /* glsl */ `
${ENV_GLSL}
${AIR_GLSL}
varying vec3 vDir;

void main() {
  vec3 dir = normalize(vDir);
  vec3 color = airSky(dir);

  float hazeTop = clamp(0.1 + uFogDensity * 70.0, 0.1, 0.9);
  float clearSky = smoothstep(0.0, hazeTop * 1.4, dir.y);
  float cloud = max(airCloud(dir).x, airCloudBank(dir).x);
  // The fog bank swallows moon and stars for whoever is in it; first light puts the stars out.
  float open = airOpen();
  color += envStars(dir) * clearSky * (1.0 - cloud) * 0.85 * open * (1.0 - 0.8 * uDawn);

  // The moon: small, soft-limbed, with faint seas; dimmed by cloud and haze.
  float m = dot(dir, uMoonDir);
  float disc = smoothstep(0.99990, 0.99994, m);
  float limb = 0.72 + 0.28 * smoothstep(0.99990, 0.99998, m);
  float seas = 0.74 + 0.26 * texture2D(uNoise, dir.xy * 14.0 + 0.2).r;
  float veil = (0.25 + 0.75 * clearSky) * (1.0 - cloud * 0.85) * open * (1.0 - 0.45 * uDawn);
  color += uMoonColor * disc * limb * seas * 1.25 * veil;
  // A thin ring of light close round it.
  color += uMoonColor * smoothstep(0.9992, 0.9999, m) * 0.04 * veil;

  // Low mist over the water hides the horizon and climbs a little way up the sky.
  vec3 bankCol;
  float bank = airBank(cameraPosition, dir, 60000.0, bankCol);
  float behind = 1.0 - smoothstep(0.0, 0.3, uFogDepth);
  color = mix(bankCol, color, exp(-bank * behind));
  bank *= 1.0 - behind;
  float skirt;
  float low = airLowTau(cameraPosition, dir, 60000.0, skirt);
  if (low > 0.0) {
    float grey = airLuma(uFogColor);
    vec3 mistCol = mix(uFogColor, vec3(grey), 0.4) * (1.55 + 0.5 * uHaze) + uMoonColor * 0.03 * open + airDawn(dir) * 0.7 + uAmbient * 0.05 * uHaze;
    mistCol = mix(mistCol, bankCol * 1.02, clamp(skirt * 4.0, 0.0, 1.0) * (1.0 - uHaze));
    color = mix(mistCol, color, exp(-low));
  }
  // The fog bank, seen from outside as a soft wall; from inside, as the dark closing in.
  color = mix(bankCol, color, exp(-bank));
  color += airLanternGlow(cameraPosition, dir, 500.0) * (1.0 + 1.2 * uHaze);

  gl_FragColor = vec4(color + envDither(gl_FragCoord.xy), 1.0);
}
`;

export interface Sky {
  readonly mesh: Mesh<SphereGeometry, ShaderMaterial>;
  dispose(): void;
}

export function createSky(detail?: AirDetail): Sky {
  const geometry = new SphereGeometry(1, 32, 16);
  const material = new ShaderMaterial({
    name: 'sky',
    defines: airDefines(detail),
    uniforms: { ...envUniforms },
    vertexShader,
    fragmentShader,
    side: BackSide,
    depthWrite: false,
    depthTest: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return {
    mesh,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
