/**
 * Dev page for the ledger objects in 3D (items-dev.html). Not in the build.
 *
 *   items-dev.html?item=banknote                 one object, the default view
 *   &yaw=3.1416&pitch=0.2&zoom=3&panX=-0.5&panY=0.8
 *   &detail=1                                    the view that brings the telling detail close
 *   &year=2026&night=6
 *
 * `window.__itemReady` is true after the first drawn frame of the loaded
 * model; `window.__item` has the renderer, the view and `detailVisible`.
 */
import { ITEM_MODEL_IDS, createItemRenderer, decalText } from './items';

const q = new URLSearchParams(location.search);
const num = (k: string, d: number): number => {
  const v = Number(q.get(k));
  return q.has(k) && Number.isFinite(v) ? v : d;
};
const id = q.get('item') ?? 'banknote';
const year = num('year', new Date().getFullYear());
const stage = document.getElementById('stage') as HTMLElement;
const label = document.getElementById('label') as HTMLElement;
const dev = window as unknown as { __itemReady?: boolean; __item?: unknown };
dev.__itemReady = false;

const renderer = createItemRenderer(id, { baseUrl: import.meta.env.BASE_URL, year, night: num('night', 1) });
if (!renderer) {
  label.textContent = `No model for "${id}". Try: ${ITEM_MODEL_IDS.join(', ')}`;
} else {
  let view = { yaw: num('yaw', 0), pitch: num('pitch', 0), zoom: num('zoom', 1), panX: num('panX', 0), panY: num('panY', 0) };
  renderer.mount(stage);
  renderer.setView(view);
  const text = decalText(id, { year });
  label.textContent = text ? `${id} · decal: ${text}` : id;
  if (q.get('label') === '0') label.hidden = true;
  const poll = setInterval(() => {
    const canvas = stage.querySelector('canvas');
    if (!canvas || canvas.dataset.ready !== '1') return;
    clearInterval(poll);
    if (q.get('detail') === '1' && renderer.detailView) {
      view = renderer.detailView(stage);
      renderer.setView(view);
    }
    // two frames on: the view asked for has been drawn
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        dev.__item = { renderer, view, detailVisible: renderer.detailVisible?.() ?? null };
        dev.__itemReady = true;
      }),
    );
  }, 30);

  // Enough of the viewer's gestures to try an object by hand.
  let down: { x: number; y: number } | null = null;
  stage.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY };
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointerup', () => (down = null));
  stage.addEventListener('pointermove', (e) => {
    if (!down) return;
    view.yaw += (e.clientX - down.x) * 0.01;
    view.pitch += (e.clientY - down.y) * 0.01;
    down = { x: e.clientX, y: e.clientY };
    renderer.setView({ ...view });
  });
  stage.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      view.zoom = Math.min(7, Math.max(0.6, view.zoom * Math.exp(-e.deltaY * 0.0016)));
      renderer.setView({ ...view });
    },
    { passive: false },
  );
}
