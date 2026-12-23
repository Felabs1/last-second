// The parachute: a skydiver's wing. Nine cells, open at the front, that the wind blows up from
// the middle outwards; lines gathered through a slider that comes down as it opens. When you
// have landed the air goes out of it and it drops in a heap on the ground.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Material } from '@babylonjs/core/Materials/material';
import type { Scene } from '@babylonjs/core/scene';

export type P3 = [number, number, number];
const CELLS = 9, ACROSS = 8, LINE = 5.1, HALF = 0.76, CHORD = 2.8, THICK = 0.36;
const CUTS = [0, 0.03, 0.08, 0.16, 0.28, 0.42, 0.58, 0.75, 0.9, 1]; // how far back along the wing
const clamp = (v: number) => Math.max(0, Math.min(1, v)), smooth = (v: number) => { const c = clamp(v); return c * c * (3 - 2 * c); }, mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ORANGE: P3 = [0.66, 0.13, 0.015], CREAM: P3 = [0.66, 0.63, 0.57], INK: P3 = [0.035, 0.04, 0.055];
const DYE = [ORANGE, ORANGE, CREAM, ORANGE, INK, ORANGE, CREAM, ORANGE, ORANGE];

export interface Pose {
  x: number; y: number; z: number; tilt: number; roll: number;
  /** 0 packed, 1 flying. */ open: number;
  /** 0 flying, 1 in a heap on the ground. */ sink: number;
  /** Height of the ground, and which way the wing falls. */ floor: number; awayX: number; awayZ: number;
  t: number;
}

export class Parachute {
  readonly root: TransformNode;
  private wing: Mesh; private lines: Mesh; private wp: Float32Array; private wn: Float32Array; private wi: number[]; private lp: Float32Array; private ln: Float32Array;
  private pose!: Pose;

  constructor(scene: Scene, cloth: Material, cord: Material, colour: P3 = ORANGE) {
    const dye = DYE.map(d => d === ORANGE ? colour : d);
    this.root = new TransformNode('parachute', scene);
    const n = CUTS.length, cols = ACROSS + 1, ix: number[] = [], col: number[] = [], uv: number[] = [];
    // Each cell: top skin, bottom skin, dark mouth. Then two end panels and the slider.
    for (let c = 0; c < CELLS; c++) for (let part = 0; part < 3; part++) {
      const rows = part === 2 ? 3 : n, base = col.length / 4;
      for (let a = 0; a < cols; a++) for (let r = 0; r < rows; r++) {
        const seam = a === 0 || a === ACROSS ? 0.62 : 1, k = part === 2 ? (r === 1 ? 0.06 : 0.3) : part === 1 ? 1.15 : 1; col.push(dye[c][0] * k * seam, dye[c][1] * k * seam, dye[c][2] * k * seam, 1); uv.push(a / ACROSS, part === 2 ? 0 : CUTS[r] * 3);
        if (a < ACROSS && r < rows - 1) { const q = base + a * rows + r; if (part) ix.push(q, q + 1, q + rows, q + 1, q + rows + 1, q + rows); else ix.push(q, q + rows, q + 1, q + 1, q + rows, q + rows + 1); }
      }
    }
    for (let e = 0; e < 2; e++) { const base = col.length / 4; for (let r = 0; r < n; r++) for (let k = 0; k < 3; k++) { col.push(...(k === 2 ? CREAM : colour), 1); uv.push(k / 2, CUTS[r] * 3); if (r < n - 1 && k < 2) { const q = base + r * 3 + k; ix.push(q, q + 1, q + 3, q + 1, q + 4, q + 3); } } }
    { const base = col.length / 4; for (let a = 0; a < 5; a++) for (let b = 0; b < 4; b++) { col.push(...INK, 1); uv.push(a, b); if (a < 4 && b < 3) { const q = base + a * 4 + b; ix.push(q, q + 1, q + 4, q + 1, q + 5, q + 4); } } }
    this.wp = new Float32Array(col.length / 4 * 3); this.wn = new Float32Array(this.wp.length); this.wi = ix; this.wn.fill(0.577);
    this.wing = this.mesh('wing', scene, this.wp, this.wn, ix, cloth, col, uv);
    // Ten ribs with four lines each, joining in pairs; four gathered lines; four straps to the shoulders; two brakes.
    const count = 10 * 6 + 4 + 4 + 2, li: number[] = []; for (let k = 0; k < count; k++) for (let s = 0; s < 3; s++) { const a = k * 6 + s, b = k * 6 + (s + 1) % 3; li.push(a, b, a + 3, b, b + 3, a + 3); }
    this.lp = new Float32Array(count * 18); this.ln = new Float32Array(this.lp.length).fill(0.577); this.lines = this.mesh('lines', scene, this.lp, this.ln, li, cord);
    this.hide();
  }

  private mesh(name: string, scene: Scene, p: Float32Array, n: Float32Array, i: number[], m: Material, c?: number[], uv?: number[]) {
    const v = new VertexData(), k = new Mesh(name, scene); v.positions = p; v.normals = n; v.indices = i; if (c) v.colors = c; if (uv) v.uvs = uv; v.applyToMesh(k, true);
    k.material = m; k.parent = this.root; k.alwaysSelectAsActiveMesh = true; k.isPickable = false; k.receiveShadows = true; return k;
  }
  get cloth() { return this.wing; }
  hide() { this.root.setEnabled(false); }

  /** From flying shape to where it is as it falls over and settles. Everything goes through here, so nothing comes apart. */
  private settle(p: P3, crumple: number): P3 {
    const { sink, awayX, awayZ, floor, y, t } = this.pose; if (!sink) return p;
    const turn = smooth(sink * 1.15) * 1.62, along = p[0] * awayX + p[2] * awayZ, c = Math.cos(turn), s = Math.sin(turn), up = p[1];
    const far = along * c + up * s, high = up * c - along * s, flat = smooth((sink - 0.4) / 0.6), low = floor - y + 0.05;
    const heap = 0.05 + 0.3 * Math.abs(Math.sin(p[0] * 2.3 + crumple * 5) * Math.cos(along * 2.9 + p[0] * 1.1)) + 0.05 * Math.sin(t * 2 + p[0] * 3) * (1 - flat * 0.6);
    const reach = far - s * flat * 1.1 + along * flat * 0.75, dx = (reach - along) * awayX, dz = (reach - along) * awayZ, side = 1 - flat * 0.22;
    const nx = p[0] + dx, nz = p[2] + dz, a = nx * awayX + nz * awayZ, ox = nx - a * awayX, oz = nz - a * awayZ; // gathers sideways as it crumples
    return [a * awayX + ox * side, Math.max(low + heap * Math.min(1, sink * 1.6) * crumple, mix(high, low + heap * crumple, flat)), a * awayZ + oz * side];
  }

  update(pose: Pose) {
    this.pose = pose; const { root } = this, { open, sink, t } = pose; root.setEnabled(true); root.position.set(pose.x, pose.y, pose.z); root.rotation.set(pose.tilt, 0, pose.roll);
    const air = 1 - smooth(sink * 1.8), total = CELLS * ACROSS, length = LINE * mix(0.72, 1, smooth(open * 2.4));
    // The middle opens first. Add up how wide each strip is to find the angle of every column.
    const angle: number[] = [], full: number[] = []; let sum = 0;
    for (let k = 0; k <= total; k++) { const u = Math.abs(k / total * 2 - 1), f = smooth(open * 1.7 - u * 0.7); full.push(f); angle.push(sum); sum += mix(0.1, 1, f) * HALF * 2 / total; }
    const mid = sum / 2;
    /** v: 0 front, 1 back. side: 1 top skin, 0 bottom skin. */
    const skin = (k: number, v: number, side: number, puff = 1): P3 => {
      const u = k / total * 2 - 1, f = full[k], cell = (k % ACROSS) / ACROSS, w = angle[k] - mid, chord = CHORD * (1 - 0.2 * u * u) * mix(0.5, 1, f);
      const fat = THICK * mix(0.25, 1, f) * mix(0.15, 1, air), hump = 2.6 * Math.sqrt(Math.min(1, v * 1.04 + 0.03)) * (1 - v) ** 0.95;
      const blow = (Math.sin(cell * Math.PI) * 0.055 + Math.abs(Math.sin(cell * Math.PI * 2)) * 0.03) * f * air * puff * Math.min(1, (1 - v) * 5 + 0.15);
      const loose = 1 - f, flap = (Math.sin(t * 27 + k * 0.9 + v * 6) * 0.06 + Math.sin(k * 2.4 + v * 3) * 0.2) * loose + Math.sin(t * 13 + u * 9 + v * 5) * 0.012 * v * air;
      const r = length + (side ? fat * hump * 0.95 + blow : -blow * 0.8 - 0.02 * hump) + flap;
      return [Math.sin(w) * r, Math.cos(w) * r - (v - 0.3) * 0.12, chord * (0.32 - v) + (side ? 0 : -0.09 * (1 - v) ** 6) + Math.sin(k * 1.9) * 0.16 * loose];
    };
    const p = this.wp, n = CUTS.length; let o = 0; const put = (q: P3, crumple: number) => { const s = this.settle(q, crumple); p[o++] = s[0]; p[o++] = s[1]; p[o++] = s[2]; };
    for (let c = 0; c < CELLS; c++) for (let part = 0; part < 3; part++) for (let a = 0; a <= ACROSS; a++) {
      const k = c * ACROSS + a;
      if (part < 2) for (let r = 0; r < n; r++) put(skin(k, CUTS[r], 1 - part), part ? 0.75 : 1);
      else { const hi = skin(k, 0, 1), lo = skin(k, 0, 0), deep = Math.sin(a / ACROSS * Math.PI) ** 0.5 * 0.5; put(hi, 1); put([(hi[0] + lo[0]) / 2, (hi[1] + lo[1]) / 2, (hi[2] + lo[2]) / 2 - deep], 0.85); put(lo, 0.75); }
    }
    for (const k of [0, total]) for (let r = 0; r < n; r++) { const hi = skin(k, CUTS[r], 1), lo = skin(k, CUTS[r], 0), drop = 0.42 * Math.sin(Math.min(1, CUTS[r] * 1.15 + 0.1) * Math.PI) ** 0.6 * full[k]; put(hi, 1); put(lo, 0.75); put([lo[0] * 1.004, lo[1] - drop, lo[2]], 0.5); }
    // The slider holds the lines together at the wing, then rides down them.
    const down = smooth((open - 0.35) / 0.65), sy = mix(length * 0.9, 1.02, down), sx = mix(0.2, 0.3, down), sz = mix(0.12, 0.2, down);
    const corner = (i: number, j: number): P3 => [(i ? 1 : -1) * sx, sy, (j ? -1 : 1) * sz + 0.05];
    for (let a = 0; a < 5; a++) for (let b = 0; b < 4; b++) { const e = a / 4 * 2 - 1, g = b / 3 * 2 - 1; put([e * sx * 1.05, sy + 0.07 * (1 - e * e) * (1 - g * g) + Math.sin(t * 19 + a * 2 + b) * 0.008, -g * sz * 1.05 + 0.05], 0.2); }

    const l = this.lp; let m = 0; const cord = (from: P3, to: P3, w: number) => {
      const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2], d = Math.hypot(dx, dy, dz) || 1, ax = Math.abs(dy / d) > 0.9 ? 1 : 0, ay = 1 - ax;
      let ux = -dz * ay, uy = dz * ax, uz = dx * ay - dy * ax; const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
      const vx = (dy * uz - dz * uy) / d, vy = (dz * ux - dx * uz) / d, vz = (dx * uy - dy * ux) / d;
      for (const q of [from, to]) for (let s = 0; s < 3; s++) { const g = s * 2.0944, cu = Math.cos(g) * w, sv = Math.sin(g) * w; l[m++] = q[0] + ux * cu + vx * sv; l[m++] = q[1] + uy * cu + vy * sv; l[m++] = q[2] + uz * cu + vz * sv; }
    };
    const fold = (q: P3, c = 0.3) => this.settle(q, c), corners = [0, 1, 2, 3].map(k => corner(k >> 1, k & 1));
    for (let rib = 0; rib <= CELLS; rib++) {
      const k = rib * ACROSS, right = rib * 2 > CELLS ? 1 : 0;
      for (let back = 0; back < 2; back++) {
        const tie = corners[right * 2 + back], a = skin(k, back ? 0.58 : 0.08, 0), b = skin(k, back ? 0.88 : 0.32, 0), j: P3 = [0, 1, 2].map(i => mix((a[i] + b[i]) / 2, tie[i], 0.42)) as P3, jj = fold(j);
        cord(fold(a, 0.75), jj, 0.0042); cord(fold(b, 0.75), jj, 0.0042); cord(jj, fold(tie, 0.2), 0.0055);
      }
    }
    corners.forEach((q, k) => { const s = k >> 1 ? 1 : -1, strap: P3 = [s * 0.2, 0.52, (k & 1 ? -1 : 1) * 0.05]; const top = fold(strap, 0.1); cord(fold(q, 0.2), top, 0.006); cord(top, [s * 0.17, 0, -0.02], 0.017); });
    for (const s of [0, 1]) { const tail = skin(s ? total - ACROSS * 2 : ACROSS * 2, 1, 0), tie = corners[s * 2 + 1]; cord(fold(tail, 0.75), fold(tie, 0.2), 0.0055); }

    VertexData.ComputeNormals(p, this.wi, this.wn); this.wing.updateVerticesData(VertexBuffer.PositionKind, p); this.wing.updateVerticesData(VertexBuffer.NormalKind, this.wn); this.lines.updateVerticesData(VertexBuffer.PositionKind, l);
  }
}
