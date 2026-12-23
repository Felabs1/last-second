# Turns a photoscanned tree of a million triangles into one light enough to plant hundreds of. Run by sea.sh, inside Blender:
#   blender -b -P tree.py -- in.gltf out.glb leaf_share trunk_share
# Keeps a small share of the leaves and makes each one bigger, so the crown stays as full.
import bpy, bmesh, sys, random, numpy as np
src, out, share, trunk = sys.argv[sys.argv.index('--') + 1:]; share, trunk = float(share), float(trunk); random.seed(4)
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
o = next(q for q in bpy.context.scene.objects if q.type == 'MESH'); bpy.context.view_layer.objects.active = o; o.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.separate(type='MATERIAL'); bpy.ops.object.mode_set(mode='OBJECT')
for q in [q for q in bpy.context.scene.objects if q.type == 'MESH']:
    n = q.data.materials[0].name; before = len(q.data.polygons); bm = bmesh.new(); bm.from_mesh(q.data)
    if 'leaves' in n:
        seen = set(); isles = []
        for v in bm.verts:
            if v in seen: continue
            todo, part = [v], []; seen.add(v)
            while todo:
                a = todo.pop(); part.append(a)
                for e in a.link_edges:
                    b = e.other_vert(a)
                    if b not in seen: seen.add(b); todo.append(b)
            isles.append(part)
        print('## leaves', len(isles), 'pieces of', round(before / len(isles), 1), 'faces'); dead = []; grow = (1 / share) ** 0.5 * 0.8
        for part in isles:
            if random.random() > share: dead += part; continue
            mid = sum((v.co for v in part), part[0].co * 0) / len(part)
            for v in part: v.co = mid + (v.co - mid) * grow
        bmesh.ops.delete(bm, geom=dead, context='VERTS'); bm.to_mesh(q.data); bm.free(); bm = None; m = q.modifiers.new('d', 'DECIMATE'); m.ratio = 0.3; bpy.context.view_layer.objects.active = q; bpy.ops.object.modifier_apply(modifier='d')
    elif 'branches' in n: bpy.data.objects.remove(q); print('## branches dropped', before); continue
    else:
        bm.free(); m = q.modifiers.new('d', 'DECIMATE'); m.ratio = trunk; bpy.context.view_layer.objects.active = q; bpy.ops.object.modifier_apply(modifier='d'); bm = None
    print('##', n, before, '->', len(q.data.polygons))
    for s in q.data.materials: s.use_backface_culling = False
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True)
