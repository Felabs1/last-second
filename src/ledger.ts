// Reads a finished race straight out of Stellar's public history, without our
// server in between: two transactions, one jump in each, exactly as they were judged.
import { sha256 } from '@noble/hashes/sha2.js';
import { hex, raceId, startMessage, unpack, type Packed } from './duel';
import type { Recording } from './sim';

const HISTORY = 'https://horizon-testnet.stellar.org/transactions/', NETWORK = 'Test SDF Network ; September 2015';

type Arg = number | bigint | Uint8Array;
export interface Call { contract: Uint8Array; name: string; args: Arg[] }
/** The one thing our transactions ever do: call the referee with numbers and bytes. Anything else is an error. */
export function readCall(envelope: Uint8Array): Call {
  const d = new DataView(envelope.buffer, envelope.byteOffset, envelope.length); let at = 0;
  const u32 = () => { const v = d.getUint32(at); at += 4; return v; }, take = (n: number) => { if (at + n > envelope.length) throw new Error('cut short'); const b = envelope.slice(at, at + n); at += n; return b; };
  const is = (v: number, what: string) => { if (u32() !== v) throw new Error(`not a race: ${what}`); }, account = () => { is(0, 'account'); take(32); };
  const blob = () => { const n = u32(), b = take(n); take((4 - n % 4) % 4); return b; };
  is(2, 'envelope'); account(); take(4 + 8); // the fee and the sender's counter
  const limits = u32(); if (limits === 1) take(16); else if (limits) throw new Error('not a race: limits');
  is(0, 'memo'); is(1, 'operations'); if (u32()) account(); is(24, 'operation'); is(0, 'call'); is(1, 'contract');
  const contract = take(32), name = new TextDecoder().decode(blob()), args: Arg[] = [];
  for (let n = u32(); n > 0; n--) { const type = u32(); if (type === 3) args.push(u32()); else if (type === 5) { args.push(d.getBigUint64(at)); at += 8; } else if (type === 13) args.push(blob()); else throw new Error('not a race: argument'); }
  return { contract, name, args };
}

/** The same `domain` the players signed for: this network, then this contract. */
const domainOf = (contract: Uint8Array) => { const m = new Uint8Array(72); m.set(sha256(new TextEncoder().encode(NETWORK))); m.set([0, 0, 0, 18, 0, 0, 0, 1], 32); m.set(contract, 40); return sha256(m); };

export interface Jumps { level: number; a: Recording; b: Recording }
/** Both jumps, if these two calls really are the race called `id`. A race is named after everything in its first call, so a swapped jump gives another name. */
export function jumpsFrom(first: Call, second: Call, id: string): Jumps {
  const [level, nonce, invite, moves, pullTick, pull, player] = first.args as [number, Uint8Array, Uint8Array, Uint8Array, number, bigint, Uint8Array], [race, moves2, pullTick2, pull2] = second.args as [Uint8Array, Uint8Array, number, bigint];
  if (first.name !== 'start' || second.name !== 'answer' || hex(first.contract) !== hex(second.contract)) throw new Error('not a race: names');
  const a: Packed = { moves, pullTick, pull }, b: Packed = { moves: moves2, pullTick: pullTick2, pull: pull2 };
  if (hex(raceId(startMessage(domainOf(first.contract), level, nonce, invite, a, player))) !== id || hex(race) !== id) throw new Error('another race');
  return { level, a: unpack(a), b: unpack(b) };
}

async function call(tx: string): Promise<Call> {
  const r = await fetch(HISTORY + tx, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(`history said ${r.status}`);
  const t = await r.json() as { successful: boolean; envelope_xdr: string }; if (!t.successful) throw new Error('that one failed');
  return readCall(Uint8Array.from(atob(t.envelope_xdr), c => c.charCodeAt(0)));
}
export async function fromStellar(txs: [string, string], id: string) { const [a, b] = await Promise.all(txs.map(call)); return jumpsFrom(a, b, id); }
