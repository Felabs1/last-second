import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Material } from '@babylonjs/core/Materials/material';
import type { Scene } from '@babylonjs/core/scene';

export type V = [number, number, number];
export type Tint = number | V;
const rgb = (t: Tint): V => typeof t === 'number' ? [t, t, t] : t;

/** Collects many solids into one mesh, so a whole city is a handful of draws. Textures are laid out in metres. */
export class Solids {
  p: number[] = []; n: number[] = []; u: number[] = []; c: number[] = []; i: number[] = [];
  /** Where in the texture the next wall starts, so no two buildings show the same windows. */
  shift: [number, number] = [0, 0];
  /** tu, tv: metres covered by one copy of the texture. cols, rows: windows on it; walls then show whole windows only. */
  constructor(private tu = 8, private tv = 8, private cols = 0, private rows = 0) {}

  /** shade: how much light reaches each height, so streets sink into shadow. */
  box(x: number, y0: number, z: number, w: number, h: number, d: number, tint: Tint = 1, sides = true, top = true, shade?: (y: number) => number) {
    const a = x - w / 2, b = x + w / 2, e = z - d / 2, f = z + d / 2, y1 = y0 + h;
    if (sides) {
      const cuts = shade ? [y0, ...[6, 18, 45, 100, 200].filter(q => q > y0 + 1 && q < y1 - 1), y1] : [y0, y1];
      for (let k = 0; k + 1 < cuts.length; k++) {
        const lo = cuts[k], hi = cuts[k + 1], span: [number, number] = [(lo - y0) / h, (hi - y0) / h], light: [number, number] = shade ? [shade(lo), shade(hi)] : [1, 1];
        this.quad([[a, lo, e], [b, lo, e], [b, hi, e], [a, hi, e]], [0, 0, -1], w, h, tint, light, span);
        this.quad([[b, lo, f], [a, lo, f], [a, hi, f], [b, hi, f]], [0, 0, 1], w, h, tint, light, span);
        this.quad([[a, lo, f], [a, lo, e], [a, hi, e], [a, hi, f]], [-1, 0, 0], d, h, tint, light, span);
        this.quad([[b, lo, e], [b, lo, f], [b, hi, f], [b, hi, e]], [1, 0, 0], d, h, tint, light, span);
      }
    }
    if (top) this.quad([[a, y1, e], [b, y1, e], [b, y1, f], [a, y1, f]], [0, 1, 0], w, d, tint);
  }
  under(x: number, y: number, z: number, w: number, d: number, tint: Tint = 1) {
    this.quad([[x - w / 2, y, z - d / 2], [x + w / 2, y, z - d / 2], [x + w / 2, y, z + d / 2], [x - w / 2, y, z + d / 2]], [0, -1, 0], w, d, tint);
  }
  /** A box that narrows towards the top. */
  taper(x: number, y0: number, z: number, w0: number, d0: number, h: number, w1: number, d1: number, tint: Tint = 1, dz = 0) {
    const lo: V[] = [[-w0 / 2, 0, -d0 / 2], [w0 / 2, 0, -d0 / 2], [w0 / 2, 0, d0 / 2], [-w0 / 2, 0, d0 / 2]], hi: V[] = [[-w1 / 2, h, dz - d1 / 2], [w1 / 2, h, dz - d1 / 2], [w1 / 2, h, dz + d1 / 2], [-w1 / 2, h, dz + d1 / 2]];
    const at = (v: V): V => [v[0] + x, v[1] + y0, v[2] + z];
    for (let k = 0; k < 4; k++) {
      const m = (k + 1) % 4, q = [lo[k], lo[m], hi[m], hi[k]].map(at), sx = [0, 1, 0, -1][k], sz = [-1, 0, 1, 0][k], lean = k % 2 ? (w0 - w1) / 2 : (d0 - d1) / 2, l = Math.hypot(h, lean);
      this.quad(q, [sx * h / l, lean / l, sz * h / l], k % 2 ? d0 : w0, h, tint);
    }
    this.quad(hi.map(at), [0, 1, 0], w1, d1, tint);
  }
  quad(v: V[], n: V, w: number, h: number, tint: Tint, light: [number, number] = [1, 1], span: [number, number] = [0, 1]) {
    const fit = (m: number, t: number, k: number) => k ? Math.max(1, Math.round((m / t) * k)) / k : m / t, U = fit(w, this.tu, this.cols), W = fit(h, this.tv, this.rows), [u0, v0] = this.shift;
    this.face(v, n, [[u0, v0 + W * span[0]], [u0 + U, v0 + W * span[0]], [u0 + U, v0 + W * span[1]], [u0, v0 + W * span[1]]], tint, light);
  }
  face(v: V[], n: V, uv: [number, number][], tint: Tint, light: [number, number] = [1, 1]) {
    const s = this.p.length / 3, t = rgb(tint);
    v.forEach((q, k) => { const f = light[k > 1 ? 1 : 0]; this.p.push(...q); this.n.push(...n); this.u.push(...uv[k]); this.c.push(t[0] * f, t[1] * f, t[2] * f, 1); });
    // Match Babylon's winding: (p0-p1) x (p2-p1) must point along the normal.
    const [A, B, C] = v, l: V = [A[0] - B[0], A[1] - B[1], A[2] - B[2]], m: V = [C[0] - B[0], C[1] - B[1], C[2] - B[2]];
    const dot = (l[1] * m[2] - l[2] * m[1]) * n[0] + (l[2] * m[0] - l[0] * m[2]) * n[1] + (l[0] * m[1] - l[1] * m[0]) * n[2];
    if (dot > 0) this.i.push(s, s + 1, s + 2, s, s + 2, s + 3); else this.i.push(s, s + 2, s + 1, s, s + 3, s + 2);
  }
  /** A smooth skin stretched over a row of outlines: car bodies, people, tanks. */
  loft(rings: V[][], tint: Tint, each?: Tint[]) {
    const s = this.p.length / 3, n = rings[0].length, mid = rings.map(r => r.reduce<V>((a, q) => [a[0] + q[0] / n, a[1] + q[1] / n, a[2] + q[2] / n], [0, 0, 0]));
    const all = [...rings.flat(), mid[0], mid[rings.length - 1]], centre = mid.reduce<V>((a, q) => [a[0] + q[0] / mid.length, a[1] + q[1] / mid.length, a[2] + q[2] / mid.length], [0, 0, 0]), nor = all.map(() => [0, 0, 0]);
    const tri = (a: number, b: number, c: number, from: V) => {
      const [A, B, C] = [all[a], all[b], all[c]], l = [A[0] - B[0], A[1] - B[1], A[2] - B[2]], m = [C[0] - B[0], C[1] - B[1], C[2] - B[2]];
      let x = l[1] * m[2] - l[2] * m[1], y = l[2] * m[0] - l[0] * m[2], z = l[0] * m[1] - l[1] * m[0];
      if (x * ((A[0] + B[0] + C[0]) / 3 - from[0]) + y * ((A[1] + B[1] + C[1]) / 3 - from[1]) + z * ((A[2] + B[2] + C[2]) / 3 - from[2]) < 0) { [b, c] = [c, b]; x = -x; y = -y; z = -z; }
      for (const k of [a, b, c]) { nor[k][0] += x; nor[k][1] += y; nor[k][2] += z; }
      this.i.push(s + a, s + b, s + c);
    };
    for (let r = 0; r + 1 < rings.length; r++) for (let k = 0; k < n; k++) {
      const a = r * n + k, b = r * n + (k + 1) % n, from: V = [(mid[r][0] + mid[r + 1][0]) / 2, (mid[r][1] + mid[r + 1][1]) / 2, (mid[r][2] + mid[r + 1][2]) / 2];
      tri(a, b, a + n, from); tri(b, b + n, a + n, from);
    }
    const last = (rings.length - 1) * n; for (let k = 0; k < n; k++) { tri(all.length - 2, k, (k + 1) % n, centre); tri(all.length - 1, last + k, last + (k + 1) % n, centre); }
    all.forEach((q, k) => { const l = Math.hypot(...nor[k]) || 1, r = k < rings.length * n ? Math.floor(k / n) : k === all.length - 2 ? 0 : rings.length - 1; this.p.push(...q); this.n.push(nor[k][0] / l, nor[k][1] / l, nor[k][2] / l); this.u.push(0, 0); this.c.push(...rgb(each ? each[r] : tint), 1); });
  }
  mesh(name: string, scene: Scene, mat: Material, still = true) {
    const d = new VertexData(); d.positions = this.p; d.normals = this.n; d.uvs = this.u; d.colors = this.c; d.indices = this.i;
    const m = new Mesh(name, scene); if (this.i.length) d.applyToMesh(m); m.material = mat; m.isPickable = false; if (still) m.freezeWorldMatrix(); return m;
  }
}

/** An outline for loft: round at power 2, squarer above it. Lies flat (axis y) or faces along x or z. */
export function outline(axis: 'x' | 'y' | 'z', c: V, a: number, b: number, n = 10, power = 2): V[] {
  return Array.from({ length: n }, (_, k) => {
    const t = ((k + 0.5) / n) * Math.PI * 2, s = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 2 / power), p = s(Math.cos(t)) * a, q = s(Math.sin(t)) * b;
    return axis === 'y' ? [c[0] + p, c[1], c[2] + q] : axis === 'z' ? [c[0] + p, c[1] + q, c[2]] : [c[0], c[1] + q, c[2] + p];
  });
}
