/**
 * What is on screen while a night is played: the clock, the buttons, the line
 * being spoken, the replies, the people on the jetty, captions for sounds.
 *
 * The layer itself lets every pointer event through to the 3D picture; only
 * its own controls take input, so steering and looking stay with the world.
 */
import { orderForScreen, type ChoiceSetView, type LinePresentation } from '../game';
import { PEOPLE, formatClock, nightName, type StoryChoice } from '../story';
import type { UiContext } from './context';
import { append, clear, h, icon } from './dom';

const HERS = new Set(['girl', 'nengi']);
const PERSON_IDS: ReadonlySet<string> = new Set(PEOPLE.map((p) => p.id));
/** Keys for what is on offer, in order: 1 to 9, 0 for the tenth, then Q E R T for a crowded jetty. */
export const PICK_KEYS = '1234567890QERT';
/**
 * Where a pin may stand, tried in order, as steps of its own width (sideways) and height (up) from the spot
 * straight above the head. A crowd fans out to the sides before it climbs, and each pin keeps a line to its head.
 */
const PIN_SPOTS: ReadonlyArray<readonly [number, number]> = [
  [0, 0], [0, 0.7], [-0.95, 0.35], [0.95, 0.35], [-1.1, 1.05], [1.1, 1.05], [0, 1.4], [-2, 0.8], [2, 0.8],
  [-1.6, 1.8], [1.6, 1.8], [0, 2.2], [-2.6, 1.6], [2.6, 1.6], [-1.2, 2.7], [1.2, 2.7], [0, 3.1], [-3.2, 2.4], [3.2, 2.4],
];

export interface PlayView {
  element: HTMLElement;
  /** A marks set is waiting and the ledger was closed: offer to open it again. */
  setMarkPrompt(on: boolean): void;
  /** Number keys: take the nth thing on offer (0 = the first), whatever it is: a reply, a seat, a person on the jetty. */
  pickNumber(n: number): boolean;
  /**
   * Arrow keys: move keyboard focus through what is on offer. With `enter` false it only
   * moves when focus is already inside the set (so the arrows keep steering under way).
   */
  moveFocus(dir: 1 | -1, enter: boolean): boolean;
  /** Tab from inside the play screen: the next (or previous) control, round and round. */
  tabFocus(dir: 1 | -1): boolean;
  dispose(): void;
}

export function createPlayView(ctx: UiContext): PlayView {
  const { game, world } = ctx;
  const offs: (() => void)[] = [];

  // ------------------------------------------------------------ top
  const nightLabel = h('b');
  const clockLabel = h('span.clock');
  const sep = h('span.sep', { 'aria-hidden': 'true' }, '·');
  const chip = h('div.lf-chip', { role: 'status', 'aria-label': 'Night and time' }, nightLabel, sep, clockLabel);
  const seats = h('div.lf-chip.lf-seats-chip', { hidden: true });
  const saved = h('div.lf-saved', { 'aria-hidden': 'true' }, 'Saved');
  const skip = h('button.lf-hud-btn', { type: 'button', hidden: true, onclick: () => game.skipRecap() }, icon('skip'), h('span', null, 'Skip'));
  const hudButton = (name: string, label: string, key: string, fn: () => void): HTMLButtonElement =>
    h('button.lf-hud-btn', { type: 'button', 'aria-label': `${label} (${key})`, title: `${label} (${key})`, onclick: fn }, icon(name), h('span', null, label));
  const logBtn = hudButton('log', 'Log', 'L', () => ctx.openLog());
  const ledgerBtn = hudButton('ledger', 'Ledger', 'Tab', () => ctx.openLedger());
  const pauseBtn = hudButton('pause', 'Pause', 'Esc', () => ctx.openPause());
  const top = h('div.lf-top', null, h('div.lf-top-left', null, chip, seats, skip, saved), h('div.lf-top-right', null, logBtn, ledgerBtn, pauseBtn));

  // ------------------------------------------------------------ phone buttons
  const bellBtn = h('button.lf-hud-btn.bell', { type: 'button', 'aria-label': 'Ring the bell', onclick: () => game.ringBell() }, icon('bell'), h('span', null, 'Bell'));
  let slow = false;
  const slowBtn = h(
    'button.lf-hud-btn.slow',
    {
      type: 'button',
      'aria-pressed': 'false',
      'aria-label': 'Slow the engine',
      onclick: () => {
        slow = !slow;
        slowBtn.setAttribute('aria-pressed', String(slow));
        game.setSlow(slow);
      },
    },
    icon('slow'),
    h('span', null, 'Slow'),
  );
  const side = h('div.lf-side', null, bellBtn, slowBtn);

  // ------------------------------------------------------------ jetty
  // Nothing is drawn over the people. Each person in the picture wears a small numbered pin
  // above the head; the names are in a compact list at the foot of the screen, numbered the
  // same, which scrolls when the jetty is crowded. The picture itself can be tapped too (the
  // world tells the game), so the pins take no input of their own.
  const pins = h('div.lf-pins', { 'aria-hidden': 'true' });
  // The lines from pins to heads lie in a layer of their own under the pins, so a line never runs across a number.
  const stems = h('div.lf-pins.lf-stems', { 'aria-hidden': 'true' });
  const spotList = h('div.lf-spots', { hidden: true, role: 'group', 'aria-label': 'On the jetty' });
  const jettyBell = h('button.lf-spot.bell', { type: 'button', hidden: true, 'data-hotspot': 'bell' });
  interface Spot {
    id: string;
    el: HTMLButtonElement;
    pin: HTMLElement | null;
    /** The line from the pin down to the head it belongs to. */
    stem: HTMLElement | null;
    /** Which of PIN_SPOTS the pin stood on last frame: tried first, so pins do not hop about as people sway. */
    at: number;
    index: number;
  }
  let spots: Spot[] = [];
  let raf = 0;
  /** The key that takes the nth thing on offer, or '' past the last key (the arrows and Enter still reach it). */
  const keyOf = (n: number): string => PICK_KEYS.charAt(n);
  const placePins = (): void => {
    raf = 0;
    if (spots.length === 0) return;
    const vw = window.innerWidth;
    const topLimit = top.getBoundingClientRect().bottom + 4;
    const listTop = (spotList.hidden ? jettyBar : spotList).getBoundingClientRect().top - 4;
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    // The round buttons at the side (touch) are in the way too.
    const sr = side.getBoundingClientRect();
    if (sr.width > 0 && sr.height > 8) placed.push({ x: sr.left, y: sr.top, w: sr.width, h: sr.height });
    const hits = (x: number, y: number, w: number, hh: number): boolean => placed.some((r) => x < r.x + r.w + 3 && x + w + 3 > r.x && y < r.y + r.h + 3 && y + hh + 3 > r.y);
    for (const sp of spots) {
      const pin = sp.pin;
      if (!pin) continue;
      const p = world.hotspotScreenPosition(sp.id);
      const w = pin.offsetWidth || 26;
      const ph = pin.offsetHeight || 26;
      const hh = ph + 6; // with the least of its pointer
      // Somebody out of the picture, or behind the list, wears no pin: the list still names them.
      if (!p || !p.visible || p.y > listTop || p.y - hh < topLimit - hh * 0.5) {
        pin.hidden = true;
        if (sp.stem) sp.stem.hidden = true;
        continue;
      }
      // Straight above the head when there is room; in a crowd, the first free place to the side or higher.
      const spotAt = (k: number): { x: number; y: number } | null => {
        const o = PIN_SPOTS[k];
        if (!o) return null;
        const x = Math.min(vw - w - 6, Math.max(6, p.x - w / 2 + o[0] * (w + 4)));
        const y = Math.max(topLimit, p.y - hh) - o[1] * hh;
        return y < topLimit || hits(x, y, w, ph) ? null : { x, y };
      };
      let k = -1;
      let place: { x: number; y: number } | null = null;
      for (let i = 0; i < PIN_SPOTS.length && !place; i++) {
        place = spotAt(i);
        if (place) k = i;
      }
      // Where it stood last frame is kept unless the new place is clearly nearer the head (two steps), so nothing flickers as people sway.
      const last = spotAt(sp.at);
      if (last && (k < 0 || k >= sp.at - 1)) {
        place = last;
        k = sp.at;
      }
      if (!place) {
        pin.hidden = true;
        if (sp.stem) sp.stem.hidden = true;
        continue;
      }
      sp.at = k;
      const { x, y } = place;
      placed.push({ x, y, w, h: ph });
      pin.hidden = false;
      pin.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      if (sp.stem) {
        // From the foot of the pin to the head, however far the crowd has pushed the pin away.
        const fx = x + w / 2;
        const fy = y + ph;
        const dx = p.x - fx;
        const dy = Math.max(4, p.y - fy);
        sp.stem.hidden = false;
        sp.stem.style.height = `${Math.round(Math.hypot(dx, dy))}px`;
        sp.stem.style.transform = `translate(${Math.round(fx)}px, ${Math.round(fy)}px) rotate(${Math.atan2(-dx, dy).toFixed(3)}rad)`;
      }
    }
    raf = requestAnimationFrame(placePins);
  };
  /** Keep the list short enough to leave the people in view; half a row showing says "there is more". */
  const sizeSpots = (): void => {
    spotList.style.maxHeight = '';
    spotList.classList.remove('more');
    if (spotList.hidden || spotList.childElementCount === 0) return;
    if (getComputedStyle(spotList).gridAutoFlow.startsWith('column')) {
      // A phone on its side: one row that slides sideways.
      spotList.classList.toggle('more', spotList.scrollWidth > spotList.clientWidth + 2);
      return;
    }
    // A few people are always shown whole.
    if (spotList.childElementCount <= 3) return;
    const first = spotList.firstElementChild as HTMLElement;
    const pitch = first.offsetHeight + (parseFloat(getComputedStyle(spotList).rowGap) || 0);
    const room = Math.max(pitch * 2.55, window.innerHeight * (window.innerHeight < 480 ? 0.34 : 0.27));
    if (spotList.scrollHeight <= room + 2) return;
    const rows = Math.max(2, Math.floor(room / pitch - 0.55));
    spotList.style.maxHeight = `${Math.round((rows + 0.55) * pitch)}px`;
    spotList.classList.add('more');
  };
  const lightPin = (sp: Spot, on: boolean): void => {
    sp.pin?.classList.toggle('on', on);
  };
  const showHotspots = (set: ChoiceSetView | null): void => {
    cancelAnimationFrame(raf);
    raf = 0;
    clear(pins);
    clear(stems);
    clear(spotList);
    clear(jettyBell);
    spots = [];
    spotList.hidden = true;
    jettyBell.hidden = true;
    jettyBar.hidden = true;
    // While the bell is one of the things to pick on the jetty, the round bell button would be a second copy of it.
    const bell = set?.choices.find((c) => c.kind === 'hotspot' && c.id === 'bell') ?? null;
    side.classList.toggle('bell-offered', !!bell);
    if (!set) return;
    const people = set.choices.filter((c) => c.kind === 'hotspot' && c.id !== 'bell');
    people.forEach((c, n) => {
      const key = keyOf(n);
      const el = h(
        'button.lf-spot',
        { type: 'button', 'data-hotspot': c.id, 'aria-label': key ? `${c.label} (key ${key})` : c.label, onclick: () => game.choose(c.index) },
        h(`span.key${key ? '' : '.nokey'}`, { 'aria-hidden': 'true' }, key || String(n + 1)),
        h('span.lbl', null, c.label),
      );
      const stem = h('i.lf-stem', { hidden: true });
      const pin = h(`span.lf-pin${key ? '' : '.nokey'}`, { hidden: true, 'data-pin': c.id }, key || String(n + 1));
      const sp: Spot = { id: c.id, el, pin, stem, at: 0, index: c.index };
      for (const type of ['pointerenter', 'focus'] as const) el.addEventListener(type, () => lightPin(sp, true));
      for (const type of ['pointerleave', 'blur'] as const) el.addEventListener(type, () => lightPin(sp, false));
      spotList.append(el);
      pins.append(pin);
      stems.append(stem);
      spots.push(sp);
    });
    if (bell) {
      const key = keyOf(people.length);
      jettyBell.setAttribute('aria-label', `${bell.label} (${key ? `key ${key} or ` : ''}Space)`);
      jettyBell.onclick = () => game.choose(bell.index);
      append(jettyBell, h('span.key.ring', { 'aria-hidden': 'true' }, icon('bell')), h('span.lbl', null, bell.label), h('span.keyhint', { 'aria-hidden': 'true' }, key ? `${key} · Space` : 'Space'));
      jettyBell.hidden = false;
      spots.push({ id: 'bell', el: jettyBell, pin: null, stem: null, at: 0, index: bell.index });
    }
    spotList.hidden = people.length === 0;
    jettyBar.hidden = false;
    sizeSpots();
    placePins();
  };

  // ------------------------------------------------------------ bottom: captions, line, choices
  const captions = h('div.lf-captions', { 'aria-live': 'polite' });
  const nameEl = h('div.lf-name');
  const lineEl = h('p.lf-line');
  const continueBtn = h('button.lf-continue', { type: 'button', 'aria-label': 'Continue (Enter)' }, icon('next'));
  // `data-steer-through`: a finger that lands on the box and drags still steers the boat (src/engine/input.ts).
  const dlg = h('div.lf-dlg', { hidden: true, 'data-steer-through': '' }, nameEl, lineEl, continueBtn);
  let dlgDown: { x: number; y: number } | null = null;
  let dlgDragged = false;
  dlg.addEventListener('pointerdown', (e) => {
    dlgDown = { x: e.clientX, y: e.clientY };
    dlgDragged = false;
  });
  for (const type of ['pointermove', 'pointerup'] as const) {
    dlg.addEventListener(type, (e) => {
      if (dlgDown && Math.hypot(e.clientX - dlgDown.x, e.clientY - dlgDown.y) > 10) dlgDragged = true;
    });
  }
  dlg.addEventListener('click', () => {
    // Only a tap moves the talk on: a drag was the wheel.
    const dragged = dlgDragged;
    dlgDragged = false;
    dlgDown = null;
    if (dragged) return;
    ctx.audio.unlock();
    game.advance();
  });
  const choices = h('div.lf-choices', { hidden: true });
  const hint = h('p.lf-hint');
  const jettyBar = h('div.lf-jettybar', { hidden: true }, hint, jettyBell);
  const promptBtn = h('button.lf-btn.primary', { type: 'button', onclick: () => ctx.openLedger('fares') }, icon('pencil'), 'Open the ledger');
  const prompt = h('div.lf-prompt', { hidden: true }, h('p.lf-hint', null, 'The ledger is open on your knee.'), promptBtn);
  const bottom = h('div.lf-bottom', null, side, captions, dlg, choices, spotList, jettyBar, prompt);
  const slip = h('div.lf-slip', { hidden: true, role: 'status' });

  const element = h('div.lf-play', { hidden: true }, stems, pins, top, slip, bottom);
  // The controls of the play screen never take focus from a click or a tap, so Space stays
  // the bell and Tab stays the ledger. Focus comes to them from the keyboard only.
  element.addEventListener('mousedown', (e) => {
    if (e.target instanceof Element && e.target.closest('button')) e.preventDefault();
  });

  // ------------------------------------------------------------ lines
  let staleTimer = 0;
  let timerBar: HTMLElement | null = null;
  const hideLine = (): void => {
    dlg.hidden = true;
    timerBar?.remove();
    timerBar = null;
  };
  const showLine = (p: LinePresentation): void => {
    window.clearTimeout(staleTimer);
    const { line } = p;
    if (line.kind === 'ledger') {
      // Written, not spoken: a slip of ledger paper.
      clear(slip);
      slip.className = `lf-slip${line.tags.hand === 'preye' ? ' preye' : ''}`;
      append(
        slip,
        icon('pencil'),
        h('div', null, h('small', null, line.tags.hand === 'preye' ? 'In the ledger, in another hand' : 'Tari writes in the ledger'), line.text),
      );
      slip.hidden = false;
      hideLine();
      return;
    }
    clear(nameEl);
    timerBar?.remove();
    timerBar = null;
    dlg.className = 'lf-dlg';
    if (line.kind === 'dir') {
      dlg.classList.add('dir');
      nameEl.hidden = true;
      lineEl.textContent = line.text;
      ctx.announce(line.text);
    } else {
      nameEl.hidden = false;
      nameEl.className = `lf-name${HERS.has(line.speakerId) ? ' hers' : ''}`;
      append(nameEl, h('span', null, line.speaker), line.tags.radio ? h('span.via', null, 'on the radio') : null);
      if (line.lost) {
        // A line drowned by a rough ride: said in words and in shape, not by colour.
        dlg.classList.add('lost');
        clear(lineEl);
        lineEl.append(h('span.lost-words', { 'aria-hidden': 'true' }, '— — —  — —'), h('span.lost-note', null, icon('spray'), h('span', null, 'Lost to the spray. ', h('small', null, 'A rough ride drowns what people say.'))));
        ctx.announce(`${line.speaker} says something. It is lost to the spray: the ride is too rough to hear.`);
      } else {
        lineEl.textContent = line.text;
        ctx.announce(`${line.speaker}${line.tags.radio ? ', on the radio' : ''}: ${line.text}`);
      }
    }
    continueBtn.hidden = false;
    if (p.mode === 'timed' && p.durationMs > 300) {
      timerBar = h('div.lf-timer');
      timerBar.style.animationDuration = `${p.durationMs}ms`;
      dlg.append(timerBar);
    }
    dlg.hidden = false;
    // Restart the entrance animation for each new line.
    dlg.style.animation = 'none';
    void dlg.offsetWidth;
    dlg.style.animation = '';
  };
  offs.push(
    game.events.on('line', showLine),
    game.events.on('lineDone', ({ line }) => {
      if (line.kind === 'ledger') {
        slip.hidden = true;
        return;
      }
      // Keep the last line up, dimmed, in case a reply to it is about to be asked for.
      dlg.classList.add('stale');
      window.clearTimeout(staleTimer);
      // A lost line is on for a moment only: leave its box up long enough to be read.
      staleTimer = window.setTimeout(
        () => {
          if (!game.currentLine && !replyOpen) hideLine();
        },
        line.kind !== 'dir' && line.lost ? 2600 : 900,
      );
    }),
  );

  // ------------------------------------------------------------ choices
  let replyOpen = false;
  let markPending = false;
  const closeChoices = (): void => {
    replyOpen = false;
    choices.hidden = true;
    clear(choices);
    choices.className = 'lf-choices';
    showHotspots(null);
  };
  const choiceButton = (c: StoryChoice, n: number, set: ChoiceSetView): HTMLButtonElement => {
    const silence = c.kind === 'silence';
    const btn = h(
      `button.lf-choice${silence ? '.silence' : ''}`,
      {
        type: 'button',
        'data-choice': String(c.index),
        'data-kind': c.kind,
        'aria-label': silence ? 'Say nothing' : c.label,
        onclick: () => {
          ctx.audio.unlock();
          game.choose(c.index);
        },
      },
      n < 9 ? h('span.key', { 'aria-hidden': 'true' }, String(n + 1)) : null,
      silence ? h('span', null, h('span.dots', { 'aria-hidden': 'true' }, '… '), 'Say nothing') : h('span', null, c.label),
    );
    if (silence && set.timeoutMs !== null) {
      const drain = h('span.drain');
      drain.style.animationDuration = `${set.timeoutMs}ms`;
      btn.append(drain);
    }
    return btn;
  };
  let choiceGen = 0;
  const showChoices = (set: ChoiceSetView): void => {
    choiceGen++;
    closeChoices();
    markPending = set.kind === 'marks';
    if (set.kind === 'marks') {
      hideLine();
      ctx.openLedger('fares');
      return;
    }
    if (set.kind === 'hotspots') {
      hideLine();
      showHotspots(set);
      const bell = set.choices.some((c) => c.id === 'bell');
      const things = set.choices.filter((c) => c.id !== 'bell');
      const people = things.length;
      // Only people are counted as people: the shop, the queue and the boat are things to look at.
      const persons = things.filter((c) => PERSON_IDS.has(c.id)).length;
      const count = persons === people ? `${people} people are waiting.` : persons > 0 ? `${persons} people are waiting, and ${people - persons === 1 ? 'one more thing' : `${people - persons} more things`} to look at.` : `${people} things to look at.`;
      // With nobody there (an empty jetty, the far landing) there are still things to look at.
      const look = persons > 0 ? 'Look at who is waiting.' : 'Look around.';
      const words = people > 0 ? (bell ? `${look} Ring the bell to cast off.` : look) : 'Ring the bell to cast off.';
      // The bell has its own button beside these words, so they need not repeat it.
      hint.textContent = people > 0 ? (spotList.classList.contains('more') ? `${count} Scroll the list.` : look) : words;
      ctx.announce(`${words} ${spots.map((sp, i) => `${keyOf(i) ? `${keyOf(i)}, ` : ''}${sp.el.querySelector('.lbl')?.textContent ?? ''}`).join('. ')}.`);
      return;
    }
    const shown = orderForScreen(set);
    if (set.kind === 'dawn') {
      choices.classList.add('lf-dawn');
      choices.append(h('div.lf-panel-head', null, h('h2', null, 'Before dawn'), h('p', null, 'One thing. Only one.')));
      hideLine();
    }
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-label', set.kind === 'replies' ? 'Your reply' : set.kind === 'dawn' ? 'Before dawn' : 'What to do');
    shown.forEach((c, i) => choices.append(choiceButton(c, i, set)));
    if (set.kind === 'dawn' && game.heldItems().length > 0) {
      choices.append(h('button.lf-btn.quiet', { type: 'button', onclick: () => ctx.openLedger('objects') }, icon('ledger'), 'Look in the ledger first'));
    }
    // With motion reduced there is no draining bar: say in words what waiting does.
    if (set.timeoutMs !== null) choices.append(h('p.lf-timed-note', null, 'If you wait, Tari says nothing.'));
    choices.hidden = false;
    replyOpen = true;
    if (dlg.hidden === false) dlg.classList.add('stale');
    ctx.announce(`${set.kind === 'replies' ? 'Reply' : 'Choose'}: ${shown.map((c, i) => `${i + 1}, ${c.kind === 'silence' ? 'say nothing' : c.label}`).join('. ')}.`);
  };
  offs.push(
    game.events.on('choices', showChoices),
    game.events.on('choicesDone', ({ picked }) => {
      markPending = false;
      prompt.hidden = true;
      ledgerBtn.classList.remove('nudge');
      const btn = choices.querySelector<HTMLElement>(`[data-choice="${picked.index}"]`);
      if (btn) {
        btn.classList.add('picked');
        const gen = choiceGen;
        replyOpen = false;
        window.setTimeout(() => {
          // Only if nothing new has been offered in the meantime.
          if (gen !== choiceGen) return;
          if (!replyOpen) closeChoices();
          if (!game.currentLine) hideLine();
        }, 260);
      } else closeChoices();
      showHotspots(null);
    }),
  );

  // ------------------------------------------------------------ captions
  offs.push(
    game.events.on('caption', ({ text, durationMs }) => {
      if (!game.settings.subtitles) return;
      const bare = text.replace(/^\[|\]$/g, '');
      const el = h('div.lf-caption', null, `[ ${bare} ]`);
      captions.append(el);
      while (captions.childElementCount > 3) captions.firstElementChild?.remove();
      window.setTimeout(() => el.remove(), Math.max(1500, durationMs));
    }),
  );

  // ------------------------------------------------------------ status
  const refreshChip = (): void => {
    nightLabel.textContent = nightName(game.night);
    const clock = game.scene.clock;
    clockLabel.textContent = clock ? formatClock(clock) : game.nightTitle;
    skip.hidden = game.phase !== 'recap';
    const taken = game.scene.seats.filter((s) => s !== null).length;
    const onJetty = game.phase === 'jetty';
    seats.hidden = !onJetty;
    if (onJetty) {
      clear(seats);
      const pips = h('span.lf-seats', { 'aria-hidden': 'true' });
      for (let i = 0; i < 3; i++) pips.append(h(`i${i < taken ? '.on' : ''}`));
      append(seats, h('span', null, 'Seats'), pips, h('span.lf-sr', null, `${taken} of 3 seats taken`));
    }
    element.dataset['phase'] = game.phase;
  };
  let savedTimer = 0;
  offs.push(
    game.events.on('night', refreshChip),
    game.events.on('phase', refreshChip),
    game.events.on('clock', refreshChip),
    game.events.on('seats', refreshChip),
    game.events.on('saved', () => {
      saved.classList.add('on');
      window.clearTimeout(savedTimer);
      savedTimer = window.setTimeout(() => saved.classList.remove('on'), 1400);
    }),
    game.events.on('screen', ({ screen }) => {
      element.hidden = screen !== 'playing';
      if (screen !== 'playing') {
        closeChoices();
        hideLine();
        slip.hidden = true;
        prompt.hidden = true;
        clear(captions);
        slow = false;
        slowBtn.setAttribute('aria-pressed', 'false');
      } else refreshChip();
    }),
  );

  // ------------------------------------------------------------ keys
  /** The buttons of whatever is on offer now, in the order they are numbered. */
  const offered = (): HTMLElement[] => {
    if (!jettyBar.hidden) return spots.map((sp) => sp.el);
    if (!choices.hidden) return [...choices.querySelectorAll<HTMLElement>('button')];
    if (!prompt.hidden) return [promptBtn];
    return [];
  };
  const onResize = (): void => {
    if (jettyBar.hidden) return;
    sizeSpots();
  };
  window.addEventListener('resize', onResize);

  return {
    element,
    setMarkPrompt(on) {
      const was = prompt.hidden;
      prompt.hidden = !(on && markPending && game.currentChoices?.kind === 'marks');
      ledgerBtn.classList.toggle('nudge', !prompt.hidden);
      // The night waits on this button: put the keyboard on it.
      if (was && !prompt.hidden) window.setTimeout(() => !prompt.hidden && promptBtn.focus({ preventScroll: true }), 0);
    },
    pickNumber(n) {
      if (!jettyBar.hidden) {
        const sp = spots[n];
        return sp ? game.choose(sp.index) : false;
      }
      const set = game.currentChoices;
      if (!set || set.kind === 'hotspots' || set.kind === 'marks') return false;
      return game.chooseNth(n);
    },
    moveFocus(dir, enter) {
      const items = offered();
      if (items.length === 0) return false;
      const at = items.indexOf(document.activeElement as HTMLElement);
      if (at < 0 && !enter) return false;
      const next = at < 0 ? (dir > 0 ? 0 : items.length - 1) : (at + dir + items.length) % items.length;
      items[next]?.focus();
      items[next]?.scrollIntoView({ block: 'nearest' });
      return true;
    },
    tabFocus(dir) {
      const all = [...element.querySelectorAll<HTMLElement>('button')].filter((el) => !el.hasAttribute('disabled') && el.offsetParent !== null);
      // What is on offer comes first, then the buttons along the top.
      const first = offered();
      const order = [...first, ...all.filter((el) => !first.includes(el))];
      if (order.length === 0) return false;
      const at = order.indexOf(document.activeElement as HTMLElement);
      const next = at < 0 ? (dir > 0 ? 0 : order.length - 1) : (at + dir + order.length) % order.length;
      order[next]?.focus();
      order[next]?.scrollIntoView({ block: 'nearest' });
      return true;
    },
    dispose() {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.clearTimeout(staleTimer);
      for (const off of offs) off();
      element.remove();
    },
  };
}
