// Things that cross a gap between two walls of rock: natural arches and rope bridges.
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Material } from '@babylonjs/core/Materials/material';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { noise } from './canyon';
import type { Box } from './city';
import { Solids, type V } from './shapes';
import type { Surfaces } from './surfaces';

/** Makes sheets of points, rows by columns, facing wherever `out` says. `round`: the last column meets the first. */
export const sheets = (scene: Scene) => (name: string, rows: V[][], uv: (j: number, i: number) => [number, number], tint: (p: V) => V | [...V, number], out: (p: V) => V, m: Material, round = false) => {
  const n = rows[0].length, p = rows.flat(2), u: number[] = [], c: number[] = [], idx: number[] = [], nor: number[] = [];
  rows.forEach((row, j) => row.forEach((q, i) => { u.push(...uv(j, i)); const t = tint(q); c.push(t[0], t[1], t[2], t[3] ?? 1); if (j + 1 < rows.length && i + 1 < n) { const a = j * n + i; idx.push(a, a + 1, a + n + 1, a, a + n + 1, a + n); } }));
  VertexData.ComputeNormals(p, idx, nor); let agree = 0; rows.flat().forEach((q, k) => { const o = out(q); agree += nor[k * 3] * o[0] + nor[k * 3 + 1] * o[1] + nor[k * 3 + 2] * o[2]; });
  if (agree < 0) { for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]]; for (let k = 0; k < nor.length; k++) nor[k] = -nor[k]; }
  if (round) for (let j = 0; j < rows.length; j++) for (let q = 0; q < 3; q++) { const a = (j * n) * 3 + q, b = (j * n + n - 1) * 3 + q; nor[a] = nor[b] = (nor[a] + nor[b]) / 2; }
  const d = new VertexData(); d.positions = p; d.normals = nor; d.uvs = u; d.colors = c; d.indices = idx; const mesh = new Mesh(name, scene); d.applyToMesh(mesh); mesh.material = m; mesh.isPickable = false; mesh.freezeWorldMatrix(); return mesh;
};

interface Spans { scene: Scene; boxes: Box[]; surf: Surfaces; casters: Mesh[]; seed: number; r: () => number; rock: Material; /** Metres covered by one copy of the rock photo. */ size: number; /** Where a rope bridge is tied, left and right. */ ends(b: Box): [number, number]; tint(y: number, x: number, z: number, light: number): V }
/** As big as the solids you can hit. */
export function makeSpans({ scene, boxes, surf, casters, seed, r, rock, size, ends, tint }: Spans) {
  const sheet = sheets(scene);
  const wood = new Solids(3, 3), rope = new Solids();
  for (const b of boxes) {
    if (b.kind === 'arch') {
      const L = 60, N = 32, cut = 5, girth = [0]; for (let q = 1; q <= N; q++) { const p = (k: number) => { const a = (k % N) / N * Math.PI * 2, f = (v: number) => Math.sign(v) * Math.abs(v) ** 0.42; return [f(Math.sin(a)) * b.hy, f(Math.cos(a)) * b.hz]; }, [y0, z0] = p(q - 1), [y1, z1] = p(q); girth.push(girth[q - 1] + Math.hypot(y1 - y0, z1 - z0)); }
      const laps = Math.max(1, Math.round(girth[N] / size)), rows = Array.from({ length: L + 1 }, (_, i) => { const x = b.x - b.hx + (i / L) * b.hx * 2; return Array.from({ length: N + 1 }, (_, q): V => {
        const a = (q % N) / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), sq = (v: number) => Math.sign(v) * Math.abs(v) ** 0.42, j = 0.93 + 0.1 * noise(x / 6 + c * 1.5, s * 2 + b.y, seed + 120) + 0.05 * noise(x / 1.9 + c * 3, s * 4 + b.y, seed + 121), thick = Math.max(0, Math.abs(x - b.x) - cut) / 30; // flares where it meets the wall
        return [x, b.y + sq(s) * b.hy * j * (1 + (s < 0 ? thick * thick * 9 : 0)), b.z + sq(c) * b.hz * j * (1 + (s < 0 ? thick * 0.25 : 0))]; }); });
      casters.push(sheet('arch', rows, (i, q) => [i / L * b.hx * 2 / size, girth[q] / girth[N] * laps], q => tint(q[1], q[0], q[2], q[1] > b.y ? 1.05 : 0.55), q => [0, q[1] - b.y, q[2] - b.z], rock, true));
    } else if (b.kind === 'rope') {
      const [lo, hi] = ends(b); for (let x = lo; x < hi; x += 0.46) wood.box(x, b.y + 0.42 + (r() - 0.5) * 0.05, b.z, 0.36, 0.09, b.hz * 1.9 + (r() - 0.5) * 0.15, [0.1 + r() * 0.05, 0.06 + r() * 0.025, 0.035]);
      for (const s of [-1, 1]) { for (const [h, w] of [[0.38, 0.09], [1.25, 0.07], [0.8, 0.04]]) rope.box((lo + hi) / 2, b.y + h, b.z + s * b.hz * 0.95, hi - lo, w, w, [0.2, 0.014, 0.008]); for (let x = lo; x < hi; x += 1.5) rope.box(x, b.y + 0.4, b.z + s * b.hz * 0.95, 0.04, 0.88, 0.04, [0.2, 0.014, 0.008]); }
    }
  }
  casters.push(wood.mesh('planks', scene, surf.flat('planks', Color3.White(), 0.85)), rope.mesh('ropes', scene, surf.flat('ropes', Color3.White(), 0.8)));
}
