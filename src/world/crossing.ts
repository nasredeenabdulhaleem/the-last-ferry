/**
 * The rules of the crossing itself, with no drawing in them: how far along the
 * ferry is, what the ship's clock says, when it enters and leaves the fog,
 * what the hull touches, how smooth the ride has been, and when it leaves one
 * jetty and arrives at the other. It announces all of that as events.
 *
 * It also carries the night's current (see `drift`), which is what makes the
 * wheel matter: every number for that is in rideTuning.ts.
 */
import { BOAT, type BoatState } from './boat';
import { env, fogDepthAt } from './env';
import { Emitter, type ObstacleKind, type WorldEvents } from './events';
import { hazardsForNight, setHazardNight, type NightHazards } from './hazards';
import { FAR_JETTY, LAGOON_HALF_WIDTH, NETS, OLD_JETTY, logPosition, sandbankDepth, staticObstacles, type Obstacle } from './layout';
import { CROSSING, FOG_ENTER_DEPTH, FOG_EXIT_DEPTH, autopilot, buildPath, clockMinutes, formatClock, type CrossingPath } from './path';
import { CROSSING_WAYPOINTS } from './layout';
import { applyBump, bumpSeverity, newRide, stepRide, type RideState } from './ride';
import { RIDE_TUNING as T } from './rideTuning';

export type JettyName = 'old' | 'far';

/** The body the crossing pushes about. The ferry implements it. */
export interface Hull {
  readonly state: BoatState;
  jolt(severity: number, nx: number, nz: number): void;
}

const RETURN_PATH = buildPath([...CROSSING_WAYPOINTS].reverse());
const HULL_CIRCLES = [-3.3, 0, 3.3].map((d) => BOAT.hullCentre + d);
const HULL_RADIUS = 1.35;
const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const smooth01 = (t: number): number => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

export class Crossing {
  readonly events = new Emitter<WorldEvents>();
  readonly ride: RideState = newRide();
  /** 0 at the Old Jetty, 1 at the Far Shore. */
  progress = 0;
  /** Minutes after 11:40 pm on the ship's clock. */
  clock = 0;
  /** 0..1 how deep in the fog bank. */
  fogDepth = 0;
  inFog = false;
  mooredAt: JettyName | null = 'old';
  /** Where the ferry is bound. */
  destination: JettyName = 'far';
  /** Story mode: the ferry steers itself along the safe line. */
  storyMode = false;

  private readonly obstacles: Obstacle[] = staticObstacles();
  /** For each obstacle that is part of a net: which net line. One net is one bump, however long it is. */
  private readonly netOf: number[] = this.obstacles.map((o) => {
    if (o.kind !== 'net') return -1;
    let best = 0;
    let bestD = Infinity;
    NETS.forEach((n, i) => {
      const dx = n.to[0] - n.from[0];
      const dz = n.to[1] - n.from[1];
      const t = Math.max(0, Math.min(1, ((o.x - n.from[0]) * dx + (o.z - n.from[1]) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(o.x - n.from[0] - dx * t, o.z - n.from[1] - dz * t);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  });
  private readonly cooldown = new Map<number, number>();
  private wasOnSand = false;
  private shallowsAt = -100;
  private lastRudder = 0;
  private now = 0;
  /** Tonight's hazards and current (hazards.ts). */
  private hazards: NightHazards = hazardsForNight(1);
  /** Threats already touched on this crossing: the current lets go of them. */
  private readonly spent = new Set<number>();
  /** World time before which nothing can bump her (just after the story placed the boat). */
  private graceUntil = -100;

  /** Which night it is: decides where the logs lie and how the current sets (1..12). */
  get night(): number {
    return this.hazards.night;
  }
  setNight(night: number): void {
    if (night === this.hazards.night) return;
    this.hazards = setHazardNight(night);
    this.spent.clear();
    this.cooldown.clear();
  }

  /** The signed sideways distance (metres to port of the outbound line) the current is carrying her toward. For tools. */
  setTarget(state: Readonly<BoatState>): number {
    return this.hazards.setAt(CROSSING.project(state.x, state.z).s, this.spent);
  }

  get clockText(): string {
    return formatClock(this.clock);
  }

  get path(): CrossingPath {
    return this.destination === 'far' ? CROSSING : RETURN_PATH;
  }

  /** What story mode wants the wheel and engine to do right now. */
  pilot(state: Readonly<BoatState>): { steer: number; throttleTarget: number } {
    return autopilot(this.path, state, BOAT.maxSpeed);
  }

  /** Call after the boat has been put somewhere by hand (scenes, teleports). No events fire. */
  sync(state: Readonly<BoatState>): void {
    this.measure(state);
    this.inFog = this.fogDepth >= FOG_ENTER_DEPTH;
    const near = (m: { x: number; z: number }): boolean => Math.hypot(state.x - m.x, state.z - m.z) < 9;
    this.mooredAt = Math.abs(state.speed) < 0.3 ? (near(OLD_JETTY) ? 'old' : near(FAR_JETTY) ? 'far' : null) : null;
    if (this.mooredAt) this.destination = this.mooredAt === 'old' ? 'far' : 'old';
    this.wasOnSand = sandbankDepth(state.x, state.z) > 0.12;
    this.lastRudder = state.rudder;
    this.cooldown.clear();
    // The picture has cut: give her a moment before anything can touch the hull.
    this.graceUntil = this.now + T.graceAfterCut;
  }

  /** A fresh crossing: full marks for smoothness. */
  resetRide(): void {
    Object.assign(this.ride, newRide());
    this.spent.clear();
  }

  private measure(state: Readonly<BoatState>): void {
    this.progress = CROSSING.progress(state.x, state.z);
    const toward = this.destination === 'far' ? this.progress : 1 - this.progress;
    this.clock = clockMinutes(toward);
    this.fogDepth = fogDepthAt(state.x, state.z) * Math.min(1, env.bankDensity / 0.012);
  }

  /** She touched something: the current lets go of the hazard it was carrying her to. */
  private spend(state: Readonly<BoatState>): void {
    const at = CROSSING.project(state.x, state.z).s;
    this.hazards.threats.forEach((t, i) => {
      if (Math.abs(t.s - at) < 60) this.spent.add(i);
    });
  }

  /**
   * The current. The channel swings her bow along itself, so a hands-off
   * ferry follows the crossing; and it sets her sideways toward tonight's
   * hazards. Both work per metre sailed, never per second, and both are weak
   * beside the rudder. Story mode and the jetties are spared.
   */
  private drift(dt: number, s: BoatState): void {
    if (this.storyMode || this.mooredAt !== null) return;
    const moved = Math.abs(s.speed) * dt;
    if (moved <= 0) return;
    const at = CROSSING.project(s.x, s.z);
    const q = T.quietNearJetty;
    const fade = smooth01((at.s - q * 0.5) / (q * 0.5)) * smooth01((CROSSING.length - at.s - q * 0.5) / (q * 0.5));
    if (fade <= 0) return;
    const h = CROSSING.headingAt(at.s);
    const inFog = this.fogDepth > T.quietInFog;
    const target = inFog ? 0 : this.hazards.setAt(at.s, this.spent);
    const pull = Math.abs(target) > 0.5 ? 1 : 0.5;
    const cap = this.hazards.set * (1 + T.windSet * Math.max(0, env.wind - 0.3)) * pull;
    const want = Math.max(-cap, Math.min(cap, (target - at.lateral) * T.setGain));
    // Her bow is swung along the channel, leaning a little the way the current is setting.
    const lean = Math.asin(Math.max(-0.3, Math.min(0.3, want * T.setLean)));
    const err = wrapAngle((this.destination === 'far' ? h + lean : h + Math.PI - lean) - s.heading);
    if (Math.abs(err) < 1.3) {
      const turnCap = T.channelHoldMax * moved * fade;
      s.heading += Math.max(-turnCap, Math.min(turnCap, err * T.channelHold * moved * fade));
    }
    const slide = want * (1 - T.setLean) * moved * fade;
    s.x += Math.cos(h) * slide;
    s.z -= Math.sin(h) * slide;
  }

  update(dt: number, hull: Hull, time: number): void {
    const s = hull.state;
    this.now = time;
    this.measure(s);
    env.fogDepth = this.fogDepth;
    if (dt <= 0) return;

    // --- the fog ---------------------------------------------------------
    if (!this.inFog && this.fogDepth >= FOG_ENTER_DEPTH) {
      this.inFog = true;
      this.events.emit('fogEnter', { clock: this.clock });
    } else if (this.inFog && this.fogDepth < FOG_EXIT_DEPTH) {
      this.inFog = false;
      this.events.emit('fogExit', { clock: this.clock });
    }

    // --- the current -------------------------------------------------------------
    this.drift(dt, s);

    // --- touching things: always soft ----------------------------------------
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    const grace = time < this.graceUntil;
    const feel = (severity: number, kind: ObstacleKind, x: number, z: number, nx: number, nz: number): void => {
      hull.jolt(severity, nx, nz);
      applyBump(this.ride, severity);
      this.spend(s);
      this.events.emit('bump', { severity, kind, x, z });
    };
    const touch = (id: number, o: { kind: ObstacleKind; x: number; z: number; radius: number; hardness: number }): void => {
      for (const d of HULL_CIRCLES) {
        const cx = s.x + fx * d;
        const cz = s.z + fz * d;
        let nx = cx - o.x;
        let nz = cz - o.z;
        const dist = Math.hypot(nx, nz);
        const overlap = HULL_RADIUS + o.radius - dist;
        if (overlap <= 0) continue;
        const ready = (this.cooldown.get(id) ?? -100) < time - T.rebumpSeconds;
        // A net gives once she is in it: she rides over the floats rather than being walked along the line.
        if (o.kind === 'net' && o.hardness < 0.5 && !ready) return;
        if (dist > 1e-4) {
          nx /= dist;
          nz /= dist;
        } else {
          nx = -fx;
          nz = -fz;
        }
        // Ease the hull out of the overlap; nets give, posts do not.
        const push = Math.min(overlap, 0.6) * (0.25 + 0.75 * o.hardness);
        s.x += nx * push;
        s.z += nz * push;
        // Met bow-on she would sit there pushing: let her shoulder past on the side she is already on.
        const headOn = -(nx * fx + nz * fz);
        if (headOn > 0.8) {
          const side = nx * fz - nz * fx >= 0 ? 1 : -1;
          nx += fz * side * 0.7;
          nz += -fx * side * 0.7;
          const l = Math.hypot(nx, nz) || 1;
          nx /= l;
          nz /= l;
          s.x += fz * side * 0.5 * dt;
          s.z += -fx * side * 0.5 * dt;
        }
        const closing = -(s.vx * nx + s.vz * nz);
        if (closing > 0.25 && ready && !grace) {
          this.cooldown.set(id, time);
          if (o.kind === 'jetty') {
            // Coming alongside is not a mishap: the fenders take it.
            const severity = Math.min(0.08, bumpSeverity(closing, o.hardness, BOAT.maxSpeed));
            hull.jolt(severity, nx, nz);
            this.events.emit('bump', { severity, kind: o.kind, x: o.x, z: o.z });
          } else {
            feel(Math.max(T.bumpMin, bumpSeverity(closing, o.hardness, BOAT.maxSpeed)), o.kind, o.x, o.z, nx, nz);
          }
        } else if (closing > 0) {
          // Leaning on it: slide along rather than through.
          s.vx += nx * closing * 0.6;
          s.vz += nz * closing * 0.6;
        }
        return;
      }
    };
    for (let i = 0; i < this.obstacles.length; i++) {
      const o = this.obstacles[i] as Obstacle;
      if (Math.abs(o.x - s.x) > 12 || Math.abs(o.z - s.z) > 12) continue;
      // Nets share one cooldown per line so a net is one bump, not a dozen.
      touch(o.kind === 'net' ? 5000 + (this.netOf[i] ?? 0) : i, o);
    }
    this.hazards.logs.forEach((log, i) => {
      const p = logPosition(log, time);
      if (Math.abs(p.x - s.x) > 12 || Math.abs(p.z - s.z) > 12) return;
      touch(9000 + i, { kind: 'log', x: p.x, z: p.z, radius: 1.5, hardness: 0.45 });
    });

    // Sandbanks drag at the hull. Grounding gently is a bump, once per visit.
    const sand = sandbankDepth(s.x, s.z);
    if (sand > 0.12) {
      const drag = Math.min(1, (sand - 0.12) * 1.6);
      s.speed *= 1 - Math.min(0.9, drag * 0.9 * dt);
      if (!this.wasOnSand && Math.abs(s.speed) > 0.4 && !grace) {
        const severity = Math.min(0.6, Math.max(T.bumpMin, 0.14 + 0.3 * (Math.abs(s.speed) / BOAT.maxSpeed)));
        feel(severity, 'sandbank', s.x, s.z, -fx * Math.sign(s.speed), -fz * Math.sign(s.speed));
      }
      this.wasOnSand = true;
    } else if (sand < 0.05) {
      this.wasOnSand = false;
    }

    // The lagoon's edges: the bottom shelves and eases the ferry back. No wall.
    const over = Math.abs(s.x) - LAGOON_HALF_WIDTH;
    if (over > 0) {
      const side = Math.sign(s.x);
      s.x -= side * Math.min(over, 30) * 0.6 * dt;
      s.vx -= side * Math.min(1.5, over * 0.08) * dt * 3;
      s.speed *= 1 - Math.min(0.5, over * 0.02) * dt;
      if (time - this.shallowsAt > 8 && over > 4) {
        this.shallowsAt = time;
        applyBump(this.ride, 0.12);
        hull.jolt(0.12, -side, 0);
        this.events.emit('bump', { severity: 0.12, kind: 'shallows', x: s.x, z: s.z });
      }
    }
    // The shores behind each jetty.
    const zMin = OLD_JETTY.z - 5.5;
    const zMax = FAR_JETTY.z + 5.5;
    if (s.z < zMin) {
      s.z += (zMin - s.z) * Math.min(1, 4 * dt);
      if (s.vz < 0) s.vz *= 1 - Math.min(1, 3 * dt);
      if (s.speed * fz < 0) s.speed *= 1 - Math.min(1, 2.5 * dt);
    } else if (s.z > zMax) {
      s.z += (zMax - s.z) * Math.min(1, 4 * dt);
      if (s.vz > 0) s.vz *= 1 - Math.min(1, 3 * dt);
      if (s.speed * fz > 0) s.speed *= 1 - Math.min(1, 2.5 * dt);
    }

    // --- the ride ----------------------------------------------------------------
    const rudderRate = (s.rudder - this.lastRudder) / dt;
    this.lastRudder = s.rudder;
    if (this.mooredAt === null) {
      stepRide(this.ride, dt, {
        rudder: s.rudder,
        rudderRate,
        speed: Math.abs(s.speed) / BOAT.maxSpeed,
        waveScale: env.waveScale,
      });
    }
    // Story mode: the ride stays smooth whatever the wheel or the hull did (ports.ts: setAutopilot).
    if (this.storyMode) {
      this.ride.smoothness = 1;
      this.ride.work = 0;
    }

    // --- leaving and arriving -------------------------------------------------------
    const dOld = Math.hypot(s.x - OLD_JETTY.x, s.z - OLD_JETTY.z);
    const dFar = Math.hypot(s.x - FAR_JETTY.x, s.z - FAR_JETTY.z);
    if (this.mooredAt !== null) {
      const d = this.mooredAt === 'old' ? dOld : dFar;
      if (d > 11) {
        const from = this.mooredAt;
        this.mooredAt = null;
        this.destination = from === 'old' ? 'far' : 'old';
        this.resetRide();
        this.events.emit('depart', { from });
      }
    } else if (Math.abs(s.speed) < 0.55) {
      const at: JettyName | null = dFar < 6.5 ? 'far' : dOld < 6.5 ? 'old' : null;
      if (at && at === this.destination) {
        this.mooredAt = at;
        this.events.emit('arrive', { at, smoothness: this.ride.smoothness, clock: this.clock });
      }
    }
    void this.now;
  }
}
