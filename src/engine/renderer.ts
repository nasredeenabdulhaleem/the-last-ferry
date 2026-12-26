/**
 * Renderer setup: WebGL 2, resize handling (inside the tier's pixel budget)
 * and recovery when the browser takes the graphics context away. Tone mapping
 * and display encoding happen in the finishing pass (post.ts), not here.
 */
import { LinearSRGBColorSpace, NoToneMapping, WebGLRenderer, type PerspectiveCamera } from 'three';
import { pixelRatioFor, type Quality } from './quality';

export interface Engine {
  readonly renderer: WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  /** Match the canvas to its CSS size. Returns true when the size changed. */
  resize(camera: PerspectiveCamera): boolean;
  /** Extra factor on the pixel ratio (1 = tier default). Lower it first when frames are slow. */
  setResolutionScale(scale: number): void;
  readonly resolutionScale: number;
  onContextLost(fn: () => void): void;
  onContextRestored(fn: () => void): void;
  dispose(): void;
}

export function webgl2Available(): boolean {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

export function createEngine(canvas: HTMLCanvasElement, quality: Quality): Engine {
  const renderer = new WebGLRenderer({
    canvas,
    // The scene is drawn into a multisampled buffer by the finishing pass.
    antialias: false,
    depth: false,
    alpha: false,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  renderer.setClearColor(0x04161c, 1);
  // Several passes make one frame: statistics are reset by the main loop, once per frame.
  renderer.info.autoReset = false;

  let resolutionScale = 1;
  let lastW = 0;
  let lastH = 0;
  let lastRatio = 0;

  const lost = new Set<() => void>();
  const restored = new Set<() => void>();
  const handleLost = (e: Event): void => {
    // Without preventDefault the browser never gives the context back.
    e.preventDefault();
    for (const fn of lost) fn();
  };
  const handleRestored = (): void => {
    // three.js rebuilds its own GL state; force a resize so buffers are recreated.
    lastW = lastH = lastRatio = 0;
    for (const fn of restored) fn();
  };
  canvas.addEventListener('webglcontextlost', handleLost);
  canvas.addEventListener('webglcontextrestored', handleRestored);

  return {
    renderer,
    canvas,
    resize(camera) {
      const w = Math.max(1, canvas.clientWidth);
      const h = Math.max(1, canvas.clientHeight);
      const ratio = pixelRatioFor(quality, w, h, window.devicePixelRatio || 1) * resolutionScale;
      if (w === lastW && h === lastH && ratio === lastRatio) return false;
      lastW = w;
      lastH = h;
      lastRatio = ratio;
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      return true;
    },
    get resolutionScale() {
      return resolutionScale;
    },
    setResolutionScale(scale) {
      resolutionScale = Math.min(1, Math.max(0.4, scale));
    },
    onContextLost: (fn) => void lost.add(fn),
    onContextRestored: (fn) => void restored.add(fn),
    dispose() {
      canvas.removeEventListener('webglcontextlost', handleLost);
      canvas.removeEventListener('webglcontextrestored', handleRestored);
      renderer.dispose();
    },
  };
}
