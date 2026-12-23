// Races between friends, from this device's side: a hidden key instead of a
// login, the list of races you are in, and what goes to and from the server.
import type { Past, Tape, View } from '../server/races';
import { acceptMessage, answerMessage, bytes, hex, inviteKey, pack, publicKey, sign, startMessage } from './duel';
import { fromStellar } from './ledger';
import { final, settle, trim } from './race';
import { read, write } from './scores';
import { makeCity } from './city';
import { RACES } from './levels';
import type { Recording } from './sim';

export type { View };
/** `secret` is the part of the link the server never sees. `me` is a if you jumped first. `tried` once you have used your try. */
export interface Mine { code: string; secret: string; me: 'a' | 'b'; seen: boolean; over: boolean; tried?: boolean }
type Reply<T> = { ok: true; data: T } | { ok: false; why: string };

const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
let spare = ''; // for browsers that keep nothing
const secretKey = () => { let k = read('key', '') || spare; if (k.length !== 64) { k = spare = hex(random(32)); write('key', k); } return bytes(k); };
const once = hex(random(16)); // this visit; a try can be asked for again, but not after a reload

async function ask<T>(path: string, body?: unknown, tries = 1): Promise<Reply<T>> {
  for (let n = 1; ; n++) {
    try {
      const r = await fetch('/api/races' + path, { signal: AbortSignal.timeout(8000), ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
      if (r.headers.get('content-type')?.includes('application/json') && r.status < 500 && r.status !== 429) { const data = await r.json(); return r.ok ? { ok: true, data } : { ok: false, why: String(data.error) }; }
    } catch { /* tried again below */ }
    if (n >= tries) return { ok: false, why: 'offline' }; await new Promise(go => setTimeout(go, 700 * n));
  }
}
interface Rules { domain: string; levels: number; proof: string | null }
let known: Rules | null = null;
/** Null when there is no referee to be reached. */
export async function rules() { if (!known) { const r = await ask<Rules>('/rules'); if (r.ok) known = r.data; } return known; }
export const canRace = (level: number) => !!known && level >= 0 && level < known.levels;

export const races = () => read('races', [] as Mine[]);
export const mine = (code: string) => races().find(r => r.code === code);
export function remember(r: Mine) { write('races', [r, ...races().filter(q => q.code !== r.code)].slice(0, 20)); }
export function update(code: string, change: Partial<Mine>) { write('races', races().map(r => r.code === code ? { ...r, ...change } : r)); }

export const link = (r: { code: string; secret: string }) => `${location.origin}${location.pathname}?race=${r.code}#${r.secret}`;
/** The race in the address bar, if that is how you got here. */
export function fromLink() { const code = new URLSearchParams(location.search).get('race')?.toUpperCase() ?? ''; return /^[A-Z2-9]{6}$/.test(code) ? { code, secret: decodeURIComponent(location.hash.slice(1)) } : null; }

/** A finished race to watch. The moves come from Stellar itself; our own copy steps in only if that fails, and `real` says which it was. */
export async function tape(code: string): Promise<Reply<Tape & { real: boolean }>> {
  const r = await ask<Tape>(`/${code}/tape`, undefined, 3); if (!r.ok) return r; const t = r.data;
  try { if (!t.txs) throw new Error('not known'); const s = await fromStellar(t.txs, t.id); return { ok: true, data: { ...t, level: s.level, a: { ...t.a, rec: s.a }, b: { ...t.b, rec: s.b }, real: true } }; }
  catch (e) { console.warn('Could not read the race from Stellar:', e); return { ok: true, data: { ...t, real: false } }; }
}
/** Every finished race, newest first, a page at a time. */
export const past = (before?: number) => ask<{ races: Past[]; more: boolean }>('/all' + (before ? `?before=${before}` : ''), undefined, 3);
export const look = (code: string, tries = 1) => ask<View>('/' + code, undefined, tries);
/** Turns a jump you just made into a race. */
export async function dare(level: number, name: string, full: Recording): Promise<Reply<View>> {
  const r = await rules(); if (!r) return { ok: false, why: 'offline' };
  const rec = trim(full, settle(makeCity(RACES[level]), full).ticks), key = secretKey(), secret = hex(random(11)), nonce = random(16), invite = publicKey(inviteKey(secret)), me = publicKey(key);
  const got = await ask<View>('', { level, name, rec, nonce: hex(nonce), invite: hex(invite), key: hex(me), sig: hex(sign(startMessage(bytes(r.domain), level, nonce, invite, pack(rec), me), key)) }, 3);
  if (got.ok) remember({ code: got.data.code, secret, me: 'a', seen: true, over: false }); return got;
}
/** Uses up your one try, and gets the jump you are up against. */
export async function accept(code: string, secret: string, name: string, id: string, domain: string): Promise<Reply<View & { rec: Recording }>> {
  const key = secretKey(), me = publicKey(key);
  const got = await ask<View & { rec: Recording }>(`/${code}/accept`, { name, key: hex(me), try: once, sig: hex(sign(acceptMessage(bytes(domain), bytes(id), me), inviteKey(secret))) }, 4);
  if (got.ok) remember({ code, secret, me: 'b', seen: true, over: false, tried: true }); return got;
}
/** Kept on the device until the server has it, so a lost connection does not lose your jump. */
export async function answer(code: string, id: string, rec: Recording, domain?: string) {
  if (!domain) { const r = await look(code, 3); if (r.ok) domain = r.data.domain; } const sig = domain && hex(sign(answerMessage(bytes(domain), bytes(id), pack(rec)), secretKey()));
  write('landed', [...read('landed', [] as Landed[]).filter(q => q.code !== code), { code, id, rec }]); return sig ? post({ code, id, rec }, sig) : { ok: false as const, why: 'offline' };
}
interface Landed { code: string; id: string; rec: Recording }
async function post(l: Landed, sig: string) { const got = await ask<View>(`/${l.code}/answer`, { rec: l.rec, sig }, 4); if (got.ok || got.why !== 'offline') write('landed', read('landed', [] as Landed[]).filter(q => q.code !== l.code)); return got; }
export async function flushRaces() { for (const l of read('landed', [] as Landed[])) await answer(l.code, l.id, l.rec); }

/** One line on how a race stands, from where you are. */
export function story(v: View, me: 'a' | 'b', tried = true): string {
  if (me === 'b' && !tried && v.state !== 'open') return v.b ? `Somebody else took ${v.a.name}'s dare` : `${v.a.name}'s dare has run out`;
  const you = me, them = you === 'a' ? v.b?.name ?? 'Your friend' : v.a.name;
  if (v.state === 'open') return me === 'a' ? 'Waiting for your friend' : `${v.a.name} dares you`;
  if (v.state === 'jumping') return me === 'a' ? `${them} is jumping right now` : 'You have started your try';
  if (!v.b) return 'Nobody took the dare'; if (v.winner === 'tie') return `You and ${them} tied`;
  const won = v.winner === you, end = v.b.end; if (!end || end.time === null) return you === 'a' ? `${them} did not make it. You win!` : `You did not make it. ${them} wins.`;
  const by = Math.abs(final(v.a.end) - final(end)).toFixed(2); return won ? `You beat ${them} by ${by} s` : `${them} beat you by ${by} s`;
}
