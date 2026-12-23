// The plane you jump from and the helicopters you dodge.
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { Level } from './levels';
import { model } from './load';

const blurs = (scene: Scene) => { const m = new StandardMaterial('blur', scene); m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black(); m.alpha = 0.14; m.backFaceCulling = false; return m; };
const glassy = (m: PBRMaterial, alpha: number) => { m.albedoColor = new Color3(0.015, 0.02, 0.025); m.alpha = alpha; m.roughness = 0.06; m.metallic = 0; };

/** You begin standing in its open tail, looking out along +z. It flies the other way. */
export function makePlane(scene: Scene, level: Level) {
  const plane = new TransformNode('plane', scene), seat = new TransformNode('plane at the door', scene); seat.parent = plane; seat.position.z = -1.8;
  const blur = blurs(scene); for (const s of [-1, 1]) { const d = CreateDisc('propeller', { radius: 1.27, tessellation: 40 }, scene); d.material = blur; d.parent = seat; d.position.set(s * 2.63, 0.545, -2.86); d.isPickable = false; }
  void model(scene, 'aircraft/skyvan', box => {
    box.addAllToScene(); box.rootNodes[0].parent = seat;
    for (const m of box.materials as PBRMaterial[]) {
      if (m.name.startsWith('cabin')) { m.unlit = true; const k = 1.9 - level.night * 1.4; m.albedoColor = new Color3(k * (0.75 + 0.25 * level.sunCol[0]), k * (0.75 + 0.25 * level.sunCol[1]), k * (0.75 + 0.25 * level.sunCol[2])); m.fogEnabled = false; } // its light is already painted in
      else if (m.name === 'glass') glassy(m, 0.5); else m.roughness = 0.38;
    }
    for (const m of box.meshes) m.isPickable = false;
  });
  return plane;
}

/** As long as the solid you can hit: 11 m, nose along +z. */
export function makeHelis(scene: Scene, count: number) {
  const blur = blurs(scene);
  const helis = Array.from({ length: count }, (_, k) => ({ root: new TransformNode('heli' + k, scene), rotor: null as TransformNode | null, fan: null as TransformNode | null }));
  ([['smurd', 1.3], ['white', 0.85]] as const).forEach(([name, reach], kind) => {
    const mine = helis.filter((_, k) => k % 2 === kind); if (!mine.length) return;
    void model(scene, `aircraft/${name}`, box => {
      for (const m of box.materials as PBRMaterial[]) { m.backFaceCulling = false; if (m.name === 'GLASS') glassy(m, 0.55); }
      for (const h of mine) {
        const got = box.instantiateModelsToScene(n => n, false, { doNotInstantiate: true }); got.rootNodes[0].parent = h.root;
        const find = (n: string) => got.rootNodes[0].getDescendants(false).find(q => q.name === n) as TransformNode; h.rotor = find('rotor'); h.fan = find('fan');
        for (const n of [h.rotor, h.fan]) n.rotationQuaternion = null; h.rotor.scaling.scaleInPlace(reach);
        const d = CreateDisc('disc', { radius: 5.2, tessellation: 40 }, scene); d.material = blur; d.parent = h.root; d.position.set(-h.rotor.position.x, h.rotor.position.y + 0.05, h.rotor.position.z); d.rotation.x = Math.PI / 2; d.isPickable = false;
      }
    });
  });
  return helis;
}
