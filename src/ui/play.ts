/**
 * What is on screen while a night is played: the clock, the buttons, the line
 * being spoken, the replies, the people on the jetty, captions for sounds.
 *
 * The layer itself lets every pointer event through to the 3D picture; only
 * its own controls take input, so steering and looking stay with the world.
 */
import { orderForScreen, type ChoiceSetView, type LinePresentation } from '../game';
import { formatClock, nightName, type StoryChoice } from '../story';
import type { UiContext } from './context';
import { append, clear, h, icon } from './dom';

const HERS = new Set(['girl', 'nengi']);

export interface PlayView {
  element: HTMLElement;
  /** A marks set is waiting and the ledger was closed: offer to open it again. */
  setMarkPrompt(on: boolean): void;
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
  const hotspots = h('div.lf-hotspots', { role: 'group', 'aria-label': 'On the jetty' });
  let hotspotButtons: { id: string; el: HTMLButtonElement }[] = [];
  let raf = 0;
  let listed = false;
  const placeHotspots = (): void => {
    raf = 0;
    if (hotspotButtons.length === 0 || listed) return;
    const vw = window.innerWidth;
    const topLimit = top.getBoundingClientRect().bottom + 6;
    const bottomLimit = bottom.getBoundingClientRect().top + bottom.offsetHeight * 0.45;
    const placed: DOMRect[] = [];
    // The round buttons at the side (touch) are in the way too. (x and y here are centres.)
    const sr = side.getBoundingClientRect();
    if (sr.width > 0 && sr.height > 8) placed.push(new DOMRect(sr.left + sr.width / 2, sr.top + sr.height / 2, sr.width, sr.height));
    const spots: { el: HTMLElement; x: number; y: number }[] = [];
    let fits = true;
    hotspotButtons.forEach((b, i) => {
      const p = world.hotspotScreenPosition(b.id);
      const w = b.el.offsetWidth;
      const hh = b.el.offsetHeight;
      const yMin = topLimit + hh / 2;
      const yMax = Math.max(yMin, bottomLimit - hh / 2);
      // Something the picture cannot place still gets a button: stacked on the left, above the hint.
      const x = Math.min(vw - w / 2 - 8, Math.max(w / 2 + 8, p && p.visible ? p.x : w / 2 + 12));
      const y0 = Math.min(yMax, Math.max(yMin, p && p.visible ? p.y : bottomLimit - hh / 2 - i * (hh + 8)));
      // Do not let two labels sit on top of each other: try the nearest free row, below then above.
      const free = (y: number): boolean => y >= yMin - 0.5 && y <= yMax + 0.5 && !placed.some((r) => Math.abs(r.x - x) < (r.width + w) / 2 + 4 && Math.abs(r.y - y) < (r.height + hh) / 2 + 4);
      let y = y0;
      let found = free(y);
      for (let k = 1; !found && k <= 14; k++) {
        for (const dir of [1, -1]) {
          const tryY = y0 + dir * k * (hh + 6) * 0.5;
          if (free(tryY)) {
            y = tryY;
            found = true;
            break;
          }
        }
      }
      if (!found) fits = false;
      placed.push(new DOMRect(x, y, w, hh));
      spots.push({ el: b.el, x: x - w / 2, y: y - hh / 2 });
    });
    if (!fits) {
      // Too many people for this screen: a plain list instead, in the same order.
      listed = true;
      hotspots.classList.add('list');
      hotspots.style.top = `${Math.round(topLimit)}px`;
      hotspots.style.bottom = `${Math.max(0, Math.round(window.innerHeight - bottomLimit))}px`;
      for (const b of hotspotButtons) b.el.style.transform = '';
      return;
    }
    for (const sp of spots) sp.el.style.transform = `translate(${Math.round(sp.x)}px, ${Math.round(sp.y)}px)`;
    raf = requestAnimationFrame(placeHotspots);
  };
  const showHotspots = (set: ChoiceSetView | null): void => {
    cancelAnimationFrame(raf);
    raf = 0;
    clear(hotspots);
    hotspotButtons = [];
    listed = false;
    // While the bell is one of the things to pick on the jetty, the round bell button would be a second copy of it.
    side.classList.toggle('bell-offered', !!set && set.choices.some((c) => c.kind === 'hotspot' && c.id === 'bell'));
    hotspots.classList.remove('list');
    hotspots.style.top = '';
    hotspots.style.bottom = '';
    if (!set) return;
    for (const c of set.choices.filter((x) => x.kind === 'hotspot')) {
      const bell = c.id === 'bell';
      const el = h(
        `button.lf-hotspot${bell ? '.bell' : ''}`,
        { type: 'button', 'data-hotspot': c.id, onclick: () => game.choose(c.index) },
        h('span.ring', null, bell ? icon('bell') : h('span.eye')),
        h('span', null, c.label),
        bell ? h('span.keyhint', { 'aria-hidden': 'true' }, 'Space') : null,
      );
      hotspots.append(el);
      hotspotButtons.push({ id: c.id, el });
    }
    placeHotspots();
  };

  // ------------------------------------------------------------ bottom: captions, line, choices
  const captions = h('div.lf-captions', { 'aria-live': 'polite' });
  const nameEl = h('div.lf-name');
  const lineEl = h('p.lf-line');
  const continueBtn = h('button.lf-continue', { type: 'button', 'aria-label': 'Continue (Enter)' }, icon('next'));
  const dlg = h('div.lf-dlg', { hidden: true }, nameEl, lineEl, continueBtn);
  dlg.addEventListener('click', () => {
    ctx.audio.unlock();
    game.advance();
  });
  const choices = h('div.lf-choices', { hidden: true });
  const hint = h('p.lf-hint', { hidden: true });
  const prompt = h(
    'div.lf-prompt',
    { hidden: true },
    h('p.lf-hint', null, 'The ledger is open on your knee.'),
    h('button.lf-btn.primary', { type: 'button', onclick: () => ctx.openLedger('fares') }, icon('pencil'), 'Open the ledger'),
  );
  const bottom = h('div.lf-bottom', null, captions, dlg, choices, hint, prompt);
  const slip = h('div.lf-slip', { hidden: true, role: 'status' });

  const element = h('div.lf-play', { hidden: true }, hotspots, top, side, slip, bottom);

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
        dlg.classList.add('lost');
        clear(lineEl);
        lineEl.append('—', h('span.lost-note', null, 'lost under the engine'));
        ctx.announce(`${line.speaker} says something. It is lost in the noise of the water.`);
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
      staleTimer = window.setTimeout(() => {
        if (!game.currentLine && !replyOpen) hideLine();
      }, 900);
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
    hint.hidden = true;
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
      const people = set.choices.filter((c) => c.id !== 'bell').length;
      hint.textContent = people > 0 ? (bell ? 'Look at who is waiting. Ring the bell to cast off.' : 'Look at who is waiting.') : 'Ring the bell to cast off.';
      hint.hidden = false;
      ctx.announce(`${hint.textContent} ${set.choices.map((c) => c.label).join('. ')}.`);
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
      hint.hidden = true;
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

  return {
    element,
    setMarkPrompt(on) {
      prompt.hidden = !(on && markPending && game.currentChoices?.kind === 'marks');
      ledgerBtn.classList.toggle('nudge', !prompt.hidden);
    },
    dispose() {
      cancelAnimationFrame(raf);
      window.clearTimeout(staleTimer);
      for (const off of offs) off();
      element.remove();
    },
  };
}
