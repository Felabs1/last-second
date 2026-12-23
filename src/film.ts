// A finished race, watched from outside. Both jumpers are moved by their
// recorded jumps alone; this only points the camera and keeps the time.
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { City } from './city';
import { clear } from './outside';
import { settle, type Rival } from './race';
import { START_Y, TICK, type Recording, type Sim } from './sim';
import type { World } from './world';

const NOWHERE = new Vector3(0, 1e5, 0), BEHIND = 9; // metres the camera falls behind, along the very path they took, so it never goes through a wall
const mix = (a: number, b: number, k: number) => a + (b - a) * k, clamp = (v: number) => Math.min(1, Math.max(0, v));
/** A race stops counting your moves once you open too high for the target. From there, hang still instead of holding the last turn. */
export function still(city: City, rec: Recording): Recording { const { ticks, end } = settle(city, rec); return end.time === null ? rec : { ...rec, moves: [...rec.moves.filter(m => m[0] < ticks), [ticks, 0, 0, 0, 0]] }; }

export class Film {
  /** Who the camera is on. */
  who = 0; over = false; private chosen = false; private held = 0; private t = 0; private acc = 0; private done = [0, 0];
  private trail: Vector3[][] = [[], []]; private eye = new Vector3(0, START_Y + 0.2, -8.8); private yaw = 0; private pitch = 0.42; private fov = 1.1; private words = 0;
  private side: Vector3 | null = null; private round = 0; private down = 0;

  constructor(private world: World, private city: City, rivals: Rival[]) {
    world.crew().ready(city, rivals.map(r => ({ ...r, rec: still(city, r.rec) }))); world.plane.setEnabled(true); world.plane.position.set(0, START_Y, -4); world.canopy.hide(); world.jumper.hide(); world.people([]); world.room(0, 0, 0);
  }
  sim(k = this.who): Sim { return this.world.crew().bodies[k].playback!.sim; }
  at(k: number) { return this.world.crew().bodies[k].at; }
  get other() { return 1 - this.who; }
  /** Puts the camera on somebody and leaves it there. */
  follow(k: number) { this.chosen = true; this.turn(k); }
  private turn(k: number) { if (k === this.who) return; this.who = k; this.held = 0; this.side = null; }
  private finished(k: number) { const s = this.sim(k); return s.landed || s.phase === 'crashed'; }

  /** Left alone, it stays with whoever is higher, so both are in the picture, and cuts to a trick when it begins. Then it goes to whoever is first to land, then to the other. */
  private direct() {
    if (this.chosen) return; const [a, b] = [this.sim(0), this.sim(1)], air = (s: Sim) => s.phase === 'falling';
    if (air(a) && air(b)) { if (this.sim().trick) return; if (this.sim(this.other).trick && this.held > 0.8) { this.turn(this.other); return; }
      const high = a.y > b.y ? 0 : 1; if (this.held > 2 && high !== this.who && Math.abs(a.y - b.y) > 5) this.turn(high); return; }
    if (air(this.sim()) && !air(this.sim(this.other))) { this.turn(this.other); return; }
    if (!air(a) && !air(b) && !this.finished(0) && !this.finished(1)) { const first = a.y < b.y ? 0 : 1; if (this.held > 0.9 && first !== this.who && Math.abs(a.y - b.y) > 2) this.turn(first); return; }
    if (this.done[this.who] > 1.8 && !this.finished(this.other)) this.turn(this.other);
  }

  /** Moves everything on. Returns what happened, for the sound. */
  update(real: number): { type: string; who: number }[] {
    const { world } = this, crew = world.crew(), wait = this.t < 1.3; this.t += real; this.held += real;
    // Nobody wants to watch a long ride down.
    const dull = [0, 1].every(k => this.finished(k) || this.sim(k).phase === 'open' && this.sim(k).y > 34), dt = real * (dull && !this.over ? 4 : 1), heard: { type: string; who: number }[] = [];
    if (!wait) { for (this.acc += dt; this.acc >= TICK; this.acc -= TICK) crew.step(); world.plane.position.z -= Math.min(48, 9 * (this.t - 1.3) ** 2) * dt; world.plane.position.y += 1.5 * dt; if (world.plane.position.z < -700) world.plane.setEnabled(false); }
    for (const k of [0, 1]) { for (const e of this.sim(k).events.splice(0)) heard.push({ type: e.type, who: k }); if (this.finished(k)) this.done[k] += real; }
    this.over = Math.min(...this.done) > 2.4; this.direct();
    crew.draw(dt, this.acc, NOWHERE, wait, (x, z) => world.carAt(x, z));
    this.trail.forEach((q, k) => { const p = this.at(k), last = q[q.length - 1]; if (!wait && (!last || Vector3.DistanceSquared(last, p) > 0.04)) q.push(p.clone()); if (q.length > 400) q.shift(); });
    this.shoot(real, wait); this.scenery(); return heard;
  }

  private shoot(dt: number, wait: boolean) {
    const { camera } = this.world, s = this.sim(), me = this.at(this.who), it = this.at(this.other), tall = innerHeight > innerWidth, look = me.clone(); let sharp = 1 - Math.exp(-9 * dt), fov = tall ? 1.25 : 1.05;
    if (s.phase === 'falling') {
      this.side = null; const q = this.trail[this.who]; let left = BEHIND, from = me;
      if (!wait) for (let k = q.length - 1; k >= 0 && left > 0; k--) { const step = Vector3.Distance(from, q[k]); if (step >= left) { this.eye.copyFrom(Vector3.Lerp(from, q[k], left / step)); left = 0; } else { left -= step; from = q[k]; } }
      const out = clamp((START_Y - me.y - BEHIND + 6) / 11), door = new Vector3(0, Math.min(START_Y + 0.2, me.y + BEHIND), -8.8); // from inside the plane, looking out, and then after them
      if (left > 0) this.eye.copyFrom(door); else { const room = clear(this.city, this.eye, new Vector3(0, 0, -1), 4.2) - 0.7; this.eye.z -= Math.max(0, room) * out; Vector3.LerpToRef(door, this.eye, out * out * (3 - 2 * out), this.eye); }
      const near = this.sim(this.other).phase === 'falling' ? clamp(1 - (Vector3.Distance(it, me) - 9) / 9) : 0; Vector3.LerpToRef(look, it, 0.4 * near, look); // both of them, when they are close
      if (s.vy < -30) fov += 0.12; if (this.held < 0.02) sharp = 1;
    } else {
      // Under the parachute and on the ground: from whichever side has the most room.
      if (!this.side) { let best = -1; for (let k = 0; k < 16; k++) { const a = k / 8 * Math.PI, d = new Vector3(Math.sin(a), 0, Math.cos(a)), r = clear(this.city, me, d, 12) * (1 + 0.2 * (d.x * 0.5 - d.z * 0.85)); if (r > best) { best = r; this.side = d; } } this.round = this.down = 0; sharp = 1; }
      this.round += dt; if (this.finished(this.who)) this.down = Math.min(1, this.down + dt / 2.2);
      const low = clamp((40 - me.y) / 15), a = Math.sin(this.round * 0.22) * 0.4, d = this.side!, far = mix(12, 7, this.down), rise = mix(1 + low * 6, 2.6, this.down); look.y += mix(2.6 - low * 1.8, 0.4, this.down);
      const way = new Vector3((d.x * Math.cos(a) + d.z * Math.sin(a)) * far, rise, (d.z * Math.cos(a) - d.x * Math.sin(a)) * far), len = way.length(); way.scaleInPlace(1 / len);
      const want = look.add(way.scaleInPlace(Math.max(1.6, Math.min(len, clear(this.city, look, way, len + 0.5) - 0.5)))); want.y = Math.max(want.y, this.sim().surfaceBelow() + 0.7);
      Vector3.LerpToRef(this.eye, want, sharp === 1 ? 1 : 1 - Math.exp(-5 * dt), this.eye); fov = tall ? 1.15 : 0.95;
    }
    const x = look.x - this.eye.x, y = look.y - this.eye.y, z = look.z - this.eye.z, flat = Math.hypot(x, z); let yaw = flat > 0.4 ? Math.atan2(x, z) : this.yaw; yaw += Math.round((this.yaw - yaw) / (Math.PI * 2)) * Math.PI * 2;
    this.yaw = mix(this.yaw, yaw, sharp); this.pitch = mix(this.pitch, Math.atan2(-y, flat), sharp); this.fov = sharp === 1 ? fov : mix(this.fov, fov, 1 - Math.exp(-4 * dt)); this.words = mix(this.words, this.over ? 1 : 0, 1 - Math.exp(-3 * dt));
    camera.position.copyFrom(this.eye); camera.rotation.set(this.pitch + this.words * (tall ? 0.28 : 0.16), this.yaw, 0); camera.fov = this.fov;
  }

  private scenery() {
    const { world } = this, s = this.sim(), e = this.eye, me = this.at(this.who), low = [0, 1].filter(k => this.sim(k).y < 90); (world.shadow.material as { alpha: number }).alpha = 0;
    world.live(this.t); world.setMovers(s.t); world.setCoins(s.taken, this.t); world.wind(e.x, e.y, e.z, 0, false);
    world.people(low.filter(k => this.sim(k).surfaceBelow() < 3).map(k => ({ x: this.at(k).x, z: this.at(k).z }))); if (this.side) world.room(me.x, me.z, clamp(this.round * 1.5), 7);
  }
}
