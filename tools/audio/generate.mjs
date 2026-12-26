#!/usr/bin/env node
// Generates the game's recorded sounds with ElevenLabs and post-processes
// them with ffmpeg. Re-runnable: a file that already exists is skipped, and
// the untouched API output is kept in tools/audio/raw/ so post-processing can
// be redone without spending credits.
//
//   node tools/audio/generate.mjs --dry-run                 what would be made, and what it would cost
//   node tools/audio/generate.mjs --budget 500              spend at most 500 credits in this run
//   node tools/audio/generate.mjs --budget 500 --floor 2500 ...and never let the balance fall under 2500
//   node tools/audio/generate.mjs --only bell,creak         only these cues (derived cues follow their source)
//   node tools/audio/generate.mjs --sfx | --voices          one category
//   node tools/audio/generate.mjs --voices --nights 1,2     radio lines of these nights (default: voices.json)
//   node tools/audio/generate.mjs --reprocess               redo post-processing from tools/audio/raw (no API)
//   node tools/audio/generate.mjs --manifest                only rewrite assets/audio/GENERATED.md + generated.json
//
// The key is read from .env (ELEVEN_LABS_API_KEY) by api.mjs and is never
// printed. Without --budget nothing is sent to the API.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { ROOT, getJson, postAudio, subscription } from './api.mjs';

const args = process.argv.slice(2);
const flag = (name) => args.includes('--' + name);
const value = (name) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : undefined; };
const DRY = flag('dry-run');
const REPROCESS = flag('reprocess');
const MANIFEST_ONLY = flag('manifest');
const BUDGET = value('budget') === undefined ? 0 : Number(value('budget'));
const FLOOR = value('floor') === undefined ? 0 : Number(value('floor'));
const ONLY = value('only') ? new Set(value('only').split(',')) : null;
const DO_SFX = flag('sfx') || !flag('voices');
const DO_VOICES = flag('voices') || !flag('sfx');

const here = (...p) => path.join(ROOT, 'tools/audio', ...p);
const SFX = JSON.parse(fs.readFileSync(here('sfx.json'), 'utf8'));
const VOICES = JSON.parse(fs.readFileSync(here('voices.json'), 'utf8'));
const NIGHTS = (value('nights') ? value('nights').split(',').map(Number) : VOICES.nights);
const MANIFEST = path.join(ROOT, 'assets/audio/generated.json');
const manifest = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : { files: [], spend: [] };
const today = new Date().toISOString().slice(0, 10);

// ---- ffmpeg ---------------------------------------------------------------
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
function ffmpeg(a) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-y', ...a], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('ffmpeg failed: ' + r.stderr.split('\n').slice(-6).join('\n'));
  return r.stderr;
}
function probe(file) {
  const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,bit_rate:stream=sample_rate,channels,codec_name', '-of', 'json', file], { encoding: 'utf8' }));
  const err = ffmpeg(['-i', file, '-af', 'volumedetect', '-f', 'null', '-']);
  const num = (re) => { const m = re.exec(err); return m ? Number(m[1]) : null; };
  return {
    seconds: Math.round(Number(j.format.duration) * 1000) / 1000,
    sampleRate: Number(j.streams[0].sample_rate), channels: j.streams[0].channels, codec: j.streams[0].codec_name,
    kbps: Math.round(Number(j.format.bit_rate) / 1000),
    meanDb: num(/mean_volume: (-?[\d.]+|-inf) dB/), peakDb: num(/max_volume: (-?[\d.]+) dB/),
    bytes: fs.statSync(file).size,
  };
}
/** Integrated loudness (LUFS) and true peak (dBFS) of what a filter chain produces. */
function loudness(inputs, graph) {
  const a = [];
  for (const i of inputs) a.push(...i);
  const err = ffmpeg([...a, '-filter_complex', `${graph},loudnorm=print_format=json[o]`, '-map', '[o]', '-f', 'null', '-']);
  const m = /\{[^{}]*"input_i"[^{}]*\}/.exec(err);
  const j = m ? JSON.parse(m[0]) : {};
  return { i: Number(j.input_i), tp: Number(j.input_tp) };
}
/**
 * Runs `graph` (a filter_complex ending in an unlabelled output), then sets
 * the level: `level` LUFS, with the peak held under -3 dBFS. Very short or
 * very quiet clips, which cannot be measured in LUFS, are set by peak alone.
 */
function render(inputs, graph, out, { level, bitrate = '96k', channels = 1 }) {
  const { i, tp } = loudness(inputs, graph);
  let gain = Number.isFinite(i) && i > -60 ? level - i : -3 - tp;
  if (Number.isFinite(tp)) gain = Math.min(gain, -3 - tp);
  if (!Number.isFinite(gain)) gain = 0;
  const a = [];
  for (const x of inputs) a.push(...x);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  ffmpeg([...a, '-filter_complex', `${graph},volume=${gain.toFixed(2)}dB,asetnsamples=n=1152:p=0[o]`, '-map', '[o]', '-ac', String(channels), '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', bitrate, '-map_metadata', '-1', out]);
}
/**
 * Trim silence at both ends (the cut points are measured first, so a sound
 * with pauses inside it, such as three drips, is kept whole), then short fades.
 */
function trimGraph(file, { fadeIn = 0.004, tail = 0.1, endPad = 0.02, threshold = -48 }) {
  const err = ffmpeg(['-i', file, '-af', `silencedetect=noise=${threshold}dB:d=0.01`, '-f', 'null', '-']);
  const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(err);
  const total = d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0;
  const starts = [...err.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Math.max(0, Number(m[1])));
  const ends = [...err.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  let from = 0, to = total;
  if (starts.length && starts[0] <= 0.002 && ends.length) from = ends[0];
  const last = starts.length - 1;
  if (last >= 0 && (ends[last] === undefined || ends[last] >= total - 0.03)) to = starts[last];
  if (!(to - from > 0.03)) { from = 0; to = total; }            // all "silence": leave it alone, verify.mjs will say so
  from = Math.max(0, from - 0.003);
  to = Math.min(total, to + Math.max(0.03, Math.min(tail, 0.15)));
  const len = to - from;
  const out = Math.min(tail, len * 0.5);
  return `[0:a]aformat=channel_layouts=mono,atrim=start=${from.toFixed(4)}:end=${to.toFixed(4)},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=${Math.min(fadeIn, len * 0.3).toFixed(4)},afade=t=out:st=${(len - out).toFixed(4)}:d=${out.toFixed(4)},apad=pad_dur=${endPad}`;
}

// ---- the plan -------------------------------------------------------------
const sfxName = (e) => e.cue + (e.variant && e.variant > 1 ? '.' + e.variant : '');
const promptOf = (e) => e.text + (e.bare ? '' : SFX.suffix ?? '');
const wanted = (cue) => !ONLY || ONLY.has(cue);
const plan = [];
if (DO_SFX) {
  for (const e of SFX.generate) {
    if (!wanted(e.cue)) continue;
    const name = sfxName(e);
    plan.push({
      kind: 'sfx', entry: e, name,
      out: `assets/audio/sfx/${name}.mp3`, raw: `tools/audio/raw/sfx/${name}.mp3`,
      cost: Math.ceil(e.seconds * SFX.creditsPerSecond),
    });
  }
  for (const e of SFX.loops ?? []) {
    if (!wanted(e.name) && !(ONLY && ONLY.has('loops'))) continue;
    plan.push({
      kind: 'loop', entry: e, name: 'loops/' + e.name,
      out: `assets/audio/sfx/loops/${e.name}.mp3`, raw: `tools/audio/raw/sfx/loops/${e.name}.mp3`,
      cost: Math.ceil(e.seconds * SFX.creditsPerSecond),
    });
  }
}
let radioLines = [];
if (DO_VOICES) {
  const file = here('radio-lines.json');
  if (!fs.existsSync(file)) console.log('voices: tools/audio/radio-lines.json is missing; run `node tools/audio/radio-lines.mjs` first');
  else radioLines = JSON.parse(fs.readFileSync(file, 'utf8')).lines.filter((l) => NIGHTS.includes(l.night) && VOICES.characters[l.character]);
  for (const l of radioLines) {
    if (ONLY && !ONLY.has(l.id) && !ONLY.has(l.character)) continue;
    const c = VOICES.characters[l.character];
    const rel = `${l.character}/${l.folder}/${l.id}.mp3`;
    plan.push({
      kind: 'voice', line: l, character: c, name: rel,
      out: `assets/audio/voices/${rel}`, raw: `tools/audio/raw/voices/${rel}`,
      cost: Math.ceil(l.text.length * (c.creditsPerChar ?? VOICES.creditsPerChar)),
    });
  }
}
const abs = (p) => path.join(ROOT, p);
for (const p of plan) {
  p.haveOut = fs.existsSync(abs(p.out));
  p.haveRaw = fs.existsSync(abs(p.raw));
  p.call = !p.haveRaw && !(p.haveOut && !REPROCESS);
}
const toCall = plan.filter((p) => p.call);
const planned = toCall.reduce((a, p) => a + p.cost, 0);

function record(entry) {
  const i = manifest.files.findIndex((f) => f.path === entry.path);
  if (i >= 0) manifest.files[i] = { ...manifest.files[i], ...entry };
  else manifest.files.push(entry);
}

// ---- the manifest ---------------------------------------------------------
function writeManifest() {
  manifest.files.sort((a, b) => a.path.localeCompare(b.path));
  manifest.note = 'Written by tools/audio/generate.mjs. One entry per generated file.';
  fs.mkdirSync(path.dirname(MANIFEST), { recursive: true });
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
  const files = manifest.files;
  const total = files.reduce((a, f) => a + (f.bytes ?? 0), 0);
  const credits = files.reduce((a, f) => a + (f.credits ?? 0), 0);
  const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const md = [];
  md.push('# Generated audio', '');
  md.push('Every file listed here was generated with [ElevenLabs](https://elevenlabs.io) under the owner\'s own account, by `tools/audio/generate.mjs`, and then trimmed, faded, levelled and encoded with ffmpeg. The prompts and texts are below, so any file can be made again or replaced.', '');
  md.push('**Licence.** The licence for ElevenLabs output depends on the plan the account was on when the file was generated. The tier the API reported at generation time is in the table (`tier`). Check that tier\'s terms (commercial use, attribution) before release, and list these files in `CREDITS.md`.', '');
  md.push('**Nobody has listened to these files.** They were checked by numbers only (length, level, no clipping, not silent). Judge them by ear before shipping; delete any file you do not like and the game falls back to its synthesized sound (or the murmur, for a voice).', '');
  md.push(`Totals: ${files.length} files, ${(total / 1048576).toFixed(2)} MB, ${credits} credits.`, '');
  md.push('This file is written by the tool. `generated.json` beside it holds the same list for programs.', '');
  const sfx = files.filter((f) => f.kind === 'sfx' || f.kind === 'sfx-derived');
  if (sfx.length) {
    md.push('## Sound effects (`assets/audio/sfx/<cue>[.<n>].mp3`)', '');
    md.push('The name is the cue id from `CAPTIONS` in `src/audio/captions.ts`. `<cue>.2.mp3`, `<cue>.3.mp3` are alternative takes of the same cue. All are one-shots, mono, 44.1 kHz; none is a loop.', '');
    md.push('| File | Cue | Made from | Model | s | kB | LUFS target | mean / peak dB | Credits | Tier | Date |', '|---|---|---|---|---|---|---|---|---|---|---|');
    for (const f of sfx) {
      const from = f.kind === 'sfx' ? `prompt: "${esc(f.prompt)}" (asked for ${f.askedSeconds} s)` : `ffmpeg, from ${f.derivedFrom.map((d) => '`' + d + '`').join(', ')}: ${esc(f.how)}`;
      md.push(`| \`${path.basename(f.path)}\` | ${f.cue} | ${from} | ${f.model ?? '-'} | ${f.seconds} | ${(f.bytes / 1000).toFixed(0)} | ${f.level} | ${f.meanDb} / ${f.peakDb} | ${f.credits ?? 0} | ${f.tier ?? '-'} | ${f.date} |`);
    }
    md.push('');
  }
  const loops = files.filter((f) => f.kind === 'loop');
  if (loops.length) {
    md.push('## Ambience loops (`assets/audio/sfx/loops/<name>.mp3`)', '');
    md.push('Continuous beds, generated with the API\'s `loop` option so the end meets the start. These are NOT cues and nothing plays them until the sound engine is given a sample path for its ambience layers. MP3 adds a few milliseconds of padding at each end, so loop them with a short overlap (two sources, about half a second of crossfade) and not with a bare `loop = true`.', '');
    md.push('| File | Meant for | Prompt | Model | s | ch | kB | LUFS target | mean / peak dB | Credits | Tier | Date |', '|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const f of loops) md.push(`| \`loops/${path.basename(f.path)}\` | ${esc(f.use)} | "${esc(f.prompt)}" | ${f.model} | ${f.seconds} | ${f.channels} | ${(f.bytes / 1000).toFixed(0)} | ${f.level} | ${f.meanDb} / ${f.peakDb} | ${f.credits ?? 0} | ${f.tier ?? '-'} | ${f.date} |`);
    md.push('');
  }
  const voices = files.filter((f) => f.kind === 'voice');
  if (voices.length) {
    md.push('## Radio voices (`assets/audio/voices/<character>/<night>/<line-id>.mp3`)', '');
    md.push('Named by the rule in `assets/audio/voices/README.md`; the ids come from the game\'s own hash (`src/audio/lineId.ts`) over the text the compiled story speaks. Rendered clean and dry: the game adds the radio speaker and static. The voices are shared ElevenLabs Voice Library voices; nobody was cloned.', '');
    md.push('| File | Night | Text | Voice | Model | s | words/s | kB | mean / peak dB | Credits | Tier | Date |', '|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const f of voices) {
      md.push(`| \`${f.path.replace('assets/audio/voices/', '')}\` | ${f.night} | ${esc(f.text)} | ${esc(f.voice)} | ${f.model} | ${f.seconds} | ${f.wordsPerSecond} | ${(f.bytes / 1000).toFixed(0)} | ${f.meanDb} / ${f.peakDb} | ${f.credits ?? 0} | ${f.tier ?? '-'} | ${f.date} |`);
    }
    md.push('');
  }
  if (manifest.spend?.length) {
    md.push('## Runs', '', 'Credits are what the API reported for each call (its `character-cost` header). The account balance shown by the API lags a minute or two behind, so the balance columns are only a rough cross-check.', '', '| Date | Tier | Calls | Credits (per-call headers) | Balance read before | Balance read after |', '|---|---|---|---|---|---|');
    for (const s of manifest.spend) md.push(`| ${s.date} | ${s.tier} | ${s.calls} | ${s.countedByHeaders} | ${s.before} | ${s.after} |`);
    md.push('', `Total: ${manifest.spend.reduce((a, s) => a + s.countedByHeaders, 0)} credits in ${manifest.spend.reduce((a, s) => a + s.calls, 0)} calls.`);
    md.push('');
  }
  fs.writeFileSync(path.join(ROOT, 'assets/audio/GENERATED.md'), md.join('\n'));
}

// ---- post-processing ------------------------------------------------------
function processSfx(p) {
  const e = p.entry;
  render([['-i', abs(p.raw)]], trimGraph(abs(p.raw), { fadeIn: e.fadeIn, tail: e.tail }), abs(p.out), { level: e.level });
  const v = probe(abs(p.out));
  record({ path: p.out, kind: 'sfx', cue: e.cue, variant: e.variant ?? 1, prompt: promptOf(e), askedSeconds: e.seconds, model: p.model ?? SFX.model, promptInfluence: SFX.promptInfluence, level: e.level, loop: false, ...v, date: today, ...(p.spent !== undefined ? { credits: p.spent, tier: p.tier } : {}) });
  return v;
}
function processLoop(p) {
  // No trimming and no fades: the API made the two ends meet, and any cut would break the seam.
  const e = p.entry;
  render([['-i', abs(p.raw)]], '[0:a]anull', abs(p.out), { level: e.level, channels: e.stereo ? 2 : 1, bitrate: e.stereo ? '128k' : '96k' });
  const v = probe(abs(p.out));
  record({ path: p.out, kind: 'loop', name: e.name, use: e.use, prompt: promptOf(e), askedSeconds: e.seconds, model: SFX.model, promptInfluence: SFX.promptInfluence, level: e.level, loop: true, ...v, date: today, ...(p.spent !== undefined ? { credits: p.spent, tier: p.tier } : {}) });
  return v;
}
function processVoice(p) {
  render([['-i', abs(p.raw)]], trimGraph(abs(p.raw), { fadeIn: 0.006, tail: 0.04, endPad: 0.08, threshold: -50 }), abs(p.out), { level: VOICES.level, bitrate: '40k' });
  const v = probe(abs(p.out));
  const words = p.line.text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  record({ path: p.out, kind: 'voice', character: p.line.character, night: p.line.night, lineId: p.line.id, text: p.line.text, voice: p.voiceName ?? p.character.voice, model: p.character.model ?? VOICES.model, settings: p.character.settings, level: VOICES.level, words, wordsPerSecond: Math.round((words / v.seconds) * 100) / 100, ...v, date: today, ...(p.spent !== undefined ? { credits: p.spent, tier: p.tier } : {}) });
  return v;
}
function derive() {
  for (const d of SFX.derive) {
    if (!wanted(d.cue) && !d.from.some(wanted)) continue;
    const out = `assets/audio/sfx/${d.cue}.mp3`;
    const sources = d.from.map((c) => `assets/audio/sfx/${c}.mp3`);
    if (!sources.every((s) => fs.existsSync(abs(s)))) { console.log(`derive ${d.cue}: skipped, source missing (${d.from.join(', ')})`); continue; }
    if (fs.existsSync(abs(out)) && !REPROCESS) continue;
    if (DRY) { console.log(`derive ${d.cue}: would be made from ${d.from.join(', ')} (no credits)`); continue; }
    const input = d.loopTo ? ['-stream_loop', '-1', '-t', String(d.loopTo), '-i', abs(sources[0])] : ['-i', abs(sources[0])];
    render([input], d.graph, abs(out), { level: d.level });
    const v = probe(abs(out));
    record({ path: out, kind: 'sfx-derived', cue: d.cue, derivedFrom: d.from.map((c) => c + '.mp3'), how: d.how, level: d.level, loop: false, ...v, date: today, credits: 0 });
    console.log(`derive ${d.cue}: ${v.seconds}s mean ${v.meanDb} peak ${v.peakDb}`);
  }
}

// ---- run ------------------------------------------------------------------
async function main() {
  if (MANIFEST_ONLY) { writeManifest(); return; }
  console.log(`plan: ${plan.length} files (${plan.filter((p) => p.kind === 'sfx').length} sfx, ${plan.filter((p) => p.kind === 'loop').length} loops, ${plan.filter((p) => p.kind === 'voice').length} voice lines); ${toCall.length} need the API, about ${planned} credits; ${plan.filter((p) => p.haveOut).length} already exist`);
  if (DRY) {
    for (const p of plan) console.log(`${p.call ? 'CALL' : p.haveOut && !REPROCESS ? 'have' : 'proc'}  ${String(p.cost).padStart(4)}  ${p.out}`);
    if (DO_SFX) derive();
    if (DO_VOICES) {
      const all = fs.existsSync(here('radio-lines.json')) ? JSON.parse(fs.readFileSync(here('radio-lines.json'), 'utf8')).lines : [];
      const per = (c) => all.filter((l) => l.character === c).reduce((a, l) => a + Math.ceil(l.text.length * (VOICES.characters[c].creditsPerChar ?? VOICES.creditsPerChar)), 0);
      console.log(`all twelve nights would cost about: sunny ${per('sunny')} credits, stranger ${per('stranger')} credits (${all.length} lines)`);
    }
    console.log(`dry run: ${planned} credits planned, nothing sent`);
    return;
  }
  if (!hasFfmpeg) console.log('ffmpeg not found: API output will be copied as it is, unprocessed');
  let before = null, spent = 0, calls = 0, voiceIds = null;
  if (toCall.length && !REPROCESS) {
    if (!(BUDGET > 0)) { console.log('no --budget given: nothing will be sent to the API (use --dry-run to see the plan)'); }
    else {
      before = await subscription();
      console.log(`balance: ${before.remaining} of ${before.limit} credits (tier ${before.tier}); budget for this run ${BUDGET}, floor ${FLOOR}`);
      if (before.canExtend || (before.maxCreditExtension && before.maxCreditExtension !== 0)) console.log('note: this account can go into usage-based billing; the budget and floor still hold');
    }
  }
  // A night is voiced whole or not at all: drop the nights (latest first) that do not fit.
  if (before) {
    let room = Math.min(BUDGET, before.remaining - FLOOR) - toCall.filter((p) => p.kind !== 'voice').reduce((a, p) => a + p.cost, 0);
    const nights = [...new Set(toCall.filter((p) => p.kind === 'voice').map((p) => p.line.night))].sort((a, b) => a - b);
    for (const n of nights) {
      const cost = toCall.filter((p) => p.kind === 'voice' && p.line.night === n).reduce((a, p) => a + p.cost, 0);
      if (cost <= room) { room -= cost; continue; }
      room = -1;
      console.log(`budget: night ${n} left out whole (${cost} credits do not fit)`);
      for (const p of plan) if (p.kind === 'voice' && p.line.night === n) p.call = false;
    }
  }
  for (const p of plan) {
    try {
      if (p.call && before && !REPROCESS) {
        if (spent + p.cost > BUDGET) { console.log(`budget: skipping ${p.name} (${p.cost} credits would pass the budget of ${BUDGET})`); continue; }
        if (before.remaining - spent - p.cost < FLOOR) { console.log(`floor: skipping ${p.name}`); continue; }
        let got;
        if (p.kind === 'sfx' || p.kind === 'loop') {
          const e = p.entry;
          got = await postAudio('/v1/sound-generation', { text: promptOf(e), duration_seconds: e.seconds, prompt_influence: e.influence ?? SFX.promptInfluence, loop: p.kind === 'loop', model_id: SFX.model }, { output_format: 'mp3_44100_128' });
        } else {
          if (!voiceIds) {
            voiceIds = new Map();
            let token = null;
            do {
              const r = await getJson('/v2/voices', { page_size: 100, ...(token ? { next_page_token: token } : {}) });
              for (const v of r.voices) voiceIds.set(v.name, v.voice_id);
              token = r.has_more ? r.next_page_token : null;
            } while (token);
          }
          const name = [...voiceIds.keys()].find((n) => n.includes(p.character.find));
          if (!name) throw new Error(`no voice in the account matches "${p.character.find}"`);
          p.voiceName = name;
          const seed = parseInt(p.line.id.replace(/[^0-9a-f]/g, '').slice(0, 7) || '1', 16);
          got = await postAudio(`/v1/text-to-speech/${voiceIds.get(name)}`, { text: p.line.text, model_id: p.character.model ?? VOICES.model, voice_settings: p.character.settings, seed }, { output_format: VOICES.outputFormat });
        }
        fs.mkdirSync(path.dirname(abs(p.raw)), { recursive: true });
        fs.writeFileSync(abs(p.raw), got.bytes);
        p.haveRaw = true;
        p.spent = Number.isFinite(got.characterCost) ? got.characterCost : p.cost;
        p.tier = before.tier;
        spent += p.spent; calls++;
        console.log(`api  ${p.name}: ${got.bytes.length} bytes, ${p.spent} credits${Number.isFinite(got.characterCost) ? '' : ' (estimated)'}; run total ${spent}`);
      }
      if (!p.haveRaw) continue;
      if (p.haveOut && !REPROCESS && p.spent === undefined) continue;
      if (!hasFfmpeg) { fs.mkdirSync(path.dirname(abs(p.out)), { recursive: true }); fs.copyFileSync(abs(p.raw), abs(p.out)); continue; }
      const v = p.kind === 'sfx' ? processSfx(p) : p.kind === 'loop' ? processLoop(p) : processVoice(p);
      console.log(`made ${p.out}: ${v.seconds}s ${v.channels}ch ${v.sampleRate}Hz mean ${v.meanDb} peak ${v.peakDb} ${v.bytes}B`);
    } catch (e) {
      console.log(`FAILED ${p.name}: ${e.message}`);
      if (e.status === 401 || e.status === 402 || e.status === 429) { console.log('stopping: the API refused (key, quota or rate limit)'); break; }
    }
  }
  if (DO_SFX && hasFfmpeg) derive();
  if (before && calls) {
    const after = await subscription();
    manifest.spend = [...(manifest.spend ?? []), { date: today, tier: after.tier, before: before.remaining, after: after.remaining, calls, countedByHeaders: spent }];
    console.log(`balance: ${before.remaining} -> ${after.remaining} (used ${before.remaining - after.remaining}; counted ${spent}); overage ${JSON.stringify(after.overage)}`);
  }
  writeManifest();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
