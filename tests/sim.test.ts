import { describe, expect, it } from 'vitest';
import { makeCity, moverAt, rng, TRAIL } from '../src/city';
import { boardOf, levelOf } from '../src/ladder';
import { CANYON, CANYONS, SEA, SEAS, dailyLevel, LEVELS } from '../src/levels';
import { replay, Sim, START_Y, type Input, type Trick } from '../src/sim';

const still: Input = { sx: 0, sz: 0, dive: false };
const cities = LEVELS.map(makeCity), city = cities[2];
const fallTo = (s: Sim, y: number, input = still) => { while (s.y > y && s.phase === 'falling') s.step(input); };

// Falls down the wide street, clear of the shaft.
const calm = { ...city, winds: [] };
const street = () => { const s = new Sim(calm); s.x = 42; s.z = 8; s.vz = 0; return s; };

/** A stand-in for a person: sees things late, aims badly, over-corrects. */
function person(seed: number, delay: number, sloppy: number, pullAt: number, city = cities[2]) {
  const r = rng(seed), s = new Sim(city), seen: { x: number; z: number; vx: number; vz: number }[] = [];
  let ex = 0, ez = 0;
  while (s.phase === 'falling' || s.phase === 'opening') {
    if (s.tick % 60 === 0) { ex = (r() - 0.5) * 2 * sloppy; ez = (r() - 0.5) * 2 * sloppy; }
    seen.push({ x: s.x, z: s.z, vx: s.vx, vz: s.vz });
    const o = seen[Math.max(0, seen.length - 1 - Math.round(delay * 120))];
    const g = city.gaps.find(p => p.y - 6 < s.y) ?? city.gaps[city.gaps.length - 1];
    const push = (e: number, v: number) => Math.max(-1, Math.min(1, (e * 1.6 - v * 0.55) / 12));
    s.step({ sx: push(g.x + ex - o.x, o.vx), sz: push(g.z + ez - o.z, o.vz), dive: false }, s.y < pullAt ? 0 : null);
  }
  return s;
}

describe('the shaft', () => {
  it('kills you if you do nothing', () => { const s = new Sim(city); fallTo(s, 0); expect(s.y).toBeGreaterThan(400); });
  it('gets harder every level, and every level can be beaten', () => {
    const rate = (c: typeof city, d: number, m: number) => { let ok = 0; for (let k = 1; k <= 60; k++) if (person(k, d, m, 40, c).phase === 'open') ok++; return Math.round(ok / 0.6); };
    const table = cities.map(c => [rate(c, 0.15, 0.8), rate(c, 0.3, 3), rate(c, 0.4, 4.5)]);
    for (const t of table) expect(t[0]).toBeGreaterThanOrEqual(95);
    expect(table[0][2]).toBeGreaterThan(90);
    for (let i = 1; i < table.length; i++) expect(table[i][2]).toBeLessThanOrEqual(table[i - 1][2]);
    expect(table[4][2]).toBeLessThan(50);
  });
  it('has a helicopter that just misses you', () => {
    const s = new Sim(city); let min = 99; while (s.y > 620) { s.step(still); min = Math.min(min, s.closest); }
    expect(s.phase).toBe('falling'); expect(min).toBeLessThan(9);
  });
});

describe('the fall', () => {
  it('takes nearly 20 seconds at about 200 km/h', () => {
    const s = street(); fallTo(s, 0);
    expect(s.phase).toBe('crashed');
    expect(s.y).toBeLessThan(1);
    expect(s.t).toBeGreaterThan(15); expect(s.t).toBeLessThan(22);
    expect(-s.vy).toBeGreaterThan(52);
  });
  it('is quicker head first', () => {
    const a = new Sim(city), b = new Sim(city); fallTo(a, 600); fallTo(b, 600, { ...still, dive: true });
    expect(b.t).toBeLessThan(a.t - 0.2);
  });
  it('reaches both side streets by steering', () => {
    for (const dir of [-1, 1]) { const s = new Sim(city); fallTo(s, 580, { sx: dir, sz: 0, dive: false }); expect(Math.abs(s.x)).toBeGreaterThan(50); }
  });
});

describe('good flying', () => {
  it('is always enough: someone who steers firmly at the rings never clips a wall', () => {
    for (const [k, c] of cities.entries()) for (const lag of [0, 12, 24]) {
      const s = new Sim(c), seen: number[][] = [];
      while (s.phase === 'falling' && s.y > 40) {
        seen.push([s.x, s.z, s.vx, s.vz]); const p = seen[Math.max(0, seen.length - 1 - lag)], g = c.gaps.find(q => q.y - 6 < s.y) ?? c.gaps[c.gaps.length - 1], push = (e: number, v: number) => (e * 2.5 - v * 0.6) / 12;
        s.step({ sx: push(g.x - p[0], p[2]), sz: push(g.z - p[1], p[3]), dive: false });
      }
      expect(s.phase, `level ${k + 1}, ${lag} ticks late, at ${Math.round(s.y)} m`).toBe('falling');
    }
  });
});

describe('the parachute', () => {
  const pullAt = (y: number, frac = 0) => {
    const s = street(); fallTo(s, y); s.step(still, frac);
    while (s.phase === 'opening') s.step(still);
    return s;
  };
  it('saves you, and pulling later leaves fewer metres', () => {
    const hi = pullAt(100), lo = pullAt(16);
    expect(hi.phase).toBe('open'); expect(lo.phase).toBe('open');
    expect(lo.height!).toBeLessThan(hi.height!); expect(lo.height!).toBeGreaterThan(0.6);
    expect(lo.points()).toBeGreaterThan(hi.points());
  });
  it('is too late near the ground', () => expect(pullAt(6).phase).toBe('crashed'));
  it('notices timing finer than one tick', () => {
    const a = pullAt(40, 0.1).height!, b = pullAt(40, 0.2).height!;
    expect(a - b).toBeGreaterThan(0.02); expect(a - b).toBeLessThan(0.08);
  });
});

describe('roofs', () => {
  const over = (gap: number) => {
    const b = city.boxes.find(b => b.kind === 'tower' && b.x > 80 && b.z === 0 && b.hx > 20 && b.hy > 60)!;
    const s = new Sim(calm); s.x = b.x + b.hx - 1.5; s.z = 0; s.vz = 0; s.vy = -55; s.y = b.y + b.hy + gap;
    s.step(still, 0); while (s.phase === 'opening') s.step(still);
    return s;
  };
  it('only refuses a parachute opened just above one', () => {
    expect(over(25).onRoof).toBe(true); expect(over(400).onRoof).toBe(false);
  });
});

describe('fairness', () => {
  it('replays a messy run to exactly the same result', () => {
    const s = new Sim(city); let n = 0;
    while (s.phase === 'falling' && s.y > 600) { n++; s.step({ sx: (n % 97) / 97 - 0.5, sz: (n % 61) / 61 - 0.5, dive: n % 400 > 300, trick: (n % 150 === 0 ? 1 + (n / 150) % 4 : 0) as Trick }); }
    s.step(still, 0.37); while (!s.landed) s.step(still);
    const r = replay(city, JSON.parse(JSON.stringify(s.rec)));
    expect([r.phase, r.height, r.points(), r.x, r.z]).toEqual([s.phase, s.height, s.points(), s.x, s.z]);
    expect(s.phase).toBe('open'); expect([r.style, r.ring]).toEqual([s.style, s.ring]);
  });
  it('never puts a coin inside something solid', () => {
    for (const city of cities) for (const c of city.coins) for (const b of city.boxes)
      expect(Math.abs(c.x - b.x) > b.hx + 1 || Math.abs(c.y - b.y) > b.hy + 1 || Math.abs(c.z - b.z) > b.hz + 1).toBe(true);
  });
  it('a player chasing coins can finish each trail alive', () => {
    for (let k = 0; k < 2; k++) {
      const trail = city.coins.slice(k * TRAIL, k * TRAIL + TRAIL); const s = new Sim(city);
      while (s.phase === 'falling' && s.y > 30) {
        const c = trail.find(p => p.y < s.y - 2) ?? trail[TRAIL - 1];
        const tt = Math.max(0.4, (s.y - c.y) / Math.max(20, -s.vy));
        s.step({ sx: ((c.x - s.x) / tt) / 25, sz: ((c.z - s.z) / tt) / 25, dive: false });
      }
      expect(s.phase).toBe('falling'); expect(s.coins).toBeGreaterThan(8);
    }
  });
  it('helicopters stay on their paths', () => {
    for (const h of city.helis) for (let t = 0; t < 30; t += 0.5) expect(Math.abs(moverAt(h, t)[h.axis] - h[h.axis])).toBeLessThanOrEqual(h.range);
    expect(START_Y).toBe(820);
  });
});

describe('wind, tricks and the target', () => {
  it('pushes you sideways only inside its layers', () => {
    const windy = { ...calm, winds: [{ top: 600, bottom: 500, x: 6, z: 0 }] }, s = new Sim(windy); s.x = 42; s.z = 8; s.vz = 0; s.vy = -50; s.y = 640;
    fallTo(s, 601); expect(s.x).toBe(42); fallTo(s, 500); expect(s.x).toBeGreaterThan(45);
  });
  it('pays more for a chain of different tricks than for one trick repeated', () => {
    const run = (list: Trick[]) => { const s = street(); let k = 0; while (s.y > 200) s.step({ ...still, trick: s.trick || k >= list.length || s.t < 2.2 ? 0 : list[k++] }); return s; };
    const mixed = run([1, 3, 2, 4]), same = run([1, 1, 1, 1]);
    expect(mixed.style).toBeGreaterThan(same.style * 2); expect(mixed.style).toBeLessThan(400); expect(same.style).toBeGreaterThan(0);
  });
  it('multiplies the score for landing on the target, unless you opened far too high', () => {
    const drop = (x: number, pull: number) => { const s = new Sim({ ...calm, target: { ...city.target, range: 0 } }); s.x = x; s.z = s.vz = 0; s.vy = -55; s.y = pull + 5; fallTo(s, pull); s.step(still, 0); while (!s.landed) s.step(still); return s; };
    const hit = drop(0, 25), miss = drop(9.5, 25); expect(hit.ring).toBe(3); expect(miss.ring).toBe(0); expect(hit.points()).toBeGreaterThan(miss.points() * 2.5); expect(drop(0, 90).ring).toBe(0);
  });
});

describe('the canyon', () => {
  const c = makeCity(CANYON), land = c.land!;
  it('can be flown by following the rings, and punishes bad aim', () => {
    const rate = (d: number, m: number) => { let ok = 0; for (let k = 1; k <= 60; k++) if (person(k, d, m, 40, c).phase === 'open') ok++; return Math.round(ok / 0.6); }, table = [rate(0.15, 0.8), rate(0.3, 3), rate(0.4, 4.5)];
    expect(table[0], String(table)).toBeGreaterThanOrEqual(97); expect(table[1], String(table)).toBeGreaterThan(80); expect(table[2], String(table)).toBeGreaterThan(35); expect(table[2], String(table)).toBeLessThan(95);
    const s = new Sim(c); fallTo(s, 0); expect(s.y).toBeGreaterThan(300);
  });
  it('has solid walls and desert, and only the bottom counts', () => {
    const s = new Sim(c); fallTo(s, 0, { sx: 1, sz: 0, dive: false }); expect(s.phase).toBe('crashed'); expect(s.y).toBeGreaterThan(545);
    const p = new Sim(c); while (p.y > 640) p.step({ sx: 1, sz: 0, dive: false }); p.step(still, 0); while (p.phase === 'opening') p.step(still); expect(p.phase).toBe('open'); expect(p.onRoof).toBe(true); expect(p.points()).toBe(0);
  });
  it('keeps you off the rock under the parachute', () => {
    const s = new Sim(c); s.y = 60; s.vy = -55; s.x = land.middle(60, 0); s.z = c.target.z; s.vz = 0; s.step(still, 0); while (!s.landed && s.phase !== 'crashed') s.step({ sx: 1, sz: 0, dive: false });
    expect(s.landed).toBe(true); expect(land.edge(1, 1, s.z) - s.x).toBeGreaterThan(2);
  });
  it('puts every ring in open air', () => { for (const q of c.coins) { expect(land.room(q.x, q.y, q.z)).toBeGreaterThan(4); for (const b of c.boxes) expect(Math.abs(q.y - b.y) > b.hy + 1 || Math.abs(q.z - b.z) > b.hz + 2).toBe(true); } });
});

describe('the sea towers', () => {
  const c = makeCity(SEA), rock = c.isles!;
  it('can be flown by following the rings', () => {
    const rate = (d: number, m: number) => { let ok = 0; for (let k = 1; k <= 60; k++) if (person(k, d, m, 40, c).phase === 'open') ok++; return Math.round(ok / 0.6); }, table = [rate(0.15, 0.8), rate(0.3, 3), rate(0.4, 4.5)];
    expect(table[0], String(table)).toBeGreaterThanOrEqual(97); expect(table[1], String(table)).toBeGreaterThan(80); expect(table[2], String(table)).toBeGreaterThan(35); expect(table[2], String(table)).toBeLessThan(97);
    const s = new Sim(c); fallTo(s, 0); expect(s.y).toBeGreaterThan(300);
  });
  it('puts every ring in open air', () => { for (const q of c.coins) { expect(rock.room(q.x, q.y, q.z), JSON.stringify(q)).toBeGreaterThan(4); for (const b of c.boxes) expect(Math.abs(q.y - b.y) > b.hy + 1 || Math.abs(q.z - b.z) > b.hz + 2).toBe(true); } });
  it('has solid towers you can hit or land on', () => {
    const t = rock.towers[0], s = new Sim(c); s.x = t.x; s.z = t.z; fallTo(s, 0); expect(s.phase).toBe('crashed'); expect(s.y).toBeGreaterThan(t.wall);
    const p = new Sim(c); p.x = t.x; p.z = t.z; while (p.y > rock.top(p.x, p.z) + 35) p.step(still); p.step(still, 0); while (p.phase === 'opening') p.step(still); expect(p.onRoof).toBe(true); expect(p.points()).toBe(0);
  });
  it('keeps you off the rock under the parachute, and lets you reach the deck', () => {
    const s = new Sim(c); s.y = 60; s.vy = -55; s.x = 0; s.z = c.target.z; s.vz = 0; s.step(still, 0); while (!s.landed && s.phase !== 'crashed') s.step({ sx: 1, sz: 0, dive: false });
    expect(s.landed).toBe(true); expect(rock.room(s.x, 1, s.z)).toBeGreaterThan(2); for (const d of [-1, 1]) expect(rock.room(c.target.x, 1, c.target.z + d * (c.target.range + 10))).toBeGreaterThan(5);
  });
});

describe('the daily jump', () => {
  const start = 20800, days = Array.from({ length: 60 }, (_, k) => start + k);
  it('is the same for everyone, and new each day', () => {
    expect(makeCity(dailyLevel(start))).toEqual(makeCity(levelOf(boardOf(-1, start))!)); expect(makeCity(dailyLevel(start))).not.toEqual(makeCity(dailyLevel(start + 1)));
    expect(levelOf('l9')).toBeNull(); expect(levelOf('nonsense')).toBeNull();
  });
  it('can always be won', () => { for (const d of days) { const c = makeCity(dailyLevel(d)); let ok = 0; for (let k = 1; k <= 12; k++) if (person(k, 0.15, 0.8, 40, c).phase === 'open') ok++; expect(ok, 'day ' + d).toBeGreaterThanOrEqual(11); } });
});

describe('levels in the canyon and at sea', () => {
  const rate = (c: ReturnType<typeof makeCity>, d: number, m: number) => { let ok = 0; for (let k = 1; k <= 50; k++) if (person(k, d, m, 40, c).phase === 'open') ok++; return ok * 2; };
  for (const [name, list] of [['canyon', CANYONS], ['sea', SEAS]] as const) it(`get harder in the ${name}, and can all be beaten`, () => {
    const cities = list.map(makeCity), table = cities.map(c => [rate(c, 0.15, 0.8), rate(c, 0.4, 4.5)]);
    for (const t of table) expect(t[0], String(table)).toBeGreaterThanOrEqual(96);
    expect(table[0][1], String(table)).toBeGreaterThan(75); expect(table[4][1], String(table)).toBeLessThan(30); expect(table[2][1], String(table)).toBeLessThan(table[0][1]); expect(table[4][1], String(table)).toBeLessThan(table[2][1]);
  });
  it('keep rings and helicopters clear of the rock', () => {
    for (const l of [...CANYONS, ...SEAS]) { const c = makeCity(l), room = (x: number, y: number, z: number) => c.ground!.room(x, y, z);
      expect(c.helis, l.name).toHaveLength(l.helis);
      for (const q of c.coins) { expect(room(q.x, q.y, q.z), l.name).toBeGreaterThan(4); for (const b of c.boxes) expect(Math.abs(q.x - b.x) > b.hx + 1 || Math.abs(q.y - b.y) > b.hy + 1 || Math.abs(q.z - b.z) > b.hz + 1).toBe(true); }
      for (const h of c.helis) for (let t = 0; t < h.period; t += 0.1) { const p = moverAt(h, t); expect(room(p.x, p.y, p.z), l.name).toBeGreaterThan(4); for (const b of c.boxes) expect(Math.abs(p.y - b.y), l.name).toBeGreaterThan(b.hy + 5); }
    }
  });
  it('each have their own scoreboard, and the first two kept theirs', () => {
    expect(levelOf('c0')).toMatchObject({ name: CANYON.name, seed: CANYON.seed }); expect(levelOf('s0')).toMatchObject({ name: SEA.name, seed: SEA.seed });
    for (const [first, list] of [['l', LEVELS], ['c', CANYONS], ['s', SEAS]] as const) expect(new Set([0, 1, 2, 3, 4].map(k => levelOf(first + k)!.name))).toEqual(new Set(list.map(l => l.name)));
  });
});
