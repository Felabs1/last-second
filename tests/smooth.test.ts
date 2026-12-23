import { describe, expect, it } from 'vitest';
import { pack } from '../src/near';
import { Smooth } from '../src/smooth';

/** Plays 1200 frames on a device where a frame takes `cost(step)` milliseconds. */
const play = (cost: (step: number) => number, start = 0) => { const seen: number[] = [], s = new Smooth(4, start, k => seen.push(k)); for (let k = 0; k < 1200; k++) s.frame(cost(s.step)); return { step: s.step, seen }; };
describe('keeping it smooth', () => {
  it('leaves a fast device alone', () => expect(play(() => 16.7)).toEqual({ step: 0, seen: [0] }));
  it('goes down only as far as it must', () => expect(play(k => [40, 28, 17, 12][k]).step).toBe(2));
  it('stops at the bottom', () => expect(play(k => 60 - k * 8).step).toBe(3));
  it('puts the sharpness back when it was not the trouble', () => expect(play(() => 33.3).step).toBe(0));
  it('takes no notice of one long pause', () => { const s = new Smooth(4, 0, () => {}); for (let k = 0; k < 300; k++) s.frame(k % 40 ? 16 : 200); expect(s.step).toBe(0); });
});
describe('drawing only what is near', () => {
  it('splits the copies between near and far, and keeps each with its own numbers', () => {
    const spots = [0, 50, 200, 10].map(x => ({ x, y: 0, z: 0 })), all = new Float32Array([1, 2, 3, 4]), now = all.slice(), eye = { x: 0, y: 0, z: 0 };
    expect(pack(spots, eye, 60, [{ size: 1, all, now }])).toBe(3); expect([...now.subarray(0, 3)]).toEqual([1, 2, 4]); expect(pack(spots, eye, 60, [{ size: 1, all, now }], true)).toBe(1); expect(now[0]).toBe(3);
  });
});
