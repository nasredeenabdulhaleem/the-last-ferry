import { describe, expect, it, vi } from 'vitest';
import { CUE_NAMES, type CaptionEvent } from './captions';
import { AudioEngine } from './engine';
import { createAudio } from './index';
import { MOTIF_IDS, MOTIFS, motifDuration } from './motifs';
import { planMurmur } from './murmur';

// The test runner has no Web Audio: this is the "silent no-op engine" case.
// Sound itself is exercised in a real browser by __render__/run.mjs.

function listen(engine: AudioEngine, all = false): string[] {
  const texts: string[] = [];
  engine.on('caption', (c) => texts.push(c.text), { all });
  return texts;
}

describe('without Web Audio', () => {
  it('reports itself unavailable and never throws', async () => {
    const audio = createAudio();
    expect(audio.state).toBe('unavailable');
    expect(await audio.unlock()).toBe(false);
    audio.update({ speed: 3, throttle: 1, lean: 0.1, waveScale: 2, rain: 1, wind: 1, fogDepth: 1, shoreProximity: { old: 1, far: 0 }, weather: 'storm', night: 12, paused: false });
    audio.update({});
    audio.update({ speed: Number.NaN, shoreProximity: undefined });
    for (const name of CUE_NAMES) expect(audio.cue(name)).toBe(0);
    for (const id of MOTIF_IDS) expect(audio.motif(id)).toBeCloseTo(motifDuration(MOTIFS[id]), 5);
    audio.radio.on();
    audio.radio.jingle();
    audio.radio.tune();
    audio.radio.set('static');
    audio.radio.set('cut');
    audio.radio.set('on');
    audio.radio.off();
    audio.setVolume('music', 0.3);
    audio.setVolume('nonsense' as 'music', 0.3);
    audio.setMuted(true);
    audio.setMusicActive(false);
    audio.setFocus('radio');
    audio.setTheme('dauda');
    audio.setTheme(null);
    audio.setOverride({ rain: 1 });
    audio.setOverride(null);
    audio.stopSpeech();
    audio.setPaused(true);
    audio.setPaused(false);
    expect(audio.stats()).toMatchObject({ state: 'unavailable', voices: 0, nodes: 0, layers: [] });
    audio.dispose();
    audio.dispose();
    expect(audio.state).toBe('disposed');
    audio.update({ speed: 1 });
    expect(audio.cue('bell')).toBe(0);
    expect(audio.speak('tari', 'Am I late?').duration).toBeGreaterThan(0);
  });

  it('still captions every cue', () => {
    const audio = new AudioEngine();
    const important = listen(audio);
    const all = listen(audio, true);
    audio.cue('bell');
    audio.cue('creak');
    audio.cue('whistle-far');
    audio.cue('thunder');
    audio.cue('thunder'); // too soon to repeat
    audio.cue('bell', { caption: false });
    audio.cue('not-a-cue' as 'bell');
    expect(important).toEqual(['[bell]', '[a tin whistle, far off]', '[thunder, distant]']);
    expect(all).toEqual(['[bell]', '[wood creaks]', '[a tin whistle, far off]', '[thunder, distant]']);
  });

  it('caption events carry a duration and unsubscribe works', () => {
    const audio = new AudioEngine();
    const events: CaptionEvent[] = [];
    const off = audio.on('caption', (c) => events.push(c));
    audio.cue('bell');
    off();
    audio.cue('coin');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ cue: 'bell', text: '[bell]', quiet: false });
    expect(events[0]!.duration).toBeGreaterThanOrEqual(2.5);
  });

  it('a listener that throws does not break the engine', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const audio = new AudioEngine();
    audio.on('caption', () => {
      throw new Error('boom');
    });
    const texts = listen(audio);
    expect(() => audio.cue('bell')).not.toThrow();
    expect(texts).toEqual(['[bell]']);
    warn.mockRestore();
  });

  it('speak returns the murmur length and the line id at once', async () => {
    const audio = new AudioEngine();
    const text = 'Three seats, three people. God is organised tonight.';
    const line = audio.speak('DAUDA', text, { tags: ['id:n01-dauda-seats'] });
    expect(line.duration).toBe(planMurmur('dauda', text).duration);
    expect(line.lineId).toBe('n01-dauda-seats');
    expect(line.expectedFile).toBe('assets/audio/voices/dauda/n01/n01-dauda-seats.ogg');
    expect(line.source).toBe('silent');
    expect(await line.ready).toBe(line.duration);
    line.stop();
    audio.setNight(4);
    const hashed = audio.speak('girl', "You said you'd wait for me.");
    expect(hashed.lineId).toBe('h-524ea142');
    expect(hashed.expectedFile).toBe('assets/audio/voices/girl/n04/h-524ea142.ogg');
    expect(audio.speak('girl', 'No.', { id: 'My Id', night: 'epilogue' }).expectedFile).toBe('assets/audio/voices/girl/epilogue/my-id.ogg');
    expect(audio.speak('girl', 'No.').duration).toBeLessThan(hashed.duration);
    expect(audio.speak('zainab', 'Good evening.').expectedFile).toContain('/zainab/');
    expect(audio.speak('girl', '').duration).toBe(0);
    expect(audio.radio.say('Good evening, Kelewe.').expectedFile).toContain('/sunny/');
    expect(audio.radio.say('This is the bulletin.', { host: 'ANNOUNCER' }).expectedFile).toContain('/stranger/');
  });

  it('the radio dies in the fog and says so, only when it is on', () => {
    const audio = new AudioEngine();
    const texts = listen(audio);
    audio.setFogDepth(1);
    audio.setFogDepth(0);
    expect(texts).toEqual(['[sound goes close and quiet]', '[the night opens out again]']);
    texts.length = 0;

    audio.radio.on();
    expect(audio.radio.isOn).toBe(true);
    for (const f of [0.1, 0.3, 0.5, 0.75, 1]) audio.setFogDepth(f);
    expect(audio.radio.signal).toBe('dead');
    // The fog caption was shown moments ago, so it is not repeated here.
    expect(texts).toEqual(['[radio clicks on]', '[radio breaking up]', '[radio dies]']);
    texts.length = 0;
    audio.radio.say('Hello?');
    audio.radio.jingle();
    expect(texts).toEqual([]); // nothing is heard on a dead radio
    for (const f of [0.6, 0.4, 0.2, 0]) audio.setFogDepth(f);
    expect(texts).toEqual(['[radio crackles back]']);
    expect(audio.radio.signal).toBe('clear');
    texts.length = 0;
    audio.radio.say('Hello again.');
    audio.radio.say('Bulletin.', { host: 'stranger' });
    audio.radio.jingle();
    audio.radio.off();
    audio.radio.off();
    expect(texts).toEqual(['[Midnight Sunny, on the radio]', '[an unfamiliar voice on the radio]', '[radio jingle]', '[radio clicks off]']);
  });

  it('the story can cut the radio and bring it back', () => {
    const audio = new AudioEngine();
    const texts = listen(audio);
    audio.radio.set('on');
    audio.radio.set('cut');
    expect(audio.radio.mode).toBe('cut');
    audio.radio.say('Nobody hears this.');
    audio.radio.set('static');
    audio.radio.set('on', { caption: false });
    audio.radio.set('off');
    expect(audio.radio.mode).toBe('off');
    expect(texts).toEqual(['[radio clicks on]', '[radio dies]', '[radio crackles back]', '[radio clicks off]']);
  });

  it('weather changes are captioned from update()', () => {
    const audio = new AudioEngine();
    const texts = listen(audio);
    audio.update({ rain: 0.3 });
    audio.update({ rain: 0.9 });
    audio.update({ rain: 0 });
    audio.update({ engineOn: false });
    audio.update({ engineOn: true });
    expect(texts).toEqual(['[rain begins]', '[rain hammers the canopy]', '[rain eases off]', '[engine dies away]', '[engine coughs, then starts]']);
  });

  it('nothing is announced while paused', () => {
    const audio = new AudioEngine();
    const texts = listen(audio);
    audio.update({ paused: true, rain: 1, fogDepth: 1 });
    expect(texts).toEqual([]);
    audio.update({ paused: false });
    expect(texts).toContain('[rain begins]');
  });

  it('the audition override wins over the game, and can be handed back', () => {
    const audio = new AudioEngine();
    audio.update({ rain: 0.2, night: 3 });
    audio.setOverride({ rain: 0.9 });
    audio.update({ rain: 0.1, night: 5 });
    expect(audio.getParams()).toMatchObject({ rain: 0.9, night: 5 });
    audio.setOverride(null);
    expect(audio.getParams().rain).toBe(0.1);
  });

  it('volumes are kept, clamped and readable', () => {
    const audio = new AudioEngine({ volumes: { music: 0.2 } });
    expect(audio.getVolumes().music).toBe(0.2);
    audio.setVolumes({ master: 5, voice: -1, effects: 0.4 });
    expect(audio.getVolumes()).toMatchObject({ master: 1, voice: 0, effects: 0.4, music: 0.2 });
    audio.setMuted(true);
    expect(audio.isMuted).toBe(true);
    expect(audio.getVolumes().master).toBe(1); // muting does not forget the setting
  });

  it('motifs: any spelling, minor characters, optional caption, none for the stranger', () => {
    const audio = new AudioEngine();
    const texts = listen(audio);
    expect(audio.motif('Mama Risi')).toBeCloseTo(motifDuration(MOTIFS['mama-risi']), 5);
    expect(audio.motif('nengi', { tempo: 2 })).toBeCloseTo(motifDuration(MOTIFS.nengi) / 2, 5);
    expect(audio.motif('announcer')).toBe(0);
    expect(audio.motif('zainab')).toBeGreaterThan(1);
    expect(audio.setTheme('felix')).toBeGreaterThan(1);
    expect(audio.setTheme(null)).toBe(0);
    expect(texts).toEqual([]);
    audio.motif('nengi', { caption: true });
    expect(texts).toEqual(['[a tin whistle tune]']);
  });

  it('fetches no recording ahead while there is no sound (before the first touch)', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.reject(new Error('no network in tests')));
    const audio = new AudioEngine({ voiceFiles: { '/v/voices/tari/n01/h-00000001.mp3': 'a', '/v/voices/dauda/n01/h-00000002.mp3': 'b' } });
    audio.prepareVoices([{ character: 'tari', lineId: 'h-00000001' }, { character: 'dauda', lineId: 'h-00000002' }]);
    const said = audio.speak('tari', 'Good evening.', { id: 'h-00000001' });
    await said.ready;
    expect(said.source).toBe('silent');
    expect(fetched).not.toHaveBeenCalled();
    expect(audio.stats().voiceFetch).toEqual({ ahead: 0, late: 0, bytes: 0, played: 0 });
    audio.dispose();
    fetched.mockRestore();
  });

  it('warns once about badly named recordings and ignores them', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const audio = new AudioEngine({ voiceFiles: { '/v/voices/girl/night1/a.ogg': 'x', '/v/voices/girl/n01/ok.ogg': 'y' } });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(audio.stats().recordings).toBe(1);
    expect(audio.stats().recordingProblems).toHaveLength(1);
    warn.mockRestore();
  });
});
