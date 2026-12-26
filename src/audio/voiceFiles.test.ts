import { describe, expect, it } from 'vitest';
import { resolveCharacter, speakerKey } from './characters';
import { hashLineId, lineIdFromTags, normalizeLineText, slugifyId, voiceLineId } from './lineId';
import { VoiceLibrary, expectedVoicePath, nightFolder, parseVoicePath } from './voiceFiles';
import { VOICE_FILE_URLS } from './voiceGlob';

describe('line ids', () => {
  it('come from an id tag when there is one', () => {
    expect(voiceLineId('anything', ['speaker:girl', 'id:n01-girl-wait'])).toBe('n01-girl-wait');
    expect(lineIdFromTags(['# id: N1 Girl / Wait for me'])).toBe('n1-girl-wait-for-me');
    expect(lineIdFromTags(['ID:Risi_Fish'])).toBe('risi-fish');
    expect(lineIdFromTags(['idle:yes', 'sfx:bell'])).toBeNull();
    expect(lineIdFromTags(['id:///'])).toBeNull();
    expect(lineIdFromTags(null)).toBeNull();
  });

  it('otherwise are a stable hash of the words', () => {
    // If this value changes, every recording named by hash is orphaned. Do not change the rule.
    expect(hashLineId("You said you'd wait for me.")).toBe('h-524ea142');
    expect(voiceLineId("You said you'd wait for me.", [])).toBe('h-524ea142');
    expect(hashLineId('')).toBe('h-811c9dc5');
    expect(hashLineId('No.')).toMatch(/^h-[0-9a-f]{8}$/);
  });

  it('ignore punctuation, capitals, spacing, accents and curly quotes; notice words', () => {
    const id = hashLineId("You said you'd wait for me.");
    expect(hashLineId('you said you’d   wait for me')).toBe(id);
    expect(hashLineId('YOU SAID YOUD WAIT, FOR ME!')).toBe(id);
    expect(hashLineId('You said you would wait for me.')).not.toBe(id);
    expect(normalizeLineText('Égùn — “No.”')).toBe('egun no');
    expect(slugifyId('  N01 / Girl_Wait ')).toBe('n01-girl-wait');
  });
});

describe('speaker names', () => {
  it('accept the story ids and prefixes', () => {
    expect(resolveCharacter('MAMA RISI')).toBe('mama-risi');
    expect(resolveCharacter('risi')).toBe('mama-risi');
    expect(resolveCharacter('mama_risi')).toBe('mama-risi');
    expect(resolveCharacter('Midnight Sunny')).toBe('sunny');
    expect(resolveCharacter('halima2')).toBe('halima');
    expect(resolveCharacter('OTHER TARI')).toBe('tari');
    expect(resolveCharacter('announcer')).toBe('stranger');
    expect(resolveCharacter('zainab')).toBe('stranger');
    expect(speakerKey('zainab')).toBe('zainab');
    expect(speakerKey('PAPA EBI')).toBe('papa-ebi');
    expect(speakerKey('')).toBe('stranger');
  });
});

describe('voice files', () => {
  it('the real folder loads, even when empty', () => {
    expect(typeof VOICE_FILE_URLS).toBe('object');
    const lib = new VoiceLibrary(VOICE_FILE_URLS);
    expect(lib.problems).toEqual([]);
  });

  it('reads paths that follow the rule', () => {
    expect(parseVoicePath('../../assets/audio/voices/girl/n01/h-524ea142.ogg')).toEqual({
      character: 'girl',
      night: 'n01',
      lineId: 'h-524ea142',
      ext: 'ogg',
    });
    expect(parseVoicePath('/x/voices/sunny/any/n1-open.m4a')).toMatchObject({ character: 'sunny', night: 'any' });
    expect(parseVoicePath('/x/voices/zainab/epilogue/a.wav')).toMatchObject({ character: 'zainab', night: 'epilogue' });
  });

  it('says what is wrong with the others', () => {
    for (const bad of [
      'voices/girl/night1/a.ogg',
      'voices/girl/n13/a.ogg',
      'voices/girl/n1/a.ogg',
      'voices/Girl/n01/a.ogg',
      'voices/girl/n01/Wait For Me.ogg',
      'voices/girl/n01/a.flac',
      'voices/girl/a.ogg',
      'voices/README.md',
    ]) {
      expect('error' in parseVoicePath(bad), bad).toBe(true);
    }
  });

  it('finds the best file: this night first, each format in order, then any', () => {
    const lib = new VoiceLibrary({
      '/v/voices/girl/n01/wait.mp3': 'a.mp3',
      '/v/voices/girl/n01/wait.ogg': 'a.ogg',
      '/v/voices/girl/any/wait.m4a': 'any.m4a',
      '/v/voices/girl/any/no.wav': 'no.wav',
      '/v/voices/girl/oops/x.ogg': 'bad',
    });
    expect(lib.size).toBe(4);
    expect(lib.problems).toHaveLength(1);
    expect(lib.find('girl', 1, 'wait').map((f) => f.url)).toEqual(['a.ogg', 'a.mp3', 'any.m4a']);
    expect(lib.find('girl', 7, 'wait').map((f) => f.url)).toEqual(['any.m4a']);
    expect(lib.find('girl', 'epilogue', 'no').map((f) => f.url)).toEqual(['no.wav']);
    expect(lib.find('girl', 1, 'missing')).toEqual([]);
    expect(lib.find('nengi', 1, 'wait')).toEqual([]);
    expect(new VoiceLibrary().find('girl', 1, 'wait')).toEqual([]);
  });

  it('names folders and expected files', () => {
    expect(nightFolder(1)).toBe('n01');
    expect(nightFolder(12)).toBe('n12');
    expect(nightFolder(99)).toBe('n12');
    expect(nightFolder('any')).toBe('any');
    expect(expectedVoicePath('mama-risi', 2, 'h-00000000')).toBe('assets/audio/voices/mama-risi/n02/h-00000000.ogg');
  });
});
