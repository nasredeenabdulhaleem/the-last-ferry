// The short export code (FERRY2): what it must carry, how small it must be
// with the REAL story, and how it fails.
import { describe, expect, it } from 'vitest';
import { parseResumeBlob } from '../game/game';
import { autoplay, makeRig, seeded, settle, untilNightEnd } from '../game/testkit';
import { MemoryBackend, SafeStorage } from './backend';
import { decodeSaveCode, encodeSaveCode, formatCode, parseAnyCode } from './code';
import { SaveManager } from './manager';
import type { StoryContract } from './migrate';
import { REAL_YEAR, playReal, realDefaults, type RealRun, type RealSave } from './realkit';
import { atSavePoint, decodeShortBytes, encodeShortBytes, sameShortContent, storyTableHash } from './short';
import { ERROR_TEXT, SAVE_TEXT, nightLabel, nightLabelInline, nightName } from './strings';
import { nightName as uiNightName } from '../story/people';
import { STORY_DEFAULTS, playthrough, rng } from './testkit';
import type { SaveGame } from './types';

const FAKE: StoryContract = { schema: 1, defaults: STORY_DEFAULTS };
const NOW = 1_800_000_000_000;

function one(r: ReturnType<typeof decodeSaveCode>): SaveGame {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.detail}`);
  expect(r.value.lines).toHaveLength(1);
  expect(r.value.lines[0]!.checkpoints).toEqual([]);
  return r.value.lines[0]!.save;
}

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

// ------------------------------------------------------------ the fake playthrough

describe('short code: the fake 12-night playthrough', () => {
  it.each([1, 2, 3, 4, 5])('round-trips at every scene boundary (seed %i)', async (seed) => {
    let steps = 0;
    for (const step of playthrough(seed)) {
      steps++;
      const { save } = step;
      const code = await encodeSaveCode(save, { story: FAKE });
      expect(code.startsWith('FERRY2-'), `night ${step.night} ${step.scene}`).toBe(true);
      const got = one(decodeSaveCode(code, FAKE, NOW));
      // the story variables and the ledger, exactly
      expect(got.story).toEqual(save.story);
      expect(got.ledger.fares).toEqual(save.ledger.fares);
      expect(got.ledger.clues).toEqual(save.ledger.clues);
      expect(got.ledger.objects).toEqual(save.ledger.objects);
      expect(got.ledger.nights.map((n) => ({ night: n.night, title: n.title, finished: n.finished, summary: n.summary }))).toEqual(
        save.ledger.nights.map((n) => ({ night: n.night, title: n.title, finished: n.finished, summary: n.summary })),
      );
      expect(got.town).toEqual(save.town);
      expect(got.playtimeMs).toBe(save.playtimeMs);
      expect({ night: got.night, nightTitle: got.nightTitle }).toEqual({ night: save.night, nightTitle: save.nightTitle });
      // the resume point is the start of the scene: the scene and its marker, and no engine state
      expect(got.scene).toBe(step.scene);
      expect(got.resume).toEqual({ inkState: '', marker: `night${step.night}.${step.scene}` });
      // what a short code leaves out
      expect(got.thumbnail).toBeNull();
      expect(got.ledger.nights.every((n) => n.choices.length === 0)).toBe(true);
      expect(sameShortContent(got, atSavePoint(save))).toBe(true);
      // tolerant reading: lower case, spaces for dashes, line breaks
      const sloppy = `  ${code.toLowerCase().replace(/-/g, ' ').replace(/(.{40})/g, '$1\n')} `;
      expect(sameShortContent(one(decodeSaveCode(sloppy, FAKE, NOW)), got)).toBe(true);
    }
    expect(steps).toBe(12 * 7);
  });

  it('the long code is still made on request, and when there is no story table, and both kinds are read', async () => {
    const save = [...playthrough(8)][40]!.save;
    const long = await encodeSaveCode(save, { story: FAKE, format: 'full', native: false });
    const noTable = await encodeSaveCode(save, { native: false });
    expect(long.startsWith('FERRY1-')).toBe(true);
    expect(noTable).toBe(long);
    expect(one(decodeSaveCode(long, FAKE))).toEqual({ ...save, thumbnail: null });
    expect(one(decodeSaveCode(long))).toEqual({ ...save, thumbnail: null });
    const short = await encodeSaveCode(save, { story: FAKE });
    expect(short.startsWith('FERRY2-')).toBe(true);
    expect(short.length).toBeLessThan(long.length);
  });

  it('carries values of every kind, and variables the story does not declare', async () => {
    const base = [...playthrough(3)][20]!.save;
    const globals = { ...base.story.globals, proof: -4, kept_note: 'now text', shop: true, trust_dauda: 1e21, believed: 0.1 + 0.2, extra_flag: false, 'dotted.name': -7, odd: 'é漢🌫️\u0000"\\', empty: '' };
    const save: SaveGame = { ...base, story: { schema: 1, globals }, resume: { inkState: 'not json', marker: '' } };
    const got = one(decodeSaveCode(await encodeSaveCode(save, { story: FAKE }), FAKE, NOW));
    expect(got.story.globals).toEqual(globals);
    expect(Object.is(got.story.globals['believed'], 0.1 + 0.2)).toBe(true);
  });

  it('falls back to the long code when the short one could not say the save exactly', async () => {
    const base = [...playthrough(3)][20]!.save;
    const missing = { ...base.story.globals };
    delete missing['proof'];
    const save: SaveGame = { ...base, story: { schema: 1, globals: missing } };
    expect(encodeShortBytes(save, FAKE)).toBeNull();
    const code = await encodeSaveCode(save, { story: FAKE });
    expect(code.startsWith('FERRY1-')).toBe(true);
    expect(one(decodeSaveCode(code, FAKE))).toEqual({ ...save, thumbnail: null });
  });
});

// -------------------------------------------------------------------- failures

describe('short code: damage and mismatch', () => {
  const sample = async (): Promise<{ save: SaveGame; code: string }> => {
    const save = [...playthrough(6)][50]!.save;
    return { save, code: await encodeSaveCode(save, { story: FAKE }) };
  };

  it('a changed character is caught, wherever it is', async () => {
    const { save, code } = await sample();
    const want = atSavePoint(save);
    const body = code.slice('FERRY2'.length);
    let caught = 0;
    for (let i = 0; i < body.length; i++) {
      const ch = body[i]!;
      if (!/[0-9A-Z]/.test(ch)) continue;
      const other = ch === 'A' ? 'B' : 'A';
      const r = decodeSaveCode(`FERRY2${body.slice(0, i)}${other}${body.slice(i + 1)}`, FAKE, NOW);
      if (r.ok) {
        // only acceptable if nothing was really changed
        expect(sameShortContent(r.value.lines[0]!.save, want)).toBe(true);
      } else {
        caught++;
        expect(['code-checksum', 'code-truncated', 'code-version', 'corrupt']).toContain(r.error.code);
        expect(r.error.message).toBe(ERROR_TEXT[r.error.code]);
      }
    }
    expect(caught).toBeGreaterThan(body.length * 0.7);
  });

  it('a cut-off code is refused at every length, and says the end is missing', async () => {
    const { code } = await sample();
    const codes = new Map<string, number>();
    for (let n = 0; n < code.length; n++) {
      const r = decodeSaveCode(code.slice(0, n), FAKE, NOW);
      expect(r.ok, `cut at ${n}`).toBe(false);
      if (!r.ok) codes.set(r.error.code, (codes.get(r.error.code) ?? 0) + 1);
    }
    expect([...codes.keys()].sort()).toEqual(['code-empty', 'code-truncated']);
    expect(codes.get('code-truncated')).toBeGreaterThan(code.length - 3);
  });

  it('added, dropped and swapped characters are refused; nothing ever throws', async () => {
    const { code } = await sample();
    const r = rng(5);
    for (let i = 0; i < 400; i++) {
      const at = 7 + Math.floor(r() * (code.length - 8));
      const kind = i % 4;
      const bad =
        kind === 0
          ? `${code.slice(0, at)}7${code.slice(at)}`
          : kind === 1
            ? `${code.slice(0, at)}${code.slice(at + 1)}`
            : kind === 2
              ? `${code.slice(0, at)}${code[at + 1]}${code[at]}${code.slice(at + 2)}`
              : `${code}${'ABCDE'.slice(0, 1 + (i % 5))}`;
      if (bad.replace(/[\s-]/g, '') === code.replace(/[\s-]/g, '')) continue;
      const out = decodeSaveCode(bad, FAKE, NOW);
      expect(out.ok, bad).toBe(false);
    }
    for (const junk of [new Uint8Array(0), new Uint8Array([0]), new Uint8Array([1, 0, 0, 0, 0, 0]), new Uint8Array([0, 0xff, 0xff, 0xff, 0xff, 1]), new Uint8Array(64).fill(0xff)]) {
      expect(decodeShortBytes(junk, FAKE).ok).toBe(false);
    }
  });

  it('a code from a story with other variables or other defaults is refused, never guessed at', async () => {
    const { save, code } = await sample();
    const others: StoryContract[] = [
      { schema: 1, defaults: { ...STORY_DEFAULTS, one_more: false } },
      { schema: 1, defaults: { ...STORY_DEFAULTS, proof: 1 } },
      { schema: 1, defaults: Object.fromEntries(Object.entries(STORY_DEFAULTS).filter(([k]) => k !== 'believed')) },
      { schema: 1, defaults: { ...STORY_DEFAULTS, kept_note: 0 } },
    ];
    for (const other of others) {
      expect(storyTableHash(other)).not.toBe(storyTableHash(FAKE));
      const r = decodeSaveCode(code, other, NOW);
      expect(!r.ok && r.error.code).toBe('code-story');
      if (!r.ok) expect(r.error.message).toMatch(/different version of the story.*\.ferry file/);
    }
    // the same table under a newer schema number reads; an older game says "newer story"
    expect(decodeSaveCode(code, { schema: 5, defaults: STORY_DEFAULTS }, NOW).ok).toBe(true);
    const newer = await encodeSaveCode({ ...save, story: { ...save.story, schema: 4 } }, { story: { schema: 5, defaults: STORY_DEFAULTS } });
    expect(newer.startsWith('FERRY2-')).toBe(true);
    const old = decodeSaveCode(newer, FAKE, NOW);
    expect(!old.ok && old.error.code).toBe('story-too-new');
    // a game that was given no story table cannot read a short code, and says so
    const none = decodeSaveCode(code);
    expect(!none.ok && none.error.code).toBe('code-story');
  });

  it('the manager refuses a mismatched code and leaves the slot alone', async () => {
    const { code } = await sample();
    const m = new SaveManager({ storage: SafeStorage.over(new MemoryBackend()), story: { schema: 1, defaults: { ...STORY_DEFAULTS, renamed: 0 } }, lifecycle: null });
    const r = m.importCode(code, 0);
    expect(!r.ok && r.error.code).toBe('code-story');
    expect(m.listSlots()[0]!.state).toBe('empty');
  });
});

// --------------------------------------------------------------- the real story

describe('short code: the real story', () => {
  const contract = (): StoryContract => {
    const defaults = realDefaults();
    return { schema: Number(defaults['story_schema'] ?? 1), defaults };
  };
  let runs: Promise<RealRun[]> | null = null;
  // Three whole games by different bots, one of them through the last scene.
  const games = (): Promise<RealRun[]> => (runs ??= Promise.all([playReal(7, { lastNight: 13, epilogue: true }), playReal(99), playReal(2024)]));

  it('every save the game writes fits the size targets, night by night', async () => {
    const story = contract();
    const byNight = new Map<number, number[]>();
    let literal = 0;
    let lines = 0;
    let worst = { length: 0, code: '', night: 0 };
    let longBefore = 0;
    for (const run of await games()) {
      expect(new Set(run.saves.map((s) => s.night)).size).toBeGreaterThanOrEqual(12);
      for (const s of run.saves) {
        const short = encodeShortBytes(s.save, story);
        expect(short, `night ${s.night} ${s.at} ${s.path}`).not.toBeNull();
        const code = formatCode(short!.bytes, 2);
        expect(code.startsWith('FERRY2-')).toBe(true);
        expect(short!.target.town.marks['year']).toBe(REAL_YEAR);
        literal += short!.literalLines;
        lines += (parseResumeBlob(short!.target.resume.inkState)?.ledger ?? []).length;
        const list = byNight.get(s.night) ?? [];
        list.push(code.length);
        byNight.set(s.night, list);
        if (code.length > worst.length) worst = { length: code.length, code, night: s.night };
      }
      const mid = run.saves.find((s) => s.night === 1 && s.at === 'point' && s.path === 'crossing')!;
      longBefore = Math.max(longBefore, (await encodeSaveCode(mid.save, { native: false })).length);
    }
    const rows = [...byNight].sort((a, b) => a[0] - b[0]).map(([night, xs]) => ({ night: nightName(night), saves: xs.length, min: Math.min(...xs), median: median(xs), max: Math.max(...xs) }));
    const all = [...byNight.values()].flat();
    console.log(
      `short code length in characters, dashes and line breaks included (real story, 3 games, ${all.length} saves)\n` +
        rows.map((r) => `  ${r.night.padEnd(14)} saves ${String(r.saves).padStart(4)}  min ${String(r.min).padStart(3)}  median ${String(r.median).padStart(3)}  max ${String(r.max).padStart(3)}`).join('\n') +
        `\n  all: min ${Math.min(...all)}  median ${median(all)}  max ${Math.max(...all)}` +
        `\n  ledger lines carried as text instead of a row number: ${literal} of ${lines}` +
        `\n  the long code for the same story mid night 1: ${longBefore} characters` +
        `\n  the longest code (${nightName(worst.night)}):\n${worst.code}`,
    );
    // the targets: about 400 typical, 700 at the very worst
    expect(median(all)).toBeLessThanOrEqual(400);
    expect(Math.max(...all)).toBeLessThanOrEqual(700);
    for (const r of rows) expect(r.median, r.night).toBeLessThanOrEqual(400);
    expect(Math.max(...byNight.get(1)!)).toBeLessThanOrEqual(150);
    expect(Math.max(...byNight.get(12)!)).toBeLessThanOrEqual(700);
    // every ledger line of the real story is in the table: none travels as text
    expect(literal).toBe(0);
    expect(longBefore).toBeGreaterThan(3000);
  }, 240_000);

  it('at every save point of every night the code says the variables, the ledger and the scene of that point', async () => {
    const story = contract();
    let points = 0;
    for (const run of await games()) {
      for (const s of run.saves.filter((x) => x.at === 'point')) {
        points++;
        const blob = parseResumeBlob(s.save.resume.inkState)!;
        const point = blob.point!;
        expect(point.path).toBe(s.path);
        const got = one(decodeSaveCode(await encodeSaveCode(s.save, { story }), story, NOW));
        const back = parseResumeBlob(got.resume.inkState)!;
        const where = `night ${s.night} ${s.path}`;
        expect(got.story.globals, where).toEqual(point.globals);
        expect(back.point!.globals, where).toEqual(point.globals);
        expect(back.ledger, where).toEqual(blob.ledger.slice(0, point.ledgerLen));
        expect(back.point!.scene, where).toEqual(point.scene);
        expect(back.point!.path).toBe(s.path);
        expect(back.point!.ledgerLen).toBe(back.ledger.length);
        expect(back.exact).toBeNull();
        expect(got.resume.marker).toBe(s.path);
        expect(got.scene).toBe(point.scene.phase);
        expect({ night: got.night, title: got.nightTitle, playtimeMs: got.playtimeMs }).toEqual({ night: s.save.night, title: s.save.nightTitle, playtimeMs: s.save.playtimeMs });
        expect(got.ledger.fares).toEqual(s.save.ledger.fares.slice(0, got.ledger.fares.length));
        expect(got.ledger.nights.map((n) => [n.night, n.title, n.finished, n.summary])).toEqual(s.save.ledger.nights.map((n) => [n.night, n.title, n.finished, n.summary]));
        expect(got.town).toEqual(s.save.town);
        expect(got.town.marks['year']).toBe(REAL_YEAR);
      }
      // a save made in the middle of a scene says the same as the save made at the start of that scene
      const story2 = story;
      let lastPoint: RealSave | null = null;
      let checked = 0;
      for (const s of run.saves) {
        if (s.at === 'point') lastPoint = s;
        else if (s.at === 'line' && lastPoint && lastPoint.night === s.night && checked++ % 7 === 0) {
          const a = one(decodeSaveCode(await encodeSaveCode(s.save, { story: story2 }), story2, NOW));
          const b = one(decodeSaveCode(await encodeSaveCode(lastPoint.save, { story: story2 }), story2, NOW));
          expect(a.story.globals).toEqual(b.story.globals);
          expect(parseResumeBlob(a.resume.inkState)!.ledger).toEqual(parseResumeBlob(b.resume.inkState)!.ledger);
          expect(parseResumeBlob(a.resume.inkState)!.point).toEqual(parseResumeBlob(b.resume.inkState)!.point);
        }
      }
      // a finished night says everything it had, and what comes next
      for (const s of run.saves.filter((x) => x.at === 'finish')) {
        const blob = parseResumeBlob(s.save.resume.inkState)!;
        const got = one(decodeSaveCode(await encodeSaveCode(s.save, { story }), story, NOW));
        const back = parseResumeBlob(got.resume.inkState)!;
        expect(back.finished).toEqual(blob.finished);
        expect(back.ledger).toEqual(blob.ledger);
        expect(got.story.globals).toEqual(s.save.story.globals);
        expect(got.ledger.fares).toEqual(s.save.ledger.fares);
        expect(got.ledger.clues).toEqual(s.save.ledger.clues);
        expect(got.ledger.objects).toEqual(s.save.ledger.objects);
        expect(got.ledger.nights.at(-1)).toMatchObject({ night: s.night, finished: true, summary: s.save.ledger.nights.at(-1)!.summary });
      }
    }
    expect(points).toBeGreaterThan(12 * 8 * 3 - 1);
  }, 240_000);

  it('the game itself, on another device, continues from the start of the scene with the same ledger', async () => {
    const story = contract();
    const [run] = await games();
    // Mid scene, a few lines after a save point, on an early, a middle and the last night.
    for (const [night, path] of [[1, 'crossing'], [6, 'fog'], [12, 'dawn']] as const) {
      const at = run!.saves.findIndex((s) => s.night === night && s.at === 'point' && s.path === path);
      const source = run!.saves[at + 3]!;
      expect(source.at).toBe('line');
      const point = parseResumeBlob(run!.saves[at]!.save.resume.inkState)!.point!;

      const deviceA = new SaveManager({ storage: SafeStorage.over(new MemoryBackend()), story, lifecycle: null });
      const stored = deviceA.importRaw(source.save, 0);
      expect(stored.ok).toBe(true);
      const exported = await deviceA.exportCode(stored.ok ? stored.value.id : '');
      const code = exported.ok ? exported.value : '';
      expect(code.startsWith('FERRY2-')).toBe(true);
      expect(code.length).toBeLessThanOrEqual(700);

      const backend = new MemoryBackend();
      const deviceB = new SaveManager({ storage: SafeStorage.over(backend), story, lifecycle: null });
      const imported = deviceB.importCode(code, 1);
      expect(imported.ok, imported.ok ? '' : `${imported.error.code} ${imported.error.detail}`).toBe(true);
      if (!imported.ok) continue;

      const rig = makeRig({ backend, nights: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], manual: true });
      const seen: { path: string; globals: unknown; ledger: unknown; phase: string }[] = [];
      const nights: { night: number; resumed: boolean }[] = [];
      rig.game.events.on('night', (n) => nights.push({ night: n.night, resumed: n.resumed }));
      rig.game.events.on('savePoint', (p) => seen.push({ path: p.path, globals: rig.game.globals(), ledger: rig.game.ledgerLog.slice(), phase: rig.game.phase }));
      expect(await rig.game.continueGame(imported.value.id)).toBe(true);
      await settle();
      expect(nights).toEqual([{ night, resumed: true }]);
      expect(rig.game.night).toBe(night);
      // the first thing shown is the scene's own first line, with the variables and ledger of that moment
      expect(seen[0]).toEqual({ path, globals: point.globals, ledger: run!.saves[at]!.save.resume.inkState ? parseResumeBlob(run!.saves[at]!.save.resume.inkState)!.ledger.slice(0, point.ledgerLen) : [], phase: point.scene.phase });
      expect(rig.world.calls.some((c) => c.startsWith('restoreScene'))).toBe(true);
      // and the night can be played to its end from there
      rig.clock.manual = false;
      autoplay(rig, seeded(3));
      const done = untilNightEnd(rig, 30_000);
      rig.clock.setTimeout(() => undefined, 0);
      await done;
      expect(rig.game.storyProblems).toEqual([]);
      expect(rig.game.nextCard).toMatchObject({ night });
    }
  }, 240_000);

  it('a code made after a night is over opens the next night with the whole ledger', async () => {
    const story = contract();
    const [run] = await games();
    const finish = run!.saves.find((s) => s.night === 4 && s.at === 'finish')!;
    const code = await encodeSaveCode(finish.save, { story });
    const backend = new MemoryBackend();
    const device = new SaveManager({ storage: SafeStorage.over(backend), story, lifecycle: null });
    const imported = device.importCode(code, 0);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    const rig = makeRig({ backend, nights: [1, 2, 3, 4, 5, 6], manual: true });
    expect(await rig.game.continueGame(imported.value.id)).toBe(true);
    await settle();
    expect(rig.game.night).toBe(5);
    expect(rig.game.ledgerLog).toEqual(parseResumeBlob(finish.save.resume.inkState)!.ledger);
    expect(rig.game.nightSummary(4)).toBe(finish.save.ledger.nights.find((n) => n.night === 4)!.summary);
    expect(rig.game.nightSummary(4)).toMatch(/^(Marked|Left the page)/);
  }, 240_000);

  it('a ledger line the table does not know still travels, as text', async () => {
    const story = contract();
    const [run] = await games();
    const base = run!.saves.find((s) => s.night === 3 && s.at === 'point' && s.path === 'fog')!.save;
    const blob = JSON.parse(base.resume.inkState) as { ledger: unknown[]; point: { ledgerLen: number } };
    blob.ledger.splice(2, 0, { night: 1, text: 'A line nobody wrote — yet.', hand: 'preye', kind: 'note', id: '' });
    blob.point.ledgerLen += 1;
    const save: SaveGame = { ...base, resume: { ...base.resume, inkState: JSON.stringify(blob) } };
    const short = encodeShortBytes(save, story)!;
    expect(short.literalLines).toBe(1);
    const got = one(decodeSaveCode(await encodeSaveCode(save, { story }), story, NOW));
    expect(parseResumeBlob(got.resume.inkState)!.ledger).toEqual(blob.ledger.slice(0, blob.point.ledgerLen));
    expect(parseAnyCode(await encodeSaveCode(save, { story }))).toMatchObject({ ok: true, value: { version: 2 } });
  }, 240_000);
});

// --------------------------------------------------------------------- wording

describe('what the player is told', () => {
  it('the last scene is "One year later", not a thirteenth night', () => {
    expect(nightLabel(13, 'Exact Change')).toBe('One year later');
    expect(nightLabel(13, '')).toBe('One year later');
    expect(nightLabel(4, 'Yellow Boots')).toBe('Night 4: Yellow Boots');
    expect(nightLabel(4, '')).toBe('Night 4');
    expect(nightLabelInline(4, 'Yellow Boots')).toBe('night 4: Yellow Boots');
    expect(nightLabelInline(13, 'Exact Change')).toBe('one year later');
    // one helper for the UI and the saves
    for (const n of [1, 12, 13]) expect(nightName(n)).toBe(uiNightName(n));
    expect(SAVE_TEXT.continueLabel(13, 'Exact Change')).toBe('Continue: One year later');
    expect(SAVE_TEXT.continueLabel(1, 'Exact Change')).toBe('Continue: Night 1: Exact Change');
    expect(SAVE_TEXT.replayLabel(13, 'Exact Change')).toBe('Replay of one year later');
    expect(SAVE_TEXT.replayConfirm(13, 'Exact Change')).not.toMatch(/Night 13/);
    expect(SAVE_TEXT.importDone(13, 'Exact Change')).not.toMatch(/night 13/i);
    expect(SAVE_TEXT.importDone(2, 'Smoke')).toBe('Loaded. You are on night 2: Smoke.');
  });

  it('says plainly where a code continues from and what the file carries', () => {
    expect(SAVE_TEXT.exportExplanation).toMatch(/code continues from the start of the scene/);
    expect(SAVE_TEXT.exportExplanation).toMatch(/file carries everything/);
    expect(SAVE_TEXT.exportCodeNote).toMatch(/start of the current scene/);
    expect(SAVE_TEXT.exportFileNote).toMatch(/everything/);
    expect(SAVE_TEXT.importExplanation).toMatch(/start of the scene/);
  });
});
