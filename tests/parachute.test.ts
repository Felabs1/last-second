import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Parachute } from '../src/parachute';

describe('the parachute', () => {
  const scene = new Scene(new NullEngine()), m = new StandardMaterial('m', scene), chute = new Parachute(scene, m, m);
  const shape = (open: number, sink: number) => {
    chute.update({ x: 0, y: 1.4, z: 0, tilt: 0, roll: 0, open, sink, floor: 0, awayX: 0, awayZ: 1, t: 3 });
    const p = [...chute.cloth.getVerticesData(VertexBuffer.PositionKind)!], of = (k: number) => p.filter((_, i) => i % 3 === k);
    const range = (v: number[]) => [Math.min(...v), Math.max(...v)]; expect(p.every(Number.isFinite)).toBe(true); return { x: range(of(0)), y: range(of(1)) };
  };
  it('spreads as it opens', () => { const a = shape(0.1, 0).x, b = shape(1, 0).x; expect(a[1] - a[0]).toBeLessThan(3); expect(b[1] - b[0]).toBeGreaterThan(6.5); });
  it('never goes through the ground and ends up lying on it', () => {
    for (let s = 0; s <= 1; s += 0.05) expect(shape(1, s).y[0]).toBeGreaterThan(-1.4);
    expect(shape(1, 1).y[1]).toBeLessThan(-0.7);
  });
});
