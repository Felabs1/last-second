# Turns a downloaded car into a light one for the streets. Run by cars.sh, inside Blender:
#   blender -b -P car.py -- in.glb out.glb triangles paintable(0/1)
# Result: metres, wheels on the ground, facing +Z in the game, two meshes: "paint" (takes a colour) and "rest", each with a simple "_far" twin.
# Everything hidden behind the dark glass is thrown away and all textures end up on one sheet.
import bpy, sys, math, numpy as np
from mathutils import Matrix, Vector
src, out, tris, paintable = sys.argv[sys.argv.index('--') + 1:]; tris = int(tris); paintable = paintable == '1'
SIZE = 1024
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']

def kind(o):
    n = o.data.materials[0].name.lower() if o.data.materials else ''
    if 'interior' in n or 'steering' in o.name.lower() or 'badge' in n: return None
    if 'suspension' in o.name.lower(): return None
    if 'plate' in n: return 'plate'
    if 'transp' in n or 'glass' in n or 'light' in n: return 'light'
    if 'tire' in n or 'wheel' in n or 'rim' in n: return 'tyre'
    if 'body' in n: return 'body'
    return 'part'
for o in meshes: print('##', kind(o), o.name, o.data.materials[0].name if o.data.materials else None, len(o.data.polygons))

keep = {}
for o in meshes:
    k = kind(o); o.data.transform(o.matrix_world)
    if k: keep.setdefault(k, []).append(o)
for o in list(bpy.context.scene.objects):
    if o.type != 'MESH': continue
    o.parent = None; o.matrix_world = Matrix.Identity(4)
    if not any(o in v for v in keep.values()): bpy.data.objects.remove(o)

def image(mat, socket):
    b = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); seen = []; todo = [b.inputs[socket]]
    while todo:
        for l in todo.pop().links:
            if l.from_node.type == 'TEX_IMAGE': return l.from_node.image
            if l.from_node not in seen: seen.append(l.from_node); todo += list(l.from_node.inputs)
    return None
def pixels(img, n, flat):
    if img is None: return np.tile(np.array(flat, dtype=np.float32), (n, n, 1))
    c = img.copy(); c.scale(n, n); a = np.empty(n * n * 4, dtype=np.float32); c.pixels.foreach_get(a); bpy.data.images.remove(c); return a.reshape(n, n, 4)

# One sheet, four squares: body, parts, lights and glass, tyres (with the plate in a corner).
spot = {'body': (0, 1), 'part': (1, 1), 'light': (0, 0), 'tyre': (1, 0)}; half = SIZE // 2
sheets = {k: np.zeros((SIZE, SIZE, 4), dtype=np.float32) for k in ('colour', 'orm', 'glow')}
for s in sheets.values(): s[..., 3] = 1
sheets['orm'][..., :3] = (1, 0.5, 0)
for k, (cx, cy) in spot.items():
    if k not in keep: continue
    m = keep[k][0].data.materials[0]; col = pixels(image(m, 'Base Color'), half, (0.03, 0.03, 0.03, 1))[..., :3]; orm = pixels(image(m, 'Roughness'), half, (1, 0.08, 0, 1))[..., :3].copy()
    if k == 'light': orm[...] = (1, 0.06, 0)
    if k == 'body':
        orm[..., 1] = orm[..., 1] * 0.5 + 0.12; orm[..., 2] *= 0.3
        if paintable: # find the paint, turn it white, leave trim and vents dark
            flat = np.round(col.reshape(-1, 3) * 24).astype(int); u, n = np.unique(flat, axis=0, return_counts=True); lit = n * (u.max(axis=1) > 4); p = u[lit.argmax()] / 24 if lit.max() > 0.12 * n.sum() else np.maximum(u[n.argmax()] / 24, 0.012); # unused corners are black, so prefer a real colour
            print('## paint', p)
            near = np.clip(1 - np.abs(col - p).max(axis=2) / 0.16, 0, 1)[..., None]; light = col.mean(axis=2, keepdims=True) / p.mean(); col = near * np.clip(0.86 * (0.5 + 0.5 * light), 0, 1) + (1 - near) * col
    ys, xs = slice(cy * half, (cy + 1) * half), slice(cx * half, (cx + 1) * half)
    sheets['colour'][ys, xs, :3] = col; sheets['orm'][ys, xs, :3] = orm
    if k == 'light':
        warm = np.clip((col.max(axis=2) - 0.35) / 0.4, 0, 1)[..., None]; sheets['glow'][ys, xs, :3] = col * warm

objs = []
for k, group in keep.items():
    for o in group:
        me = o.data; uv = me.uv_layers[0].data if me.uv_layers else None
        if k == 'plate': cx, cy = spot['part']
        else: cx, cy = spot[k]
        if uv:
            for p in me.polygons: # bring repeated pieces of texture back inside their own square
                us = [uv[i].uv for i in p.loop_indices]; fx, fy = math.floor(sum(q[0] for q in us) / len(us)), math.floor(sum(q[1] for q in us) / len(us))
                for i in p.loop_indices:
                    q = uv[i].uv; x, y = min(0.996, max(0.004, q[0] - fx)), min(0.996, max(0.004, q[1] - fy))
                    if k == 'plate': x, y = 0.45, 0.5  # plain pale panel
                    uv[i].uv = ((x + cx) / 2, (y + cy) / 2)
        while len(me.uv_layers) > 1: me.uv_layers.remove(me.uv_layers[-1])
        if me.uv_layers: me.uv_layers[0].name = 'UV'
        for a in list(me.color_attributes): me.color_attributes.remove(a)
        o['kind'] = k; objs.append(o)

def tex(name, a, data):
    i = bpy.data.images.new(name, SIZE, SIZE, alpha=False, is_data=data); i.pixels.foreach_set(a.ravel()); i.pack(); return i
def material(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; m.use_backface_culling = False
    c = t.nodes.new('ShaderNodeTexImage'); c.image = col_i; t.links.new(c.outputs[0], b.inputs['Base Color'])
    r = t.nodes.new('ShaderNodeTexImage'); r.image = orm_i; s = t.nodes.new('ShaderNodeSeparateColor'); t.links.new(r.outputs[0], s.inputs[0]); t.links.new(s.outputs[1], b.inputs['Roughness']); t.links.new(s.outputs[2], b.inputs['Metallic'])
    if name == 'rest':
        g = t.nodes.new('ShaderNodeTexImage'); g.image = glow_i; t.links.new(g.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1
    return m
col_i, orm_i, glow_i = tex('colour', sheets['colour'], False), tex('orm', sheets['orm'], True), tex('glow', sheets['glow'], False)
mats = {n: material(n) for n in ('paint', 'rest')}

for o in objs: # hidden things are thinned hardest
    n = len(o.data.polygons); f = {'body': 1, 'light': 1, 'plate': 1, 'tyre': 0.42, 'part': 0.35}[o['kind']]
    if f < 1 and n > 60: d = o.modifiers.new('d', 'DECIMATE'); d.ratio = f; bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='d')
done = []
for name, g in (('paint', [o for o in objs if o['kind'] == 'body']), ('rest', [o for o in objs if o['kind'] != 'body'])):
    if not g: continue
    for o in g: o.data.materials.clear(); o.data.materials.append(mats[name])
    bpy.ops.object.select_all(action='DESELECT')
    for o in g: o.select_set(True)
    bpy.context.view_layer.objects.active = g[0]; bpy.ops.object.join(); g[0].name = g[0].data.name = name; done.append(g[0])
total = sum(len(o.data.polygons) for o in done)
if total > tris:
    for o in done: d = o.modifiers.new('d', 'DECIMATE'); d.ratio = tris / total; bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='d')
pts = np.array([v.co for o in done for v in o.data.vertices]); lo, hi = pts.min(axis=0), pts.max(axis=0)
turn = Matrix.Rotation(-math.pi / 2, 4, 'Z') if hi[0] - lo[0] > hi[1] - lo[1] else Matrix.Identity(4) # these cars point along +X; the game wants -Y here, which is +Z there
mid = Vector(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]))
for o in done: o.data.transform(turn @ Matrix.Translation(-mid)); o.data.update()
for o in list(done): # a much simpler twin, for cars more than a street away
    f = o.copy(); f.data = o.data.copy(); f.name = f.data.name = o.name + '_far'; bpy.context.scene.collection.objects.link(f)
    d = f.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, 380 / len(o.data.polygons)); bpy.context.view_layer.objects.active = f; bpy.ops.object.select_all(action='DESELECT'); f.select_set(True); bpy.ops.object.modifier_apply(modifier='d')
print('## size', [round(float(v), 2) for v in hi - lo], 'triangles', sum(len(o.data.polygons) for o in done))
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=False, export_yup=True, export_tangents=False)
