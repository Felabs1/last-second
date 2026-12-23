import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { JUMP_WITHIN, OPEN_FOR, Races } from '../server/races';
import { open } from '../server/node';
import { Refused, type Judge, type Standing } from '../server/referee';
import { makeCity } from '../src/city';
import { hex } from '../src/duel';
import { LEVELS, RACES } from '../src/levels';
import { final, settle } from '../src/race';
import { level } from '../tools/level';
import { dare, jump, key, land, take } from './friend';

/** Stands in for the contract, and can be told to fail. */
class Pretend implements Judge {
  contract = 'C1'; get domain() { return this.domainOf(this.contract); } log: string[] = []; at = new Map<string, Standing>(); down = false; swallow = false; says: Standing['winner'] = 'b'; next = '';
  private async go(what: string, sent: (tx: string) => void, change: () => void) { if (this.down) throw new Error('unreachable'); this.log.push(what); sent('tx-' + what); change(); if (this.swallow) { this.swallow = false; throw new Error('lost the reply'); } }
  start(...a: Parameters<Judge['start']>) { if (this.at.has(this.next)) return Promise.reject(new Refused(4)); return this.go('start', a[7], () => this.at.set(this.next, { over: false, winner: null, friend: null, answered: false })); }
  accept(...a: Parameters<Judge['accept']>) { const r = this.at.get(a[1])!; return r.friend ? Promise.reject(new Refused(6)) : this.go('accept', a[4], () => { r.friend = a[2]; }); }
  answer(...a: Parameters<Judge['answer']>) { const r = this.at.get(a[1])!; return r.answered ? Promise.reject(new Refused(10)) : this.go('answer', a[4], () => Object.assign(r, { answered: true, over: true, winner: this.says })); }
  async read(_: string, id: string) { if (this.down) throw new Error('unreachable'); return this.at.get(id) ?? null; }
  async settled() { return null; }
  domainOf(contract: string) { return new Uint8Array(32).fill(contract === 'C1' ? 7 : 8); }
}
const table = () => { const judge = new Pretend(), clock = { t: 1_800_000_000_000 }, races = new Races(open(':memory:'), judge, () => clock.t, null); return { judge, clock, races }; };
const slow = jump(1, 0), fast = jump(1, 2), splat = jump(1, 0, false), me = key(), friend = key();
const says = (f: () => unknown) => { try { f(); return 'fine'; } catch (e) { return (e as Error).message; } };

describe('racing a friend', () => {
  it('goes from a landing to a winner', async () => {
    const { judge, races } = table(), d = dare(judge.domain, 1, slow, me); judge.next = hex(d.id);
    const v = races.start(d.body); expect(v).toMatchObject({ state: 'open', a: { name: 'Ada' }, b: null, winner: null }); expect(races.start(d.body).code).toBe(v.code); expect(JSON.stringify(v)).not.toContain('moves');
    const t = take(judge.domain, d.id, d.link, friend), got = races.accept(v.code, t); expect(got.rec).toEqual(slow); expect(got.state).toBe('jumping'); expect(says(() => races.tape(v.code))).toBe('Not settled yet'); expect(races.past().races).toEqual([]); expect(races.accept(v.code, t).rec).toEqual(slow);
    const c = makeCity(LEVELS[1]), quicker = final(settle(c, fast).end) < final(settle(c, slow).end) ? 'b' : 'a'; judge.says = quicker;
    const done = races.answer(v.code, land(judge.domain, d.id, fast, friend)); expect(done).toMatchObject({ state: 'over', winner: quicker, checked: false, proof: null });
    await races.work(); expect(judge.log).toEqual(['start', 'accept', 'answer']); expect(races.view(v.code)).toMatchObject({ winner: quicker, checked: true, proof: expect.stringContaining('tx-answer') }); expect(races.rules().proof).toBe(races.view(v.code).proof);
    expect(races.tape(v.code)).toMatchObject({ winner: quicker, txs: ['tx-start', 'tx-answer'], a: { name: 'Ada', rec: slow }, b: { name: 'Grace', rec: fast } }); expect(races.tape()).toEqual(races.tape(v.code)); expect(races.past()).toMatchObject({ more: false, races: [{ code: v.code, winner: quicker, a: { name: 'Ada' }, b: { name: 'Grace' } }] }); expect(races.past(races.past().races[0].made).races).toEqual([]); races.close();
  });
  it('gives one friend one try', () => {
    const { judge, races } = table(), d = dare(judge.domain, 1, slow, me), { code } = races.start(d.body), other = key();
    expect(says(() => races.accept(code, take(judge.domain, d.id, 'guess', friend)))).toBe('link'); expect(says(() => races.accept(code, take(judge.domain, d.id, d.link, me)))).toBe('yourself');
    races.accept(code, take(judge.domain, d.id, d.link, friend)); expect(says(() => races.accept(code, take(judge.domain, d.id, d.link, friend)))).toBe('used'); expect(says(() => races.accept(code, take(judge.domain, d.id, d.link, other)))).toBe('taken');
    expect(says(() => races.answer(code, land(judge.domain, d.id, fast, other)))).toBe('Not signed'); expect(races.answer(code, land(judge.domain, d.id, splat, friend))).toMatchObject({ winner: 'a', b: { end: { time: null } } });
    expect(races.answer(code, land(judge.domain, d.id, fast, friend))).toMatchObject({ winner: 'a', b: { end: { time: null } } }); races.close(); // the first landing stands
  });
  it('turns away jumps nobody signed, crashes, and other levels', () => {
    const { judge, races } = table(), { body } = dare(judge.domain, 1, slow, me);
    for (const bad of [{ ...body, rec: fast }, { ...body, level: 2 }, { ...body, sig: 'f'.repeat(128) }, { ...body, key: 'zz' }, { ...body, level: 10 }, { ...body, name: ' ' }, { ...body, rec: null }, dare(new Uint8Array(32), 1, slow, me).body, dare(judge.domain, 1, splat, me).body, {}]) expect(says(() => races.start(bad))).not.toBe('fine');
    expect(says(() => races.view('AAAAAA'))).toBe('No such race'); races.close();
  });
  it('closes after a day, and a friend who never lands has lost', async () => {
    const { judge, clock, races } = table(), d = dare(judge.domain, 1, slow, me), e = dare(judge.domain, 1, fast, me), a = races.start(d.body).code, b = races.start(e.body).code;
    judge.next = hex(e.id); judge.at.set(hex(d.id), { over: false, winner: null, friend: null, answered: false }); races.accept(a, take(judge.domain, d.id, d.link, friend)); await races.work();
    clock.t += JUMP_WITHIN + 1; expect(races.view(a)).toMatchObject({ state: 'over', winner: 'a', checked: false }); expect(says(() => races.answer(a, land(judge.domain, d.id, fast, friend)))).toBe('late');
    Object.assign(judge.at.get(hex(d.id))!, { over: true, winner: 'a' }); clock.t += JUMP_WITHIN; await races.work(); expect(races.view(a)).toMatchObject({ winner: 'a', checked: true, proof: null });
    clock.t += OPEN_FOR; expect(races.view(b)).toMatchObject({ state: 'over', winner: null }); expect(says(() => races.accept(b, take(judge.domain, e.id, e.link, friend)))).toBe('late'); races.close();
  });
  it('keeps trying while the referee is out of reach, without sending anything twice', async () => {
    const { judge, clock, races } = table(), d = dare(judge.domain, 1, slow, me); judge.next = hex(d.id); judge.down = true;
    const { code } = races.start(d.body); races.accept(code, take(judge.domain, d.id, d.link, friend)); races.answer(code, land(judge.domain, d.id, fast, friend)); await races.work(); expect(judge.log).toEqual([]);
    judge.down = false; judge.swallow = true; for (let k = 0; k < 8; k++) { clock.t += 60_000; await races.work(); }
    expect(judge.log).toEqual(['start', 'accept', 'answer']); expect(races.view(code)).toMatchObject({ winner: 'b', checked: true }); races.close();
  });
  it('leaves a race with the referee it began with, even when a new one has come since', async () => {
    const { judge, races } = table(), was = judge.domain, d = dare(was, 1, slow, me); judge.next = hex(d.id); const { code } = races.start(d.body); judge.contract = 'C2';
    expect(races.view(code).domain).toBe(hex(was)); expect(races.rules().domain).toBe(hex(judge.domain)); expect(says(() => races.accept(code, take(judge.domain, d.id, d.link, friend)))).toBe('link');
    races.accept(code, take(was, d.id, d.link, friend)); races.answer(code, land(was, d.id, fast, friend)); const seen: string[] = [], start = judge.start.bind(judge); judge.start = (...a) => { seen.push(a[0]); return start(...a); }; await races.work(); expect(seen).toEqual(['C1']); expect(races.view(code)).toMatchObject({ checked: true, failed: false }); races.close();
  });
  it('says so when the referee turns something down for good', async () => {
    const { judge, races } = table(), d = dare(judge.domain, 1, slow, me); judge.next = hex(d.id); judge.accept = () => Promise.reject(new Refused(-1)); judge.answer = () => Promise.reject(new Refused(9));
    const { code } = races.start(d.body); races.accept(code, take(judge.domain, d.id, d.link, friend)); races.answer(code, land(judge.domain, d.id, fast, friend)); await races.work(); expect(races.view(code)).toMatchObject({ state: 'over', checked: false, failed: true }); races.close();
  });
  it('rings only when there is something to do', async () => {
    const judge = new Pretend(), clock = { t: 1_800_000_000_000 }, rings: number[] = [], races = new Races(open(':memory:'), judge, () => clock.t, { set: due => { rings.push(due); }, stop() {} }), d = dare(judge.domain, 1, slow, me); judge.down = true;
    const { code } = races.start(d.body); races.accept(code, take(judge.domain, d.id, d.link, friend)); races.answer(code, land(judge.domain, d.id, fast, friend)); await races.work(1); expect(rings.at(-1)).toBeGreaterThan(clock.t); races.close();
  });
  it('carries on when a step never comes back', async () => {
    const judge = new Pretend(), clock = { t: 1_800_000_000_000 }, rings: number[] = [], races = new Races(open(':memory:'), judge, () => clock.t, { set: due => { rings.push(due); }, stop() {} }), d = dare(judge.domain, 1, slow, me); judge.next = hex(d.id);
    const { code } = races.start(d.body), start = judge.start.bind(judge); judge.start = () => new Promise(() => {}); void races.work(1); expect(rings.at(-1)).toBeGreaterThan(clock.t); // it will be looked at again
    races.accept(code, take(judge.domain, d.id, d.link, friend)); races.answer(code, land(judge.domain, d.id, fast, friend)); judge.start = start; await races.work(1); expect(judge.log).toEqual([]);
    clock.t += 61_000; const before = rings.length; races.nudge(); expect(rings.length).toBe(before + 1); for (let i = 0; i < 3; i++) await races.work(1); expect(races.view(code)).toMatchObject({ checked: true }); races.close();
  });
  it('plays on the very levels the contract has', () => {
    const kept = readFileSync('contract/data/jumps.txt', 'utf8').split('\n').filter(l => l.startsWith('L ')); expect(kept.length).toBe(RACES.length); RACES.forEach((l, k) => expect(level(makeCity(l)) === kept[k].slice(2), l.name).toBe(true));
  });
});
