/**
 * All of the game's DOM: start screen, dialogue, choices, the ledger, menus.
 *
 *   const ui = createUI(document.body, game, { world, saves, audio });
 *
 * The UI layer sits over the 3D canvas. It lets pointer events through to the
 * canvas everywhere except on its own controls, so steering (lower half) and
 * looking (upper half) stay with the world.
 *
 * Keys, one rule each (the whole game can be played with them):
 *   Enter     move on; or press the control that has focus
 *   1 to 9, 0 take the numbered thing on screen: a reply, a seat, a person on the
 *             jetty, a fare to mark in the ledger (Q, E, R, T: the eleventh to the
 *             fourteenth on a crowded jetty)
 *   Up, Down  walk through what is on offer when the boat is tied up (under way
 *             they are the engine's, unless focus is already on a choice)
 *   Tab       opens the ledger when focus is on the game itself; once focus is on
 *             a control, in the ledger or in a dialog, Tab goes round the controls
 *   Space     the bell, always (it never presses a focused button, never scrolls)
 *   Esc       pause; closes the ledger or the dialog on top
 *   L         earlier lines, and L again to close them
 * A/D/W/S and the arrows are the world's (src/engine/input.ts).
 */
import './ui.css';
import type { AudioPort, Game, NextCard, SavePort, WorldPort } from '../game';
import { storyYear } from '../game/year';
import { PALETTE } from '../world/env';
import type { LedgerTab, UiContext } from './context';
import { DialogStack } from './dialogs';
import { clear, h } from './dom';
import { createLedgerView } from './ledger';
import { openCredits, openLog, openPause, openSettings } from './menus';
import { EPILOGUE, nightName } from '../story';
import { PICK_KEYS, createPlayView } from './play';
import { loadUiPrefs } from './prefs';
import { createStartView } from './start';
import type { ViewerHandle } from './viewer';

export interface UiDeps {
  world: WorldPort;
  saves: SavePort;
  audio: AudioPort;
  /** The year the ledger is written in. Default: this year. The banknote says the year after. */
  year?: number;
}

export interface Ui {
  readonly root: HTMLElement;
  openLedger(tab?: LedgerTab): void;
  closeLedger(): void;
  openSettings(): void;
  openLog(): void;
  openPause(): void;
  /** The object viewer when one is open (for tools). */
  viewer(): ViewerHandle | null;
  dispose(): void;
}

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

export function createUI(host: HTMLElement, game: Game, deps: UiDeps): Ui {
  const prefs = loadUiPrefs();
  game.setDescribe(prefs.describe || game.describe);
  prefs.describe = game.describe;

  const root = h('div.lf-ui', { 'data-screen': game.screen });
  // The UI's own accent (--lf-gold) is set in ui.css and is deliberately not the world's lamp
  // colour: it has to stay clearly apart from Nengi's yellow, which is the one colour taken from
  // the world's palette and used only for what is hers (src/ui/palette.test.ts).
  root.style.setProperty('--lf-nengi', hex(PALETTE.nengiYellow));
  const live = h('div.lf-sr', { 'aria-live': 'polite', 'aria-atomic': 'true' });
  const toasts = h('div.lf-toasts', { role: 'status' });
  const dialogLayer = h('div.lf-dialogs');
  const card = h('div.lf-card', { hidden: true });
  const next = h('div.lf-next', { hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'The night is over' });
  const loading = h('div.lf-card', { hidden: true, 'aria-live': 'polite' }, h('div.over', null, 'One moment'));

  const coarse = matchMedia('(pointer: coarse)');
  const calmSystem = matchMedia('(prefers-reduced-motion: reduce)');

  const ctx: UiContext = {
    root,
    game,
    world: deps.world,
    saves: deps.saves,
    audio: deps.audio,
    prefs,
    dialogs: new DialogStack(dialogLayer, game),
    gold: hex(PALETTE.lanternGold),
    // The story's own year, kept in the save (src/game/year.ts): read each time, it differs per save.
    get year() {
      return deps.year ?? storyYear();
    },
    toast(text, kind = 'info') {
      const el = h(`div.lf-toast${kind === 'warn' ? '.warn' : ''}`, null, text);
      toasts.append(el);
      window.setTimeout(() => el.remove(), kind === 'warn' ? 9000 : 5000);
    },
    announce(text) {
      live.textContent = '';
      // A fresh text node each time, so the same words are read again.
      window.setTimeout(() => (live.textContent = text), 30);
    },
    openLedger: (tab) => {
      if (game.screen !== 'playing' && game.screen !== 'nextcard') return;
      ledger.open(tab);
      play.setMarkPrompt(false);
    },
    closeLedger: () => ledger.close(),
    ledgerIsOpen: () => ledger.isOpen(),
    openSettings: () => openSettings(ctx),
    openLog: () => openLog(ctx),
    openPause: () => openPause(ctx),
    applyLook,
    refreshStart: () => start.refresh(),
  };

  function applyLook(): void {
    const s = game.settings;
    root.dataset['size'] = s.textSize;
    root.classList.toggle('lf-calm', s.reducedMotion);
    root.classList.toggle('lf-touch', coarse.matches || window.innerWidth < 700 || root.dataset['touch'] === '1');
  }

  const play = createPlayView(ctx);
  const ledger = createLedgerView(ctx, () => play.setMarkPrompt(true));
  const start = createStartView(ctx);
  root.append(play.element, card, loading, start.element, next, ledger.element, dialogLayer, toasts, live);
  host.append(root);

  // ------------------------------------------------------------ cards
  const showNext = (n: NextCard): void => {
    clear(next);
    const stop = h('button.lf-btn.quiet', { type: 'button', 'data-act': 'stop', onclick: () => game.quitToMenu() }, n.available ? 'Stop here for tonight' : 'Back to the start');
    const look = h('button.lf-btn.quiet', { type: 'button', onclick: () => ctx.openLedger('nights') }, 'Look through the ledger');
    if (n.nextNight === null) {
      const credits = h('button.lf-btn', { type: 'button', 'data-act': 'credits', onclick: () => openCredits(ctx) }, 'Credits');
      next.append(h('div.over', null, n.night === EPILOGUE ? 'The end' : `${nightName(n.night)} is over`), h('h1', { tabindex: '-1' }, n.nextTitle || 'The last page'), h('div.lf-rule'), h('p.note', null, 'Your story is saved. Every night can be replayed from the start screen.'), h('div.actions', null, credits, look, stop));
    } else if (n.available) {
      const last = n.nextNight === EPILOGUE;
      const begin = h('button.lf-btn.primary', { type: 'button', 'data-act': 'next-night', onclick: () => void game.beginNextNight() }, last ? 'One year later' : `Begin night ${n.nextNight}`);
      next.append(h('p.done', null, `${nightName(n.night)} is over · saved`), h('div.over', null, last ? 'The twelfth night' : `Night ${n.nextNight}`), h('h1', { tabindex: '-1' }, n.nextTitle), h('div.lf-rule'), h('div.actions', null, begin, stop));
      window.setTimeout(() => begin.focus(), 50);
    } else {
      next.append(
        h('p.done', null, n.night > 0 ? `${nightName(n.night)} is over · saved` : 'Saved'),
        h('div.over', null, `Night ${n.nextNight}`),
        h('h1', { tabindex: '-1' }, n.nextTitle),
        h('div.lf-rule'),
        h('p.note', null, 'This night is not written yet. Your story is saved, and it will carry on from here when the night arrives.'),
        h('div.actions', null, look, stop),
      );
      window.setTimeout(() => stop.focus(), 50);
    }
    ctx.announce(n.available ? `${nightName(n.night)} is over and saved. Next: ${nightName(n.nextNight ?? 0)}, ${n.nextTitle}.` : `${nightName(n.night)} is over and saved.`);
  };
  next.addEventListener('pointerdown', (e) => e.stopPropagation());
  card.addEventListener('pointerdown', (e) => e.stopPropagation());
  card.addEventListener('click', () => game.advance());

  const offs = [
    game.events.on('screen', ({ screen }) => {
      root.dataset['screen'] = screen;
      loading.hidden = screen !== 'loading';
      next.hidden = screen !== 'nextcard';
      if (screen !== 'playing') {
        card.hidden = true;
        root.classList.remove('lf-carded');
      }
      if (screen === 'menu') ctx.dialogs.closeAll();
    }),
    game.events.on('nightEnd', showNext),
    game.events.on('card', ({ night, title }) => {
      clear(card);
      card.append(h('div.over', null, nightName(night)), h('h1', null, title), h('div.lf-rule'));
      card.hidden = false;
      root.classList.add('lf-carded');
      ctx.announce(`${nightName(night)}: ${title}`);
    }),
    game.events.on('cardDone', () => {
      card.hidden = true;
      root.classList.remove('lf-carded');
    }),
    game.events.on('notice', ({ text, kind }) => ctx.toast(text, kind)),
    game.events.on('holds', ({ held }) => root.classList.toggle('lf-held', held)),
    game.events.on('settings', applyLook),
    game.events.on('ledgerRequest', ({ open }) => {
      if (!open) ledger.close();
    }),
  ];

  // ------------------------------------------------------------ keys
  // Heard on the way down (capture), before the boat's own listener: a key the UI uses is
  // stopped here, so the arrows cannot move a choice and the throttle at once.
  const onKey = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    const typing = target !== null && (target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || (target.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'range'));
    // A dialog on top owns the keyboard, then the ledger, wherever focus has got to.
    if (ctx.dialogs.count > 0) {
      ctx.dialogs.strayKey(e);
      return;
    }
    if (typing) return;
    if (ledger.isOpen()) {
      ledger.key(e);
      return;
    }
    const screen = game.screen;
    if (screen !== 'playing') return; // menus are ordinary buttons: Tab and Enter work as the browser means them
    deps.audio.unlock();
    const inPlay = target !== null && play.element.contains(target);
    switch (e.key) {
      case 'Tab':
        e.preventDefault();
        if (inPlay) play.tabFocus(e.shiftKey ? -1 : 1);
        else ctx.openLedger();
        break;
      case 'Escape':
        e.preventDefault();
        ctx.openPause();
        break;
      case 'Enter':
        // A focused button does its own thing.
        if (target && target.tagName === 'BUTTON') return;
        if (game.advance()) e.preventDefault();
        break;
      case ' ':
        // Always the bell. Never a press of whatever has focus, never a scroll.
        e.preventDefault();
        if (!e.repeat) game.ringBell();
        break;
      case 'l':
      case 'L':
        if (!e.repeat) ctx.openLog();
        break;
      case 'ArrowDown':
      case 'ArrowUp': {
        const underWay = game.phase === 'crossing' || game.phase === 'fog';
        if (play.moveFocus(e.key === 'ArrowDown' ? 1 : -1, !underWay)) {
          e.preventDefault();
          e.stopPropagation();
        }
        break;
      }
      default:
        if (e.key.length === 1 && !e.repeat) {
          // 1 to 9, 0 for the tenth; on a crowded jetty Q, E, R, T take the eleventh to the fourteenth (play.ts: PICK_KEYS).
          const n = PICK_KEYS.indexOf(e.key.toUpperCase());
          if (n >= 0 && play.pickNumber(n)) e.preventDefault();
        }
    }
  };
  // Space on a focused button would press it when the key comes up: in play it is the bell only.
  const onKeyUp = (e: KeyboardEvent): void => {
    if (e.key !== ' ' || game.screen !== 'playing' || ctx.dialogs.count > 0 || ledger.isOpen()) return;
    if (e.target instanceof HTMLElement && e.target.tagName === 'BUTTON') e.preventDefault();
  };
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKeyUp, true);
  const onResize = (): void => applyLook();
  window.addEventListener('resize', onResize);
  coarse.addEventListener?.('change', onResize);
  // The first visit takes the system's wish for less motion.
  if (calmSystem.matches && !game.settings.reducedMotion && root.dataset['calmAsked'] !== '1') {
    try {
      if (localStorage.getItem('last-ferry:calm-asked') === null) {
        localStorage.setItem('last-ferry:calm-asked', '1');
        game.applySettings({ reducedMotion: true });
      }
    } catch {
      /* storage blocked: the settingsBase of the save manager is the other way in */
    }
  }
  applyLook();
  if (game.screen === 'nextcard' && game.nextCard) showNext(game.nextCard);

  return {
    root,
    openLedger: ctx.openLedger,
    closeLedger: ctx.closeLedger,
    openSettings: ctx.openSettings,
    openLog: ctx.openLog,
    openPause: ctx.openPause,
    viewer: () => ledger.viewer(),
    dispose() {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('resize', onResize);
      for (const off of offs) off();
      ctx.dialogs.closeAll();
      play.dispose();
      ledger.dispose();
      start.dispose();
      root.remove();
    },
  };
}

export type { LedgerTab } from './context';
export { paintTown, townCanvas } from './townPicture';
export { createPlainRenderer, itemThumb, type DetailRenderer, type View } from './viewer';
