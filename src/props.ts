// Detailed models placed around the streets where you land.
import { model } from './load';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { Near } from './near';
import { PITCH, type City } from './city';
import type { Level } from './levels';

export interface Place { x: number; y: number; z: number; turn: number; size: number; tip?: number }

export function scatter(scene: Scene, file: string, places: Place[], ready: (m: Mesh) => void, near?: Near[], range = 0) {
  return model(scene, file, box => {
    box.addAllToScene();
    for (const m of box.meshes as Mesh[]) {
      if (!m.getTotalVertices()) continue;
      const own = m.computeWorldMatrix(true).clone(), buf = new Float32Array(16 * places.length);
      m.parent = null; m.position.setAll(0); m.rotationQuaternion = Quaternion.Identity(); m.scaling.setAll(1);
      places.forEach((p, k) => own.multiply(Matrix.Compose(new Vector3(p.size, p.size, p.size), Quaternion.FromEulerAngles(p.tip ?? 0, p.turn, 0), new Vector3(p.x, p.y, p.z))).copyToArray(buf, k * 16));
      if (near && range) near.push(new Near(m, places, range, buf)); else m.thinInstanceSetBuffer('matrix', buf, 16, true); m.alwaysSelectAsActiveMesh = true; m.isPickable = false; if (m.material) m.material.backFaceCulling = false; ready(m);
    }
  });
}

export function addProps(scene: Scene, level: Level, city: City, poles: { x: number; y: number; z: number; turn: number }[], ready: (m: Mesh) => void, near: Near[], phone: boolean) {
  void scatter(scene, 'city/street_lamp_01', poles.map(p => ({ ...p, size: 1.25 })), m => {
    const g = m.material as PBRMaterial; if (/glass/.test(g.name)) { g.emissiveColor = new Color3(1, 0.72, 0.42); g.emissiveIntensity = level.night * 4; } ready(m);
  }, near, phone ? 125 : 300);
  const stairs: Place[] = [], units: Place[] = [], block = city.boxes.filter(b => b.kind === 'tower' && b.y - b.hy < 1 && b.hy === 7 && Math.abs(b.x) <= PITCH && Math.abs(b.z) <= PITCH);
  block.forEach((b, k) => { for (let side = 0; side < 4; side++) {
    const turn = side * Math.PI / 2, sx = Math.sin(turn), cz = Math.cos(turn), out = b.hx, at = (along: number, y: number, off: number, size: number): Place => ({ x: b.x + sx * (out + off) + cz * along, y, z: b.z + cz * (out + off) - sx * along, turn, size });
    if ((side + k) % 2 === 0) stairs.push(at(-14 + (k % 3) * 6, 9.1, 0.75, 0.78));
    for (let q = 0; q < 6; q++) if ((q * 7 + side * 3 + k) % 5 < 3) units.push(at(-27 + q * 10.2, 7 + ((q + k) % 3) * 2.6, 0.25, 0.9));
  } });
  void scatter(scene, 'city/modular_fire_escape', stairs, ready, near, phone ? 170 : 400); void scatter(scene, 'city/exterior_aircon_unit', units, ready, near, phone ? 95 : 260);
}
