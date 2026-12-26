#!/usr/bin/env node
/**
 * Makes a kept review set small enough to live in the repository.
 *
 *   node tools/shots/slim-review.mjs review/phase2            -> review/phase2/slim/
 *   node tools/shots/slim-review.mjs review/phase2 review/phase3
 *   node tools/shots/slim-review.mjs --all                    every folder of review/ that holds PNGs
 *   node tools/shots/slim-review.mjs review/phase2 --key 12-hero,06-fog-deep   which full-size frames to keep
 *   node tools/shots/slim-review.mjs review/phase2 --max-mb 2 --keys 4 --out some/dir
 *
 * For each folder it writes, into <folder>/slim/ (or --out):
 *
 *   sheet.desktop.jpg, sheet.phone.jpg, sheet.other.jpg   contact sheets of every picture (in pages of 48)
 *   key/<name>.jpg                                        a handful of frames at full size
 *   the folder's .json and .md files, with the graphics card's name reduced to its kind
 *
 * and keeps the whole thing under 3 MB by lowering the JPEG quality. It never
 * deletes anything: it prints the list of heavy PNGs that can then be removed
 * from git (`git rm`). Needs only the Chrome already on the machine.
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gpuKind, launchPlain, root, slimSet } from './lib.mjs';

const argv = process.argv.slice(2);
if (argv.includes('--help') || argv.includes('-h')) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]);
  process.exit(0);
}
const VALUED = ['--key', '--max-mb', '--keys', '--out'];
const val = (f, d) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : d);
const dirs = argv.filter((a, i) => !a.startsWith('--') && !VALUED.includes(argv[i - 1])).map((d) => resolve(root, d));
if (argv.includes('--all')) {
  const review = resolve(root, 'review');
  for (const d of readdirSync(review)) {
    const full = resolve(review, d);
    if (statSync(full).isDirectory() && readdirSync(full).some((f) => f.endsWith('.png'))) dirs.push(full);
  }
}
if (dirs.length === 0) throw new Error('Give one or more folders of PNGs, or --all.');
if (val('--out', null) && dirs.length > 1) throw new Error('--out works with one folder.');

/** Text files travel with the pictures; the graphics card's model stays behind. */
export function scrub(text) {
  return text.replace(/("gpu":\s*")([^"]*)(")/g, (_m, a, g, c) => `${a}${gpuKind(g)}${c}`).replace(/ANGLE \([^)]*\)/g, (m) => gpuKind(m));
}

const browser = await launchPlain();
const heavy = [];
let total = 0;
try {
  for (const dir of dirs) {
    const out = resolve(root, val('--out', resolve(dir, 'slim')));
    const r = await slimSet(browser, dir, out, {
      key: val('--key', null)?.split(',') ?? null,
      keyCount: Number(val('--keys', 10)),
      maxBytes: Number(val('--max-mb', 3)) * 1e6,
      log: console.log,
    });
    if (r.pictures === 0) {
      console.log(`  ${relative(root, dir)}: no PNGs`);
      continue;
    }
    for (const f of readdirSync(dir)) {
      if (!/\.(json|md)$/i.test(f)) continue;
      const text = readFileSync(resolve(dir, f), 'utf8');
      if (text.length > 400_000) continue;
      writeFileSync(resolve(out, f), scrub(text));
    }
    if (r.bytes > Number(val('--max-mb', 3)) * 1e6) console.log(`  WARNING ${relative(root, out)} is still ${(r.bytes / 1e6).toFixed(2)} MB: give fewer --keys`);
    total += r.bytes;
    for (const f of readdirSync(dir)) if (f.toLowerCase().endsWith('.png')) heavy.push(relative(root, resolve(dir, f)));
    console.log(`  -> ${relative(root, out)}/ (${r.files.length} pictures, ${(r.bytes / 1e6).toFixed(2)} MB; key frames: ${r.keys.join(', ')})`);
  }
} finally {
  await browser.close();
}
const heavyBytes = heavy.reduce((n, f) => n + (existsSync(resolve(root, f)) ? statSync(resolve(root, f)).size : 0), 0);
console.log(`\nSlim sets: ${(total / 1e6).toFixed(2)} MB. The ${heavy.length} PNGs they replace weigh ${(heavyBytes / 1e6).toFixed(1)} MB.`);
console.log('Nothing was deleted. To drop the PNGs from the repository (history keeps them until it is rewritten):');
for (const dir of dirs) console.log(`  git rm -q '${relative(root, dir)}/*.png'`);
