import { describe, expect, it } from 'vitest';
import { green, KINDS, Lane, type Car } from '../src/cars';

const make = (dir: number) => Array.from({ length: 13 }, (_, k): Car => ({ x: 2.6, y: 0, z: -420 + k * 62, turn: 0, axis: 'z', v: dir * 11, kind: k % KINDS.length, col: [1, 1, 1] }));
const crossings = Array.from({ length: 10 }, (_, k) => (k - 4.5) * 84);
describe('traffic', () => {
  for (const dir of [1, -1]) it('never drives through a person, or another car, going ' + (dir > 0 ? 'up' : 'down'), () => {
    const lane = new Lane(make(dir), 420, crossings), you = { x: 2, z: 0 }; let moved = 0;
    for (let t = 0; t < 120; t += 1 / 60) {
      const before = lane.cars.map(c => c.on!), here = t > 8 && t < 60; if (Math.abs(t - 8) < 0.02 && lane.cars.some(c => Math.abs(c.on!) < 9)) continue;
      const clear = !lane.cars.some(c => Math.abs(c.on!) < KINDS[c.kind].half); lane.step(1 / 60, t, here ? [you] : []);
      lane.cars.forEach((c, k) => {
        moved += Math.abs(c.on! - before[k]) < 5 ? Math.abs(c.on! - before[k]) : 0; if (here && clear) expect(Math.abs(c.on!)).toBeGreaterThan(KINDS[c.kind].half);
        const n = lane.cars[(k + 1) % 13], gap = Math.abs(c.on! - n.on!); expect(Math.min(gap, 840 - gap)).toBeGreaterThan(KINDS[c.kind].half + KINDS[n.kind].half);
      });
    }
    expect(moved).toBeGreaterThan(3000);
  });
  it('never gives both directions a green light', () => { for (let t = 0; t < 40; t += 0.1) expect(green('x', t) && green('z', t)).toBe(false); });
});
