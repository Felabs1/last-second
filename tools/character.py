# Mixamo FBX -> one light GLB per person. Run inside Blender:
# With no clips the person keeps the walk they came with.
#   blender -b -P tools/character.py -- out.glb triangles texture-size model.fbx [clip=move.fbx ...]
import bpy, sys
import numpy as np
out, tris, size_, model, *clips = sys.argv[sys.argv.index('--') + 1:]
SIZE, SUIT = int(size_), 'racer' in model
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.render.fps = 30
def load(f):
    old = set(bpy.data.objects); acts = set(bpy.data.actions)
    bpy.ops.import_scene.fbx(filepath=f)
    return [o for o in bpy.data.objects if o not in old], [a for a in bpy.data.actions if a not in acts]
objs, acts = load(model)
rig = next(o for o in objs if o.type == 'ARMATURE'); walk = acts[0] if acts and not clips else None # a street person arrives already walking
rig.animation_data_clear()
for a in acts:
    if a != walk: bpy.data.actions.remove(a)
plain = lambda n: n.split(':')[-1]
prefix = rig.data.bones[0].name.split(':')[0] + ':'
for o in [o for o in objs if 'lash' in o.name.lower()]: objs.remove(o); bpy.data.objects.remove(o)
total = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs if o.type == 'MESH')
for o in objs:
    if o.type != 'MESH': continue
    if total > int(tris):
        m = o.modifiers.new('light', 'DECIMATE'); m.ratio = int(tris) / total
        bpy.context.view_layer.objects.active = o
        while o.modifiers[0] != m: bpy.ops.object.modifier_move_up(modifier='light')
        bpy.ops.object.modifier_apply(modifier='light')
if walk: # one mesh, walking on the spot; the game moves them along
    parts = [o for o in objs if o.type == 'MESH']; bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.join(); objs = [rig, parts[0]]
rig.animation_data_create()
def track(act, name):
    act.name = name; t = rig.animation_data.nla_tracks.new(); t.name = name; s = t.strips.new(name, 1, act); s.name = name
    if hasattr(s, 'action_slot') and act.slots: s.action_slot = act.slots[0]
if walk:
    gone = 0; first, last = walk.frame_range
    for fc in walk.fcurves:
        if 'Hips' not in fc.data_path or not fc.data_path.endswith('location'): continue
        drift = fc.evaluate(last) - fc.evaluate(first); gone += (drift * rig.scale[0]) ** 2
        for k in fc.keyframe_points: k.co.y -= drift * (k.co.x - first) / (last - first)
        fc.update()
    print('## walks', round(gone ** 0.5 / ((last - first) / 30), 3), 'm/s,', last - first, 'frames'); track(walk, 'walk')
for c in clips:
    name, f = c.split('=', 1); new, acts = load(f); act = acts[0]; act.name = name
    for fc in act.fcurves: # every Mixamo file may number its skeleton differently
        if '"' in fc.data_path: q = fc.data_path.split('"'); q[1] = prefix + plain(q[1]); fc.data_path = '"'.join(q)
    for o in new: bpy.data.objects.remove(o)
    track(act, name)
# Mixamo stores shininess and a separate specular map. Games want roughness, so turn it over and drop the rest.
def pixels(img, size):
    img.scale(size, size); a = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(a); return a.reshape(-1, 4)
def store(name, a, size, data=False, alpha=False):
    i = bpy.data.images.new(name, size, size, alpha=alpha, is_data=data); i.pixels.foreach_set(a.ravel()); i.pack(); return i
for mat in bpy.data.materials:
    if not mat.node_tree: continue
    nt = mat.node_tree; find = lambda k: next((n.image for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image and k in (n.image.name + n.image.filepath).lower()), None)
    colour, bump, gloss = find('diffuse'), not walk and find('normal'), not walk and find('gloss'); hair = 'hair' in mat.name.lower()
    print('##', mat.name, [(n.image.name, n.image.filepath) for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image], [bool(x) for x in (colour, bump, gloss)])
    if not colour: continue
    size = SIZE // 2 if hair else SIZE; c = pixels(colour, size)
    if SUIT: # red means danger in this game, so the suit is orange
        r, g, b = c[:, 0], c[:, 1], c[:, 2]; red = np.clip((r - np.maximum(g, b)) / np.maximum(r, 1e-3) * 2.2 - 0.6, 0, 1)
        c[:, 1] = g + red * r * 0.36; c[:, 0] = np.clip(r * (1 + red * 0.5), 0, 1)
    nt.nodes.clear(); N = nt.nodes.new; L = nt.links.new
    out_, bs = N('ShaderNodeOutputMaterial'), N('ShaderNodeBsdfPrincipled'); L(bs.outputs[0], out_.inputs[0]); bs.inputs['Roughness'].default_value = 0.75; bs.inputs['Metallic'].default_value = 0
    tex = N('ShaderNodeTexImage'); tex.image = store(mat.name + '_colour', c, size, alpha=hair); L(tex.outputs[0], bs.inputs['Base Color'])
    if hair: # cut the strands out
        cut = N('ShaderNodeMath'); cut.operation = 'GREATER_THAN'; cut.inputs[1].default_value = 0.35; L(tex.outputs[1], cut.inputs[0]); L(cut.outputs[0], bs.inputs['Alpha'])
    if bump:
        t, m = N('ShaderNodeTexImage'), N('ShaderNodeNormalMap'); t.image = store(mat.name + '_normal', pixels(bump, size), size, True); L(t.outputs[0], m.inputs['Color']); L(m.outputs[0], bs.inputs['Normal'])
    if gloss:
        g = pixels(gloss, size // 2); a = np.zeros_like(g); a[:, 0] = 1; a[:, 1] = np.clip(1 - g[:, 0] * 0.85, 0.12, 1); a[:, 3] = 1
        t, sp = N('ShaderNodeTexImage'), N('ShaderNodeSeparateColor'); t.image = store(mat.name + '_rough', a, size // 2, True); L(t.outputs[0], sp.inputs[0]); L(sp.outputs[1], bs.inputs['Roughness']); L(sp.outputs[2], bs.inputs['Metallic'])
for b in rig.data.bones: b.name = plain(b.name) # curves follow the rename
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animation_mode='NLA_TRACKS', export_yup=True, export_image_format='AUTO', export_optimize_animation_size=True, export_def_bones=False)
print('## wrote', out, total)
