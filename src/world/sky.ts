/**
 * The night sky: a dome drawn behind everything. Colour comes from `envSky`,
 * the same function the water reflects, so the horizon always matches the fog
 * and the water. On top of that: stars, the moon's disc, the fog bank seen
 * from outside, and the lantern's glow in the air.
 */
import { BackSide, Mesh, ShaderMaterial, SphereGeometry } from 'three';
import { ENV_GLSL, envUniforms } from './env';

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
varying vec3 vDir;

void main() {
  vec3 dir = normalize(vDir);
  vec3 color = envSky(dir);

  float hazeTop = clamp(0.1 + uFogDensity * 70.0, 0.1, 0.9);
  float clearSky = smoothstep(0.0, hazeTop * 1.4, dir.y);
  float cloud = envCloud(dir).x;
  color += envStars(dir) * clearSky * (1.0 - cloud);

  // The moon: a soft-edged disc with faint seas, dimmed by cloud and haze.
  float m = dot(dir, uMoonDir);
  float disc = smoothstep(0.99962, 0.99978, m);
  float seas = 0.78 + 0.22 * texture2D(uNoise, dir.xy * 9.0 + 0.2).r;
  color += uMoonColor * disc * seas * 2.4 * (0.25 + 0.75 * clearSky) * (1.0 - cloud * 0.85);

  // Below the horizon the dome is only ever seen through gaps: keep it the fog colour.
  // The fog bank, seen from outside as a pale wall with a soft uneven top.
  float bank = envBank(cameraPosition, dir, 60000.0);
  // Its upper edge catches the moon.
  vec3 bankCol = uBankColor * (1.0 - 0.5 * uFogDepth) * (1.0 + 2.2 * envLightningAt(dir)) + uMoonColor * 0.03 * smoothstep(0.0, 0.08, dir.y) * (1.0 - uFogDepth);
  color = mix(bankCol, color, exp(-bank));
  color += envLanternGlow(cameraPosition, dir, 500.0);

  gl_FragColor = vec4(color + envDither(gl_FragCoord.xy), 1.0);
}
`;

export interface Sky {
  readonly mesh: Mesh<SphereGeometry, ShaderMaterial>;
  dispose(): void;
}

export function createSky(): Sky {
  const geometry = new SphereGeometry(1, 32, 16);
  const material = new ShaderMaterial({
    name: 'sky',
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
