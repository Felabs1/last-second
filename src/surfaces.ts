// Materials. Photographed and professional ones come from public/city (made by tools/prepare.py);
// shopfronts, leaves and the red walkways are painted here.
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Scene } from '@babylonjs/core/scene';
import { rng } from './city';
import { noise } from './canyon';
import { lost } from './load';

type RGB = [number, number, number];
interface Sheets { colour: HTMLCanvasElement; orm: HTMLCanvasElement; normal: HTMLCanvasElement; glow: HTMLCanvasElement }
const S = 1024;

/** Paints colour, roughness/metal, height and glow together so they always line up. */
class Paint {
  colour = this.make('#888'); orm = this.make('rgb(255,200,0)'); height = this.make('#808080'); glow = this.make('#000');
  constructor(readonly r: () => number) {}
  private make(fill: string) { const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true })!; g.fillStyle = fill; g.fillRect(0, 0, S, S); return g; }
  rect(x: number, y: number, w: number, h: number, c: RGB, rough = 0.85, metal = 0, high = 0.5) {
    this.colour.fillStyle = `rgb(${c.map(v => Math.max(0, Math.min(255, v | 0))).join()})`; this.colour.fillRect(x, y, w, h);
    this.orm.fillStyle = `rgb(255,${rough * 255 | 0},${metal * 255 | 0})`; this.orm.fillRect(x, y, w, h);
    const k = high * 255 | 0; this.height.fillStyle = `rgb(${k},${k},${k})`; this.height.fillRect(x, y, w, h);
  }
  shade(x: number, y: number, w: number, h: number, a: number) { this.colour.fillStyle = `rgba(0,0,0,${a})`; this.colour.fillRect(x, y, w, h); }
  done(strength: number): Sheets {
    const src = this.height.getImageData(0, 0, S, S).data, out = document.createElement('canvas'); out.width = out.height = S;
    const g = out.getContext('2d')!, d = g.createImageData(S, S), at = (x: number, y: number) => src[(((y + S) % S) * S + ((x + S) % S)) * 4] / 255;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength, l = 1 / Math.sqrt(dx * dx + dy * dy + 1), i = (y * S + x) * 4;
      d.data[i] = (dx * l * 0.5 + 0.5) * 255; d.data[i + 1] = (dy * l * 0.5 + 0.5) * 255; d.data[i + 2] = (l * 0.5 + 0.5) * 255; d.data[i + 3] = 255;
    }
    g.putImageData(d, 0, 0);
    return { colour: this.colour.canvas, orm: this.orm.canvas, normal: out, glow: this.glow.canvas };
  }
}

/** One copy of each building front: its size in metres, and how many windows it holds. */
export const FRONTS = [
  { name: 'f021', w: 43, h: 43, cols: 16, rows: 12 }, // stone fins
  { name: 'f022', w: 43, h: 43, cols: 12, rows: 12 }, // brick piers
  { name: 'f023', w: 34, h: 34, cols: 16, rows: 8 },  // glass
  { name: 'f024', w: 43, h: 43, cols: 8, rows: 12 },  // dark panels
  { name: 'f025', w: 43, h: 43, cols: 12, rows: 12 }, // grey stone
  { name: 'flats', w: 19.8, h: 19.8, cols: 6, rows: 6 },
];
export const FLATS = 5;

const words = ['CAFE', 'BOOKS', 'PHARMACY', 'BAKERY', 'SHOES', 'NOODLES', 'FLOWERS', 'BARBER'];
function shops(p: Paint) { // eight shopfronts, 40 m by 5 m
  const w = S / 8, hues: RGB[] = [[92, 28, 24], [24, 46, 56], [28, 58, 42], [122, 92, 40], [34, 34, 38], [104, 54, 30], [58, 36, 58], [24, 38, 66]], stone: RGB[] = [[104, 96, 86], [84, 80, 76], [120, 110, 98], [70, 60, 54]];
  for (let k = 0; k < 8; k++) {
    const x = k * w, h = hues[k], st = stone[k % 4]; p.rect(x, 0, w, S, st, 0.8, 0, 0.8);
    p.rect(x + 9, 70, w - 18, 150, h, 0.55, 0, 0.95); p.shade(x + 9, 205, w - 18, 15, 0.4);
    for (const g of [p.colour, p.glow]) { g.save(); g.translate(x + w / 2, 178); g.scale(0.3, 1.45); g.fillStyle = g === p.glow ? '#b8a888' : '#e8dcc0'; g.font = '600 62px "Avenir Next","Helvetica Neue",sans-serif'; g.textAlign = 'center'; g.fillText(words[k], 0, 0, 330); g.restore(); }
    p.rect(x + 8, 270, w - 16, 754, [30, 30, 32], 0.4, 0.5, 0.7);
    const panes = [[12, 0.6, 850], [0.64 * w, 0.27, 1024]]; // window, door
    for (const [a, f, foot] of panes) {
      const L = x + a, W = w * f, T = 290; p.rect(L, T, W, foot - T, [26, 22, 18], 0.07, 0, 0.3);
      for (const g of [p.colour, p.glow]) { // lit from the ceiling, dark towards the floor
        const l = g.createLinearGradient(0, T, 0, foot), lo = g === p.glow; l.addColorStop(0, lo ? 'rgb(214,164,98)' : 'rgb(196,160,112)'); l.addColorStop(0.35, lo ? 'rgb(120,84,46)' : 'rgb(116,92,64)'); l.addColorStop(1, lo ? 'rgb(24,15,8)' : 'rgb(36,28,20)'); g.fillStyle = l; g.fillRect(L, T, W, foot - T);
        for (let q = 0; q < 3; q++) { g.fillStyle = 'rgba(255,236,196,.9)'; g.fillRect(L + W * (0.18 + q * 0.3), T + 26, 4, 26); }
      }
      for (let row = 0; row < 3 && f > 0.4; row++) for (let q = 0; q < 15; q++) { const v = 30 + p.r() * 120, hh = 26 + p.r() * 66, y = foot - 60 - row * 120, c = [v, v * (0.6 + p.r() * 0.4), v * (0.4 + p.r() * 0.5)].map(n => n | 0); for (const g of [p.colour, p.glow]) { g.fillStyle = `rgba(${c.join()},${g === p.glow ? 0.35 : 0.9})`; g.fillRect(L + 3 + q * W / 15.5, y - hh, W / 19, hh); } }
      p.shade(L, T, W, 34, 0.35);
    }
    p.rect(x + 8, 850, w * 0.62 + 2, 174, st.map(v => v * 0.6) as RGB, 0.7, 0, 0.9); p.rect(x, 0, 7, S, st.map(v => v * 0.85) as RGB, 0.8, 0, 1); p.rect(x, 0, w, 40, st.map(v => v * 1.1) as RGB, 0.8, 0, 1);
  }
}
function steel(p: Paint) { // painted steel walkway, 8 m square
  p.rect(0, 0, S, S, [112, 30, 22], 0.6, 0.1, 0.4);
  for (const g of [p.height, p.colour]) { g.lineWidth = 40; g.strokeStyle = g === p.height ? '#c8c8c8' : 'rgb(126,36,26)'; for (const f of [0, S / 2]) { g.beginPath(); g.moveTo(f, 130); g.lineTo(f + S / 2, S - 130); g.moveTo(f + S / 2, 130); g.lineTo(f, S - 130); g.stroke(); } }
  for (const y of [0, S - 130]) p.rect(0, y, S, 130, [120, 33, 24], 0.5, 0.1, 0.85);
  for (const x of [0, S / 2]) p.rect(x - 26, 0, 52, S, [120, 33, 24], 0.5, 0.1, 0.85);
  for (let k = 0; k < 32; k++) for (const y of [24, 106, S - 106, S - 24]) p.rect(k * 32 + 10, y - 5, 10, 10, [112, 24, 16], 0.45, 0.2, 1);
  for (let k = 0; k < 260; k++) { const x = p.r() * S, y = p.r() * S, h = 10 + p.r() * 120, g = p.colour, l = g.createLinearGradient(0, y, 0, y + h); l.addColorStop(0, `rgba(58,26,14,${0.5 * p.r()})`); l.addColorStop(1, 'rgba(58,26,14,0)'); g.fillStyle = l; g.fillRect(x, y, 2 + p.r() * 9, h); }
}

function fabric(p: Paint) { // one cell of parachute nylon: a fine grid of thread, stitched seams, creases
  p.rect(0, 0, S, S, [236, 236, 236], 0.62, 0, 0.5);
  for (let k = 0; k < 44; k++) { // creases running back from the lines
    const x = p.r() * S, w = 10 + p.r() * 34, y = p.r() * S, len = 200 + p.r() * 700, lean = (p.r() - 0.5) * 160, up = p.r() < 0.5;
    for (let q = 0; q < 6; q++) { p.height.strokeStyle = up ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.05)'; p.height.lineWidth = w * (1 - q / 6); p.height.lineCap = 'round'; for (const o of [-S, 0, S]) { p.height.beginPath(); p.height.moveTo(x, y + o); p.height.quadraticCurveTo(x + lean, y + o + len / 2, x + lean * 0.4, y + o + len); p.height.stroke(); } }
  }
  for (let k = 0; k < S; k += 16) { p.colour.fillStyle = 'rgba(0,0,0,.05)'; p.colour.fillRect(k, 0, 2, S); p.colour.fillRect(0, k, S, 2); p.height.fillStyle = 'rgba(255,255,255,.05)'; p.height.fillRect(k, 0, 2, S); p.height.fillRect(0, k, S, 2); }
  for (const x of [0, S / 2 - 7, S - 14]) { p.colour.fillStyle = 'rgba(0,0,0,.16)'; p.colour.fillRect(x, 0, 14, S); p.height.fillStyle = 'rgba(255,255,255,.35)'; p.height.fillRect(x, 0, 14, S); }
}

function desert(p: Paint) { // 1.4 km of badlands: dry washes branch downhill between shelves of red rock
  const c = p.colour.createImageData(S, S), h = p.height.createImageData(S, S), m = 1400 / S, mix = (a: number, b: number, t: number) => a + (b - a) * t, lim = (v: number) => Math.max(0, Math.min(1, v));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const X = x * m, Y = y * m, wx = X + 34 * noise(X / 120, Y / 120, 1) + 9 * noise(X / 31, Y / 31, 2), wy = Y + 34 * noise(X / 120, Y / 120, 3) + 9 * noise(X / 31, Y / 31, 4);
    const big = Math.abs(noise(wx / 210, wy / 210, 5)), mid = Math.abs(noise(wx / 78, wy / 78, 6)), small = Math.abs(noise(wx / 27, wy / 27, 7)), fine = noise(X / 6, Y / 6, 8) * 0.5 + noise(X / 2.6, Y / 2.6, 9) * 0.5;
    const wash = Math.max(lim(1 - big * 16), lim(1 - mid * 11) * 0.75, lim(1 - small * 8) * 0.4), high = lim(big * 0.9 + mid * 0.45 + small * 0.22 + fine * 0.05), shelf = Math.floor(high * 7) / 7, step = lim((high * 7 - Math.floor(high * 7)) * 5), soil = noise(X / 14, Y / 14, 12) * 0.5 + noise(wx / 46, wy / 46, 13) * 0.6, rock = lim((high - 0.36) * 1.7 + soil * 0.22 + fine * 0.07), l = 0.92 + fine * 0.14 + 0.12 * noise(X / 300, Y / 300, 10) - (1 - step) * 0.1 * lim(rock * 2), k = (y * S + x) * 4;
    const scrub = wash < 0.5 && noise(X / 7 + fine, Y / 7 + fine * 2, 11) > 0.78 ? 0.8 : 1;
    c.data[k] = mix(mix(196, 166, rock), 214, wash) * l * scrub; c.data[k + 1] = mix(mix(138, 92, rock), 176, wash) * l * mix(1, scrub, 0.85); c.data[k + 2] = mix(mix(94, 58, rock), 136, wash) * l * scrub; c.data[k + 3] = 255;
    const e = lim((shelf * 0.45 + high * 0.55) * 0.9 + fine * 0.012) * 255; h.data[k] = h.data[k + 1] = h.data[k + 2] = e; h.data[k + 3] = 255;
  }
  p.colour.putImageData(c, 0, 0); p.height.putImageData(h, 0, 0);
}

const painted = new Map<string, Sheets>();
function sheets(name: string, paint: (p: Paint) => void, strength: number) {
  let s = painted.get(name); if (!s) { const p = new Paint(rng(name.length * 131 + name.charCodeAt(name.length - 1))); paint(p); s = p.done(strength); painted.set(name, s); } return s;
}
let twig: HTMLCanvasElement | null = null;
function leaves() { // a spray of leaves on a clear card
  if (twig) return twig;
  twig = document.createElement('canvas'); twig.width = twig.height = 256; const g = twig.getContext('2d')!, r = rng(31);
  for (let k = 0; k < 230; k++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * 112, v = 0.55 + r() * 0.6 - k * -0.0008; g.save(); g.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); g.rotate(r() * 6.28);
    g.fillStyle = `rgb(${(62 + r() * 26) * v | 0},${(80 + r() * 18) * v | 0},${(36 + r() * 12) * v | 0})`; g.beginPath(); g.ellipse(0, 0, 11 + r() * 5, 5 + r() * 2.5, 0, 0, 6.3); g.fill(); g.restore();
  }
  return twig;
}

export function makeSurfaces(scene: Scene, night: number, phone: boolean) {
  const dir = `city/${phone ? '1k' : '2k'}/`, sharp = phone ? 4 : 16;
  const load = (name: string, data: boolean, u = 1, v = 1) => { const t = new Texture(dir + name + '.webp', scene, false, true, undefined, null, why => lost(scene, name, why)); t.anisotropicFilteringLevel = sharp; t.gammaSpace = !data; t.uScale = u; t.vScale = v; return t; };
  const tex = (name: string, c: HTMLCanvasElement, data: boolean) => { const t = new DynamicTexture(name, c, scene, true); t.wrapU = t.wrapV = 1; t.anisotropicFilteringLevel = sharp; t.gammaSpace = !data; t.update(); return t; };
  const orm = (m: PBRMaterial) => { m.metallic = 1; m.roughness = 1; m.useRoughnessFromMetallicTextureAlpha = false; m.useRoughnessFromMetallicTextureGreen = true; m.useMetallnessFromMetallicTextureBlue = true; m.useAmbientOcclusionFromMetallicTextureRed = true; return m; };
  /** Big soft stains laid over everything at another scale, so repeats stop showing. */
  const grime = (m: PBRMaterial, u: number, v: number, amount: number) => { const d = m.detailMap; d.texture = load('grime', true, u, v); d.isEnabled = true; d.diffuseBlendLevel = amount; d.roughnessBlendLevel = 0; d.bumpLevel = 0; return m; };
  const flat = (name: string, c: Color3, rough = 0.8, metal = 0) => { const m = new PBRMaterial(name, scene); m.albedoColor = c.toLinearSpace(); m.roughness = rough; m.metallic = metal; return m; };
  const photo = (name: string, bright = 1, bumps = 1) => { const m = orm(new PBRMaterial(name, scene)); m.albedoTexture = load(name, false); m.bumpTexture = load(name + '_normal', true); m.bumpTexture.level = bumps; m.metallicTexture = load(name + '_orm', true); m.albedoColor = new Color3(bright, bright, bright); return m; };
  const build = (name: string, paint: (p: Paint) => void, strength: number, glow = 0) => {
    const s = sheets(name, paint, strength), m = orm(new PBRMaterial(name, scene));
    m.albedoTexture = tex(name, s.colour, false); m.bumpTexture = tex(name + 'N', s.normal, true); m.metallicTexture = tex(name + 'R', s.orm, true);
    if (glow > 0) { m.emissiveTexture = tex(name + 'E', s.glow, false); m.emissiveColor = Color3.White(); m.emissiveIntensity = glow; }
    return m;
  };
  // Each is made the first time a place asks for it, so the canyon never loads the city's pictures.
  const once = <T,>(f: () => T) => { let v: T | undefined; return () => v ??= f(); };
  const fronts = once(() => FRONTS.map(({ name }) => {
    const m = orm(new PBRMaterial(name, scene)); m.albedoTexture = load(name + (night > 0.15 ? '_night' : '_day'), false); m.bumpTexture = load(name + '_normal', true); m.metallicTexture = load(name + '_orm', true);
    if (night > 0.15) { m.emissiveTexture = load(name + '_lit', false); m.emissiveColor = Color3.White(); m.emissiveIntensity = night * 1.1; }
    return grime(m, 0.37, 0.29, 0.4);
  }));
  const concrete = once(() => { const m = flat('concrete', Color3.White(), 0.9); m.albedoTexture = load('concrete', false); return grime(m, 0.3, 0.2, 0.3); });
  const roofs = once(() => { const m = flat('roofs', Color3.White(), 0.88); m.albedoTexture = load('roofs', false); return m; });
  const leaf = once(() => { const m = flat('leaf', Color3.White(), 0.75), t = tex('leaves', leaves(), false); t.hasAlpha = true; m.albedoTexture = t; m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST; m.alphaCutOff = 0.35; m.backFaceCulling = false; return m; });
  /** Thin nylon. Colours come from the mesh. */
  const cloth = () => { const m = build('fabric', fabric, 3); m.metallic = 0; m.backFaceCulling = false; m.twoSidedLighting = true; return m; };
  const steels = once(() => grime(build('steel', steel, 2.5), 0.4, 0.3, 0.7)), fronting = once(() => build('shops', shops, 2, 0.35 + night * 0.5));
  const asphalt = once(() => grime(photo('asphalt', 1, 0.35), 0.11, 0.13, 0.5)), paving = once(() => grime(photo('paving'), 0.09, 0.07, 0.4));
  const cliff = once(() => grime(photo('cliff', 1, 1.3), 0.23, 0.17, 0.45)), riverbed = once(() => grime(photo('riverbed', 1.25, 0.8), 0.13, 0.11, 0.5));
  /** The desert seen from the air, painted once over 1.4 km so nothing repeats where you can see it. */
  const karst = once(() => grime(photo('karst', 1.35, 1.2), 0.21, 0.13, 0.5)), planks = once(() => photo('planks', 1.3, 1));
  const moss = once(() => { const m = grime(photo('moss', 1.1, 1.2), 0.17, 0.23, 0.5); m.zOffset = -1; m.zOffsetUnits = -6; m.forceDepthWrite = true; return m; });
  const foam = once(() => { const m = flat('foam', Color3.White(), 0.7); m.zOffset = -2; m.zOffsetUnits = -10; return m; });
  const silt = once(() => { const m = flat('silt', Color3.White(), 0.97); m.albedoTexture = load('concrete', false, 0.12, 0.12); m.zOffset = -2; m.zOffsetUnits = -20; return grime(m, 0.037, 0.021, 0.8); });
  const sand = once(() => { const s = sheets('desert', desert, 9), m = flat('sand', new Color3(0.8, 0.74, 0.7), 0.95); m.albedoTexture = tex('desert', s.colour, false); m.bumpTexture = tex('desertN', s.normal, true); for (const t of [m.albedoTexture, m.bumpTexture] as Texture[]) t.wrapU = t.wrapV = Texture.MIRROR_ADDRESSMODE;
    m.detailMap.texture = load('grime', true, 45, 53); m.detailMap.isEnabled = true; m.detailMap.diffuseBlendLevel = 0.6; m.detailMap.roughnessBlendLevel = 0; m.detailMap.bumpLevel = 0; return m; });
  return {
    flat, cloth, get fronts() { return fronts(); }, get roofs() { return roofs(); }, get leaf() { return leaf(); }, get shops() { return fronting(); }, get steel() { return steels(); },
    get asphalt() { return asphalt(); }, get paving() { return paving(); }, get concrete() { return concrete(); },
    get cliff() { return cliff(); }, get riverbed() { return riverbed(); }, get sand() { return sand(); }, get karst() { return karst(); }, get moss() { return moss(); }, get planks() { return planks(); }, get foam() { return foam(); }, get silt() { return silt(); },
  };
}
export type Surfaces = ReturnType<typeof makeSurfaces>;
