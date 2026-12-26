/**
 * The start screen. Continue comes first, with the night, its title and a
 * picture of how the town looks now: always the player's own story, never a
 * replay. Replays are listed under it, each named as a separate copy. Then
 * New game, the three saves, Replay, Continue on another device, Settings
 * and Credits.
 */
import { SAVE_TEXT, formatPlaytime, nightLabel, nightLabelInline, type SaveMeta } from '../save';
import type { UiContext } from './context';
import { nightTitle } from '../story';
import { append, clear, h, icon } from './dom';
import { openCredits, openReplay, openSaves, openTransfer } from './menus';
import { townCanvas } from './townPicture';

const SCENE_WORDS: Readonly<Record<string, string>> = {
  recap: 'The radio is on',
  jetty: 'On the Old Jetty',
  boarding: 'Boarding',
  crossing: 'On the water',
  fog: 'In the fog',
  shore: 'At the Far Shore',
  dawn: 'Before dawn',
  lastbeat: 'First light',
};

/**
 * The title to show for a save's night. A save carried over from the first
 * version of the game has none written in it: the night's own title is used.
 */
export function titleOf(meta: { night: number; nightTitle: string }): string {
  return meta.nightTitle || nightTitle(meta.night);
}

/** A picture for a save: its thumbnail from the 3D world, or the painted stand-in. */
export function savePicture(ctx: UiContext, meta: SaveMeta | null, where?: string): HTMLElement {
  const box = h('div.lf-picture');
  if (meta?.thumbnail) box.append(h('img', { src: meta.thumbnail, alt: '' }));
  else box.append(townCanvas(meta?.town ?? null, 480, 210, ctx.gold));
  if (where) box.append(h('span.where', null, where));
  return box;
}

export interface StartView {
  element: HTMLElement;
  refresh(): void;
  dispose(): void;
}

export function createStartView(ctx: UiContext): StartView {
  const { game, saves } = ctx;
  const col = h('div.lf-start-col');
  const element = h('main.lf-start', { 'aria-label': 'The Last Ferry' }, col);
  let warning: string | null = saves.takeStorageWarning();
  let busy = false;

  const run = async (fn: () => Promise<boolean>): Promise<void> => {
    if (busy) return;
    busy = true;
    ctx.audio.unlock();
    try {
      await fn();
    } finally {
      busy = false;
    }
  };

  const newGame = (): void => {
    const slots = saves.listSlots();
    const empty = slots.find((s) => s.state === 'empty');
    if (empty) void run(() => game.newGame(empty.slot));
    else openSaves(ctx, 'All three saves are in use. Choose one to replace with a new story.');
  };

  const refresh = (): void => {
    clear(col);
    const recent = saves.getContinue();
    const slots = saves.listSlots();
    const any = slots.some((s) => s.state !== 'empty');
    // The first card is the original story. If the last thing played was a replay, it is the
    // story that replay was copied from; the replay itself is listed below, named as a copy.
    const mains = slots.flatMap((s) => (s.main ? [s.main] : [])).sort((a, b) => b.updatedAt - a.updatedAt);
    const cont = recent?.kind === 'replay' ? (slots.find((s) => s.slot === recent.slot)?.main ?? mains[0] ?? null) : (recent ?? null);
    const replays = slots.flatMap((s) => s.branches).sort((a, b) => b.updatedAt - a.updatedAt);
    append(col, h('h1.lf-title', null, h('span', null, 'Kelewe · 11:40 pm'), 'The Last Ferry'), h('p.lf-tag', null, 'You pilot the last ferry of the night.'));

    if (warning) {
      const box = h(
        'div.lf-warning',
        { role: 'alert' },
        h('div', null, h('b', null, 'Saving is off on this device. '), warning),
        h(
          'div.lf-row.end',
          null,
          h(
            'button.lf-btn',
            {
              type: 'button',
              onclick: () => {
                warning = null;
                box.remove();
              },
            },
            'I understand',
          ),
        ),
      );
      col.append(box);
    }

    if (cont) {
      const title = titleOf(cont);
      const where = SCENE_WORDS[cont.scene] ?? '';
      const card = h(
        'button.lf-continue-card',
        { type: 'button', 'data-act': 'continue', 'aria-label': `${SAVE_TEXT.continueLabel(cont.night, title)}. ${where}.`, onclick: () => void run(() => game.continueGame(cont.id)) },
        savePicture(ctx, cont, 'Kelewe tonight'),
        h(
          'span.txt',
          null,
          h(
            'span',
            null,
            h('b', null, replays.length > 0 ? 'Continue your story' : 'Continue'),
            h('strong', null, nightLabel(cont.night, title)),
            h('small', null, [where, `${formatPlaytime(cont.playtimeMs)} played`, SAVE_TEXT.slotName(cont.slot)].filter(Boolean).join(' · ')),
          ),
          h('span.go', { 'aria-hidden': 'true' }, icon('next')),
        ),
      );
      col.append(card);
    } else {
      col.append(
        h(
          'button.lf-continue-card',
          { type: 'button', 'data-act': 'begin', 'aria-label': 'Begin. Night 1: Exact Change.', onclick: newGame },
          savePicture(ctx, null, 'Kelewe tonight'),
          h('span.txt', null, h('span', null, h('b', null, 'Begin'), h('strong', null, 'Night 1: Exact Change'), h('small', null, 'About ten minutes a night')), h('span.go', { 'aria-hidden': 'true' }, icon('next'))),
        ),
      );
    }

    if (replays.length > 0) {
      const box = h('section.lf-replays', { 'aria-label': 'Replays' }, h('h2', null, 'Replays', h('small', null, 'Separate copies. Your story above is untouched.')));
      for (const r of replays.slice(0, 3)) {
        const where = SCENE_WORDS[r.scene] ?? '';
        box.append(
          h(
            'button.lf-list-btn',
            {
              type: 'button',
              'data-act': 'continue-replay',
              'data-id': r.id,
              'aria-label': `Continue the replay, a separate copy: ${r.label || 'Replay'}. Now on ${nightLabel(r.night, titleOf(r))}.`,
              onclick: () => void run(() => game.continueGame(r.id)),
            },
            h(
              'span',
              null,
              h('b.tag', null, 'Replay · a copy'),
              h('strong', null, r.label || 'Replay'),
              h('small', null, [`Now on ${nightLabelInline(r.night, titleOf(r))}`, where, SAVE_TEXT.slotName(r.slot)].filter(Boolean).join(' · ')),
            ),
            icon('next'),
          ),
        );
      }
      if (replays.length > 3) box.append(h('p.lf-foot', null, `${replays.length - 3} more under Saves.`));
      col.append(box);
    }

    const menu = h('div.lf-menu');
    const item = (label: string, act: string, fn: () => void, cls = ''): HTMLElement => h(`button.lf-btn${cls}`, { type: 'button', 'data-act': act, onclick: fn }, label);
    if (cont) menu.append(item('New game', 'new', newGame));
    menu.append(item(any ? 'Saves' : 'Saves (empty)', 'saves', () => openSaves(ctx)));
    menu.append(item(SAVE_TEXT.replayTitle, 'replay', () => openReplay(ctx)));
    menu.append(item(SAVE_TEXT.exportTitle, 'transfer', () => openTransfer(ctx), cont ? '' : '.span'));
    menu.append(item('Settings', 'settings', () => ctx.openSettings()));
    menu.append(item('Credits', 'credits', () => openCredits(ctx)));
    col.append(menu);
    col.append(h('p.lf-foot', null, SAVE_TEXT.autosave));
  };

  const offs = [
    game.events.on('screen', ({ screen }) => {
      element.hidden = screen !== 'menu';
      if (screen === 'menu') {
        refresh();
        col.querySelector<HTMLElement>('.lf-continue-card')?.focus();
      }
    }),
  ];
  element.addEventListener('pointerdown', (e) => e.stopPropagation());
  refresh();
  element.hidden = game.screen !== 'menu';

  return {
    element,
    refresh,
    dispose() {
      for (const off of offs) off();
      element.remove();
    },
  };
}
