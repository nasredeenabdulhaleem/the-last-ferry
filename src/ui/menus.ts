/** The dialogs: settings, pause, the log, saves, replay, another device, credits. */
import { SAVE_TEXT, SLOTS, downloadFile, formatPlaytime, nightLabel, nightLabelInline, type SaveMeta, type Settings, type SlotIndex, type Volumes } from '../save';
import type { UiContext } from './context';
import { append, clear, h, icon } from './dom';
import { saveUiPrefs } from './prefs';
import { savePicture, titleOf } from './start';

// ------------------------------------------------------------------ settings

function segmented<T extends string>(legend: string, help: string, options: readonly { value: T; label: string }[], get: () => T, set: (v: T) => void): HTMLElement {
  const seg = h('div.lf-seg');
  const draw = (): void => {
    clear(seg);
    for (const o of options) {
      seg.append(
        h(
          'button',
          {
            type: 'button',
            'aria-pressed': String(get() === o.value),
            'data-value': o.value,
            onclick: () => {
              set(o.value);
              draw();
              seg.querySelector<HTMLElement>(`[data-value="${o.value}"]`)?.focus();
            },
          },
          o.label,
        ),
      );
    }
  };
  draw();
  return h('fieldset.lf-field', null, h('legend', null, legend), help ? h('p.help', null, help) : null, seg);
}

function toggle(label: string, help: string, get: () => boolean, set: (v: boolean) => void, name: string): HTMLElement {
  const btn = h('button.lf-switch', { type: 'button', role: 'switch', 'aria-checked': String(get()), 'data-setting': name }, h('span.txt', null, h('b', null, label), h('small', null, help)), h('span.knob', { 'aria-hidden': 'true' }));
  btn.addEventListener('click', () => {
    set(!get());
    btn.setAttribute('aria-checked', String(get()));
  });
  return h('div.lf-field', null, btn);
}

export function openSettings(ctx: UiContext): void {
  const { game } = ctx;
  const s = (): Settings => game.settings;
  const preview = h('div.lf-preview', { 'aria-hidden': 'true' }, h('div.lf-name', null, 'Mama Risi'), h('p.lf-line', null, 'You see your mouth? No fish for you.'));
  const volume = (key: keyof Volumes, label: string): HTMLElement => {
    const shown = (v: number): string => (v <= 0 ? 'Off' : String(v));
    const out = h('output', null, shown(Math.round(s().volume[key] * 100)));
    const input = h('input', { type: 'range', min: '0', max: '100', step: '5', value: String(Math.round(s().volume[key] * 100)), 'aria-label': `${label} volume`, 'data-volume': key });
    input.addEventListener('input', () => {
      game.applySettings({ volume: { [key]: Number(input.value) / 100 } });
      out.textContent = shown(Number(input.value));
    });
    return h('label.lf-vol', null, h('span', null, label), input, out);
  };
  ctx.dialogs.open({
    title: 'Settings',
    body: () => [
      segmented(
        'Text size',
        '',
        [
          { value: 'small', label: 'Small' },
          { value: 'medium', label: 'Medium' },
          { value: 'large', label: 'Large' },
        ],
        () => s().textSize,
        (v) => {
          game.applySettings({ textSize: v });
          ctx.applyLook();
        },
      ),
      preview,
      segmented(
        'Lines of talk',
        'Wait: each line stays until you tap it or press Enter. Move on: lines pass by themselves, and saying nothing is what happens if you do not reply.',
        [
          { value: 'tap', label: 'Wait for me' },
          { value: 'timed', label: 'Move on by themselves' },
        ],
        () => s().lineAdvance,
        (v) => void game.applySettings({ lineAdvance: v }),
      ),
      toggle('Captions for sounds', 'A line of text for every sound that matters: the bell, a whistle, the radio going dead.', () => s().subtitles, (v) => void game.applySettings({ subtitles: v }), 'subtitles'),
      toggle(
        'Describe the scene',
        'Shows in words what people do and what is seen, for playing without the picture.',
        () => ctx.prefs.describe,
        (v) => {
          ctx.prefs.describe = v;
          saveUiPrefs(ctx.prefs);
          game.setDescribe(v);
        },
        'describe',
      ),
      toggle(
        'Story mode',
        'The boat steers itself and the ride stays smooth. You listen, reply and decide.',
        () => s().storyMode,
        (v) => void game.applySettings({ storyMode: v }),
        'storyMode',
      ),
      toggle(
        'Less motion',
        'Calms the camera and the rocking of the boat, and stops the moving parts of the menus.',
        () => s().reducedMotion,
        (v) => {
          game.applySettings({ reducedMotion: v });
          ctx.applyLook();
        },
        'reducedMotion',
      ),
      h('fieldset.lf-field', null, h('legend', null, 'Volume'), h('span.help', null, 'Voices are the people on the boat and the radio, apart from music and other sounds; all the way down turns them off. Every line is always shown as text, whatever the volume.'), volume('master', 'Everything'), volume('voices', 'Voices'), volume('music', 'Music'), volume('ambience', 'Water and air'), volume('effects', 'Other sounds')),
      h('p', null, SAVE_TEXT.autosave),
    ],
  });
}

// ------------------------------------------------------------------ pause

export function openPause(ctx: UiContext): void {
  const { game } = ctx;
  if (game.screen !== 'playing') return;
  game.setPaused(true);
  ctx.dialogs.open({
    title: 'Paused',
    narrow: true,
    onClose: () => game.setPaused(false),
    body: (close) => [
      h('p', null, `${nightLabel(game.night, game.nightTitle)}. ${SAVE_TEXT.autosave}`),
      matchMedia('(pointer: fine)').matches ? h('p', null, 'Keys: A and D steer, W and S for speed. Enter moves on. The number keys take what is numbered on screen: a reply, a person on the jetty, a fare in the ledger. When the boat is tied up, the up and down arrows walk through them. Tab opens the ledger, Space rings the bell, L shows earlier lines, Esc pauses.') : null,
      h(
        'div.lf-stack',
        null,
        h('button.lf-btn.primary.wide', { type: 'button', 'data-act': 'resume', onclick: close }, 'Carry on'),
        h(
          'button.lf-btn.wide',
          {
            type: 'button',
            onclick: () => {
              close();
              ctx.openLedger();
            },
          },
          icon('ledger'),
          'Open the ledger',
        ),
        h('button.lf-btn.wide', { type: 'button', onclick: () => ctx.openLog() }, icon('log'), 'Earlier lines'),
        h('button.lf-btn.wide', { type: 'button', onclick: () => ctx.openSettings() }, icon('gear'), 'Settings'),
        h(
          'button.lf-btn.wide',
          {
            type: 'button',
            'data-act': 'quit',
            onclick: () => {
              ctx.dialogs.closeAll();
              game.quitToMenu();
            },
          },
          'Save and stop for now',
        ),
      ),
    ],
  });
}

// ------------------------------------------------------------------ the log

export function openLog(ctx: UiContext): void {
  const { game } = ctx;
  // L opens the log and L closes it.
  if (ctx.dialogs.closeNamed('log')) return;
  ctx.dialogs.open({
    title: 'Earlier lines',
    name: 'log',
    closeKeys: ['l', 'L'],
    body: () => {
      const list = h('ol.lf-log');
      const entries = game.log.filter((e) => e.kind !== 'dir' || ctx.prefs.describe);
      if (entries.length === 0) return h('p', null, 'Nothing has been said yet.');
      for (const e of entries) {
        if (e.kind === 'title') list.append(h('li.title', null, h('span.who', null, nightLabel(e.night, '')), h('span.what', null, e.text)));
        else if (e.kind === 'lost') list.append(h('li.lost', null, h('span.who', null, e.speaker), h('span.what', null, '— (lost to the spray)')));
        else if (e.kind === 'choice') list.append(h('li.choice', null, h('span.who', null, 'Tari'), h('span.what', null, e.text === '…' ? '(says nothing)' : e.text)));
        else if (e.kind === 'ledger') list.append(h('li.ledger', null, h('span.who', null, 'In the ledger'), h('span.what', null, e.text)));
        else if (e.kind === 'sound') list.append(h('li.sound', null, h('span.what', null, `[ ${e.text} ]`)));
        else if (e.kind === 'dir') list.append(h('li.dir', null, h('span.what', null, e.text)));
        else list.append(h('li', null, h('span.who', null, e.speaker), h('span.what', null, e.text)));
      }
      // Open at the newest line.
      requestAnimationFrame(() => {
        const body = list.parentElement;
        if (body) body.scrollTop = body.scrollHeight;
      });
      return list;
    },
  });
}

// ------------------------------------------------------------------ saves

function metaLine(meta: SaveMeta): string {
  return `${formatPlaytime(meta.playtimeMs)} played · ${meta.finishedNights.length} ${meta.finishedNights.length === 1 ? 'night' : 'nights'} finished`;
}

export function openSaves(ctx: UiContext, notice?: string): void {
  const { game, saves } = ctx;
  ctx.dialogs.open({
    title: 'Saves',
    onClose: () => ctx.refreshStart(),
    body: (close) => {
      const box = h('div.lf-stack');
      const play = (fn: () => Promise<boolean>): void => {
        ctx.audio.unlock();
        ctx.dialogs.closeAll();
        void fn();
      };
      const draw = (): void => {
        clear(box);
        if (notice) box.append(h('p.strong', null, notice));
        for (const s of saves.listSlots()) {
          const slot = h('div.lf-slot', { 'data-slot': String(s.slot) });
          if (s.state === 'empty') {
            append(
              slot,
              h('div.lf-slot-head', null, h('div.t', null, h('small', null, SAVE_TEXT.slotName(s.slot)), h('strong', null, SAVE_TEXT.emptySlot))),
              h('div.lf-row', null, h('button.lf-btn', { type: 'button', onclick: () => play(() => game.newGame(s.slot)) }, 'New game here')),
            );
          } else if (s.state === 'unreadable' || !s.main) {
            append(
              slot,
              h('div.lf-slot-head', null, h('div.t', null, h('small', null, SAVE_TEXT.slotName(s.slot)), h('strong', null, 'Cannot be opened'))),
              h('p.lf-error', null, s.error?.message ?? 'This save is damaged.'),
              h('div.lf-row', null, h('button.lf-btn.danger', { type: 'button', onclick: () => void remove(s.slot) }, 'Delete')),
            );
          } else {
            const m = s.main;
            append(
              slot,
              h('div.lf-slot-head', null, savePicture(ctx, m), h('div.t', null, h('small', null, SAVE_TEXT.slotName(s.slot)), h('strong', null, nightLabel(m.night, titleOf(m))), h('span', null, metaLine(m)))),
              h(
                'div.lf-row',
                null,
                h('button.lf-btn.primary', { type: 'button', onclick: () => play(() => game.continueGame(m.id)) }, 'Continue'),
                h(
                  'button.lf-btn',
                  {
                    type: 'button',
                    onclick: async () => {
                      if (await ctx.dialogs.confirm(`Start a new story in save ${s.slot + 1}? The story in it now, and its replays, will be deleted. This cannot be undone.`, 'Replace it', { danger: true })) play(() => game.newGame(s.slot, { overwrite: true }));
                    },
                  },
                  'New game here',
                ),
                h('button.lf-btn.danger', { type: 'button', onclick: () => void remove(s.slot) }, 'Delete'),
              ),
            );
            for (const b of s.branches) {
              slot.append(
                h(
                  'div.lf-branch',
                  null,
                  h('div.who', null, b.label || 'Replay', h('small', null, `Now on ${nightLabelInline(b.night, titleOf(b))} · a separate copy; the original is untouched`)),
                  h(
                    'div.lf-row',
                    null,
                    h('button.lf-btn', { type: 'button', onclick: () => play(() => game.continueGame(b.id)) }, 'Continue the replay'),
                    h(
                      'button.lf-btn.danger',
                      {
                        type: 'button',
                        onclick: async () => {
                          if (!(await ctx.dialogs.confirm(SAVE_TEXT.replayDelete, 'Delete the replay', { danger: true }))) return;
                          const r = saves.deleteBranch(b.id);
                          if (!r.ok) ctx.toast(r.error.message, 'warn');
                          draw();
                        },
                      },
                      'Delete',
                    ),
                  ),
                ),
              );
            }
          }
          box.append(slot);
        }
        box.append(h('p', null, SAVE_TEXT.autosave), h('div.lf-row.end', null, h('button.lf-btn', { type: 'button', onclick: close }, 'Close')));
      };
      const remove = async (slot: SlotIndex): Promise<void> => {
        if (!(await ctx.dialogs.confirm(SAVE_TEXT.deleteSlot(slot), 'Delete', { danger: true }))) return;
        const r = saves.deleteSlot(slot);
        if (!r.ok) ctx.toast(r.error.message, 'warn');
        draw();
      };
      draw();
      return box;
    },
  });
}

// ------------------------------------------------------------------ replay

export function openReplay(ctx: UiContext): void {
  const { game, saves } = ctx;
  ctx.dialogs.open({
    title: SAVE_TEXT.replayTitle,
    body: (close) => {
      const out: HTMLElement[] = [h('p.strong', null, SAVE_TEXT.replayExplanation)];
      let any = false;
      for (const s of saves.listSlots()) {
        const main = s.main;
        if (!main) continue;
        const nights = saves.listReplayableNights(main.id);
        if (nights.length === 0) continue;
        any = true;
        out.push(h('p.lf-page-sub', { style: 'color:var(--lf-gold);margin:0' }, `${SAVE_TEXT.slotName(s.slot)} · ${nightLabel(main.night, titleOf(main))}`));
        const list = h('div.lf-stack');
        for (const n of nights) {
          list.append(
            h(
              'button.lf-list-btn',
              {
                type: 'button',
                'data-replay': String(n.night),
                onclick: async () => {
                  if (!(await ctx.dialogs.confirm(SAVE_TEXT.replayConfirm(n.night, n.title), 'Start the replay', { title: 'A separate copy' }))) return;
                  ctx.audio.unlock();
                  ctx.dialogs.closeAll();
                  void game.startReplay(s.slot, n.night, main.id);
                },
              },
              h('span', null, h('strong', null, nightLabel(n.night, n.title)), h('small', null, n.summary || 'Finished')),
              icon('next'),
            ),
          );
        }
        out.push(list);
      }
      if (!any) out.push(h('p', null, SAVE_TEXT.replayListEmpty));
      out.push(h('div.lf-row.end', null, h('button.lf-btn', { type: 'button', onclick: close }, 'Close')));
      return out;
    },
  });
}

// ------------------------------------------------------------------ another device

export function openTransfer(ctx: UiContext): void {
  const { saves } = ctx;
  ctx.dialogs.open({
    title: SAVE_TEXT.exportTitle,
    onClose: () => ctx.refreshStart(),
    body: () => {
      const cont = saves.getContinue();
      const slots = saves.listSlots();
      let mode: 'out' | 'in' = cont ? 'out' : 'in';
      const pane = h('div.lf-stack');
      const tabs = h('div.lf-seg');
      const draw = (): void => {
        clear(tabs);
        for (const [value, label] of [
          ['out', 'Take it from here'],
          ['in', 'Bring it here'],
        ] as const) {
          tabs.append(
            h(
              'button',
              {
                type: 'button',
                'aria-pressed': String(mode === value),
                onclick: () => {
                  mode = value;
                  draw();
                },
              },
              label,
            ),
          );
        }
        clear(pane);
        if (mode === 'out') drawOut();
        else drawIn();
      };
      const drawOut = (): void => {
        if (!cont) {
          pane.append(h('p', null, 'There is no story on this device yet.'));
          return;
        }
        const status = h('p', { role: 'status' }, 'Making the code…');
        const area = h('textarea', { readonly: true, rows: '4', 'aria-label': 'Your code', 'data-code': 'out' });
        const copy = h('button.lf-btn.primary', { type: 'button', disabled: true }, 'Copy the code');
        const file = h('button.lf-btn', { type: 'button' }, 'Save as a file');
        append(pane, h('p.strong', null, SAVE_TEXT.exportExplanation), h('p', null, `This is ${nightLabelInline(cont.night, titleOf(cont))}, from ${SAVE_TEXT.slotName(cont.slot).toLowerCase()}.`), area, h('p.lf-note-line', null, SAVE_TEXT.exportCodeNote), h('div.lf-row', null, copy, file), h('p.lf-note-line', null, SAVE_TEXT.exportFileNote), status);
        void saves.exportCode(cont.id).then((r) => {
          if (!r.ok) {
            status.className = 'lf-error';
            status.textContent = r.error.message;
            return;
          }
          area.value = r.value;
          copy.disabled = false;
          status.textContent = `${r.value.length.toLocaleString('en')} characters. Paste it into the game on your other device.`;
        });
        copy.addEventListener('click', async () => {
          area.select();
          let done = false;
          try {
            await navigator.clipboard.writeText(area.value);
            done = true;
          } catch {
            try {
              done = document.execCommand('copy');
            } catch {
              done = false;
            }
          }
          status.className = done ? 'lf-ok' : '';
          status.textContent = done ? 'Copied.' : 'Select the code above and copy it by hand.';
        });
        file.addEventListener('click', async () => {
          const r = await saves.exportFile(cont.slot);
          if (!r.ok) {
            status.className = 'lf-error';
            status.textContent = r.error.message;
            return;
          }
          status.className = downloadFile(r.value) ? 'lf-ok' : 'lf-error';
          status.textContent = status.className === 'lf-ok' ? `Saved as ${r.value.filename}.` : 'This browser would not save the file. Use the code instead.';
        });
      };
      const drawIn = (): void => {
        const firstEmpty = slots.find((s) => s.state === 'empty')?.slot ?? 0;
        const select = h('select', { 'aria-label': 'Which save to put it in' });
        for (const s of SLOTS) {
          const state = slots[s];
          const opt = h('option', { value: String(s) }, `${SAVE_TEXT.slotName(s)}: ${state?.main ? nightLabel(state.main.night, titleOf(state.main)) : SAVE_TEXT.emptySlot.toLowerCase()}`);
          if (s === firstEmpty) opt.selected = true;
          select.append(opt);
        }
        const area = h('textarea', { rows: '5', placeholder: 'FERRY1-…', 'aria-label': 'Paste your code here', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', 'data-code': 'in' });
        const status = h('p', { role: 'status' });
        const fileInput = h('input', { type: 'file', accept: '.ferry,application/octet-stream', hidden: true });
        const finish = async (attempt: (overwrite: boolean) => Promise<{ ok: true; value: { night: number; nightTitle: string } } | { ok: false; error: { code: string; message: string } }>): Promise<void> => {
          const slot = Number(select.value) as SlotIndex;
          let r = await attempt(false);
          if (!r.ok && r.error.code === 'slot-occupied') {
            if (!(await ctx.dialogs.confirm(SAVE_TEXT.importOverwrite(slot), 'Replace it', { danger: true }))) return;
            r = await attempt(true);
          }
          status.className = r.ok ? 'lf-ok' : 'lf-error';
          status.textContent = r.ok ? SAVE_TEXT.importDone(r.value.night, r.value.nightTitle) : r.error.message;
          if (r.ok) ctx.refreshStart();
        };
        const load = h('button.lf-btn.primary', { type: 'button', onclick: () => void finish(async (overwrite) => saves.importCode(area.value, Number(select.value) as SlotIndex, { overwrite })) }, 'Load the code');
        const choose = h('button.lf-btn', { type: 'button', onclick: () => fileInput.click() }, 'Choose a file');
        fileInput.addEventListener('change', () => {
          const f = fileInput.files?.[0];
          if (f) void finish((overwrite) => saves.importFile(f, Number(select.value) as SlotIndex, { overwrite }));
          fileInput.value = '';
        });
        append(pane, h('p.strong', null, SAVE_TEXT.importExplanation), area, h('label.lf-stack', null, h('span', { style: 'font-size:.86em' }, 'Put it in'), select), h('div.lf-row', null, load, choose, fileInput), status);
      };
      draw();
      return [tabs, pane];
    },
  });
}

// ------------------------------------------------------------------ credits

export function openCredits(ctx: UiContext): void {
  ctx.dialogs.open({
    title: 'Credits',
    body: (close) => [
      h('p.strong', null, 'The Last Ferry. A story set in Kelewe, a lagoon town that does not exist.'),
      h('p', null, 'Everything you see and hear was made for this game: the town, the boat, the people, the music and every sound. Voices are murmurs made in code.'),
      h('p', null, 'Built with three.js (MIT) for the picture and inkjs (MIT) for the story, the open-source runtime of ink by inkle. The game uses the fonts already on your device.'),
      h('p', null, 'The banknote in the ledger is invented: there is no Kelewe Lagoon Bank.'),
      h('p', null, 'The full list, with versions and licences, is in CREDITS.md in the project.'),
      h('div.lf-row.end', null, h('button.lf-btn', { type: 'button', onclick: close }, 'Close')),
    ],
  });
}
