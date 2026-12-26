/**
 * Panels for the `?debug=1` overlay: where the story is, jump to any night
 * and scene, and read or set any story value.
 *
 * The caller passes `registerDebugPanel` from src/debug so this file does not
 * pull the overlay into the main bundle:
 *
 *   import('./debug').then((debug) => registerGameDebugPanels(game, debug.registerDebugPanel));
 */
import { EPILOGUE, PHASES, TOTAL_NIGHTS, nightTitle } from '../story';
import type { Game } from './game';

interface Panel {
  readonly id: string;
  readonly title: string;
  build(body: HTMLElement): void;
  update?(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  return e;
}

function row(body: HTMLElement, label: string): HTMLSpanElement {
  const r = el('div');
  r.className = 'row';
  const value = el('span');
  r.append(el('span', label), value);
  body.append(r);
  return value;
}

export function registerGameDebugPanels(game: Game, register: (panel: Panel) => void): void {
  register({
    id: 'story-state',
    title: 'Story',
    build(body) {
      const screen = row(body, 'screen');
      const where = row(body, 'night / phase');
      const clock = row(body, 'clock / route');
      const ride = row(body, 'ride');
      const seats = row(body, 'seats');
      const waiting = row(body, 'waiting');
      const showing = row(body, 'showing');
      const scores = row(body, 'proof / trust');
      const items = row(body, 'objects');
      const problems = row(body, 'ink problems');
      this.update = () => {
        const s = game.scene;
        const g = game.globals();
        screen.textContent = `${game.screen}${game.held ? ' (held)' : ''}`;
        where.textContent = `${s.night} ${game.nightTitle} / ${s.phase}`;
        clock.textContent = `${s.clock || '----'} / ${s.route} (${s.place})`;
        ride.textContent = `${game.ride === 1 ? 'SMOOTH' : 'ROUGH'} ${(game.rideShare * 100).toFixed(0)}% smooth`;
        seats.textContent = s.seats.map((x) => x ?? '-').join(' ');
        waiting.textContent = s.waiting.join(' ') || '-';
        showing.textContent = game.currentChoices ? `${game.currentChoices.kind} x${game.currentChoices.choices.length}` : game.currentLine ? game.currentLine.line.prefix : '-';
        const proof = [Number(g['boma_evidence'] ?? 0) >= 1, g['proof_halima'], g['proof_wariso'], g['proof_ledger']].filter(Boolean).length;
        const trust = ['trust_risi', 'trust_couple', 'trust_gate', 'trust_sunny', 'trust_dauda'].filter((k) => g[k] === true).length;
        scores.textContent = `${proof} / ${trust}`;
        items.textContent = game.heldItems().join(' ') || '-';
        problems.textContent = String(game.storyProblems.length);
      };
    },
  });

  register({
    id: 'story-jump',
    title: 'Jump',
    build(body) {
      const night = el('select');
      for (let n = 1; n <= TOTAL_NIGHTS; n++) night.add(new Option(`${n} ${nightTitle(n)}`, String(n)));
      night.add(new Option('epilogue', String(EPILOGUE)));
      const scene = el('select');
      scene.add(new Option('(from the top)', ''));
      for (const p of PHASES) scene.add(new Option(p, p));
      const path = el('input');
      path.placeholder = 'or knot.stitch';
      path.style.cssText = 'width:100%;font:inherit;background:#0b3138;color:#d8e6e4;border:1px solid #16434a;border-radius:4px;padding:1px 4px';
      const go = el('button', 'Go');
      const note = el('div');
      go.addEventListener('click', () => {
        const n = Number(night.value);
        const target = path.value.trim() || scene.value;
        note.textContent = '';
        // The jump has been asked for: the box follows the game again from here.
        picked = null;
        // `hold`: the scene's first line stays up until a tap, so a scene of one line is still there to be seen.
        if (game.screen === 'playing' && n === game.night && target) {
          if (!game.debugJump(target, { hold: true })) note.textContent = 'could not jump';
          return;
        }
        void game.debugNight(n, target || undefined, { hold: true }).then((ok) => {
          if (!ok) note.textContent = game.currentSave ? 'that night is not available' : 'start or continue a game first';
        });
      });
      // A night picked by hand stays picked while the scene is chosen and until Go; only then does the box follow the game.
      let picked: string | null = null;
      night.addEventListener('change', () => {
        picked = night.value;
      });
      const a = el('label');
      a.className = 'row';
      a.append(el('span', 'night'), night);
      const b = el('label');
      b.className = 'row';
      b.append(el('span', 'scene'), scene);
      body.append(a, b, path, go, note);
      this.update = () => {
        if (picked !== null) {
          if (night.value !== picked) night.value = picked;
          return;
        }
        if (document.activeElement !== night && game.screen === 'playing') night.value = String(game.night);
      };
    },
  });

  register({
    id: 'story-values',
    title: 'Story values',
    build(body) {
      const filter = el('input');
      filter.placeholder = 'filter (e.g. n01_, trust, town)';
      filter.style.cssText = 'width:100%;font:inherit;background:#0b3138;color:#d8e6e4;border:1px solid #16434a;border-radius:4px;padding:1px 4px;margin-bottom:4px';
      const list = el('div');
      list.style.cssText = 'max-height:220px;overflow:auto';
      body.append(filter, list);
      const inputs = new Map<string, HTMLInputElement>();
      let shown = '';
      const rebuild = (): void => {
        const g = game.globals();
        const names = Object.keys(g).filter((k) => k.includes(filter.value.trim()));
        const key = names.join(',');
        if (key !== shown) {
          shown = key;
          inputs.clear();
          list.textContent = '';
          for (const name of names.slice(0, 80)) {
            const r = el('label');
            r.className = 'row';
            const input = el('input');
            const isBool = typeof g[name] === 'boolean';
            input.type = isBool ? 'checkbox' : 'number';
            input.style.cssText = isBool ? '' : 'width:54px;font:inherit;background:#0b3138;color:#fff;border:1px solid #16434a;border-radius:4px';
            input.addEventListener('change', () => game.debugSetVar(name, isBool ? input.checked : Number(input.value)));
            r.append(el('span', name), input);
            list.append(r);
            inputs.set(name, input);
          }
          if (names.length > 80) list.append(el('div', `…and ${names.length - 80} more: narrow the filter`));
        }
        for (const [name, input] of inputs) {
          if (document.activeElement === input) continue;
          const v = g[name];
          if (input.type === 'checkbox') input.checked = v === true;
          else input.value = String(v);
        }
      };
      filter.addEventListener('input', rebuild);
      filter.value = 'n01_';
      this.update = rebuild;
    },
  });
}
