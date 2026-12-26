// A small made-up story with the same shape as the real one: twelve nights,
// eight phases, the route table of story/README.md, the real state.ink and
// ledger.ink. The reader's own tests run on it, so the reader is tested even
// while real nights are missing, and against stories that are broken on
// purpose:
//
//   miniStory()                      a sound story
//   miniStory({ blocker: true })     resting before dawn on night 11 quietly makes Morning impossible
//   miniStory({ earlyBlocker: true }) the same for night 2's "nothing" (a long search: not in the tests)
//   miniStory({ deadEnd: true })     one reply on night 3 runs out of story
//   miniStory({ badValue: true })    night 4 takes a trust point away
//   miniStory({ visitCount: true })  night 5 reads a visit count across a save
import { parseBible } from '../lib/vocab.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../lib/source.mjs';

const pad = (n) => String(n).padStart(2, '0');

function night(n, title, next, o) {
  const nn = pad(n), S = `n${nn}_seat1, n${nn}_seat2, n${nn}_seat3`;
  const people = o.people || [];
  const hub = people.map((p) => `+ [${p}, waiting # hotspot:${p}]\n    -> look_${p}`).join('\n');
  const looks = people.map((p) => `= look_${p}
DIR: Tari looks at ${p}. # look:tari:${p}
+ {not on_board(${p.toUpperCase()}) && seats_taken() < 3} [Give a seat # seat:${p}]
    ~ take_seat(${S}, ${p.toUpperCase()})
+ {on_board(${p.toUpperCase()})} [Ask to wait # unseat:${p}]
    ~ leave_seat(${S}, ${p.toUpperCase()})
+ [Look at somebody else # go:back]
- -> hub
`).join('\n');
  const marks = (o.marks || people).map((p) => `+ [${p} # mark:${p}]\n    ~ n${nn}_mark = ${p.toUpperCase()}\n    ~ n${nn}_right = ${o.tomorrow === p ? 'true' : 'false'}\n    DIR: A small mark. # sfx:pencil`).join('\n');
  const dawn = (o.dawn || []).map(([id, k, body]) => `+ [Do ${id} # dawn:${id}]\n    ~ n${nn}_dawn = ${k}\n${(body || '').split('\n').filter(Boolean).map((l) => '    ' + l).join('\n')}\n    TARI: ${id}, then.`).join('\n');
  return `INCLUDE state.ink
INCLUDE ledger.ink

~ begin_night(${n})
-> recap

${o.noSeats ? '' : `=== function on_board(who) ===
~ return has_seat(${S}, who)

=== function seats_taken() ===
~ return seats_used(${S})
`}
=== recap ===
SUNNY: Night ${n} in Kelewe. # phase:recap # save:recap # radio
TITLE: ${title} # card:night
-> jetty

=== jetty ===
${o.jettyTop || ''}
DIR: The Old Jetty. # phase:jetty # save:jetty # route:0
${o.jetty || `-> hub

= hub
${hub}
+ {seats_taken() == 3} [Ring the bell # hotspot:bell]
    -> boarding

${looks}`}

=== boarding ===
${o.boardingTop || ''}
DIR: They sit. # phase:boarding # save:boarding
${o.tomorrow && people.length ? `~ n${nn}_carried = on_board(${o.tomorrow.toUpperCase()})` : ''}
${o.boarding || ''}
-> crossing

=== crossing ===
DIR: Patience leaves the jetty. # phase:crossing # save:crossing # do:cast_off # route:5
${o.crossing || ''}
{ smooth():
    DAUDA: Smooth tonight. # losable
- else:
    DAUDA: Hold the seat.
}
-> fog

=== fog ===
SOUND: The radio stops. # phase:fog # save:fog # radio:cut # do:enter_fog # sfx:silence
${o.fog !== undefined ? o.fog : `${marks}
+ [Leave the page as it is # mark:none]
    DIR: Tari closes the book. # sfx:book_close
-
DIR: Nobody speaks.`}
-> shore

=== shore ===
DIR: The Far Shore. # phase:shore # save:shore # do:dock # route:100
-> dawn

=== dawn ===
DIR: The Old Jetty again. # phase:dawn # save:dawn # route:0
${o.dawnBody !== undefined ? o.dawnBody : `${dawn}
-
${o.dawnTail || ''}
DAUDA: Sleep, Tari.`}
-> lastbeat

=== lastbeat ===
DIR: First grey light. # phase:lastbeat # save:lastbeat
${o.last || ''}
${o.end || `TITLE: ${next} # card:next\n-> END`}
`;
}

const reply = (label, effect, other = 'Fine night.') => `DAUDA: Well?
* [${label}]
    TARI: ${label}
${effect.split('\n').filter(Boolean).map((l) => '    ' + l).join('\n')}
    DAUDA: Mm.
* [${other}]
    TARI: ${other}
    DAUDA: If you say so.
* [(Say nothing.) # silence]
    DIR: Tari listens to the engine. # beat
    DAUDA: Quiet tonight.
-`;
const bond = (n) => reply(`Thank you, Dauda. Night ${n}.`, '~ bond_dauda()', `Count the tickets, night ${n}.`);

export function miniStory({ blocker = false, earlyBlocker = false, deadEnd = false, badValue = false, visitCount = false } = {}) {
  const bible = parseBible(fs.readFileSync(path.join(repoRoot, 'docs', 'story.md'), 'utf8'));
  const T = (n) => bible.titles.get(n) || `Night ${n}`;
  const files = new Map();
  const put = (n, o) => files.set(`night${pad(n)}.ink`, night(n, T(n), T(n + 1), o));

  put(1, {
    jetty: '-> boarding',
    boardingTop: '~ n01_seat1 = RISI\n~ n01_seat2 = DAUDA\n~ n01_seat3 = GIRL\n~ n01_carried = true',
    boarding: '~ item_banknote = true\nLEDGER: Child. One new note. # fare:girl # item:banknote',
    crossing: bond(1), marks: ['risi', 'dauda', 'girl'], tomorrow: 'girl',
    dawn: [['keep', 'N01_KEEP'], ['hand_in', 'N01_HAND_IN']],
  });
  put(2, {
    people: ['risi', 'ebi', 'zainab', 'felix'], tomorrow: 'risi', crossing: bond(2),
    dawn: [['warn', 'N02_WARN', '~ trust_risi = true\n~ risi_by_water = true'], ['stove', 'N02_STOVE', '~ risi_by_water = true'], ['nothing', 'N02_NOTHING', '~ town_shop = SHOP_BURNED']],
    last: '~ item_burned_key = true\nLEDGER: A burned key. # item:burned_key',
  });
  put(3, {
    people: ['kunle2', 'ifeoma', 'ebi', 'tonye'], tomorrow: 'kunle2',
    crossing: deadEnd ? `DAUDA: Well?
* [Ask about the suit.]
    TARI: That suit.
    -> DONE
* [Fine night.]
    TARI: Fine night.
* [(Say nothing.) # silence]
    DIR: Tari waits. # beat
-` : bond(3),
    dawn: [['letter', 'N03_LETTER', '~ trust_couple = true\n~ town_wedding = WED_MARRIED'], ['wait', 'N03_WAIT', '~ trust_couple = true\n~ town_wedding = WED_POSTPONED'], ['nothing', 'N03_NOTHING', '~ town_wedding = WED_LEFT']],
  });
  put(4, {
    people: ['ese', 'zainab', 'felix', 'ebi'], tomorrow: 'ese', marks: ['ese', 'zainab', 'felix', 'ebi', 'nengi'], crossing: bond(4),
    dawn: [['carry', 'N04_CARRY', '~ trust_gate = true'], ['warn_boma', 'N04_WARN_BOMA', '~ trust_gate = true'], ['keep_nengi', 'N04_KEEP_NENGI', '~ trust_gate = true'], ['nothing', 'N04_NOTHING', `~ town_nengi = NENGI_CLINIC${badValue ? '\n~ trust_risi = false' : ''}`]],
  });
  put(5, {
    people: ['boma', 'ebi', 'zainab', 'tonye'], tomorrow: 'boma',
    crossing: `${visitCount ? '{ jetty.look_ebi:\n    ~ town_school = true\n}\n' : ''}{ item_burned_key:
    -> key_talk
}
-> after_key

= key_talk
${reply('Mama, your key.', '~ trust_risi = true\n~ n05_key_returned = true\n~ item_burned_key = false\nDIR: She takes the key. # drop:burned_key', 'Keep the key safe.')}
-> after_key

= after_key
${bond(5)}`,
    dawn: [['photos', 'N05_PHOTOS', '~ boma_evidence = 2\n~ boma_job = BOMA_SACKED\n~ trust_gate = true'], ['log', 'N05_LOG', '~ add_evidence()\n~ trust_gate = true'], ['quiet', 'N05_QUIET', '~ boma_job = BOMA_KEYS']],
  });
  put(6, {
    people: ['halima', 'halima2', 'ebi', 'felix'], tomorrow: 'halima2',
    crossing: `${reply('Look at this old ledger.', '~ proof_ledger = true', 'Mind the spray.')}\n${bond(6)}`,
    dawn: [['hide', 'N06_HIDE', '~ proof_halima = true\n~ halima_state = HALIMA_RECALLED'], ['warn', 'N06_WARN', '~ halima_state = HALIMA_IN_TOWN'], ['send', 'N06_SEND', '~ halima_state = HALIMA_IN_TOWN\n~ add_evidence()']],
  });
  put(7, {
    people: ['sunny', 'kunle', 'ebi', 'zainab'], tomorrow: 'sunny',
    boarding: '{ on_board(KUNLE):\n    ~ trust_couple = true\n}',
    crossing: `${reply('Sunny, read this ledger.', '~ proof_ledger = true', 'No music tonight?')}\n${bond(7)}`,
    dawn: [['now', 'N07_WARN_NOW', '~ trust_sunny = true\n~ proof_halima = true\n~ town_radio = RADIO_STRANGER'], ['wait', 'N07_WAIT'], ['transmitter', 'N07_TRANSMITTER', '~ trust_sunny = true\n~ town_radio = RADIO_PIRATE']],
  });
  put(8, {
    people: ['wariso', 'felix', 'ebi', 'zainab'], tomorrow: 'wariso', crossing: bond(8),
    dawn: [['record', 'N08_RECORD', '~ proof_wariso = true\n~ wariso_state = WARISO_RECORDED'], ['watch', 'N08_WATCH', '~ wariso_state = WARISO_SHAKEN\n{ boma_job == BOMA_SACKED:\n    ~ boma_job = BOMA_OPERATOR\n}'], ['dream', 'N08_DREAM', '~ wariso_state = WARISO_DREAM']],
  });
  put(9, {
    people: ['dauda', 'zainab', 'tonye', 'ebi'], tomorrow: 'dauda',
    jettyTop: '{ n07_dawn == N07_WAIT && proof() >= 2:\n    ~ trust_sunny = true\n}',
    crossing: reply('Dauda, look at this ledger.', '~ proof_ledger = true', 'Hold on, Dauda.'),
    dawn: [['trust', 'N09_TRUST_SELF', '~ trust_dauda = true'], ['tell', 'N09_TELL', '{ dauda_bond >= 3:\n    ~ trust_dauda = true\n}']],
  });
  put(10, {
    people: ['risi', 'kunle', 'nengi', 'sunny', 'wariso', 'boma', 'blessing2'], tomorrow: 'blessing2',
    jettyTop: '{ town_wedding == WED_LEFT:\n    ~ proof_halima = true\n    { halima_state == HALIMA_RECALLED:\n        ~ halima_state = HALIMA_RETURNED\n    }\n}',
    boarding: `{ on_board(RISI):
    ~ trust_risi = true
}
{ on_board(KUNLE):
    ~ trust_couple = true
}
{ on_board(NENGI):
    ~ trust_gate = true
}
{ on_board(SUNNY):
    ~ trust_sunny = true
}
{ on_board(WARISO) && wariso_state == WARISO_SHAKEN:
    ~ proof_wariso = true
}
{ on_board(BOMA):
    ~ add_evidence()
}
{ (on_board(BOMA) || on_board(NENGI)) && trust_gate:
    ~ boma_goes_anyway = true
}`,
    dawn: [['boats', 'N10_BOATS', '~ town_boats = true'], ['school', 'N10_SCHOOL', '~ town_school = true'], ['clinic', 'N10_CLINIC', '~ town_clinic = true']],
    dawnTail: '~ halima_may_return()',
  });
  const q = (id, k, label, effect) => `* [${label} # ask:${id}]\n    ~ note_question(${k})\n${effect ? effect.split('\n').map((l) => '    ' + l).join('\n') + '\n' : ''}    OTHER TARI: I can tell you that much.\n    -> asked`;
  files.set('night11.ink', night(11, T(11), T(12), {
    jetty: '-> boarding',
    boardingTop: '~ n11_seat1 = EBI\n~ n11_seat2 = ZAINAB\n~ n11_seat3 = TARI2\n~ n11_carried = true',
    marks: ['ebi', 'zainab', 'tari2'], tomorrow: 'tari2',
    crossing: `-> questions

= questions
OTHER TARI: Ask.
${q('father', 'Q_FATHER', 'What did my father count?', '~ proof_ledger = true')}
${q('gate', 'Q_GATE', 'Who was at the gate?', '{ trust_gate:\n    ~ boma_goes_anyway = true\n}')}
${q('wariso', 'Q_WARISO', 'Did Wariso say it?', '{ wariso_state == WARISO_SHAKEN:\n    ~ proof_wariso = true\n}')}
${q('dauda', 'Q_DAUDA', 'Where was Dauda?', '')}
${q('nengi', 'Q_NENGI', 'Did the child get out?', '')}
${q('end', 'Q_END', 'How does it end?', '')}

= asked
{ n11_q3 == 0:
    -> questions
}
OTHER TARI: That is three.`,
    dawn: [['mend', 'N11_MEND', '~ trust_dauda = true'], ['prepare', 'N11_PREPARE'], ['rest', 'N11_REST']],
    dawnTail: '~ halima_may_return()',
  }).replace('=== recap ===', `=== function note_question(k) ===
{
- n11_q1 == 0:
    ~ n11_q1 = k
- n11_q2 == 0:
    ~ n11_q2 = k
- else:
    ~ n11_q3 = k
}

=== recap ===`));
  put(12, {
    noSeats: true,
    jetty: `-> empty

= empty
+ [Wait # go:wait]
    ~ n12_stood = true
    NENGI: Tari! The gate is going.
    -> boarding
+ [Cast off alone # go:leave]
    ~ left_alone = true
    DIR: Tari lets go of the rope.
    -> boarding`,
    boardingTop: blocker ? '{ n11_dawn == N11_REST:\n    ~ left_alone = true\n}' : earlyBlocker ? '{ n02_dawn == N02_NOTHING:\n    ~ left_alone = true\n}' : '',
    crossing: `{ not left_alone:
    -> promise
}
-> out

= promise
${reply('Next year. Same night, same boat.', '~ made_promise = true', 'Go with them, Nengi.')}
-> out

= out
DIR: Dark water.`,
    fog: 'DIR: Fog.',
    dawnBody: '~ ending = ending_now()\nDIR: Morning.',
    end: `{
- ending == END_MORNING:
    TITLE: Morning # card:next
- ending == END_EVERYBODY_OUT:
    TITLE: Everybody Out # card:next
- ending == END_THREE_SEATS:
    TITLE: Three Seats # card:next
- else:
    TITLE: The Empty Jetty # card:next
}
-> END`,
  });
  files.set('epilogue.ink', `INCLUDE state.ink
INCLUDE ledger.ink

~ begin_night(13)
-> scene

=== scene ===
DIR: One year later. The Old Jetty. # cam:jetty_wide
NENGI: You said you'd wait for me.
TARI: Sorry. Am I late?
-> END
`);
  return files;
}

// Stand-ins for nights that are not written yet, so the whole game can be read
// today. Only missing files are filled; what the reader then reports about the
// stand-in nights themselves means nothing.
export function standIns(storyDir = path.join(repoRoot, 'story')) {
  const all = miniStory();
  const out = new Map();
  for (const [file, text] of all) if (!fs.existsSync(path.join(storyDir, file))) out.set(file, text);
  return out;
}
