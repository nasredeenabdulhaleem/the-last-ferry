#!/usr/bin/env node
// Collects every radio line (SUNNY / ANNOUNCER with the `# radio` tag) the
// game can speak, by playing the real compiled story many times with the
// reader's players (tools/reader) and recording what ink hands back: the
// exact text and tags the game hashes. Writes tools/audio/radio-lines.json.
//
//   node tools/audio/radio-lines.mjs [games-per-policy=12]
import fs from 'node:fs';
import path from 'node:path';
import { openWorld, ink } from '../reader/lib/source.mjs';
import { playGame } from '../reader/lib/game.mjs';
import { makePolicy, POLICIES } from '../reader/lib/policies.mjs';
import { lineIdFromTags, hashLineId } from '../../src/audio/lineId.ts';
import { ROOT } from './api.mjs';

const GAMES = Number(process.argv[2] || 12);
const FOLDER = { SUNNY: 'sunny', ANNOUNCER: 'stranger' };
const PREFIX = /^([A-Z][A-Z ]*[A-Z]):\s*(.*)$/s;

let night = 0;
const found = new Map(); // key -> entry
const proto = ink.Story.prototype;
const original = proto.Continue;
proto.Continue = function patched(...args) {
  const out = original.apply(this, args);
  const m = PREFIX.exec(String(this.currentText ?? '').trim());
  if (m && FOLDER[m[1]]) {
    const tags = (this.currentTags ?? []).map((t) => t.trim().replace(/^#\s*/, ''));
    if (tags.includes('radio')) {
      const text = m[2].trim();
      const folder = night >= 1 && night <= 12 ? 'n' + String(night).padStart(2, '0') : 'epilogue';
      const id = lineIdFromTags(tags) ?? hashLineId(text);
      const key = `${FOLDER[m[1]]}/${folder}/${id}`;
      const e = found.get(key);
      if (e) e.seen++;
      else found.set(key, { character: FOLDER[m[1]], speaker: m[1], night, folder, id, text, seen: 1 });
    }
  }
  return out;
};

const world = openWorld();
for (const p of POLICIES) {
  const policy = makePolicy(p);
  for (let seed = 1; seed <= GAMES; seed++) {
    playGame(world, (n) => { night = n; return policy; }, { seed: seed * 7919 + p.name.length, label: p.name, quiet: true, reuse: true });
  }
}
proto.Continue = original;

// Cross-check against the source: how many `# radio` lines exist per night, and
// which of them carry ink logic (their words can vary at run time).
const report = [];
for (let n = 1; n <= 12; n++) {
  const file = `night${String(n).padStart(2, '0')}.ink`;
  const src = fs.readFileSync(path.join(ROOT, 'story', file), 'utf8').split('\n');
  const radio = src.filter((l) => /\b(SUNNY|ANNOUNCER):/.test(l) && /#\s*radio(\s|$|#)/.test(l));
  const logic = radio.filter((l) => /[{}]/.test(l.replace(/#.*$/, '')));
  const got = [...found.values()].filter((e) => e.night === n);
  report.push({ night: n, sourceRadioLines: radio.length, withInkLogic: logic.length, distinctCollected: got.length });
}

const lines = [...found.values()].sort((a, b) => a.night - b.night || a.character.localeCompare(b.character) || a.id.localeCompare(b.id));
const out = {
  note: 'Made by tools/audio/radio-lines.mjs from the compiled story. `text` is what the game hashes. Do not edit by hand.',
  gamesPerPolicy: GAMES,
  policies: POLICIES.map((p) => p.name),
  coverage: report,
  lines: lines.map(({ character, night: n, folder, id, text, seen }) => ({ character, night: n, folder, id, text, chars: text.length, seen })),
};
fs.writeFileSync(path.join(ROOT, 'tools/audio/radio-lines.json'), JSON.stringify(out, null, 2) + '\n');
console.table(report);
const chars = (c) => lines.filter((l) => l.character === c).reduce((a, l) => a + l.text.length, 0);
console.log(`lines: ${lines.length}  sunny chars: ${chars('sunny')}  stranger chars: ${chars('stranger')}`);
