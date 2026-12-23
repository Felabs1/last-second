// The shared scoreboard. Players send their moves, never their score: the jump
// is played again here, and whatever comes out is what counts.
import { makeCity, type City } from '../src/city';
import { levelOf } from '../src/ladder';
import { today } from '../src/levels';
import { cleanName, type Row } from '../src/scores';
import { replay, type Recording } from '../src/sim';
import type { Db } from './db';
import { body, limiter, reply } from './http';

const TOP = 10;
const whole = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

/** Only accept something the game itself could have recorded. `falls` also takes a jump where nobody ever pulled. */
export function readRecording(v: unknown, falls = false): Recording | null {
  const rec = v as Recording | null; if (!rec || !Array.isArray(rec.moves) || rec.moves.length > 7200) return null;
  let last = -1;
  for (const m of rec.moves) {
    if (!Array.isArray(m) || m.length !== 5 || !whole(m[0], last + 1, 7200) || !whole(m[1], -127, 127) || !whole(m[2], -127, 127) || !whole(m[3], 0, 1) || !whole(m[4], 0, 4)) return null;
    last = m[0];
  }
  if (falls && rec.pull === null) return { moves: rec.moves, pull: null };
  const p = rec.pull; if (!Array.isArray(p) || p.length !== 2 || !whole(p[0], 0, 7200) || typeof p[1] !== 'number' || !(p[1] >= 0 && p[1] <= 1)) return null;
  return { moves: rec.moves, pull: p };
}

export class Scores {
  private cities = new Map<string, City>();
  constructor(private db: Db) {
    db.exec('CREATE TABLE IF NOT EXISTS scores (board TEXT, name TEXT COLLATE NOCASE, points INTEGER, metres REAL, rec TEXT, at INTEGER, PRIMARY KEY (board, name))');
  }
  top(board: string): Row[] {
    return this.db.prepare('SELECT name, points, metres FROM scores WHERE board = ? ORDER BY points DESC, at LIMIT ?').all(board, TOP).map(r => ({ name: String(r.name), points: Number(r.points), metres: Number(r.metres) }));
  }
  /** Replays the jump and keeps each name's best. Returns null if the jump does not hold up. */
  add(board: unknown, name: unknown, rec: unknown, now = Date.now()): { row: Row; place: number; rows: Row[] } | null {
    if (typeof board !== 'string' || typeof name !== 'string') return null;
    const level = levelOf(board), who = cleanName(name), run = readRecording(rec); if (!level || !who || !run) return null;
    if (board[0] === 'd') { const d = Number(board.slice(1)) - today(now); if (d > 0 || d < -2) return null; } // yesterday's jump may arrive late, from someone who was offline
    const s = replay(this.city(board), run), points = s.points(); if (s.phase !== 'open' || !points) return null;
    this.db.prepare('INSERT INTO scores VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (board, name) DO UPDATE SET points = excluded.points, metres = excluded.metres, rec = excluded.rec, at = excluded.at WHERE excluded.points > scores.points').run(board, who, points, s.height, JSON.stringify(run), now);
    const above = this.db.prepare('SELECT COUNT(*) AS n FROM scores WHERE board = ? AND points > ?').get(board, points)!;
    return { row: { name: who, points, metres: s.height! }, place: Number(above.n) + 1, rows: this.top(board) };
  }
  private city(board: string) {
    let c = this.cities.get(board); if (!c) { if (this.cities.size > 12) this.cities.clear(); this.cities.set(board, c = makeCity(levelOf(board)!)); } return c;
  }
  close() { this.db.close(); }
}

const busy = limiter(120);

/** GET /api/scores/<board> and POST /api/scores. */
export async function handle(scores: Scores, req: Request, who: string): Promise<Response> {
  const path = new URL(req.url).pathname, get = /^\/api\/scores\/([a-z]\d{1,5})$/.exec(path);
  if (req.method === 'GET' && get) return levelOf(get[1]) ? reply(200, { rows: scores.top(get[1]) }) : reply(404, { error: 'No such scoreboard' });
  if (req.method !== 'POST' || path !== '/api/scores') return reply(404, { error: 'Not found' });
  if (busy(who)) return reply(429, { error: 'Too many scores at once' });
  const b = await body(req); if (b instanceof Response) return b;
  const done = scores.add(b.board, b.name, b.rec);
  return done ? reply(200, done) : reply(422, { error: 'That jump does not add up' });
}
