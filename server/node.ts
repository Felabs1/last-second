// Running on a computer of your own: files for the databases and the key, and
// Node's kind of request turned into the kind browsers and Cloudflare share.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { Api } from './api';
import type { Db } from './db';
import { Races } from './races';
import { newPayer, Referee } from './referee';
import { Scores } from './scores';

export function open(file: string): Db { if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true }); return new DatabaseSync(file); }

/** The account that pays the fees: test money only, made on first use and kept out of the repo. */
export function payerFrom(file: string) {
  if (process.env.PAYER_SECRET) return process.env.PAYER_SECRET; if (existsSync(file)) return readFileSync(file, 'utf8').trim();
  mkdirSync(dirname(file), { recursive: true }); const k = newPayer(); writeFileSync(file, k + '\n', { mode: 0o600 }); return k;
}
export function openApi(scoreFile: string, raceFile: string) {
  const id = 'contract/testnet-id.txt', contract = process.env.REFEREE ?? (existsSync(id) ? readFileSync(id, 'utf8').trim() : '');
  return new Api(new Scores(open(scoreFile)), contract ? new Races(open(raceFile), new Referee(contract, payerFrom(join(dirname(raceFile), 'payer.txt')), process.env.STELLAR_RPC)) : null);
}
export async function serve(api: Api, req: IncomingMessage, res: ServerResponse) {
  const has = req.method !== 'GET' && req.method !== 'HEAD', ask = new Request(new URL(req.url ?? '/', 'http://here'), { method: req.method, ...(has && { body: Readable.toWeb(req) as BodyInit, duplex: 'half' }) });
  const r = await api.handle(ask, req.socket.remoteAddress ?? ''); res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(await r.text());
}
