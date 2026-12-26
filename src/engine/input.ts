/**
 * Steering input. Keyboard: A/D or left/right steer, W/S or up/down change
 * power. Touch or mouse: drag left/right to steer, up/down for power.
 * Reads as two numbers so the boat does not care where they came from.
 */
export interface SteeringInput {
  /** -1 = left, 1 = right. */
  readonly steer: number;
  /** -1 = less power, 1 = more power. */
  readonly power: number;
  /** True once the player has touched any control. */
  readonly used: boolean;
  dispose(): void;
}

const KEYS: Readonly<Record<string, 'left' | 'right' | 'up' | 'down'>> = {
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
};

export function createSteeringInput(surface: HTMLElement): SteeringInput {
  const held = { left: false, right: false, up: false, down: false };
  let pointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let dragSteer = 0;
  let dragPower = 0;
  let used = false;

  const onKey = (down: boolean) => (e: KeyboardEvent) => {
    const k = KEYS[e.code];
    if (!k || e.metaKey || e.ctrlKey || e.altKey) return;
    held[k] = down;
    used = true;
    e.preventDefault();
  };
  const keydown = onKey(true);
  const keyup = onKey(false);
  const releaseAll = (): void => {
    held.left = held.right = held.up = held.down = false;
    pointerId = null;
    dragSteer = dragPower = 0;
  };

  const deadZone = (v: number): number => (Math.abs(v) < 0.12 ? 0 : (v - Math.sign(v) * 0.12) / 0.88);

  const pointerdown = (e: PointerEvent): void => {
    if (pointerId !== null) return;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    used = true;
    surface.setPointerCapture?.(e.pointerId);
  };
  const pointermove = (e: PointerEvent): void => {
    if (e.pointerId !== pointerId) return;
    // A drag of a quarter of the short screen side is full lock.
    const reach = Math.max(60, Math.min(window.innerWidth, window.innerHeight) * 0.25);
    dragSteer = deadZone(Math.max(-1, Math.min(1, (e.clientX - startX) / reach)));
    dragPower = deadZone(Math.max(-1, Math.min(1, (startY - e.clientY) / reach)));
  };
  const pointerup = (e: PointerEvent): void => {
    if (e.pointerId !== pointerId) return;
    pointerId = null;
    dragSteer = dragPower = 0;
  };

  window.addEventListener('keydown', keydown);
  window.addEventListener('keyup', keyup);
  window.addEventListener('blur', releaseAll);
  surface.addEventListener('pointerdown', pointerdown);
  surface.addEventListener('pointermove', pointermove);
  surface.addEventListener('pointerup', pointerup);
  surface.addEventListener('pointercancel', pointerup);

  return {
    get steer() {
      const keys = (held.right ? 1 : 0) - (held.left ? 1 : 0);
      return Math.max(-1, Math.min(1, keys + dragSteer));
    },
    get power() {
      const keys = (held.up ? 1 : 0) - (held.down ? 1 : 0);
      return Math.max(-1, Math.min(1, keys + dragPower));
    },
    get used() {
      return used;
    },
    dispose() {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', releaseAll);
      surface.removeEventListener('pointerdown', pointerdown);
      surface.removeEventListener('pointermove', pointermove);
      surface.removeEventListener('pointerup', pointerup);
      surface.removeEventListener('pointercancel', pointerup);
    },
  };
}
