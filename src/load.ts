// Everything the game downloads comes through here, so nothing can go missing without the game knowing.
import '@babylonjs/loaders/glTF/2.0';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import type { Scene } from '@babylonjs/core/scene';

const missing = new WeakMap<Scene, string[]>(), told = new WeakMap<Scene, () => void>();

export const complete = (scene: Scene) => !missing.has(scene);
/** Call `tell` as soon as something does not arrive, or now if that already happened. */
export function onMissing(scene: Scene, tell: () => void) { if (complete(scene)) told.set(scene, tell); else tell(); }

export function lost(scene: Scene, file: string, why?: unknown) {
  if (scene.isDisposed) return;
  console.error('Did not load: ' + file, why ?? '');
  const list = missing.get(scene); if (list) { list.push(file); return; }
  missing.set(scene, [file]); told.get(scene)?.();
}

/** Fetch a model and hand it over. The scene is not ready until this is done. Dropped connections are tried again first. */
export async function model(scene: Scene, file: string, use: (box: AssetContainer) => void) {
  const token = {}; scene.addPendingData(token);
  try { const box = await LoadAssetContainerAsync(`${file}.glb`, scene); if (scene.isDisposed) box.dispose(); else use(box); }
  catch (e) { lost(scene, file, e); } finally { scene.removePendingData(token); }
}
