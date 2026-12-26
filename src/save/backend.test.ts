import { describe, expect, it } from 'vitest';
import { LocalStorageBackend, MemoryBackend, SafeStorage, probeStorage } from './backend';

/** The parts of the browser's Storage that the backend uses. */
function fakeLocalStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, String(v)),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
  } as Storage;
}

describe('storage backends', () => {
  it('LocalStorageBackend passes through and lists keys', () => {
    const ls = fakeLocalStorage();
    const b = new LocalStorageBackend(ls);
    b.setItem('last-ferry:a', '1');
    b.setItem('other', '2');
    expect(b.getItem('last-ferry:a')).toBe('1');
    expect(b.getItem('missing')).toBeNull();
    expect(b.keys().sort()).toEqual(['last-ferry:a', 'other']);
    b.removeItem('other');
    expect(ls.length).toBe(1);
  });

  it('probing wraps a Storage, leaves no test key behind, and reports a working store', () => {
    const ls = fakeLocalStorage();
    const probed = probeStorage(() => ls);
    expect(probed.problem).toBeNull();
    expect(probed.backend).toBeInstanceOf(LocalStorageBackend);
    expect(ls.length).toBe(0);
  });

  it('SafeStorage uses the device while it works and only lists its own keys', () => {
    const backend = new MemoryBackend();
    backend.setItem('not-ours', 'x');
    const s = SafeStorage.over(backend);
    s.set('last-ferry:k', 'v');
    expect(backend.getItem('last-ferry:k')).toBe('v');
    expect(s.keys()).toEqual(['last-ferry:k']);
    s.remove('last-ferry:k');
    expect(s.get('last-ferry:k')).toBeNull();
    expect(s.status.mode).toBe('device');
    expect(s.takeWarning()).toBeNull();
  });

  it('after a failure, removals and writes are remembered in memory and the device is not touched again', () => {
    const backend = new MemoryBackend();
    const s = SafeStorage.over(backend);
    s.set('last-ferry:old', 'on device');
    let fail = false;
    const realSet = backend.setItem.bind(backend);
    let deviceWrites = 0;
    backend.setItem = (k, v) => {
      if (fail) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
      deviceWrites++;
      realSet(k, v);
    };
    fail = true;
    s.set('last-ferry:new', 'in memory');
    fail = false; // even if the device would work again, stay consistent for this session
    s.set('last-ferry:newer', 'in memory too');
    s.remove('last-ferry:old');
    expect(deviceWrites).toBe(0);
    expect(s.get('last-ferry:new')).toBe('in memory');
    expect(s.get('last-ferry:old')).toBeNull();
    expect(s.keys().sort()).toEqual(['last-ferry:new', 'last-ferry:newer']);
    expect(backend.getItem('last-ferry:old')).toBe('on device');
    expect(s.status).toMatchObject({ mode: 'memory', problem: 'quota' });
  });

  it('a listener that throws does not break saving', () => {
    const backend = new MemoryBackend();
    const s = SafeStorage.over(backend);
    s.onStatusChange(() => {
      throw new Error('ui bug');
    });
    backend.setItem = () => {
      throw new Error('nope');
    };
    expect(() => s.set('last-ferry:x', '1')).not.toThrow();
    expect(s.get('last-ferry:x')).toBe('1');
    expect(s.status.problem).toBe('error');
  });
});
