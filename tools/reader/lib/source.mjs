// Opens the story folder, compiles nights with the inkjs compiler, and keeps
// the parsed contract (vocabulary, state.ink, bible titles) in one place.
//
// A "world" is everything the checker and the reader share. Night files may be
// missing or broken while the story is being written: compile() never throws,
// it returns { status: 'missing' | 'broken' | 'ok', ... }.
import * as ink from 'inkjs/full';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadVocab, parseState, parseBible, nightName, NIGHTS } from './vocab.mjs';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

// overlay: Map<file name, text> that wins over the folder (used by the
// reader's own tests to stand in a small made-up story for the twelve nights).
export function openWorld({ storyDir = path.join(repoRoot, 'story'), biblePath = path.join(repoRoot, 'docs', 'story.md'), overlay = null, diskCache = false } = {}) {
  const read = (file) => {
    const key = file.split(path.sep).join('/');
    if (overlay && overlay.has(key)) return overlay.get(key);
    return fs.readFileSync(path.join(storyDir, file), 'utf8');
  };
  const exists = (file) => (overlay && overlay.has(file)) || fs.existsSync(path.join(storyDir, file));
  const stateSrc = exists('state.ink') ? read('state.ink') : '';
  const state = parseState(stateSrc);
  const vocab = loadVocab(storyDir);
  let bible = { titles: new Map(), epilogueTitle: null, endings: [] };
  try { bible = parseBible(fs.readFileSync(biblePath, 'utf8')); } catch { /* reported by the checker */ }

  // Every file a night pulls in, in order, following INCLUDE lines.
  // (ink resolves every INCLUDE from the folder of the file being compiled.)
  const includesOf = (file, seen = new Set()) => {
    if (seen.has(file) || !exists(file)) return seen;
    seen.add(file);
    for (const m of read(file).matchAll(/^\s*INCLUDE\s+(.+?)\s*$/gm)) includesOf(path.posix.normalize(m[1]), seen);
    return seen;
  };
  const ledgerFiles = () => [...includesOf('ledger.ink')];
  const ledgerSrc = () => ledgerFiles().map((f) => read(f)).join('\n');

  const cache = new Map();
  const cacheDir = path.join(repoRoot, 'node_modules', '.cache', 'last-ferry-reader');
  function compile(name) {
    if (cache.has(name)) return cache.get(name);
    const file = name + '.ink';
    let out;
    if (!exists(file)) out = { name, status: 'missing', errors: [], warnings: [], notes: [] };
    else {
      const src = read(file);
      const deps = [...includesOf(file)].map((f) => f + '\n' + read(f)).join('\n\u0000');
      const hash = crypto.createHash('sha1').update('inkjs-2.4.1\n' + deps).digest('hex');
      const cached = diskCache ? path.join(cacheDir, `${name}-${hash}.json`) : null;
      if (cached && fs.existsSync(cached)) {
        out = { name, status: 'ok', src, json: fs.readFileSync(cached, 'utf8'), errors: [], warnings: [], notes: [], fromCache: true };
      } else {
        const errors = [], warnings = [], notes = [];
        const handler = (message, type) => {
          // inkjs ErrorType: 0 author note (TODO), 1 warning, 2 error
          if (type === 0 || /^(TODO|AUTHOR)/i.test(message)) notes.push(message);
          else if (type === 1 || /^WARNING/i.test(message)) warnings.push(message);
          else errors.push(message);
        };
        const fh = {
          ResolveInkFilename: (f) => path.posix.normalize(f.split(path.sep).join('/')),
          LoadInkFileContents: (f) => read(f),
        };
        let json = null;
        try {
          const opts = new ink.CompilerOptions(file, [], true, handler, fh);
          const compiled = new ink.Compiler(src, opts).Compile();
          json = compiled ? compiled.ToJson() : null;
        } catch (e) {
          if (!errors.length) errors.push(String((e && e.message) || e));
        }
        if (errors.length || !json) out = { name, status: 'broken', src, errors: errors.length ? errors : ['the compiler produced no story'], warnings, notes };
        else {
          out = { name, status: 'ok', src, json, errors, warnings, notes };
          if (cached && !warnings.length) { try { fs.mkdirSync(cacheDir, { recursive: true }); fs.writeFileSync(cached, json); } catch { /* cache is optional */ } }
        }
      }
    }
    if (out.status === 'ok') out.parsed = JSON.parse(out.json);
    cache.set(name, out);
    return out;
  }

  const nightFiles = () => { const out = []; for (let n = 1; n <= NIGHTS + 1; n++) out.push({ n, name: nightName(n), present: exists(nightName(n) + '.ink') }); return out; };
  const world = { storyDir, read, exists, compile, state, vocab, bible, stateSrc, ledgerSrc, ledgerFiles, includesOf, nightFiles, overlay };
  // top-level knots and functions the compiler kept
  world.knotsIn = (compiled) => { const named = compiled.parsed.root[compiled.parsed.root.length - 1]; return new Set(Object.keys(named || {}).filter((k) => !k.startsWith('#') && k !== 'global decl')); };
  world.pathsOfNight = (name) => pathsOf(read(name + '.ink'));
  // Titles a card may carry. After night 12 comes the true last scene or the credits for an ending.
  world.titlesFor = (n) => {
    if (n >= 1 && n <= NIGHTS) return bible.titles.has(n) ? [bible.titles.get(n)] : [];
    if (n === NIGHTS + 1) return [bible.epilogueTitle, ...bible.endings].filter(Boolean);
    return [];
  };
  world.allPresent = () => nightFiles().every((f) => f.present);
  world.allPlayable = () => nightFiles().every((f) => compile(f.name).status === 'ok');
  return world;
}

// Knots and stitches of an ink text, as "knot" and "knot.stitch". Functions are listed apart.
export function pathsOf(text) {
  const knots = [], functions = [], lineOf = new Map();
  let knot = null;
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    let m;
    if ((m = lines[i].match(/^\s*={2,}\s*(function\s+)?(\w+)/))) {
      knot = m[1] ? null : m[2];
      if (knot) { knots.push(knot); lineOf.set(knot, i + 1); } else functions.push(m[2]);
    } else if ((m = lines[i].match(/^\s*=\s*(\w+)/)) && knot) { knots.push(knot + '.' + m[1]); lineOf.set(knot + '.' + m[1], i + 1); }
  }
  return { paths: knots, functions, lineOf };
}

export { ink };
