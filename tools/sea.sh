#!/bin/bash
# Prepares the sea towers' rock, planks, trees, buoy and sky from the Poly Haven downloads in assets-raw/sea.
set -e; cd "$(dirname "$0")/.."; R=assets-raw/sea; B=/Applications/Blender.app/Contents/MacOS/Blender; T=$(mktemp -d); mkdir -p public/sea
python3 - <<'P' &
import sys; sys.path.insert(0, 'tools')
import prepare as p
from PIL import Image
for src, name in (('aerial_rocks_02', 'karst'), ('aerial_grass_rock', 'moss'), ('wood_planks_grey', 'planks')):
    d = f'{p.RAW}/sea/{src}'
    p.save(Image.open(f'{d}/Diffuse.jpg'), name); p.save(Image.open(f'{d}/nor_gl.jpg'), name + '_normal', 88); p.save(Image.open(f'{d}/arm.jpg'), name + '_orm')
read = p.read_hdr
p.read_hdr = lambda _: (lambda a: a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2, 3).mean((1, 3)))(read(f'{p.RAW}/sea/kloofendal_48d.hdr', 2048))
print(p.sky('kloofendal_48d'))
P
O="--compress quantize --texture-compress webp --simplify false --palette false"
("$B" -b -P tools/tree.py -- "$PWD/$R/island_tree_02/island_tree_02.gltf" "$T/tree.glb" 0.0026 0.004 | grep -E '^##|Error|Traceback|line '; npx -y @gltf-transform/cli@4.5.1 optimize "$T/tree.glb" public/sea/tree.glb $O --texture-size 512 | grep -E 'info|rror') &
npx -y @gltf-transform/cli@4.5.1 optimize $R/ocean_buoy/ocean_buoy.gltf public/sea/buoy.glb --compress quantize --texture-compress webp --texture-size 512 --simplify true --simplify-ratio 0.25 --simplify-error 0.01 --palette false | grep -E 'info|rror' &
wait; rm -r "$T"; ls -la public/sea public/city/sky_kloofendal_48d.webp public/city/1k/{karst,moss,planks}*
