/**
 * The player's hands.
 *
 * Computer: A/D or left/right steer, W/S or up/down change power, Space rings
 * the bell, dragging the mouse looks around (the view springs back).
 *
 * Phone: drag left/right in the lower half of the screen to steer; the engine
 * looks after itself (tap SLOW to ease off, tap it again to pick up speed:
 * it is a switch, not a hold); drag in the upper half to look around; tap the
 * bell button to ring. There is no drag for speed.
 *
 * A steering drag may also start on a piece of the UI that sits in the lower
 * half and marks itself with `data-steer-through` (the dialogue box): the
 * drag steers, and the UI treats only a tap as a tap.
 *
 * Everything reads as a few numbers, so the boat does not care where they
 * came from.
 */
export interface SteeringInput {
  /** -1 = left, 1 = right. */
  readonly steer: number;
  /** -1 = less power, 1 = more power (keyboard). */
  readonly power: number;
  /** On touch devices the engine setting the player is asking for; null when the keyboard is in charge. */
  readonly throttleTarget: number | null;
  /** Where the player is looking, relative to the usual view: radians, + = to the left / up. */
  readonly lookYaw: number;
  readonly lookPitch: number;
  /** True while a look drag is held. When false the camera should ease back. */
  readonly looking: boolean;
  /** True once the player has touched any control. */
  readonly used: boolean;
  /** True once, after the bell was asked for. */
  consumeBell(): boolean;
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

const BUTTON_STYLE = `
.tf-btn{position:fixed;bottom:calc(26px + env(safe-area-inset-bottom));width:64px;height:64px;border-radius:50%;
  border:1px solid rgba(255,163,80,.55);background:rgba(4,22,28,.72);color:#ffe3c4;
  font:600 11px/1 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;letter-spacing:.12em;
  display:flex;align-items:center;justify-content:center;touch-action:manipulation;
  -webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;z-index:5}
.tf-btn.on{background:#ffa350;color:#1b1204}
.tf-btn.bell{right:calc(18px + env(safe-area-inset-right))}
.tf-btn.slow{left:calc(18px + env(safe-area-inset-left))}
`;

export interface InputOptions {
  /** Show the on-screen bell and slow buttons (touch devices). */
  touchButtons?: boolean;
}

export function createSteeringInput(surface: HTMLElement, opts: InputOptions = {}): SteeringInput {
  const held = { left: false, right: false, up: false, down: false };
  let used = false;
  let bell = false;

  // Pointers: at most one steering and one looking at a time.
  let steerId: number | null = null;
  let steerStart = 0;
  let dragSteer = 0;
  let lookId: number | null = null;
  let lookStartX = 0;
  let lookStartY = 0;
  let lookYaw = 0;
  let lookPitch = 0;
  let touchSeen = false;
  let touchDriving = false;
  let slow = false;

  const onKey = (down: boolean) => (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Space') {
      if (down && !e.repeat) bell = true;
      used = true;
      // Only the press is ours (it would scroll the page). The release is left alone,
      // so a focused button in a menu still answers to Space.
      if (down) e.preventDefault();
      return;
    }
    const k = KEYS[e.code];
    if (!k) return;
    held[k] = down;
    used = true;
    touchSeen = false;
    if (down) e.preventDefault();
  };
  const keydown = onKey(true);
  const keyup = onKey(false);
  const releaseAll = (): void => {
    held.left = held.right = held.up = held.down = false;
    steerId = lookId = null;
    dragSteer = 0;
  };

  const deadZone = (v: number): number => (Math.abs(v) < 0.1 ? 0 : (v - Math.sign(v) * 0.1) / 0.9);
  const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

  const pointerdown = (e: PointerEvent): void => {
    used = true;
    const touch = e.pointerType !== 'mouse';
    if (touch) touchSeen = true;
    const lower = e.clientY > window.innerHeight * 0.5;
    if (touch && lower) {
      if (steerId !== null) return;
      steerId = e.pointerId;
      steerStart = e.clientX;
      touchDriving = true;
    } else {
      if (lookId !== null) return;
      lookId = e.pointerId;
      lookStartX = e.clientX;
      lookStartY = e.clientY;
    }
    surface.setPointerCapture?.(e.pointerId);
  };
  /**
   * A touch that lands on UI marked `data-steer-through` (the dialogue box) steers
   * like one on the picture. Seen on the way down (capture), so the UI cannot swallow it.
   */
  const pointerdownThrough = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' || e.target === surface || steerId !== null) return;
    const el = e.target instanceof Element ? e.target.closest('[data-steer-through]') : null;
    if (!el || e.clientY <= window.innerHeight * 0.5) return;
    used = true;
    touchSeen = true;
    steerId = e.pointerId;
    steerStart = e.clientX;
    touchDriving = true;
  };
  const pointermove = (e: PointerEvent): void => {
    if (e.pointerId === steerId) {
      // A drag of a quarter of the short screen side is full lock.
      const reach = Math.max(60, Math.min(window.innerWidth, window.innerHeight) * 0.25);
      dragSteer = deadZone(clamp((e.clientX - steerStart) / reach, -1, 1));
    } else if (e.pointerId === lookId) {
      const span = Math.max(240, Math.min(window.innerWidth, window.innerHeight));
      // Dragging the view right turns the camera left, like pulling the world.
      lookYaw = clamp(((e.clientX - lookStartX) / span) * 2.4, -2.6, 2.6);
      lookPitch = clamp(((e.clientY - lookStartY) / span) * 1.2, -0.25, 0.6);
    }
  };
  const pointerup = (e: PointerEvent): void => {
    if (e.pointerId === steerId) {
      steerId = null;
      dragSteer = 0;
    } else if (e.pointerId === lookId) {
      lookId = null;
      lookYaw = 0;
      lookPitch = 0;
    }
  };

  window.addEventListener('keydown', keydown);
  window.addEventListener('keyup', keyup);
  window.addEventListener('blur', releaseAll);
  surface.addEventListener('pointerdown', pointerdown);
  window.addEventListener('pointerdown', pointerdownThrough, true);
  // Moves and releases are heard on the window: a drag that began on the UI never reaches the surface.
  window.addEventListener('pointermove', pointermove);
  window.addEventListener('pointerup', pointerup);
  window.addEventListener('pointercancel', pointerup);

  // On-screen buttons for touch.
  const made: HTMLElement[] = [];
  if (opts.touchButtons) {
    const style = document.createElement('style');
    style.textContent = BUTTON_STYLE;
    document.head.append(style);
    const button = (cls: string, label: string, aria: string): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `tf-btn ${cls}`;
      b.textContent = label;
      b.setAttribute('aria-label', aria);
      document.body.append(b);
      made.push(b);
      return b;
    };
    const bellBtn = button('bell', 'BELL', 'Ring the bell');
    bellBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      bell = true;
      used = true;
      bellBtn.classList.add('on');
      window.setTimeout(() => bellBtn.classList.remove('on'), 220);
    });
    // A switch, like the Slow button of the game's own UI: tap to ease off, tap again to pick up speed.
    const slowBtn = button('slow', 'SLOW', 'Slow the engine');
    slowBtn.setAttribute('aria-pressed', 'false');
    slowBtn.addEventListener('click', () => {
      slow = !slow;
      touchSeen = true;
      touchDriving = touchDriving || slow;
      used = true;
      slowBtn.classList.toggle('on', slow);
      slowBtn.setAttribute('aria-pressed', String(slow));
    });
    made.push(style);
  }

  return {
    get steer() {
      const keys = (held.right ? 1 : 0) - (held.left ? 1 : 0);
      return clamp(keys + dragSteer, -1, 1);
    },
    get power() {
      return (held.up ? 1 : 0) - (held.down ? 1 : 0);
    },
    get throttleTarget() {
      if (!touchSeen || !touchDriving) return null;
      return slow ? 0.28 : 0.9;
    },
    get lookYaw() {
      return lookYaw;
    },
    get lookPitch() {
      return lookPitch;
    },
    get looking() {
      return lookId !== null;
    },
    get used() {
      return used;
    },
    consumeBell() {
      const b = bell;
      bell = false;
      return b;
    },
    dispose() {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', releaseAll);
      surface.removeEventListener('pointerdown', pointerdown);
      window.removeEventListener('pointerdown', pointerdownThrough, true);
      window.removeEventListener('pointermove', pointermove);
      window.removeEventListener('pointerup', pointerup);
      window.removeEventListener('pointercancel', pointerup);
      for (const el of made) el.remove();
    },
  };
}
