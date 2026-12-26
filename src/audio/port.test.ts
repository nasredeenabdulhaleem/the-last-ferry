import { describe, expect, it } from 'vitest';
import { isCueName } from './captions';
import { AudioEngine } from './engine';
import { STORY_SFX, createAudioPort, storySfx } from './port';

const INK = import.meta.glob<string>('../../story/*.ink', { query: '?raw', import: 'default', eager: true });
function storyIds(tag: string): string[] {
  const ids = new Set<string>();
  for (const text of Object.values(INK)) {
    for (const m of text.matchAll(new RegExp(`#\\s*${tag}:([a-z0-9_]+)`, 'g'))) ids.add(m[1] as string);
  }
  return [...ids].sort();
}

describe('story sfx ids', () => {
  it('every alias points at a real cue', () => {
    for (const entry of Object.values(STORY_SFX)) if (entry.cue) expect(isCueName(entry.cue)).toBe(true);
  });

  it('maps by name, by alias, by guess, or not at all', () => {
    expect(storySfx('boots_knock')).toMatchObject({ cue: 'boots-knock', guessed: false });
    expect(storySfx('paper_crisp')).toMatchObject({ cue: 'banknote', guessed: false });
    expect(storySfx('church_bell_far')).toMatchObject({ cue: 'bell', guessed: true, gain: 0.6 });
    expect(storySfx('xyzzy')).toBeNull();
  });

  it('every sfx id the story uses makes some sound', () => {
    const ids = storyIds('sfx');
    const silent = ids.filter((id) => !storySfx(id));
    const guessed = ids.filter((id) => storySfx(id)?.guessed);
    if (guessed.length) console.info(`story sfx played with a stand-in (${guessed.length}/${ids.length}): ${guessed.join(', ')}`);
    expect(silent).toEqual([]);
  });
});

describe('the game port', () => {
  it('has the methods the game calls and never throws without Web Audio', () => {
    const engine = new AudioEngine({ autoUnlock: false });
    const port = createAudioPort(engine);
    const captions: string[] = [];
    const off = port.onCaption((c) => captions.push(c.text));
    port.unlock();
    port.setNight(3);
    port.setPhase('recap');
    port.setPhase('crossing');
    port.setVolumes({ master: 1, music: 0.5, ambience: 0.5, effects: 0.5, voices: 0.25 });
    expect(engine.getVolumes()).toMatchObject({ music: 0.5, effects: 0.5, voice: 0.25, radio: 0.25 });
    port.radio('on');
    port.radio('static');
    port.radio('cut');
    port.radio('off');
    port.music('risi');
    port.music('zainab');
    port.music(null);
    port.sfx('bell_twice');
    port.sfx('no_such_thing_xyzzy');
    expect(port.unknownSfx).toEqual(['no_such_thing_xyzzy']);
    port.speak({ speakerId: 'risi', text: 'My waist.', lineId: 'h-00000000', radio: false, lost: false, durationMs: 900 });
    port.speak({ speakerId: 'sunny', text: 'Good evening.', lineId: 'h-00000001', radio: true, lost: false, durationMs: 900 });
    port.stopSpeech();
    port.bell();
    port.setPaused(true);
    port.setPaused(false);
    // Story sounds carry their own SOUND: line, so the port adds no caption for them; the bell is the player's.
    expect(captions).toEqual(['[bell]']);
    off();
    engine.dispose();
    port.bell();
    port.sfx('pencil');
  });
});
