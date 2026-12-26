/**
 * The ledger: an old book with four kinds of page. Fares (tonight's, where
 * the fog mark is made with the pencil), clues, objects (which can be picked
 * up and looked at closely) and past nights. It can be opened at any time.
 */
import type { ChoiceSetView } from '../game';
import { itemName, nightName, nightTitle, personName, type LedgerEntry, type StoryChoice } from '../story';
import type { LedgerTab, UiContext } from './context';
import { clear, h, icon, trapFocus } from './dom';
import { banknoteThumb, openObjectViewer, type ViewerHandle } from './viewer';

export interface LedgerView {
  element: HTMLElement;
  open(tab?: LedgerTab): void;
  close(): void;
  isOpen(): boolean;
  /** The object viewer, when one is open (for tools). */
  viewer(): ViewerHandle | null;
  dispose(): void;
}

const TAB_NAMES: Readonly<Record<LedgerTab, string>> = { fares: 'Fares', clues: 'Clues', objects: 'Objects', nights: 'Past nights' };

function pencilMark(): SVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'lf-pencilmark');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<path d="M5 13.5c2 1.5 3.5 3.2 4.6 5.5C12 12.5 15 8 19.5 4.5"/>';
  return svg;
}

export function createLedgerView(ctx: UiContext, onClosed: () => void): LedgerView {
  const { game } = ctx;
  let open = false;
  let tab: LedgerTab = 'fares';
  let selected: StoryChoice | null = null;
  let viewer: ViewerHandle | null = null;
  let untrap: (() => void) | null = null;
  let before: HTMLElement | null = null;
  let closing = 0;
  const seenItems = new Set<string>();

  const tabs = h('div.lf-book-tabs', { role: 'tablist', 'aria-label': 'Pages of the ledger' });
  const closeBtn = h('button.lf-btn.lf-book-close', { type: 'button', onclick: () => close() }, icon('close'), 'Close');
  const left = h('section.lf-paper.left', { 'aria-label': 'Fares' });
  const right = h('section.lf-paper.right');
  const book = h('div.lf-book', null, h('div.lf-book-bar', null, tabs, closeBtn), h('div.lf-spread', null, left, right));
  const viewerLayer = h('div');
  const element = h('div.lf-ledger', { hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'The ledger' }, book, viewerLayer);

  const isSpread = (): boolean => window.innerWidth >= 860 && window.innerHeight >= 520;
  const marks = (): ChoiceSetView | null => (game.currentChoices?.kind === 'marks' ? game.currentChoices : null);
  const tonight = (): LedgerEntry[] => game.ledgerLog.filter((e) => e.night === game.night);

  // ------------------------------------------------------------ pages

  const entryLine = (e: LedgerEntry, margin: HTMLElement | null, extra: (Node | null)[] = []): HTMLElement =>
    h(
      `li${e.hand === 'preye' ? '.preye' : ''}`,
      null,
      margin ?? h('span.lf-margin'),
      h('span.txt', null, e.text, ...extra, e.hand === 'preye' ? h('span.hand-note', null, 'In another hand: Captain Preye’s') : null),
    );

  const renderFares = (page: HTMLElement): void => {
    clear(page);
    const set = marks();
    const night = game.night;
    const entries = tonight();
    const fares = entries.filter((e) => e.kind === 'fare');
    const notes = entries.filter((e) => e.kind === 'note' || (e.kind === 'item' && e.hand === 'preye'));
    const marked = game.markOf(night);
    page.append(h('div.lf-page-head', null, h('h3', null, 'M.V. Patience · Last boat'), h('span', null, `${nightName(night)} · ${ctx.year}`)));
    const list = h('ol.lf-ruled');
    if (fares.length === 0 && !set) list.append(h('li.empty', null, h('span.lf-margin'), h('span.txt', null, 'No fares yet tonight.')));
    const rows: { id: string; label: string; entry: LedgerEntry | null; choice: StoryChoice | null }[] = fares.map((e) => ({
      id: e.id,
      label: personName(e.id),
      entry: e,
      choice: set?.choices.find((c) => c.kind === 'mark' && c.id === e.id) ?? null,
    }));
    // Somebody the story lets us mark who has no fare line yet still gets a row.
    for (const c of set?.choices ?? []) {
      if (c.kind === 'mark' && c.id !== 'none' && !rows.some((r) => r.id === c.id)) rows.push({ id: c.id, label: c.label, entry: null, choice: c });
    }
    rows.forEach((row, i) => {
      const text = row.entry?.text ?? row.label;
      if (row.choice) {
        const choice = row.choice;
        const on = selected?.index === choice.index;
        const box = h('button.lf-markbox', { type: 'button', 'aria-pressed': String(on), 'aria-label': `Mark ${choice.label}`, 'data-mark': choice.id }, on ? pencilMark() : null);
        const li = h('li.markable', null, h('span.lf-margin', null, box), h('span.txt', null, text));
        li.addEventListener('click', () => {
          selected = on ? null : choice;
          if (!on) ctx.audio.sfx('pencil');
          renderFares(page);
          page.querySelector<HTMLElement>(`[data-mark="${choice.id}"]`)?.focus();
        });
        list.append(li);
      } else {
        const isMarked = marked !== null && marked === row.id;
        const margin = h('span.lf-margin', null, isMarked ? pencilMark() : h('span.num', null, String(i + 1)));
        list.append(
          h(
            'li',
            null,
            margin,
            h('span.txt', null, text, isMarked ? h('span.lf-marked-note', null, '← your mark') : null),
          ),
        );
      }
    });
    page.append(list);
    if (notes.length > 0) {
      page.append(h('p.lf-page-sub', null, 'Found in the book'));
      const nl = h('ol.lf-ruled');
      for (const e of notes) nl.append(entryLine(e, null));
      page.append(nl);
    }
    if (set) {
      const none = set.choices.find((c) => c.kind === 'mark' && c.id === 'none');
      const confirm = h(
        'button.lf-btn.primary.wide',
        {
          type: 'button',
          disabled: selected === null,
          'data-act': 'confirm-mark',
          onclick: () => selected && take(selected),
        },
        icon('pencil'),
        selected ? `Leave the mark by ${selected.label.replace(/^The /, 'the ')}` : 'Tap a fare to mark it',
      );
      page.append(
        h(
          'div.lf-markbar',
          null,
          h('p', null, 'The pencil is in your hand. One small mark, or none.'),
          confirm,
          none ? h('button.lf-btn.wide', { type: 'button', 'data-act': 'mark-none', onclick: () => take(none) }, none.label) : null,
        ),
      );
    } else if (marked === 'none') {
      page.append(h('p.lf-night-block.sum', null, 'No mark on this page.'));
    }
  };

  const take = (choice: StoryChoice): void => {
    if (!game.choose(choice.index)) return;
    selected = null;
    renderFares(left);
    // Let the pencil be seen, then shut the book and let the night go on.
    window.clearTimeout(closing);
    closing = window.setTimeout(() => close(), ctx.root.classList.contains('lf-calm') ? 150 : 750);
  };

  const renderClues = (page: HTMLElement): void => {
    clear(page);
    page.append(h('div.lf-page-head', null, h('h3', null, 'Things noticed'), h('span', null, 'kept in pencil')));
    const clues = game.ledgerLog.filter((e) => e.kind === 'clue');
    if (clues.length === 0) {
      page.append(h('ol.lf-ruled', null, h('li.empty', null, h('span.lf-margin'), h('span.txt', null, 'Nothing noted yet. Tari writes down what does not fit.'))));
      return;
    }
    const nights = [...new Set(clues.map((c) => c.night))].sort((a, b) => b - a);
    for (const n of nights) {
      page.append(h('p.lf-page-sub', null, `Night ${n} · ${game.night === n ? game.nightTitle : nightTitle(n)}`));
      const list = h('ol.lf-ruled');
      for (const c of clues.filter((x) => x.night === n)) list.append(entryLine(c, h('span.lf-margin', null, h('span.num', null, '✎'))));
      page.append(list);
    }
  };

  const renderObjects = (page: HTMLElement): void => {
    clear(page);
    page.append(h('div.lf-page-head', null, h('h3', null, 'Kept in the book'), h('span', null, 'pick one up to look')));
    const held = game.heldItems();
    if (held.length === 0) {
      page.append(h('ol.lf-ruled', null, h('li.empty', null, h('span.lf-margin'), h('span.txt', null, 'Nothing kept yet.'))));
      return;
    }
    const grid = h('div.lf-objects');
    for (const id of held) {
      const first = game.ledgerLog.find((e) => e.kind === 'item' && e.id === id);
      const fresh = !seenItems.has(id);
      const thumb = h('div.thumb', null, id === 'banknote' ? banknoteThumb(ctx.year + 1) : h('span', { 'aria-hidden': 'true', style: 'font-size:2em;opacity:.55' }, id === 'old_page' ? '❧' : '◆'));
      grid.append(
        h(
          'button.lf-object',
          { type: 'button', 'data-item': id, 'aria-label': `${itemName(id)}. Pick it up and look.`, onclick: () => pickUp(id) },
          thumb,
          h('span.nm', null, itemName(id)),
          h('span.nt', null, first ? `Night ${first.night}` : '', fresh ? h('span.new', null, ' · not yet looked at') : null),
        ),
      );
    }
    page.append(grid);
  };

  const renderNights = (page: HTMLElement): void => {
    clear(page);
    page.append(h('div.lf-page-head', null, h('h3', null, 'Past nights'), h('span', null, 'earlier pages')));
    const over = game.screen === 'nextcard';
    const nights = [...new Set(game.ledgerLog.map((e) => e.night))].filter((n) => n < game.night || (over && n === game.night)).sort((a, b) => b - a);
    if (nights.length === 0) {
      page.append(h('ol.lf-ruled', null, h('li.empty', null, h('span.lf-margin'), h('span.txt', null, 'Tonight is the first page.'))));
      return;
    }
    for (const n of nights) {
      const block = h('div.lf-night-block', null, h('h4', null, h('span', null, nightTitle(n) || `Night ${n}`), h('small', null, `Night ${n}`)));
      const list = h('ol.lf-ruled');
      const marked = game.markOf(n);
      for (const e of game.ledgerLog.filter((x) => x.night === n && x.kind === 'fare')) {
        const isMarked = marked === e.id;
        list.append(entryLine(e, h('span.lf-margin', null, isMarked ? pencilMark() : null), [isMarked ? h('span.lf-marked-note', null, '← your mark') : null]));
      }
      block.append(list);
      const sum = game.nightSummary(n);
      if (sum) block.append(h('p.sum', null, sum));
      page.append(block);
    }
  };

  const pickUp = (id: string): void => {
    seenItems.add(id);
    viewer?.close();
    viewer = openObjectViewer(ctx, viewerLayer, id, () => {
      viewer = null;
      render();
    });
  };

  // ------------------------------------------------------------ the book

  const render = (): void => {
    const spread = isSpread();
    element.classList.toggle('spread', spread);
    if (spread && tab === 'fares') tab = marks() ? 'clues' : tab === 'fares' ? 'objects' : tab;
    const counts: Partial<Record<LedgerTab, number>> = {
      clues: game.ledgerLog.filter((e) => e.kind === 'clue').length,
      objects: game.heldItems().length,
    };
    clear(tabs);
    const names: LedgerTab[] = spread ? ['clues', 'objects', 'nights'] : ['fares', 'clues', 'objects', 'nights'];
    for (const name of names) {
      const n = counts[name];
      tabs.append(
        h(
          'button.lf-book-tab',
          {
            type: 'button',
            role: 'tab',
            'aria-selected': String(tab === name),
            'data-tab': name,
            onclick: () => {
              tab = name;
              render();
              tabs.querySelector<HTMLElement>(`[data-tab="${name}"]`)?.focus();
            },
          },
          TAB_NAMES[name],
          n ? h('span.n', null, `(${n})`) : null,
        ),
      );
    }
    left.classList.toggle('on', tab === 'fares');
    right.classList.toggle('on', tab !== 'fares');
    if (spread || tab === 'fares') renderFares(left);
    right.setAttribute('aria-label', TAB_NAMES[tab === 'fares' ? 'objects' : tab]);
    if (tab === 'clues') renderClues(right);
    else if (tab === 'nights') renderNights(right);
    else if (tab === 'objects' || spread) renderObjects(right);
  };

  const onResize = (): void => {
    if (open) render();
  };
  window.addEventListener('resize', onResize);
  element.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (e.target === element) close();
  });
  for (const type of ['keydown', 'keyup'] as const) {
    element.addEventListener(type, (e) => {
      if (type === 'keydown' && e.key === 'Escape') {
        e.preventDefault();
        close();
      }
      e.stopPropagation();
    });
  }
  const offs = [
    game.events.on('ledgerWrite', () => open && !viewer && render()),
    game.events.on('choices', () => open && render()),
    game.events.on('screen', ({ screen }) => {
      if (screen === 'menu' || screen === 'loading') close();
    }),
  ];

  function close(): void {
    if (!open) return;
    open = false;
    window.clearTimeout(closing);
    viewer?.close();
    viewer = null;
    untrap?.();
    untrap = null;
    element.hidden = true;
    selected = null;
    game.setHold('ledger', false);
    onClosed();
    if (before && before.isConnected) before.focus();
  }

  return {
    element,
    open(wanted) {
      if (wanted) tab = wanted;
      else if (marks()) tab = 'fares';
      if (open) {
        render();
        return;
      }
      open = true;
      before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      game.setHold('ledger', true);
      selected = null;
      element.hidden = false;
      render();
      untrap = trapFocus(book);
      const first = marks() ? book.querySelector<HTMLElement>('.lf-markbox') : null;
      (first ?? closeBtn).focus();
      ctx.announce(marks() ? 'The ledger is open. Mark one fare with the pencil, or leave the page as it is.' : 'The ledger is open.');
    },
    close,
    isOpen: () => open,
    viewer: () => viewer,
    dispose() {
      window.removeEventListener('resize', onResize);
      for (const off of offs) off();
      close();
      element.remove();
    },
  };
}
