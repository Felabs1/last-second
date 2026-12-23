import { describe, expect, it } from 'vitest';
import type { Past } from '../server/races';
import { dayName, margin } from '../src/matches';

const end = (time: number | null, off = 0) => ({ time, metres: time === null ? null : 10, off }), race = (a: number | null, b: number | null, winner: Past['winner'], off = 0): Past => ({ code: 'ABCDEF', level: 0, made: 0, winner, a: { name: 'A', end: end(a, off) }, b: { name: 'B', end: end(b) } });
describe('the list of races', () => {
  it('says what decided a race', () => { expect(margin(race(20, 21.5, 'a'))).toBe('Won by 1.50 s'); expect(margin(race(22, 21.5, 'a', 2))).toBe('Won by 1.50 s'); expect(margin(race(20, null, 'a'))).toBe('Won by staying alive'); expect(margin(race(20, 20, 'tie'))).toBe('Dead heat'); });
  it('names the days as people do', () => { const now = new Date(2027, 0, 2, 0, 30).getTime(), at = (...d: [number, number, number, number]) => dayName(new Date(...d).getTime(), now); expect(at(2027, 0, 2, 0)).toBe('Today'); expect(at(2027, 0, 1, 23)).toBe('Yesterday'); expect(at(2026, 11, 30, 9)).toMatch(/2026/); });
});
