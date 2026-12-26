import { afterEach, describe, expect, it } from 'vitest';
import { ENV_DEFAULTS, ENV_GLSL, WEATHERS, WEATHER_PRESETS, env, envUniforms, resetEnv, setEnv } from './env';

afterEach(() => resetEnv());

describe('env', () => {
  it('starts on a clear night with sane values', () => {
    expect(env.weather).toBe('clear');
    expect(env.waterLevel).toBe(0);
    expect(env.fogDensity).toBeGreaterThan(0);
    expect(env.fogDensity).toBeLessThan(0.1);
    expect(env.waveScale).toBe(1);
  });

  it('has a preset for every weather, using only known keys', () => {
    for (const w of WEATHERS) {
      const preset = WEATHER_PRESETS[w];
      expect(preset).toBeDefined();
      for (const key of Object.keys(preset)) expect(key in ENV_DEFAULTS).toBe(true);
    }
  });

  it('setEnv updates the shared uniforms', () => {
    setEnv({ waterLevel: 0.6, fogDensity: 0.03, moonDir: [0, 2, 0] });
    expect(envUniforms.uWaterLevel.value).toBe(0.6);
    expect(envUniforms.uFogDensity.value).toBe(0.03);
    expect(envUniforms.uMoonDir.value.toArray()).toEqual([0, 1, 0]);
  });

  it('changing weather keeps the water level and applies the preset', () => {
    setEnv({ waterLevel: 0.9 });
    setEnv({ weather: 'storm' });
    expect(env.waterLevel).toBe(0.9);
    expect(env.waveScale).toBe(WEATHER_PRESETS.storm.waveScale);
    setEnv({ weather: 'clear' });
    expect(env.waveScale).toBe(ENV_DEFAULTS.waveScale);
    expect(env.waterLevel).toBe(0.9);
  });

  it('rejects unknown values so typos in tools fail loudly', () => {
    expect(() => setEnv({ fogDensty: 1 } as never)).toThrow(/Unknown env value/);
    expect(() => setEnv({ weather: 'snow' } as never)).toThrow(/Unknown weather/);
  });

  it('declares every shared uniform in the GLSL chunk', () => {
    for (const name of Object.keys(envUniforms)) {
      expect(ENV_GLSL).toMatch(new RegExp(`uniform \\w+ ${name};`));
    }
  });
});
