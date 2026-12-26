/**
 * What stands in the ferry's way on a given night, and where the current
 * sets her. Plain numbers, no drawing.
 *
 * The lagoon's fixed things (sandbanks, nets on poles, canoes at anchor: see
 * layout.ts) lie beside the channel every night. What differs night by night,
 * from a seed that is the night's number:
 *   - which of them the current carries a hands-off ferry toward,
 *   - where the drifting logs lie (some right beside the channel),
 *   - how hard the current sets.
 * Later nights have more of all three (src/world/rideTuning.ts).
 *
 * All distances along the line are measured on the outbound crossing
 * (CROSSING): `s` in metres from the Old Jetty, `lateral` in metres to port.
 */
import { fogDepthAt } from './env';
import type { ObstacleKind } from './events';
import { CANOES, LOGS, NETS, SANDBANKS, logPosition, type LogDrift } from './layout';
import { CROSSING, FOG_PROGRESS } from './path';
import { RIDE_TUNING, nightTuning } from './rideTuning';

/** Half the hull's beam, as the crossing's touch test sees it. */
const HULL = 1.35;

export interface Threat {
  kind: ObstacleKind;
  /** Where along the line it lies. */
  s: number;
  /** +1 = to port of the line, -1 = to starboard. */
  side: 1 | -1;
  /** Signed lateral of its side nearest the line. */
  edge: number;
  /** Signed lateral the current carries the hull's middle to. */
  target: number;
  /** Index into the night's logs, for a log. */
  log?: number;
}

export interface NightHazards {
  readonly night: number;
  /** Sideways metres per metre sailed the current can carry her. */
  readonly set: number;
  /** The hazards the current sets toward tonight, in order along the line. */
  readonly threats: readonly Threat[];
  /** Tonight's logs (always as many as layout.ts LOGS, so the picture can reuse its meshes). */
  readonly logs: readonly LogDrift[];
  /** Signed lateral the current is carrying her toward at `s`. `spent` = indices of threats already touched. */
  setAt(s: number, spent?: ReadonlySet<number>): number;
}

/** A small seeded generator: the same night always gives the same water. */
export function seededRandom(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (t: number): number => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/** Point at `s` along the line, `lateral` metres to port of it. */
export function offLine(s: number, lateral: number): { x: number; z: number } {
  const p = CROSSING.pointAt(s);
  const h = CROSSING.headingAt(s);
  return { x: p.x + Math.cos(h) * lateral, z: p.z - Math.sin(h) * lateral };
}

const usable = (s: number): boolean => {
  const q = RIDE_TUNING.quietNearJetty + 20;
  if (s < q || s > CROSSING.length - q - 40) return false;
  const p = CROSSING.pointAt(s);
  return fogDepthAt(p.x, p.z) < 0.03;
};

let fixedCache: Threat[] | null = null;

/** The fixed hazards that lie close enough to the channel, outside the fog bank, for the current to use. */
export function fixedThreats(): Threat[] {
  if (fixedCache) return fixedCache.map((t) => ({ ...t }));
  const out: Threat[] = [];
  const reach = RIDE_TUNING.reachPastEdge;
  const add = (kind: ObstacleKind, s: number, edge: number, past: number): void => {
    if (!usable(s) || Math.abs(edge) > RIDE_TUNING.nearChannel || Math.abs(edge) < 4) return;
    const side: 1 | -1 = edge >= 0 ? 1 : -1;
    out.push({ kind, s, side, edge, target: edge + side * (past - HULL) });
  };
  for (const c of CANOES) {
    const { s, lateral } = CROSSING.project(c.x, c.z);
    add('canoe', s, lateral - Math.sign(lateral) * 2.1, reach.canoe);
  }
  for (const n of NETS) {
    const a = CROSSING.project(n.from[0], n.from[1]);
    const b = CROSSING.project(n.to[0], n.to[1]);
    const near = Math.abs(a.lateral) <= Math.abs(b.lateral) ? a : b;
    add('net', near.s, near.lateral, reach.net);
  }
  for (const bank of SANDBANKS) {
    const c = CROSSING.project(bank.x, bank.z);
    const side = Math.sign(c.lateral) || 1;
    // Walk out from the line until the hull would feel the sand (the same 0.12 the crossing uses).
    let edge = Number.NaN;
    for (let d = 0; d <= Math.abs(c.lateral); d += 0.5) {
      const p = offLine(c.s, side * d);
      const dx = (p.x - bank.x) / bank.rx;
      const dz = (p.z - bank.z) / bank.rz;
      if (1 - dx * dx - dz * dz > 0.12) {
        edge = side * d;
        break;
      }
    }
    if (Number.isFinite(edge)) add('sandbank', c.s, edge, reach.sandbank + HULL);
  }
  out.sort((p, q) => p.s - q.s);
  fixedCache = out;
  return out.map((t) => ({ ...t }));
}

function build(night: number): NightHazards {
  const tune = nightTuning(night);
  const rnd = seededRandom(night * 7919 + 101);
  const spacing = tune.spacing;
  const fall = RIDE_TUNING.setFall;
  /** Metres before a threat over which the current builds: long enough that the set can get her there. */
  const riseOf = (t: Threat): number => Math.max(Math.min(RIDE_TUNING.setRise, spacing * 0.75), (1.7 * Math.abs(t.target)) / tune.set);
  const fogStart = FOG_PROGRESS.enter * CROSSING.length;

  const chosen: Threat[] = [];
  const fixed = fixedThreats();
  const used = new Set<Threat>();
  const logs: LogDrift[] = [];
  const drift = (): { period: number; phase: number; spin: number } => ({ period: 200 + rnd() * 140, phase: rnd() * Math.PI * 2, spin: rnd() * Math.PI });
  const wantLogs = Math.min(tune.logs, LOGS.length);
  const [offMin, offMax] = RIDE_TUNING.logOffset;

  // Walk the line, laying a hazard every `spacing` or so: a fixed thing if one is near, else one of tonight's logs.
  // Before the fog first (that is where the crossing is sailed and talked through), then after it.
  const fogEnd = FOG_PROGRESS.exit * CROSSING.length;
  const lay = (from: number, to: number): void => {
    let s = from + rnd() * spacing * 0.8;
    while (chosen.length < tune.threats && s < to) {
      const left = tune.threats - chosen.length;
      const logsLeft = wantLogs - logs.length;
      // Can the current carry her from the last hazard to one at `target` here? (If not, a hands-off ferry would sail clear of it.)
      const prev = chosen[chosen.length - 1];
      const reachable = (target: number, at: number): boolean =>
        !prev || at - prev.s > 400 || Math.abs(target - prev.target) <= tune.set * (at - prev.s) * 0.6;
      let side: 1 | -1 = rnd() < 0.5 ? 1 : -1;
      if (prev && !reachable(side * offMax, s)) side = prev.side;
      // A log never lies opposite a fixed thing: there is always a clear side to pass on.
      const fits = (at: number): boolean => usable(at) && at < to && !fixed.some((t) => Math.abs(t.s - at) < (t.side === side ? 28 : 42));
      const wantsLog = logsLeft > 0 && rnd() < logsLeft / left;
      if (wantsLog) {
        // Slide along to the first stretch of open water.
        for (let k = 0; k < 8 && !fits(s); k++) s += 12;
      }
      const logFits = logsLeft > 0 && fits(s);
      const near = fixed.filter((t) => !used.has(t) && Math.abs(t.s - s) < spacing * 0.35 && usable(t.s) && reachable(t.target, t.s)).sort((p, q) => Math.abs(p.s - s) - Math.abs(q.s - s))[0];
      let placed = false;
      if (near && !(wantsLog && logFits)) {
        placed = true;
        used.add(near);
        chosen.push(near);
        s = near.s;
      } else if (logFits) {
        placed = true;
        const lateral = side * (offMin + rnd() * (offMax - offMin));
        const p = offLine(s, lateral);
        const edge = lateral - side * 1.5;
        chosen.push({ kind: 'log', s, side, edge, target: edge + side * (RIDE_TUNING.reachPastEdge.log - HULL), log: logs.length });
        logs.push({ x: p.x, z: p.z, swing: 1, ...drift() });
      }
      s += placed ? spacing * (1 + 0.3 * rnd()) : 20;
    }
  };
  lay(RIDE_TUNING.quietNearJetty + 50, fogStart - 20);
  lay(fogEnd + 30, CROSSING.length - RIDE_TUNING.quietNearJetty - 60);

  // The rest of the logs are scenery, well clear of the channel.
  while (logs.length < LOGS.length) {
    let s = 400;
    let lateral = 40;
    for (let tries = 0; tries < 20; tries++) {
      s = 180 + rnd() * (CROSSING.length - 420);
      lateral = (rnd() < 0.5 ? 1 : -1) * (30 + rnd() * 30);
      const p = offLine(s, lateral);
      const clearOfNets = NETS.every((n) => Math.hypot((n.from[0] + n.to[0]) / 2 - p.x, (n.from[1] + n.to[1]) / 2 - p.z) > 60);
      if (clearOfNets) break;
    }
    const p = offLine(s, lateral);
    logs.push({ x: p.x, z: p.z, swing: 6 + rnd() * 8, ...drift() });
  }
  chosen.sort((p, q) => p.s - q.s);

  const weight = (t: Threat, s: number): number => {
    const u = s - t.s;
    const rise = riseOf(t);
    if (u <= -rise || u >= fall) return 0;
    if (u < -8) return smooth((u + rise) / (rise - 8));
    if (u <= 8) return 1;
    return 1 - smooth((u - 8) / (fall - 8));
  };

  return {
    night,
    set: tune.set,
    threats: chosen,
    logs,
    setAt(s, spent) {
      let best = 0;
      let bestW = 0;
      for (let i = 0; i < chosen.length; i++) {
        if (spent?.has(i)) continue;
        const t = chosen[i] as Threat;
        const w = weight(t, s);
        if (w > bestW) {
          bestW = w;
          best = t.target * w;
        }
      }
      return best;
    },
  };
}

const cache = new Map<number, NightHazards>();

/** The hazards of a night. The same night always gives the same answer. */
export function hazardsForNight(night: number): NightHazards {
  const n = Math.max(1, Math.round(Number.isFinite(night) ? night : 1));
  let h = cache.get(n);
  if (!h) cache.set(n, (h = build(n)));
  return h;
}

let current: NightHazards | null = null;

/** The night the world is showing now. The crossing sets it; the picture (props.ts) reads the logs from it. */
export function setHazardNight(night: number): NightHazards {
  current = hazardsForNight(night);
  return current;
}

export function currentHazards(): NightHazards {
  return current ?? (current = hazardsForNight(1));
}

/** Where tonight's log `i` is at world time `t`. */
export function nightLogPosition(i: number, t: number): { x: number; z: number; heading: number } {
  const logs = currentHazards().logs;
  return logPosition((logs[i] ?? LOGS[i % LOGS.length]) as LogDrift, t);
}

/** For tests and tools: forget what was worked out (after changing the tuning at run time). */
export function resetHazards(): void {
  cache.clear();
  fixedCache = null;
  current = null;
}
