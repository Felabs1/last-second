// Races between friends. This keeps the names and the recordings, and answers
// at once; the referee contract is told straight after, and has the last word.
import { randomInt } from 'node:crypto';
import { makeCity, type City } from '../src/city';
import { acceptMessage, answerMessage, bytes, hex, isHex, pack, raceId, signed, startMessage } from '../src/duel';
import { RACES } from '../src/levels';
import { final, settle, type Ending } from '../src/race';
import { cleanName } from '../src/scores';
import type { Recording } from '../src/sim';
import type { Db } from './db';
import { body, limiter, reply } from './http';
import { Refused, type Judge, type Winner } from './referee';
import { readRecording } from './scores';

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE;
/** The contract waits a little longer than each of these, so nothing done in time arrives too late. */
export const OPEN_FOR = DAY, JUMP_WITHIN = 20 * MINUTE;
const CHECK_AFTER = 27 * MINUTE; // when the contract, too, will have given up on somebody who never landed
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export interface View {
  code: string; id: string; level: number; state: 'open' | 'jumping' | 'over'; closes: number;
  a: { name: string; end: Ending }; b: { name: string; end: Ending | null } | null;
  winner: Winner; checked: boolean; proof: string | null;
  /** What a signature in this race begins with. */
  domain: string;
  /** The referee turned something down for good, so there will be no word from it. */
  failed: boolean;
}
/** A finished race, to be watched again. `txs` say where on Stellar the two jumps are; the copies here are only for when Stellar cannot be reached. */
export interface Tape { code: string; id: string; level: number; winner: Winner; proof: string; txs: [string, string] | null; a: { name: string; rec: Recording }; b: { name: string; rec: Recording } }
/** One line in the list of finished races. */
export interface Past { code: string; level: number; made: number; winner: Winner; a: { name: string; end: Ending }; b: { name: string; end: Ending } }
const PAGE = 30, EXPLORER = 'https://stellar.expert/explorer/testnet/tx/';
interface Row { code: string; id: string; contract: string; level: number; made: number; a_name: string; a_key: string; a_rec: string; a_end: string; nonce: string; invite: string; a_sig: string; b_name: string | null; b_key: string | null; b_try: string | null; b_at: number | null; link_sig: string | null; b_rec: string | null; b_end: string | null; b_sig: string | null; verdict: string | null; proof: string | null }
type Kind = 'start' | 'accept' | 'answer' | 'check';
interface Step { n: number; code: string; kind: Kind; tx: string | null; tries: number }
/** When a running step is given up on, and how late one may be before that is odd. */
const STUCK = 60_000, LATE = 8000;
/** Steps whose turn it is: a race's steps go one after the other, and a later one may be due long before the one it waits for has worked. */
const READY = "state = 'waiting' AND NOT EXISTS (SELECT 1 FROM steps e WHERE e.code = s.code AND e.state = 'waiting' AND e.n < s.n AND e.kind != 'check')";
class No extends Error { constructor(readonly status: number, message: string) { super(message); } }
const need = <T,>(v: T | null | undefined | false | '', status: number, message: string): T => { if (v === null || v === undefined || v === false || v === '') throw new No(status, message); return v as T; };

/** Something that calls back when the next step is due. */
export interface Alarm { set(due: number, ring: () => void): void; stop(): void }
/** An alarm for a server that never sleeps. Ringing early does no harm. */
export function timer(): Alarm { let t: ReturnType<typeof setTimeout> | undefined; return { set(due, ring) { clearTimeout(t); t = setTimeout(ring, Math.min(MINUTE, Math.max(0, due - Date.now()))); (t as { unref?(): void }).unref?.(); }, stop() { clearTimeout(t); } }; }

export class Races {
  private cities: City[] = []; private working = 0; private run = 0; private closed = false;
  constructor(private db: Db, private judge: Judge, private now = () => Date.now(), private alarm: Alarm | null = timer()) {
    db.exec(`CREATE TABLE IF NOT EXISTS races (code TEXT PRIMARY KEY, id TEXT UNIQUE, contract TEXT, level INTEGER, made INTEGER, a_name TEXT, a_key TEXT, a_rec TEXT, a_end TEXT, nonce TEXT, invite TEXT, a_sig TEXT,
      b_name TEXT, b_key TEXT, b_try TEXT, b_at INTEGER, link_sig TEXT, b_rec TEXT, b_end TEXT, b_sig TEXT, verdict TEXT, proof TEXT);
      CREATE TABLE IF NOT EXISTS steps (n INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, kind TEXT, due INTEGER, tx TEXT, tries INTEGER DEFAULT 0, state TEXT DEFAULT 'waiting', error TEXT);
      CREATE INDEX IF NOT EXISTS waiting ON steps (state, due);`);
    this.wake();
  }
  close() { this.closed = true; this.alarm?.stop(); if (!this.working) this.db.close(); }
  /** `proof` is the last race this referee finished, for anyone who wants to see one before they play. */
  rules() {
    const last = this.last(); return { domain: hex(this.judge.domainOf(this.judge.contract)), levels: RACES.length, proof: last ? EXPLORER + last.proof : null };
  }
  private last() { return this.db.prepare(`SELECT * FROM races WHERE proof IS NOT NULL AND contract = ? AND b_end NOT LIKE '%"time":null%' ORDER BY made DESC LIMIT 1`).get(this.judge.contract) as unknown as Row | undefined; }
  /** Every race that can be watched, newest first, a page at a time: `before` is where the last page stopped. */
  past(before = Infinity): { races: Past[]; more: boolean } {
    const rows = this.db.prepare('SELECT * FROM races WHERE proof IS NOT NULL AND b_rec IS NOT NULL AND made < ? ORDER BY made DESC LIMIT ?').all(Number.isFinite(before) ? before : Number.MAX_SAFE_INTEGER, PAGE + 1) as unknown as Row[];
    return { more: rows.length > PAGE, races: rows.slice(0, PAGE).map(r => ({ code: r.code, level: r.level, made: r.made, winner: JSON.parse(r.verdict!).winner, a: { name: r.a_name, end: JSON.parse(r.a_end) }, b: { name: r.b_name!, end: JSON.parse(r.b_end!) } })) };
  }
  /** Both jumps, but only once the race is settled: until then, nobody may study what they are up against. Without a code it is the last race. */
  tape(code?: string): Tape {
    const r = code ? this.find(code) : need(this.last(), 404, 'No such race'); if (!r.proof || !r.verdict || !r.b_rec) throw new No(409, 'Not settled yet');
    const first = this.db.prepare("SELECT tx FROM steps WHERE code = ? AND kind = 'start' AND state = 'done'").get(r.code)?.tx;
    return { code: r.code, id: r.id, level: r.level, winner: JSON.parse(r.verdict).winner, proof: EXPLORER + r.proof, txs: first ? [String(first), r.proof] : null, a: { name: r.a_name, rec: JSON.parse(r.a_rec) }, b: { name: r.b_name!, rec: JSON.parse(r.b_rec) } };
  }

  private find(code: string) { return need(this.db.prepare('SELECT * FROM races WHERE code = ?').get(code) as unknown as Row | undefined, 404, 'No such race'); }
  private city(level: number) { return this.cities[level] ??= makeCity(RACES[level]); }

  view(code: string): View {
    const r = this.find(code), now = this.now(), a: Ending = JSON.parse(r.a_end), b: Ending | null = r.b_end ? JSON.parse(r.b_end) : null;
    const gone = !b && r.b_at !== null && now > r.b_at + JUMP_WITHIN, late = r.b_at === null && now > r.made + OPEN_FOR;
    const here: Winner = b ? final(b) < final(a) ? 'b' : final(b) > final(a) ? 'a' : 'tie' : gone ? 'a' : null, verdict = r.verdict ? JSON.parse(r.verdict) as { winner: Winner } : null;
    return {
      code, id: r.id, level: r.level, state: b || gone || late ? 'over' : r.b_at !== null ? 'jumping' : 'open', closes: r.b_at !== null ? r.b_at + JUMP_WITHIN : r.made + OPEN_FOR,
      a: { name: r.a_name, end: a }, b: r.b_name ? { name: r.b_name, end: b } : null,
      winner: verdict ? verdict.winner : here, checked: !!verdict, proof: verdict && r.proof ? EXPLORER + r.proof : null,
      domain: hex(this.judge.domainOf(r.contract)), failed: !verdict && !!this.db.prepare("SELECT 1 FROM steps WHERE code = ? AND state = 'failed'").get(code),
    };
  }
  /** Somebody lands, and dares a friend to beat it. */
  start(q: Record<string, unknown>): View {
    const level = q.level as number; if (!Number.isInteger(level) || level < 0 || level >= RACES.length) throw new No(422, 'No races on that level');
    const name = need(typeof q.name === 'string' && cleanName(q.name), 422, 'A race needs a name'), { nonce, invite, key, sig } = q;
    if (!isHex(nonce, 16) || !isHex(invite, 32) || !isHex(key, 32) || !isHex(sig, 64)) throw new No(400, 'Not signed');
    const rec = need(readRecording(q.rec), 422, 'That jump does not add up'), message = startMessage(this.judge.domainOf(this.judge.contract), level, bytes(nonce), bytes(invite), pack(rec), bytes(key));
    if (!signed(bytes(sig), message, bytes(key))) throw new No(403, 'Not signed');
    const id = hex(raceId(message)), had = this.db.prepare('SELECT code FROM races WHERE id = ?').get(id); if (had) return this.view(String(had.code)); // sent twice
    const { end } = settle(this.city(level), rec); if (end.time === null) throw new No(422, 'That jump does not add up');
    let code = ''; do code = Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); while (this.db.prepare('SELECT 1 FROM races WHERE code = ?').get(code));
    this.db.prepare('INSERT INTO races (code, id, contract, level, made, a_name, a_key, a_rec, a_end, nonce, invite, a_sig) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(code, id, this.judge.contract, level, this.now(), name, key, JSON.stringify(rec), JSON.stringify(end), nonce, invite, sig);
    this.todo(code, 'start'); return this.view(code);
  }
  /** The friend takes their one try. From here the clock runs, whatever they do. */
  accept(code: string, q: Record<string, unknown>): View & { rec: Recording } {
    const r = this.find(code), { key, sig } = q, once = q.try; if (!isHex(key, 32) || !isHex(sig, 64) || !isHex(once, 16)) throw new No(400, 'Not signed');
    const name = need(typeof q.name === 'string' && cleanName(q.name), 422, 'A race needs a name'), give = () => ({ ...this.view(code), rec: JSON.parse(r.a_rec) as Recording });
    if (r.b_key === key && r.b_try === once && !r.b_end) return give(); // the answer got lost on the way; same try
    if (r.a_key === key) throw new No(409, 'yourself'); if (r.b_key) throw new No(409, r.b_key === key ? 'used' : 'taken'); if (this.view(code).state === 'over') throw new No(409, 'late');
    if (!signed(bytes(sig), acceptMessage(this.judge.domainOf(r.contract), bytes(r.id), bytes(key)), bytes(r.invite))) throw new No(403, 'link');
    this.db.prepare('UPDATE races SET b_name = ?, b_key = ?, b_try = ?, b_at = ?, link_sig = ? WHERE code = ?').run(name, key, once, this.now(), sig, code);
    this.todo(code, 'accept'); this.todo(code, 'check', CHECK_AFTER); return give();
  }
  /** The friend is down, one way or the other. */
  answer(code: string, q: Record<string, unknown>): View {
    const r = this.find(code), { sig } = q; if (!isHex(sig, 64)) throw new No(400, 'Not signed'); if (!r.b_key) throw new No(409, 'Not started');
    const rec = need(readRecording(q.rec, true), 422, 'That jump does not add up'); if (!signed(bytes(sig), answerMessage(this.judge.domainOf(r.contract), bytes(r.id), pack(rec)), bytes(r.b_key))) throw new No(403, 'Not signed');
    if (r.b_end) return this.view(code); if (this.view(code).state === 'over') throw new No(409, 'late');
    const { end } = settle(this.city(r.level), rec);
    this.db.prepare('UPDATE races SET b_rec = ?, b_end = ?, b_sig = ? WHERE code = ?').run(JSON.stringify(rec), JSON.stringify(end), sig, code);
    this.db.prepare("DELETE FROM steps WHERE code = ? AND kind = 'check'").run(code); this.todo(code, 'answer'); return this.view(code);
  }

  // Telling the referee. One step at a time, kept on disk, so nothing is lost if this stops or Stellar cannot be reached.
  private todo(code: string, kind: Kind, wait = 0) { this.db.prepare('INSERT INTO steps (code, kind, due) VALUES (?, ?, ?)').run(code, kind, this.now() + wait); this.wake(); }
  private next() { return this.db.prepare(`SELECT n, code, kind, tx, tries FROM steps s WHERE ${READY} AND due <= ? ORDER BY due, n LIMIT 1`).get(this.now()) as unknown as Step | undefined; }
  private wake() {
    if (!this.alarm || this.busy() || this.closed) return;
    const soon = this.db.prepare(`SELECT MIN(due) AS due FROM steps s WHERE ${READY}`).get()?.due; if (soon === null || soon === undefined) return;
    this.alarm.set(Number(soon), () => void this.work());
  }
  /** A step that has gone quiet for too long no longer counts: whatever ran it may be gone for good, and nobody else would get a turn. */
  private busy() { return this.working > 0 && this.now() - this.working < STUCK; }
  /** Rings again if something should have been done by now and was not. */
  nudge() {
    if (this.busy() || this.closed) return;
    const s = this.db.prepare(`SELECT code, kind, due FROM steps s WHERE ${READY} AND due < ? ORDER BY due LIMIT 1`).get(this.now() - LATE); if (!s) return;
    console.warn(`Race ${s.code}: "${s.kind}" is ${Math.round((this.now() - Number(s.due)) / 1000)} s late, ${this.working ? 'the step before it never ended' : 'nothing rang'}`); this.wake();
  }
  /** Does what is due, or only the first few steps of it. */
  async work(most = Infinity) {
    if (this.busy() || this.closed) return; const run = ++this.run; let s: Step | undefined;
    try {
      while (!this.closed && this.run === run && most-- > 0 && (s = this.next())) { this.working = this.now(); this.alarm?.set(this.working + STUCK, () => void this.work()); await this.take(s); }
    } finally { if (this.run === run) this.working = 0; }
    if (this.run !== run) return; if (this.closed) this.db.close(); else this.wake();
  }
  private async take(s: Step) {
    const r = this.find(s.code), sent = (tx: string) => { this.db.prepare('UPDATE steps SET tx = ? WHERE n = ?').run(s.tx = tx, s.n); };
    const end = (state: string, error = '') => this.db.prepare('UPDATE steps SET state = ?, error = ? WHERE n = ?').run(state, error, s.n);
    try {
      const j = this.judge, c = r.contract;
      if (s.kind === 'check') { const at = await j.read(c, r.id); if (!at?.over) throw new Error('not over yet'); this.verdict(r.code, at.winner, null); end('done'); return; }
      if (!s.tx || await j.settled(s.tx) !== true) try { // it may have gone in while nobody was looking
        if (s.kind === 'start') await j.start(c, r.level, r.nonce, r.invite, pack(JSON.parse(r.a_rec)), r.a_key, r.a_sig, sent);
        else if (s.kind === 'accept') await j.accept(c, r.id, r.b_key!, r.link_sig!, sent);
        else await j.answer(c, r.id, pack(JSON.parse(r.b_rec!)), r.b_sig!, sent);
      } catch (e) {
        if (!(e instanceof Refused)) throw e; // refused because it is already there is as good as done
        const at = await j.read(c, r.id); if (!(s.kind === 'start' ? at : s.kind === 'accept' ? at?.friend === r.b_key : at?.answered)) throw e;
      }
      if (s.kind === 'answer') { const at = await j.read(c, r.id); if (!at?.answered) throw new Error('answer not in yet'); this.verdict(r.code, at.winner, s.tx); }
      end('done');
    } catch (e) {
      const why = String((e as Error)?.message ?? e).slice(0, 300), tries = s.tries + 1;
      if (e instanceof Refused || tries >= 60) { end('failed', why); console.error(`Race ${s.code}: the referee did not take "${s.kind}": ${why}`); }
      else { console.warn(`Race ${s.code}: "${s.kind}" did not work, try ${tries}: ${why}`); this.db.prepare('UPDATE steps SET tries = ?, due = ?, error = ? WHERE n = ?').run(tries, this.now() + Math.min(5 * MINUTE, 3000 * 2 ** tries), why, s.n); }
    }
  }
  private verdict(code: string, winner: Winner, tx: string | null) {
    const mine = this.view(code).winner; if (mine !== winner) console.error(`Race ${code}: the game says ${mine}, the referee says ${winner}. The referee counts.`);
    this.db.prepare('UPDATE races SET verdict = ?, proof = ? WHERE code = ?').run(JSON.stringify({ winner }), tx, code);
  }
}

const busy = limiter(240), many = limiter(30);
/** GET /api/races/rules, GET /api/races/<code>, GET /api/races/all, GET /api/races/<code or last>/tape, and POST to /api/races, <code>/accept and <code>/answer. Without a referee there are no friend races. */
export async function handleRaces(races: Races | null, req: Request, who: string): Promise<Response> {
  const url = new URL(req.url), m = /^\/api\/races(?:\/(rules|last|all|[A-Z2-9]{6})(?:\/(accept|answer|tape))?)?$/.exec(url.pathname);
  if (!m || !races) return reply(404, { error: 'Not found' }); if (busy(who)) return reply(429, { error: 'Too many at once' });
  try {
    if (req.method === 'GET' && m[1] && m[1] !== 'all' && !m[2]) return reply(200, m[1] === 'rules' ? races.rules() : races.view(m[1]));
    if (m[1] === 'all') return req.method === 'GET' && !m[2] ? reply(200, races.past(Number(url.searchParams.get('before')) || undefined)) : reply(404, { error: 'Not found' });
    if (req.method === 'GET' && m[2] === 'tape') return reply(200, races.tape(m[1] === 'last' ? undefined : need(m[1] !== 'rules' && m[1], 404, 'Not found')));
    if (req.method !== 'POST' || m[1] === 'rules' || m[1] === 'last' || m[2] === 'tape' || (m[1] && !m[2])) return reply(404, { error: 'Not found' });
    if (!m[1] && many(who)) return reply(429, { error: 'Too many at once' });
    const q = await body(req); if (q instanceof Response) return q;
    return reply(200, !m[1] ? races.start(q) : m[2] === 'accept' ? races.accept(m[1], q) : races.answer(m[1], q));
  } catch (e) { if (e instanceof No) return reply(e.status, { error: e.message }); throw e; }
}
