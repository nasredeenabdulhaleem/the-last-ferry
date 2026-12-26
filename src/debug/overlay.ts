/**
 * The `?debug=1` overlay. A column of small panels; each panel builds its own
 * DOM once and may refresh a few times a second.
 *
 * Other parts of the game add panels with `registerDebugPanel` (night and
 * scene jump, story values, audio levels...). Registering is cheap and safe
 * even when the overlay is not shown: panels are only built if it is.
 */
export interface DebugPanel {
  readonly id: string;
  readonly title: string;
  /** Start folded (default open). */
  readonly open?: boolean;
  /** Build the panel's controls inside `body`. Called once. */
  build(body: HTMLElement): void;
  /** Refresh readouts. Called about four times a second while the overlay is open. */
  update?(): void;
}

const panels = new Map<string, DebugPanel>();
let root: HTMLElement | null = null;
let timer = 0;

const STYLE = `
.dbg{position:fixed;top:8px;left:8px;width:250px;max-height:calc(100% - 16px);overflow:auto;
  font:11px/1.45 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#d8e6e4;z-index:1000;
  -webkit-user-select:none;user-select:none}
.dbg details{background:rgba(4,22,28,.82);border:1px solid rgba(255,182,92,.25);border-radius:6px;margin-bottom:6px}
.dbg summary{cursor:pointer;padding:4px 8px;color:#ffb65c;letter-spacing:.06em;text-transform:uppercase;font-size:10px}
.dbg .body{padding:2px 8px 8px}
.dbg .row{display:flex;justify-content:space-between;gap:8px;align-items:center;min-height:18px}
.dbg .row span:last-child{color:#fff;text-align:right}
.dbg input[type=range]{width:110px}
.dbg .cols{display:grid;grid-template-columns:1fr 1fr;gap:0 8px}
.dbg .note{opacity:.7;font-size:10px;line-height:1.3;margin:2px 0 4px}
.dbg input[type=checkbox]{margin:0 4px 0 0}
.dbg select,.dbg button{font:inherit;background:#0b3138;color:#d8e6e4;border:1px solid #16434a;border-radius:4px;padding:1px 4px}
`;

function mount(panel: DebugPanel): void {
  if (!root) return;
  const box = document.createElement('details');
  box.open = panel.open !== false;
  box.dataset.panel = panel.id;
  const head = document.createElement('summary');
  head.textContent = panel.title;
  const body = document.createElement('div');
  body.className = 'body';
  box.append(head, body);
  root.append(box);
  panel.build(body);
  panel.update?.();
}

/** Add a panel. If a panel with the same id exists, the new one is ignored. */
export function registerDebugPanel(panel: DebugPanel): void {
  if (panels.has(panel.id)) return;
  panels.set(panel.id, panel);
  mount(panel);
}

/** Show the overlay and build every registered panel. */
export function openDebugOverlay(): void {
  if (root) return;
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.append(style);
  root = document.createElement('div');
  root.className = 'dbg';
  // Controls in the overlay must not steer the boat.
  for (const type of ['pointerdown', 'keydown', 'keyup'] as const) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }
  document.body.append(root);
  for (const panel of panels.values()) mount(panel);
  timer = window.setInterval(() => {
    for (const panel of panels.values()) panel.update?.();
  }, 250);
}

export function closeDebugOverlay(): void {
  window.clearInterval(timer);
  root?.remove();
  root = null;
}

/* Small DOM helpers for panel authors. */

/** A "label: value" line. Returns a setter for the value. */
export function readout(body: HTMLElement, label: string): (value: string) => void {
  const row = document.createElement('div');
  row.className = 'row';
  const a = document.createElement('span');
  a.textContent = label;
  const b = document.createElement('span');
  row.append(a, b);
  body.append(row);
  return (value) => {
    if (b.textContent !== value) b.textContent = value;
  };
}

export function slider(
  body: HTMLElement,
  label: string,
  opts: { min: number; max: number; step: number; get(): number; set(v: number): void },
): () => void {
  const row = document.createElement('label');
  row.className = 'row';
  const a = document.createElement('span');
  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(opts.min);
  input.max = String(opts.max);
  input.step = String(opts.step);
  const show = (): void => {
    const v = opts.get();
    a.textContent = `${label} ${v.toFixed(3).replace(/\.?0+$/, '')}`;
    if (document.activeElement !== input) input.value = String(v);
  };
  input.addEventListener('input', () => {
    opts.set(Number(input.value));
    show();
  });
  row.append(a, input);
  body.append(row);
  show();
  return show;
}

export function select<T extends string>(
  body: HTMLElement,
  label: string,
  opts: { options: readonly T[]; get(): T; set(v: T): void },
): () => void {
  const row = document.createElement('label');
  row.className = 'row';
  const a = document.createElement('span');
  a.textContent = label;
  const input = document.createElement('select');
  for (const o of opts.options) input.add(new Option(o, o));
  input.addEventListener('change', () => opts.set(input.value as T));
  row.append(a, input);
  body.append(row);
  const show = (): void => {
    if (document.activeElement !== input) input.value = opts.get();
  };
  show();
  return show;
}

/** A tick box. Returns a function that refreshes it from `get`. */
export function checkbox(
  body: HTMLElement,
  label: string,
  opts: { get(): boolean; set(v: boolean): void; title?: string },
): () => void {
  const row = document.createElement('label');
  row.className = 'row';
  row.style.justifyContent = 'flex-start';
  if (opts.title) row.title = opts.title;
  const input = document.createElement('input');
  input.type = 'checkbox';
  const a = document.createElement('span');
  a.textContent = label;
  input.addEventListener('change', () => opts.set(input.checked));
  row.append(input, a);
  body.append(row);
  const show = (): void => {
    input.checked = opts.get();
  };
  show();
  return show;
}

export function button(body: HTMLElement, label: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.style.margin = '2px 4px 2px 0';
  b.addEventListener('click', onClick);
  body.append(b);
  return b;
}
