// The jump. No graphics, no clock, no randomness: the same moves always give
// the same result, which is what lets a server check a score later.
import { moverAt, type Box, type City } from './city';

export const TICK = 1 / 120;
export const START_Y = 820;
const G = 9.81;
const V_SPREAD = 55;    // ~200 km/h, belly to earth
const V_DIVE = 78;      // ~280 km/h, head first
const OPEN_TIME = 0.35; // parachutes really take seconds; this is the one big cheat
const V_CANOPY = 6;
const BODY = 0.6;
const NEAR = 5;
const CELL = 42;

export type Phase = 'falling' | 'opening' | 'open' | 'crashed';
/** 1 spin left, 2 spin right, 3 front flip, 4 back flip. */
export type Trick = 0 | 1 | 2 | 3 | 4;
/** Seconds spent going over once, out of the door. Tricks can begin after it. */
const TUMBLE = 2.1;
export interface Input { sx: number; sz: number; dive: boolean; trick?: Trick }
export const TRICKS = [{ name: '', time: 0, worth: 0 }, { name: 'Spin', time: 0.7, worth: 10 }, { name: 'Spin', time: 0.7, worth: 10 }, { name: 'Front flip', time: 0.95, worth: 16 }, { name: 'Back flip', time: 0.95, worth: 20 }];
export const RINGS_AT = [2.5, 5, 8]; // the landing target, in metres from the middle
export const TARGET_MAX = 36;  // open higher than this and the target does not count
export interface Recording { moves: [tick: number, sx: number, sz: number, dive: 0 | 1, trick: Trick][]; pull: [tick: number, frac: number] | null }
export type SimEvent = { type: 'coin'; index: number } | { type: 'near' } | { type: 'pull' } | { type: 'trick'; name: string; combo: number; gain: number; close: boolean } | { type: 'land'; ring: number } | { type: 'open' } | { type: 'crash' };

const q = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 127);

export class Sim {
  x = 0; y = START_Y; z = -4;
  vx = 0; vy = 0; vz = 5;
  t = 0; tick = 0;
  phase: Phase = 'falling';
  height: number | null = null;  // metres left when the canopy was fully open
  onRoof = false;
  skim = 0; nearCount = 0; coins = 0;
  style = 0; combo = 0;
  trick: Trick = 0; trickT = 0;  // the trick being done, and for how long
  landed = false; landT = 0; ring = 0;      // 3 bullseye, 2 and 1 the outer rings, 0 missed
  closest = Infinity;            // distance to the nearest wall right now
  taken: boolean[];
  events: SimEvent[] = [];
  rec: Recording = { moves: [], pull: null };
  private openT = 0; private openV = 0; private wasNear = false; private lastTrick: Trick = 0; private comboEnds = 0; private nearBefore = 0;
  private grid = new Map<number, Box[]>();

  constructor(readonly city: City) {
    this.taken = city.coins.map(() => false);
    for (const b of city.boxes) {
      const m = NEAR + BODY;
      for (let i = Math.floor((b.x - b.hx - m) / CELL); i <= Math.floor((b.x + b.hx + m) / CELL); i++)
        for (let j = Math.floor((b.z - b.hz - m) / CELL); j <= Math.floor((b.z + b.hz + m) / CELL); j++) {
          const k = i * 4096 + j;
          const cell = this.grid.get(k);
          if (cell) cell.push(b); else this.grid.set(k, [b]);
        }
    }
  }

  /** pullFrac: how far through this tick (0..1) the player pulled. */
  step(input: Input, pullFrac: number | null = null) {
    if (this.phase === 'crashed') return;
    const sx = q(input.sx), sz = q(input.sz), dive = input.dive ? 1 : 0, trick = input.trick ?? 0;
    const last = this.rec.moves[this.rec.moves.length - 1];
    if (!last || last[1] !== sx || last[2] !== sz || last[3] !== dive || last[4] !== trick) this.rec.moves.push([this.tick, sx, sz, dive, trick]);
    if (trick && !this.trick && this.phase === 'falling' && this.t > TUMBLE) { this.trick = trick; this.trickT = 0; this.nearBefore = this.nearCount; }

    if (pullFrac !== null && this.phase === 'falling') {
      const f = Math.max(0, Math.min(1, pullFrac));
      this.advance(TICK * f, sx / 127, sz / 127, dive === 1);
      if ((this.phase as Phase) === 'falling') {
        this.rec.pull = [this.tick, f];
        this.phase = 'opening'; this.trick = 0; this.openT = 0; this.openV = this.vy;
        this.events.push({ type: 'pull' });
      }
      this.advance(TICK * (1 - f), sx / 127, sz / 127, false);
    } else this.advance(TICK, sx / 127, sz / 127, dive === 1);
    this.tick++;
  }

  private advance(dt: number, sx: number, sz: number, dive: boolean) {
    if (dt <= 0 || this.phase === 'crashed') return;
    if (this.phase === 'opening') {
      // Split exactly where the canopy finishes opening, so height is not rounded to a tick.
      const left = OPEN_TIME - this.openT;
      const d = Math.min(dt, left);
      const a = (-V_CANOPY - this.openV) / OPEN_TIME;
      this.y += this.vy * d + 0.5 * a * d * d;
      this.vy += a * d; this.openT += d;
      this.move(d, sx * 8, sz * 8, 3);
      this.collide();
      if ((this.phase as Phase) === 'crashed') return;
      if (dt >= left) {
        this.phase = 'open'; this.height = this.y;
        const roof = this.surfaceBelow();
        this.onRoof = roof > 0.5 && (this.city.ground?.strict || this.y - roof < 40); // higher up, you'd still glide to a street
        this.events.push({ type: 'open' });
        this.advance(dt - d, sx, sz, false);
      }
      return;
    }
    if (this.phase === 'open') {
      this.vy = -V_CANOPY;
      const floor = this.surfaceBelow() + 1;
      this.y = Math.max(floor, this.y + this.vy * dt);
      if (this.y > floor) this.glide(dt, sx * 8, sz * 8); else if (!this.landed) this.touchDown(floor);
      return;
    }
    const vt = dive ? V_DIVE : V_SPREAD;
    const ratio = this.vy / vt;
    // Coming out of a dive is a firm push, not a wall.
    this.vy += Math.min(25, -G + G * ratio * ratio) * dt;
    this.y += this.vy * dt;
    const grip = Math.min(1, 0.35 + -this.vy / 45); // little air to push on at first
    const reach = (dive ? 17 : 25) * (this.trick ? 0.5 : 1), wind = this.wind(); // hard to steer upside down
    this.move(dt, sx * reach + (wind?.x ?? 0), sz * reach + (wind?.z ?? 0), 1.9 * grip);
    this.collide();
    if (this.phase === 'falling') { this.pickUp(); this.spin(dt); }
  }

  /** The layer of wind you are in, if any. */
  wind() { for (const w of this.city.winds) if (this.y <= w.top && this.y > w.bottom) return w; return null; }

  private spin(dt: number) {
    if (!this.trick) { if (this.combo && this.t > this.comboEnds) this.combo = this.lastTrick = 0; return; }
    this.trickT += dt; const k = TRICKS[this.trick]; if (this.trickT < k.time) return;
    this.combo++; const close = this.nearCount > this.nearBefore, gain = Math.round(k.worth * Math.min(this.combo, 5) * (this.trick === this.lastTrick ? 0.5 : 1) * (close ? 2 : 1));
    this.style += gain; this.lastTrick = this.trick; this.comboEnds = this.t + 2; this.trick = 0; this.events.push({ type: 'trick', name: k.name, combo: this.combo, gain, close });
  }

  private touchDown(floor: number) {
    this.landed = true; this.landT = this.t;
    if (floor < 1.5 && !this.onRoof && this.height! <= TARGET_MAX) { const p = moverAt(this.city.target, this.t), dx = this.x - p.x, dz = this.z - p.z, d = Math.sqrt(dx * dx + dz * dz); this.ring = d < RINGS_AT[0] ? 3 : d < RINGS_AT[1] ? 2 : d < RINGS_AT[2] ? 1 : 0; }
    this.events.push({ type: 'land', ring: this.ring });
  }

  private move(dt: number, tx: number, tz: number, k: number) {
    this.vx += (tx - this.vx) * k * dt;
    this.vz += (tz - this.vz) * k * dt;
    this.x += this.vx * dt; this.z += this.vz * dt; this.t += dt;
  }

  /** Under the parachute you slide along walls instead of through them. */
  private glide(dt: number, tx: number, tz: number) {
    const { x, z } = this, inside = (px: number, pz: number) => this.near().some(b => Math.abs(px - b.x) < b.hx + 1.2 && Math.abs(pz - b.z) < b.hz + 1.2 && this.y < b.y + b.hy && this.y > b.y - b.hy - 2), was = inside(x, z);
    this.move(dt, tx, tz, 2);
    if (!was && inside(this.x, this.z)) { if (!inside(this.x, z)) { this.z = z; this.vz = 0; } else if (!inside(x, this.z)) { this.x = x; this.vx = 0; } else { this.x = x; this.z = z; this.vx = this.vz = 0; } }
    const held = this.city.ground?.hold(this.x, this.y, this.z, dt); if (held) { if (held.x !== this.x) { this.x = held.x; this.vx = 0; } if (held.z !== this.z) { this.z = held.z; this.vz = 0; } }
  }

  private near() { return this.grid.get(Math.floor(this.x / CELL) * 4096 + Math.floor(this.z / CELL)) ?? []; }

  private collide() {
    if (this.y <= BODY) { this.y = BODY; return this.crash(); }
    let best = Infinity;
    const test = (bx: number, by: number, bz: number, hx: number, hy: number, hz: number) => {
      const dx = Math.max(0, Math.abs(this.x - bx) - hx);
      const dy = Math.max(0, Math.abs(this.y - by) - hy);
      const dz = Math.max(0, Math.abs(this.z - bz) - hz);
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < best) best = d;
    };
    for (const b of this.near()) test(b.x, b.y, b.z, b.hx, b.hy, b.hz);
    for (const h of this.city.helis) {
      const p = moverAt(h, this.t);
      test(p.x, p.y, p.z, h.axis === 'x' ? 5.5 : 1.8, 1.8, h.axis === 'z' ? 5.5 : 1.8);
    }
    for (const m of this.city.sliders) {
      if (Math.abs(this.y - m.y) > 30) continue;
      const p = moverAt(m, this.t); test(p.x, p.y, p.z, m.hx, m.hy, m.hz);
    }
    if (this.city.ground) best = Math.min(best, this.city.ground.room(this.x, this.y, this.z));
    this.closest = best;
    if (best < BODY) return this.crash();
    const isNear = best < NEAR && this.phase === 'falling';
    if (isNear) {
      this.skim += (1 - (best - BODY) / (NEAR - BODY)) * TICK * 400;
      if (!this.wasNear) { this.nearCount++; this.events.push({ type: 'near' }); }
    }
    this.wasNear = best < NEAR + 1.5 && (this.wasNear || isNear);
  }

  private pickUp() {
    const c = this.city.coins;
    for (let i = 0; i < c.length; i++) {
      if (this.taken[i]) continue;
      const p = c[i];
      if (Math.abs(this.y - p.y) < 3 && Math.abs(this.x - p.x) < 4 && Math.abs(this.z - p.z) < 4) {
        this.taken[i] = true; this.coins++; this.events.push({ type: 'coin', index: i });
      }
    }
  }

  surfaceBelow() {
    let top = this.city.ground?.under(this.x, this.y, this.z) ?? 0;
    for (const b of this.near())
      if (Math.abs(this.x - b.x) <= b.hx && Math.abs(this.z - b.z) <= b.hz && b.y + b.hy <= this.y) top = Math.max(top, b.y + b.hy);
    return top;
  }

  private crash() { this.phase = 'crashed'; this.events.push({ type: 'crash' }); }

  /** Points before the streak multiplier. */
  points() {
    if (this.height === null || this.onRoof) return 0;
    return Math.round((1000 / (1 + this.height / 6) + this.skim + this.coins * 25 + this.style) * [1, 1.5, 2, 3][this.ring]);
  }
}

/** Plays recorded moves again, one tick at a time. */
/** How far round a trick has turned you, and the one tumble out of the door. The player's eyes and the body others see both use it. */
export function turned(s: Sim, lag = 0): { yaw: number; pitch: number } {
  const ease = (k: number) => k * k * (3 - 2 * k) * Math.PI * 2; if (s.phase !== 'falling') return { yaw: 0, pitch: 0 };
  if (s.trick) { const a = ease(Math.min(1, (s.trickT + lag) / TRICKS[s.trick].time)); return s.trick < 3 ? { yaw: s.trick === 1 ? -a : a, pitch: 0 } : { yaw: 0, pitch: s.trick === 3 ? a : -a }; }
  return { yaw: 0, pitch: s.t < TUMBLE ? ease((s.t + lag > TUMBLE ? TUMBLE : s.t + lag) / TUMBLE) - Math.PI * 2 : 0 };
}
export class Playback {
  readonly sim: Sim; private m = 0; private input: Input = { sx: 0, sz: 0, dive: false };
  constructor(city: City, private rec: Recording) { this.sim = new Sim(city); }
  get diving() { return this.input.dive; }
  step() {
    const { sim, rec } = this;
    while (this.m < rec.moves.length && rec.moves[this.m][0] <= sim.tick) { const [, x, z, d, trick] = rec.moves[this.m++]; this.input = { sx: x / 127, sz: z / 127, dive: d === 1, trick }; }
    sim.step(this.input, rec.pull && rec.pull[0] === sim.tick ? rec.pull[1] : null);
  }
}
export function replay(city: City, rec: Recording, maxTicks = 120 * 60) {
  const p = new Playback(city, rec); while (p.sim.tick < maxTicks && p.sim.phase !== 'crashed' && !p.sim.landed) p.step();
  return p.sim;
}
