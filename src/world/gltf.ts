/**
 * One GLB loader for people and ledger objects. The models are Draco
 * compressed; the decoder is fetched from `<base>draco/` (public/draco) the
 * first time a model is asked for, and its workers are let go when nothing
 * has been loaded for a while.
 */
import type { Object3D } from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';

let draco: DRACOLoader | null = null;
let loader: GLTFLoader | null = null;
let idle: ReturnType<typeof setTimeout> | null = null;
let busy = 0;

function get(baseUrl: string): GLTFLoader {
  if (!loader || !draco) {
    draco = new DRACOLoader();
    draco.setDecoderPath(`${baseUrl}draco/`);
    draco.setWorkerLimit(2);
    loader = new GLTFLoader().setDRACOLoader(draco);
  }
  return loader;
}

function release(): void {
  if (idle !== null) clearTimeout(idle);
  idle = setTimeout(() => {
    if (busy > 0) return;
    draco?.dispose();
    draco = null;
    loader = null;
  }, 20_000);
}

/** Load a GLB from under the page's base URL, e.g. `models/people/risi.glb`. */
export async function loadGlb(baseUrl: string, path: string): Promise<GLTF> {
  busy++;
  try {
    return await get(baseUrl).loadAsync(`${baseUrl}${path}`);
  } finally {
    busy--;
    release();
  }
}

/** `extras` of a glTF node, as three's loader keeps them. */
export function extrasOf(o: Object3D): Record<string, unknown> {
  return (o.userData ?? {}) as Record<string, unknown>;
}
