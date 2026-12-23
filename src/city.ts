// The city as plain numbers. Both the physics and the graphics read from here,
// so what you see is exactly what you can hit.
import { makeCanyon, type Ground, type Land } from './canyon';
import { makeSea, type Isles } from './isles';
import type { Level } from './levels';

export interface Box { x: number; y: number; z: number; hx: number; hy: number; hz: number; kind: 'tower' | 'crane' | 'bridge' | 'arch' | 'rope' }
export interface Path { x: number; y: number; z: number; axis: 'x' | 'z'; range: number; period: number; phase: number }
export type Heli = Path;
export interface Slider extends Path { hx: number; hy: number; hz: number }
export interface Point { x: number; y: number; z: number }
/** A layer of side wind between two heights. */
export interface Wind { top: number; bottom: number; x: number; z: number }
/** `ground` is the rock you can hit; `land` and `isles` are the same thing, for the graphics. */
export interface City { ground?: Ground; land?: Land; isles?: Isles; winds: Wind[]; target: Path; boxes: Box[]; helis: Heli[]; sliders: Slider[]; coins: Point[]; gaps: Point[] }

export const PITCH = 84;   // distance between block centres
export const BLOCK = 62;   // block width, leaving 22 m streets
export const RINGS = 5;
export const TRAIL = 15;   // coins in each street trail

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seconds into a belly-down fall at which you pass a height. Plain arithmetic, so it never differs. */
function arrival(y: number, from = 820) {
  let v = 0, h = from, t = 0;
  while (h > y) { v += (9.81 - 9.81 * (v / 55) * (v / 55)) / 120; h -= v / 120; t += 1 / 120; }
  return t;
}
/** Phase that puts a mover at the far (+1) or near (-1) end of its path at time t. */
const phaseFor = (t: number, period: number, end: number) => { const p = (end > 0 ? 0.5 : 0) - t / period; return p - Math.floor(p); };

/** Wind blows in layers, each with its own direction. */
function makeWinds(level: Level) {
  const rw = rng(level.seed + 77), winds: Wind[] = [];
  if (level.wind) for (let top = 690; top > 120; top -= 130) { const v = level.wind * (0.6 + rw() * 0.4) * (rw() < 0.5 ? -1 : 1), alongX = rw() < 0.5; winds.push({ top, bottom: top - 70, x: alongX ? v : 0, z: alongX ? 0 : v }); }
  return { winds, across: rw() < 0.5 };
}

export function makeCity(level: Level): City {
  const { winds, across } = makeWinds(level); if (level.place === 'canyon') return makeCanyon(level, winds); if (level.place === 'sea') return makeSea(level, winds);
  const GAP = level.gap, r = rng(level.seed);
  const boxes: Box[] = [];
  const add = (kind: Box['kind'], x: number, y0: number, z: number, w: number, h: number, d: number) =>
    boxes.push({ kind, x, y: y0 + h / 2, z, hx: w / 2, hy: h / 2, hz: d / 2 });

  // Real towers get thinner as they rise. Drawn from its own dice, so the rest of the layout stays put.
  const r2 = rng(level.seed + 900);
  const stepped = (x: number, y0: number, z: number, w: number, h: number, d: number) => {
    if (h < 75 || r2() < 0.18) { add('tower', x, y0, z, w, h, d); return; }
    const a = 0.42 + r2() * 0.25, b = a + (1 - a) * (0.4 + r2() * 0.3), k = 0.78 + r2() * 0.12, m = k * (0.62 + r2() * 0.2), ox = (r2() - 0.5) * w * (1 - k) * 0.4, oz = (r2() - 0.5) * d * (1 - k) * 0.4;
    add('tower', x, y0, z, w, h * a, d);
    add('tower', x + ox, y0 + h * a, z + oz, w * k, h * (b - a), d * k);
    add('tower', x + ox, y0 + h * b, z + oz, w * m, h * (1 - b), d * m);
  };

  for (let i = -RINGS; i <= RINGS; i++) for (let j = -RINGS; j <= RINGS; j++) {
    const ring = Math.max(Math.abs(i), Math.abs(j));
    if (ring === 0) continue; // the shaft goes here
    const x = i * PITCH, z = j * PITCH;
    if (ring === 1) {
      const h = 260 + r() * 130;
      add('tower', x, 0, z, BLOCK, 14, BLOCK);
      stepped(x, 14, z, 54, h - 14, 54);
      add('tower', x, h, z, 14 + r() * 8, 8 + r() * 26, 14 + r() * 8);
      continue;
    }
    const tall = 290 - ring * 42;
    const q = BLOCK / 4;
    if (r() < 0.3) stepped(x, 0, z, 56, tall * (0.6 + r() * 0.8), 56);
    else for (const sx of [-1, 1]) for (const sz of [-1, 1])
      stepped(x + sx * q, 0, z + sz * q, 26 + r() * 4.8, 14 + tall * r() * r() * 1.3 + ring, 26 + r() * 4.8);
  }

  // The shaft: four towers with a cross-shaped gap between them, right below the plane.
  const roofs = [505, 540, 478, 522];
  let n = 0;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add('tower', sx * (GAP + 10), 0, sz * (GAP + 10), 20, roofs[n++], 20);
  // A smaller block on top of each, set back from the shaft.
  n = 0; for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const y = roofs[n++]; if (!level.crane || y !== 540) add('tower', sx * (GAP + 14), y, sz * (GAP + 14), 10, 9 + n * 2.5, 10); }
  const gaps: Point[] = [], sliders: Slider[] = [];
  let gx = 0, gz = 0;
  if (level.crane) {
    add('crane', -GAP - 9, 505, GAP + 9, 3, 78, 3);
    add('crane', -4, 572, 1, 62, 2.6, 2.6);
    add('crane', -GAP - 9, 572, GAP, 2.6, 2.6, 20);
    gz = 7; gaps.push({ x: 0, y: 575, z: gz });
  }
  // Each walkway blocks one side, circling round, so you have to keep moving.
  const { bars, cover, moving } = level, mid = (GAP + cover) / 2, half = (GAP + cover) / 2;
  for (let k = 0; k < bars; k++) {
    const y = bars < 3 ? 420 - k * 170 : 462 - (k * 340) / (bars - 1);
    const alongZ = k % 2 === 0, side = k % 4 < 2 ? 1 : -1; // which side is left open
    const off = -side * (GAP - half);
    if (k >= bars - moving) {
      // Slides from one wall to the other; the ring marks where the hole will be.
      const period = 7, axis = alongZ ? 'z' : 'x' as const;
      sliders.push({ x: 0, y, z: 0, axis, range: GAP - half, period, phase: phaseFor(arrival(y), period, -side), hx: alongZ ? GAP : half, hy: 2, hz: alongZ ? half : GAP + 6 });
    } else if (alongZ) add('bridge', 0, y - 2, off, GAP * 2, 4, half * 2);
    else add('bridge', off, y - 2, 0, half * 2, 4, (GAP + 6) * 2);
    if (alongZ) gz = side * mid; else gx = side * mid;
    gaps.push({ x: gx, y: y + 3, z: gz });
  }
  // Walkways between the inner towers.
  add('bridge', PITCH, 118, PITCH / 2, 7, 6, 30);
  add('bridge', -PITCH, 92, -PITCH / 2, 7, 6, 30);
  add('bridge', PITCH / 2, 140, -PITCH, 30, 6, 7);
  add('bridge', -PITCH / 2, 74, PITCH, 30, 6, 7);

  const street = (GAP + 20 + 57) / 2;
  const helis: Heli[] = [
    // Timed to thunder past just as you reach it.
    { x: 0, y: 640, z: 1, axis: 'x', range: 95, period: 13, phase: 0.77 },
    { x: street, y: 372, z: 10, axis: 'z', range: 120, period: 16, phase: 0.55 },
    { x: -street, y: 170, z: 0, axis: 'z', range: 75, period: 14, phase: 0.3 },
  ].slice(0, level.helis) as Heli[];

  // Street trails slide sideways above the roofs, then plunge: the wider, easier ways down.
  const coins: Point[] = [];
  const trail = (tx: number, tz: number) => {
    for (let k = 0; k < TRAIL; k++) {
      const y = 760 - k * 46;
      const t = Math.min(1, (760 - y) / 185);
      const e = t * t * (3 - 2 * t);
      coins.push({ x: tx * e, y, z: 1 + (tz - 1) * e });
    }
  };
  trail(street, 8);
  trail(-street, -24);
  for (const g of gaps) coins.push({ ...g });
  const target: Path = { x: 0, y: 0, z: 0, axis: across ? 'x' : 'z', range: level.target[0], period: level.target[1], phase: 0.25 };
  return { boxes, helis, sliders, coins, gaps, winds, target };
}

/** Back-and-forth flight using plain arithmetic, so every device agrees. */
export function moverAt(h: Path, t: number): Point & { dir: number } {
  const p = t / h.period + h.phase;
  const f = p - Math.floor(p);
  const tri = f < 0.5 ? f * 4 - 1 : 3 - f * 4;
  const o = tri * h.range;
  return { x: h.x + (h.axis === 'x' ? o : 0), y: h.y, z: h.z + (h.axis === 'z' ? o : 0), dir: f < 0.5 ? 1 : -1 };
}
