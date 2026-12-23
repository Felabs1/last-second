// Racing. The fastest one down alive wins, and landing on the target takes
// seconds off. Everybody falls through the same city with
// the same physics, and a rival is just a list of moves: a bot's, or a friend's.
import { moverAt, rng, type City, type Point } from './city';
import { Playback, Sim, TARGET_MAX, TICK, type Recording } from './sim';

export interface Skill {
  late: number;   // seconds behind what they see
  sloppy: number; // metres they aim wide by
  dive: number;   // chance they go head first when there is room
  aim: number;    // they come down up to this many metres from the middle of the target
  pull: number;   // metres they mean to have left when the parachute is open
}
export interface Rival { name: string; suit: number; rec: Recording; end: Ending }
/** How a jump ended. `time` is when they touched down, or null if they never did so alive. `off` is the seconds the target takes away. */
export interface Ending { time: number | null; metres: number | null; off: number }
/** The time that counts. */
export const final = (e: Ending) => e.time === null ? Infinity : e.time - e.off;

/** The careful one, the good one and the mad one. `hard` runs from 0 to 4. */
export const CREW: { name: string; skill: (hard: number) => Skill }[] = [
  { name: 'Kofi', skill: h => ({ late: 0.3 - h * 0.02, sloppy: 2.2 - h * 0.25, dive: 0.15 + h * 0.05, aim: 7, pull: 52 - h * 6 }) },
  { name: 'Maya', skill: h => ({ late: 0.24 - h * 0.015, sloppy: 1.7 - h * 0.2, dive: 0.55 + h * 0.08, aim: 11 - h * 0.8, pull: 30 - h * 4 }) },
  { name: 'Dex', skill: h => ({ late: 0.18 - h * 0.01, sloppy: 1.3 - h * 0.15, dive: 1, aim: 20 - h * 2, pull: 14 - h * 2 }) },
];

export function ending(s: Sim): Ending {
  if (s.phase !== 'open' || s.onRoof) return { time: null, metres: null, off: 0 };
  return { time: s.landed ? s.landT : s.t + Math.max(0, s.y - 1) / 6, metres: s.height, off: s.ring }; // 3 seconds for a bullseye, 2 and 1 for the rings around it
}

/** How a recorded jump counts between friends, worked out from its moves alone. Opened too high for the target, the rest is a straight ride down. Same as `finish` in contract/src/sim.rs. */
export function settle(city: City, rec: Recording): { end: Ending; ticks: number } {
  const p = new Playback(city, rec), s = p.sim; while (s.tick < 7200 && s.phase !== 'crashed' && !s.landed && !(s.phase === 'open' && s.height! > TARGET_MAX)) p.step();
  return { end: ending(s), ticks: s.tick };
}
/** Only the moves that mattered. */
export const trim = (rec: Recording, ticks: number): Recording => ({ moves: rec.moves.filter(m => m[0] < ticks), pull: rec.pull });

/** Where to aim for a gap. A walkway that slides leaves its hole on the other side, wherever it is by the time you get there. */
function opening(city: City, gap: Point, s: Sim): Point {
  const m = city.sliders.find(q => Math.abs(q.y - gap.y) < 5); if (!m) return gap;
  const a = m.axis, p = moverAt(m, s.t + Math.max(0, s.y - m.y) / Math.max(30, -s.vy))[a], half = a === 'x' ? m.hx : m.hz;
  return { ...gap, [a]: (p > 0 ? -1 : 1) * (m.range + half + half - Math.abs(p)) / 2 }; // the middle of the hole
}

const beside = (p: Point, [x, z]: number[]): Point => ({ x: p.x + x, y: p.y, z: p.z + z });
/** Which side of the target each of them comes in on, so nobody lands on anybody. */
const SIDES = [[-0.82, 0.57], [0.86, 0.51], [0.09, -1]];

/** One whole jump by a bot, start to finish. It sees late, aims wide and gets its nerve wrong, like a person. */
export function botJump(city: City, seed: number, skill: Skill, side = [0, 0]): { rec: Recording; end: Ending } {
  const r = rng(seed), s = new Sim(city), seen: { x: number; z: number; vx: number; vz: number }[] = [], { gaps } = city, back = Math.round(skill.late / TICK);
  const first = gaps[0]?.y ?? 0, last = gaps[gaps.length - 1]?.y ?? 0, top = r() < skill.dive && city.sliders.length < 4, end = r() < skill.dive, nerve = skill.pull * (0.65 + r() * 0.7) + (r() - 0.5) * 9; // nobody's thumb is perfect
  const miss = r() * skill.aim, spot = [side[0] * miss, side[1] * miss];
  let ex = 0, ez = 0;
  while (s.phase !== 'crashed' && !s.landed && s.tick < 7200) {
    if (s.tick % 60 === 0) { ex = (r() - 0.5) * 2 * skill.sloppy; ez = (r() - 0.5) * 2 * skill.sloppy; }
    seen.push({ x: s.x, z: s.z, vx: s.vx, vz: s.vz }); const o = seen[Math.max(0, seen.length - 1 - back)];
    const gap = gaps.find(p => p.y - 6 < s.y), next = gap && opening(city, gap, s), to = next ?? (s.phase === 'open' || s.y < last - 25 ? beside(moverAt(city.target, s.t), spot) : gaps[gaps.length - 1]);
    const push = (e: number, v: number) => Math.max(-1, Math.min(1, (e * 1.6 - v * 0.55) / (s.phase === 'open' ? 6 : 12)));
    const off = Math.abs(to.x - s.x) + Math.abs(to.z - s.z), dive = off < 5 && (s.y > first + 45 ? top : s.y < last - 8 && end);
    const lost = (-s.vy + 6) / 2 * 0.35; // metres gone while it opens
    s.step({ sx: push(to.x + ex - o.x, o.vx), sz: push(to.z + ez - o.z, o.vz), dive }, s.phase === 'falling' && s.y - lost < nerve ? r() : null);
  }
  return { rec: s.rec, end: ending(s) };
}

/** Three rivals. The same number always gives the same race. */
export const makeBots = (city: City, seed: number, hard: number): Rival[] => CREW.map((c, k) => ({ name: c.name, suit: k, ...botJump(city, seed * 13 + k, c.skill(hard), SIDES[k]) }));

export interface Standing { name: string; you: boolean; place: number; end: Ending }
/** Fastest first, after the target's seconds come off; anyone who did not make it goes last. */
export function standings(you: Ending, rivals: { name: string; end: Ending }[]): Standing[] {
  const all = [{ name: 'You', you: true, end: you }, ...rivals.map(r => ({ name: r.name, you: false, end: r.end }))].sort((a, b) => a.end.time === null ? b.end.time === null ? 0 : 1 : final(a.end) - final(b.end));
  return all.map((s, k) => ({ ...s, place: k + 1 }));
}
