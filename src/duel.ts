// A race against a friend, as numbers: how moves are packed, and what each
// player signs. The game, the server and contract/src/race.rs must all agree on it.
import { ed25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';
import type { Recording, Trick } from './sim';

export const NO_PULL = 0xffffffff;
export const hex = (b: Uint8Array) => Array.from(b, v => v.toString(16).padStart(2, '0')).join('');
export const bytes = (h: string) => Uint8Array.from({ length: h.length >> 1 }, (_, i) => parseInt(h.slice(i * 2, i * 2 + 2), 16));
export const isHex = (v: unknown, length: number): v is string => typeof v === 'string' && v.length === length * 2 && /^[0-9a-f]*$/.test(v);

export interface Packed { moves: Uint8Array; pullTick: number; pull: bigint }
/** Five bytes a move: ticks since the last one, two directions, then dive and trick. */
export function pack(rec: Recording): Packed {
  const moves = new Uint8Array(rec.moves.length * 5); let t = 0;
  rec.moves.forEach(([tick, x, z, dive, trick], i) => { const d = tick - t; t = tick; moves.set([d & 255, d >> 8, x & 255, z & 255, dive | trick << 1], i * 5); });
  const bits = new DataView(new ArrayBuffer(8)); bits.setFloat64(0, rec.pull?.[1] ?? 0);
  return { moves, pullTick: rec.pull ? rec.pull[0] : NO_PULL, pull: bits.getBigUint64(0) };
}
/** The moves again, as they were before `pack`. */
export function unpack(p: Packed): Recording {
  const d = new DataView(p.moves.buffer, p.moves.byteOffset, p.moves.length), bits = new DataView(new ArrayBuffer(8)), moves: Recording['moves'] = []; let t = 0; bits.setBigUint64(0, p.pull);
  for (let i = 0; i + 5 <= p.moves.length; i += 5) { const last = d.getUint8(i + 4); moves.push([t += d.getUint16(i, true), d.getInt8(i + 2), d.getInt8(i + 3), (last & 1) as 0 | 1, last >> 1 as Trick]); }
  return { moves, pull: p.pullTick === NO_PULL ? null : [p.pullTick, bits.getFloat64(0)] };
}

const join = (...parts: Uint8Array[]) => { const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; } return all; };
const u32 = (v: number) => { const d = new DataView(new ArrayBuffer(4)); d.setUint32(0, v); return new Uint8Array(d.buffer); };
const jump = (p: Packed) => { const d = new DataView(new ArrayBuffer(8)); d.setBigUint64(0, p.pull); return join(sha256(p.moves), u32(p.pullTick), new Uint8Array(d.buffer)); };

/** `domain` names the network and the contract, so a signature is good nowhere else. */
export const startMessage = (domain: Uint8Array, level: number, nonce: Uint8Array, invite: Uint8Array, p: Packed, player: Uint8Array) => join(domain, new Uint8Array([1]), u32(level), nonce, invite, jump(p), player);
export const acceptMessage = (domain: Uint8Array, id: Uint8Array, friend: Uint8Array) => join(domain, new Uint8Array([2]), id, friend);
export const answerMessage = (domain: Uint8Array, id: Uint8Array, p: Packed) => join(domain, new Uint8Array([3]), id, jump(p));
/** A race is named after everything its first player signed. */
export const raceId = (start: Uint8Array) => sha256(start);

export const publicKey = (secret: Uint8Array) => ed25519.getPublicKey(secret);
export const sign = (message: Uint8Array, secret: Uint8Array) => ed25519.sign(message, secret);
export const signed = (sig: Uint8Array, message: Uint8Array, key: Uint8Array) => { try { return ed25519.verify(sig, message, key, { zip215: false }); } catch { return false; } };
/** The link carries a short secret; this is the key it stands for. */
export const inviteKey = (secret: string) => sha256(new TextEncoder().encode('last second ' + secret));
