// Where saves are kept. The game talks to SafeStorage, which never throws:
// when the device will not store (private window, storage off, full), it
// notices once, switches to memory for the rest of the session, and says so
// through `status`.
import { SAVE_TEXT } from './strings';

/** The few things the save system needs from a store. Methods may throw. */
export interface StorageBackend {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  /** Every key in the store. */
  keys(): string[];
}

/** Every key the game writes starts with this. */
export const NAMESPACE = 'last-ferry:';

/** A store in memory. Used for tests and as the fallback. */
export class MemoryBackend implements StorageBackend {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  keys(): string[] {
    return [...this.map.keys()];
  }
}

/** localStorage (or any object with the same methods). */
export class LocalStorageBackend implements StorageBackend {
  constructor(private readonly storage: Storage) {}
  getItem(key: string): string | null {
    return this.storage.getItem(key);
  }
  setItem(key: string, value: string): void {
    this.storage.setItem(key, value);
  }
  removeItem(key: string): void {
    this.storage.removeItem(key);
  }
  keys(): string[] {
    const out: string[] = [];
    for (let i = 0; i < this.storage.length; i++) {
      const k = this.storage.key(i);
      if (k !== null) out.push(k);
    }
    return out;
  }
}

export type StorageProblem = 'unavailable' | 'blocked' | 'quota' | 'error';

export interface StorageStatus {
  /** 'device': saves stay on the device. 'memory': they last until the tab closes. */
  mode: 'device' | 'memory';
  /** Why the device is not being used; null when it is. */
  problem: StorageProblem | null;
  /** What to tell the player; null when all is well. */
  message: string | null;
}

function classify(e: unknown): StorageProblem {
  const name = typeof e === 'object' && e !== null && 'name' in e ? String((e as { name: unknown }).name) : '';
  const code = typeof e === 'object' && e !== null && 'code' in e ? (e as { code: unknown }).code : undefined;
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014) return 'quota';
  if (name === 'SecurityError' || code === 18) return 'blocked';
  return 'error';
}

function messageFor(problem: StorageProblem | null): string | null {
  if (problem === null) return null;
  return problem === 'quota' ? SAVE_TEXT.storageFull : SAVE_TEXT.storageBlocked;
}

/**
 * Finds out, once, whether the device store can be used: reads it (which may
 * throw in a blocked context) and writes, reads back and removes a test key.
 */
export function probeStorage(get: () => Storage | StorageBackend | null | undefined): {
  backend: StorageBackend | null;
  problem: StorageProblem | null;
} {
  let store: Storage | StorageBackend | null | undefined;
  try {
    store = get();
  } catch (e) {
    const p = classify(e);
    return { backend: null, problem: p === 'error' ? 'blocked' : p === 'quota' ? 'blocked' : p };
  }
  if (!store) return { backend: null, problem: 'unavailable' };
  const backend: StorageBackend = typeof (store as StorageBackend).keys === 'function' ? (store as StorageBackend) : new LocalStorageBackend(store as Storage);
  const key = `${NAMESPACE}probe`;
  try {
    backend.setItem(key, '1');
    const back = backend.getItem(key);
    backend.removeItem(key);
    // A store that takes not even one character is as good as blocked
    // (old Safari private windows report this as a full quota).
    if (back !== '1') return { backend: null, problem: 'blocked' };
  } catch {
    return { backend: null, problem: 'blocked' };
  }
  return { backend, problem: null };
}

/** The browser's localStorage, checked. */
export function openDeviceStorage(): SafeStorage {
  const probed = probeStorage(() => (globalThis as { localStorage?: Storage }).localStorage);
  return new SafeStorage(probed.backend, probed.problem);
}

type Listener = (status: StorageStatus) => void;

/** A store that cannot fail: the device while it works, memory when it does not. */
export class SafeStorage {
  /** Values written after the device stopped working. null marks a removal. */
  private readonly overlay = new Map<string, string | null>();
  private problem: StorageProblem | null;
  private warned = false;
  private readonly listeners = new Set<Listener>();

  constructor(
    private readonly primary: StorageBackend | null,
    problem: StorageProblem | null = null,
  ) {
    this.problem = primary ? problem : (problem ?? 'unavailable');
  }

  /** Wraps a backend after probing it. */
  static over(backend: StorageBackend | null): SafeStorage {
    const probed = probeStorage(() => backend);
    return new SafeStorage(probed.backend, probed.problem);
  }

  get status(): StorageStatus {
    return { mode: this.problem === null ? 'device' : 'memory', problem: this.problem, message: messageFor(this.problem) };
  }

  /**
   * The warning to show the player, the first time this is called after a
   * problem appears; null every other time. Lets the UI warn exactly once.
   */
  takeWarning(): string | null {
    if (this.problem === null || this.warned) return null;
    this.warned = true;
    return messageFor(this.problem);
  }

  /** Calls back when the device stops being usable. Returns a function that stops the calls. */
  onStatusChange(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private degrade(e: unknown): void {
    if (this.problem !== null) return;
    this.problem = classify(e);
    const status = this.status;
    for (const l of [...this.listeners]) {
      try {
        l(status);
      } catch {
        // a listener's mistake must not stop saving
      }
    }
  }

  get(key: string): string | null {
    if (this.overlay.has(key)) return this.overlay.get(key) ?? null;
    if (!this.primary) return null;
    try {
      const v = this.primary.getItem(key);
      return typeof v === 'string' ? v : null;
    } catch (e) {
      this.degrade(e);
      return null;
    }
  }

  set(key: string, value: string): void {
    if (this.problem === null && this.primary) {
      try {
        this.primary.setItem(key, value);
        return;
      } catch (e) {
        this.degrade(e);
      }
    }
    this.overlay.set(key, value);
  }

  remove(key: string): void {
    if (this.problem === null && this.primary) {
      try {
        this.primary.removeItem(key);
        return;
      } catch (e) {
        this.degrade(e);
      }
    }
    this.overlay.set(key, null);
  }

  /** Keys in our namespace. */
  keys(): string[] {
    const out = new Set<string>();
    if (this.primary) {
      try {
        for (const k of this.primary.keys()) if (k.startsWith(NAMESPACE)) out.add(k);
      } catch (e) {
        this.degrade(e);
      }
    }
    for (const [k, v] of this.overlay) {
      if (v === null) out.delete(k);
      else if (k.startsWith(NAMESPACE)) out.add(k);
    }
    return [...out];
  }
}
