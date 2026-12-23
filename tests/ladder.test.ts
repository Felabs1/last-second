import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCity } from '../src/city';
import { EXTRA, lesson, struck, WENT_WRONG } from '../src/coach';
import { boardOf, count, dangers, GEAR, hardness, LAST, levelOf, ladderLevel, lowGoal, nextGear, numberOf, owned, rank, RACE_LEVELS, raceLevel, stageName, starsFor } from '../src/ladder';
import { DAILY, RACES } from '../src/levels';
import * as mine from '../src/progress';
import { botJump, CREW } from '../src/race';
import { Sim } from '../src/sim';

const all = Array.from({ length: LAST }, (_, k) => k + 1);

describe('the climb from 1 to 1000', () => {
  it('gets harder stage by stage, and builds up inside each one', () => {
    for (const n of all.slice(0, -1)) { if (n % 10) expect(hardness(n + 1), `level ${n}`).toBeGreaterThan(hardness(n)); if (n <= LAST - 10) expect(hardness(n + 10)).toBeGreaterThanOrEqual(hardness(n)); }
    expect(hardness(1)).toBe(0); expect(hardness(1000)).toBeGreaterThan(0.95); expect(ladderLevel(1).goal).toBeGreaterThan(ladderLevel(500).goal); expect(ladderLevel(1000).goal).toBeGreaterThanOrEqual(10);
  });
  it('gives every level its own layout and scoreboard', () => {
    expect(new Set(all.map(n => boardOf(n, 0))).size).toBe(LAST); expect(new Set(all.map(n => ladderLevel(n)).filter(l => l.seed >= 20_000).map(l => l.seed)).size).toBe(LAST - 15);
    for (const n of all) { const b = boardOf(n, 0); expect(numberOf(b)).toBe(n); expect(b).toMatch(/^[a-z]\d{1,5}$/); } expect(new Set(Array.from({ length: 36 }, (_, s) => stageName(s * 3))).size).toBeGreaterThan(30);
    for (const bad of ['n0', 'n1', 'n10', 'n1001', 'n01', 'l5', 'c9', '__proto__']) expect(levelOf(bad), bad).toBeNull(); expect(numberOf('d20000')).toBe(DAILY);
  });
  it('keeps the friend-race levels exactly as the referee on Stellar knows them', () => {
    RACE_LEVELS.forEach((n, k) => { expect({ ...ladderLevel(n), goal: 0 }).toEqual({ ...RACES[k], goal: 0 }); expect(makeCity(ladderLevel(n))).toEqual(makeCity(RACES[k])); });
    expect([1, 9, 10, 39, 40, 1000].map(n => raceLevel(n))).toEqual([1, 1, 10, 10, 40, 100]); expect([1, 19, 20, 1000].map(n => raceLevel(n, 'canyon'))).toEqual([11, 11, 20, 110]); expect([1, 30, 1000].map(n => raceLevel(n, 'sea'))).toEqual([21, 30, 120]);
  });
  it('says what to watch out for', () => { expect(dangers(ladderLevel(1))).toMatch(/^Clear air/); expect(dangers(ladderLevel(1000))).toMatch(/helicopters.* and /); });
});

// In four parts, so they can run side by side.
describe.each([0, 1, 2, 3])('every level can be passed, part %i of 4', part => {
  it('has a jump that passes it', () => {
    for (let n = part + 1; n <= LAST; n += 4) {
      const l = ladderLevel(n), c = makeCity(l); let ok = false;
      for (let k = 0; k < 40 && !ok; k++) { const { end } = botJump(c, n * 100 + k, CREW[k % 3].skill(hardness(n) * 4)); ok = end.time !== null && end.metres! <= l.goal; } expect(ok, `level ${n}`).toBe(true);
    }
  }, 60_000);
});

describe('stars, rewards and progress', () => {
  const kept = new Map<string, string>(); beforeEach(() => { kept.clear(); vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }); });
  it('gives a star for each dare, and none without passing', () => { expect(starsFor(60, 61, 3)).toBe(0); expect(starsFor(60, 60, 0)).toBe(1); expect(starsFor(60, lowGoal(60), 0)).toBe(3); expect(count(starsFor(60, 5, 1))).toBe(3); expect(count(starsFor(60, 50, 2))).toBe(2); });
  it('opens one level at a time and adds stars up over several jumps', () => {
    expect(mine.front()).toBe(1); expect(mine.unlocked(2)).toBe(false); expect(mine.earn(2, 7).opened).toBe(false); expect(mine.stars(2)).toBe(0);
    expect(mine.earn(1, 1)).toMatchObject({ fresh: 1, opened: true }); expect(mine.front()).toBe(2); expect(mine.earn(1, 5)).toMatchObject({ fresh: 4, opened: false }); expect(mine.earn(1, 3).fresh).toBe(2); expect(mine.stars(1)).toBe(7); expect(mine.total()).toBe(3);
  });
  it('hands out something to wear at the end of a stage, and only then', () => {
    const blue = GEAR.find(g => g.id === 'c1')!; mine.wear(blue); expect(mine.worn('chute').id).toBe('c0'); for (let n = 1; n < 10; n++) expect(mine.earn(n, 1).gear).toEqual([]); expect(nextGear(9)).toBe(blue);
    expect(mine.earn(10, 1).gear).toEqual([blue]); mine.wear(blue); expect(mine.worn('chute').id).toBe('c1'); expect(mine.worn('suit').id).toBe('s0'); expect(owned(GEAR.at(-1)!, 999)).toBe(false); expect(nextGear(1000)).toBeUndefined(); expect([rank(0), rank(5), rank(1000)]).toEqual(['Rookie', 'Jumper', 'Legend']);
  });
  it('lets you move on after six misses, without a star', () => {
    for (let k = 0; k < 5; k++) mine.fail(1); expect(mine.maySkip(1)).toBe(false); mine.fail(1); expect(mine.maySkip(1)).toBe(true); mine.skip(1); expect(mine.front()).toBe(2); expect(mine.stars(1)).toBe(0); expect(mine.maySkip(2)).toBe(false);
  });
  it('counts days in a row, and shrugs off spoiled storage', () => {
    mine.playedDaily(100); mine.playedDaily(100); mine.playedDaily(101); expect(mine.run(101)).toBe(2); expect(mine.run(102)).toBe(2); expect(mine.run(103)).toBe(0); expect(mine.dailyDone(101)).toBe(true);
    kept.set('ls.cleared', '"lots"'); kept.set('ls.stars', '{}'); expect(mine.front()).toBe(1); expect(mine.stars(1)).toBe(0); kept.set('ls.cleared', '99999'); expect(mine.front()).toBe(LAST);
  });
});

describe('the coach', () => {
  const city = makeCity(ladderLevel(1));
  it('gets somebody who only does what it says through the first jump', () => {
    for (const slowness of [0.35, 0.6, 0.9]) { // seconds before they react
      const s = new Sim(city); let since = 0, pull = -1, acc: { at: number; way?: number }[] = [];
      while (s.phase === 'falling' && since < 60) {
        const l = lesson(s, city, since, true); acc.push({ at: since, way: l.way }); acc = acc.filter(a => a.at >= since - slowness - 0.1); if (l.pull && pull < 0) pull = since + slowness;
        const seen = acc.find(a => a.at >= since - slowness), w = since > slowness ? seen?.way : undefined; s.step({ sx: w === undefined ? 0 : Math.sin(w), sz: w === undefined ? 0 : Math.cos(w), dive: false }, pull >= 0 && since >= pull ? 0 : null); since += 1 / 120 / l.time;
      }
      while (s.phase === 'opening') s.step({ sx: 0, sz: 0, dive: false }); expect(s.phase, `${slowness} s, at ${s.y.toFixed(0)} m`).toBe('open'); expect(s.height!).toBeLessThanOrEqual(ladderLevel(1).goal);
    }
  });
  it('knows what you hit, and has a tip for it', () => {
    const s = new Sim(city); while (s.phase === 'falling') s.step({ sx: 0, sz: 0, dive: false }); expect(struck(s, city)).toBe('bridge'); expect(WENT_WRONG[struck(s, city)].tip).toMatch(/yellow ring/);
    s.y = 0.8; expect(struck(s, city)).toBe('ground'); s.rec.pull = [5, 0]; expect(struck(s, city)).toBe('late'); for (const e of Object.values(EXTRA)) expect(e.mouse && e.touch).toBeTruthy();
  });
});
