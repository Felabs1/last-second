#!/bin/bash
# Prepares the canyon's rock, boulders and sky from the Poly Haven downloads in assets-raw/canyon.
set -e; cd "$(dirname "$0")/.."; R=assets-raw/canyon; mkdir -p public/canyon
python3 - <<'P' &
import sys; sys.path.insert(0, 'tools')
import numpy as np, prepare as p
from PIL import Image
for src, name in (('cliff_side', 'cliff'), ('dry_riverbed_rock', 'riverbed')):
    d = f'{p.RAW}/canyon/{src}'
    p.save(Image.open(f'{d}/Diffuse.jpg'), name); p.save(Image.open(f'{d}/nor_gl.jpg'), name + '_normal', 88); p.save(Image.open(f'{d}/arm.jpg'), name + '_orm')
read = p.read_hdr
p.read_hdr = lambda _: (lambda a: a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2, 3).mean((1, 3)))(read(f'{p.RAW}/canyon/goegap_4k.hdr', 2048))
print(p.sky('goegap'))
f = f'{p.OUT}/sky_goegap.webp'; a = np.asarray(Image.open(f).convert('RGB')).astype(float) # hide the photo's own hills: ours are modelled
top, h = 385, a.shape[0]; low = p.gaussian_filter(np.roll(a[top - 14:top].mean(0), 0, 0), (60, 0), mode='wrap'); k = np.clip((np.arange(h) - top + 50) / 50, 0, 1)[:, None, None]; a = a * (1 - k) + low[None] * k
Image.fromarray(a.clip(0, 255).astype(np.uint8)).save(f, quality=86, method=5)
P
for n in 01 02; do
  npx -y @gltf-transform/cli@4.5.1 optimize $R/namaqualand_cliff_$n/namaqualand_cliff_$n.gltf public/canyon/rock_$n.glb --compress quantize --texture-compress webp --texture-size 1024 --simplify true --simplify-ratio 0.02 --simplify-error 0.02 --palette false | grep -E 'info|rror' &
done
wait; ls -la public/canyon public/city/sky_goegap.webp public/city/2k/{cliff,riverbed}*
