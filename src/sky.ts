import type { Scene } from '@babylonjs/core/scene';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Effect } from '@babylonjs/core/Materials/effect';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { HDRCubeTexture } from '@babylonjs/core/Materials/Textures/hdrCubeTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Level } from './levels';
import { lost } from './load';

// The photos hold the upper half of the sky with the sun in the middle. Colours are stored as sqrt(value / 4).
Effect.ShadersStore.lsSkyVertexShader = `precision highp float; attribute vec3 position; uniform mat4 worldViewProjection; varying vec3 d; void main(){ d = position; gl_Position = worldViewProjection * vec4(position, 1.); }`;
Effect.ShadersStore.lsSkyFragmentShader = `precision highp float; varying vec3 d; uniform vec3 haze, tint, sunCol, toSun; uniform float turn; uniform sampler2D photo;
void main(){ vec3 v = normalize(d); float el = asin(clamp(v.y, -1., 1.)) / 1.5707963, s = max(dot(v, toSun), 0.);
  vec3 t = texture2D(photo, vec2(fract(.5 + (atan(v.x, v.z) - turn) / 6.2831853), clamp(el, .002, .998))).rgb, c = t * t * 4. * tint;
  c = mix(haze + sunCol * pow(s, 8.) * .25, c, smoothstep(.1, .36, el));
  gl_FragColor = vec4(c, 1.); }`;

/** Photographed sky, plus a small HDR version of it for reflections and soft light. */
export function makeSky(scene: Scene, l: Level, toSun: Vector3) {
  const lin = (c: readonly number[]) => new Color3(c[0], c[1], c[2]).toLinearSpace();
  const haze = lin(l.haze), sun = lin(l.sunCol), tint = new Color3(...l.skyTint), turn = Math.atan2(toSun.x, toSun.z), url = `city/sky_${l.photo}.webp`;
  const m = new ShaderMaterial('sky', scene, 'lsSky', { attributes: ['position'], uniforms: ['worldViewProjection', 'haze', 'tint', 'sunCol', 'toSun', 'turn'], samplers: ['photo'] });
  m.setColor3('haze', haze); m.setColor3('tint', tint); m.setColor3('sunCol', sun); m.setVector3('toSun', toSun); m.setFloat('turn', turn); m.setTexture('photo', new Texture(url, scene, true, true, undefined, null, why => lost(scene, url, why))); m.backFaceCulling = false; m.disableDepthWrite = true;
  const dome = CreateSphere('dome', { diameter: 7000, segments: 24 }, scene); dome.material = m; dome.infiniteDistance = true; dome.isPickable = false; dome.applyFog = false;

  const img = new Image(), token = {}; scene.addPendingData(token);
  img.onload = () => {
    if (!scene.isDisposed) {
      const w = 128, h = 32, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0, w, h);
      light(scene, l, g.getImageData(0, 0, w, h).data, w, h, turn, haze, tint);
    }
    scene.removePendingData(token);
  };
  img.onerror = () => { lost(scene, url); scene.removePendingData(token); };
  img.src = url;
}

function light(scene: Scene, l: Level, sky: Uint8ClampedArray, w: number, h: number, turn: number, haze: Color3, tint: Color3) {
  const W = 256, H = 128, head = new TextEncoder().encode(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${H} +X ${W}\n`), px = new Uint8Array(W * H * 4), c = [0, 0, 0], hz = [haze.r, haze.g, haze.b], tn = [tint.r, tint.g, tint.b];
  const street = [0.2, 0.185, 0.165].map(v => v * (0.4 + l.sun * 0.4));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const el = 0.5 - (y + 0.5) / H, i = (y * W + x) * 4;
    if (el >= 0) {
      const u = 0.5 + (x + 0.5) / W - turn / (Math.PI * 2), k = (Math.min(h - 1, Math.floor((1 - el * 2) * h)) * w + Math.floor((u - Math.floor(u)) * w)) * 4, f = Math.min(1, Math.max(0, (el * 2 - 0.1) / 0.26));
      for (let q = 0; q < 3; q++) { const v = sky[k + q] / 255; c[q] = hz[q] * (1 - f) + v * v * 4 * tn[q] * f; }
      const grey = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15; for (let q = 0; q < 3; q++) c[q] = c[q] * 0.5 + grey * 0.5; // light in a street has bounced off walls, so it is less blue
    } else { const f = Math.min(1, -el * 10); for (let q = 0; q < 3; q++) c[q] = hz[q] * 0.5 * (1 - f) + street[q] * f; }
    const e = Math.ceil(Math.log2(Math.max(c[0], c[1], c[2], 1e-6))), s = 255 / Math.pow(2, e); px[i] = Math.min(255, c[0] * s); px[i + 1] = Math.min(255, c[1] * s); px[i + 2] = Math.min(255, c[2] * s); px[i + 3] = e + 128;
  }
  const url = URL.createObjectURL(new Blob([head, px]));
  scene.environmentTexture = new HDRCubeTexture(url, scene, 128, false, true, false, true, () => URL.revokeObjectURL(url));
  scene.environmentIntensity = l.sky * 1.75;
}
