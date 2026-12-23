// Things there are many of are only drawn in full where you can see the detail.
// From 800 metres up, a street lamp is less than a dot, yet costs as much as one beside you.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

/** One value per copy for every number in `size`: 16 for where it is, 4 for its colour. */
interface Part { kind: 'matrix' | 'color'; size: number; all: Float32Array; now: Float32Array }
/** Picks the copies that count as near and packs them to the front. Returns how many. */
export function pack(spots: { x: number; y: number; z: number }[], eye: { x: number; y: number; z: number }, range: number, parts: Pick<Part, 'size' | 'all' | 'now'>[], beyond = false) {
  let n = 0;
  spots.forEach((s, k) => { const near = (s.x - eye.x) ** 2 + (s.y - eye.y) ** 2 + (s.z - eye.z) ** 2 < range * range; if (near === beyond) return; for (const p of parts) p.now.set(p.all.subarray(k * p.size, (k + 1) * p.size), n * p.size); n++; });
  return n;
}
/** One mesh with many copies, of which only those within `range` are drawn, or with `beyond` only the rest. */
export class Near {
  private parts: Part[]; private at = NaN;
  constructor(private mesh: Mesh, private spots: { x: number; y: number; z: number }[], private range: number, matrix: Float32Array, color?: Float32Array, private beyond = false) {
    this.parts = [{ kind: 'matrix' as const, size: 16, all: matrix, now: matrix.slice() }, ...(color ? [{ kind: 'color' as const, size: 4, all: color, now: color.slice() }] : [])];
    for (const p of this.parts) mesh.thinInstanceSetBuffer(p.kind, p.now, p.size, false);
  }
  look(eye: Vector3) {
    const key = eye.x + eye.y * 1e3 + eye.z * 1e6; if (key === this.at) return; this.at = key; let n = pack(this.spots, eye, this.range, this.parts, this.beyond);
    if (!n) { this.parts[0].now.fill(0, 0, 16); n = 1; } // one copy of no size: Babylon does not like none at all
    this.mesh.thinInstanceCount = n; for (const p of this.parts) this.mesh.thinInstanceBufferUpdated(p.kind);
  }
}
