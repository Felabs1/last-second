"""Grades the aerial shots and packs the renders for the menus. Called by tools/art.sh."""
import glob, math, os, sys
import numpy as np
from PIL import Image, ImageDraw
T = sys.argv[1]; OUT = 'public/ui/'
def glow(shape, x, y, rx, ry, turn=0):
    h, w = shape; Y, X = np.mgrid[0:h, 0:w]; X = X / w - x; Y = Y / h - y; c, s = math.cos(turn), math.sin(turn)
    return np.exp(-(((X * c + Y * s) / rx) ** 2 + ((-X * s + Y * c) / ry) ** 2))[..., None]
def screen(a, b): return 1 - (1 - a) * (1 - b)
def cut(i, top): return i.crop((round(i.width * top / 2), round(i.height * top), round(i.width * (1 - top / 2)), i.height)) # loses a strip at the top, keeps the shape
def backdrop(name, size, gain, tint, keep, lights, floor, top=0.0):
    a = np.asarray(cut(Image.open(f'assets-raw/ui/{name}.jpg').convert('RGB'), top).resize(size, Image.LANCZOS)).astype(float) / 255
    grey = a.mean(-1, keepdims=True); a = np.clip((a * keep + grey * np.array(tint) * (1 - keep)) * gain, 0, 1); a = screen(a, np.array(floor))
    for (x, y, rx, ry, turn, colour, much) in lights: a = screen(a, glow(a.shape[:2], x, y, rx, ry, turn) * np.array(colour) * much)
    a += np.random.default_rng(1).normal(0, 0.006, a.shape) # stops the smooth sky from banding
    Image.fromarray((np.clip(a, 0, 1) * 255).astype('uint8')).save(f'{OUT}{name}.webp', quality=74, method=6)
violet, pink, blue = (0.42, 0.10, 0.85), (0.95, 0.12, 0.55), (0.08, 0.28, 0.85)
backdrop('hero', (1920, 1200), 2.1, (0.75, 0.8, 1.5), 0.75, [(0.18, 0.16, 0.42, 0.16, -0.35, violet, 0.6), (0.8, 0.26, 0.36, 0.14, 0.4, pink, 0.55), (0.5, 0.02, 0.5, 0.2, 0, blue, 0.35), (0.5, 1.05, 0.7, 0.22, 0, pink, 0.4)], (0.02, 0.015, 0.06))
backdrop('map_city', (1600, 1000), 1.7, (0.7, 0.8, 1.6), 0.5, [(0.2, 0.2, 0.5, 0.3, -0.3, violet, 0.4), (0.9, 0.9, 0.5, 0.4, 0, blue, 0.35)], (0.02, 0.02, 0.07), 0.07)
backdrop('map_canyon', (1600, 1000), 0.85, (0.9, 0.55, 1.2), 0.62, [(0.5, 0.02, 0.7, 0.3, 0, violet, 0.5), (0.1, 0.95, 0.5, 0.35, 0, violet, 0.35)], (0.03, 0.01, 0.07))
backdrop('map_sea', (1600, 1000), 1.9, (0.5, 1.0, 1.3), 0.7, [(0.5, 0.05, 0.6, 0.25, 0, blue, 0.45), (0.9, 0.85, 0.5, 0.4, 0, violet, 0.3)], (0.01, 0.03, 0.08), 0.07)
def get(n): i = Image.open(f'{T}/{n}.png').convert('RGBA'); return i.crop(i.getbbox())
def fit(i, w, h): k = min(w / i.width, h / i.height); return i.resize((round(i.width * k), round(i.height * k)), Image.LANCZOS)
def save(i, n, q=84): i.save(f'{OUT}{n}.webp', quality=q, method=6, alpha_quality=90)
save(fit(get('hero_a'), 1100, 1100), 'hero_a'); save(fit(get('hero_b'), 1000, 1000), 'hero_b')
def card(n, parts):
    c = Image.new('RGBA', (460, 340)); [c.alpha_composite(fit(get(p).rotate(turn, Image.BICUBIC, True), w, w), (x, y)) for p, w, x, y, turn in parts]; save(c, n)
card('card_daily', [('fly_orange', 330, 65, 5, 0)]); card('card_friend', [('fall_blue', 250, 205, 10, 8), ('fall_orange', 290, 5, 90, -6)])
card('card_bots', [('fall_violet', 190, 260, 5, 0), ('fall_lime', 210, 5, 20, 0), ('fall_blue', 240, 130, 130, 0)])
# The Levels card: a piece of the map
c = Image.new('RGBA', (1840, 1360)); d = ImageDraw.Draw(c); way = [(230, 1010), (720, 760), (1010, 1040), (1520, 420)]; P = []
for (x0, y0), (x1, y1) in zip(way, way[1:]):
    for k in range(61): t = k / 60; e = t * t * (3 - 2 * t); P.append((x0 + (x1 - x0) * t, y0 + (y1 - y0) * e))
for x, y in P: d.ellipse((x - 26, y - 26, x + 26, y + 26), (190, 245, 255, 255))
for (x, y), r, top, low, edge in [(way[0], 190, (216, 255, 247), (24, 190, 162), (8, 96, 82)), (way[1], 190, (216, 255, 247), (24, 190, 162), (8, 96, 82)), (way[2], 190, (216, 255, 247), (24, 190, 162), (8, 96, 82)), (way[3], 290, (255, 200, 228), (214, 16, 112), (112, 6, 62))]:
    d.ellipse((x - r, y - r + 44, x + r, y + r + 44), edge + (255,)); ball = Image.new('L', c.size); ImageDraw.Draw(ball).ellipse((x - r, y - r, x + r, y + r), fill=255); Y = np.mgrid[0:c.height, 0:c.width][0]; t = np.clip((Y - y + r) / (2 * r), 0, 1)[..., None]
    c.paste(Image.fromarray((np.array(top) * (1 - t) + np.array(low) * t).astype('uint8')), (0, 0), ball)
    q = r * 0.62; star = [(x + math.sin(k * math.pi / 5) * q * (1 if k % 2 == 0 else 0.46), y - math.cos(k * math.pi / 5) * q * (1 if k % 2 == 0 else 0.46)) for k in range(10)]; d.polygon(star, (255, 255, 255, 255))
save(c.resize((460, 340), Image.LANCZOS), 'card_map')
for f in glob.glob(f'{T}/suit_*.png') + glob.glob(f'{T}/chute_*.png'):
    n = os.path.basename(f)[:-4]; i = get(n); save(fit(i.crop((0, 0, i.width, round(i.height * 0.62))) if n[0] == 'c' else i, 260, 240), n, 80)
