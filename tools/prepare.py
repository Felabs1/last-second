"""Turns the raw downloads in assets-raw/ into the small files the game loads from public/city/.
Run: python3 tools/prepare.py            Needs numpy, scipy and Pillow."""
import glob, json, os, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, zoom

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW, OUT = f'{ROOT}/assets-raw', f'{ROOT}/public/city'
PH = f'{RAW}/polyhaven'

def save(a, name, q=82, sizes=(2048, 1024)):
    im = a if isinstance(a, Image.Image) else Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    for s, d in zip(sizes, ('2k', '1k')):
        im.convert('RGB').resize((s, s), Image.LANCZOS).save(f'{OUT}/{d}/{name}.webp', quality=q, method=5)

def grey(path): return np.asarray(Image.open(path).convert('L'))

def tower(n):
    d = f'{RAW}/facades/{n}/Facade{n}'
    rough = grey(f'{d}A_2K-JPG_Roughness.jpg').astype(float); metal = grey(f'{d}A_2K-JPG_Metalness.jpg').astype(float)
    glass = gaussian_filter(((rough < 75) & (metal < 90)).astype(float), 0.7) # panes: these should mirror the sky
    for v, name in (('A', 'day'), ('B', 'night')):
        c = np.asarray(Image.open(f'{d}{v}_2K-JPG_Color.jpg').convert('RGB')).astype(float)
        ao = grey(f'{d}{v}_2K-JPG_AmbientOcclusion.jpg')[..., None] / 255
        c = 255 * (c / 255) ** 0.72 * (0.45 + 0.55 * ao); g = glass[..., None]; c = c * (1 - g) + (c * 0.75 + np.array([46, 54, 60])) * g
        save(c, f'f{n}_{name}')
    save(np.dstack([grey(f'{d}A_2K-JPG_AmbientOcclusion.jpg'), np.maximum(rough, 18), np.maximum(metal * 0.6, glass * 130)]), f'f{n}_orm')
    save(Image.open(f'{d}A_2K-JPG_NormalGL.jpg'), f'f{n}_normal', 88)
    save(Image.open(f'{d}B_2K-JPG_Emission.jpg'), f'f{n}_lit', 78, (1024, 1024))

# ---- The apartment building is far too detailed to draw a thousand times, so it is flattened into textures here.
class Model:
    def __init__(self, name):
        self.d = f'{PH}/{name}'; self.g = json.load(open(f'{self.d}/{name}.gltf'))
        self.b = [open(f"{self.d}/{b['uri']}", 'rb').read() for b in self.g['buffers']]
        self.nodes = {n['name']: n for n in self.g['nodes'] if 'mesh' in n}; self.t = {}
    def acc(self, i):
        a = self.g['accessors'][i]; v = self.g['bufferViews'][a['bufferView']]
        ty = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[a['componentType']]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        assert v.get('byteStride', 0) in (0, n * ty().itemsize)
        return np.frombuffer(self.b[v['buffer']], ty, a['count'] * n, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)
    def image(self, tex):
        if tex not in self.t: self.t[tex] = np.asarray(Image.open(f"{self.d}/{self.g['images'][self.g['textures'][tex]['source']]['uri']}").convert('RGB')).astype(np.float32) / 255
        return self.t[tex]

def bake_module(m, names, px):
    """Looks straight at a 3 x 3 m wall panel and keeps the nearest surface at every pixel."""
    depth = np.full((px, px), -9.0); col = np.zeros((px, px, 3)); nor = np.zeros((px, px, 3)); nor[..., 2] = 1
    orm = np.ones((px, px, 3)); glass = np.zeros((px, px), bool)
    for name in names:
        for p in m.g['meshes'][m.nodes[name]['mesh']]['primitives']:
            mat = m.g['materials'][p['material']]; pbr = mat['pbrMetallicRoughness']; is_glass = 'glass' in mat['name']
            P, N, U = (m.acc(p['attributes'][k]) for k in ('POSITION', 'NORMAL', 'TEXCOORD_0')); I = m.acc(p['indices']).reshape(-1, 3)
            d = m.image(pbr['baseColorTexture']['index']) if 'baseColorTexture' in pbr else np.ones((2, 2, 3)) * 0.1
            r = m.image(pbr['metallicRoughnessTexture']['index']) if 'metallicRoughnessTexture' in pbr else np.ones((2, 2, 3)) * [1, 0.1, 0]
            X = (P[:, 0] + 3) / 3 * px; Y = (3 - P[:, 1]) / 3 * px
            for a, b, c in I:
                if N[a, 2] + N[b, 2] + N[c, 2] < 0.02: continue
                xa, xb, xc, ya, yb, yc = X[a], X[b], X[c], Y[a], Y[b], Y[c]; area = (xb - xa) * (yc - ya) - (xc - xa) * (yb - ya)
                if abs(area) < 1e-6: continue
                x0, x1 = max(0, int(min(xa, xb, xc) - 0.5)), min(px, int(max(xa, xb, xc) + 1.5)); y0, y1 = max(0, int(min(ya, yb, yc) - 0.5)), min(px, int(max(ya, yb, yc) + 1.5))
                if x0 >= x1 or y0 >= y1: continue
                gx, gy = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
                wb = ((gx - xa) * (yc - ya) - (xc - xa) * (gy - ya)) / area; wc = ((xb - xa) * (gy - ya) - (gx - xa) * (yb - ya)) / area; wa = 1 - wb - wc
                z = wa * P[a, 2] + wb * P[b, 2] + wc * P[c, 2]; ok = (wa >= -1e-4) & (wb >= -1e-4) & (wc >= -1e-4) & (z > depth[y0:y1, x0:x1])
                if not ok.any(): continue
                w = np.stack([wa[ok], wb[ok], wc[ok]], 1); uv = w @ U[[a, b, c]]; n = w @ N[[a, b, c]]
                def tex(t): h, l = t.shape[:2]; return t[np.floor((uv[:, 1] % 1) * h).astype(int) % h, np.floor((uv[:, 0] % 1) * l).astype(int) % l]
                s = (slice(y0, y1), slice(x0, x1)); depth[s][ok] = z[ok]; col[s][ok] = tex(d); q = tex(r); orm[s][ok] = np.stack([np.ones(len(q)), q[:, 1], q[:, 2]], 1); nor[s][ok] = n / np.linalg.norm(n, axis=1, keepdims=True); glass[s][ok] = is_glass
    return depth, col, nor, orm, glass

def apartments():
    m, rnd, px, n = Model('modular_urban_apartments_facade'), np.random.default_rng(4), 512, 6
    kinds = ['centered_large', 'offset_small', 'centered_double', 'centered_small', 'centered_double', 'offset_small']
    S = px * n; D = np.zeros((S, S)); C = np.zeros((S, S, 3)); N = np.zeros((S, S, 3)); R = np.zeros((S, S, 3)); L = np.zeros((S, S, 3)); G = np.zeros((S, S), bool); cache = {}
    for row in range(n):
        for k, kind in enumerate(kinds):
            v = '01' if row in (1, 4) else '02'
            if kind == 'offset_small': v = {'01': '01', '02': '03'}[v]
            if (k, v) not in cache:
                names = [f'wall_window_{kind}_{v}', f'window_{kind}_{v}']
                if kind == 'offset_small': names.append(f"window_{kind}_{'02' if v == '01' else '04'}"); names[0] = f"wall_window_centered_double_{'01' if v == '01' else '02'}"
                cache[k, v] = bake_module(m, names, px)
            d, c, nn, o, g = (q.copy() for q in cache[k, v])
            ys = np.where(g.any(1))[0]; xs = g.any(0); starts = np.flatnonzero(np.diff(np.r_[0, xs.astype(int)]) == 1); lit = np.zeros_like(c)
            edges = [s for i, s in enumerate(starts) if i == 0 or s - starts[i - 1] > px * 0.25] + [px]
            for a, b in zip(edges, edges[1:]): # each window gets its own room behind it
                w = np.zeros_like(g); w[:, a:b] = g[:, a:b]
                if not w.any(): continue
                f = np.clip((np.arange(px) - ys[0]) / max(1, np.ptp(ys)), 0, 1)[:, None]; room = np.array([[34, 38, 42], [46, 42, 36], [28, 30, 33]][rnd.integers(3)]) / 255; img = np.ones((px, px, 1)) * room * (0.6 + 0.8 * (1 - f[..., None]))
                t = rnd.random()
                if t < 0.4: img = np.where((f < rnd.uniform(0.15, 0.75))[..., None], np.array([188, 182, 168]) / 255 * (0.9 + 0.1 * np.sin(np.arange(px) * 1.2)[:, None, None]), img)
                elif t < 0.7:
                    wd = (b if b < px else w.any(0).nonzero()[0].max()) - a; X = (np.arange(px) - a) / max(wd, 1); cur = (X < 0.2) | (X > 0.8); img = np.where(cur[None, :, None], np.array([[150, 138, 118], [120, 60, 52], [176, 172, 160]][rnd.integers(3)]) / 255 * (0.75 + 0.25 * np.sin(np.arange(px) * 0.5))[None, :, None], img)
                c[w] = np.broadcast_to(img, c.shape)[w]; o[w] = [1, 0.1, 0.4]; c[w] = c[w] * 0.8 + 0.12
                if rnd.random() < 0.5: warm = np.array([[1, 0.74, 0.42], [1, 0.84, 0.6], [0.75, 0.86, 1]][rnd.integers(3)]) * rnd.uniform(0.5, 1); lit[w] = (np.broadcast_to(img, c.shape)[w] * 0.8 + 0.35) * warm
            s = (slice((n - 1 - row) * px, (n - row) * px), slice(k * px, (k + 1) * px)); D[s] = d; C[s] = c; N[s] = nn; R[s] = o; L[s] = lit; G[s] = g
    D = np.maximum(D, -0.5); half = zoom(D, 0.5, order=1); ao = np.ones_like(half)
    for sig, k in ((5, 2.2), (16, 1.6), (45, 0.8)): ao -= k * np.clip(gaussian_filter(half, sig, mode='wrap') - half, 0, 1)
    ao = np.clip(zoom(ao, 2, order=1), 0.25, 1)[..., None]
    wall = ~G & (C[..., 0] > C[..., 2] * 1.35); C[wall] = C[wall] / C[wall].mean(0) * [0.60, 0.50, 0.42] # neutral enough to tint per building
    y, x = np.mgrid[0:S, 0:S] / S; soot = gaussian_filter(rnd.random((S // 4, S // 4)), (40, 5), mode='wrap'); soot = (soot - soot.mean()) / soot.std(); soot = zoom(soot, 4, order=1)[..., None]
    C *= np.clip(1 + 0.055 * soot, 0.75, 1.15) * (0.3 + 0.7 * ao); R[..., 0:1] = ao
    save(C * 255, 'flats_day'); save(C * 255, 'flats_night'); save(R * 255, 'flats_orm'); save((N * 0.5 + 0.5) * 255, 'flats_normal', 88); save(L * 255, 'flats_lit', 78, (1024, 1024))

# ---- Rooftops seen from above: most of what you see for the first ten seconds.
def fbm(rnd, s, base): 
    a = np.zeros((s, s)); w = 0
    for k in range(5): a += gaussian_filter(rnd.random((s, s)), base / 2 ** k, mode='wrap') * (base / 2 ** k) / 2 ** k * 1.0; w += 1
    return (a - a.mean()) / a.std()

def roofs():
    rnd, S = np.random.default_rng(9), 1024; M = S / 26 # pixels per metre
    bit = Image.open(f'{PH}/bitumen/Diffuse.jpg').convert('RGB').resize((236, 236), Image.LANCZOS); asp = Image.open(f'{PH}/asphalt_04/Diffuse.jpg').convert('RGB').resize((256, 256), Image.LANCZOS)
    sheet = Image.new('RGB', (S * 2, S * 2))
    for v in range(4):
        base = Image.new('RGB', (S, S)); t = [bit, asp, bit, asp][v]
        for x in range(0, S, t.width):
            for y in range(0, S, t.height): base.paste(t, (x, y))
        a = np.asarray(base).astype(float); a = a / a.mean((0, 1)) * [[92, 89, 85], [136, 129, 118], [150, 149, 144], [114, 113, 111]][v]
        n = fbm(rnd, S, 60); a *= (1 + 0.05 * n)[..., None]
        pud = np.clip(fbm(rnd, S, 90) - 1.1, 0, 1); a *= (1 - 0.16 * np.minimum(pud, 1))[..., None]
        for _ in range(7): # patches and repairs
            x, y, w, h = rnd.integers(0, S - 200), rnd.integers(0, S - 200), rnd.integers(40, 260), rnd.integers(30, 160); a[y:y + h, x:x + w] *= rnd.uniform(0.88, 1.08)
        im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)); top = Image.new('RGBA', (S, S)); g = ImageDraw.Draw(top); sh = Image.new('L', (S, S)); k = ImageDraw.Draw(sh)
        def cast(x0, y0, x1, y1, h): k.polygon([(x0, y0), (x1, y0), (x1 + h, y0 + h * 0.7), (x1 + h, y1 + h * 0.7), (x0 + h, y1 + h * 0.7), (x0, y1)], fill=165)
        def box(x, y, w, d, h, c):
            cast(x, y, x + w, y + d, h); g.rectangle([x, y, x + w, y + d], fill=(*c, 255), outline=tuple(int(q * 0.62) for q in c)); g.line([(x + 1, y + 1), (x + w - 1, y + 1)], fill=tuple(min(255, int(q * 1.18)) for q in c), width=2)
        for _ in range(3 + v % 2): # ducts
            x, y, l = rnd.integers(80, 600), rnd.integers(80, 860), rnd.integers(180, 380); w = int(rnd.uniform(0.5, 0.9) * M); flip = rnd.random() < 0.5; rect = (x, y, x + l, y + w) if flip else (y, x, y + w, x + l); cast(*rect, 14)
            for q in range(w):
                f = 0.55 + 0.6 * np.sin(q / w * np.pi); c = tuple(int(min(255, z * f)) for z in (160, 163, 166)); g.line([(x, y + q), (x + l, y + q)] if flip else [(y + q, x), (y + q, x + l)], fill=c)
            for q in range(0, l, int(1.2 * M)): g.line([(x + q, y), (x + q, y + w)] if flip else [(y, x + q), (y + w, x + q)], fill=(92, 94, 96), width=2)
        for _ in range(3): # rows of cooling units
            cols, rws, u = rnd.integers(1, 5), rnd.integers(1, 3), rnd.uniform(1.4, 2.2) * M; x, y = rnd.uniform(60, S - 80 - cols * u * 1.15), rnd.uniform(60, S - 80 - rws * u * 1.15); c = [(176, 176, 170), (150, 152, 152), (186, 180, 164)][rnd.integers(3)]
            for i in range(cols):
                for j in range(rws):
                    f = rnd.uniform(0.82, 1.05); q = tuple(int(z * f) for z in c); X, Y = x + i * u * 1.15, y + j * u * 1.15; box(X, Y, u, u, 24, q); p = u * 0.12; g.ellipse([X + p, Y + p, X + u - p, Y + u - p], fill=(34, 35, 36, 255), outline=(96, 98, 98), width=3)
                    for b in range(5): t0 = b * 1.2566 + rnd.random(); cx, cy, rr = X + u / 2, Y + u / 2, u * 0.33; g.polygon([(cx, cy), (cx + rr * np.cos(t0), cy + rr * np.sin(t0)), (cx + rr * np.cos(t0 + 0.55), cy + rr * np.sin(t0 + 0.55))], fill=(74, 76, 78, 255))
        x, y = rnd.integers(560, 760), rnd.integers(80, 700); box(x, y, 3.4 * M, 4.6 * M, 60, [(140, 126, 110), (128, 74, 58), (170, 168, 160), (118, 118, 116)][v]) # stair head
        for _ in range(2 + v): # skylights
            x, y, w, d = rnd.integers(60, 820), rnd.integers(60, 820), int(rnd.uniform(1, 2) * M), int(rnd.uniform(1.4, 3) * M); box(x, y, w, d, 7, (190, 190, 186)); g.rectangle([x + 5, y + 5, x + w - 5, y + d - 5], fill=(64, 78, 88, 255)); g.line([(x + w / 2, y), (x + w / 2, y + d)], fill=(190, 190, 186), width=3)
        for _ in range(14): x, y, q = rnd.integers(30, S - 40), rnd.integers(30, S - 40), rnd.integers(6, 13); cast(x, y, x + q, y + q, 12); g.ellipse([x, y, x + q, y + q], fill=(120, 118, 114, 255), outline=(50, 50, 50))
        im = Image.composite(Image.new('RGB', (S, S), (16, 17, 20)), im, sh.filter(ImageFilter.GaussianBlur(2.5))); im.paste(top.filter(ImageFilter.GaussianBlur(0.7)), (0, 0), top.filter(ImageFilter.GaussianBlur(0.7)))
        sheet.paste(im, ((v % 2) * S, (v // 2) * S))
    save(np.asarray(sheet), 'roofs')

def ground():
    for n, name, tone in (('asphalt_04', 'asphalt', (70, 70, 71)), ('brick_pavement', 'paving', (134, 126, 116)), ('bitumen', 'bitumen', (88, 87, 85))):
        c = np.asarray(Image.open(f'{PH}/{n}/Diffuse.jpg').convert('RGB')).astype(float)
        if name != 'asphalt': g = c.mean(2, keepdims=True); c = g + (c - g) * 0.3
        m = c.mean((0, 1)); save((m + (c - m) * (0.55 if name == 'asphalt' else 0.9)) / m * tone, name, 82, (1024, 512)); save(Image.open(f'{PH}/{n}/nor_gl.jpg'), name + '_normal', 86, (1024, 512)); save(Image.open(f'{PH}/{n}/arm.jpg'), name + '_orm', 80, (1024, 512))
    c = np.asarray(Image.open(f'{PH}/asphalt_04/Diffuse.jpg').convert('L')).astype(float); c = 0.55 * gaussian_filter(c, 6, mode='wrap') + 0.45 * gaussian_filter(c, 1.2, mode='wrap'); save((c / c.mean())[..., None] * [178, 172, 162], 'concrete', 80, (1024, 512))
    rnd = np.random.default_rng(2); s = 1024; g = fbm(rnd, s, 70) * 0.5; st = gaussian_filter(rnd.random((s, s)), (90, 3), mode='wrap'); g += (st - st.mean()) / st.std() * 0.55; fine = gaussian_filter(rnd.random((s, s)), 1.5, mode='wrap'); g += (fine - 0.5) / fine.std() * 0.12
    save_grime(128 + g * 17)

def save_grime(g):
    # A detail map: brightness in red. Green and alpha hold a bump direction, and must say "flat" (128) or light falls wrongly on everything under it.
    g = np.clip(g, 0, 255).astype(np.uint8); im = Image.fromarray(np.dstack([g, *[np.full_like(g, 128)] * 3]), 'RGBA')
    for s, d in ((1024, '2k'), (512, '1k')): im.resize((s, s), Image.LANCZOS).save(f'{OUT}/{d}/grime.webp', lossless=True, exact=True)

def read_hdr(path, h=1024):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'rawvideo', '-pix_fmt', 'gbrpf32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(3, h, h * 2)[[2, 0, 1]].transpose(1, 2, 0).copy()

def sky(n):
    a = read_hdr(f'{PH}/{n}.hdr')[:512]; lum = a.mean(2); el = np.radians(90 - (np.arange(512) + 0.5) / 512 * 90); sx = int(np.argmax(gaussian_filter(np.minimum(lum, 50), 6).max(0)))
    sy = int(np.argmax(gaussian_filter(np.minimum(lum, 500), 4)[:, sx])); a = np.roll(a, 1024 - sx, 1)
    if n == 'sunset_jhbcentral': # paint the tower blocks out with the sky either side of them
        x = np.arange(2048); 
        for lo, hi in ((625, 765), (1600, 1790)):
            lo, hi = ((q + 1024 - sx) % 2048 for q in (lo, hi))
            if lo < hi: f = ((x[lo:hi] - lo) / (hi - lo))[None, :, None]; a[180:, lo:hi] = a[180:, lo - 12:lo].mean(1, keepdims=True) * (1 - f) + a[180:, hi:hi + 12].mean(1, keepdims=True) * f; a[170:, lo - 20:hi + 20] = gaussian_filter(a[170:, lo - 20:hi + 20], (9, 9, 0))
    w = np.sin(el)[:, None] * np.cos(el)[:, None]; use = el > np.radians(12); m = (np.minimum(a, np.percentile(a, 97)).mean(2) * w)[use].sum() / (w[use].sum() * 2048); a *= 0.42 / m
    Image.fromarray((np.sqrt(np.clip(a, 0, 4) / 4) * 255).astype(np.uint8)).save(f'{OUT}/sky_{n}.webp', quality=86, method=5)
    return f"{n}: sun height {np.degrees(el[sy]):.0f} deg, zenith {a[:90].mean((0, 1)).round(2)}, low sky {a[380:420].mean((0, 1)).round(2)}"

if __name__ == '__main__':
    with ProcessPoolExecutor(5) as ex:
        jobs = [ex.submit(tower, n) for n in ('021', '022', '023', '024', '025')] + [ex.submit(f) for f in (apartments, roofs, ground)] + [ex.submit(sky, n) for n in ('wide_street_01', 'furry_clouds', 'sunset_jhbcentral', 'the_sky_is_on_fire')]
        for j in jobs:
            r = j.result()
            if r: print(r)
