/**
 * Freeing GPU memory. three.js never frees geometries, materials or textures
 * on its own; call these when a night's scenery is taken down.
 */
import type { Material, Object3D, Texture } from 'three';

/** Textures marked `userData.shared` belong to somebody else (the env's noise texture). */
const owned = (t: Texture): boolean => !(t.userData as { shared?: boolean }).shared;

function disposeMaterial(material: Material): void {
  for (const value of Object.values(material as unknown as Record<string, unknown>)) {
    if (value && typeof value === 'object' && (value as Texture).isTexture && owned(value as Texture)) (value as Texture).dispose();
  }
  const uniforms = (material as unknown as { uniforms?: Record<string, { value: unknown }> }).uniforms;
  if (uniforms) {
    for (const u of Object.values(uniforms)) {
      const v = u.value as Texture | null;
      if (v && typeof v === 'object' && v.isTexture && owned(v)) v.dispose();
    }
  }
  material.dispose();
}

/** Dispose every geometry, material and texture under `root`, and detach it from its parent. */
export function disposeObject(root: Object3D): void {
  root.traverse((node) => {
    const mesh = node as Object3D & { geometry?: { dispose(): void }; material?: Material | Material[] };
    mesh.geometry?.dispose();
    const m = mesh.material;
    if (Array.isArray(m)) m.forEach(disposeMaterial);
    else if (m) disposeMaterial(m);
    const light = node as Object3D & { isLight?: boolean; dispose?: () => void };
    if (light.isLight) light.dispose?.();
  });
  root.removeFromParent();
}

/** A bag of clean-up functions, run in reverse order. Handy for per-night scenery. */
export class Disposer {
  private readonly fns: Array<() => void> = [];
  add(fn: () => void): void {
    this.fns.push(fn);
  }
  dispose(): void {
    while (this.fns.length > 0) this.fns.pop()?.();
  }
}
