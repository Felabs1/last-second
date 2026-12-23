// People on the pavements. Each Mixamo walk is baked once into a small texture, so
// the graphics chip can animate the whole crowd without the processor touching a bone.
import '@babylonjs/core/Animations/animatable';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { model } from './load';
import { BakedVertexAnimationManager } from '@babylonjs/core/BakedVertexAnimation/bakedVertexAnimationManager';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';

export interface Walker { ax: 'x' | 'z'; v: number; x: number; y: number; z: number; turn: number; size: number }

/** Metres per second each walk was made for; any other speed and the feet would slide. */
export const PEOPLE = [['lewis', 1.47], ['joe', 1.47], ['brian', 1.47], ['elizabeth', 1.57], ['kate', 1.57], ['suzie', 1.57]] as const;

interface Batch { mesh: Mesh; own: Matrix; buf: Float32Array; list: Walker[] }

export class Crowd {
  private batches: Batch[] = []; private clocks: BakedVertexAnimationManager[] = [];
  private shown = true;
  constructor(private scene: Scene, walkers: Walker[], lite: boolean) { PEOPLE.forEach((p, k) => void this.load((lite ? 'lite/' : '') + p[0], p[1], walkers.filter((_, i) => i % PEOPLE.length === k))); }

  private load(name: string, pace: number, list: Walker[]) {
    const { scene } = this;
    return model(scene, `people/${name}`, box => {
      box.addAllToScene(); const meshes = box.meshes.filter(m => m.getTotalVertices()) as Mesh[], sk = box.skeletons[0], walk = box.animationGroups[0];
      // Play the walk through once, keeping every bone of every frame.
      const N = 24, wide = (sk.bones.length + 1) * 4, data = new Float32Array(wide * 4 * N); walk.start(true);
      for (let f = 0; f < N; f++) { walk.goToFrame(walk.from + (walk.to - walk.from) * f / N); sk.bones.forEach(b => b.getTransformNode()?.computeWorldMatrix(true)); sk.prepare(true); data.set(sk.getTransformMatrices(meshes[0]), f * wide * 4); }
      const clock = new BakedVertexAnimationManager(scene), last = (walk.to - walk.from) / 60 || 1; walk.stop(); box.animationGroups.forEach(g => g.dispose());
      clock.texture = RawTexture.CreateRGBATexture(data, wide, N, scene, false, false, Texture.NEAREST_NEAREST, 1); this.clocks.push(clock);
      for (const m of meshes) {
        const own = m.computeWorldMatrix(true).clone(), buf = new Float32Array(16 * list.length), play = new Float32Array(4 * list.length);
        list.forEach((w, i) => play.set([0, N - 1, Math.floor(i * 7.3) % N, N / last * Math.abs(w.v) / pace], i * 4));
        m.parent = null; m.position.setAll(0); m.rotationQuaternion = Quaternion.Identity(); m.scaling.setAll(1);
        m.bakedVertexAnimationManager = clock; m.thinInstanceSetBuffer('matrix', buf, 16, false); m.thinInstanceSetBuffer('bakedVertexAnimationSettingsInstanced', play, 4, true);
        m.alwaysSelectAsActiveMesh = true; m.isPickable = false; m.receiveShadows = true; (m.material as PBRMaterial).albedoColor.scaleToRef(0.7, (m.material as PBRMaterial).albedoColor);
        this.batches.push({ mesh: m, own, buf, list }); this.shown = true; // arrived late: the next update hides them if they should be
      }
    });
  }

  /** `at` says where along their path each walker is right now. */
  update(t: number, at: (w: Walker) => { x: number; z: number }, show = true) {
    if (!show && !this.shown) return; this.shown = show; for (const b of this.batches) { if (!show) { b.buf.fill(0, 0, 16); b.mesh.thinInstanceBufferUpdated('matrix'); } b.mesh.thinInstanceCount = show ? b.list.length : 1; } if (!show) return;
    for (const c of this.clocks) c.time = t;
    const M = new Matrix(), S = new Vector3(), Q = new Quaternion(), P = new Vector3();
    for (const b of this.batches) {
      b.list.forEach((w, k) => { const p = at(w); S.setAll(w.size); P.set(p.x, w.y, p.z); Quaternion.RotationYawPitchRollToRef(w.turn, 0, 0, Q); Matrix.ComposeToRef(S, Q, P, M); b.own.multiplyToRef(M, M); M.copyToArray(b.buf, k * 16); });
      b.mesh.thinInstanceBufferUpdated('matrix');
    }
  }
}
