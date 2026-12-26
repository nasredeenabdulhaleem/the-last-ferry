#!/usr/bin/env node
/**
 * Compiles every night of the story to JSON for the game to load.
 *
 *   node src/story/build/compile-ink.mjs            story/night*.ink -> public/story/
 *   node src/story/build/compile-ink.mjs --out dir  somewhere else
 *
 * Writes nightNN.json (one per night, with state.ink and ledger.ink inside it,
 * as story/README.md says), epilogue.json if there is one, and manifest.json:
 * the nights that exist, their titles, and every story variable with its
 * starting value (the save system's contract). Exits 1 on any ink error or
 * warning, so a broken night never ships.
 */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ink from 'inkjs/full';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const storyDir = join(root, 'story');
const args = process.argv.slice(2);
const outDir = resolve(root, args.includes('--out') ? args[args.indexOf('--out') + 1] : 'public/story');

function hashText(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function compile(name) {
  const issues = [];
  const handler = {
    ResolveInkFilename: (f) => resolve(storyDir, f),
    LoadInkFileContents: (f) => readFileSync(f, 'utf8'),
  };
  const source = readFileSync(join(storyDir, name), 'utf8');
  let json = null;
  try {
    const options = new ink.CompilerOptions(name, [], false, (m) => issues.push(m), handler);
    const story = new ink.Compiler(source, options).Compile();
    json = story ? story.ToJson() : null;
  } catch (e) {
    issues.push(String(e?.message ?? e));
  }
  return { source, json, issues };
}

const names = readdirSync(storyDir)
  .filter((f) => /^(night\d\d|epilogue)\.ink$/.test(f))
  .sort();
if (names.length === 0) {
  console.error('compile-ink: no night files in story/');
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
for (const old of readdirSync(outDir)) if (/^(night\d\d|epilogue|manifest)\.json$/.test(old)) rmSync(join(outDir, old));

let failed = false;
let defaults = null;
const nights = [];
let epilogue = null;
for (const name of names) {
  const { source, json, issues } = compile(name);
  if (issues.length || !json) {
    failed = true;
    console.error(`compile-ink: ${name}: ${issues.length} problem(s)`);
    for (const i of issues) console.error('  ' + i);
    continue;
  }
  const base = name.replace(/\.ink$/, '');
  writeFileSync(join(outDir, `${base}.json`), json);
  if (!defaults) {
    const story = new ink.Story(json);
    defaults = {};
    for (const [k] of story.variablesState._globalVariables) {
      const v = story.variablesState[k];
      if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') defaults[k] = v;
    }
  }
  const m = /^night(\d\d)$/.exec(base);
  if (m) {
    const title = /^\s*TITLE:\s*(.+?)\s*#\s*card:night/m.exec(source);
    nights.push({ night: Number(m[1]), title: title ? title[1].trim() : '', file: `${base}.json`, hash: hashText(json) });
  } else epilogue = { file: `${base}.json`, hash: hashText(json) };
  console.log(`compile-ink: ${name} -> ${base}.json (${(json.length / 1024).toFixed(1)} KiB)`);
}
if (failed || !defaults) process.exit(1);

const manifest = { schema: Number(defaults.story_schema ?? 1), nights, epilogue, defaults };
writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest));
console.log(`compile-ink: manifest.json (${nights.length} night(s), ${Object.keys(defaults).length} variables)`);
if (!existsSync(join(outDir, 'manifest.json'))) process.exit(1);
