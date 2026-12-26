/**
 * What the crossing tells the rest of the game. Phase 3 (story, audio, radio)
 * listens here; nothing in the world depends on who is listening.
 */
export interface WorldEvents {
  /** The hull touched something. Never a failure: a jolt, a little speed lost. */
  bump: { severity: number; kind: ObstacleKind; x: number; z: number };
  /** The ferry went into the fog bank (11:58 on the ship's clock). */
  fogEnter: { clock: number };
  fogExit: { clock: number };
  /** The ferry left the jetty it was moored at. */
  depart: { from: 'old' | 'far' };
  /** The ferry came to rest at a jetty. */
  arrive: { at: 'old' | 'far'; smoothness: number; clock: number };
  /** The bell was rung. */
  bell: { x: number; z: number };
}

export type ObstacleKind = 'sandbank' | 'net' | 'log' | 'canoe' | 'jetty' | 'shallows';

type Handler<T> = (payload: T) => void;

export class Emitter<Events extends object> {
  private readonly handlers = new Map<keyof Events, Set<Handler<never>>>();

  /** Listen. Returns a function that stops listening. */
  on<K extends keyof Events>(type: K, fn: Handler<Events[K]>): () => void {
    let set = this.handlers.get(type);
    if (!set) this.handlers.set(type, (set = new Set()));
    set.add(fn as Handler<never>);
    return () => void set.delete(fn as Handler<never>);
  }

  emit<K extends keyof Events>(type: K, payload: Events[K]): void {
    const set = this.handlers.get(type);
    if (!set) return;
    for (const fn of [...set]) (fn as Handler<Events[K]>)(payload);
  }

  clear(): void {
    this.handlers.clear();
  }
}
