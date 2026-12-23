import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeCity } from '../src/city';
import { pack, unpack } from '../src/duel';
import { jumpsFrom, readCall } from '../src/ledger';
import { LEVELS } from '../src/levels';
import { final, settle } from '../src/race';
import { jump } from './friend';

/** A race from 23 December 2026: its two transactions as Stellar keeps them, and what the players' devices sent. */
const real = JSON.parse(readFileSync('tests/data/race.json', 'utf8')), open = (k: 'start' | 'answer') => readCall(new Uint8Array(Buffer.from(real[k], 'base64')));

describe('a race read from Stellar', () => {
  it('gives back exactly the jumps that were made', () => {
    const got = jumpsFrom(open('start'), open('answer'), real.id); expect(got).toEqual({ level: real.level, a: real.a, b: real.b });
    const city = makeCity(LEVELS[got.level]), a = settle(city, got.a).end, b = settle(city, got.b).end; expect(final(a).toFixed(2)).toBe('19.38'); expect(final(b).toFixed(2)).toBe('15.81');
  });
  it('is not fooled by another race, a changed jump or something else entirely', () => {
    const s = open('start'), a = open('answer'); expect(() => jumpsFrom(s, a, '00' + real.id.slice(2))).toThrow(); expect(() => jumpsFrom(a, s, real.id)).toThrow();
    const moves = (s.args[3] as Uint8Array).slice(); moves[2] ^= 1; expect(() => jumpsFrom({ ...s, args: s.args.map((v, k) => k === 3 ? moves : v) }, a, real.id)).toThrow('another race');
    const raw = new Uint8Array(Buffer.from(real.start, 'base64')); expect(() => readCall(raw.slice(0, 300))).toThrow(); expect(() => readCall(new Uint8Array(200))).toThrow();
  });
  it('unpacks whatever was packed', () => { for (let k = 0; k < 6; k++) { const rec = jump(k % 5, k % 3, k !== 5, k + 1); expect(unpack(pack(rec))).toEqual(rec); } });
});
