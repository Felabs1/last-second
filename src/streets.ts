// The city you can land in: buildings, roads, traffic, trees and people.
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { BLOCK, PITCH, RINGS, rng, type City } from './city';
import type { Level } from './levels';
import { Near } from './near';
import { Solids, outline, type V } from './shapes';
import { FLATS, FRONTS, type Surfaces } from './surfaces';
import { addProps } from './props';
import { Cars, pickKind, type Car } from './cars';
import { Crowd, PEOPLE, type Walker } from './crowd';

/** What a place needs in order to build itself. Meshes go into `casters` or, if they only catch shadows, `ground`. */
export interface Site { scene: Scene; city: City; level: Level; surf: Surfaces; phone: boolean; casters: Mesh[]; ground: Mesh[]; near: Near[]; soft(): DynamicTexture }
/** A place to land, and everything in it that moves or reacts. */
export interface Stage {
  live(t: number): void;
  room(x: number, z: number, much: number, clear?: number): void;
  people(p: { x: number; z: number }[]): void;
  carAt(x: number, z: number): number;
  /** The landing target has moved here. */
  deck?(x: number, z: number): void;
  /** Somebody fell in the water. */
  splash?(x: number, z: number): void;
  /** Load detailed models; each is handed over once it can cast a shadow. */
  models(ready: (m: Mesh) => void): void;
}
/** A soft round blob, for shadows. */
export function soft(scene: Scene) {
  const t = new DynamicTexture('soft', 64, scene, false), c = t.getContext() as CanvasRenderingContext2D, g = c.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); t.hasAlpha = true; t.update(); return t;
}

export function makeStreets({ scene, city, level, surf, phone, casters, ground, near, soft }: Site): Stage {
  const mat = (name: string, c: Color3, rough = 0.8, metal = 0) => surf.flat(name, c, rough, metal);
  // ---- Buildings
  const fronts = FRONTS.map(f => new Solids(f.w, f.h, f.cols, f.rows)), shops = new Solids(40, 5), stone = new Solids(5, 5), roofs = new Solids(), road = new Solids(7, 7), slabs = new Solids(2.6, 2.6), steel = new Solids(8, 4), paint = new Solids(), r = rng(level.seed + 4);
  const hits = (x: number, z: number, m: number) => city.boxes.some(b => b.kind === 'tower' && b.y - b.hy < 1 && Math.abs(x - b.x) < b.hx + m && Math.abs(z - b.z) < b.hz + m);
  const glassy: V[] = [[1, 1, 1], [1.3, 1.22, 1.08], [0.72, 0.86, 1.02], [1.45, 1.34, 1.16], [1.15, 0.98, 0.82]], walls: V[] = [[0.72, 0.55, 0.5], [0.92, 0.82, 0.76], [1.05, 1.05, 1.03], [0.7, 0.75, 0.8], [1.25, 1.24, 1.18], [0.6, 0.5, 0.5]], sheer: V[] = [[0.75, 1, 1.25], [0.7, 1.05, 1.1], [1.1, 1, 0.85], [0.9, 1, 1.1]];
  const pick = <T,>(list: T[]) => list[Math.floor(r() * list.length)];
  const street = (y: number) => 1 - 0.55 * Math.exp(-Math.max(0, y) / 26), shaft = (y: number) => 1 - 0.55 * Math.exp(-Math.max(0, y) / 90); // light fades towards the bottom
  const turnTo = (k: number) => { const f = FRONTS[k]; fronts[k].shift = [Math.floor(r() * f.cols) / f.cols, Math.floor(r() * f.rows) / f.rows]; return fronts[k]; };
  const rooftop = (x: number, y: number, z: number, w: number, d: number, tint: number) => { // one of four photographed-looking roofs, never the same way round twice
    const nx = Math.ceil(w / 26), nz = Math.ceil(d / 26), cell = Math.floor(r() * 4), cw = w / nx, cd = d / nz;
    for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
      const x0 = x - w / 2 + a * cw, z0 = z - d / 2 + b * cd, U = cw / 52, W = cd / 52, u = (cell % 2) * 0.5 + r() * (0.5 - U), v = (cell > 1 ? 0.5 : 0) + r() * (0.5 - W);
      roofs.face([[x0, y, z0], [x0 + cw, y, z0], [x0 + cw, y, z0 + cd], [x0, y, z0 + cd]], [0, 1, 0], [[u, v], [u + U, v], [u + U, v + W], [u, v + W]], tint);
    }
  };
  const tank = (x: number, y: number, z: number) => { // wooden water tank on legs
    for (const a of [-0.8, 0.8]) for (const b of [-0.8, 0.8]) stone.box(x + a, y, z + b, 0.12, 1, 0.12, 0.2);
    stone.loft([0.9, 1, 2.45, 2.5, 2.95].map((h, k) => outline('y', [x, y + h, z], [1.15, 1.2, 1.15, 1.3, 0.1][k], [1.15, 1.2, 1.15, 1.3, 0.1][k], 12)), 0.5, [[0.3, 0.2, 0.14], [0.36, 0.25, 0.17], [0.4, 0.28, 0.2], [0.22, 0.2, 0.18], [0.24, 0.22, 0.2]]);
  };
  const roofKit = (x: number, y: number, z: number, w: number, d: number) => { // plant on the roof, all under 3 m
    for (const s of [-1, 1]) { stone.box(x, y, z + s * (d / 2 - 0.15), w, 0.9, 0.3, 0.7); stone.box(x + s * (w / 2 - 0.15), y, z, 0.3, 0.9, d, 0.7); }
    const n = 1 + Math.floor(w * d / 220);
    for (let k = 0; k < n; k++) {
      const px = x + (r() - 0.5) * w * 0.7, pz = z + (r() - 0.5) * d * 0.7, kind = r();
      if (kind < 0.35) { const q = 1.6 + r() * 2.2, c = 0.55 + r() * 0.35; stone.box(px, y + 0.25, pz, q, 1.5, q * 1.6, c); for (let f = -0.6; f <= 0.6; f += 0.3) paint.box(px, y + 0.4, pz + f * q, q + 0.04, 1.1, 0.05, 0.1); }
      else if (kind < 0.6) tank(px, y, pz);
      else if (kind < 0.8) { stone.box(px, y, pz, 3, 2.6, 4, pick([0.6, 0.75, 0.5])); paint.box(px + 1.5, y, pz, 0.06, 2, 1, 0.08); }
      else stone.loft([-4, 4].map(q => outline('z', [px, y + 0.7, pz + q], 0.35, 0.35, 8)), 0.75);
    }
  };
  let style = 0, tint = glassy[0];
  for (const b of city.boxes) {
    const w = b.hx * 2, h = b.hy * 2, d = b.hz * 2, y0 = b.y - b.hy;
    if (b.kind === 'tower') {
      const inner = Math.max(Math.abs(b.x), Math.abs(b.z)) < 40, foot = y0 < 1 && h === 14;
      if (y0 < 15) { style = (h < 45 && y0 < 1 && r() < 0.75) ? FLATS : pick([0, 1, 2, 2, 2, 3, 4]); tint = pick(style === FLATS ? walls : style === 2 ? sheer : glassy); } // upper steps match the base
      if (inner) { style = [4, 2, 0, 3][(b.x > 0 ? 1 : 0) + (b.z > 0 ? 2 : 0)]; tint = [glassy[1], sheer[0], glassy[1], glassy[3]][(b.x > 0 ? 1 : 0) + (b.z > 0 ? 2 : 0)]; }
      turnTo(foot ? FLATS : style).box(b.x, y0, b.z, w, h, d, foot ? pick(walls) : tint, true, false, inner ? shaft : street);
      rooftop(b.x, y0 + h, b.z, w, d, 0.8 + r() * 0.35); if (w > 9) roofKit(b.x, y0 + h, b.z, w, d);
      if (y0 < 1 && Math.max(Math.abs(b.x), Math.abs(b.z)) < PITCH * 3.5) { shops.shift = [Math.floor(r() * 8) / 8, 0]; shops.box(b.x, 0.15, b.z, w + 0.5, 5, d + 0.5, 0.85); shops.shift = [0, 0]; stone.box(b.x, 5.15, b.z, w + 0.9, 0.35, d + 0.9, 0.6); stone.under(b.x, 5.15, b.z, w + 0.9, d + 0.9, 0.3); }
      // Cornices and ledges stay inside the collision margin.
      if (h > 10 && y0 + h > 12) { stone.box(b.x, y0 + h - 0.6, b.z, w + 0.8, 0.6, d + 0.8, 0.62, true, false); stone.under(b.x, y0 + h - 0.6, b.z, w + 0.8, d + 0.8, 0.3); }
      if (inner) for (let q = y0 + 43; q < y0 + h - 8; q += 43) { stone.box(b.x, q, b.z, w + 0.7, 0.8, d + 0.7, 0.55); stone.under(b.x, q, b.z, w + 0.7, d + 0.7, 0.3); }
    } else if (b.kind === 'bridge') { steel.box(b.x, y0, b.z, w, h, d); steel.under(b.x, y0, b.z, w, d, 0.8); }
    else { // crane parts as open lattice, the same size as the solid you can hit
      const L = Math.max(w, h, d), ax = L === w ? 0 : L === h ? 1 : 2, W = [w, h, d], O = [b.x, b.y, b.z], o1 = (ax + 1) % 3, o2 = (ax + 2) % 3, T = 0.24, col: V = [0.42, 0.06, 0.025];
      const bar = (c: number[], size: number[]) => { paint.box(c[0], c[1] - size[1] / 2, c[2], size[0], size[1], size[2], col); paint.under(c[0], c[1] - size[1] / 2, c[2], size[0], size[2], col); };
      for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) { const c = [...O], z = [T, T, T]; c[o1] += s1 * (W[o1] - T) / 2; c[o2] += s2 * (W[o2] - T) / 2; z[ax] = L; bar(c, z); }
      const step = Math.min(W[o1], W[o2]) * 0.8;
      for (let q = -L / 2; q <= L / 2; q += step) for (const s of [-1, 1]) {
        const c = [...O], z = [T * 0.7, T * 0.7, T * 0.7]; c[ax] += q; c[o1] += s * (W[o1] - T) / 2; z[o2] = W[o2]; bar(c, z);
        const e = [...O], y = [T * 0.7, T * 0.7, T * 0.7]; e[ax] += q; e[o2] += s * (W[o2] - T) / 2; y[o1] = W[o1]; bar(e, y);
      }
    }
  }
  const blob = (x: number, y: number, z: number, q: number, g: number) => stone.loft([[0.1, 0.35], [0.45, 0.5], [0.8, 0.42], [1, 0.12]].map(([h, w]) => outline('y', [x, y + h * q, z], w * q, w * q, phone ? 5 : 7)), [0.1 * g, 0.15 * g, 0.045 * g]);
  const far = phone ? 16 : 21;
  for (let i = -far; i <= far; i++) for (let j = -far; j <= far; j++) { // the rest of the city, seen but never reached
    if (Math.max(Math.abs(i), Math.abs(j)) <= RINGS) continue;
    const X = i * PITCH, Z = j * PITCH; slabs.box(X, -0.3, Z, 68, 0.45, 68, 0.8, false);
    if (r() < 0.09) { stone.box(X, -0.1, Z, 64, 0.4, 64, [0.12, 0.16, 0.06], false); for (let k = 0; k < 26; k++) { const q = 3 + r() * 4, g = 0.7 + r() * 0.6, bx = X + (r() - 0.5) * 58, bz = Z + (r() - 0.5) * 58; if (!phone || k % 2) blob(bx, 0, bz, phone ? q * 1.3 : q, g); } continue; } // a park
    const nx = 2 + Math.floor(r() * 2), nz = 2 + Math.floor(r() * 2), yard = nx === 3 && nz === 3, base = 9 + r() * 14;
    for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) { // terraces share walls and rarely line up
      if (yard && a === 1 && b === 1 || r() < 0.05) continue;
      const lw = 62 / nx, ld = 62 / nz, tall = r() < 0.035, h = tall ? 60 + r() * 90 : base + r() * r() * 26, w = lw - (r() < 0.3 ? 2 + r() * 5 : 0), d = ld - (r() < 0.3 ? 2 + r() * 5 : 0), x = X - 31 + (a + 0.5) * lw, z = Z - 31 + (b + 0.5) * ld, k = tall || r() < 0.3 ? Math.floor(r() * 5) : FLATS;
      turnTo(k).box(x, 0, z, w, h, d, pick(k === FLATS ? walls : k === 2 ? sheer : glassy), true, false, tall ? street : () => 0.8); rooftop(x, h, z, w, d, 0.5 + r() * 0.5);
    }
  }

  // ---- Streets
  const half = (RINGS + 0.5) * PITCH, W = far * PITCH + 900;
  road.quad([[-W, -0.3, -W], [W, -0.3, -W], [W, -0.3, W], [-W, -0.3, W]], [0, 1, 0], W * 2, W * 2, 1);
  for (let i = -RINGS; i <= RINGS; i++) for (let j = -RINGS; j <= RINGS; j++) { slabs.box(i * PITCH, -0.3, j * PITCH, BLOCK + 6, 0.45, BLOCK + 6, 0.95); }
  for (let s = -RINGS; s < RINGS; s++) {
    const c = (s + 0.5) * PITCH, line = (a: number, b: number, w: number, d: number, t = 0.32) => { if (r() < 0.06) return; t *= 0.75 + r() * 0.4; paint.quad([[a - w / 2, -0.278, b - d / 2], [a + w / 2, -0.278, b - d / 2], [a + w / 2, -0.278, b + d / 2], [a - w / 2, -0.278, b + d / 2]], [0, 1, 0], w, d, t); };
    for (let q = -half; q < half; q += 6) {
      const e = Math.abs((((q % PITCH) + PITCH) % PITCH) - PITCH / 2); if (e < 12) continue;
      line(c, q, 0.16, 3); line(q, c, 3, 0.16);
      for (const k of [-1, 1]) { line(c + k * 5, q, 0.12, 6, 0.26); line(q, c + k * 5, 6, 0.12, 0.26); }
    }
    for (let t = -RINGS; t < RINGS; t++) { const e = (t + 0.5) * PITCH; for (const k of [-1, 1]) for (let q = -6.5; q <= 6.5; q += 1.3) { line(c + q, e + k * 10.4, 0.6, 3); line(c + k * 10.4, e + q, 3, 0.6); } } // crossings
  }
  fronts.forEach((f, k) => casters.push(f.mesh('front' + k, scene, surf.fronts[k])));
  const flat = mat('paint', Color3.White(), 0.55);
  casters.push(stone.mesh('stone', scene, surf.concrete), steel.mesh('steel', scene, surf.steel), paint.mesh('paint', scene, flat));
  ground.push(roofs.mesh('roofs', scene, surf.roofs), shops.mesh('shops', scene, surf.shops), road.mesh('road', scene, surf.asphalt), slabs.mesh('slabs', scene, surf.paving));

  // ---- Everything there are many of: one mesh each, drawn hundreds of times
  const M = new Matrix(), Q = new Quaternion(), S = new Vector3(), P = new Vector3();
  interface Spot { x: number; y: number; z: number; turn: number; size: number; col: V }
  const many = (mesh: Mesh, spots: Spot[], cast: boolean, beyond = false) => {
    const m = new Float32Array(16 * spots.length), c = new Float32Array(4 * spots.length);
    const put = (k: number, s: Spot) => { S.setAll(s.size); P.set(s.x, s.y, s.z); Quaternion.FromEulerAnglesToRef(0, s.turn, 0, Q); Matrix.ComposeToRef(S, Q, P, M); M.copyToArray(m, k * 16); };
    spots.forEach((s, k) => { put(k, s); c.set([...s.col, 1], k * 4); });
    near.push(new Near(mesh, spots, phone ? 130 : 300, m, c, beyond)); mesh.alwaysSelectAsActiveMesh = true; mesh.isPickable = false; if (cast) casters.push(mesh); else ground.push(mesh);
  };

  const colours: V[] = [[0.22, 0.22, 0.225], [0.28, 0.28, 0.27], [0.02, 0.02, 0.024], [0.06, 0.065, 0.075], [0.2, 0.2, 0.21], [0.02, 0.02, 0.024], [0.2, 0.02, 0.018], [0.025, 0.05, 0.13], [0.55, 0.3, 0.02], [0.3, 0.29, 0.27]];
  const cars: Car[] = [], lane = RINGS * PITCH;
  for (let s = -RINGS; s < RINGS; s++) for (const axis of ['x', 'z'] as const) for (const k of [-1, 1]) {
    const c = (s + 0.5) * PITCH, flow = 7 + r() * 5, near = Math.abs(s + 0.5) < 3, n = near ? 13 : 7;
    for (let q = 0; q < n; q++) { // moving, evenly spread so nobody rear-ends anyone
      const a = -lane + ((q + r() * 0.6) / n) * lane * 2, side = axis === 'z' ? k : -k, col = colours[Math.floor(r() * colours.length)], kind = pickKind(r());
      cars.push({ axis, v: flow * k, kind, col, y: -0.29, x: axis === 'x' ? a : c + side * 2.6, z: axis === 'z' ? a : c + side * 2.6, turn: axis === 'z' ? (k > 0 ? 0 : Math.PI) : (k > 0 ? Math.PI / 2 : -Math.PI / 2) });
    }
    if (near) for (let q = -half; q < half; q += 6.2) { // parked
      const e = Math.abs((((q % PITCH) + PITCH) % PITCH) - PITCH / 2), x = axis === 'x' ? q : c + k * 6.6, z = axis === 'z' ? q : c + k * 6.6; if (e < 14 || r() < 0.5 || hits(x, z, 1.4)) continue;
      cars.push({ axis, v: 0, kind: pickKind(r() * 0.92), col: colours[Math.floor(r() * colours.length)], y: -0.29, x, z, turn: (axis === 'x' ? Math.PI / 2 : 0) + (r() < 0.5 ? Math.PI : 0) });
    }
  }
  const traffic = new Cars(scene, cars, level.night, lane, Array.from({ length: RINGS * 2 }, (_, k) => (k - RINGS + 0.5) * PITCH), mat('tiny', Color3.White(), 0.45), phone ? 38 : 85, phone ? 120 : 330);

  // Trees and street lamps along the kerbs
  const wood = new Solids(), leaf = new Solids(1, 1), lr = rng(12), bark: V = [0.16, 0.12, 0.085];
  wood.loft([[0, 0.2], [0.4, 0.14], [2.4, 0.11], [3.6, 0.07]].map(([y, q]) => outline('y', [y * 0.03, y, 0], q, q, 8)), bark);
  for (let k = 0; k < 6; k++) { const a = k * 1.05 + lr(), e: V = [Math.cos(a) * 1.3, 4 + lr() * 1.2, Math.sin(a) * 1.3]; wood.loft([outline('y', [0.06, 2.2 + k * 0.12, 0], 0.06, 0.06, 5), outline('y', e, 0.02, 0.02, 5)], bark); }
  const clumps: number[][] = [[0, 4.9, 0, 1.35], [1.05, 4.2, 0.3, 1.1], [-0.9, 4.3, 0.65, 1.15], [0.1, 4, -1.15, 1.05], [-0.45, 5.7, -0.35, 0.95], [0.55, 5.3, 0.75, 0.9]];
  for (let k = 0; k < (phone ? 66 : 108); k++) { // sprays of leaves in uneven clumps, each lit as if it were one round thing
    const [ox, oy, oz, size] = clumps[k % 6], a = lr() * 6.28, e = Math.acos(lr() * 2 - 1), f = Math.cbrt(0.2 + lr() * 0.8), R = size * f, n: V = [Math.sin(e) * Math.cos(a), Math.cos(e), Math.sin(e) * Math.sin(a)], c: V = [ox + n[0] * R, oy + n[1] * R * 0.85, oz + n[2] * R], s = 0.42 + lr() * 0.42, g = 0.4 + 0.45 * f + n[1] * 0.2 + (oy - 4.6) * 0.12;
    const p = Vector3.Cross(new Vector3(...n), new Vector3(lr() - 0.5, lr() - 0.5, lr() - 0.5)).normalize(), q = Vector3.Cross(new Vector3(n[0] + lr() - 0.5, n[1] + lr() - 0.5, n[2] + lr() - 0.5), p).normalize(), at = (u: number, v: number): V => [c[0] + (p.x * u + q.x * v) * s, c[1] + (p.y * u + q.y * v) * s, c[2] + (p.z * u + q.z * v) * s];
    leaf.quad([at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], [n[0] * 0.8, n[1] * 0.8 + 0.3, n[2] * 0.8], 1, 1, g);
  }
  const trees: Spot[] = [], poles: Spot[] = [];
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) for (let side = 0; side < 4; side++) for (let q = -26; q <= 26; q += 8.7) {
    const o = 33, x = i * PITCH + (side === 0 ? o : side === 1 ? -o : q), z = j * PITCH + (side === 2 ? o : side === 3 ? -o : q), turn = [Math.PI / 2, -Math.PI / 2, 0, Math.PI][side]; if (hits(x, z, 0.4)) continue;
    if (Math.abs(q) < 5) poles.push({ x, y: 0.15, z, turn, size: 1, col: [1, 1, 1] }); else if (r() < 0.62) trees.push({ x, y: 0.15, z, turn: r() * 6, size: 0.8 + r() * 0.45, col: [0.85 + r() * 0.3, 0.85 + r() * 0.3, 0.9] });
  }
  const plain = mat('plain', Color3.White(), 0.9); plain.backFaceCulling = false;
  many(wood.mesh('wood', scene, plain, false), trees, true); many(leaf.mesh('leaf', scene, surf.leaf, false), trees, true);
  // From afar a tree is a few big sprays.
  const puff = new Solids(1, 1); for (const [ox, oy, oz, size] of clumps) for (const n of [[0, 1, 0], [0.7, 0.5, 0.5]] as V[]) { const p = Vector3.Cross(new Vector3(...n), new Vector3(0.3, 0.2, 0.9)).normalize(), q = Vector3.Cross(new Vector3(...n), p), at = (u: number, v: number): V => [ox + (p.x * u + q.x * v) * size, oy + (p.y * u + q.y * v) * size, oz + (p.z * u + q.z * v) * size]; puff.quad([at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], [n[0] * 0.8, 1, n[2] * 0.8], 1, 1, 0.7 + (oy - 4.6) * 0.14); }
  many(puff.mesh('puff', scene, surf.leaf, false), trees, false, true);

  // People, walking
  const walkers: Walker[] = [], G = level.gap;
  for (let k = 0; k < (phone ? 72 : 180); k++) {
    const ax = r() < 0.5 ? 'x' : 'z' as const, v = PEOPLE[k % PEOPLE.length][1] * (0.8 + r() * 0.35) * (r() < 0.5 ? 1 : -1), inShaft = r() < 0.65, across = inShaft ? (r() - 0.5) * (G * 2 - 3) : (r() < 0.5 ? -1 : 1) * 32.6 + (Math.floor(r() * 3) - 1) * PITCH, along = (r() - 0.5) * 60;
    walkers.push({ ax, v, x: ax === 'x' ? along : across, z: ax === 'z' ? along : across, y: 0.16, turn: ax === 'z' ? (v > 0 ? 0 : Math.PI) : (v > 0 ? Math.PI / 2 : -Math.PI / 2), size: 0.95 + r() * 0.1 });
  }
  const crowd = new Crowd(scene, walkers, phone);

  const under = CreateDisc('under', { radius: 0.5, tessellation: 12 }, scene), um = new StandardMaterial('under', scene), ub = new Float32Array(16 * walkers.length); um.diffuseColor = um.specularColor = Color3.Black(); um.disableLighting = true; um.alpha = 0.8; um.opacityTexture = soft(); under.material = um; under.alwaysSelectAsActiveMesh = true; under.thinInstanceSetBuffer('matrix', ub, 16, false);
  const feet = (at: (w: Walker) => { x: number; z: number }) => { Quaternion.FromEulerAnglesToRef(Math.PI / 2, 0, 0, Q); S.setAll(1); walkers.forEach((w, k) => { const p = at(w); P.set(p.x, w.y + 0.02, p.z); Matrix.ComposeToRef(S, Q, P, M); M.copyToArray(ub, k * 16); }); under.thinInstanceBufferUpdated('matrix'); };


  const space = { x: 0, z: 0, much: 0, clear: 4.4 };
  return {
    room(x, z, much, clear = 4.4) { space.x = x; space.z = z; space.much = much; space.clear = clear; },
    people(p) { traffic.people = p; }, carAt: (x, z) => traffic.under(x, z), models: ready => addProps(scene, level, city, poles, ready, near, phone),
    live(t) {
      const loop = (v: number, L: number) => ((((v + L) % (L * 2)) + L * 2) % (L * 2)) - L; traffic.update(t);
      const at = (w: Walker) => { const p = { x: w.x, z: w.z }; p[w.ax] = loop(w[w.ax] + w.v * t, 31);
        const dx = p.x - space.x, dz = p.z - space.z, d = Math.hypot(dx, dz) || 0.01, r = space.clear, R = r * 2; if (space.much && d < R) { const q = 1 + (Math.sqrt(r * r + d * d * (1 - (r / R) ** 2)) / d - 1) * space.much; p.x = space.x + dx * q; p.z = space.z + dz * q; }
        return p; }; const low = scene.activeCamera!.position.y < (phone ? 170 : 320); crowd.update(t, at, low); under.setEnabled(low); if (low) feet(at);
    },
  };
}
