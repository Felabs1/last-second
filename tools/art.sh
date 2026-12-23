#!/bin/sh
# Renders the menu pictures into public/ui: jumpers and parachutes in Blender, over aerial shots of the game's own places.
cd "$(dirname "$0")/.."; B="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"; T="${1:-$(mktemp -d)}"; mkdir -p "$T" public/ui; W=assets-raw/ui/wing.json
r() { "$B" -b -P tools/hero.py -- "$@" 2>&1 | grep -E 'Error'; true; }
hero() {
  r "$T/hero_a.png" pose=fall frame=0.35 turn=22 tip=-34 roll=14 cam=0,-1.75,0.95 look=0.05,0,1.0 lens=22 size=1300x1300 samples=64
  r "$T/hero_b.png" pose=fall frame=0.7 suit=blue turn=-35 tip=48 roll=20 cam=0,-2.2,0.5 look=0,0,1.0 lens=17 size=1600x1600 samples=64
}
flyers() {
  r "$T/fly_orange.png" pose=hang frame=0.3 turn=20 cam=-3,-9,-1.5 look=0,0,3.4 lens=40 size=800x800 light=0.4 chute=$W wat=0,0,1.4 wturn=20
  r "$T/fall_orange.png" pose=fall frame=0.35 turn=30 tip=-20 roll=10 cam=0,-3,1.3 look=0,0,1 lens=42 size=700x700
  r "$T/fall_blue.png" suit=blue pose=fall frame=0.6 turn=-25 tip=-30 roll=-12 cam=0,-3,1.3 look=0,0,1 lens=42 size=700x700
  r "$T/fall_lime.png" suit=lime pose=fall frame=0.15 turn=-10 tip=-10 roll=18 cam=0,-3,1.3 look=0,0,1 lens=42 size=700x700
  r "$T/fall_violet.png" suit=violet pose=fall frame=0.8 turn=10 tip=-35 roll=-20 cam=0,-3,1.3 look=0,0,1 lens=42 size=700x700
}
suits() { for s in orange blue crimson lime violet ice pink midnight gold; do r "$T/suit_$s.png" suit=$s pose=land frame=0.98 cam=0.5,-3.1,1.25 look=0,0,1.12 lens=62 size=360x440 samples=32 light=0.6; done; }
chutes() { while read n d; do r "$T/chute_$n.png" alone=1 pose=hang cam=-3,-9,3.4 look=0,0,5.3 lens=43 size=440x360 samples=32 light=0.4 chute=$W wat=0,0,1.4 wturn=20 dye=$d; done <<C
orange 0.66,0.13,0.015
blue 0.02,0.17,0.55
crimson 0.5,0.008,0.02
lime 0.36,0.5,0.03
violet 0.33,0.06,0.55
ice 0.22,0.6,0.75
pink 0.7,0.06,0.28
midnight 0.012,0.016,0.05
gold 0.62,0.32,0.02
C
}
hero & flyers & suits & chutes & wait
python3 tools/art.py "$T"
