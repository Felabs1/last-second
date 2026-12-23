import { describe, expect, it } from 'vitest';
import { open } from '../server/node';
import { Scores } from '../server/scores';
import { makeCity } from '../src/city';
import { boardOf, levelOf } from '../src/ladder';
import { today } from '../src/levels';
import { cleanName, merge } from '../src/scores';
import { Sim } from '../src/sim';

// A simple pilot, so it needs a jump it can fly: the daily one below is always 22 December 2026.
const street = (board: string, pull: number) => { // over to the side street, then straight down
  const s = new Sim(makeCity(levelOf(board)!)), c = s.city.coins; let n = 0;
  while (s.phase !== 'crashed' && !s.landed) {
    const g = c.slice(0, 15).find(p => p.y < s.y - 2) ?? c[14], tt = Math.max(0.4, (s.y - g.y) / Math.max(20, -s.vy));
    s.step({ sx: (g.x - s.x) / tt / 25, sz: (g.z - s.z) / tt / 25, dive: false, trick: ++n % 400 === 0 ? 1 : 0 }, s.y < pull ? 0.4 : null);
  }
  return s;
};
describe('the scoreboard', () => {
  it('replays every jump and works out the score itself', () => {
    const db = new Scores(open(':memory:')), a = street('l0', 40), b = street('l0', 22), send = (s: Sim) => JSON.parse(JSON.stringify(s.rec)); expect(a.phase).toBe('open'); expect(b.points()).toBeGreaterThan(a.points());
    expect(db.add('l0', 'Ada', send(a))!.row.points).toBe(a.points()); expect(db.add('l0', 'Grace', send(b))!.place).toBe(1);
    db.add('l0', 'ada', send(b)); db.add('l0', 'ADA', send(a)); expect(db.top('l0')).toHaveLength(2); expect(db.top('l0').every(r => r.points === b.points())).toBe(true); expect(db.top('l1')).toEqual([]); db.close();
  });
  it('turns away crashes, invented moves and the wrong day', () => {
    const db = new Scores(open(':memory:')), now = 20809.5 * 864e5, d = today(now), id = boardOf(-1, d), good = street(id, 40), rec = good.rec;
    expect(good.phase).toBe('open'); expect(db.add(id, 'Ada', rec, now)).not.toBeNull(); expect(db.add(id, 'Ada', rec, now + 5 * 864e5)).toBeNull(); expect(db.add(boardOf(-1, d + 1), 'Ada', rec, now)).toBeNull();
    for (const bad of [null, {}, { moves: [], pull: null }, { ...rec, pull: null }, { ...rec, moves: [[0, 900, 0, 0, 0]] }, { ...rec, moves: [[5, 0, 0, 0, 0], [5, 0, 0, 0, 0]] }, { ...rec, pull: [10, 2] }, { ...rec, pull: [2390, 0.99] }, { moves: 'x', pull: 1 }]) expect(db.add('l0', 'Eve', bad, now)).toBeNull();
    expect(db.add('l0', '  ', rec, now)).toBeNull(); expect(db.add("l0'; DROP", 'Eve', rec, now)).toBeNull(); db.close();
  });
  it('keeps names tidy and one best row each', () => {
    expect(cleanName(' <b>Zoë  O</b> ')).toBe('bZoë Ob'); expect(cleanName('x'.repeat(50))).toHaveLength(12);
    const rows = merge(merge([], { name: 'A', points: 5, metres: 1 }), { name: 'a', points: 9, metres: 1 }); expect(rows).toEqual([{ name: 'a', points: 9, metres: 1 }]);
  });
});
