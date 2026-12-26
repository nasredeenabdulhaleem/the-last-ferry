import { describe, expect, it } from 'vitest';
import { choiceSetKind, formatClock, parseChoice, parseLine, parseTags } from './parse';
import { PEOPLE } from './people';
import { readStoryFile } from './testkit';

describe('parseLine', () => {
  it('reads a spoken line', () => {
    const l = parseLine('MAMA RISI: Tari! Bring this boat closer.\n', ['act:risi:board'])!;
    expect(l.kind).toBe('speech');
    expect(l.speaker).toBe('Mama Risi');
    expect(l.speakerId).toBe('risi');
    expect(l.text).toBe('Tari! Bring this boat closer.');
    expect(l.tags.act).toEqual([{ who: 'risi', action: 'board' }]);
    expect(l.lost).toBe(false);
  });

  it('knows every kind of prefix', () => {
    expect(parseLine('DIR: She shakes her head.', [])!.kind).toBe('dir');
    expect(parseLine('LEDGER: M. Risi. One ticket.', ['fare:risi'])!.kind).toBe('ledger');
    expect(parseLine('SOUND: A tin whistle.', ['sfx:tin_whistle_faint'])!.kind).toBe('sound');
    expect(parseLine('TITLE: Exact Change', ['card:night'])!.kind).toBe('title');
    expect(parseLine('GIRL: No.', [])!.speaker).toBe('The child');
    expect(parseLine('OTHER HALIMA: Count us.', [])!.speakerId).toBe('halima2');
    expect(parseLine('ANNOUNCER: Good evening.', ['radio'])!.speakerId).toBe('announcer');
  });

  it('keeps a colon inside the words', () => {
    const l = parseLine('SUNNY: Dedication time. Kunle says: Ifeoma, three days to go.', ['radio'])!;
    expect(l.speaker).toBe('Midnight Sunny');
    expect(l.text).toBe('Dedication time. Kunle says: Ifeoma, three days to go.');
  });

  it('returns null for an empty line and treats a line without a prefix as a direction', () => {
    expect(parseLine('  \n', ['beat'])).toBeNull();
    expect(parseLine('something odd', [])!.kind).toBe('dir');
  });
});

describe('parseTags', () => {
  it('reads every line tag of the contract', () => {
    const t = parseTags([
      'phase:crossing', 'save:crossing', 'do:cast_off', 'route:5', 'clock:2340', 'cam:close:note', 'act:girl:palm_on_wood',
      'look:tari:girl.boots', 'look:dauda:water', 'sfx:pencil', 'sfx:boots_squeak', 'music:sunny', 'radio', 'radio:cut',
      'fare:girl', 'item:banknote', 'clue:no_ticket', 'drop:watch', 'hand:preye', 'show:fish_parcel', 'hide:page',
      'beat:long', 'losable', 'card:next', 'id: N1 Girl / Wait',
    ]);
    expect(t.phase).toBe('crossing');
    expect(t.save).toBe('crossing');
    expect(t.do).toEqual(['cast_off']);
    expect(t.route).toBe(5);
    expect(t.clock).toBe('2340');
    expect(t.cam).toBe('close:note');
    expect(t.act).toEqual([{ who: 'girl', action: 'palm_on_wood' }]);
    expect(t.look).toEqual([{ who: 'tari', target: 'girl.boots' }, { who: 'dauda', target: 'water' }]);
    expect(t.sfx).toEqual(['pencil', 'boots_squeak']);
    expect(t.music).toBe('sunny');
    expect(t.radio).toBe(true);
    expect(t.radioSet).toBe('cut');
    expect(t.fare).toBe('girl');
    expect(t.item).toBe('banknote');
    expect(t.clue).toBe('no_ticket');
    expect(t.drop).toBe('watch');
    expect(t.hand).toBe('preye');
    expect(t.show).toEqual(['fish_parcel']);
    expect(t.hide).toEqual(['page']);
    expect(t.beat).toBe(3);
    expect(t.losable).toBe(true);
    expect(t.card).toBe('next');
    expect(t.id).toBe('N1 Girl / Wait');
    expect(t.unknown).toEqual([]);
  });

  it('has quiet defaults and keeps what it does not know', () => {
    const t = parseTags(['beat', 'save:jetty.hub', 'wibble:1', 'do:fly', 'route:abc']);
    expect(t.beat).toBe(1.5);
    expect(t.save).toBe('jetty.hub');
    expect(t.hand).toBe('tari');
    expect(t.radio).toBe(false);
    expect(t.radioSet).toBeNull();
    expect(t.unknown).toEqual(['wibble:1', 'do:fly', 'route:abc']);
    expect(parseTags(null).unknown).toEqual([]);
    expect(parseTags(['# sfx:bell_twice ']).sfx).toEqual(['bell_twice']);
  });
});

describe('parseChoice', () => {
  it('reads every choice tag', () => {
    expect(parseChoice(0, 'You miss him.', [])).toMatchObject({ kind: 'reply', id: '', label: 'You miss him.', index: 0 });
    expect(parseChoice(1, '(Say nothing.)', ['silence'])).toMatchObject({ kind: 'silence', id: '' });
    expect(parseChoice(2, 'Mama Risi, on the bench', ['hotspot:risi'])).toMatchObject({ kind: 'hotspot', id: 'risi' });
    expect(parseChoice(0, 'Give her a seat', ['seat:risi'])).toMatchObject({ kind: 'seat', id: 'risi' });
    expect(parseChoice(0, 'Ask her to wait', ['unseat:risi'])).toMatchObject({ kind: 'unseat', id: 'risi' });
    expect(parseChoice(0, 'The child', ['mark:girl'])).toMatchObject({ kind: 'mark', id: 'girl' });
    expect(parseChoice(3, 'Leave the page as it is', ['mark:none'])).toMatchObject({ kind: 'mark', id: 'none' });
    expect(parseChoice(0, 'Keep the note', ['dawn:keep'])).toMatchObject({ kind: 'dawn', id: 'keep' });
    expect(parseChoice(0, 'What did my father count?', ['ask:father'])).toMatchObject({ kind: 'ask', id: 'father' });
    expect(parseChoice(0, 'Look at somebody else', ['go:back'])).toMatchObject({ kind: 'go', id: 'back' });
  });

  it('sorts sets by how they are shown', () => {
    const c = (kind: string, i: number) => parseChoice(i, 'x', kind ? [kind] : []);
    expect(choiceSetKind([c('', 0), c('', 1), c('silence', 2)])).toBe('replies');
    expect(choiceSetKind([c('hotspot:a', 0), c('hotspot:bell', 1)])).toBe('hotspots');
    expect(choiceSetKind([c('mark:a', 0), c('mark:none', 1)])).toBe('marks');
    expect(choiceSetKind([c('dawn:a', 0), c('dawn:b', 1)])).toBe('dawn');
    expect(choiceSetKind([c('seat:a', 0), c('go:back', 1)])).toBe('actions');
  });
});

describe('formatClock', () => {
  it('writes the wheelhouse clock as people say it', () => {
    expect(formatClock('2358')).toBe('11:58 pm');
    expect(formatClock('2340')).toBe('11:40 pm');
    expect(formatClock('0340')).toBe('3:40 am');
    expect(formatClock('0005')).toBe('12:05 am');
  });
});

describe('people', () => {
  it('matches the CONST ids in story/state.ink', () => {
    const whole = readStoryFile('state.ink');
    const src = whole.slice(whole.indexOf('3. PEOPLE'), whole.indexOf('4. THE TWO'));
    const found = [...src.matchAll(/^CONST (\w+) = (\d+)\s*\/\/ (\w+)\s/gm)].map((m) => ({ n: Number(m[2]), id: m[3] }));
    expect(found.length).toBeGreaterThanOrEqual(20);
    for (const f of found) expect(PEOPLE.find((p) => p.n === f.n)?.id, `CONST ${f.n}`).toBe(f.id);
    expect(PEOPLE.length).toBe(found.length);
  });
});
