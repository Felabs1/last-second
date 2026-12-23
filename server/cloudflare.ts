// Running on Cloudflare. The game's files are served without coming here; only
// /api/ does. One object, with its own database, keeps every score and race,
// and its alarm carries on with Stellar when nobody is looking.
import { Api } from './api';
import type { Db, Value } from './db';
import { reply } from './http';
import { Races } from './races';
import { newPayer, Referee } from './referee';
import { Scores } from './scores';

interface Sql { exec(sql: string, ...v: Value[]): { toArray(): Record<string, unknown>[] } }
interface State { storage: { sql: Sql; setAlarm(at: number): Promise<void> } }
interface Env { REFEREE: string; STELLAR_RPC?: string; HOME: { idFromName(name: string): unknown; get(id: unknown): { fetch(req: Request): Promise<Response> } } }

const coat = (sql: Sql): Db => ({
  exec: q => { sql.exec(q); }, close() {},
  prepare: q => ({ all: (...v) => sql.exec(q, ...v).toArray(), get: (...v) => sql.exec(q, ...v).toArray()[0], run: (...v) => { sql.exec(q, ...v); } }),
});

export class Home {
  private api: Api; private races: Races;
  constructor(state: State, env: Env) {
    const db = coat(state.storage.sql); db.exec('CREATE TABLE IF NOT EXISTS payer (secret TEXT)'); // made here, on first use, and never leaves: test money only
    let k = db.prepare('SELECT secret FROM payer').get()?.secret as string | undefined; if (!k) db.prepare('INSERT INTO payer VALUES (?)').run(k = newPayer());
    this.races = new Races(db, new Referee(env.REFEREE, k, env.STELLAR_RPC), undefined, { set: due => void state.storage.setAlarm(due), stop() {} });
    this.api = new Api(new Scores(db), this.races);
  }
  fetch(req: Request) { this.races.nudge(); return this.api.handle(req, req.headers.get('cf-connecting-ip') ?? ''); }
  /** One step each time it rings, because one run may only make so many calls. It sets itself again if there is more. */
  alarm() { return this.races.work(1); }
}

export default {
  fetch(req: Request, env: Env) { return new URL(req.url).pathname.startsWith('/api/') ? env.HOME.get(env.HOME.idFromName('home')).fetch(req) : reply(404, { error: 'Not found' }); },
};
