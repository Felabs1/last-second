import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { Vector3, Matrix, Quaternion } from '@babylonjs/core/Maths/math.vector';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { moverAt, rng, type City } from './city';
import { RINGS_AT, START_Y } from './sim';
import type { Level } from './levels';
import { Solids } from './shapes';
import { makeSurfaces } from './surfaces';
import { makeSky } from './sky';
import { Jumper } from './jumper';
import { Parachute, type P3 } from './parachute';
import { Rivals } from './rivals';
import { DECK } from './isles';
import { makeHelis, makePlane } from './aircraft';
import { makeRocks } from './rocks';
import { makeSea } from './sea';
import { Near } from './near';
import { makeStreets, soft, type Stage } from './streets';

export interface World {
  scene: Scene; camera: FreeCamera;
  /** The people you race. They are fetched the first time you ask. */
  crew(): Rivals; readonly hasCrew: boolean;
  plane: TransformNode; jumper: Jumper; canopy: Parachute; shadow: Mesh;
  setMovers(t: number): void; setCoins(taken: boolean[], t: number): void; live(t: number): void;
  /** The crowd steps back from here. `much` runs from 0 to 1; `clear` is the empty radius in metres. */
  room(x: number, z: number, much: number, clear?: number): void;
  /** Cars stop for these people. */
  people(p: { x: number; z: number }[]): void;
  /** Height of a parked car standing here, or 0. */
  carAt(x: number, z: number): number;
  splash?(x: number, z: number): void;
  wind(x: number, y: number, z: number, speed: number, dive: boolean, side?: { x: number; z: number }): void;
}

const phone = matchMedia('(pointer: coarse)').matches;
export function makeEngine(canvas: HTMLCanvasElement) {
  const engine = new Engine(canvas, false, { powerPreference: 'high-performance', stencil: false });
  return engine;
}

/** How sharp to draw, best first: pixels to each point of the screen. */
export const SHARP = phone ? [1.5, 1.25, 1, 0.8] : [1.75, 1.4, 1.1, 0.85];

/** What the jumper has on. Left out, it is the orange they began with. */
export interface Outfit { cloth?: P3; suit?: string }
export function makeWorld(engine: Engine, city: City, level: Level, outfit: Outfit = {}): World {
  const scene = new Scene(engine);
  scene.clearColor = new Color4(...level.haze, 1);
  scene.fogMode = Scene.FOGMODE_EXP2; scene.fogColor = new Color3(...level.haze); scene.fogDensity = level.place ? level.fog ?? 0.00019 : 0.00036 + level.cloud * 0.00012;
  scene.skipPointerMovePicking = true;

  const camera = new FreeCamera('eye', new Vector3(0, START_Y, 0), scene);
  camera.minZ = 0.1; camera.maxZ = 5200; camera.inputs.clear();

  const dir = new Vector3(...level.sunDir).normalize(), sun = new DirectionalLight('sun', dir, scene);
  sun.intensity = level.sun; sun.diffuse = new Color3(...level.sunCol);
  makeSky(scene, level, dir.scale(-1));

  const surf = makeSurfaces(scene, level.night, phone);
  const mat = (name: string, c: Color3, rough = 0.8, metal = 0) => surf.flat(name, c, rough, metal);
  surf.steel.emissiveColor = new Color3(0.03, 0.003, 0.002).scale(1 + level.night * 3.5); // danger must read even in deep shade
  const casters: Mesh[] = [], ground: Mesh[] = [], near: Near[] = []; let settled = false, beat = 0;

  // ---- The place itself
  const stage: Stage = (city.isles ? makeSea : city.land ? makeRocks : makeStreets)({ scene, city, level, surf, phone, casters, ground, near, soft: () => soft(scene) }), M = new Matrix(), Q = new Quaternion(), S = new Vector3(), P = new Vector3();

  const helis = makeHelis(scene, city.helis.length);
  const sliders = city.sliders.map(m => { const d = new Solids(8, 4); d.box(0, -m.hy, 0, m.hx * 2, m.hy * 2, m.hz * 2); d.under(0, -m.hy, 0, m.hx * 2, m.hz * 2, 0.8); const s = d.mesh('slider', scene, surf.steel, false); ground.push(s); return s; });

  // ---- Coins
  const coin = CreateTorus('coin', { diameter: 5, thickness: 0.5, tessellation: phone ? 20 : 32 }, scene), cm = new StandardMaterial('coin', scene);
  cm.diffuseColor = cm.specularColor = Color3.Black(); cm.emissiveColor = new Color3(1, 0.86, 0.12); cm.fogEnabled = false; coin.material = cm; coin.alwaysSelectAsActiveMesh = true;
  const cbuf = new Float32Array(16 * city.coins.length); coin.thinInstanceSetBuffer('matrix', cbuf, 16, false);

  const plane = makePlane(scene, level); plane.position.set(0, START_Y, -4);

  const jumper = new Jumper(scene, camera, outfit.suit);

  // ---- Parachute
  const cloth = surf.cloth(), cord = mat('cord', new Color3(0.32, 0.31, 0.29), 0.7), canopy = new Parachute(scene, cloth, cord, outfit.cloth); let crew: Rivals | null = null; ground.push(canopy.cloth);

  const unlit = (name: string, c: Color3, a: number) => { const m = new StandardMaterial(name, scene); m.diffuseColor = m.specularColor = Color3.Black(); m.emissiveColor = c; m.disableLighting = true; m.alpha = a; m.fogEnabled = false; return m; };
  const shadow = CreateDisc('shadow', { radius: 1, tessellation: 24 }, scene); shadow.material = unlit('shadow', Color3.Black(), 0); shadow.rotation.x = Math.PI / 2;

  const st = soft(scene);
  (shadow.material as StandardMaterial).opacityTexture = st;

  // ---- The landing target: rings of light thrown onto the street
  const tt = new DynamicTexture('target', 512, scene, true), tc = tt.getContext() as CanvasRenderingContext2D, R0 = RINGS_AT[2];
  tc.clearRect(0, 0, 512, 512); [['255,90,31', RINGS_AT[2]], ['255,255,255', RINGS_AT[1]], ['255,40,20', RINGS_AT[0]]].forEach(([c, q], k) => { tc.beginPath(); tc.arc(256, 256, 250 * Number(q) / R0, 0, 7); tc.globalCompositeOperation = 'destination-out'; tc.fill(); tc.globalCompositeOperation = 'source-over'; tc.fillStyle = `rgba(${c},${[0.34, 0.2, 0.6][k]})`; tc.fill(); tc.lineWidth = 9; tc.strokeStyle = `rgba(${c},1)`; tc.stroke(); });
  tt.hasAlpha = true; tt.update();
  const aim = CreateDisc('target', { radius: R0 * 256 / 250, tessellation: 48 }, scene), at = unlit('target', Color3.White(), 1); at.diffuseTexture = tt; at.emissiveTexture = tt; at.useAlphaFromDiffuseTexture = true; at.zOffset = -4; at.zOffsetUnits = -40; aim.material = at; aim.rotation.x = Math.PI / 2; aim.isPickable = false;

  // ---- Wind you can see from above: long streaks blowing across each layer
  const PER = phone ? 26 : 44, breeze = CreateBox('breeze', { size: 1 }, scene); breeze.material = unlit('breeze', new Color3(0.95, 0.97, 1), 0.5); breeze.alwaysSelectAsActiveMesh = true; breeze.isPickable = false;
  const bbuf = new Float32Array(16 * Math.max(1, PER * city.winds.length)), br = rng(level.seed + 31), bits = city.winds.flatMap(w => Array.from({ length: PER }, () => ({ w, a: br() * 160, b: (br() - 0.5) * 70, y: w.bottom + br() * (w.top - w.bottom), v: 22 + br() * 16, L: 5 + br() * 7 }))); breeze.thinInstanceSetBuffer('matrix', bbuf, 16, false);
  const blow = (t: number) => {
    if (!bits.length) return;
    bits.forEach((q, k) => { const s = Math.sign(q.w.x || q.w.z), a = (((q.a + s * q.v * t) % 160) + 160) % 160 - 80, x = q.w.x !== 0; S.set(x ? q.L : 0.15, 0.05, x ? 0.15 : q.L); P.set(x ? a : q.b, q.y + Math.sin(t * 2 + q.a) * 0.6, x ? q.b : a); Q.set(0, 0, 0, 1); Matrix.ComposeToRef(S, Q, P, M); M.copyToArray(bbuf, k * 16); });
    breeze.thinInstanceBufferUpdated('matrix');
  };

  // ---- Clouds you fall through
  const ct = new DynamicTexture('cloud', { width: 256, height: 256 }, scene, true), k2 = ct.getContext() as CanvasRenderingContext2D, cr = rng(3);
  for (let k = 0; k < 70; k++) { const x = 128 + (cr() - 0.5) * 140, y = 128 + (cr() - 0.5) * 140, R = 14 + cr() * 38, gr = k2.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, 'rgba(255,255,255,.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); k2.fillStyle = gr; k2.fillRect(0, 0, 256, 256); }
  ct.hasAlpha = true; ct.update();
  const clm = unlit('cloud', Color3.Lerp(new Color3(...level.haze), Color3.White(), 0.55 - level.night * 0.4), 0.7); clm.opacityTexture = ct; clm.backFaceCulling = false;
  for (let k = 0; k < 15; k++) { const c = CreatePlane('cloud', { size: 90 + cr() * 130 }, scene), near = k < 5; c.material = clm; c.rotation.set(Math.PI / 2, 0, cr() * 6); c.position.set((cr() - 0.5) * (near ? 170 : 1100), 650 + cr() * 90, near ? 10 + (cr() - 0.5) * 170 : 100 + cr() * 800); c.freezeWorldMatrix(); }

  // ---- Streaks of air, wrapped around you
  const N = phone ? 70 : 130, streak = CreateBox('air', { size: 1 }, scene), am = unlit('air', new Color3(0.9, 0.93, 1), 0.3); streak.material = am; streak.alwaysSelectAsActiveMesh = true;
  const abuf = new Float32Array(16 * N), seeds = Array.from({ length: N }, () => [cr(), cr(), cr()]); streak.thinInstanceSetBuffer('matrix', abuf, 16, false);
  const wrap = (v: number, c: number, L: number) => c + ((((v - c) % L) + L) % L) - L / 2;

  // ---- Sun shadows. Nothing that casts one moves, so they are drawn once and kept.
  sun.autoUpdateExtends = false; sun.autoCalcShadowZBounds = false; sun.position = dir.scale(-900); const reach = city.isles ? 380 : phone ? 210 : 270;
  sun.orthoLeft = sun.orthoBottom = -reach; sun.orthoRight = sun.orthoTop = reach; sun.shadowMinZ = 0; sun.shadowMaxZ = 1900;
  const sg = new ShadowGenerator(phone ? 2048 : 4096, sun); sg.usePercentageCloserFiltering = true; sg.filteringQuality = phone ? ShadowGenerator.QUALITY_MEDIUM : ShadowGenerator.QUALITY_HIGH; sg.bias = 0.0012; sg.normalBias = 0.03;
  for (const m of casters) { sg.addShadowCaster(m); m.receiveShadows = true; } for (const m of ground) m.receiveShadows = true;
  stage.models(m => { m.receiveShadows = true; sg.addShadowCaster(m); });
  const map = sg.getShadowMap()!; scene.executeWhenReady(() => { map.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE; map.onAfterUnbindObservable.addOnce(() => { settled = true; }); }); // what is far away still throws its shadow, so it is left out only after this

  // ---- The lens
  const lens = new DefaultRenderingPipeline('lens', true, scene, [camera]); lens.samples = phone ? 1 : 4; lens.fxaaEnabled = phone;
  lens.bloomEnabled = !phone || level.night > 0.5; lens.bloomThreshold = 0.85; lens.bloomWeight = 0.22 + level.night * 0.25; lens.bloomScale = 0.5; lens.bloomKernel = phone ? 32 : 64;
  const ip = lens.imageProcessing; ip.toneMappingEnabled = true; ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES; ip.exposure = 1.45; ip.contrast = 1.15; ip.vignetteEnabled = true; ip.vignetteWeight = 1.6; ip.vignetteColor = new Color4(0, 0, 0, 0);
  lens.grainEnabled = !phone; lens.grain.intensity = 5; lens.grain.animated = true;

  return {
    get hasCrew() { return !!crew; },
    crew: () => crew ??= new Rivals(scene, cloth, cord, s => { if (!city.isles || s.surfaceBelow() > 0.5) return true; const p = moverAt(city.target, s.t); return Math.abs(s.x - p.x) < DECK && Math.abs(s.z - p.z) < DECK; }),
    room: stage.room, people: stage.people, carAt: stage.carAt, splash: stage.splash,
    scene, camera, plane, jumper, canopy, shadow,
    setMovers(t) {
      const g = moverAt(city.target, t); aim.position.set(g.x, 0.19, g.z); stage.deck?.(g.x, g.z);
      city.sliders.forEach((m, k) => { const p = moverAt(m, t); sliders[k].position.set(p.x, p.y, p.z); });
      city.helis.forEach((h, k) => { const p = moverAt(h, t), m = helis[k]; m.root.position.set(p.x, p.y, p.z); m.root.rotation.set(0.12, (h.axis === 'x' ? Math.PI / 2 : 0) + (p.dir < 0 ? Math.PI : 0), 0); if (m.rotor) m.rotor.rotation.y = performance.now() / 23; if (m.fan) m.fan.rotation.x = performance.now() / 11; });
    },
    setCoins(taken, t) {
      city.coins.forEach((c, k) => { const s = taken[k] ? 0 : 1 + 0.08 * Math.sin(t * 4 + k); S.setAll(s); P.set(c.x, c.y, c.z); Q.set(0, 0, 0, 1); Matrix.ComposeToRef(S, Q, P, M); M.copyToArray(cbuf, k * 16); });
      coin.thinInstanceBufferUpdated('matrix');
    },
    live(t) { blow(t); stage.live(t); if (settled && beat++ % 5 === 0) for (const n of near) n.look(camera.position); },
    wind(x, y, z, speed, dive, side) {
      const tilt = Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly, new Vector3((side?.x ?? 0) * 0.16, 1, (side?.z ?? 0) * 0.16).normalize(), new Quaternion());
      const a = Math.max(0, speed / 55 - 0.2), len = a * (dive ? 9 : 6); am.alpha = Math.min(0.3, a * 0.36); streak.setEnabled(a > 0.02);
      for (let k = 0; k < N; k++) {
        const s = seeds[k]; let px = wrap(s[0] * 26, x, 26), pz = wrap(s[1] * 26, z, 26);
        const dx = px - x, dz = pz - z, d = Math.hypot(dx, dz); if (d < 2.6) { px = x + (dx / (d || 1)) * 2.6; pz = z + (dz / (d || 1)) * 2.6; } // never through your eyes
        S.set(0.018, len, 0.018); P.set(px, wrap(s[2] * 50, y - 14, 50), pz); Matrix.ComposeToRef(S, tilt, P, M); M.copyToArray(abuf, k * 16);
      }
      streak.thinInstanceBufferUpdated('matrix');
    },
  };
}
