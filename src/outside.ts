// The view from outside, once the jump is over: under the parachute, on the
// street, or where it went wrong. Only for show; none of it can change a score.
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { City } from './city';
import { DECK } from './isles';
import { moverAt } from './city';
import type { Sim } from './sim';
import type { World } from './world';

/** How far you can see along a line before a building is in the way. */
export function clear(city: City, from: Vector3, dir: Vector3, max: number) {
  let best = max; const o = [from.x, from.y, from.z], d = [dir.x, dir.y, dir.z];
  for (const b of city.boxes) {
    const c = [b.x, b.y, b.z], h = [b.hx + 0.4, b.hy + 0.4, b.hz + 0.4]; let a = 0, z = best;
    for (let k = 0; k < 3 && a <= z; k++) {
      if (Math.abs(d[k]) < 1e-6) { if (Math.abs(o[k] - c[k]) > h[k]) a = Infinity; continue; }
      const t1 = (c[k] - h[k] - o[k]) / d[k], t2 = (c[k] + h[k] - o[k]) / d[k]; a = Math.max(a, Math.min(t1, t2)); z = Math.min(z, Math.max(t1, t2));
    }
    if (a <= z) best = a;
  }
  const land = city.ground; if (land) for (let q = 0; q < best; q += 0.4) if (land.room(from.x + dir.x * q, from.y + dir.y * q, from.z + dir.z * q) < 0.6) return q;
  return best;
}


export class Outside {
  private t = 0; private how: 'open' | 'street' | 'drop' | null = null; private dir = new Vector3();
  private y = 0; private vy = 0; private x = 0; private z = 0; private floor = 0; private down = 0; private low = 0; private open = 0;
  private eye = new Vector3(); private look = new Vector3();

  reset() { this.how = null; this.t = this.down = this.low = 0; }
  get active() { return this.how !== null; }
  /** How dark the screen should be: a blink of black on impact. */
  get black() { return this.how === 'street' || this.how === 'drop' ? Math.max(0, Math.min(1, 1 - (this.t - 0.28) / 0.4)) : 0; }

  /** Open water here, rather than rock or the deck. */
  private wet(sim: Sim, city: City) { if (!city.isles || this.floor > 0.5) return false; const p = moverAt(city.target, sim.t); return Math.abs(this.x - p.x) > DECK || Math.abs(this.z - p.z) > DECK; }

  private begin(sim: Sim, city: City) {
    this.t = this.down = 0; this.x = sim.x; this.z = sim.z; this.y = sim.y; this.vy = 0; this.open = 0.22; this.floor = sim.surfaceBelow();
    this.how = sim.phase === 'open' ? 'open' : sim.y - this.floor < 1.5 ? 'street' : 'drop';
    // Stand where there is most room, and for choice a little behind and to one side.
    let top = -1; const from = new Vector3(this.x, Math.max(this.y, this.floor + 1.6), this.z);
    for (let k = 0; k < 16; k++) {
      const a = k / 16 * Math.PI * 2, d = new Vector3(Math.sin(a), 0, Math.cos(a)), s = clear(city, from, d, 9) * (1 + 0.25 * (d.x * 0.5 - d.z * 0.85));
      if (s > top) { top = s; this.dir.copyFrom(d); }
    }

    if (this.how === 'drop') { this.x += this.dir.x * 1.1; this.z += this.dir.z * 1.1; }
  }

  /** Moves the jumper, parachute and camera. `words`: the score is on screen. */
  update(sim: Sim, city: City, world: World, dt: number, words: boolean) {
    if (sim.phase !== 'open' && sim.phase !== 'crashed') return;
    if (!this.how) this.begin(sim, city);
    this.t += dt; const { jumper, canopy, camera } = world, q = new Quaternion(), d = this.dir;
    let aim = 1.2, far = 7, rise = 1.6;
    if (this.how === 'open') {
      this.x = sim.x; this.z = sim.z; const street = sim.surfaceBelow(), floor = street > 0.5 ? street : Math.max(0, world.carAt(this.x, this.z)), foot = sim.y - 1, landed = foot <= floor + 0.02; this.floor = floor; this.y = Math.max(foot, floor + 0.16);
      const wet = landed && this.wet(sim, city); if (wet && !this.down) world.splash?.(this.x, this.z);
      if (landed) this.down += dt; if (wet) this.y = -1.05 - Math.exp(-this.down * 2.2) * Math.sin(this.down * 5) * 0.5 + Math.sin(this.t * 1.6) * 0.05; // bobbing, head and shoulders out
      jumper.outside(landed && !wet ? 'land' : 'hang', this.x, this.y, this.z - (landed && !wet ? 0.87 : 0), q);
      const sink = Math.min(1, this.down / 2.4), sway = Math.sin(this.t * 1.3) * 0.05 * (1 - sink); this.open = Math.min(1, this.open + dt * 1.25);
      const back = jumper.shoulders(); canopy.update({ x: back?.x ?? this.x, y: back?.y ?? this.y + 1.45, z: back?.z ?? this.z, tilt: 0, roll: sway, open: this.open, sink, floor, awayX: -d.x, awayZ: -d.z, t: this.t });
      const low = Math.min(1, Math.max(0, (40 - sim.y) / 15)); // near the ground, look down so the target is in view
      aim = 3.4 - low * 2.2 - sink * (2.4 - low * 2.2); far = 11 - sink * 5.5; rise = -0.4 + low * 7 + sink * (1.7 - low * 7);
    } else if (this.how === 'street') { const wet = this.wet(sim, city); if (wet && this.t <= dt) world.splash?.(this.x, this.z); if (this.t <= dt && this.floor < 0.5) this.floor = Math.max(0, world.carAt(this.x, this.z)); jumper.outside('impact', this.x, this.floor + (wet ? -0.12 : 0.16), this.z, q); this.y = this.floor; aim = 0.3; far = 4.6; rise = 2.6; }
    else { // bounced off something high up: it is a long way down
      this.vy = Math.max(-55, this.vy - 9.81 * dt); this.y = Math.max(this.floor + 0.16, this.y + this.vy * dt); const landed = this.y <= this.floor + 0.17;
      Quaternion.RotationYawPitchRollToRef(this.t * 0.7, landed ? 0 : this.t * 0.9, 0, q); if (landed) q.set(0, 0, 0, 1);
      jumper.outside(landed ? 'impact' : 'fall', this.x, landed ? this.y : this.y - 1, this.z, q);
    }
    // Drivers see you coming down. Once the parachute is on the ground they stop for that too.
    const people = this.floor > 3 ? [] : [{ x: this.x, z: this.z }]; if (people.length && this.down > 0.6) for (const far of [3, 5.5]) people.push({ x: this.x - d.x * far, z: this.z - d.z * far }); world.people(people);
    const base = this.how === 'drop' ? sim.y : this.y, a = Math.sin(this.t * 0.22) * 0.35, dx = d.x * Math.cos(a) + d.z * Math.sin(a), dz = d.z * Math.cos(a) - d.x * Math.sin(a);
    const body = new Vector3(this.x, base + aim, this.z), way = new Vector3(dx * far, rise, dz * far), len = way.length(); way.scaleInPlace(1 / len);
    const want = body.add(way.scaleInPlace(Math.max(1.6, Math.min(len, clear(city, body, way, len + 0.5) - 0.5)))); want.y = Math.max(want.y, this.floor + 0.7);
    this.low += ((words ? 1 : 0) - this.low) * (1 - Math.exp(-3 * dt)); // once there is a score to read, keep the jumper above it
    const seen = this.how === 'drop' ? new Vector3(this.x, this.y, this.z) : body, k = this.t <= dt || this.how !== 'open' ? 1 : 1 - Math.exp(-7 * dt);
    if (this.t <= dt && this.how === 'open') { this.eye.copyFrom(camera.position); this.look.copyFrom(seen); } // glide out of the helmet
    else { Vector3.LerpToRef(this.eye, want, k, this.eye); Vector3.LerpToRef(this.look, seen, k, this.look); }
    if (this.how === 'open' && this.t < 0.12) this.eye.copyFrom(want).subtractInPlace(body).scaleInPlace(0.35).addInPlace(body);
    const much = this.how === 'drop' ? 0 : Math.min(1, this.t * 1.5), wide = this.how === 'open'; // room for the parachute to fall on one side and the camera on the other
    if (wide) world.room(this.x - d.x, this.z - d.z, much, 7); else world.room((this.x + this.eye.x) / 2, (this.z + this.eye.z) / 2, much);
    camera.position.copyFrom(this.eye); camera.setTarget(this.look); camera.rotation.x += this.low * 0.25; camera.fov = innerHeight > innerWidth ? 1.15 : 0.95;
  }
}
