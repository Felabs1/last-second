// Teaches the first jump while you make it, and says what went wrong after a crash.
import { moverAt, type City } from './city';
import { TARGET_MAX, type Sim } from './sim';

export type Hit = 'ground' | 'late' | 'tower' | 'crane' | 'bridge' | 'arch' | 'rope' | 'slider' | 'heli' | 'rock';
/** What you flew into. */
export function struck(sim: Sim, city: City): Hit {
  if (sim.y <= 1) return sim.rec.pull ? 'late' : 'ground';
  let best = 1e9, hit: Hit = 'tower';
  const test = (what: Hit, x: number, y: number, z: number, hx: number, hy: number, hz: number) => { const d = Math.hypot(Math.max(0, Math.abs(sim.x - x) - hx), Math.max(0, Math.abs(sim.y - y) - hy), Math.max(0, Math.abs(sim.z - z) - hz)); if (d < best) { best = d; hit = what; } };
  for (const b of city.boxes) test(b.kind, b.x, b.y, b.z, b.hx, b.hy, b.hz);
  for (const h of city.helis) { const p = moverAt(h, sim.t); test('heli', p.x, p.y, p.z, h.axis === 'x' ? 5.5 : 1.8, 1.8, h.axis === 'z' ? 5.5 : 1.8); }
  for (const m of city.sliders) { const p = moverAt(m, sim.t); test('slider', p.x, p.y, p.z, m.hx, m.hy, m.hz); }
  return city.ground && city.ground.room(sim.x, sim.y, sim.z) < best ? 'rock' : hit;
}
export const WENT_WRONG: Record<Hit, { title: string; tip: string }> = {
  ground: { title: 'You never pulled.', tip: 'Watch the big number. Pull before it runs out.' },
  late: { title: 'A blink too late.', tip: 'The parachute needs about 11 metres to open. Pull a touch earlier.' },
  tower: { title: 'You hit a tower.', tip: 'Steer in small moves. The middle of the gap is the safest place.' },
  crane: { title: 'You hit the crane.', tip: 'The first yellow ring shows the way past it.' },
  bridge: { title: 'You hit a walkway.', tip: 'Each red walkway leaves one side open. The yellow ring shows which.' },
  arch: { title: 'You hit a stone bridge.', tip: 'Go through the yellow ring to get round it.' },
  rope: { title: 'You hit a rope bridge.', tip: 'They are thin and easy to miss. Trust the yellow rings.' },
  slider: { title: 'A sliding walkway got you.', tip: 'It moves aside just in time. Aim for the ring, not for the gap you see.' },
  heli: { title: 'You hit a helicopter.', tip: 'It flies the same path every time. Leave the middle for a moment, then come back.' },
  rock: { title: 'You hit the rock.', tip: 'The walls bend on the way down. Follow the rings and keep off the sides.' },
};

export const PULL_AT = 76;
export interface Lesson { say: string; /** Where to go, as an angle on screen: 0 is up, a quarter turn is right. */ way?: number; pull?: boolean; /** How fast time runs. */ time: number }
/** The first jump, step by step. */
export function lesson(sim: Sim, city: City, since: number, touch: boolean): Lesson {
  const steer = touch ? 'Drag to steer' : 'Steer with the mouse or arrow keys', y = sim.y;
  if (sim.phase !== 'falling') return { say: sim.phase !== 'open' || sim.landed || sim.height! > TARGET_MAX ? '' : 'Steer onto the target', time: 1 };
  if (y < PULL_AT) return { say: touch ? 'Tap PULL now!' : 'Click or press Space now!', pull: true, time: 0.45 };
  const ring = city.gaps.find(g => g.y - 4 < y), dx = (ring?.x ?? 0) - sim.x, dz = (ring?.z ?? 0) - sim.z, off = Math.hypot(dx, dz), near = !!ring && y - ring.y < 130;
  if (!ring) return { say: y < 300 ? 'Get ready to pull your parachute' : '', time: 1 };
  const way = off > 3.2 ? Math.atan2(dx, dz) : undefined;
  if (since < 2.4) return { say: '', time: 1 };
  if (way === undefined) return { say: y > 560 ? steer : 'Good. Stay there.', time: near && off > 3 ? 0.7 : 1 };
  return { say: near ? 'Get to the yellow ring' : steer, way, time: near ? 0.5 : 0.85 };
}
/** One new thing for each of the next few levels. */
export const EXTRA: Record<number, { touch: string; mouse: string }> = {
  2: { touch: 'Hold a second finger to dive faster', mouse: 'Hold Shift to dive faster' },
  3: { touch: 'Flick a second finger to do a trick', mouse: 'Press Q, E, R or F to do a trick' },
  4: { touch: 'Fly close to walls for more points', mouse: 'Fly close to walls for more points' },
  5: { touch: 'Land on the target for a star', mouse: 'Land on the target for a star' },
};
