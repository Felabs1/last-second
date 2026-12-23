import { describe, expect, it } from 'vitest';
import { makeCity } from '../src/city';
import { PLACES } from '../src/levels';
import { ending, makeBots, standings } from '../src/race';
import { replay, Sim } from '../src/sim';

describe('racing', () => {
  for (const place of PLACES) it(`has rivals who can finish every level in the ${place.name.toLowerCase()}`, () => {
    place.levels.forEach((l, hard) => {
      const c = makeCity(l), times: number[][] = [[], [], []]; for (let k = 1; k <= 15; k++) makeBots(c, k, hard).forEach((b, i) => { if (b.end.time) times[i].push(b.end.time); });
      const mean = times.map(t => t.reduce((a, b) => a + b, 0) / t.length); for (const t of times) expect(t.length, l.name).toBeGreaterThanOrEqual(11);
      expect(mean[0], l.name).toBeGreaterThan(mean[1]); expect(mean[1], l.name).toBeGreaterThan(mean[2]);
    });
  });
  it('plays a rival back to exactly the same finish', () => {
    const c = makeCity(PLACES[1].levels[2]); for (const b of makeBots(c, 5, 2)) expect(ending(replay(c, JSON.parse(JSON.stringify(b.rec))))).toEqual(b.end);
    expect(makeBots(c, 5, 2)).toEqual(makeBots(c, 5, 2)); expect(makeBots(c, 6, 2)).not.toEqual(makeBots(c, 5, 2));
  });
  it('is won by the first one down alive', () => {
    const at = (time: number | null, off = 0) => ({ time, metres: time && 5, off }), t = standings(at(19), [{ name: 'A', end: at(null) }, { name: 'B', end: at(18.9) }, { name: 'C', end: at(25) }]);
    expect(t.map(r => r.name)).toEqual(['B', 'You', 'C', 'A']); expect(t[1]).toMatchObject({ you: true, place: 2 });
    expect(standings(at(21, 3), [{ name: 'Dex', end: at(19) }])[0].name).toBe('You'); expect(standings(at(21, 1), [{ name: 'Dex', end: at(19) }])[0].name).toBe('Dex');
  });
  it('takes seconds off for the target, only if you opened low enough', () => {
    const c = makeCity(PLACES[0].levels[0]), drop = (x: number, y: number) => { const s = new Sim({ ...c, winds: [] }); s.x = x; s.z = s.vz = 0; s.vy = -55; s.y = y + 5; while (!s.landed && s.phase !== 'crashed') s.step({ sx: 0, sz: 0, dive: false }, s.phase === 'falling' && s.y <= y ? 0 : null); return ending(s); };
    expect([drop(0, 25), drop(4, 25), drop(6.5, 25), drop(9, 25), drop(0, 90)].map(e => e.off)).toEqual([3, 2, 1, 0, 0]);
  });
  it('pays you for opening late', () => {
    const c = { ...makeCity(PLACES[0].levels[0]), winds: [] }, jump = (y: number) => { const s = new Sim(c); s.x = 42; s.z = 8; s.vz = 0; const go = () => s.step({ sx: 0, sz: 0, dive: false }, s.phase === 'falling' && s.y < y ? 0 : null); while (!s.landed) go(); return ending(s).time!; };
    expect(jump(60) - jump(20)).toBeGreaterThan(5);
  });
});
