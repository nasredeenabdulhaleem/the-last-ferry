/**
 * Looking closely at a ledger object: turn it, flip it, bring it near.
 *
 * `ObjectRenderer` (src/game/ports.ts) draws the object; the viewer owns the
 * gestures and the view (yaw, pitch, zoom, pan). The 3D team can hand in a
 * renderer per object through `WorldPort.objectRenderer(id)`; until then the
 * banknote is drawn here in CSS 3D and other objects as a plain card.
 */
import type { ObjectRenderer } from '../game';
import { itemName } from '../story';
import type { UiContext } from './context';
import { append, clear, h, icon, trapFocus } from './dom';

export interface View {
  yaw: number;
  pitch: number;
  zoom: number;
  panX: number;
  panY: number;
}

/** A renderer that can also say where its telling detail is. */
export interface DetailRenderer extends ObjectRenderer {
  /** The view that brings the detail (the year) up close. */
  detailView?(host: HTMLElement): View;
}

const ZOOM_MAX = 7;
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

// ------------------------------------------------------------------ the banknote

const VIGNETTE = `<svg viewBox="0 0 100 100" fill="none" stroke="#1f3a36" stroke-width="0.7" aria-hidden="true">
  <g opacity="0.55">${Array.from({ length: 18 }, (_, i) => `<ellipse cx="50" cy="50" rx="46" ry="${14 + (i % 3) * 2}" transform="rotate(${i * 10} 50 50)"/>`).join('')}</g>
  <circle cx="50" cy="50" r="27" fill="#dfe6d6" stroke-width="1.2"/>
  <circle cx="50" cy="50" r="24.5"/>
  <path d="M33 58h34l-3.5 6h-27z" fill="#1f3a36"/>
  <path d="M38 58v-9h24v9M36 49h28M41 49v9M59 49v9" stroke-width="1.1"/>
  <path d="M50 49v-9" stroke-width="1.1"/>
  <rect x="47.6" y="35" width="4.8" height="5.5" fill="#1f3a36"/>
  <path d="M43 37.5h14M45.5 33l-2-3M54.5 33l2-3M50 32v-3.5" stroke-width="0.8"/>
  <path d="M28 68c4-2 7 2 11 0s7 2 11 0 7 2 11 0 7 2 11 0M31 72c4-2 7 2 11 0s7 2 11 0 7 2 11 0" stroke-width="0.9"/>
</svg>`;

const SIGNATURE = `<svg viewBox="0 0 100 26" fill="none" stroke="#1f3a36" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><path d="M4 19c6-14 9-15 10-6s4 8 8-2c2-5 5 9 9 5s3-9 7-6 2 9 8 6 5-8 9-6 4 7 9 4 6-6 12-5 9 3 18 1"/></svg>`;

/** The note's two faces. Invented from nothing: no real bank, no real currency. */
export function banknoteFaces(year: number): { front: HTMLElement; back: HTMLElement } {
  const front = h(
    'div.lf-note-face.front',
    null,
    h('div.frame'),
    h('div.thread'),
    h('div.vignette', { html: VIGNETTE }),
    h('div.bank', null, 'KELEWE LAGOON BANK'),
    h('div.sub', null, 'Old Jetty · Far Shore'),
    h('div.num.tl', null, '500'),
    h('div.num.br', null, '500'),
    h('div.words', null, 'FIVE HUNDRED'),
    h('div.serial', null, 'KL 4471908 C'),
    h('div.sign', { html: `${SIGNATURE}<small>Cashier</small>` }),
    h('div.imprint', null, 'Lagoon Press · Series C · Printed ', h('b', { 'data-detail': 'year' }, String(year))),
  );
  const back = h(
    'div.lf-note-face.back',
    null,
    h('div.frame'),
    h('div.big', null, '500'),
    h('div.vignette', { html: VIGNETTE }),
    h('div.bank', null, 'FIVE HUNDRED'),
    h('div.num.tl', null, '500'),
    h('div.promise', null, 'Payable to the bearer at any counter on the lagoon'),
  );
  return { front, back };
}

/** A small, still picture of the note for the objects page. */
export function banknoteThumb(year: number): HTMLElement {
  return h('div.lf-note-mini', { 'aria-hidden': 'true' }, banknoteFaces(year).front);
}

export function createBanknoteRenderer(year: number): DetailRenderer {
  let host: HTMLElement | null = null;
  let note: HTMLElement | null = null;
  let yearEl: HTMLElement | null = null;
  let view: View = { yaw: 0, pitch: 0, zoom: 1, panX: 0, panY: 0 };
  return {
    mount(el) {
      host = el;
      const faces = banknoteFaces(year);
      note = h('div.lf-note.lf-thing', null, faces.front, faces.back);
      yearEl = faces.front.querySelector('[data-detail="year"]');
      el.append(note);
      this.setView(view);
    },
    setView(v) {
      view = v;
      if (!note) return;
      // Zoom by real size, not by scaling a picture of the note: the small print stays sharp.
      note.style.setProperty('--z', v.zoom.toFixed(4));
      note.style.transform = `translate(${(-v.panX * 50).toFixed(3)}%, ${(-v.panY * 50).toFixed(3)}%) rotateX(${v.pitch.toFixed(4)}rad) rotateY(${v.yaw.toFixed(4)}rad)`;
    },
    detailVisible() {
      if (!host || !yearEl) return false;
      if (Math.cos(view.yaw) < 0.75 || Math.abs(view.pitch) > 0.6) return false; // the back, or too edge-on
      const r = yearEl.getBoundingClientRect();
      const s = host.getBoundingClientRect();
      const inside = r.left >= s.left && r.right <= s.right && r.top >= s.top && r.bottom <= s.bottom;
      return inside && r.height >= 9.5;
    },
    detailView(el) {
      // Bring the corner with the imprint to the middle, large enough to read.
      const base = note ? (parseFloat(getComputedStyle(note).fontSize) / Math.max(0.01, view.zoom)) * 0.2 : 3;
      const zoom = clamp(15 / Math.max(1, base), 3, ZOOM_MAX);
      // Measure where the year sits at that size (small type does not scale evenly), then centre it.
      let panX = -0.5;
      let panY = 0.84;
      const imprint = yearEl?.parentElement;
      if (note && yearEl && imprint) {
        const before = note.style.getPropertyValue('--z');
        note.style.setProperty('--z', zoom.toFixed(4));
        const w = note.offsetWidth;
        const hgt = note.offsetHeight;
        if (w > 0 && hgt > 0) {
          panX = (2 * (imprint.offsetLeft + yearEl.offsetLeft + yearEl.offsetWidth / 2)) / w - 1;
          panY = (2 * (imprint.offsetTop + yearEl.offsetTop + yearEl.offsetHeight / 2)) / hgt - 1;
          // On a wide stage keep some of the note in view to the right of the year.
          if (el.clientWidth >= 500) panX += Math.min(0.3, (el.clientWidth * 0.28) / w);
        }
        note.style.setProperty('--z', before || '1');
      }
      return { yaw: 0, pitch: 0, zoom, panX, panY: Math.min(panY, 0.86) };
    },
    dispose() {
      note?.remove();
      note = null;
      host = null;
    },
  };
}

/** Any other object, until it has a model: a card, or a page in the hand that wrote it. */
export function createPlainRenderer(title: string, lines: string[] = [], page = false): DetailRenderer {
  let card: HTMLElement | null = null;
  return {
    mount(el) {
      card = h(`div.lf-plaincard.lf-thing${page ? '.page' : ''}`, null, page ? h('div', null, ...lines.map((l) => h('div', null, l))) : title);
      el.append(card);
    },
    setView(v) {
      if (card) card.style.transform = `scale(${v.zoom}) translate(${(-v.panX * 50).toFixed(3)}%, ${(-v.panY * 50).toFixed(3)}%) rotateX(${v.pitch.toFixed(4)}rad) rotateY(${v.yaw.toFixed(4)}rad)`;
    },
    dispose() {
      card?.remove();
      card = null;
    },
  };
}

// ------------------------------------------------------------------ the viewer

export interface ViewerHandle {
  close(): void;
  /** For tools and tests: the current view, and a way to set it. */
  view(): View;
  setView(v: Partial<View>): void;
  lookClosely(): void;
}

export function openObjectViewer(ctx: UiContext, layer: HTMLElement, itemId: string, onClose: () => void): ViewerHandle {
  const { game, world } = ctx;
  const name = itemName(itemId);
  const preyeLines = game.ledgerLog.filter((e) => e.hand === 'preye' && e.text).map((e) => e.text);
  const renderer: DetailRenderer =
    world.objectRenderer(itemId) ??
    (itemId === 'banknote' ? createBanknoteRenderer(ctx.year + 1) : createPlainRenderer(name, itemId === 'old_page' ? [...new Set(preyeLines)] : [], itemId === 'old_page'));

  let view: View = { yaw: itemId === 'banknote' ? -0.35 : 0, pitch: itemId === 'banknote' ? 0.25 : 0, zoom: 1, panX: 0, panY: 0 };
  let examined = false;
  let tween = 0;
  let detailTimer = 0;

  const stage = h('div.lf-stage', {
    tabindex: '0',
    role: 'application',
    'aria-label': `${name}. Drag to turn it, pinch or scroll to bring it closer. Arrow keys turn it, plus and minus zoom, F turns it over.`,
  });
  const hintEl = h('div.lf-stage-hint', null, 'Drag to turn it · pinch or scroll to bring it closer');
  const notes = h('div.lf-viewer-notes', { 'aria-live': 'polite' });
  const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const examine = (): void => {
    if (examined) return;
    examined = true;
    const result = game.examine(itemId);
    clear(notes);
    for (const s of result.seen) notes.append(h('p.seen', null, s));
    for (const w of result.written) notes.append(h(`p.wrote${w.hand === 'preye' ? '.preye' : ''}`, null, w.text));
    hintEl.hidden = result.seen.length + result.written.length > 0;
  };

  const apply = (): void => {
    view.zoom = clamp(view.zoom, 0.6, ZOOM_MAX);
    view.pitch = clamp(view.pitch, -1.2, 1.2);
    const lim = Math.max(0, 1 - 1 / Math.max(1, view.zoom)) * 1.15;
    view.panX = clamp(view.panX, -lim, lim);
    view.panY = clamp(view.panY, -lim, lim);
    renderer.setView({ ...view });
    if (!examined && renderer.detailVisible) {
      window.clearTimeout(detailTimer);
      // Looking closely means holding it there for a moment, not sweeping past.
      detailTimer = window.setTimeout(() => {
        if (!examined && renderer.detailVisible?.()) examine();
      }, 450);
    }
  };

  const animateTo = (target: Partial<View>, ms = 420): void => {
    cancelAnimationFrame(tween);
    const from = { ...view };
    const to = { ...view, ...target };
    if (ctx.root.classList.contains('lf-calm') || ms <= 0) {
      view = to;
      apply();
      return;
    }
    const t0 = performance.now();
    const step = (now: number): void => {
      const k = Math.min(1, (now - t0) / ms);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      view = {
        yaw: from.yaw + (to.yaw - from.yaw) * e,
        pitch: from.pitch + (to.pitch - from.pitch) * e,
        zoom: from.zoom + (to.zoom - from.zoom) * e,
        panX: from.panX + (to.panX - from.panX) * e,
        panY: from.panY + (to.panY - from.panY) * e,
      };
      apply();
      if (k < 1) tween = requestAnimationFrame(step);
    };
    tween = requestAnimationFrame(step);
  };

  const nearestFront = (): number => Math.round(view.yaw / (2 * Math.PI)) * 2 * Math.PI;
  const flip = (): void => animateTo({ yaw: Math.cos(view.yaw) >= 0 ? nearestFront() + Math.PI : Math.round(view.yaw / (2 * Math.PI)) * 2 * Math.PI, pitch: 0 });
  const zoomBy = (factor: number): void => animateTo({ zoom: clamp(view.zoom * factor, 0.6, ZOOM_MAX) }, 200);
  const lookClosely = (): void => {
    const d = renderer.detailView?.(stage);
    animateTo(d ? { ...d, yaw: nearestFront() } : { yaw: nearestFront(), pitch: 0, zoom: 3, panX: 0, panY: 0 }, 600);
  };
  const reset = (): void => animateTo({ yaw: nearestFront(), pitch: 0, zoom: 1, panX: 0, panY: 0 });

  // --- gestures
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  stage.addEventListener('pointerdown', (e) => {
    stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    cancelAnimationFrame(tween);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });
  stage.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (pointers.size >= 2) {
      const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch > 0) view.zoom *= d / pinch;
      pinch = d;
    } else if (view.zoom > 1.5) {
      // Close up, a drag slides the object under the eye.
      view.panX -= (dx / (stage.clientWidth * 0.5)) * (1.6 / view.zoom);
      view.panY -= (dy / (stage.clientHeight * 0.5)) * (1.6 / view.zoom);
    } else {
      view.yaw += dx * 0.011;
      view.pitch -= dy * 0.009;
    }
    apply();
  });
  const up = (e: PointerEvent): void => {
    pointers.delete(e.pointerId);
    pinch = 0;
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      view.zoom *= Math.exp(-e.deltaY * 0.0016);
      apply();
    },
    { passive: false },
  );
  stage.addEventListener('dblclick', flip);

  const controls = h(
    'div.lf-viewer-controls',
    null,
    h('button.lf-btn', { type: 'button', onclick: flip }, icon('flip'), 'Turn over'),
    h('button.lf-btn.icon', { type: 'button', 'aria-label': 'Further away', onclick: () => zoomBy(1 / 1.6) }, icon('minus')),
    h('button.lf-btn.icon', { type: 'button', 'aria-label': 'Closer', onclick: () => zoomBy(1.6) }, icon('plus')),
    h('button.lf-btn.primary', { type: 'button', 'data-act': 'look', onclick: lookClosely }, icon('eye'), 'Look closely'),
    h('button.lf-btn.quiet', { type: 'button', onclick: reset }, 'Hold it flat'),
  );

  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(tween);
    window.clearTimeout(detailTimer);
    untrap();
    renderer.dispose();
    root.remove();
    onClose();
    if (before && before.isConnected) before.focus();
  };

  const title = h('h2', { id: 'lf-viewer-title' }, name);
  const backBtn = h('button.lf-btn', { type: 'button', onclick: close }, icon('back'), h('span', null, 'Back', h('span.wide', null, ' to the ledger')));
  const root = h('div.lf-viewer', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'lf-viewer-title' }, h('div.lf-viewer-top', null, title, backBtn), stage, controls, notes);
  root.addEventListener('pointerdown', (e) => e.stopPropagation());
  root.addEventListener('keydown', (e) => {
    e.stopPropagation();
    const k = e.key;
    if (k === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (document.activeElement !== stage) return;
    const close_ = view.zoom > 1.5;
    const step = e.shiftKey ? 0.3 : 0.12;
    let used = true;
    if (k === 'ArrowLeft') close_ ? (view.panX -= step) : (view.yaw -= step);
    else if (k === 'ArrowRight') close_ ? (view.panX += step) : (view.yaw += step);
    else if (k === 'ArrowUp') close_ ? (view.panY -= step) : (view.pitch += step);
    else if (k === 'ArrowDown') close_ ? (view.panY += step) : (view.pitch -= step);
    else if (k === '+' || k === '=') view.zoom *= 1.25;
    else if (k === '-' || k === '_') view.zoom /= 1.25;
    else if (k === 'f' || k === 'F') flip();
    else if (k === 'Enter') lookClosely();
    else if (k === '0') reset();
    else used = false;
    if (used) {
      e.preventDefault();
      apply();
    }
  });
  root.addEventListener('keyup', (e) => e.stopPropagation());
  const untrap = trapFocus(root);

  layer.append(root);
  renderer.mount(stage);
  append(stage, hintEl);
  apply();
  // An object with nothing small to find is examined as soon as it is picked up.
  if (!renderer.detailVisible) examine();
  // Settle from the angle it was picked up at.
  if (itemId === 'banknote') animateTo({ yaw: 0, pitch: 0 }, 700);
  stage.focus();

  return {
    close,
    view: () => ({ ...view }),
    setView(v) {
      cancelAnimationFrame(tween);
      view = { ...view, ...v };
      apply();
    },
    lookClosely,
  };
}
