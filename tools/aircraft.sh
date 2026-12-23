#!/bin/bash
# Rebuilds public/aircraft from the Sketchfab downloads in assets-raw. One of them: ./tools/aircraft.sh skyvan
set -e; cd "$(dirname "$0")/.."; B=/Applications/Blender.app/Contents/MacOS/Blender; T=$(mktemp -d); mkdir -p public/aircraft
for n in ${1:-skyvan smurd white longtail}; do (
  f=assets-raw/aircraft/$n.glb; size=1024; [ $n = longtail ] && f=assets-raw/sea/longtail.glb; [ $n = skyvan ] && size=2048
  "$B" -b -P tools/aircraft.py -- $n "$f" "$T/$n.glb" 2>&1 | grep -E '^##|Error|Traceback|line ' || true
  npx -y @gltf-transform/cli@4.5.1 optimize "$T/$n.glb" "public/aircraft/$n.glb" --compress quantize --texture-compress webp --texture-size $size --simplify false --join false --flatten false --instance false --palette false | grep -E 'info|rror'
) & done; wait
rm -r "$T"; ls -la public/aircraft
