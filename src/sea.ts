// The sea towers you can see: limestone pillars, jungle on top, moving water and a floating deck.
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { noise } from './canyon';
import { rng } from './city';
import { DECK } from './isles';
import { scatter, type Place } from './props';
import { Solids, type V } from './shapes';
import { makeSpans, sheets } from './spans';
import type { Site, Stage } from './streets';

const lim = (v: number, a = 0, b = 1) => v < a ? a : v > b ? b : v;

/** Ripples that repeat without a seam: many small waves whose lengths all fit the picture. Red and alpha hold the sideways tilt, green the other way. */
function ripples(seed: number, strength: number) {
  const S = 256, r = rng(seed), px = new Uint8Array(S * S * 4), nx = new Float32Array(S * S), nz = new Float32Array(S * S);
  for (let k = 0; k < 46; k++) {
    const f = 2 + Math.floor(r() * r() * 26), a = 0.6 + (r() - 0.5) * 2.4, i = Math.round(Math.cos(a) * f), j = Math.round(Math.sin(a) * f), h = strength / Math.pow(Math.hypot(i, j) + 1, 0.9), p = r() * 6.28; if (!i && !j) continue;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const s = Math.sin((i * x + j * y) / S * Math.PI * 2 + p), g = h * s * (0.6 + 0.4 * s); nx[y * S + x] += g * i / 6; nz[y * S + x] += g * j / 6; }
  }
  for (let q = 0; q < S * S; q++) { const l = Math.hypot(nx[q], nz[q], 1), a = (nx[q] / l * 0.5 + 0.5) * 255; px[q * 4] = a; px[q * 4 + 1] = (nz[q] / l * 0.5 + 0.5) * 255; px[q * 4 + 2] = (1 / l * 0.5 + 0.5) * 255; px[q * 4 + 3] = a; }
  return { px, S };
}

export function makeSea({ scene, city, level, surf, phone, casters, ground }: Site): Stage {
  const isles = city.isles!, seed = level.seed, r = rng(seed + 4), sheet = sheets(scene), dist = (t: { x: number; z: number }) => Math.hypot(t.x, t.z);
  const join = (name: string, list: Mesh[]) => { const m = Mesh.MergeMeshes(list, true, true)!; m.name = name; m.isPickable = false; m.freezeWorldMatrix(); return m; };

  // ---- Towers. Near you, close to every bump the physics feels; far away, fewer points.
  const rocks: [Mesh[], Mesh[]] = [[], []], tops: Mesh[] = [], foam: Mesh[] = [];
  for (const t of isles.towers) {
    const near = dist(t) < 420 ? 0 : 1, N = near ? 30 : phone ? 56 : 88, step = near ? 16 : phone ? 7 : 4.5, M = Math.ceil(t.wall / step);
    const way = Array.from({ length: N + 1 }, (_, i) => { const a = (i % N) / N * Math.PI * 2; return [Math.cos(a), Math.sin(a)] as const; }), at = (c: number, s: number, y: number, more = 0): V => { const R = isles.radius(t, c, s, y) + more; return [t.x + c * R, y, t.z + s * R]; };
    const rows = Array.from({ length: M + 1 }, (_, j) => way.map(([c, s]) => at(c, s, j / M * t.wall))), turns = Math.max(2, Math.round(t.r * 6.28 / 56));
    rows.unshift(way.map(([c, s]): V => { const q = at(c, s, 0); return [q[0], -3, q[2]]; }));
    rocks[near].push(sheet('tower', rows, (j, i) => [turns * i / N, rows[j][i][1] / 56], q => {
      const y = q[1], a = 1.02 + 0.32 * noise(q[0] / 13 + q[2] / 17, y / 130, seed + 50) + 0.16 * noise(q[0] / 60, y / 44 + q[2] / 60, seed + 58) + 0.12 * noise((q[0] + q[2]) / 5, y / 38, seed + 51), wet = lim((y - 1) / 5), green = lim(noise(q[0] / 13 + q[2] / 19, y / 30, seed + 52) * 1.5 - 0.1 + (y / t.wall - 0.7) * 1.4) * 0.6;
      const l = a * (0.42 + 0.58 * wet) * (0.8 + 0.2 * lim(y / 120)); return [l * (1.28 - green * 0.62), l * (1.2 - green * 0.28), l * (1.06 - green * 0.62)];
    }, q => [q[0] - t.x, 0, q[2] - t.z], surf.karst, true));
    // Jungle floor: over the round top and trailing down the cliff
    const K = near ? 4 : 9, cap: V[][] = [], fade: number[] = [];
    for (const [y, f] of [[t.wall - 22, 0], [t.wall - 13, 0.45], [t.wall - 6, 0.85], [t.wall, 1]]) { if (y < 4) continue; cap.push(way.map(([c, s]) => at(c, s, y, 0.35))); fade.push(f); }
    for (let k = 1; k <= K; k++) { const f = Math.cos(k / K * Math.PI / 2), h = Math.sin(k / K * Math.PI / 2); cap.push(way.map(([c, s]): V => { const R = isles.radius(t, c, s, t.wall) * f; return [t.x + c * R, t.wall + isles.hump(t, t.x + c * R, t.z + s * R) * h + 0.3, t.z + s * R]; })); fade.push(1); }
    let seen = 0; const wide = way.length;
    tops.push(sheet('top', cap, (j, i) => [cap[j][i][0] / 24, (cap[j][i][2] + cap[j][i][1]) / 24], q => { const f = fade[Math.floor(seen++ / wide)], g = 0.62 + 0.18 * noise(q[0] / 11, q[2] / 11, seed + 53); return [g * 0.72, g * 0.98, g * 0.5, f >= 1 ? 1 : lim(f * 1.3 + noise(q[0] / 6 + q[2] / 7, q[1] / 9, seed + 54) * 0.9 - 0.25)]; }, q => [(q[0] - t.x) * 0.5, t.r, (q[2] - t.z) * 0.5], surf.moss, true));
    // White water where the swell meets the rock
    const F = near ? 30 : 110, ring = [-2.5, 0.4, 1.4, 2.8, 4.6, 7, 10], surfy = ring.map(o => Array.from({ length: F + 1 }, (_, i): V => { const a = (i % F) / F * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), R = isles.radius(t, c, s, 0) + o; return [t.x + c * R, 0.1, t.z + s * R]; })); let n = 0;
    foam.push(sheet('foam', surfy, (j, i) => [surfy[j][i][0] / 9, surfy[j][i][2] / 9], q => { const j = Math.floor(n++ / (F + 1)); return [0.95, 1, 1, j < 2 ? 0.85 : lim((1 - j / 6) * 0.75 + noise(q[0] / 3.4, q[2] / 3.4, seed + 55) * 0.5 - 0.12) * (j === 6 ? 0 : 1)]; }, () => [0, 1, 0], surf.foam, true));
  }
  casters.push(join('towers', rocks[0])); if (rocks[1].length) ground.push(join('towers far', rocks[1]));
  const green = join('tops', tops); green.hasVertexAlpha = true; green.alphaIndex = 1; ground.push(green);
  const white = join('foam', foam); white.hasVertexAlpha = true; white.alphaIndex = 0; ground.push(white);

  makeSpans({ scene, boxes: city.boxes, surf, casters, seed, r, rock: surf.karst, size: 26, tint: (y, x, z, up) => { const a = (1 + 0.2 * noise(x / 6, z / 6 + y, seed + 56)) * up; return up > 1 ? [a * 0.86, a * 1.02, a * 0.62] : [a * 1.15, a * 1.12, a]; },
    ends: b => { const [w, e] = isles.towers, d = (t: typeof w) => { const dz = b.z - t.z, dx = Math.sqrt(Math.max(1, t.r * t.r - dz * dz)), l = Math.hypot(dx, dz), c = (t.x < 0 ? 1 : -1) * dx / l, R = isles.radius(t, c, dz / l, b.y); return t.x + c * R - (t.x < 0 ? 2 : -2); }; return [d(w), d(e)]; } });

  // ---- Water: shallow and bright round the rocks, deep blue between them
  const line: number[] = []; for (let v = 0, s = phone ? 14 : 9; v < 4600; v += s) { line.push(v); if (v) line.unshift(-v); if (v > 260) s *= 1.14; }
  const water = surf.flat('water', Color3.White(), 0.09, 0), size = 1 / 83, wave = (seed2: number, power: number) => { const { px, S } = ripples(seed2, power), t = RawTexture.CreateRGBATexture(px, S, S, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE); t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 8; t.gammaSpace = false; return t; };
  const slow = wave(5, 0.34), fast = wave(9, 0.42); slow.uScale = slow.vScale = size; fast.uScale = size * 3.7; fast.vScale = size * 3.1;
  water.bumpTexture = slow; water.detailMap.texture = fast; water.detailMap.isEnabled = true; water.detailMap.diffuseBlendLevel = 0; water.detailMap.roughnessBlendLevel = 0; water.detailMap.bumpLevel = 0.8;
  const grid = line.map(z => line.map((x): V => [x, 0, z]));
  ground.push(sheet('water', grid, (j, i) => [line[i], line[j]], q => {
    let d = 999; for (const t of isles.towers) d = Math.min(d, Math.hypot(q[0] - t.x, q[2] - t.z) - t.r); const reef = lim(1 - d / 62 + noise(q[0] / 47, q[2] / 47, seed + 57) * 0.45), s = reef * reef * (3 - 2 * reef);
    return [0.006 + 0.05 * s, 0.075 + 0.25 * s, 0.13 + 0.17 * s];
  }, () => [0, 1, 0], water));

  // ---- The floating deck, with the target painted on it
  const deck = new TransformNode('deck', scene), wood = new Solids(3, 3), W = DECK * 2;
  wood.box(0, -0.12, 0, W, 0.24, W, [0.95, 0.86, 0.72]); for (const s of [-1, 1]) { wood.box(s * (DECK - 0.15), 0.1, 0, 0.3, 0.2, W, 0.7); wood.box(0, 0.1, s * (DECK - 0.15), W, 0.2, 0.3, 0.7); }
  const floats = new Solids(); for (const s of [-1, 1]) for (let k = -4; k <= 4; k++) { floats.box(s * DECK, -0.45, k * 2.2, 1, 0.75, 1.7, [0.75, 0.16, 0.03]); floats.box(k * 2.2, -0.45, s * DECK, 1.7, 0.75, 1, [0.75, 0.16, 0.03]); }
  for (const m of [wood.mesh('deck', scene, surf.planks, false), floats.mesh('floats', scene, surf.flat('floats', Color3.White(), 0.5), false)]) { m.parent = deck; m.receiveShadows = true; }

  // ---- A splash: a ring of foam running outwards, and drops
  const D = phone ? 160 : 340, drops = CreateSphere('drops', { diameter: 0.034, segments: 2 }, scene), dm = surf.flat('drops', new Color3(0.85, 0.95, 1), 0.2), dbuf = new Float32Array(16 * D), dr = Array.from({ length: D }, () => [r() * 6.28, 0.3 + r() * r() * 4.2, 1.5 + r() * 7.5, 0.35 + r() * r() * 1.3]); dm.alpha = 0.55; drops.material = dm; drops.thinInstanceSetBuffer('matrix', dbuf, 16, false); drops.alwaysSelectAsActiveMesh = true; drops.setEnabled(false);
  const W2 = 97, reach = Array.from({ length: 15 }, (_, j) => 0.12 + j / 14 * 1.05), wake = sheet('wake', reach.map(q => Array.from({ length: W2 }, (_, i): V => { const a = (i % (W2 - 1)) / (W2 - 1) * Math.PI * 2, e = q * (1 + 0.16 * noise(Math.cos(a) * 2.2, Math.sin(a) * 2.2, seed + 60)); return [Math.cos(a) * e, 0, Math.sin(a) * e]; })), (j, i) => [j / 3, i / 8], (() => { let n = 0; return (q: V): [...V, number] => {
    const j = Math.floor(n++ / W2) / 14, torn = lim(noise(q[0] * 7, q[2] * 7, seed + 61) * 1.5 + noise(q[0] * 17, q[2] * 17, seed + 62) * 0.9 + 0.25), rim = Math.max(0, 1 - Math.abs(j - 0.72) / 0.28); return [1, 1, 1, lim(torn * (0.25 * (1 - j) + 0.9 * rim))]; }; })(), () => [0, 1, 0], surf.flat('wake', new Color3(0.95, 1, 1), 0.6)); wake.unfreezeWorldMatrix(); wake.hasVertexAlpha = true; wake.alphaIndex = 3; wake.setEnabled(false);
  let hit = -1, hx = 0, hz = 0, now = 0; const S = new Vector3(), P = new Vector3(), I = Quaternion.Identity(), M = new Matrix();

  return {
    live(t) {
      const dt = Math.min(0.05, Math.max(0, t - now)); now = t; slow.uOffset = t * 0.012; slow.vOffset = t * 0.02; fast.uOffset = -t * 0.05; fast.vOffset = t * 0.035;
      deck.position.y = 0.06 + Math.sin(t * 0.9) * 0.05; surf.foam.alpha = 0.82 + Math.sin(t * 0.8) * 0.16;
      if (hit < 0) return; hit += dt; if (hit > 2.6) { hit = -1; drops.setEnabled(false); wake.setEnabled(false); return; }
      dr.forEach(([a, v, up, s], k) => { const y = up * hit - 4.9 * hit * hit, vy = Math.abs(up - 9.8 * hit) * 0.28; S.set(y > -0.2 ? s : 0, y > -0.2 ? s * (1 + vy) : 0, y > -0.2 ? s : 0); P.set(hx + Math.cos(a) * (0.5 + v * hit), y, hz + Math.sin(a) * (0.5 + v * hit)); Matrix.ComposeToRef(S, I, P, M); M.copyToArray(dbuf, k * 16); }); drops.thinInstanceBufferUpdated('matrix');
      const q = 0.8 + hit * 2.6; wake.position.set(hx, 0.16, hz); wake.scaling.set(q, 1, q); wake.visibility = lim(1 - hit / 2.6);
    },
    deck(x, z) { deck.position.x = x; deck.position.z = z; },
    splash(x, z) { hit = 0; hx = x; hz = z; drops.setEnabled(true); wake.setEnabled(true); },
    room() {}, people() {}, carAt: () => 0,
    models(ready) {
      const trees: Place[] = [], plant = (t: (typeof isles.towers)[number], many: number) => { for (let k = 0; k < many; k++) {
        const a = r() * 6.28, c = Math.cos(a), s = Math.sin(a), up = r() < 0.72; let x: number, y: number, z: number;
        if (up) { const f = Math.sqrt(r()) * 0.97, R = isles.radius(t, c, s, t.wall) * f; x = t.x + c * R; z = t.z + s * R; y = t.wall + isles.hump(t, x, z) * Math.sqrt(1 - f * f) - 0.5; } else { y = t.wall * (0.45 + r() * 0.5); const R = isles.radius(t, c, s, y) - 0.5; x = t.x + c * R; z = t.z + s * R; }
        trees.push({ x, y, z, turn: r() * 6.28, size: (up ? 2 : 1.35) * (0.7 + r() * 0.9) });
      } };
      for (const t of isles.towers) plant(t, Math.round((dist(t) < 130 ? 2.4 : dist(t) < 450 ? 0.9 : 0.12) * t.r * (phone ? 0.35 : 1)));
      void scatter(scene, 'sea/tree', trees, m => { (m.material as { environmentIntensity?: number }).environmentIntensity = 1.2; ready(m); });
      void scatter(scene, 'aircraft/longtail', [[34, 40], [-46, 62], [58, -44], [-30, -58], [120, 160], [-150, 90], [16, 128], [-88, 190]].map(([x, z], k) => ({ x, y: 0.42, z, turn: k * 2.3 + 0.6, size: 1 })).filter(p => isles.room(p.x, 1, p.z) > 5), ready);
      void scatter(scene, 'sea/buoy', [[-60, 130], [95, -95], [-110, -60], [70, 120]].map(([x, z]) => ({ x, y: -0.7, z, turn: x, size: 2.2 })).filter(p => isles.room(p.x, 1, p.z) > 6), ready);
    },
  };
}
