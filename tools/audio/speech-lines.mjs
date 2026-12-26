#!/usr/bin/env node
// Lists every spoken line the game can hand to `speak`, from the compiled
// story (public/story/*.json; run `npm run story:build` first), with the
// game's own parser (src/story/parse.ts), speaker ids (src/story/people.ts),
// folder keys (src/audio/characters.ts) and line ids (src/audio/lineId.ts).
// Every line of the story is one literal string in the compiled file (no
// speech line carries ink logic; this tool stops if one ever does), so the
// list is complete: lines inside choices and conditional branches included.
// Writes tools/audio/speech-lines.json.
//
//   node tools/audio/speech-lines.mjs
//
// Not listed, because the game never speaks them: choice labels (Tari's reply
// is the `TARI:` line under the choice), DIR / LEDGER / SOUND / TITLE lines,
// and the lines of ledger.ink's `examine_*` knots (shown in the ledger, never
// passed to `speak`).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './api.mjs';
import { registerHooks } from 'node:module';

// The game's sources import each other without a file extension (Vite's way): let Node find the .ts.
registerHooks({
  resolve(specifier, context, next) {
    if (/^\.{1,2}\//.test(specifier) && !/\.[a-z]+$/.test(specifier) && context.parentURL?.includes('/src/')) return next(specifier + '.ts', context);
    return next(specifier, context);
  },
});
const { parseLine } = await import('../../src/story/parse.ts');
const { speakerKey } = await import('../../src/audio/characters.ts');
const { voiceLineId } = await import('../../src/audio/lineId.ts');

const DIR = path.join(ROOT, 'public/story');
const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8'));
const files = manifest.nights.map((n) => ({ night: n.night, file: n.file }));
if (fs.existsSync(path.join(DIR, 'epilogue.json')) && !files.some((f) => f.file === 'epilogue.json')) files.push({ night: 13, file: 'epilogue.json' });

/** Text lines of one container, in order: [{ text, tags }]. Tags trail their text (README: "Tags ride on a text line"). */
function walk(node, name, out, order) {
  if (Array.isArray(node)) {
    let text = '', tags = [], inTag = false, inStr = 0, tag = '';
    const flush = () => {
      if (text.trim()) out.push({ text, tags, knot: name, order: order.n++ });
      text = ''; tags = [];
    };
    for (const el of node) {
      if (typeof el === 'string') {
        if (el === 'str') inStr++;
        else if (el === '/str') inStr--;
        else if (inStr > 0) continue;                       // a choice label: never spoken
        else if (el === '#') { inTag = true; tag = ''; }
        else if (el === '/#') { inTag = false; tags.push(tag.trim()); }
        else if (el === '\n') flush();
        else if (el.startsWith('^')) { if (inTag) tag += el.slice(1); else text += el.slice(1); }
      } else if (Array.isArray(el)) {
        if (text.trim() && !inStr) out.logicInLine.push(text);  // a container in the middle of a line: ink logic
        walk(el, name, out, order);
      } else if (el && typeof el === 'object') {
        for (const [k, v] of Object.entries(el)) if (Array.isArray(v)) walk(v, name, out, order);
      }
    }
    flush();
  } else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) if (Array.isArray(v)) walk(v, name || k, out, order);
  }
}

const lines = [];
const problems = [];
const perNight = [];
for (const { night, file } of files) {
  const json = JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8').replace(/^\uFEFF/, ''));
  const folder = night >= 1 && night <= 12 ? 'n' + String(night).padStart(2, '0') : 'epilogue';
  const found = Object.assign([], { logicInLine: [] });
  const order = { n: 0 };
  // root is [mainContainer, "done", { knot: [...] , ... }]
  const [main, , knots] = json.root;
  walk(main, 'top', found, order);
  for (const [knot, body] of Object.entries(knots ?? {})) walk(body, knot, found, order);
  let speech = 0, chars = 0;
  for (const f of found) {
    const line = parseLine(f.text, f.tags);
    if (!line || line.kind !== 'speech') continue;
    if (/[{}|]|<>/.test(line.text)) problems.push(`${file}: looks like ink logic in a spoken line: ${line.text}`);
    if (f.knot.startsWith('examine_')) continue;            // the ledger's own text, never spoken
    const character = speakerKey(line.speakerId);
    const id = voiceLineId(line.text, line.rawTags);
    const key = `${character}/${folder}/${id}`;
    const same = lines.find((l) => l.key === key);
    if (same) {
      same.seen++;
      // One recording serves one settings profile: prefer the plain speaker over a double.
      if (same.text !== line.text && same.id.startsWith('h-') === false) problems.push(`${key}: two different texts share one id`);
      same.losable = same.losable && line.tags.losable;
      continue;
    }
    speech++; chars += line.text.length;
    lines.push({ key, character, speaker: line.prefix, speakerId: line.speakerId, night, folder, id, text: line.text, chars: line.text.length, radio: line.tags.radio, losable: line.tags.losable, knot: f.knot, order: f.order, seen: 1 });
  }
  for (const t of found.logicInLine) if (/^[A-Z][A-Z ]*[A-Z]:/.test(t.trim()) && !/^(DIR|LEDGER|SOUND|TITLE):/.test(t.trim())) problems.push(`${file}: a spoken line is split by ink logic: ${t}`);
  perNight.push({ night, file, lines: speech, chars });
}
const out = {
  note: 'Made by tools/audio/speech-lines.mjs from the compiled story. `text` is what the game hashes and speaks. Do not edit by hand.',
  perNight,
  lines: lines.map(({ key, seen, ...l }) => ({ ...l, seen })),
};
fs.writeFileSync(path.join(ROOT, 'tools/audio/speech-lines.json'), JSON.stringify(out, null, 1) + '\n');
console.table(perNight);
const by = {};
for (const l of lines) { const k = l.speaker; by[k] = by[k] ?? { folder: l.character, lines: 0, chars: 0, radio: 0 }; by[k].lines++; by[k].chars += l.chars; if (l.radio) by[k].radio++; }
console.table(by);
console.log(`lines: ${lines.length}, characters: ${lines.reduce((a, l) => a + l.chars, 0)}`);
for (const p of problems) console.log('PROBLEM ' + p);
process.exit(problems.length ? 1 : 0);
