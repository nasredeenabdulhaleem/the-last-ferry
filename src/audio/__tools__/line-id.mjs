#!/usr/bin/env node
/**
 * Prints where a recording for a line must be saved.
 *
 *   node src/audio/__tools__/line-id.mjs <character> <night> "<the line>" [id-tag]
 *   node src/audio/__tools__/line-id.mjs girl 1 "You said you'd wait for me."
 *   node src/audio/__tools__/line-id.mjs sunny any "Good evening, Kelewe." n1-sunny-open
 *
 * <night> is 1..12, "epilogue" or "any". Needs Node 22.18 or newer (it loads
 * the TypeScript source directly).
 */
import { lineIdFromTags, hashLineId, normalizeLineText } from '../lineId.ts';

const [character, night, text, tag] = process.argv.slice(2);
if (!character || !night || text === undefined) {
  console.error('usage: line-id.mjs <character> <night> "<the line>" [id-tag]');
  process.exit(1);
}
const folder = /^\d+$/.test(night) ? 'n' + String(Number(night)).padStart(2, '0') : night;
const id = (tag ? lineIdFromTags(['id:' + tag]) : null) ?? hashLineId(text);
console.log(`text as hashed: "${normalizeLineText(text)}"`);
console.log(`line id:        ${id}`);
console.log(`save as:        assets/audio/voices/${character.toLowerCase()}/${folder}/${id}.ogg   (or .m4a .mp3 .wav)`);
