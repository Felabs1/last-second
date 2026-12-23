// The canyon as plain numbers: a slot in the desert that twists as it goes down.
// The rock you see is built from the same points the physics checks.
import type { Box, City, Heli, Path, Point, Wind } from './city';
import type { Level } from './levels';

export const RIM = 560;                      // the desert floor, high above the river
export const DY = 4, DZ = 6, REACH = 480;    // spacing of the points on the walls, and how far they matter
const ROWS = RIM / DY + 1, COLS = (REACH * 2) / DZ + 1;

/** Smooth noise from -1 to 1. Only whole-number and plain arithmetic, so every device agrees. */
export function dice(a: number, b: number, seed: number) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 2147483647.5 - 1;
}
const soft = (t: number) => t * t * (3 - 2 * t), clamp = (v: number, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export function noise(x: number, y: number, seed: number) {
  const i = Math.floor(x), j = Math.floor(y), u = soft(x - i), v = soft(y - j);
  const a = dice(i, j, seed), b = dice(i + 1, j, seed), c = dice(i, j + 1, seed), d = dice(i + 1, j + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export type Side = -1 | 1;
/** Rock that is not made of boxes. */
export interface Ground {
  /** Distance to the nearest rock; below zero means inside it. */
  room(x: number, y: number, z: number): number;
  /** Height of the rock you would stand on if you came down here, or 0. */
  under(x: number, y: number, z: number): number;
  /** Where the rock lets a parachute be, given where it wants to go. */
  hold(x: number, y: number, z: number, dt: number): { x: number; z: number };
  /** Opening above rock always counts as landing on it. */
  strict: boolean;
}
export class Land implements Ground {
  readonly strict = true;
  private walls: [Float64Array, Float64Array];
  constructor(readonly seed: number, readonly narrow: number) {
    const make = (s: Side) => { const g = new Float64Array(ROWS * COLS); for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) g[j * COLS + i] = this.shape(s, j * DY, i * DZ - REACH); return g; };
    this.walls = [make(-1), make(1)];
  }
  /** Middle of the slot. Straight above the river at the top, winding on the way down and into the distance. */
  middle(y: number, z: number) {
    const far = clamp((Math.abs(z) - 50) / 250);
    return 15 * noise(y / 92, 0.5, this.seed) * clamp((RIM - y) / 90) + (70 * noise(z / 260, 3.5, this.seed + 1) + 22 * noise(z / 90, 7.5, this.seed + 2)) * soft(far);
  }
  /** Where the rock begins on one side, worked out from scratch. */
  shape(side: Side, y: number, z: number) {
    const t = y / RIM, k = this.seed + (side > 0 ? 40 : 60), layer = clamp(noise(y / 10, z / 190, this.seed + 9) * 1.6 + 0.5);
    const wide = this.narrow + 13 * t * t + 7 * clamp(1 - y / 60);
    return this.middle(y, z) + side * (wide + 3 * layer + 4.5 * noise(y / 74, z / 46, k) + 1.8 * noise(y / 19, z / 13, k + 1) + 3 * clamp((y - RIM + 14) / 14));
  }
  /** Where the rock begins, exactly as drawn. */
  edge(side: Side, y: number, z: number) {
    if (Math.abs(z) >= REACH - 0.01) return this.shape(side, y, z);
    const g = this.walls[side < 0 ? 0 : 1], a = clamp(y / DY, 0, ROWS - 1.001), b = (z + REACH) / DZ, j = Math.floor(a), i = Math.floor(b), u = b - i, v = a - j, o = j * COLS + i;
    return (g[o] * (1 - u) + g[o + 1] * u) * (1 - v) + (g[o + COLS] * (1 - u) + g[o + COLS + 1] * u) * v;
  }
  /** Height of the desert outside the slot. Flat at the lip, rolling further away. */
  top(x: number, z: number) {
    const out = Math.max(this.edge(-1, RIM, z) - x, x - this.edge(1, RIM, z)); if (out <= 0) return RIM;
    return RIM + (7 * noise(x / 90, z / 90, this.seed + 20) + 2.5 * noise(x / 24, z / 24, this.seed + 21)) * soft(clamp((out - 8) / 70));
  }
  under(x: number, y: number, z: number) { return y > RIM - 8 && (x < this.edge(-1, RIM, z) || x > this.edge(1, RIM, z)) ? this.top(x, z) : 0; }
  hold(x: number, y: number, z: number, dt: number) {
    if (y < RIM) { const lo = this.edge(-1, y, z) + 3.5, hi = this.edge(1, y, z) - 3.5; if (x < lo) x = Math.min(lo, x + 6 * dt); else if (x > hi) x = Math.max(hi, x - 6 * dt); }
    return { x, z };
  }
  room(x: number, y: number, z: number) {
    const l = x - this.edge(-1, Math.min(y, RIM), z), r = this.edge(1, Math.min(y, RIM), z) - x, d = Math.min(l, r);
    if (y < RIM) return d * 0.85;
    return d > 0 ? Math.sqrt(d * d + (y - RIM) * (y - RIM)) : y - this.top(x, z);
  }
}

/** One helicopter crosses high up. The others fly up and down the gap itself, off to one side, between two bridges. */
export function patrol(level: Level, bars: Box[], middle: (y: number, z: number) => number, room: (x: number, y: number, z: number) => number): Heli[] {
  const helis: Heli[] = level.helis ? [{ x: 0, y: 640, z: 1, axis: 'x', range: 95, period: 13, phase: 0.77 }] : [];
  for (let n = 1; n < level.helis; n++) {
    const a = Math.floor(bars.length * (n === 1 ? 0.3 : 0.65)), y = (bars[a].y + bars[a + 1].y) / 2, side = dice(n, 21, level.seed) < 0 ? -1 : 1;
    // Fly as far each way as the rock allows.
    let best: Heli | null = null, most = 0;
    for (let off = level.gap * 0.42; off <= level.gap * 0.7; off += 0.5) for (const s of [side, -side]) {
      const x = middle(y, 0) + s * off; let r = 0; while (r < 60 && room(x, y, r + 8) > 4.5 && room(x, y, -r - 8) > 4.5) r += 2;
      if (r > most) { most = r; best = { x, y, z: 0, axis: 'z', range: r, period: 5 + r / 9, phase: (dice(n, 22, level.seed) + 1) / 2 }; }
    }
    if (best && most >= 16) helis.push(best);
  }
  return helis;
}

export function makeCanyon(level: Level, winds: Wind[]): City {
  const land = new Land(level.seed, level.gap), boxes: Box[] = [], gaps: Point[] = [], coins: Point[] = []; let z = 0;
  for (let y = 780; y > RIM - 10; y -= 40) coins.push({ x: 0, y, z: 0 });
  const step = 400 / Math.max(1, level.bars - 1);
  for (let k = 0; k < level.bars; k++) {
    const y = 490 - k * step, rock = k % 2 === 0, half = rock ? 5.5 + level.cover : 1.4, way = z > 14 ? -1 : z < -14 ? 1 : dice(k, 5, level.seed) < 0 ? -1 : 1;
    boxes.push({ kind: rock ? 'arch' : 'rope', x: land.middle(y, z), y: y - 3, z, hx: 50, hy: rock ? 3 : 0.7, hz: half });
    const from = z; z += way * (half + (rock ? 5.5 : 4.5)); gaps.push({ x: land.middle(y, z), y: y + 1, z });
    const m = y + step / 2, half2 = (from + z) / 2; coins.push({ x: land.middle(m, half2), y: m, z: half2 }); // on the way across
  }
  coins.push(...gaps); coins.sort((a, b) => b.y - a.y);
  const last = land.middle(0, z), target: Path = { x: last - 3, y: 0, z, axis: 'z', range: level.target[0], period: level.target[1], phase: 0.25 };
  const helis = patrol(level, boxes, (y, z) => land.middle(y, z), (x, y, z) => land.room(x, y, z));
  // Coins halfway between bars double as waypoints, because the walls bend there too.
  return { ground: land, land, boxes, helis, sliders: [], coins, gaps: coins.filter(c => c.y < RIM), winds, target };
}
