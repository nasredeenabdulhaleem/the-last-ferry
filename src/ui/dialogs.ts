/** Modal dialogs: one stack, focus kept inside, Escape closes the top one. */
import type { Game } from '../game';
import { append, focusables, h, icon, trapFocus } from './dom';

export interface DialogOptions {
  title: string;
  narrow?: boolean;
  /** Builds the body. `close` closes this dialog. */
  body(close: () => void): HTMLElement | (HTMLElement | null)[];
  onClose?(): void;
  /** False for a dialog that must be answered (no close button, Escape does nothing). */
  dismissable?: boolean;
  /** Letter keys that also close it (the log opens with L and closes with L). */
  closeKeys?: readonly string[];
  /** A name for the dialog, so that asking for it again closes it instead of stacking a second one. */
  name?: string;
}

export interface DialogHandle {
  close(): void;
  readonly element: HTMLElement;
}

let serial = 0;

export class DialogStack {
  private readonly open_: { handle: DialogHandle; dismissable: boolean; name: string }[] = [];

  constructor(
    private readonly layer: HTMLElement,
    private readonly game: Game,
  ) {}

  get count(): number {
    return this.open_.length;
  }

  /** Escape: close the top dialog. Returns true if one was closed. */
  closeTop(): boolean {
    const top = this.open_[this.open_.length - 1];
    if (!top) return false;
    if (top.dismissable) top.handle.close();
    return true;
  }

  /** Close the dialog called `name` if it is open. Returns true if it was. */
  closeNamed(name: string): boolean {
    const d = this.open_.find((x) => x.name === name);
    d?.handle.close();
    return !!d;
  }

  /**
   * A key pressed while a dialog is open, heard at the window before anything else. Keys
   * aimed inside the top dialog are left to it. Any other key (focus was left on the page
   * behind, or on a control that has since gone) is kept from the game: Tab comes into the
   * dialog, Escape closes it, nothing steers the boat.
   */
  strayKey(e: KeyboardEvent): void {
    const top = this.open_[this.open_.length - 1];
    if (!top) return;
    const el = top.handle.element;
    if (e.target instanceof Node && el.contains(e.target)) return;
    e.stopPropagation();
    if (e.key === 'Tab') {
      e.preventDefault();
      const items = focusables(el);
      (items[e.shiftKey ? items.length - 1 : 0] ?? el).focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      this.closeTop();
    } else if (e.key === ' ' || e.key.startsWith('Arrow')) e.preventDefault();
  }

  closeAll(): void {
    for (const d of [...this.open_].reverse()) d.handle.close();
  }

  open(options: DialogOptions): DialogHandle {
    const id = `lf-dialog-${++serial}`;
    const hold = `dialog-${serial}`;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dismissable = options.dismissable !== false;
    let closed = false;
    const close = (): void => {
      if (closed) return;
      closed = true;
      untrap();
      scrim.remove();
      const i = this.open_.findIndex((d) => d.handle === handle);
      if (i >= 0) this.open_.splice(i, 1);
      this.game.setHold(hold, false);
      options.onClose?.();
      if (before && before.isConnected) before.focus();
    };
    const title = h('h2', { id: `${id}-title`, tabindex: '-1' }, options.title);
    const head = h(
      'div.lf-dialog-head',
      null,
      title,
      dismissable ? h('button.lf-btn.icon', { type: 'button', 'aria-label': 'Close', onclick: close }, icon('close')) : null,
    );
    const body = h('div.lf-dialog-body');
    const made = options.body(close);
    append(body, ...(Array.isArray(made) ? made : [made]));
    const dialog = h(`div.lf-dialog${options.narrow ? '.narrow' : ''}`, { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': `${id}-title`, tabindex: '-1' }, head, body);
    const scrim = h('div.lf-scrim', null, dialog);
    scrim.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (e.target === scrim && dismissable) close();
    });
    // Keys typed in a dialog must not steer the boat or reach the game's own shortcuts.
    // (A key coming up is let through: letting go of a key can only release the wheel.)
    scrim.addEventListener('keydown', (e) => {
      const el = e.target instanceof HTMLElement ? e.target : null;
      const typing = el !== null && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'range'));
      if (e.key === 'Escape' || (!typing && !e.metaKey && !e.ctrlKey && !e.altKey && options.closeKeys?.includes(e.key))) {
        e.preventDefault();
        if (dismissable) close();
      }
      e.stopPropagation();
    });
    const untrap = trapFocus(dialog);
    const handle: DialogHandle = { close, element: dialog };
    this.open_.push({ handle, dismissable, name: options.name ?? '' });
    this.layer.append(scrim);
    this.game.setHold(hold, true);
    title.focus();
    return handle;
  }

  /** A yes/no question. Resolves false if it is closed any other way. */
  confirm(text: string, okLabel: string, options: { danger?: boolean; title?: string; cancelLabel?: string } = {}): Promise<boolean> {
    return new Promise((resolve) => {
      let answer = false;
      this.open({
        title: options.title ?? 'Are you sure?',
        narrow: true,
        onClose: () => resolve(answer),
        body: (close) => [
          h('p.strong', null, text),
          h(
            'div.lf-row.end',
            null,
            h('button.lf-btn', { type: 'button', onclick: close }, options.cancelLabel ?? 'Cancel'),
            h(
              `button.lf-btn.${options.danger ? 'danger' : 'primary'}`,
              {
                type: 'button',
                onclick: () => {
                  answer = true;
                  close();
                },
              },
              okLabel,
            ),
          ),
        ],
      });
    });
  }
}
