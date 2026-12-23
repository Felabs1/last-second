// The jumper. While you fall you see out of their eyes: the hands follow targets
// near the camera and the arms bend to reach them. From outside they play Mixamo moves.
import '@babylonjs/core/Animations/animatable';
import { lost, model } from './load';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';

export type Move = 'fall' | 'hang' | 'land' | 'impact';
interface Arm { upper: TransformNode; fore: TransformNode; into: Matrix; at: Vector3; l1: number; l2: number; q1: Quaternion; q2: Quaternion; d1: Vector3; d2: Vector3; pole: Vector3 }

/** Where a bone is inside the jumper, before any move is played. */
export function inBody(n: TransformNode, body: TransformNode) { let m = Matrix.Identity(); for (let k: TransformNode | null = n; k && k !== body; k = k.parent as TransformNode | null) m = m.multiply(Matrix.Compose(k.scaling, k.rotationQuaternion ?? Quaternion.FromEulerVector(k.rotation), k.position)); return m; }
/** The backpack the parachute comes out of, sewn to the spine. */
export function sewPack(scene: Scene, back: TransformNode, spine: Matrix) {
  const m = new PBRMaterial('pack', scene); m.albedoColor = new Color3(0.018, 0.02, 0.026); m.roughness = 0.75; m.metallic = 0; m.environmentIntensity = 0.75;
  const y = spine.getTranslation().y, z = spine.getTranslation().z;
  const bag = CreateSphere('pack', { segments: 20, diameter: 1 }, scene), p = bag.getVerticesData(VertexBuffer.PositionKind)!, box = (v: number, e: number) => Math.sign(v) * Math.min(1, Math.abs(v) * 2) ** e / 2;
  for (let i = 0; i < p.length; i += 3) { const len = Math.max(Math.abs(p[i]), Math.abs(p[i + 1]), Math.abs(p[i + 2]) * 0.9) * 2 || 1, k = 0.55 + 0.45 / len; p[i] = box(p[i] * k, 0.75) * 0.32; p[i + 1] = box(p[i + 1] * k, 0.75) * 0.52; p[i + 2] = box(p[i + 2] * k, 0.9) * 0.17; }
  const n: number[] = []; VertexData.ComputeNormals(p, bag.getIndices()!, n); bag.setVerticesData(VertexBuffer.PositionKind, p); bag.setVerticesData(VertexBuffer.NormalKind, n);
  const hold = Matrix.Translation(0, y - 0.07, z - 0.19).multiply(Matrix.Invert(spine)), s = new Vector3(), q = new Quaternion(), t = new Vector3(); hold.decompose(s, q, t);
  bag.parent = back; bag.scaling.copyFrom(s); bag.rotationQuaternion = q; bag.position.copyFrom(t); bag.material = m; bag.receiveShadows = true; bag.alwaysSelectAsActiveMesh = true; bag.isPickable = false; return bag;
}

export class Jumper {
  /** Where the wrists should be, in front of the camera: left, then right. */
  readonly hands: TransformNode[];
  private body: TransformNode; private meshes: AbstractMesh[] = []; private moves = new Map<string, AnimationGroup>();
  private rest: { n: TransformNode; p: Vector3; q: Quaternion; s: Vector3 }[] = [];
  private head: TransformNode | null = null; private back: TransformNode | null = null; private armsIK: Arm[] = []; private eye = new Vector3();
  private pack: AbstractMesh | null = null; private mode: 'hidden' | 'eyes' | Move = 'hidden';

  constructor(private scene: Scene, private camera: Camera, private suit?: string) {
    this.body = new TransformNode('jumper', scene); this.body.rotationQuaternion = Quaternion.Identity();
    this.hands = [-1, 1].map(s => { const h = new TransformNode('hand' + s, scene); h.parent = camera; return h; });
    void this.load();
  }

  private load() {
    const { scene } = this;
    return model(scene, 'people/racer', box => {
      const suit = this.suit && new Texture(`people/suit_${this.suit}.webp`, scene, false, false, undefined, null, why => lost(scene, 'suit', why));
      box.addAllToScene(); box.rootNodes[0].parent = this.body; box.animationGroups.forEach(g => { g.stop(); this.moves.set(g.name, g); });
      this.meshes = box.meshes.filter(m => m.getTotalVertices()); for (const m of this.meshes) { m.alwaysSelectAsActiveMesh = true; m.isPickable = false; m.receiveShadows = true; const g = m.material as PBRMaterial; g.albedoColor.scaleToRef(0.62, g.albedoColor); g.environmentIntensity = 0.75; if (suit) g.albedoTexture = suit; }
      const nodes = new Map(box.transformNodes.map(n => [n.name, n]));
      for (const n of box.transformNodes) { n.rotationQuaternion ??= Quaternion.FromEulerVector(n.rotation); this.rest.push({ n, p: n.position.clone(), q: n.rotationQuaternion.clone(), s: n.scaling.clone() }); }
      this.head = nodes.get('Head')!;
      this.eye.copyFrom(inBody(this.head, this.body).getTranslation()).addInPlaceFromFloats(0, 0.09, 0.1);
      this.armsIK = ['Left', 'Right'].map((side, k) => {
        const upper = nodes.get(side + 'Arm')!, fore = nodes.get(side + 'ForeArm')!, hand = nodes.get(side + 'Hand')!, into = Matrix.Invert(inBody(upper.parent as TransformNode, this.body));
        return { upper, fore, into, at: upper.position.clone(), l1: fore.position.length(), l2: hand.position.length(), q1: upper.rotationQuaternion!.clone(), q2: fore.rotationQuaternion!.clone(), d1: fore.position.clone().normalize(), d2: hand.position.clone().normalize(), pole: Vector3.TransformNormal(new Vector3(k ? 1 : -1, -0.7, -0.1), into).normalize() };
      });
      this.back = nodes.get('Spine2')!; this.pack = sewPack(scene, this.back, inBody(this.back, this.body));
      this.apply(this.mode);
      scene.onBeforeRenderObservable.add(() => { if (this.mode === 'eyes') this.reach(); });
    });
  }

  /** Look out of the jumper's eyes. */
  eyes() { if (this.mode !== 'eyes') this.apply('eyes'); }
  hide() { if (this.mode !== 'hidden') this.apply('hidden'); }
  /** See the whole jumper, playing a move, standing or lying at this spot. */
  outside(move: Move, x: number, y: number, z: number, turn: Quaternion) {
    if (this.mode !== move) this.apply(move);
    this.body.position.set(x, y, z); this.body.rotationQuaternion!.copyFrom(turn);
  }

  /** Where the parachute is fastened, from outside. */
  shoulders(): Vector3 | null { this.back?.computeWorldMatrix(true); return this.back?.getAbsolutePosition() ?? null; }

  private apply(mode: typeof this.mode) {
    this.mode = mode; const first = mode === 'eyes';
    this.body.setEnabled(mode !== 'hidden');
    this.moves.forEach(g => g.stop()); for (const r of this.rest) { r.n.position.copyFrom(r.p); r.n.rotationQuaternion!.copyFrom(r.q); r.n.scaling.copyFrom(r.s); }
    this.body.parent = first ? this.camera : null; if (first) { this.body.position.copyFrom(this.eye).scaleInPlace(-1); this.body.rotationQuaternion!.set(0, 0, 0, 1); }
    this.pack?.setEnabled(!first);
    this.head?.scaling.setAll(first ? 0.001 : 1); // never look at the inside of your own helmet
    if (mode !== 'eyes' && mode !== 'hidden') {
      const g = this.moves.get(mode), skip = mode === 'land' ? 0.23 : mode === 'impact' ? 0.18 : 0; // begin as the feet, or the chest, reach the ground
      g?.start(mode === 'fall' || mode === 'hang', 1, g.from + (g.to - g.from) * skip, g.to);
    }
  }

  private reach() {
    this.armsIK.forEach((a, k) => {
      const goal = Vector3.TransformCoordinates(this.hands[k].position.subtract(this.body.position), a.into).subtractInPlace(a.at);
      const far = goal.length() || 1e-6, d = Math.min(far, (a.l1 + a.l2) * 0.995), dir = goal.scaleInPlace(1 / far);
      const along = (a.l1 * a.l1 - a.l2 * a.l2 + d * d) / (2 * d), out = Math.sqrt(Math.max(0, a.l1 * a.l1 - along * along));
      const bend = a.pole.subtract(dir.scale(Vector3.Dot(a.pole, dir))).normalize(), elbow = dir.scale(along).addInPlace(bend.scaleInPlace(out)), wrist = dir.scale(d);
      const turn = (rest: Quaternion, axis: Vector3, want: Vector3, node: TransformNode) => {
        const from = new Vector3(), q = new Quaternion(); axis.rotateByQuaternionToRef(rest, from); Quaternion.FromUnitVectorsToRef(from, want, q); q.multiplyToRef(rest, node.rotationQuaternion!);
      };
      turn(a.q1, a.d1, elbow.clone().normalize(), a.upper);
      const local = new Vector3(); wrist.subtract(elbow).normalize().rotateByQuaternionToRef(Quaternion.Inverse(a.upper.rotationQuaternion!), local);
      turn(a.q2, a.d2, local, a.fore);
    });
  }
}
