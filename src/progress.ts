// How far you have climbed, kept on this device: levels cleared, stars, what you
// wear, and how many days in a row you have played.
import { count, GEAR, LAST, owned, PASS, type Gear } from './ladder';
import { read, write } from './scores';
import { DAILY } from './levels';

export const cleared = () => Math.max(0, Math.min(LAST, Math.floor(Number(read('cleared', 0)) || 0)));
/** The level you are up to. */
export const front = () => Math.min(LAST, cleared() + 1);
export const unlocked = (n: number) => n === DAILY || n >= 1 && n <= front();

// Stars are one digit per level, so a thousand of them stay small.
const kept = () => String(read('stars', ''));
export const stars = (n: number) => n < 1 ? 0 : Number(kept()[n - 1]) & 7 || 0;
export const total = () => [...kept()].reduce((s, c) => s + count(Number(c) & 7 || 0), 0);

/** Adds what you just earned. Tells what is new, and whether it opened the next level. */
export function earn(n: number, got: number): { fresh: number; opened: boolean; gear: Gear[] } {
  if (n < 1 || !unlocked(n)) return { fresh: 0, opened: false, gear: [] };
  const had = stars(n), fresh = got & ~had; if (fresh) { const s = kept().padEnd(n, '0'); write('stars', s.slice(0, n - 1) + (had | got) + s.slice(n)); }
  if (!(got & PASS)) return { fresh, opened: false, gear: [] }; write('fails', 0);
  return { fresh, ...advance(n) };
}
function advance(n: number) { const was = cleared(); if (n !== was + 1) return { opened: false, gear: [] }; write('cleared', n); return { opened: true, gear: GEAR.filter(g => owned(g, n) && !owned(g, was)) }; }

/** After this many misses on the level you are up to, you may move on without it. */
export const PATIENCE = 6;
export const fail = (n: number) => { if (n === front()) write('fails', Number(read('fails', 0)) + 1); };
export const maySkip = (n: number) => n === front() && n < LAST && !(stars(n) & PASS) && Number(read('fails', 0)) >= PATIENCE;
export function skip(n: number) { if (!maySkip(n)) return; write('fails', 0); advance(n); }

/** What you wear, as long as it is yours. */
export function worn(kind: Gear['kind']): Gear { const id = read('worn.' + kind, ''); return GEAR.find(g => g.id === id && g.kind === kind && owned(g, cleared())) ?? GEAR.find(g => g.kind === kind)!; }
export const wear = (g: Gear) => { if (owned(g, cleared())) write('worn.' + g.kind, g.id); };

interface Days { last: number; count: number }
const days = () => read('days', { last: 0, count: 0 } as Days);
/** Days in a row you have landed the daily jump. */
export const run = (today: number) => { const d = days(); return today - d.last <= 1 ? d.count : 0; };
export function playedDaily(day: number) { const d = days(); if (day <= d.last) return; write('days', { last: day, count: day - d.last === 1 ? d.count + 1 : 1 }); }
export const dailyDone = (today: number) => days().last === today;
