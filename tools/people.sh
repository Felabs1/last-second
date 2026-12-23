#!/bin/sh
# Rebuilds public/people from the Mixamo downloads in assets-raw/mixamo.
set -e; cd "$(dirname "$0")/.."; B="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"; R=assets-raw/mixamo; T=$(mktemp -d); mkdir -p public/people
squeeze() { npx -y @gltf-transform/cli@4.5.1 optimize "$1" "$2" --compress quantize --texture-compress webp --texture-size "$3" --simplify false --flatten false --join false --instance false --palette false | tail -1; }
make() { out=$1; size=$3; "$B" -b --python-exit-code 1 -P tools/character.py -- "$T/$out.glb" "$2" "$size" "$4" ${5:+"$5" "$6" "$7" "$8"} | grep '^##' || true; squeeze "$T/$out.glb" "public/people/$out.glb" "$size"; }
[ "$1" = crowd ] || make racer 24000 2048 $R/racer.fbx fall=$R/fall.fbx hang=$R/hang.fbx land=$R/hardland.fbx impact=$R/impact.fbx
for f in $R/people/[a-z]*.fbx; do n=$(basename "$f" .fbx); [ -n "$2" ] && [ "$2" != "$n" ] && continue; make "$n" 4500 512 "$f"; done
