/**
 * Phase 1 water: a real but simple surface. A few summed waves move the
 * geometry, smaller ripples bend the normal, and the colour comes from the
 * shared env (sky reflection, moon glitter, lantern glow, fog).
 * Phase 2 replaces the look; the env uniforms and the wave table stay.
 */
import { BufferAttribute, Mesh, PlaneGeometry, ShaderMaterial, type Vector3 } from 'three';
import { ENV_GLSL, envUniforms } from './env';
import { WAVES_GLSL } from './waves';

const vertexShader = /* glsl */ `
${ENV_GLSL}
${WAVES_GLSL}
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  wp.y = uWaterLevel + waveHeight(wp.xz, uTime) * uWaveScale;
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const fragmentShader = /* glsl */ `
${ENV_GLSL}
${WAVES_GLSL}
varying vec3 vWorld;
void main() {
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / dist;

  // Swell everywhere, ripples only near the camera so they do not shimmer far away.
  vec2 slope = waveSlope(vWorld.xz, uTime) * uWaveScale;
  float rippleAmount = exp(-dist * 0.025) * (0.35 + 0.65 * min(uWaveScale, 1.6));
  slope += rippleSlope(vWorld.xz, uTime) * rippleAmount;
  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));

  float ndv = max(dot(N, V), 0.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);

  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  vec3 reflection = envSky(R);
  reflection += uMoonColor * pow(max(dot(R, uMoonDir), 0.0), 260.0) * 3.0;

  float crest = clamp((vWorld.y - uWaterLevel) / (0.6 * max(uWaveScale, 0.2)) * 0.5 + 0.5, 0.0, 1.0);
  vec3 body = mix(uWaterDeep, uWaterScatter, 0.08 + 0.3 * crest);
  body += uAmbient * 0.02;

  // The lantern: a warm pool close to the boat and a broken streak towards the camera.
  vec3 toLamp = uLanternPos - vWorld;
  float lampDist = length(toLamp);
  vec3 L = toLamp / lampDist;
  float pool = max(dot(N, L), 0.0) / (1.0 + lampDist * lampDist * 0.03);
  float streak = pow(max(dot(R, L), 0.0), 110.0) / (1.0 + lampDist * 0.05);
  vec3 lamp = uLanternColor * (pool * 0.2 + streak * 0.75);

  vec3 color = mix(body, reflection, fresnel) + lamp;
  color = envFog(color, dist, -V);
  color = envFinish(color);

  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface Water {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  /** Keep the patch of water under the viewer. */
  follow(target: Vector3): void;
  dispose(): void;
}

/**
 * @param segments grid resolution per side (quality tier decides)
 * @param radius   half-size of the patch in metres; fog must hide the edge
 */
export function createWater(segments: number, radius = 520): Water {
  const geometry = new PlaneGeometry(2, 2, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  // Small cells near the middle (where the boat and camera are), big ones far away.
  const pos = geometry.getAttribute('position') as BufferAttribute;
  const warp = (u: number): number => radius * (0.22 * u + 0.78 * u * u * u);
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, warp(pos.getX(i)), 0, warp(pos.getZ(i)));
  }
  pos.needsUpdate = true;

  const material = new ShaderMaterial({
    name: 'water',
    uniforms: { ...envUniforms },
    vertexShader,
    fragmentShader,
  });

  const mesh = new Mesh(geometry, material);
  mesh.name = 'water';
  mesh.frustumCulled = false;

  return {
    mesh,
    follow(target) {
      mesh.position.set(target.x, 0, target.z);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
