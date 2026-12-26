/** Small DOM helpers. No framework: plain elements and CSS. */

type Child = Node | string | null | undefined | false;
type Props = Record<string, string | number | boolean | null | undefined | ((e: never) => void)>;

/** `h('button.lf-btn', { type: 'button', onclick: fn, 'aria-label': 'Close' }, 'Close')` */
export function h<K extends keyof HTMLElementTagNameMap>(spec: K | `${K}.${string}`, props?: Props | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag as K);
  if (classes.length) el.className = classes.join(' ');
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v as EventListener);
      else if (k === 'class') el.className += (el.className ? ' ' : '') + String(v);
      else if (k === 'text') el.textContent = String(v);
      else if (k === 'html') el.innerHTML = String(v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, ...children);
  return el;
}

export function append(el: Element, ...children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c);
  }
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

const ICONS: Readonly<Record<string, string>> = {
  ledger: '<path d="M5 4.5h9.5a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h9.5"/><path d="M9 8.5h5M9 11h3.5"/>',
  bell: '<path d="M6.5 16.5c1-1.2 1.5-2.6 1.5-5a4 4 0 0 1 8 0c0 2.4.5 3.8 1.5 5z"/><path d="M10.5 19a1.6 1.6 0 0 0 3 0M12 5V3.5"/>',
  pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
  log: '<path d="M6 6.5h12M6 12h12M6 17.5h8"/>',
  slow: '<path d="M4 16h16"/><path d="M6.5 16a5.5 5.5 0 0 1 11 0"/><path d="M12 16l-3-3.5"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  next: '<path d="M9 6l6 6-6 6"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  pencil: '<path d="M5 19l1-4L16.5 4.5l3 3L9 18z"/><path d="M14.5 6.5l3 3"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M6 6l2.1 2.1M15.9 15.9L18 18M18 6l-2.1 2.1M8.1 15.9L6 18"/>',
  flip: '<path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3"/><path d="M18.5 3v4h-4M5.5 21v-4h4"/>',
  plus: '<path d="M12 5.5v13M5.5 12h13"/>',
  minus: '<path d="M5.5 12h13"/>',
  eye: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.6"/>',
  skip: '<path d="M6 6l7 6-7 6M17.5 6v12"/>',
  spray: '<path d="M3.5 17c2-2 4-2 6 0s4 2 6 0 3.5-1.5 5-.5"/><path d="M7 11.5v.4M11 7.5v.4M15.5 10.5v.4M18.5 6.5v.4M12 12.5v.4"/>',
};

/** An inline SVG icon, drawn with the current text colour. Always decorative: give the button a label. */
export function icon(name: keyof typeof ICONS | string): SVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'lf-icon');
  svg.innerHTML = ICONS[name] ?? '';
  return svg;
}

/** The elements inside `root` that can take keyboard focus, in order. */
export function focusables(root: HTMLElement): HTMLElement[] {
  const all = root.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
  return [...all].filter((el) => !el.hasAttribute('disabled') && el.offsetParent !== null);
}

/** Keeps Tab inside `root`. Returns a function that removes the trap. */
export function trapFocus(root: HTMLElement): () => void {
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Tab') return;
    const items = focusables(root);
    if (items.length === 0) {
      e.preventDefault();
      return;
    }
    const first = items[0] as HTMLElement;
    const last = items[items.length - 1] as HTMLElement;
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !root.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !root.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  };
  root.addEventListener('keydown', onKey);
  return () => root.removeEventListener('keydown', onKey);
}
