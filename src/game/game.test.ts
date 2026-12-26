import { describe, expect, it } from 'vitest';
import { hashLineId as audioHash } from '../audio/lineId';
import { MemoryBackend } from '../save';
import { NightRunner, ROUGH, SMOOTH, type StoryLine } from '../story';
import { compileNightFromDisk } from '../story/testkit';
import { hashLineId, parseResumeBlob, spokenLinesOf } from './game';
import { autoplay, makeRig, seeded, settle, silent, talkative, untilNightEnd, type Policy, type Rig } from './testkit';

const PHASES = ['recap', 'jetty', 'boarding', 'crossing', 'fog', 'shore', 'dawn', 'lastbeat'];

async function playNight1(policy: Policy, setup: (rig: Rig) => void = () => undefined): Promise<Rig> {
  const rig = makeRig();
  setup(rig);
  const phases: string[] = [];
  rig.game.events.on('phase', (p) => phases.push(p.phase));
  autoplay(rig, policy);
  const done = untilNightEnd(rig);
  expect(await rig.game.newGame(0)).toBe(true);
  await done;
  expect(phases.filter((p, i) => phases.indexOf(p) === i)).toEqual(PHASES);
  return rig;
}

describe('the runner', () => {
  it('copies saved globals in by name before the first line and ignores what does not fit', () => {
    const r = new NightRunner(compileNightFromDisk(1));
    expect(r.defaults()['dauda_bond']).toBe(0);
    r.applyGlobals({ dauda_bond: 2, trust_risi: true, clue_note_date: 'yes', no_such_variable: 5 });
    expect(r.get('dauda_bond')).toBe(2);
    expect(r.get('trust_risi')).toBe(true);
    expect(r.get('clue_note_date')).toBe(false); // wrong type: skipped
    expect(r.get('no_such_variable')).toBeUndefined();
    const first = r.next(SMOOTH);
    expect(first.type).toBe('line');
    expect(r.get('night')).toBe(1); // begin_night ran: the night starts from the top
    expect(r.get('dauda_bond')).toBe(2);
  });

  it('sets ride before every Continue and drowns losable lines on a rough ride', () => {
    for (const ride of [SMOOTH, ROUGH] as const) {
      const r = new NightRunner(compileNightFromDisk(1));
      r.jump('crossing');
      const lines: StoryLine[] = [];
      for (;;) {
        const step = r.next(ride);
        if (step.type === 'line') {
          expect(r.get('ride')).toBe(ride);
          lines.push(step.line);
        } else if (step.type === 'choices') r.choose(step.choices[0]!.index);
        else break;
        if (lines.some((l) => l.tags.phase === 'fog')) break;
      }
      const losable = lines.filter((l) => l.tags.losable);
      expect(losable.length).toBeGreaterThan(2);
      expect(losable.every((l) => l.lost === (ride === ROUGH))).toBe(true);
      expect(lines.filter((l) => !l.tags.losable).every((l) => !l.lost)).toBe(true);
      // The smooth-only confidence, and its quiet twin.
      expect(lines.some((l) => l.text.startsWith('He bought bread from me'))).toBe(ride === SMOOTH);
      expect(lines.some((l) => l.text.startsWith('Abeg, hold this boat steady'))).toBe(ride === ROUGH);
    }
  });

  it('examines a ledger object in a separate flow and comes back to the same place', () => {
    const r = new NightRunner(compileNightFromDisk(1));
    r.jump('dawn');
    const a = r.next(SMOOTH);
    r.debugSet('item_banknote', true);
    const lines = r.examine('banknote');
    expect(lines.map((l) => l.kind)).toEqual(['dir', 'dir', 'ledger', 'ledger']);
    expect(lines[2]!.tags.clue).toBe('note_date');
    expect(r.get('clue_note_date')).toBe(true);
    const b = r.next(SMOOTH);
    expect(a.type === 'line' && a.line.text.startsWith('The Old Jetty again')).toBe(true);
    expect(b.type === 'line' && b.line.text).toBe('One ticket. One me. And this.');
    expect(r.examine('banknote').map((l) => l.kind)).toEqual(['dir']); // already seen
    expect(r.examine('no_such_thing')).toEqual([]);
    expect(r.next(SMOOTH).type).toBe('line');
  });

  it('lists every line a night can speak, with the ids the game speaks them under', async () => {
    const listed = new Set(spokenLinesOf(compileNightFromDisk(1)).map((l) => `${l.speakerId}/${l.lineId}`));
    expect(listed.size).toBeGreaterThan(100);
    const rig = await playNight1(talkative);
    const spoken = rig.audio.calls.filter((c) => c.startsWith('speak ')).map((c) => {
      const words = c.split(' ');
      return `${words[1]}/${words[words.length - 1]}`;
    });
    expect(spoken.length).toBeGreaterThan(40);
    for (const s of spoken) expect(listed.has(s), s).toBe(true);
  });

  it('agrees with the audio module on line ids', () => {
    for (const t of ["You said you'd wait for me.", 'Ninety-nine. One hundred.', 'Ehn. At least the hands have manners.']) expect(hashLineId(t)).toBe(audioHash(t));
  });
});

describe('night 1, start to finish, with no picture', () => {
  it('a talkative player reaches the Smoke card', async () => {
    const rig = await playNight1(talkative);
    const t = rig.transcript;
    expect(t[0]).toBe("SUNNY: ...and that was for everybody still awake in Kelewe. You people don't sleep.");
    expect(t).toContain('CARD: Exact Change');
    expect(t).toContain("GIRL: You said you'd wait for me.");
    expect(t).toContain('GIRL: You press too hard. It goes through the page.');
    expect(t).toContain('LEDGER: One fare too many again tonight.');
    expect(t.at(-1)).toBe('END: night 1 -> Smoke');
    expect(rig.game.screen).toBe('nextcard');
    expect(rig.game.nextCard).toMatchObject({ night: 1, nextNight: 2, nextTitle: 'Smoke', available: false });
    expect(t.some((l) => l.startsWith('DIR:'))).toBe(false); // stage directions are not shown
    expect(rig.game.storyProblems).toEqual([]);

    // The ledger: three fares, the clues, the banknote and the page in another hand.
    const log = rig.game.ledgerLog;
    expect(log.filter((e) => e.kind === 'fare').map((e) => e.id)).toEqual(['risi', 'dauda', 'girl']);
    expect(log.filter((e) => e.kind === 'clue').map((e) => e.id)).toEqual(['no_ticket', 'knows_boat']);
    expect(log.filter((e) => e.kind === 'item').map((e) => e.id)).toEqual(['banknote', 'old_page']);
    expect(log.filter((e) => e.hand === 'preye').length).toBe(2);
    expect(rig.game.heldItems().sort()).toEqual(['banknote', 'old_page']);
    expect(rig.game.markOf(1)).toBe('girl');

    // The world was told what to do.
    const calls = rig.world.calls;
    for (const c of ['castOff', 'enterFog', 'leaveFog', 'dock', 'setSeat 0 risi', 'setSeat 1 dauda', 'setSeat 2 girl', 'act girl palm_on_wood', 'cam close:note', 'look dauda girl.boots', 'show blanket_folded', 'setRoute 0 cut', 'setRoute 72', 'setClock 2358', 'setWaiting dauda,risi,girl'])
      expect(calls, c).toContain(c);
    expect(calls.indexOf('castOff')).toBeLessThan(calls.indexOf('enterFog'));
    expect(calls.indexOf('enterFog')).toBeLessThan(calls.indexOf('leaveFog'));
    expect(calls.indexOf('leaveFog')).toBeLessThan(calls.indexOf('dock'));
    for (const c of ['radio on', 'radio cut', 'sfx bell_twice', 'sfx tin_whistle_far', 'music girl', 'music none']) expect(rig.audio.calls, c).toContain(c);
    expect(rig.audio.calls.some((c) => c.startsWith('speak sunny (radio)'))).toBe(true);

    // The save: night 1 finished, with a summary for the replay list.
    rig.saves.flush();
    const slot = rig.saves.listSlots()[0]!;
    expect(slot.main?.finishedNights).toEqual([1]);
    const save = rig.game.currentSave!;
    expect(save.ledger.nights[0]).toMatchObject({ night: 1, title: 'Exact Change', finished: true, summary: 'Marked the child. Before dawn: keep the note.' });
    expect(save.ledger.fares.map((f) => f.passenger)).toEqual(['risi', 'dauda', 'girl']);
    expect(save.ledger.objects).toEqual([{ id: 'banknote', night: 1, kept: true }, { id: 'old_page', night: 1, kept: true }]);
    expect(rig.saves.listReplayableNights(save.id).map((n) => n.night)).toEqual([1]);
  });

  it('a silent player gets a whole night too, and somebody notices every silence', async () => {
    const rig = await playNight1(silent);
    const t = rig.transcript;
    expect(t.at(-1)).toBe('END: night 1 -> Smoke');
    expect(t).toContain('GIRL: You don\'t have to talk. I only like the engine.');
    expect(t).toContain('DAUDA: Hm. Some nights he took his time too.');
    expect(t.filter((l) => l === '> (Say nothing.)').length).toBeGreaterThanOrEqual(5);
    expect(rig.game.markOf(1)).toBe('none');
    expect(rig.game.globals()['n01_kind_to_girl']).toBe(true);
    expect(rig.game.currentSave!.ledger.nights[0]!.summary).toBe('Left the page unmarked. Before dawn: hand it in as a fake.');
    expect(rig.world.calls).toContain('show note_in_pocket'); // Dauda slipped it back
  });

  it('shows stage directions in words in the described mode', async () => {
    const rig = await playNight1(silent, (r) => r.game.setDescribe(true));
    expect(rig.transcript).toContain('DIR: She gets off, then turns round.');
  });

  it('a rough ride loses jokes and warmth, never the story', async () => {
    const rough = await playNight1(talkative, (r) => (r.world.smoothness = 0.1));
    const smooth = await playNight1(talkative);
    const lost = rough.transcript.filter((l) => l.endsWith(': —'));
    expect(lost.length).toBeGreaterThanOrEqual(4);
    expect(lost.every((l) => /^[A-Z ]+: —$/.test(l))).toBe(true);
    expect(smooth.transcript.some((l) => l.endsWith(': —'))).toBe(false);
    expect(rough.transcript).toContain('MAMA RISI: Abeg, hold this boat steady. My fish is dancing.');
    expect(smooth.transcript).toContain('CAPTION: A tin whistle. Two thin notes, somewhere close.');
    expect(rough.transcript).not.toContain('CAPTION: A tin whistle. Two thin notes, somewhere close.');
    expect(rough.game.globals()['ride_overall']).toBe(ROUGH);
    expect(smooth.game.globals()['ride_overall']).toBe(SMOOTH);
    // Everything a later night needs is the same either way.
    for (const k of ['item_banknote', 'item_old_page', 'n01_mark', 'n01_dawn', 'clue_knows_boat', 'dauda_bond', 'n01_father_marked']) expect(rough.game.globals()[k], k).toBe(smooth.game.globals()[k]);
    // Story mode keeps the ride smooth whatever the water does.
    const story = await playNight1(talkative, (r) => {
      r.world.smoothness = 0.1;
      r.game.applySettings({ storyMode: true });
    });
    expect(story.transcript.some((l) => l.endsWith(': —'))).toBe(false);
    expect(story.world.autopilot).toBe(true);
  });

  it('a bump turns the ride rough at once and says so; the next losable line is lost; story mode shrugs it off', async () => {
    const play = async (storyMode: boolean): Promise<{ rig: Rig; rides: Array<{ ride: number; phase: string }> }> => {
      const rides: Array<{ ride: number; phase: string }> = [];
      let bumped = false;
      const rig = await playNight1(talkative, (r) => {
        r.game.applySettings({ storyMode });
        r.game.events.on('ride', (e) => rides.push({ ride: e.ride, phase: r.game.phase }));
        // The hull clips something as soon as the crossing begins. The water itself stays calm (smoothness 1).
        r.game.events.on('phase', (p) => {
          if (p.phase !== 'crossing' || bumped) return;
          bumped = true;
          r.world.bump(0.3);
          // The event is out before any line has asked for the ride.
          expect(rides.length).toBe(storyMode ? 0 : 1);
        });
      });
      return { rig, rides };
    };
    const hit = await play(false);
    expect(hit.rides[0]).toEqual({ ride: ROUGH, phase: 'crossing' });
    // The test clock does not wait, so the rough spell covers the lines that follow at once.
    expect(hit.rig.transcript.some((l) => l.endsWith(': —'))).toBe(true);
    const story = await play(true);
    expect(story.rides).toEqual([]);
    expect(story.rig.transcript.some((l) => l.endsWith(': —'))).toBe(false);
  });

  it('random players always reach the end', async () => {
    for (let seed = 1; seed <= 12; seed++) {
      const rig = await playNight1(seeded(seed), (r) => (r.world.smoothness = seed % 2 ? 1 : 0.2));
      expect(rig.transcript.at(-1), `seed ${seed}`).toBe('END: night 1 -> Smoke');
      expect(rig.game.storyProblems).toEqual([]);
    }
  });
});

describe('timed lines', () => {
  it('moves on by itself and takes the silence choice when replies run out', async () => {
    const rig = makeRig();
    rig.game.applySettings({ lineAdvance: 'timed' });
    // The bot only takes the choices that wait (hotspots, marks, dawn); it never taps a line or a reply.
    autoplay(rig, silent, { tap: false });
    const done = untilNightEnd(rig);
    await rig.game.newGame(0);
    await done;
    const picks = rig.transcript.filter((l) => l.startsWith('> '));
    expect(picks.filter((l) => l === '> (Say nothing.) (timeout)').length).toBeGreaterThanOrEqual(5);
    expect(picks.filter((l) => l.startsWith('> (Say nothing.)') && !l.endsWith('(timeout)'))).toEqual([]);
    expect(picks).toContain('> Leave the page as it is'); // a mark waits; the bot chose
    expect(rig.transcript.at(-1)).toBe('END: night 1 -> Smoke');
  });

  it('only replies run out: hotspots, marks and dawn wait for ever', async () => {
    const rig = makeRig({ manual: true });
    rig.game.applySettings({ lineAdvance: 'timed' });
    const kinds: string[] = [];
    rig.game.events.on('choices', (s) => kinds.push(`${s.kind}:${s.timeoutMs === null ? 'waits' : 'timed'}`));
    await rig.game.newGame(0);
    await rig.clock.advance(120_000);
    expect(rig.game.currentChoices?.kind).toBe('hotspots'); // an hour could pass; the jetty waits
    await rig.clock.advance(3_600_000);
    expect(rig.game.currentChoices?.kind).toBe('hotspots');
    rig.game.pickHotspot('dauda');
    await rig.clock.advance(7_000);
    expect(rig.game.currentChoices?.kind).toBe('replies');
    expect(rig.game.currentChoices?.timeoutMs).toBe(12_000);
    await rig.clock.advance(9_000);
    expect(rig.game.currentChoices?.kind).toBe('replies');
    await rig.clock.advance(4_000);
    expect(rig.transcript).toContain('> (Say nothing.) (timeout)');
    expect(kinds.slice(0, 2)).toEqual(['hotspots:waits', 'replies:timed']);
  });

  it('in tap mode nothing runs out, a tap is not taken too early, and a beat holds the tap back', async () => {
    const rig = makeRig({ manual: true });
    await rig.game.newGame(0);
    await rig.clock.advance(50);
    const first = rig.game.currentLine!;
    expect(first.mode).toBe('tap');
    expect(rig.game.advance()).toBe(false); // inside the guard
    await rig.clock.advance(600_000);
    expect(rig.game.currentLine).toBe(first); // ten minutes: still waiting
    expect(rig.game.advance()).toBe(true);
    await rig.clock.advance(300);
    expect(rig.game.currentLine!.line.text).toContain('Eleven thirty-five');
    // Go to Dauda and say nothing: "Fine. Don't greet me..." follows a DIR with # beat.
    for (let i = 0; i < 40 && rig.game.currentChoices === null; i++) {
      rig.game.advance();
      await rig.clock.advance(400);
    }
    expect(rig.game.currentChoices?.kind).toBe('hotspots');
    rig.game.pickHotspot('dauda');
    await rig.clock.advance(2000);
    rig.game.advance();
    await rig.clock.advance(300);
    const set = rig.game.currentChoices!;
    expect(set.kind).toBe('replies');
    expect(set.timeoutMs).toBeNull();
    await rig.clock.advance(600_000);
    expect(rig.game.currentChoices).toBe(set);
  });

  it('holds stop the clock: pause and the ledger', async () => {
    const rig = makeRig({ manual: true });
    rig.game.applySettings({ lineAdvance: 'timed' });
    await rig.game.newGame(0);
    await rig.clock.advance(100);
    const first = rig.game.currentLine!;
    rig.game.setHold('ledger', true);
    expect(rig.world.paused).toBe(true);
    await rig.clock.advance(60_000);
    expect(rig.game.currentLine).toBe(first);
    rig.game.setPaused(true);
    rig.game.setHold('ledger', false);
    await rig.clock.advance(60_000);
    expect(rig.game.currentLine).toBe(first);
    expect(rig.audio.paused).toBe(true);
    rig.game.setPaused(false);
    expect(rig.world.paused).toBe(false);
    await rig.clock.advance(first.durationMs);
    expect(rig.game.currentLine).not.toBe(first);
  });
});

describe('saving and loading', () => {
  it('resumes at every save point with the same transcript from there on (README save points)', async () => {
    for (const seed of [3, 8]) {
      const policy = seeded(seed);
      const backend = new MemoryBackend();
      const rig = makeRig({ backend, deps: { resumeMode: 'savepoint' } });
      // Keep a copy of storage as it stands just after each save point line.
      const points: { phase: string; at: number; store: Map<string, string> }[] = [];
      rig.game.events.on('savePoint', (p) => {
        rig.saves.flush();
        const store = new Map<string, string>();
        for (const k of backend.keys()) store.set(k, backend.getItem(k)!);
        points.push({ phase: p.path, at: rig.transcript.length, store });
      });
      rig.game.setDescribe(true); // so the save lines themselves (stage directions) are in the transcript
      autoplay(rig, policy);
      const done = untilNightEnd(rig);
      await rig.game.newGame(0);
      await done;
      expect(points.map((p) => p.phase)).toEqual(PHASES);

      for (const point of points) {
        const copy = new MemoryBackend();
        for (const [k, v] of point.store) copy.setItem(k, v);
        const again = makeRig({ backend: copy, deps: { resumeMode: 'savepoint' } });
        again.game.setDescribe(true);
        autoplay(again, policy);
        const end = untilNightEnd(again);
        const cont = again.saves.getContinue()!;
        expect(cont.scene, point.phase).toBe(point.phase);
        expect(await again.game.continueGame(cont.id)).toBe(true);
        await end;
        expect(again.transcript, `seed ${seed}, from ${point.phase}`).toEqual(rig.transcript.slice(point.at));
        expect(again.game.globals(), `seed ${seed}, from ${point.phase}`).toEqual(rig.game.globals());
        expect(again.game.ledgerLog).toEqual(rig.game.ledgerLog);
        expect(again.world.calls.find((c) => c.startsWith('restoreScene'))).toContain(`phase=${point.phase === 'recap' ? 'recap' : PHASES[PHASES.indexOf(point.phase)]}`);
      }
    }
  });

  it('by default resumes at the very line, from a save taken anywhere', async () => {
    const policy = seeded(5);
    const backend = new MemoryBackend();
    const rig = makeRig({ backend });
    const snaps: { at: number; store: Map<string, string> }[] = [];
    let n = 0;
    rig.game.events.on('line', () => {
      if (n++ % 9 !== 4) return; // every ninth line, wherever that falls
      rig.saves.flush();
      const store = new Map<string, string>();
      for (const k of backend.keys()) store.set(k, backend.getItem(k)!);
      snaps.push({ at: rig.transcript.length - 1, store });
    });
    autoplay(rig, policy);
    const done = untilNightEnd(rig);
    await rig.game.newGame(1);
    await done;
    expect(snaps.length).toBeGreaterThan(8);
    for (const snap of snaps) {
      const copy = new MemoryBackend();
      for (const [k, v] of snap.store) copy.setItem(k, v);
      const again = makeRig({ backend: copy });
      autoplay(again, policy);
      const end = untilNightEnd(again);
      await again.game.continueGame(again.saves.getContinue()!.id);
      await end;
      expect(again.transcript, `from line ${snap.at}`).toEqual(rig.transcript.slice(snap.at));
      expect(again.game.globals()).toEqual(rig.game.globals());
      expect(again.game.ledgerLog).toEqual(rig.game.ledgerLog);
      // Only the last lines of the log are kept in a save.
      const tail = again.game.log.map((e) => e.text);
      expect(tail.length).toBeGreaterThan(70);
      expect(tail).toEqual(rig.game.log.map((e) => e.text).slice(-tail.length));
    }
  });

  it('falls back to the save point when the night file has changed since the save', async () => {
    const backend = new MemoryBackend();
    const rig = makeRig({ backend });
    const stop = autoplay(rig, talkative);
    await rig.game.newGame(0);
    await new Promise<void>((resolve) => rig.game.events.on('line', (p) => p.line.text === 'I know.' && resolve()));
    stop();
    rig.game.quitToMenu();
    // Pretend the save was made with another build of night 1.
    const id = rig.saves.getContinue()!.id;
    const save = rig.saves.load(id);
    if (!save.ok) throw new Error('no save');
    const blob = parseResumeBlob(save.value.save.resume.inkState)!;
    expect(blob.exact).not.toBeNull();
    expect(blob.point?.path).toBe('shore');
    rig.saves.saveNow({ ...save.value.save, resume: { ...save.value.save.resume, inkState: JSON.stringify({ ...blob, hash: 'different' }) } });
    const again = makeRig({ backend });
    const first = new Promise<string>((resolve) => again.game.events.on('line', (p) => resolve(p.line.text)));
    await again.game.continueGame(id);
    expect(await first).toBe('Thank God for land. Dauda, carry this basket.'); // first shown line of `shore`
    expect(again.game.ledgerLog.filter((e) => e.kind === 'fare').length).toBe(3);
  });

  it('keeps a clue found by examining the banknote, across a reload', async () => {
    const backend = new MemoryBackend();
    const rig = makeRig({ backend });
    const stop = autoplay(rig, silent);
    await rig.game.newGame(0);
    await new Promise<void>((resolve) => rig.game.events.on('line', (p) => p.line.text === 'Not really.' && resolve()));
    stop();
    expect(rig.game.heldItems()).toEqual(['banknote']);
    const seen = rig.game.examine('banknote');
    expect(seen.seen.length).toBe(2);
    expect(seen.written.map((e) => e.text)).toEqual(["Year on the note is next year's.", "Printer's mistake? It does not feel like a mistake."]);
    expect(seen.cams).toContain('note_year');
    expect(rig.game.examine('banknote').written).toEqual([]);
    rig.game.quitToMenu();

    const again = makeRig({ backend });
    autoplay(again, silent);
    const end = untilNightEnd(again);
    await again.game.continueGame(again.saves.getContinue()!.id);
    expect(again.game.globals()['clue_note_date']).toBe(true);
    expect(again.game.ledgerLog.some((e) => e.kind === 'clue' && e.id === 'note_date')).toBe(true);
    await end;
    // Dauda's dawn lines change because the year was seen.
    expect(again.transcript).toContain('TARI: Look at the year on it.');
    expect(again.transcript).toContain("DAUDA: Printer's mistake.");
  });

  it('replaying a finished night starts a separate branch and keeps the original', async () => {
    const rig = makeRig();
    const stopFirst = autoplay(rig, talkative);
    const first = untilNightEnd(rig);
    await rig.game.newGame(0);
    await first;
    stopFirst();
    const original = rig.game.currentSave!;
    rig.game.quitToMenu();
    const stop = autoplay(rig, silent);
    const done = untilNightEnd(rig);
    expect(await rig.game.startReplay(0, 1)).toBe(true);
    await done;
    stop();
    const replay = rig.game.currentSave!;
    expect(replay.id).not.toBe(original.id);
    expect(replay.kind).toBe('replay');
    expect(replay.story.globals['n01_mark']).toBe(0);
    const kept = rig.saves.load(original.id);
    expect(kept.ok && kept.value.save.story.globals['n01_mark']).toBe(3);
    expect(rig.saves.listSlots()[0]!.branches.length).toBe(1);
  });

  it('skipping the recap goes to the jetty and still shows the title', async () => {
    const rig = makeRig();
    await rig.game.newGame(0);
    await settle();
    expect(rig.game.phase).toBe('recap');
    expect(rig.game.skipRecap()).toBe(true);
    await settle();
    expect(rig.transcript).toContain('CARD: Exact Change');
    rig.game.advance();
    await settle();
    await settle();
    expect(rig.game.phase).toBe('jetty');
    expect(rig.game.currentChoices?.kind).toBe('hotspots');
    expect(rig.game.skipRecap()).toBe(false);
  });

  it('flows from night 1 straight into night 2 when it exists, and frees night 1', async () => {
    // There is no night 2 yet, so night 1's own file stands in for it.
    const rig = makeRig();
    const loader = (rig.game as unknown as { loader: { load(n: number): Promise<unknown> } }).loader;
    const real = loader.load.bind(loader);
    const asked: number[] = [];
    loader.load = (n: number) => {
      asked.push(n);
      return real(n === 2 ? 1 : n);
    };
    autoplay(rig, talkative);
    let done = untilNightEnd(rig);
    await rig.game.newGame(0);
    expect(asked).toContain(1);
    await done;
    expect(rig.game.nextCard).toMatchObject({ nextNight: 2, nextTitle: 'Smoke', available: true });
    expect(rig.saves.getContinue()).toMatchObject({ night: 2, nightTitle: 'Smoke', scene: 'recap', finishedNights: [1] });
    done = untilNightEnd(rig);
    const nights: number[] = [];
    rig.game.events.on('night', (n) => nights.push(n.night));
    expect(await rig.game.beginNextNight()).toBe(true);
    expect(nights).toEqual([2]);
    expect(rig.game.heldItems()).toContain('banknote'); // carried over before the first line
    await done;
    // The banknote from night 1 is still in the ledger.
    expect(rig.game.ledgerLog.filter((e) => e.night === 1 && e.kind === 'item' && e.id === 'banknote').length).toBe(1);
    expect(rig.game.heldItems()).toContain('banknote');
  });
});

describe('second audit fixes: the fog, the clock, debug jumps', () => {
  /** Plays night 1 with a fog that closes in `closesAfterMs` after `enterFog` has already resolved (never, if null). */
  async function fogNight(closesAfterMs: number | null): Promise<{ enteredAt: number; firstFogLineAt: number; depthThen: number }> {
    const rig = makeRig();
    let enteredAt = -1;
    rig.world.enterFog = () => {
      enteredAt = rig.clock.t;
      rig.world.fogDepth = 0;
      if (closesAfterMs !== null) rig.clock.setTimeout(() => (rig.world.fogDepth = 1), closesAfterMs);
      return Promise.resolve();
    };
    let firstFogLineAt = -1;
    let depthThen = -1;
    rig.game.events.on('caption', (c) => {
      if (!c.text.startsWith('The radio stops') || firstFogLineAt >= 0) return;
      firstFogLineAt = rig.clock.t;
      depthThen = rig.world.fogDepth;
    });
    autoplay(rig, talkative);
    const done = untilNightEnd(rig);
    await rig.game.newGame(0);
    await done;
    return { enteredAt, firstFogLineAt, depthThen };
  }

  it('holds the first line of the fog until the world says the fog has closed in', async () => {
    const r = await fogNight(5000);
    expect(r.enteredAt).toBeGreaterThan(0);
    expect(r.depthThen).toBeGreaterThan(0.5);
    expect(r.firstFogLineAt - r.enteredAt).toBeGreaterThanOrEqual(5000);
    expect(r.firstFogLineAt - r.enteredAt).toBeLessThan(5600);
  });

  it('never hangs on a fog that does not come: the night goes on after a bounded wait', async () => {
    const r = await fogNight(null);
    expect(r.depthThen).toBe(0);
    expect(r.firstFogLineAt - r.enteredAt).toBeGreaterThanOrEqual(14_000);
    expect(r.firstFogLineAt - r.enteredAt).toBeLessThan(15_000);
  });

  it('adds no wait at all when the boat is already inside the bank', async () => {
    const rig = makeRig();
    let enteredAt = -1;
    let lineAt = -1;
    const real = rig.world.enterFog.bind(rig.world);
    rig.world.enterFog = () => {
      enteredAt = rig.clock.t;
      return real();
    };
    rig.game.events.on('caption', (c) => {
      if (c.text.startsWith('The radio stops') && lineAt < 0) lineAt = rig.clock.t;
    });
    autoplay(rig, silent);
    const done = untilNightEnd(rig);
    await rig.game.newGame(0);
    await done;
    expect(lineAt - enteredAt).toBeLessThan(200);
  });

  it('a debug jump to the jetty lands on the jetty at once, with no title card in between', async () => {
    const rig = makeRig({ manual: true });
    await rig.game.newGame(0);
    await rig.clock.advance(100);
    expect(rig.game.phase).toBe('recap');
    expect(rig.game.debugJump('jetty', { hold: true })).toBe(true);
    await rig.clock.advance(50);
    expect(rig.game.phase).toBe('jetty');
    expect(rig.transcript.some((l) => l.startsWith('CARD:'))).toBe(false);
  });

  it('a held debug jump keeps the first line of its scene until a tap, however long that is', async () => {
    const rig = makeRig({ manual: true });
    await rig.game.newGame(0);
    await rig.clock.advance(100);
    expect(rig.game.debugJump('shore', { hold: true })).toBe(true);
    await rig.clock.advance(120_000);
    expect(rig.game.phase).toBe('shore');
    const before = rig.transcript.length;
    expect(rig.game.advance()).toBe(true);
    await rig.clock.advance(60_000);
    expect(rig.transcript.length).toBeGreaterThan(before);
  });

  it('a dawn the story gives no time for clears the clock instead of leaving the fog\'s 11:58 up', async () => {
    const rig = makeRig({ nights: [1, 13], manual: true });
    await rig.game.newGame(0);
    await rig.clock.advance(100);
    expect(await rig.game.debugNight(13, 'fog')).toBe(true);
    await rig.clock.advance(100);
    // The fog of the last scene carries no clock tag of its own: give it the 11:58 it has when played through.
    const clocks: string[] = [];
    rig.game.events.on('clock', (c) => clocks.push(c.clock));
    (rig.game.scene as { clock: string }).clock = '2358';
    expect(rig.game.debugJump('dawn')).toBe(true);
    await rig.clock.advance(3000);
    expect(rig.game.phase).toBe('dawn');
    expect(rig.game.scene.clock).toBe('');
    expect(clocks).toEqual(['']);
    expect(rig.world.calls.some((c) => c === 'setClock ')).toBe(true);
  });
});
