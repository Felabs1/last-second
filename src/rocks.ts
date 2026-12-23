// The canyon you can see: rock walls, desert, distant mesas, arches, rope bridges and river.
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DY, DZ, noise, REACH, RIM, type Side } from './canyon';
import { rng } from './city';
import { scatter, type Place } from './props';
import { Solids, type V } from './shapes';
import { makeSpans, sheets } from './spans';
import type { Site, Stage } from './streets';

/** Bands of colour laid down over millions of years: the same height is the same colour everywhere. */
function band(y: number, x: number, z: number, seed: number): V {
  const wave = y + 5 * noise(x / 160, z / 160, seed + 5), a = noise(wave / 34, 0.5, seed + 70), b = noise(wave / 9, 0.5, seed + 71), c = noise(x / 40 + z / 60, y / 30, seed + 72) * 0.1, l = 0.88 + a * 0.2 + b * 0.12 + c, pale = Math.max(0, noise(wave / 26, 0.5, seed + 73));
  return [l * (1.12 + pale * 0.2), l * (0.86 + pale * 0.34), l * (0.74 + pale * 0.44)];
}

export function makeRocks({ scene, city, level, surf, phone, casters, ground }: Site): Stage {
  const land = city.land!, seed = level.seed, r = rng(seed + 4);
  const sheet = sheets(scene);

  // ---- Walls. Near you, the very points the physics uses; far away, wider steps.
  const zs: number[] = []; for (let z = -REACH; z <= REACH; z += DZ) zs.push(z); for (let z = REACH + 12, s = 12; z < 3600; s *= 1.13, z += s) { zs.push(z); zs.unshift(-z); }
  const ys: number[] = []; for (let y = 0; y <= RIM; y += DY) ys.push(y);
  const deep = (y: number) => 0.62 + 0.38 * Math.min(1, y / 330); // less sky reaches the bottom
  for (const side of [-1, 1] as Side[]) {
    const rows = ys.map(y => zs.map((z): V => [land.edge(side, y, z), y, z])), run = zs.map(() => 0), V0: number[][] = [];
    rows.forEach((row, j) => { if (j) row.forEach((q, i) => { run[i] += Math.hypot(q[0] - rows[j - 1][i][0], DY); }); V0.push([...run]); });
    casters.push(sheet('wall' + side, rows, (j, i) => [zs[i] / 32, V0[j][i] / 32], q => { const c = band(q[1], q[0], q[2], seed), d = deep(q[1]); return [c[0] * d, c[1] * d * 0.98, c[2] * d * 0.95]; }, () => [-side, 0.2, 0], surf.cliff));

    // ---- Desert on this side, starting exactly at the lip
    const outs = [0, 2, 5, 10, 16, 23, 31, 40, 50, 62, 76, 92, 110, 130, 152, 178, 210, 250, 300, 400, 560, 800, 1150, 1700, 2500, 3600];
    const flat = outs.map(o => zs.map((z): V => { const x = land.edge(side, RIM, z) + side * o; return [x, o < 400 ? land.top(x, z) : RIM + (land.top(x, z) - RIM) * 2.2, z]; }));
    ground.push(sheet('desert' + side, flat, (j, i) => [flat[j][i][0] / 1400 + 0.31, flat[j][i][2] / 1400 + 0.47], () => [1, 1, 1], () => [0, 1, 0], surf.sand));
  }

  // ---- The bottom: worn rock with a shallow river along one side
  const wet = (z: number) => { const m = (land.edge(-1, 0, z) + land.edge(1, 0, z)) / 2; return m + 11 + 3 * noise(z / 40, 2.5, seed + 90); }, bed = [-46, -30, -16, -8, 0, 5, 8, 10, 13, 16, 19, 24, 32, 46];
  const floor = zs.map(z => bed.map((o): V => { const x = wet(z) - 11 + o, d = Math.abs(x - wet(z)); return [x, d < 4.5 ? -0.35 : d < 6 ? 0.05 : 0.15, z]; }));
  ground.push(sheet('floor', floor, (j, i) => [floor[j][i][0] / 9, zs[j] / 9], q => { const d = Math.abs(q[0] - wet(q[2])), a = (d < 6 ? 0.5 : 1.15) + 0.2 * noise(q[0] / 9, q[2] / 14, seed + 91); return [a * 1.22, a * 0.9, a * 0.68]; }, () => [0, 1, 0], surf.riverbed));
  // Sand the last flood left behind, so the bare rock only shows through in places
  const near: number[] = []; for (let z = -330; z <= 330; z += phone ? 3 : 2) near.push(z);
  const across: number[] = []; for (let o = -46; o <= 46; o += phone ? 2 : 1.3) across.push(o);
  const bank = sheet('silt', near.map(z => across.map((o): V => [wet(z) - 11 + o, 0.16, z])), (j, i) => [across[i], near[j]], q => {
    const d = Math.abs(q[0] - wet(q[2])), a = 0.62 + 0.09 * noise(q[0] / 13, q[2] / 19, seed + 92), n = 0.75 + 1.5 * noise(q[0] / 12, q[2] / 26, seed + 93) + 0.9 * noise(q[0] / 4.2, q[2] / 6, seed + 94);
    return [a * 1.12, a * 0.8, a * 0.56, Math.max(0, Math.min(0.96, n)) * Math.max(0, Math.min(1, (d - 6.2) / 2.5))];
  }, () => [0, 1, 0], surf.silt);
  bank.hasVertexAlpha = true; bank.alphaIndex = 1; ground.push(bank);
  const water = surf.flat('water', new Color3(0.16, 0.3, 0.27), 0.07, 0); water.alpha = 0.86; water.bumpTexture = surf.riverbed.bumpTexture!.clone()!; (water.bumpTexture as unknown as { uScale: number }).uScale = 0.6; water.bumpTexture.level = 0.12;
  ground.push(sheet('river', zs.map(z => [-5.6, 5.6].map((o): V => [wet(z) + o, 0.04, z])), (j, i) => [i * 0.8, zs[j] / 14], () => [1, 1, 1], () => [0, 1, 0], water));

  // ---- Mesas on the horizon, far outside anywhere you can reach
  const mesa = (cx: number, cz: number, size: number, high: number, k: number) => {
    const N = 48, prof: [number, number][] = [[1.95, -0.06], [1.6, 0.1], [1.32, 0.26], [1.16, 0.38], [1.07, 0.4], [1.04, 0.55], [1.05, 0.68], [0.99, 0.7], [0.97, 0.86], [0.96, 0.985], [0.9, 1], [0.45, 1.01], [0, 1.01]];
    const rows = prof.map(([q, h]) => Array.from({ length: N + 1 }, (_, i): V => { const a = (i % N) / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), j = 1 + 0.26 * noise(c * 1.7 + k, s * 1.7, seed + 100) + (q > 0.95 ? 0.1 : 0.05) * noise(c * 6 + k, s * 6, seed + 101) + (h > 0.36 && h < 0.99 ? 0.03 * noise(c * 17 + k, s * 17, seed + 102) : 0); return [cx + c * size * q * j, RIM + h * high, cz + s * size * q * j]; }));
    let v = 0; const vs = prof.map(([q, h], j) => j ? v += Math.hypot((q - prof[j - 1][0]) * size, (h - prof[j - 1][1]) * high) : 0);
    ground.push(sheet('mesa', rows, (j, i) => [Math.max(3, Math.round(size * 6.28 / 110)) * i / N, vs[j] / 110], q => { const c = band((q[1] - RIM) * 0.6, q[0], q[2], seed + 3); return c; }, q => [q[0] - cx, high * 0.4, q[2] - cz], surf.cliff));
  };
  for (let k = 0, n = 0; k < 400 && n < (phone ? 16 : 26); k++) {
    const ahead = n < 9, a = ahead ? (r() - 0.5) * 1.1 : r() * Math.PI * 2, d = ahead ? 1300 + r() * 1500 : 620 + r() * r() * 2300, // the first few give the door a view
       x = Math.sin(a) * d, z = Math.cos(a) * d, size = 45 + r() * 150; if (Math.abs(x) < 190 + size * 2.4) continue; n++; mesa(x, z, size, 70 + r() * 170, k * 7.3);
  }

  makeSpans({ scene, boxes: city.boxes, surf, casters, seed, r, rock: surf.cliff, size: 14, ends: b => [land.edge(-1, b.y, b.z) - 1, land.edge(1, b.y, b.z) + 1], tint: (y, x, z, up) => { const c = band(y, x, z, seed); return [c[0] * up * 1.12, c[1] * up * 0.8, c[2] * up * 0.72]; } });

  // ---- Desert scrub
  const leaf = new Solids(1, 1), lr = rng(12);
  for (let k = 0; k < (phone ? 22 : 34); k++) { const a = lr() * 6.28, e = Math.acos(lr()), q = 0.3 + lr() * 0.5, n: V = [Math.sin(e) * Math.cos(a), Math.cos(e), Math.sin(e) * Math.sin(a)], c: V = [n[0] * q, 0.15 + n[1] * q * 0.75, n[2] * q], p = Vector3.Cross(new Vector3(...n), new Vector3(lr() - 0.5, lr() - 0.5, lr() - 0.5)).normalize(), w = Vector3.Cross(new Vector3(n[0] + lr() - 0.5, n[1], n[2] + lr() - 0.5), p).normalize(), s = 0.22 + lr() * 0.2, at = (u: number, v: number): V => [c[0] + (p.x * u + w.x * v) * s, c[1] + (p.y * u + w.y * v) * s, c[2] + (p.z * u + w.z * v) * s]; leaf.quad([at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], [n[0] * 0.7, n[1] * 0.7 + 0.4, n[2] * 0.7], 1, 1, 0.55 + q * 0.6); }
  const bush = leaf.mesh('scrub', scene, surf.leaf, false), many = phone ? 420 : 900, mb = new Float32Array(16 * many), cb = new Float32Array(4 * many);
  for (let k = 0; k < many; k++) {
    const low = k < many * 0.12, z = (r() - 0.5) * (low ? 240 : 700), s = r() < 0.5 ? -1 : 1 as Side, x = low ? land.edge(-1, 0, z) + 2 + r() * 4 : land.edge(s, RIM, z) + s * (3 + r() * r() * 330), y = low ? 0.12 : land.top(x, z) - 0.05, q = (low ? 0.7 : 1) * (0.7 + r() * 1.5), a = r() * 6.28, c = Math.cos(a) * q, d = Math.sin(a) * q;
    mb.set([c, 0, -d, 0, 0, q * (0.7 + r() * 0.5), 0, 0, d, 0, c, 0, x, y, z, 1], k * 16); const g = 0.8 + r() * 0.5; cb.set([g * 1.25, g * 1.05, g * 0.85, 1], k * 4);
  }
  bush.thinInstanceSetBuffer('matrix', mb, 16, true); bush.thinInstanceSetBuffer('color', cb, 4, true); bush.alwaysSelectAsActiveMesh = true; casters.push(bush);

  return {
    live() {}, room() {}, people() {}, carAt: () => 0,
    models(ready) { // photographed rock: fallen slabs against the foot of the walls, and bare shelves lying in the desert
      const sets: Place[][] = [[], []];
      for (let k = 0; k < (phone ? 60 : 110); k++) {
        const low = k % 2 > 0, z = (r() - 0.5) * (low ? 260 : 560), s = r() < 0.5 ? -1 : 1 as Side, big = k % 4 > 1 ? 0.5 : 1, size = big * (low ? 0.8 + r() * 0.6 : 0.9 + r() * r() * 2.2);
        if (low) sets[big < 1 ? 1 : 0].push({ x: land.edge(s, 1, z) + s * 0.6, y: -0.4, z, turn: s > 0 ? -Math.PI / 2 : Math.PI / 2, size });
        else { const x = land.edge(s, RIM, z) + s * (8 + r() * r() * 260); sets[big < 1 ? 1 : 0].push({ x, y: land.top(x, z) - 0.2, z, turn: r() * 6.28, tip: -Math.PI / 2, size }); }
      }
      const dye = (m: Mesh) => { const g = m.material as PBRMaterial; g.albedoColor = new Color3(1.75, 1.12, 0.74); g.environmentIntensity = 0.9; ready(m); };
      void scatter(scene, 'canyon/rock_01', sets[0], dye); void scatter(scene, 'canyon/rock_02', sets[1], dye);
    },
  };
}
