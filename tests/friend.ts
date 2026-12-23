// Two pretend players, for the race tests and tools/race.ts.
import { randomBytes } from 'node:crypto';
import { makeCity } from '../src/city';
import { acceptMessage, answerMessage, hex, inviteKey, pack, publicKey, raceId, sign, startMessage } from '../src/duel';
import { RACES } from '../src/levels';
import { botJump, CREW, settle, trim } from '../src/race';
import { Sim, type Recording } from '../src/sim';

export const key = () => new Uint8Array(randomBytes(32));
/** A bot's jump that got down alive, or did not. */
export function jump(level: number, who: number, alive = true, from = 1): Recording {
  const c = makeCity(RACES[level]);
  for (let n = from; ; n++) { const rec = alive ? botJump(c, n * 31 + who, CREW[who].skill(level % 5)).rec : { moves: [[0, n, 0, 1, 0]], pull: null } as Recording, s = settle(c, rec); if ((s.end.time !== null) === alive) return JSON.parse(JSON.stringify(trim(rec, s.ticks))); }
}
/** Forward and back only, on keys: down the exact line between two squares of the map. */
export function straight(level: number, from = 1): Recording {
  const c = makeCity(RACES[level]);
  for (let n = from; ; n++) {
    const sim = new Sim(c), home = (n * 37 % 60) - 30, pull = 14 + n % 12; let inp = { sx: 0, sz: 0, dive: false };
    while (!sim.landed && sim.phase !== 'crashed' && sim.tick < 7200) { if (sim.tick % 12 === 0) { const off = home - sim.z - sim.vz * .6; inp = { sx: 0, sz: Math.abs(off) < 2 ? 0 : Math.sign(off), dive: false }; } sim.step(inp, sim.phase === 'falling' && sim.y < pull ? .5 : null); }
    const s = settle(c, sim.rec); if (s.end.time !== null) return JSON.parse(JSON.stringify(trim(sim.rec, s.ticks)));
  }
}
export function dare(domain: Uint8Array, level: number, rec: Recording, secret = key(), name = 'Ada', link = hex(key()).slice(0, 22)) {
  const nonce = key().slice(0, 16), invite = publicKey(inviteKey(link)), m = startMessage(domain, level, nonce, invite, pack(rec), publicKey(secret));
  return { id: raceId(m), link, body: { level, name, rec, nonce: hex(nonce), invite: hex(invite), key: hex(publicKey(secret)), sig: hex(sign(m, secret)) } };
}
export const take = (domain: Uint8Array, id: Uint8Array, link: string, secret: Uint8Array, name = 'Grace') => ({ name, key: hex(publicKey(secret)), try: hex(key().slice(0, 16)), sig: hex(sign(acceptMessage(domain, id, publicKey(secret)), inviteKey(link))) });
export const land = (domain: Uint8Array, id: Uint8Array, rec: Recording, secret: Uint8Array) => ({ rec, sig: hex(sign(answerMessage(domain, id, pack(rec)), secret)) });
