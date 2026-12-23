// The people you race, drawn from outside: standing at the door, falling, under
// their parachutes, on the ground. Each one is moved by their own recorded jump.
import '@babylonjs/core/Animations/animatable';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Material } from '@babylonjs/core/Materials/material';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { Scene } from '@babylonjs/core/scene';
import type { City } from './city';
import { inBody, sewPack, type Move } from './jumper';
import { lost, model } from './load';
import { Parachute, type P3 } from './parachute';
import { Playback, START_Y, turned, type Sim } from './sim';
import type { Rival } from './race';

/** Blue, lime, violet: the suit picture, the parachute's cloth, and the name on screen. */
export const SUITS: { file: string; cloth: P3; ink: string }[] = [
  { file: 'blue', cloth: [0.02, 0.17, 0.55], ink: '#7cc4ff' }, { file: 'lime', cloth: [0.36, 0.5, 0.03], ink: '#d9ff4a' }, { file: 'violet', cloth: [0.33, 0.06, 0.55], ink: '#dda2ff' },
];
/** Where they stand at the door, and which way they drift apart as they leave the plane. */
const DOOR = [[-0.76, -1.45], [0.76, -1.4], [0.02, -1.3]], LANE = [[-2.3, 5], [2.2, 6.5], [0.3, 9]];

/** Which way each parachute drops: outwards, clear of the others. */
const FALL = [[-0.8, 0.6], [0.8, 0.6], [0, -1]];

const WAIST = new Vector3(0, 1, 0);

class Body {
  readonly at = new Vector3(); playback: Playback | null = null; rival: Rival | null = null;
  private node: TransformNode; private groups = new Map<string, AnimationGroup>(); private move: Move | 'stand' | null = null; private back: TransformNode | null = null; private turn = new Quaternion();
  private t = 0; private down = 0; private open = 0.22; private vy = 0; private dive = 0; private y = 0;
  constructor(scene: Scene, private k: number, private wing: Parachute) { this.node = new TransformNode('rival' + k, scene); this.node.rotationQuaternion = new Quaternion(); this.node.setEnabled(false); }

  dress(roots: TransformNode[], groups: AnimationGroup[], scene: Scene) {
    const root = roots[0]; root.parent = this.node; for (const g of groups) { g.stop(); this.groups.set(g.name, g); }
    const suit = new Texture(`people/suit_${SUITS[this.k].file}.webp`, scene, false, false, undefined, null, why => lost(scene, 'suit', why));
    for (const m of root.getChildMeshes().filter(q => q.getTotalVertices()) as AbstractMesh[]) { m.alwaysSelectAsActiveMesh = true; m.isPickable = false; const g = m.material as PBRMaterial; g.albedoTexture = suit; g.albedoColor.scaleToRef(0.62, g.albedoColor); g.environmentIntensity = 0.75; }
    this.back = root.getDescendants(false).find(n => n.name === 'Spine2') as TransformNode; sewPack(scene, this.back, inBody(this.back, this.node));
  }
  hide() { this.node.setEnabled(false); this.wing.hide(); this.move = null; this.playback = null; }
  ready(city: City, rival: Rival) { this.hide(); this.rival = rival; this.playback = new Playback(city, rival.rec); this.t = this.down = this.vy = this.dive = 0; this.open = 0.22; }

  private play(move: Move | 'stand') {
    if (this.move === move) return; this.move = move; this.groups.forEach(g => g.stop());
    const g = this.groups.get(move === 'stand' ? 'land' : move); if (!g) return; const long = g.to - g.from;
    if (move === 'stand') { g.start(false, 1, g.to - 0.01 * long, g.to); return; }
    g.start(move === 'fall' || move === 'hang', 1, g.from + long * (move === 'land' ? 0.23 : move === 'impact' ? 0.18 : this.k * 0.3), g.to); if (move === 'fall') g.goToFrame(g.from + long * this.k * 0.3);
  }
  private put(x: number, y: number, z: number) { this.node.position.set(x, y, z); this.at.set(x, y + 1, z); }

  /** `eye` is you: nobody is ever drawn inside your head. `lag` is the time since the last whole tick. */
  draw(dt: number, lag: number, eye: Vector3, door: boolean, carAt: (x: number, z: number) => number) {
    const s = this.playback?.sim; if (!s) return; this.node.setEnabled(true); const [dx, dz] = DOOR[this.k], [lx, lz] = LANE[this.k], q = this.turn;
    if (door) { this.play('stand'); Quaternion.RotationYawPitchRollToRef(-dx * 0.25, 0, 0, q); this.node.rotationQuaternion!.copyFrom(q); this.put(dx, START_Y - 1.62, -4 + dz); return; }
    this.t += dt;
    if (s.phase === 'falling' || s.phase === 'opening') {
      const y = s.y + s.vy * lag, away = Math.min(1, this.t / 1.6), near = 0.2 + 0.8 * Math.min(1, Math.max(0, (y - 580) / 110)); // side by side in the open, tucked in between the walls
      let x = s.x + s.vx * lag + (dx + (lx - dx) * away) * near, z = s.z + s.vz * lag + (dz + (lz - dz) * away) * near;
      const ex = x - eye.x, ez = z - eye.z, d = Math.hypot(ex, ez), want = this.t < 1.1 ? 0 : 2.3 * Math.max(0, 1 - Math.abs(y - eye.y) / 3); if (d < want) { const ux = d > 0.05 ? ex / d : Math.sign(lx), uz = d > 0.05 ? ez / d : 0; x = eye.x + ux * want; z = eye.z + uz * want; }
      if (s.phase === 'falling') {
        this.play('fall'); this.dive += ((this.playback!.diving ? 1 : 0) - this.dive) * (1 - Math.exp(-4 * dt));
        const yaw = this.t * 0.12 * (this.k - 1), pitch = this.dive * 0.95 + Math.sin(this.t * 2.1 + this.k) * 0.06, roll = -s.vx * 0.02, go = turned(s, lag);
        Quaternion.RotationYawPitchRollToRef(yaw, pitch, roll, q); this.put(x, y - 1, z);
        if (go.yaw || go.pitch) { const was = WAIST.rotateByQuaternionToRef(q, new Vector3()); Quaternion.RotationYawPitchRollToRef(yaw + go.yaw, pitch + go.pitch, roll, q); this.node.position.addInPlace(was.subtractInPlace(WAIST.rotateByQuaternionToRef(q, new Vector3()))); } // round the waist, not the feet
      } else {
        this.play('hang'); q.set(0, 0, 0, 1); this.put(x, y - 1, z); this.open = Math.min(0.3, this.open + dt * 0.3); this.fly(s, 0, 0, 0.42);
      }
      this.node.rotationQuaternion!.copyFrom(q); this.y = this.node.position.y; return;
    }
    const floor = Math.max(s.surfaceBelow(), s.surfaceBelow() < 0.5 ? carAt(s.x, s.z) : 0); q.set(0, 0, 0, 1);
    if (s.phase === 'open') {
      const landed = s.y - 1 <= floor + 0.02, wet = landed && !this.dry(s); if (landed) this.down += dt; this.play(landed && !wet ? 'land' : 'hang'); this.node.rotationQuaternion!.copyFrom(q);
      this.put(s.x, wet ? -1.05 + Math.sin(this.t * 1.6) * 0.05 : Math.max(s.y - 1, floor + 0.16), s.z - (landed && !wet ? 0.87 : 0)); this.open = Math.min(1, this.open + dt * 1.25);
      this.fly(s, Math.min(1, this.down / 2.4), floor, 0);
    } else { // hit something: it is a long way down
      this.vy = Math.max(-55, this.vy - 9.81 * dt); this.y = Math.max(floor + 0.16, this.y + this.vy * dt); const landed = this.y <= floor + 0.17; this.play(landed ? 'impact' : 'fall'); this.wing.hide();
      if (!landed) Quaternion.RotationYawPitchRollToRef(this.t * 0.7, this.t * 2.2, 0, q); this.node.rotationQuaternion!.copyFrom(q); this.put(s.x, this.y, s.z);
    }
  }
  /** On the street, the rock or the deck, rather than in the sea. */
  dry: (s: Sim) => boolean = () => true;
  private fly(s: Sim, sink: number, floor: number, tilt: number) {
    const n = this.node.position; this.back?.computeWorldMatrix(true); const b = this.back?.getAbsolutePosition();
    this.wing.update({ x: b?.x ?? n.x, y: b?.y ?? n.y + 1.4, z: b?.z ?? n.z, tilt, roll: Math.sin(this.t * 1.3 + this.k) * 0.05 * (1 - sink) - s.vx * 0.02 * (1 - sink), open: this.open, sink, floor, awayX: FALL[this.k][0], awayZ: FALL[this.k][1], t: this.t });
  }
}

export class Rivals {
  readonly bodies: Body[];
  constructor(scene: Scene, cloth: Material, cord: Material, private dry: (s: Sim) => boolean) {
    this.bodies = SUITS.map((c, k) => { const b = new Body(scene, k, new Parachute(scene, cloth, cord, c.cloth)); b.dry = this.dry; return b; });
    void model(scene, 'people/racer', box => { for (const b of this.bodies) { const got = box.instantiateModelsToScene(n => n, true, { doNotInstantiate: true }); b.dress(got.rootNodes as TransformNode[], got.animationGroups, scene); } });
  }
  ready(city: City, rivals: Rival[]) { this.bodies.forEach((b, k) => rivals[k] ? b.ready(city, rivals[k]) : b.hide()); }
  hide() { for (const b of this.bodies) b.hide(); }
  step() { for (const b of this.bodies) b.playback?.step(); }
  draw(dt: number, lag: number, eye: Vector3, door: boolean, carAt: (x: number, z: number) => number) { for (const b of this.bodies) b.draw(dt, lag, eye, door, carAt); }
}
/** Where a point in the world is on the screen, from 0 to 1, or null if it is behind you. */
export function onScreen(p: Vector3, scene: Scene): { x: number; y: number } | null {
  const m = scene.getTransformMatrix(), e = m.m, w = p.x * e[3] + p.y * e[7] + p.z * e[11] + e[15]; if (w < 0.5) return null; const v = Vector3.TransformCoordinates(p, m as Matrix);
  return Math.abs(v.x) > 0.97 || Math.abs(v.y) > 0.97 ? null : { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
}
