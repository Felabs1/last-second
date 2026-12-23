// The climb from level 1 to level 1000. Every ten levels make a stage in one
// place, each stage a little harder than the last, with something new to wear at the end.
import { BUMPS } from './bumps';
import { CANYONS, dailyLevel, DAILY, LEVELS, SEAS, type Level } from './levels';

export const LAST = 1000, STAGE = 10;
export type Place = 'city' | 'canyon' | 'sea';
const ORDER: Place[] = ['city', 'canyon', 'sea'], LOOKS: Record<Place, Level[]> = { city: LEVELS, canyon: CANYONS, sea: SEAS };

/** Which stage a level is in, from 0 to 99. */
export const stageOf = (n: number) => Math.floor((n - 1) / STAGE);
export const placeOfStage = (stage: number) => ORDER[stage % 3];

/** From 0, a first jump, to nearly 1. Climbs fast at the start and then ever more slowly; each stage builds up to its last level. */
export function hardness(n: number) {
  const stage = stageOf(n), step = (n - 1) % STAGE, base = 1 - 1 / (1 + stage / 12), last = 1 - 1 / (1 + 99 / 12); // plain arithmetic, so every device agrees
  return Math.max(0, Math.min(1, base / last * 0.9 + (step / 9) * 0.12 - (stage ? 0.02 : 0)));
}
const mix = (a: number, b: number, h: number) => a + (b - a) * h, most = (v: number, top: number) => Math.min(top, Math.floor(v));
const tenth = (v: number) => Math.round(v * 10) / 10;

/** The hand-made levels: they open the first stages, and close the early ones. The scoreboards never change once people have scores there. */
const MADE = new Map<number, { level: Level; board: string }>([
  ...[1, 10, 40, 70, 100].map((n, k) => [n, { level: LEVELS[k], board: 'l' + k }] as const),
  ...[11, 20, 50, 80, 110].map((n, k) => [n, { level: CANYONS[k], board: ['c1', 'c0', 'c2', 'c3', 'c4'][k] }] as const),
  ...[21, 30, 60, 90, 120].map((n, k) => [n, { level: SEAS[k], board: ['s1', 's0', 's2', 's3', 's4'][k] }] as const),
]);

/** `bump` tries another layout; the ones in use were all flown by bots first (tools/ladder.ts). */
export function ladderLevel(n: number, bump = parseInt(BUMPS[n - 1] ?? '0', 36)): Level {
  const stage = stageOf(n), place = placeOfStage(stage), h = hardness(n), seed = 20_000 + n * 40 + bump, looks = LOOKS[place], look = looks[Math.floor(stage / 3) % looks.length];
  const goal = Math.round(mix(60, 15, h)), name = `Level ${n}`, target: [number, number] = [n === 1 ? 0 : tenth(mix(1, 6, h)), tenth(mix(10, 6, h))];
  const made = MADE.get(n); if (made) return { ...made.level, goal };
  const shared = { name, goal, seed, target, hint: '' };
  if (place === 'city') return { ...look, ...shared, gap: tenth(mix(17.5, 9.7, h)), bars: 2 + most(h * 5.9, 5), cover: most(h * 3.4, 2), moving: h < 0.3 ? 0 : 1 + most((h - 0.3) * 5, 3), crane: h > 0.12, helis: n < 4 ? 0 : most(0.6 + h * 5, 3), wind: n < 6 ? 0 : tenth(mix(1, 3.6, h)) };
  if (place === 'canyon') return { ...look, ...shared, gap: tenth(mix(21, 13.4, h)), bars: 3 + most(h * 5.9, 5), cover: h > 0.5 ? 1 : 0, helis: h < 0.1 ? 0 : 1 + most(h * 2.9, 2), wind: tenth(mix(0.4, 3.6, h)) };
  return { ...look, ...shared, gap: tenth(mix(24, 16.2, h)), bars: 3 + most(h * 4.9, 4), cover: h > 0.7 ? 2 : h > 0.4 ? 1 : 0, helis: h < 0.1 ? 0 : 1 + most(h * 2.9, 2), wind: tenth(mix(0.4, 4, h)) };
}

const NAMES: Record<Place, [string[], string[]]> = {
  city: [['Glass', 'Steel', 'Neon', 'Copper', 'Silver', 'Midnight'], ['Mile', 'Heights', 'Quarter', 'Avenue', 'Exchange', 'Crossing']],
  canyon: [['Red', 'Echo', 'Dusty', 'Broken', 'Amber', 'Rattlesnake'], ['Canyon', 'Gorge', 'Pass', 'Ravine', 'Gulch', 'Narrows']],
  sea: [['Coral', 'Emerald', 'Storm', 'Pearl', 'Hidden', 'Moonlit'], ['Towers', 'Bay', 'Needles', 'Lagoon', 'Straits', 'Reef']],
};
/** Every stage has its own name. */
export function stageName(stage: number) { const [a, b] = NAMES[placeOfStage(stage)], k = Math.floor(stage / 3); return `${a[k % 6]} ${b[(k + Math.floor(k / 6)) % 6]}`; }

/** Three stars, each its own dare: open low enough to pass, open twice as low, land on the target. */
export const PASS = 1, LOW = 2, SPOT = 4;
export const lowGoal = (goal: number) => Math.round(goal / 2);
export const starsFor = (goal: number, height: number, ring: number) => height > goal ? 0 : PASS | (height <= lowGoal(goal) ? LOW : 0) | (ring ? SPOT : 0);
export const count = (stars: number) => (stars & 1) + (stars >> 1 & 1) + (stars >> 2 & 1);

/** Where on the climb the levels for friend races are, in the order the referee on Stellar numbers them: city, canyon, sea. */
export const RACE_LEVELS = [1, 10, 40, 70, 100, 11, 20, 50, 80, 110, 21, 30, 60, 90, 120];
/** The hardest of them in one place for somebody who has got this far, or else its easiest: everyone may race everywhere. */
export const raceLevel = (n: number, place: Place = 'city') => { const all = RACE_LEVELS.slice(ORDER.indexOf(place) * 5).slice(0, 5); return all.filter(k => k <= n).at(-1) ?? all[0]; };

export const titleOf = (n: number) => n === DAILY ? 'Daily jump' : `Level ${n}`;
export const levelAt = (n: number, day: number) => n === DAILY ? dailyLevel(day) : ladderLevel(n);
/** Scoreboards: n37 for level 37, d20000 for a day, and the older names of the hand-made levels. */
export const boardOf = (n: number, day: number) => n === DAILY ? 'd' + day : MADE.get(n)?.board ?? 'n' + n;
export function numberOf(board: string): number | null {
  if (/^d\d{5}$/.test(board)) return DAILY; for (const [n, m] of MADE) if (m.board === board) return n;
  const n = /^n[1-9]\d{0,3}$/.test(board) ? Number(board.slice(1)) : 0; return n && n <= LAST && !MADE.has(n) ? n : null;
}
export function levelOf(board: string): Level | null { const n = numberOf(board); return n === null ? null : levelAt(n, Number(board.slice(1))); }

/** What to watch out for, in a few words. */
export function dangers(l: Level): string {
  const s = [l.helis > 1 ? `${l.helis} helicopters` : l.helis ? 'a helicopter' : '', l.moving ? 'sliding walkways' : '', l.wind > 2.8 ? 'strong wind' : l.wind > 0.9 ? 'some wind' : '', l.night > 0.6 ? 'the dark' : '', (l.fog ?? 0) > 0.0005 ? 'thick air' : ''].filter(Boolean);
  return s.length ? `Watch out for ${s.length > 1 ? s.slice(0, -1).join(', ') + ' and ' + s.at(-1) : s[0]}.` : `Clear air. Only the ${l.place ? 'bridges' : 'walkways'} are in your way.`;
}

/** What finishing a stage gives you. `cloth` and `suit` are worn by the jumper. */
export interface Gear { id: string; name: string; kind: 'chute' | 'suit'; stage: number; ink: string; cloth?: [number, number, number]; file?: string }
export const GEAR: Gear[] = [
  { id: 'c0', name: 'Orange', kind: 'chute', stage: 0, ink: '#ff6a1f' }, { id: 's0', name: 'Orange', kind: 'suit', stage: 0, ink: '#ff6a1f' },
  { id: 'c1', name: 'Blue', kind: 'chute', stage: 1, ink: '#3f8cff', cloth: [0.02, 0.17, 0.55] }, { id: 's1', name: 'Blue', kind: 'suit', stage: 2, ink: '#3f8cff', file: 'blue' },
  { id: 'c2', name: 'Crimson', kind: 'chute', stage: 3, ink: '#ff2f45', cloth: [0.5, 0.008, 0.02] }, { id: 's2', name: 'Lime', kind: 'suit', stage: 4, ink: '#cdf03c', file: 'lime' },
  { id: 'c3', name: 'Lime', kind: 'chute', stage: 5, ink: '#cdf03c', cloth: [0.36, 0.5, 0.03] }, { id: 's3', name: 'Violet', kind: 'suit', stage: 6, ink: '#b26bff', file: 'violet' },
  { id: 'c4', name: 'Violet', kind: 'chute', stage: 8, ink: '#b26bff', cloth: [0.33, 0.06, 0.55] }, { id: 's4', name: 'Crimson', kind: 'suit', stage: 10, ink: '#ff2f45', file: 'crimson' },
  { id: 'c5', name: 'Ice', kind: 'chute', stage: 15, ink: '#9be8ff', cloth: [0.22, 0.6, 0.75] }, { id: 's5', name: 'Ice', kind: 'suit', stage: 20, ink: '#9be8ff', file: 'ice' },
  { id: 'c6', name: 'Pink', kind: 'chute', stage: 30, ink: '#ff5fae', cloth: [0.7, 0.06, 0.28] }, { id: 's6', name: 'Pink', kind: 'suit', stage: 40, ink: '#ff5fae', file: 'pink' },
  { id: 'c7', name: 'Midnight', kind: 'chute', stage: 50, ink: '#5663a8', cloth: [0.012, 0.016, 0.05] }, { id: 's7', name: 'Midnight', kind: 'suit', stage: 60, ink: '#5663a8', file: 'midnight' },
  { id: 'c8', name: 'Gold', kind: 'chute', stage: 80, ink: '#ffc83d', cloth: [0.62, 0.32, 0.02] }, { id: 's8', name: 'Gold', kind: 'suit', stage: 100, ink: '#ffc83d', file: 'gold' },
];
/** `cleared` is how many levels are behind you. */
export const owned = (g: Gear, cleared: number) => cleared >= g.stage * STAGE;
export const nextGear = (cleared: number) => GEAR.filter(g => !owned(g, cleared)).sort((a, b) => a.stage - b.stage)[0];

const RANKS: [number, string][] = [[0, 'Rookie'], [5, 'Jumper'], [20, 'Skydiver'], [50, 'Daredevil'], [100, 'Ace'], [200, 'Stunt pro'], [350, 'Falcon'], [500, 'Meteor'], [750, 'Phantom'], [1000, 'Legend']];
export const rank = (cleared: number) => RANKS.filter(r => cleared >= r[0]).at(-1)![1];
export const nextRank = (cleared: number) => RANKS.find(r => cleared < r[0]);
