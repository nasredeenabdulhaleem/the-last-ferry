/**
 * The rules of the crossing itself, with no drawing in them: how far along the
 * ferry is, what the ship's clock says, when it enters and leaves the fog,
 * what the hull touches, how smooth the ride has been, and when it leaves one
 * jetty and arrives at the other. It announces all of that as events.
 */
import { BOAT, type BoatState } from './boat';
import { env, fogDepthAt } from './env';
import { Emitter, type ObstacleKind, type WorldEvents } from './events';
import { FAR_JETTY, LAGOON_HALF_WIDTH, LOGS, OLD_JETTY, logPosition, sandbankDepth, staticObstacles, type Obstacle } from './layout';
import { CROSSING, FOG_ENTER_DEPTH, FOG_EXIT_DEPTH, autopilot, buildPath, clockMinutes, formatClock, type CrossingPath } from './path';
import { CROSSING_WAYPOINTS } from './layout';
import { applyBump, bumpSeverity, newRide, stepRide, type RideState } from './ride';

export type JettyName = 'old' | 'far';

/** The body the crossing pushes about. The ferry implements it. */
export interface Hull {
  readonly state: BoatState;
  jolt(severity: number, nx: number, nz: number): void;
}

const RETURN_PATH = buildPath([...CROSSING_WAYPOINTS].reverse());
const HULL_CIRCLES = [-3.3, 0, 3.3].map((d) => BOAT.hullCentre + d);
const HULL_RADIUS = 1.35;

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
  private readonly cooldown = new Map<number, number>();
  private wasOnSand = false;
  private shallowsAt = -100;
  private lastRudder = 0;
  private now = 0;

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
  }

  /** A fresh crossing: full marks for smoothness. */
  resetRide(): void {
    Object.assign(this.ride, newRide());
  }

  private measure(state: Readonly<BoatState>): void {
    this.progress = CROSSING.progress(state.x, state.z);
    const toward = this.destination === 'far' ? this.progress : 1 - this.progress;
    this.clock = clockMinutes(toward);
    this.fogDepth = fogDepthAt(state.x, state.z) * Math.min(1, env.bankDensity / 0.012);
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

    // --- touching things: always soft ----------------------------------------
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    const touch = (id: number, o: { kind: ObstacleKind; x: number; z: number; radius: number; hardness: number }): void => {
      for (const d of HULL_CIRCLES) {
        const cx = s.x + fx * d;
        const cz = s.z + fz * d;
        let nx = cx - o.x;
        let nz = cz - o.z;
        const dist = Math.hypot(nx, nz);
        const overlap = HULL_RADIUS + o.radius - dist;
        if (overlap <= 0) continue;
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
        const closing = -(s.vx * nx + s.vz * nz);
        const ready = (this.cooldown.get(id) ?? -100) < time - 1.4;
        if (closing > 0.12 && ready) {
          const severity = bumpSeverity(closing, o.hardness, BOAT.maxSpeed);
          this.cooldown.set(id, time);
          hull.jolt(severity, nx, nz);
          applyBump(this.ride, severity);
          this.events.emit('bump', { severity, kind: o.kind, x: o.x, z: o.z });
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
      touch(o.kind === 'net' ? 5000 + Math.round(o.z / 60) : i, o);
    }
    LOGS.forEach((log, i) => {
      const p = logPosition(log, time);
      if (Math.abs(p.x - s.x) > 12 || Math.abs(p.z - s.z) > 12) return;
      touch(9000 + i, { kind: 'log', x: p.x, z: p.z, radius: 1.5, hardness: 0.45 });
    });

    // Sandbanks drag at the hull. Grounding gently is a bump, once per visit.
    const sand = sandbankDepth(s.x, s.z);
    if (sand > 0.12) {
      const drag = Math.min(1, (sand - 0.12) * 1.6);
      s.speed *= 1 - Math.min(0.9, drag * 0.9 * dt);
      if (!this.wasOnSand && Math.abs(s.speed) > 0.4) {
        const severity = Math.min(0.6, 0.14 + 0.3 * (Math.abs(s.speed) / BOAT.maxSpeed));
        hull.jolt(severity, -fx * Math.sign(s.speed), -fz * Math.sign(s.speed));
        applyBump(this.ride, severity);
        this.events.emit('bump', { severity, kind: 'sandbank', x: s.x, z: s.z });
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
