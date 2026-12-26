/**
 * Sound for The Last Ferry. Every sound can be made in code (Web Audio), and
 * is, unless a sound file for it has been put in assets/audio/sfx/ (the
 * naming rule is at the top of samples.ts) or a recording of a line in
 * assets/audio/voices/. Remove the files and the game sounds as it did.
 *
 * Use:
 *
 *   import { createAudio } from './audio';
 *
 *   const audio = createAudio();              // safe anywhere; silent until the first touch
 *   audio.on('caption', (c) => showCaption(c.text, c.duration));
 *
 *   // every frame, with whatever the game knows:
 *   audio.update({ speed, throttle, lean, waveScale, rain, wind, fogDepth,
 *                  shoreProximity: { old, far }, weather, night, paused });
 *
 *   audio.cue('bell');                         // a named sound, with its caption
 *   audio.motif('nengi', { distance: 0.9 });   // a character's phrase, far away
 *   const line = audio.speak('dauda', text, { tags });   // murmur or recording
 *   revealText(text, line.duration);
 *
 *   audio.radio.on();  audio.radio.jingle();  audio.radio.say('Good evening, Kelewe.');
 *   audio.setFogDepth(1);                      // the radio dies and sound goes close
 *
 *   audio.setVolume('music', 0.5);             // master, music, ambience, effects, voice, radio
 *   audio.dispose();
 *
 * To plug it into the game (src/game/ports.ts), wrap it:
 *
 *   createGame({ world, audio: createAudioPort(audio), saves, loader });
 *
 * Where things live:
 *   port.ts       the AudioPort the game expects, and the story's sfx ids
 *   captions.ts   every cue and its caption
 *   motifs.ts     the mode and every character's phrase
 *   murmur.ts     every character's voice, and how text becomes a murmur
 *   lineId.ts     how a line gets the id that names its recording
 *   state.ts      how game values become levels; fog; radio; thunder
 *   score.ts      what the score plays on each night
 *   buffers.ts    the stored sounds (bell, engine, frogs, rain, thunder...)
 *   samples.ts    sound files in place of synthesized sounds: the naming rule, lookup, loading
 *   audition.ts   a panel of buttons and sliders to try everything
 */
import { AudioEngine, type AudioEngineOptions } from './engine';
import { SFX_FILE_URLS } from './sampleGlob';
import { VOICE_FILE_URLS } from './voiceGlob';

export { AudioEngine } from './engine';
export type {
  AudioEngineOptions,
  CueOptions,
  EngineEvents,
  EngineState,
  EngineStats,
  MotifCueOptions,
  RadioApi,
  SpeakOptions,
  SpeechHandle,
} from './engine';
export { CAPTIONS, CUE_NAMES, isCueName, type CaptionEvent, type CueName } from './captions';
export { CHARACTER_IDS, resolveCharacter, speakerKey, type CharacterId } from './characters';
export { STORY_SFX, createAudioPort, storySfx, type GameAudioPort } from './port';
export type { RadioMode } from './radio';
export { MOTIFS, MOTIF_IDS, type Motif, type MotifId } from './motifs';
export { voiceLineId } from './lineId';
export { expectedVoicePath, type NightKey } from './voiceFiles';
export { LOOP_NAMES, SampleIndex, parseSamplePath, pickTake, type LoopName, type SampleFile } from './samples';
export { BUS_NAMES, DEFAULT_VOLUMES, type BusName, type UpdateParams, type Volumes } from './state';
export { planMurmur, type MurmurPlan } from './murmur';

/**
 * Make the game's sound engine. It never throws: without Web Audio you get
 * the same object, silent, with captions and timings still working. Any
 * recordings in assets/audio/voices/ are picked up automatically.
 */
export function createAudio(opts: AudioEngineOptions = {}): AudioEngine {
  return new AudioEngine({ voiceFiles: VOICE_FILE_URLS, sfxFiles: SFX_FILE_URLS, ...opts });
}
