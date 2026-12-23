// The cars in the streets. Each kind is two meshes: the paintwork, which takes any colour, and the rest.
import { model } from './load';
import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { Solids, type V } from './shapes';

/** v: cruising speed, with its direction; 0 is parked. `on` and `now` are where a moving car is and how fast it goes. */
export interface Car { x: number; y: number; z: number; turn: number; axis: 'x' | 'z'; v: number; kind: number; col: V; on?: number; now?: number }
/** Name, how common, half its length in metres. Taxis and trucks keep their own colour. */
export const KINDS = [
  { name: 'taxi', share: 0.2, half: 2.6, own: true }, { name: 'saloon', share: 0.2, half: 2.6, own: false }, { name: 'modern', share: 0.24, half: 2.4, own: false },
  { name: 'hatch', share: 0.18, half: 2.1, own: false }, { name: 'van', share: 0.1, half: 2.7, own: false }, { name: 'truck', share: 0.08, half: 3.6, own: true },
];
export const pickKind = (v: number) => { for (let k = 0; k < KINDS.length; k++) if ((v -= KINDS[k].share) < 0) return k; return 2; };

export interface Spot { x: number; z: number }
const PASS = 7, CYCLE = 18; // half a crossing in metres, and seconds for the lights to go round
/** Green for one direction of travel. All red for two seconds in between, so the crossing empties. */
export const green = (axis: 'x' | 'z', t: number) => { const p = (((t + (axis === 'x' ? 0 : CYCLE / 2)) % CYCLE) + CYCLE) % CYCLE; return p < CYCLE / 2 - 2.5; };

/** Cars in one lane, each following the one in front. Nobody drives through a person, a red light or another car. */
export class Lane {
  readonly dir: number;
  constructor(readonly cars: Car[], private length: number, private crossings: number[]) {
    this.dir = Math.sign(cars[0].v); for (const c of cars) { c.on = c[c.axis]; c.now = Math.abs(c.v); }
    cars.sort((a, b) => (a.on! - b.on!) * this.dir);
  }
  private ahead(from: number, to: number) { const L = this.length * 2; return ((((to - from) * this.dir) % L) + L) % L; }
  step(dt: number, t: number, people: Spot[]) {
    const { cars } = this, { axis } = cars[0], across = cars[0][axis === 'x' ? 'z' : 'x'], L = this.length * 2, go = green(axis, t), was = cars.map(c => c.on!);
    const inWay = people.filter(p => Math.abs(p[axis === 'x' ? 'z' : 'x'] - across) < 2.3).map(p => p[axis]);
    cars.forEach((c, k) => {
      const half = KINDS[c.kind].half, next = cars[(k + 1) % cars.length]; let room = cars.length > 1 ? this.ahead(was[k], was[(k + 1) % cars.length]) - half - KINDS[next.kind].half - 1.6 : 1e9;
      for (const p of inWay) { const d = this.ahead(was[k], p); if (d > half * 0.5 && d < L / 2) room = Math.min(room, d - half - 1.8); }
      if (!go) for (const line of this.crossings) { const d = this.ahead(was[k], line - this.dir * PASS) - half; if (d > -1 && d < 60) room = Math.min(room, d - 0.4); }
      const top = Math.abs(c.v), safe = Math.sqrt(2 * 5 * Math.max(0, room)), want = Math.min(top, safe);
      c.now = want < c.now! ? Math.max(want, c.now! - 22 * dt) : Math.min(want, c.now! + 2.6 * dt);
      const move = Math.min(c.now * dt, Math.max(0, room)); let on = c.on! + move * this.dir; if (on > this.length) on -= L; else if (on < -this.length) on += L; c.on = on;
    });
  }
}

// Within `close` metres a car is drawn in full; further away a much simpler copy is drawn, and beyond `tiny` metres no more than two boxes
type Three<T> = [T, T, T];
interface Set { cars: Car[]; mesh: Three<Mesh[]>; m: Three<Float32Array>; c: Three<Float32Array>; own?: V }
const OWN: Record<string, V> = { taxi: [0.55, 0.3, 0.02], truck: [0.3, 0.3, 0.3] }; // seen from too far for their pictures

export class Cars {
  private sets: Set[] = []; private lanes: Lane[] = []; private parked: Car[]; private tall = KINDS.map(() => 1.45); private last = 0; private turn = 0;
  /** People standing, or about to land, in the road. */
  people: Spot[] = [];

  constructor(private scene: Scene, cars: Car[], night: number, lane: number, crossings: number[], private plain: PBRMaterial, private close: number, private tiny: number) {
    this.parked = cars.filter(c => !c.v); const by = new Map<string, Car[]>();
    for (const c of cars) if (c.v) { const k = [c.axis, c[c.axis === 'x' ? 'z' : 'x'], Math.sign(c.v)].join(); by.set(k, [...(by.get(k) ?? []), c]); }
    this.lanes = [...by.values()].map(l => new Lane(l, lane, crossings));
    KINDS.forEach((k, i) => { const mine = cars.filter(c => c.kind === i); if (k.own) for (const c of mine) c.col = [1, 1, 1]; if (mine.length) void this.load(k.name, i, mine, night); });
  }

  private load(name: string, kind: number, cars: Car[], night: number) {
    const { scene } = this;
    return model(scene, `cars/${name}`, box => {
      const n = cars.length, buf = (k: number): Three<Float32Array> => [new Float32Array(k * n), new Float32Array(k * n), new Float32Array(k * n)];
      box.addAllToScene(); const set: Set = { cars, mesh: [[], [], []], m: buf(16), c: buf(4), own: OWN[name] };
      for (const mesh of box.meshes as Mesh[]) {
        if (!mesh.getTotalVertices()) continue;
        const at = mesh.computeWorldMatrix(true).clone(), m = mesh.material!.clone(mesh.material!.name) as PBRMaterial, paint = /paint/.test(m.name), far = /_far/.test(mesh.name) ? 1 : 0;
        mesh.parent = null; mesh.position.setAll(0); mesh.rotationQuaternion = Quaternion.Identity(); mesh.scaling.setAll(1); mesh.bakeTransformIntoVertices(at); mesh.refreshBoundingInfo(); if (paint) this.tall[kind] = mesh.getBoundingInfo().boundingBox.maximum.y;
        mesh.material = m; m.backFaceCulling = false;
        m.environmentIntensity = 0.8; m.emissiveIntensity = paint ? 0 : 0.35 + night * 5; if (!paint) m.albedoColor = new Color3(0.8, 0.8, 0.8);
        mesh.thinInstanceSetBuffer('matrix', set.m[far], 16, false); if (paint) mesh.thinInstanceSetBuffer('color', set.c[far], 4, false);
        mesh.alwaysSelectAsActiveMesh = true; mesh.isPickable = false; mesh.receiveShadows = true; set.mesh[far].push(mesh);
      }
      const L = KINDS[kind].half * 2, H = this.tall[kind], s = new Solids(), van = /van|truck/.test(name); s.box(0, 0.25, 0, 1.75, H * (van ? 0.45 : 0.42), L); s.box(0, 0.25 + H * (van ? 0.45 : 0.42), van ? -L * 0.05 : -L * 0.06, 1.55, H * (van ? 0.5 : 0.36), L * (van ? 0.8 : 0.48), 0.12, true, false); s.quad([[-0.7, H, -L * 0.28], [0.7, H, -L * 0.28], [0.7, H, L * 0.14], [-0.7, H, L * 0.14]], [0, 1, 0], 1, 1, 0.9);
      const dot = s.mesh('tiny', scene, this.plain, false); dot.thinInstanceSetBuffer('matrix', set.m[2], 16, false); dot.thinInstanceSetBuffer('color', set.c[2], 4, false); dot.alwaysSelectAsActiveMesh = true; dot.isPickable = false; dot.receiveShadows = true; set.mesh[2].push(dot);
      this.sets.push(set);
    });
  }

  /** Height of the parked car under this spot: its roof in the middle, its bonnet at the ends. */
  under(x: number, z: number) {
    for (const c of this.parked) { const a = Math.abs((c.axis === 'x' ? x : z) - c[c.axis]), w = Math.abs(c.axis === 'x' ? z - c.z : x - c.x), h = KINDS[c.kind].half; if (a < h && w < 1) return c.y + (a < h * 0.5 ? this.tall[c.kind] : this.tall[c.kind] * 0.66); }
    return 0;
  }

  update(t: number) {
    const dt = Math.min(0.1, Math.max(0, t - this.last)); this.last = t; for (const l of this.lanes) l.step(dt, t, this.people);
    const eye = this.scene.activeCamera!.position; if (eye.y > 160 && this.turn++ % 3) return; // from up there, twenty times a second looks the same
    for (const s of this.sets) {
      const count = [0, 0, 0];
      for (const c of s.cars) {
        const x = c.v && c.axis === 'x' ? c.on! : c.x, z = c.v && c.axis === 'z' ? c.on! : c.z, d = (x - eye.x) ** 2 + (c.y - eye.y) ** 2 + (z - eye.z) ** 2, far = d < this.close * this.close ? 0 : d < this.tiny * this.tiny ? 1 : 2, k = count[far]++, m = s.m[far], o = k * 16, sin = Math.sin(c.turn), cos = Math.cos(c.turn);
        m.fill(0, o, o + 16); m[o] = m[o + 10] = cos; m[o + 2] = -sin; m[o + 8] = sin; m[o + 5] = m[o + 15] = 1; m[o + 12] = x; m[o + 13] = c.y; m[o + 14] = z; s.c[far].set(far === 2 && s.own || c.col, k * 4); s.c[far][k * 4 + 3] = 1;
      }
      s.mesh.forEach((group, far) => {
        if (!count[far]) { s.m[far].fill(0, 0, 16); count[far] = 1; } // never none: Babylon would prepare the paint without its colours, and keep it that way
        for (const m of group) { m.thinInstanceCount = count[far]; m.thinInstanceBufferUpdated('matrix'); if (/paint|tiny/.test(m.name)) m.thinInstanceBufferUpdated('color'); }
      });
    }
  }
}
