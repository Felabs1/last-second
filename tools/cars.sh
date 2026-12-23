#!/bin/bash
# Rebuilds public/cars from the Sketchfab downloads in assets-raw/cars. One car: ./tools/cars.sh taxi
set -e; cd "$(dirname "$0")/.."; B=/Applications/Blender.app/Contents/MacOS/Blender; T=$(mktemp -d); mkdir -p public/cars
for f in assets-raw/cars/${1:-*}.glb; do
  n=$(basename "$f" .glb); case $n in taxi) p=0;; *) p=1;; esac
  "$B" -b -P tools/car.py -- "$f" "$T/$n.glb" 7000 $p | grep -E '^##|Error|Traceback|line ' || true
  npx -y @gltf-transform/cli@4.5.1 optimize "$T/$n.glb" "public/cars/$n.glb" --compress quantize --texture-compress webp --simplify false --join false --flatten false --instance false --palette false | grep info
done
rm -r "$T"
