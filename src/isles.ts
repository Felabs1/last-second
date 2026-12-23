// The sea towers as plain numbers: pillars of limestone standing in warm water.
// The rock you see is built from the same formula the physics checks.
import { dice, noise, patrol, type Ground } from './canyon';
import { rng, type Box, type City, type Path, type Point, type Wind } from './city';
import type { Level } from './levels';

export const DECK = 9.5; // half the width of the floating deck
/** `wall`: where the cliff ends and the round green top begins. `cap`: how high that top is. */
export interface Tower { x: number; z: number; r: number; wall: number; cap: number; k: number; rough: number; /** Which side is kept smooth, so the way down stays open: -1, 1 or 0. */ calm: number }
const clamp = (v: number, a = 0, b = 1) => v < a ? a : v > b ? b : v;

export class Isles implements Ground {
  readonly strict = false;
  constructor(readonly towers: Tower[]) {}
  /** Distance from the middle of a tower to its face, looking along (c, s), at a height. */
  radius(t: Tower, c: number, s: number, y: number) {
    y = clamp(y, 0, t.wall); const w = y / t.wall, k = t.k, q = t.rough * (1 - 0.75 * clamp(c * t.calm * 1.6));
    const lean = 1.05 - 0.17 * w * w + q * 0.45 * noise(y / 70 + c * 0.8, s * 0.8 + 4.4, k + 5);
    const flutes = q * noise(c * 1.5 + 7.3, s * 1.5 + 3.1, k + 1) + q * 0.6 * noise(c * 3.6 + 5.7, s * 3.6 + y / 85, k + 2);
    const ledges = 1.5 * noise(c * 5 + s * 2 + 9.1, y / 21, k + 3) + 0.7 * noise(c * 11 + 2.2, s * 11 + y / 9, k + 4);
    const notch = 4.2 * clamp(1 - Math.abs(y - 2.4) / 5.5); // the sea eats into the foot of the rock
    return t.r * (lean + flutes) + ledges - notch;
  }
  /** How humped the green top is here. */
  hump(t: Tower, x: number, z: number) { return t.cap * (1 + 0.42 * noise(x / 15, z / 15, t.k + 6)); }
  private far(t: Tower, x: number, z: number, m: number) { const dx = x - t.x, dz = z - t.z, q = t.r * 1.75 + 4 + m; return dx * dx + dz * dz > q * q; }
  /** Height of the rock at a spot, or 0 for open sea. */
  top(x: number, z: number) {
    let best = 0;
    for (const t of this.towers) {
      if (this.far(t, x, z, 0)) continue; const dx = x - t.x, dz = z - t.z, d = Math.sqrt(dx * dx + dz * dz) || 1e-6, f = d / this.radius(t, dx / d, dz / d, t.wall);
      if (f < 1) best = Math.max(best, t.wall + this.hump(t, x, z) * Math.sqrt(1 - f * f));
    }
    return best;
  }
  room(x: number, y: number, z: number) {
    let best = 60;
    for (const t of this.towers) {
      if (this.far(t, x, z, 60) || y > t.wall + t.cap * 1.5 + 60) continue;
      const dx = x - t.x, dz = z - t.z, d = Math.sqrt(dx * dx + dz * dz) || 1e-6, R = this.radius(t, dx / d, dz / d, y);
      if (y <= t.wall) best = Math.min(best, (d - R) * 0.9);
      else { const cap = this.hump(t, x, z), h = (y - t.wall) / cap, f = d / R; best = Math.min(best, (Math.sqrt(f * f + h * h) - 1) * (f > h ? R : cap) * 0.8); }
    }
    return best;
  }
  under(x: number, y: number, z: number) { const top = this.top(x, z); return y > top - 8 ? top : 0; }
  hold(x: number, y: number, z: number, dt: number) {
    for (const t of this.towers) {
      if (y > t.wall || this.far(t, x, z, 4)) continue; const dx = x - t.x, dz = z - t.z, d = Math.sqrt(dx * dx + dz * dz) || 1e-6, want = this.radius(t, dx / d, dz / d, y) + 3.5;
      if (d < want) { const to = Math.min(want, d + 14 * dt); x = t.x + dx / d * to; z = t.z + dz / d * to; }
    }
    return { x, z };
  }
}

export function makeSea(level: Level, winds: Wind[]): City {
  const g = level.gap, r = rng(level.seed + 300), boxes: Box[] = [], gaps: Point[] = [], coins: Point[] = [];
  const add = (x: number, z: number, rad: number, high: number, rough: number, calm = 0): Tower => { const cap = Math.min(rad * 0.62, high * 0.35); return { x, z, r: rad, wall: high - cap, cap, k: level.seed * 31 + towers.length * 17, rough, calm }; };
  const towers: Tower[] = [];
  // Two giants you drop between, two more to close it in, and a sea full of others.
  for (const [x, z, rad, high, calm] of [[-(g + 42), 3, 38, 545, 1], [g + 40, -5, 36, 500, -1]]) towers.push(add(x, z, rad, high, 0.24, calm));
  for (const [x, z, rad, high] of [[6, 88, 28, 340], [-8, -92, 30, 270]]) towers.push(add(x, z, rad, high, 0.17));
  // Lower shoulders leaning on the giants' far sides, and a few towers in view of the plane's door.
  for (const [x, z, rad, high] of [[-(g + 74), 34, 30, 390], [-(g + 70), -34, 25, 270], [g + 70, 30, 27, 330], [g + 76, -26, 29, 230], [-120, 330, 42, 330], [95, 420, 34, 380], [-15, 610, 48, 300], [210, 700, 52, 420], [-260, 820, 60, 400]]) towers.push(add(x + r() * 8 - 4, z, rad, high * (0.9 + r() * 0.2), 0.24));
  for (let k = 0; k < 900 && towers.length < 70; k++) {
    const near = towers.length < 30, span = near ? 460 : 2300, x = (r() - 0.5) * 2 * span, z = (r() - 0.5) * 2 * span, rad = 15 + r() * r() * (near ? 34 : 70), high = rad * (2.2 + r() * 5);
    if (Math.abs(x) < 150 && Math.abs(z) < 150) continue;
    if (towers.some(t => { const dx = t.x - x, dz = t.z - z, m = (t.r + rad) * 1.15 + (r() < 0.25 ? -8 : 16); return dx * dx + dz * dz < m * m; })) continue;
    towers.push(add(x, z, rad, Math.min(high, near ? 330 : 420), 0.24));
  }
  const isles = new Isles(towers);
  // Natural arches and rope bridges between the giants. Each leaves one side open.
  let z = 0; for (let y = 780; y > 470; y -= 45) coins.push({ x: 0, y, z: 0 });
  const step = 350 / Math.max(1, level.bars - 1);
  for (let k = 0; k < level.bars; k++) {
    const y = 435 - k * step, rock = k % 2 === 0, half = rock ? 6 + level.cover : 1.5, way = z > 13 ? -1 : z < -13 ? 1 : dice(k, 9, level.seed) < 0 ? -1 : 1;
    boxes.push({ kind: rock ? 'arch' : 'rope', x: 0, y: y - 3, z, hx: g + 12, hy: rock ? 3.4 : 0.7, hz: half });
    const from = z; z += way * (half + (rock ? 5.5 : 4.5)); gaps.push({ x: 0, y: y + 1, z }); coins.push({ x: 0, y: y + step / 2, z: (from + z) / 2 });
  }
  coins.push(...gaps); coins.sort((a, b) => b.y - a.y);
  const target: Path = { x: 0, y: 0, z, axis: 'z', range: level.target[0], period: level.target[1], phase: 0.25 };
  const helis = patrol(level, boxes, () => 0, (x, y, z) => isles.room(x, y, z));
  return { ground: isles, isles, boxes, helis, sliders: [], coins, gaps: coins.filter(c => c.y < 470), winds, target };
}
