// Plays one whole friend race on a running game, and sends a score: npm run check -- https://lastsecond.felabs.dev 7
// The number is the level as the referee counts them: 0 to 4 city, 5 to 9 canyon, 10 to 14 sea.
// The first player flies perfectly straight, which is what costs the referee most if it is careless.
import { bytes } from '../src/duel';
import { fromStellar } from '../src/ledger';
import { dare, jump, key, land, straight, take } from '../tests/friend';

const at = process.argv[2] ?? 'http://localhost:8787', level = Number(process.argv[3] ?? 1), t = Date.now(), since = () => `${((Date.now() - t) / 1000).toFixed(0)} s`;
async function ask<T>(path: string, body?: unknown): Promise<T> { const r = await fetch(at + '/api' + path, body ? { method: 'POST', body: JSON.stringify(body) } : {}); if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`); return r.json() as Promise<T>; }
type View = { code: string; winner: string; checked: boolean; proof: string };
const domain = bytes((await ask<{ domain: string }>('/races/rules')).domain), d = dare(domain, level, straight(level, t % 1000)), friend = key(), { code } = await ask<View>('/races', d.body); console.log('Race', code);
await ask(`/races/${code}/accept`, take(domain, d.id, d.link, friend)); let v = await ask<View>(`/races/${code}/answer`, land(domain, d.id, jump(level, 2, true, t % 1000), friend)); console.log('The game says', v.winner, 'after', since());
while (!v.checked && Date.now() - t < 100_000) { await new Promise(r => setTimeout(r, 2000)); v = await ask<View>(`/races/${code}`); }
if (!v.checked) { console.log('No word from the referee'); process.exit(1); }
console.log(`The referee says ${v.winner} after ${since()}: ${v.proof}`);
const tape = await ask<{ id: string; txs: [string, string] }>(`/races/${code}/tape`); console.log('Both jumps read back from Stellar:', !!await fromStellar(tape.txs, tape.id));
