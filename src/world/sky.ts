/**
 * Phase 1 sky: a gradient night dome drawn behind everything. All colour comes
 * from `envSky`, the same function the water reflects, so the horizon line
 * always matches the fog and the water.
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

float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

void main() {
  vec3 dir = normalize(vDir);
  vec3 color = envSky(dir);

  float hazeTop = clamp(0.05 + uFogDensity * 9.0, 0.05, 0.9);
  float clearSky = smoothstep(0.0, hazeTop * 1.5, dir.y);

  // Stars: one possible star per cell of a coarse grid on the dome.
  vec3 g = dir * 190.0;
  vec3 cell = floor(g);
  float h = hash(cell);
  float d = length(fract(g) - 0.5);
  float star = step(0.992, h) * smoothstep(0.32, 0.0, d) * (0.4 + 0.6 * hash(cell + 7.0));
  color += vec3(0.75, 0.86, 0.9) * star * uStarIntensity * clearSky;

  // Moon disc.
  float m = dot(dir, uMoonDir);
  color += uMoonColor * smoothstep(0.99955, 0.99975, m) * 1.6 * clearSky;

  color = envFinish(color);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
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
