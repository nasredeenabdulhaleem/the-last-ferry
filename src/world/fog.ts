/**
 * Distance fog and scene lights for built-in three.js materials, kept in step
 * with the shared env. Custom shaders use `envFog` from ENV_GLSL, which is the
 * same curve as FogExp2, so the boat and the water fade together.
 * The fog bank in the middle of the lagoon (a place you enter) arrives in phase 2.
 */
import { DirectionalLight, FogExp2, HemisphereLight, type Scene } from 'three';
import { envUniforms, onEnvChange, env } from './env';

export interface Atmosphere {
  dispose(): void;
}

export function createAtmosphere(scene: Scene): Atmosphere {
  const fog = new FogExp2(0x000000, 0.01);
  scene.fog = fog;

  const fill = new HemisphereLight(0xffffff, 0x000000, 1);
  fill.name = 'sky-fill';
  const moon = new DirectionalLight(0xffffff, 1);
  moon.name = 'moon';
  scene.add(fill, moon, moon.target);

  const apply = (): void => {
    fog.color.copy(envUniforms.uFogColor.value);
    fog.density = env.fogDensity;
    fill.color.copy(envUniforms.uAmbient.value).multiplyScalar(11.0);
    fill.groundColor.copy(envUniforms.uWaterDeep.value).multiplyScalar(6.0);
    moon.color.copy(envUniforms.uMoonColor.value);
    moon.intensity = 2.4;
    moon.position.copy(envUniforms.uMoonDir.value).multiplyScalar(100);
  };
  apply();
  const off = onEnvChange(apply);

  return {
    dispose() {
      off();
      scene.remove(fill, moon, moon.target);
      fill.dispose();
      moon.dispose();
      scene.fog = null;
    },
  };
}
