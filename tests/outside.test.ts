import { describe, expect, it } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { makeCity } from '../src/city';
import { LEVELS } from '../src/levels';
import { clear } from '../src/outside';

describe('the outside camera', () => {
  it('stops at walls and sees along open streets', () => {
    for (const city of LEVELS.map(makeCity)) {
      const b = city.boxes.find(k => k.kind === 'tower' && k.y - k.hy < 1 && !city.boxes.some(o => o.y - o.hy < 3 && Math.abs(k.x + k.hx + 1.7 - o.x) < o.hx + 1.8 && Math.abs(k.z - o.z) < o.hz + 0.5 && o !== k && o.x > k.x))!, from = new Vector3(b.x + b.hx + 3, 2, b.z);
      expect(clear(city, from, new Vector3(-1, 0, 0), 9)).toBeCloseTo(2.6, 5);
      expect(clear(city, new Vector3(0, 2, 0), new Vector3(0, 0, 1), 5)).toBe(5);
    }
  });
});
