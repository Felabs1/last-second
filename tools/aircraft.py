# Prepares the plane, the helicopters and the boat for the game. Run by aircraft.sh, inside Blender:
#   blender -b -P aircraft.py -- skyvan|smurd|white|longtail in.glb out.glb
# Everything leaves here pointing the same way: nose along Blender's -Y (the helicopters, the boat) or +Y (the plane, whose open tail faces you).
import bpy, bmesh, sys, os, math, random, numpy as np
from mathutils import Matrix, Vector
kind, src, out = sys.argv[sys.argv.index('--') + 1:]; random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src); sc = bpy.context.scene; bpy.context.view_layer.update()

def flat():  # every mesh with its own data, in world space, without parents
    ms = [o for o in sc.objects if o.type == 'MESH']
    for o in ms:
        w = o.matrix_world.copy(); o.parent = None; o.data = o.data.copy(); o.data.transform(w); o.matrix_world = Matrix(); o.modifiers.clear()
        if w.determinant() < 0: o.data.flip_normals()
    for o in [o for o in sc.objects if o.type != 'MESH']: bpy.data.objects.remove(o)
    return {o.name: o for o in ms}
def pick(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def join(obs, name):
    obs = [o for o in obs if o and len(o.data.polygons)]; pick(obs[0])
    for o in obs: o.select_set(True)
    if len(obs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = name; o.data.name = name; return o
def thin(o, faces):
    n = len(o.data.polygons)
    if n <= faces: return
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bm.to_mesh(o.data); bm.free()
    pick(o); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = faces / n; bpy.ops.object.modifier_apply(modifier='d')
def place(obs, m):
    for o in obs: o.data.transform(m)
def pivot(o, p):  # hangs it on a point of its own, which the game can turn
    n = o.name; o.name = n + '_mesh'; e = bpy.data.objects.new(n, None); sc.collection.objects.link(e); e.location = p; o.data.transform(Matrix.Translation(-Vector(p))); o.parent = e
def mat(name, col, rough=0.5, metal=0.0, glow=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; p = m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value = (*col, 1); p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal
    if glow: p.inputs['Emission Color'].default_value = (*col, 1); p.inputs['Emission Strength'].default_value = glow
    return m
def bsdf(m): return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
def paint(m, col, rough=None, metal=None):
    p = bsdf(m); p.inputs['Base Color'].default_value = (*col, 1)
    if rough is not None: p.inputs['Roughness'].default_value = rough
    if metal is not None: p.inputs['Metallic'].default_value = metal
def save():
    for o in [q for q in sc.objects if q.type == 'MESH']: print('##', o.name, [m.name for m in o.data.materials], len(o.data.polygons), 'faces')
    for m in bpy.data.materials: m.use_backface_culling = False
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_yup=True)

if kind == 'smurd':
    p = flat(); g = lambda n: p.get('Object_' + str(n))
    for n, f in ((7, 3600), (10, 1100), (47, 9000), (48, 5200), (49, 3600), (51, 2200)): thin(g(n), f)
    for n in (18, 24, 30, 36): thin(g(n), 700)
    for n in (13, 42, 45): thin(g(n), 260)
    rest = [o for n, o in p.items() if n not in ('Object_7', 'Object_10')]; m = Matrix.Translation((0, -1.8, -1.65)); place(p.values(), m)
    join(rest, 'body'); r = g(7); r.name = 'rotor'; pivot(r, (0, -0.27 - 1.8, 3.3 - 1.65)); f = g(10); f.name = 'fan'; pivot(f, (-0.05, 6.25 - 1.8, 1.965 - 1.65)); save()

elif kind == 'white':
    p = flat(); g = lambda n: p.get('Object_' + str(n))
    for n, f in ((44, 500), (46, 500), (48, 600), (10, 2400), (11, 700), (4, 4000), (52, 3600), (15, 900)): thin(g(n), f)
    place(p.values(), Matrix.Scale(1.2, 4) @ Matrix.Translation((0, 0, 0.1)))
    for m in bpy.data.materials:
        if m.name == 'Material.004': paint(m, (0.78, 0.8, 0.82), 0.32, 0.0)
        elif m.name in ('Material', 'material_0'): paint(m, (0.012, 0.014, 0.017), 0.16, 0.2)
        elif m.name == 'Material.005': paint(m, (0.02, 0.02, 0.022), 0.6, 0.1)
    fan = join([g(50), g(28)], 'fan'); rot = join([g(10), g(11)], 'rotor'); join([o for o in list(sc.objects) if o not in (fan, rot)], 'body')
    mid = lambda o: sum((Vector(v) for v in o.bound_box), Vector()) / 8
    pivot(rot, (0.022 * 1.2, -1.575 * 1.2, mid(rot).z)); pivot(fan, (0, 3.615 * 1.2, (0.415 + 0.1) * 1.2)); save()

elif kind == 'longtail':
    p = flat(); o = join(list(p.values()), 'boat'); 
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); seen = set(); dead = []  # the board it stood on
    for v in bm.verts:
        if v in seen: continue
        todo, part = [v], []; seen.add(v)
        while todo:
            q = todo.pop(); part.append(q)
            for e in q.link_edges:
                b = e.other_vert(q)
                if b not in seen: seen.add(b); todo.append(b)
        lo, hi = min(q.co.z for q in part), max(q.co.z for q in part)
        if hi < 1.95: print('## low part', len(part), round(lo, 2), round(hi, 2), [round(f(q.co.y for q in part), 2) for f in (min, max)], [round(f(q.co.x for q in part), 2) for f in (min, max)])
        if hi < 1.95 and max(q.co.x for q in part) - min(q.co.x for q in part) > 0.5: dead += part
    bmesh.ops.delete(bm, geom=dead, context='VERTS'); bm.to_mesh(o.data); bm.free()
    place([o], Matrix.Scale(1.45, 4) @ Matrix.Translation((-0.435, -0.2, -1.76))); save()

elif kind == 'skyvan':
    p = flat(); g = lambda n: p.get('Object_' + str(n)); room, shell, bits, glass = g(16), g(6), g(5), g(27)
    for o in list(sc.objects):
        if o not in (room, shell, bits, glass): bpy.data.objects.remove(o)
    EDGE = 1.5; FLOOR = -1.64; SLOPE = ((1.5, -1.64), (2, -1.47), (3, -1.1), (4, -0.63), (5, -0.1), (5.6, 0.12))
    ramp = lambda x: float(np.interp(x, *zip(*SLOPE)))
    # The ramp under the tail comes off, as it does for skydiving: that is the door
    for o in (room, shell):
        bm = bmesh.new(); bm.from_mesh(o.data)
        for x in (EDGE, 4.9): bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(x, 0, 0), plane_no=(1, 0, 0))
        gone = [f for f in bm.faces if (c := f.calc_center_median()) and EDGE < c.x < 4.9 and abs(f.normal.z) > 0.55 and abs(c.y) < 1.25 and ramp(c.x) - 0.4 < c.z < ramp(c.x) + 0.14]
        print('## ramp faces off', o.name, len(gone)); bmesh.ops.delete(bm, geom=gone, context='FACES'); bm.to_mesh(o.data); bm.free()
    # The blades go too: the game draws them turning
    bm = bmesh.new(); bm.from_mesh(bits.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if -2.93 < v.co.x < -2.78 and abs(v.co.y) > 1.3], context='VERTS'); bm.to_mesh(bits.data); bm.free()

    bm = bmesh.new(); bm.from_mesh(room.data); turn = []
    for f in bm.faces:
        c = f.calc_center_median(); mid = Vector((c.x, 0, max(-0.5, ramp(c.x) + 0.4) if c.x > EDGE else -0.5))
        if (mid - c).dot(f.normal) < 0 and -3.85 < c.x < 5.4: turn.append(f)
    print('## walls turned to face in', len(turn), 'of', len(bm.faces)); bmesh.ops.reverse_faces(bm, faces=turn); bm.to_mesh(room.data); bm.free()

    # ---- Fitting out the cabin. Rays from the middle find the walls, so ribs and rails follow the real shape.
    dg = bpy.context.evaluated_depsgraph_get(); from mathutils.bvhtree import BVHTree; tree = BVHTree.FromObject(room, dg)
    def wall(x, a, off=0.0):  # angle round the section: 0 is the left wall, 90 the roof
        o = Vector((x, 0, max(-0.5, ramp(x) + 0.5) if x > EDGE else -0.5)); d = Vector((0, math.cos(a), math.sin(a))); h = tree.ray_cast(o, d)[0]; return h - d * off if h else None
    made = []
    def solid(name, verts, faces, m):
        me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.materials.append(m); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); pick(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT'); made.append(o); return o
    def box(c, s, m, turn=0.0):
        r = Matrix.Rotation(turn, 3, 'X'); v = [Vector(c) + r @ Vector((x * s[0] / 2, y * s[1] / 2, z * s[2] / 2)) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
        solid('b', v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], m)
    def tube(pts, r, m, n=8):
        v, f = [], []
        for i, q in enumerate(pts):
            d = (Vector(pts[min(i + 1, len(pts) - 1)]) - Vector(pts[max(i - 1, 0)])).normalized(); a = d.orthogonal().normalized(); b = d.cross(a)
            if i and a.dot(last) < 0: a, b = -a, -b
            last = a; v += [Vector(q) + (a * math.cos(k / n * math.tau) + b * math.sin(k / n * math.tau)) * r for k in range(n)]
            if i: f += [((i - 1) * n + k, (i - 1) * n + (k + 1) % n, i * n + (k + 1) % n, i * n + k) for k in range(n)]
        solid('t', v, f + [tuple(range(n)), tuple(range((len(pts) - 1) * n, len(pts) * n))], m)
    def strip(rows, m):  # a band swept along points: rows of 4 corners
        f = []
        for i in range(1, len(rows)): f += [((i - 1) * 4 + k, (i - 1) * 4 + (k + 1) % 4, i * 4 + (k + 1) % 4, i * 4 + k) for k in range(4)]
        solid('s', [q for r in rows for q in r], f + [(0, 1, 2, 3), tuple(len(rows) * 4 - 4 + k for k in range(4))], m)
    frame, dark, red, web = mat('frame', (0.42, 0.45, 0.42), 0.5, 0.2), mat('dark', (0.035, 0.035, 0.04), 0.5), mat('red', (0.5, 0.03, 0.02), 0.8), mat('web', (0.62, 0.17, 0.02), 0.85)
    metal, yellow, black = mat('metal', (0.5, 0.51, 0.52), 0.3, 0.6), mat('yellow', (0.85, 0.55, 0.02), 0.55), mat('black', (0.02, 0.02, 0.02), 0.7)
    for k in range(17):  # ribs
        x = -3.7 + k * 0.5; lowest = math.radians(-46) if x < EDGE else -math.atan((max(-0.5, ramp(x) + 0.5) - ramp(x) - 0.02) / 1.12)
        for side in (0, 1):
            rows = []
            for i in range(19):
                a = lowest + (math.pi / 2 - lowest) * i / 18; a = math.pi - a if side else a; q = wall(x, a); r = wall(x, a, 0.05)
                if q and r: rows.append([q + Vector((-0.022, 0, 0)), q + Vector((0.022, 0, 0)), r + Vector((0.022, 0, 0)), r + Vector((-0.022, 0, 0))])
            if len(rows) > 3: strip(rows, frame)
    for a in (-34, 24, 62, 90, 118, 156, 214):  # stringers
        rows = []
        for i in range(35):
            x = -3.8 + i * 0.24; t = math.radians(a); q, r = wall(x, t), wall(x, t, 0.028)
            if not q or (a in (-34, 214) and x > EDGE): continue
            n = Vector((0, -math.sin(t), math.cos(t))) * 0.018; rows.append([q - n, q + n, r + n, r - n])
        strip(rows, frame)
    for s in (-1, 1):  # benches of webbing on tubes, straps up the wall
        y0, y1, z = s * 1.03, s * 0.62, FLOOR + 0.43
        for k in range(8):
            x = -3.35 + k * 0.5; box((x + 0.21, (y0 + y1) / 2, z), (0.43, 0.4, 0.02), red); box((x + 0.21, y1, z - 0.01), (0.43, 0.05, 0.045), red)
            for q in (0.08, 0.34): box((x + q, s * 1.035, z + 0.36), (0.045, 0.012, 0.72), web)
            tube([(x + 0.12, y0 - s * 0.02, z + 0.02), (x + 0.16, (y0 + y1) / 2, z + 0.04), (x + 0.3, (y0 + y1) / 2 - s * 0.08, z + 0.03)], 0.013, dark, 6); box((x + 0.31, (y0 + y1) / 2 - s * 0.08, z + 0.035), (0.07, 0.045, 0.02), metal)
            tube([(x, y1, z - 0.03), (x, y1 + s * 0.12, FLOOR + 0.01)], 0.014, metal, 6)
        for h in (0.25, 0.62): box((-1.38, s * 1.045, z + h), (3.95, 0.012, 0.04), web)
        tube([(-3.4, y1, z - 0.03), (0.62, y1, z - 0.03)], 0.018, metal); tube([(-3.4, y0, z - 0.03), (0.62, y0, z - 0.03)], 0.018, metal)
        tube([(1.02, s * 1.09, -1.0), (1.02, s * 0.99, -0.96), (1.02, s * 0.99, -0.22), (1.02, s * 1.09, -0.18)], 0.019, yellow)  # hold on
        # a clean trim down the cut edge of the wall
        rows = []
        for i in range(24):
            x = EDGE + i * 0.145; zc = ramp(x); q = tree.ray_cast(Vector((x, 0, zc + 0.16)), Vector((0, s, 0)))[0]
            if q: rows.append([Vector((x, q.y - s * 0.03, zc + 0.05)), Vector((x, q.y + s * 0.09, zc + 0.05)), Vector((x, q.y + s * 0.09, zc - 0.14)), Vector((x, q.y - s * 0.03, zc - 0.14))])
        strip(rows, frame)
        cable = [(-3.7 + i * 0.35, s * 0.72, 0.44 - (max(0, -3.7 + i * 0.35 - 1.4) * 0.09)) for i in range(20)]; tube(cable, 0.007, metal, 6)
        for k in range(5): x = -2.6 + k * 0.8; tube([(x, s * 0.72, 0.44), (x + 0.01, s * 0.72, 0.2)], 0.012, web, 4); tube([(x, s * 0.72 + 0.075 * math.cos(i / 10 * math.tau), 0.125 + 0.075 * math.sin(i / 10 * math.tau)) for i in range(11)], 0.011, dark, 6)
    for k in range(22): box((EDGE - 0.07, -1.05 + (k + 0.5) * 2.1 / 22, FLOOR + 0.012), (0.17, 2.1 / 22, 0.024), black if k % 2 else yellow)  # mind the edge
    box((EDGE + 0.02, 0, FLOOR - 0.07), (0.05, 2.14, 0.19), frame)
    box((1.8, -1.045, 0.02), (0.15, 0.07, 0.34), dark); box((1.8, -1.0, 0.1), (0.1, 0.03, 0.1), mat('stop', (0.16, 0.01, 0.008), 0.3)); box((1.8, -1.0, -0.05), (0.1, 0.03, 0.1), mat('go', (0.05, 1, 0.16), 0.3, 0, 7))
    for x in (-3, -1.4, 0.2): box((x, 0, 0.585), (0.5, 0.16, 0.03), mat('lamp', (1, 0.86, 0.66), 0.4, 0, 6))
    for x in (0.95, -0.4): tube([(x, -1.02, -0.5), (x + 0.08, -0.98, -0.75), (x + 0.02, -0.99, -1.0)], 0.008, dark, 5)

    # ---- Light baked in: daylight from the open tail and the windows, bouncing round
    img = next(n.image for n in bsdf(room.data.materials[0]).inputs['Base Color'].links[0].from_node.id_data.nodes if n.type == 'TEX_IMAGE')
    a = np.empty(len(img.pixels), np.float32); img.pixels.foreach_get(a); a = a.reshape(-1, 4); grey = np.ptp(a[:, :3], 1) < 0.05; a[grey, :3] = np.clip(a[grey, :3] * 1.75 + 0.05, 0, 0.62) * (1.0, 1.02, 0.97); img.pixels.foreach_set(a.ravel()); img.update()
    cabin = join([room] + made, 'cabin'); bm = bmesh.new(); bm.from_mesh(cabin.data); bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(-0.3, 0, 0), plane_no=(1, 0, 0)); bm.to_mesh(cabin.data); bm.free()
    pick(cabin); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.object.mode_set(mode='OBJECT')
    for f in cabin.data.polygons: f.select = f.center.x < -0.3
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT'); far = next(o for o in bpy.context.selected_objects if o is not cabin); far.name = 'cabin_far'; cabin.name = 'cabin_near'
    w = bpy.data.worlds.new('sky'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.72, 0.84, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 2.6
    sc.render.engine = 'CYCLES'; draft = bool(os.environ.get('DRAFT')); sc.cycles.samples = 24 if draft else 160; sc.cycles.max_bounces = 7; sc.cycles.diffuse_bounces = 6
    try:
        pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'METAL'; pr.get_devices(); [setattr(d, 'use', True) for d in pr.devices]; sc.cycles.device = 'GPU'
    except Exception as e: print('## no GPU', e)
    for o, size in ((cabin, 512 if draft else 2048), (far, 256 if draft else 1024)):
        pick(o); uv = o.data.uv_layers.new(name='bake'); o.data.uv_layers.active = uv; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.0025, area_weight=0.0); bpy.ops.object.mode_set(mode='OBJECT')
        im = bpy.data.images.new(o.name, size, size, float_buffer=True)
        for m in {m for m in o.data.materials if m}:
            nt = m.node_tree
            for t in [t for t in nt.nodes if t.type == 'TEX_IMAGE' and not t.inputs['Vector'].is_linked]: u = nt.nodes.new('ShaderNodeUVMap'); u.uv_map = o.data.uv_layers[0].name; nt.links.new(u.outputs[0], t.inputs['Vector'])
            t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; nt.nodes.active = t; t.select = True
        bpy.ops.object.bake(type='COMBINED', pass_filter={'DIRECT', 'INDIRECT', 'DIFFUSE', 'EMIT'}, margin=6, use_clear=True)
        b = np.empty(size * size * 4, np.float32); im.pixels.foreach_get(b); b = b.reshape(-1, 4); print('## light in', o.name, np.percentile(b[b[:, 3] > 0][:, 1], (5, 50, 95)).round(3))
        c = np.clip(b[:, :3] * 1.0, 0, None); c = c / (1 + c * 0.35); c = np.where(c < 0.0031, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - 0.055); b[:, :3] = np.clip(c, 0, 1); b[:, 3] = 1
        im2 = bpy.data.images.new(o.name + '_img', size, size); im2.pixels.foreach_set(b.ravel()); im2.filepath_raw = out.replace('.glb', f'_{o.name}.png'); im2.file_format = 'PNG'; im2.save()
        m = bpy.data.materials.new(o.name); m.use_nodes = True; t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = im2; m.node_tree.links.new(t.outputs[0], bsdf(m).inputs['Base Color'])
        o.data.materials.clear(); o.data.materials.append(m)
        for f in o.data.polygons: f.material_index = 0
        while len(o.data.uv_layers) > 1: o.data.uv_layers.remove(o.data.uv_layers[0])

    # ---- Outside: white paint that keeps its panel lines and rivets, orange tails
    img = next(n.image for n in shell.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE'); a = np.empty(len(img.pixels), np.float32); img.pixels.foreach_get(a); a = a.reshape(-1, 4); a[:, :3] = a[:, :3].max(1, keepdims=True) * (0.97, 0.98, 1.0); img.pixels.foreach_set(a.ravel()); img.update()
    tail = shell.data.materials[0].copy(); tail.name = 'tail'; paint(tail, (1, 1, 1)); nt = tail.node_tree; [nt.links.remove(l) for l in list(bsdf(tail).inputs['Base Color'].links)]; paint(tail, (0.86, 0.13, 0.015), 0.35)
    body = join([shell, bits], 'shell'); body.data.materials.append(tail); k = len(body.data.materials) - 1
    for f in body.data.polygons:
        if f.center.x > 4.6 and abs(f.center.y) > 2.93: f.material_index = k
    glass.name = 'glass'; m = glass.data.materials[0]; m.name = 'glass'
    place(sc.objects, Matrix.Rotation(-math.pi / 2, 4, 'Z')); save()
