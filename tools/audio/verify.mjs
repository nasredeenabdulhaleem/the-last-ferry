#!/usr/bin/env node
// Checks every generated file by numbers (nobody can hear in CI): it exists,
// it is not silent, it does not clip, its length is near what was asked for,
// its name follows the contract, and a voice line is spoken at a believable
// pace. Reads assets/audio/generated.json. Exit code 1 if anything fails.
//
//   node tools/audio/verify.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from './api.mjs';
import { hashLineId } from '../../src/audio/lineId.ts';

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/audio/generated.json'), 'utf8'));
const captions = fs.readFileSync(path.join(ROOT, 'src/audio/captions.ts'), 'utf8');
const cues = new Set([...captions.matchAll(/^  '?([a-z-]+)'?: \{ caption/gm)].map((m) => m[1]));
const problems = [], warnings = [];
let bytes = 0;
const by = {};

function measure(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-i', file, '-af', 'volumedetect,silencedetect=noise=-55dB:d=0.4', '-f', 'null', '-'], { encoding: 'utf8' });
  const num = (re) => { const m = re.exec(r.stderr); return m ? Number(m[1]) : NaN; };
  const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(r.stderr);
  return {
    seconds: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : NaN,
    mean: num(/mean_volume: (-?[\d.]+) dB/), peak: num(/max_volume: (-?[\d.]+) dB/),
    hz: num(/(\d+) Hz/), stereo: /stereo/.test(r.stderr),
    silent: [...r.stderr.matchAll(/silence_duration: ([\d.]+)/g)].reduce((a, m) => a + Number(m[1]), 0),
  };
}

for (const f of manifest.files) {
  const file = path.join(ROOT, f.path);
  if (!fs.existsSync(file)) { problems.push(`${f.path}: listed but missing`); continue; }
  const m = measure(file);
  bytes += fs.statSync(file).size;
  by[f.kind] = (by[f.kind] ?? 0) + 1;
  const bad = (msg) => problems.push(`${f.path}: ${msg}`);
  const warn = (msg) => warnings.push(`${f.path}: ${msg}`);
  if (!(m.peak > -40)) bad(`silent or nearly silent (peak ${m.peak} dB)`);
  if (m.peak > -0.5) bad(`clipping risk (peak ${m.peak} dB)`);
  if (m.hz !== 44100) bad(`sample rate ${m.hz}`);
  if (f.kind === 'sfx' || f.kind === 'sfx-derived') {
    const base = path.basename(f.path).replace(/\.mp3$/, '').replace(/\.\d+$/, '');
    if (!cues.has(base)) bad(`"${base}" is not a cue id in CAPTIONS`);
    if (base !== f.cue) bad(`file name and cue differ (${f.cue})`);
    if (m.stereo) bad('a one-shot should be mono');
    if (f.askedSeconds && m.seconds < f.askedSeconds * 0.35) warn(`much shorter than asked: ${m.seconds.toFixed(2)} s of ${f.askedSeconds} s (silence was trimmed: the sound itself is short)`);
    if (f.askedSeconds && m.seconds > f.askedSeconds + 0.3) bad(`longer than asked: ${m.seconds} s of ${f.askedSeconds} s`);
    if (m.silent > m.seconds * 0.5) warn(`${m.silent.toFixed(2)} s of ${m.seconds.toFixed(2)} s is under -55 dB`);
  }
  if (f.kind === 'loop') {
    if (Math.abs(m.seconds - f.askedSeconds) > 0.3) bad(`loop length ${m.seconds} s, asked ${f.askedSeconds} s`);
    if (m.silent > 0) warn(`a loop with ${m.silent.toFixed(2)} s of silence in it`);
  }
  if (f.kind === 'voice') {
    const folder = f.folder ?? (f.night >= 1 && f.night <= 12 ? 'n' + String(f.night).padStart(2, '0') : 'epilogue');
    const want = `assets/audio/voices/${f.character}/${folder}/${f.lineId}.mp3`;
    if (f.path !== want) bad(`path should be ${want}`);
    if (f.lineId.startsWith('h-') && hashLineId(f.text) !== f.lineId) bad(`id does not match the hash of the text (${hashLineId(f.text)})`);
    if (m.stereo) bad('a voice line should be mono');
    // Words as they are said: "Ninety-eight. Ninety-nine. One hun—" is six, not four.
    const words = String(f.text).split(/[\s\-\u2013\u2014]+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length || f.words;
    const wps = words / m.seconds;
    // One to three words ("No.", "Dauda. Ticket.") are mostly breath and full stops: judged by length, not by pace.
    if (words <= 3) {
      // Each stop inside the line ("Ninety— God. Ninety.") is a breath of its own.
      const stops = (String(f.text).match(/[.!?\u2014\u2026]+/g) ?? []).length;
      if (m.seconds < 0.2 || m.seconds > 0.7 + 0.75 * words + 0.4 * Math.max(0, stops - 1)) bad(`${words} word(s) in ${m.seconds} s: cut off, or padded with silence or extra speech`);
    } else if (wps < 1.2 || wps > 4.5) bad(`${wps.toFixed(2)} words a second (${words} words in ${m.seconds} s): cut off, or padded with silence or extra speech`);
    else if (words > 3 && (wps < 1.6 || wps > 3.7)) warn(`${wps.toFixed(2)} words a second (${words} words in ${m.seconds.toFixed(2)} s)`);
    if (m.silent > 1.2) warn(`${m.silent.toFixed(2)} s of pauses`);
    if (m.peak > -2.5) warn(`peak ${m.peak} dB (the README asks for under -3)`);
  }
}

// Files on disk that the manifest does not know.
const listed = new Set(manifest.files.map((f) => f.path));
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(mp3|ogg|m4a|wav)$/.test(e.name) && !listed.has(path.relative(ROOT, p))) warnings.push(`${path.relative(ROOT, p)}: on disk but not in generated.json`);
  }
})(path.join(ROOT, 'assets/audio'));

if (!process.argv.includes('--warnings')) {
  const voiceWarnings = warnings.filter((w) => w.startsWith('assets/audio/voices/'));
  if (voiceWarnings.length > 40) {
    const kept = warnings.filter((w) => !w.startsWith('assets/audio/voices/'));
    warnings.length = 0;
    warnings.push(...kept, `${voiceWarnings.length} warnings about voice lines (pace, pauses, peak): run with --warnings to list them`);
  }
}
console.log(`files: ${manifest.files.length} (${Object.entries(by).map(([k, v]) => `${v} ${k}`).join(', ')}), ${(bytes / 1048576).toFixed(2)} MB`);
for (const w of warnings) console.log('warn  ' + w);
for (const p of problems) console.log('FAIL  ' + p);
console.log(problems.length ? `${problems.length} problem(s)` : 'ok: no problems');
process.exit(problems.length ? 1 : 0);
