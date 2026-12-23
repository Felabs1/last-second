"""Recolours the jumper's orange suit for the rivals you race against, and for you to win.
   python3 tools/suits.py   (needs Pillow and numpy)"""
import io, json, struct
import numpy as np
from PIL import Image
b = open('public/people/racer.glb', 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); data = b[28 + n:]
v = j['bufferViews'][next(i for i in j['images'] if i['name'].endswith('_colour'))['bufferView']]; o = v.get('byteOffset', 0)
hsv = np.asarray(Image.open(io.BytesIO(data[o:o + v['byteLength']])).convert('RGB').resize((1024, 1024), Image.LANCZOS).convert('HSV')).astype(float)
h, s, l = hsv[..., 0], hsv[..., 1], hsv[..., 2]
cloth = np.clip((s - 90) / 60, 0, 1) * ((h < 32) | (h > 245))  # only the orange
for name, hue, sat, bright in [('blue', 150, 0.92, 0.7), ('lime', 48, 0.78, 0.72), ('violet', 196, 0.72, 0.6),
                               ('crimson', 251, 0.95, 0.62), ('ice', 136, 0.42, 0.95), ('pink', 233, 0.72, 0.92), ('midnight', 164, 0.6, 0.24), ('gold', 30, 0.88, 0.95)]:
    out = np.stack([np.where(cloth > 0.05, hue, h), s * (1 - cloth) + s * sat * cloth, l * (1 - cloth) + l * bright * cloth], -1)
    Image.fromarray(np.clip(out, 0, 255).astype('uint8'), 'HSV').convert('RGB').save(f'public/people/suit_{name}.webp', quality=82, method=6)
