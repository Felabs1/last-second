# Renders the pictures on the menus from the game's own jumper. Run inside Blender:
#   blender -b -P tools/hero.py -- out.png pose=fall frame=0.4 suit=blue turn=20 tip=60 roll=0 cam=0,-3,1 look=0,0,1 lens=50 size=1200x1200 [chute=wing.json] [samples=96]
import bpy, sys, os, math, json
from mathutils import Vector
out, *opts = sys.argv[sys.argv.index('--') + 1:]; o = dict(v.split('=', 1) for v in opts)
num = lambda k, d: float(o.get(k, d)); vec = lambda k, d: Vector(map(float, o.get(k, d).split(',')))
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
def person(suit, pose, frame, at, turn, tip, roll):
    old = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath='public/people/racer.glb'); new = [x for x in bpy.data.objects if x not in old]
    rig = next(x for x in new if x.type == 'ARMATURE')
    for t in rig.animation_data.nla_tracks: t.mute = True
    act = next(a for a in bpy.data.actions if a.name.split('.')[0].split('_')[0] == pose); rig.animation_data.action = act
    if act.slots: rig.animation_data.action_slot = act.slots[0]
    a, b = act.frame_range; f = a + (b - a) * frame
    for m in {s.material for x in new if x.type == 'MESH' for s in x.material_slots}:
        for n in m.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and suit != 'orange' and n.image and n.image.name.endswith('_colour'): n.image = bpy.data.images.load(os.path.abspath(f'public/people/suit_{suit}.webp'))
    root = bpy.data.objects.new('root', None); scene.collection.objects.link(root)
    for x in new:
        if x.parent is None: x.parent = root
    root.rotation_mode = 'ZXY'; root.location = at; root.rotation_euler = (math.radians(tip), math.radians(roll), math.radians(turn)); return rig, f
def wing(file, at, tilt, turn, roll, dye):
    # The game's own parachute, saved from the page as [{name, p, i, c}]
    root = bpy.data.objects.new('wing', None); scene.collection.objects.link(root); was = [0.66, 0.13, 0.015]
    for part in json.load(open(file)):
        v = [(part['p'][k], part['p'][k + 2], part['p'][k + 1]) for k in range(0, len(part['p']), 3)]; m = bpy.data.meshes.new(part['name']); m.from_pydata(v, [], [part['i'][k:k + 3] for k in range(0, len(part['i']), 3)])
        x = bpy.data.objects.new(part['name'], m); scene.collection.objects.link(x); x.parent = root; mat = bpy.data.materials.new(part['name']); mat.use_nodes = True; b = mat.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 0.55; m.materials.append(mat)
        if part['c']:
            a = m.color_attributes.new('dye', 'FLOAT_COLOR', 'POINT')
            for k in range(len(v)):
                c = part['c'][k * 4:k * 4 + 3]; f = c[0] / was[0]
                if dye and all(abs(c[q] - was[q] * f) < 0.01 for q in range(3)): c = [d * f for d in dye]
                a.data[k].color = (*c, 1)
            n = mat.node_tree.nodes.new('ShaderNodeVertexColor'); n.layer_name = 'dye'; mat.node_tree.links.new(n.outputs['Color'], b.inputs['Base Color']); b.inputs['Subsurface Weight'].default_value = 0.15
            for q in m.polygons: q.use_smooth = True
        else: b.inputs['Base Color'].default_value = (0.5, 0.5, 0.55, 1)
    root.location = at; root.rotation_euler = (math.radians(tilt), math.radians(roll), math.radians(turn))
rig, f = person(o.get('suit', 'orange'), o.get('pose', 'fall'), num('frame', 0.4), vec('at', '0,0,0'), num('turn', 0), num('tip', 0), num('roll', 0)); scene.frame_set(int(f), subframe=f % 1)
if 'chute' in o: wing(o['chute'], vec('wat', '0,0,1.4'), num('wtilt', 0), num('wturn', 0), num('wroll', 0), list(vec('dye', '0,0,0')) if 'dye' in o else None)
if o.get('alone'): [setattr(x, 'hide_render', True) for x in bpy.data.objects if x.type == 'MESH' and x.parent and x.parent.name not in ('wing',)]
def light(name, at, size, power, colour):
    l = bpy.data.lights.new(name, 'AREA'); l.size = size; l.energy = power; l.color = colour; x = bpy.data.objects.new(name, l); scene.collection.objects.link(x); x.location = at; x.rotation_euler = (look - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
look, cam = vec('look', '0,0,1'), vec('cam', '0,-3,1'); k = num('light', 1)
light('key', (1.8, -3, 3), 1.4, 260 * k, (1, 0.93, 0.85)); light('blue', (-2.6, 1.6, 1.8), 1.2, 620 * k, (0.18, 0.45, 1)); light('hot', (2.6, 1.8, 0.6), 1.2, 560 * k, (1, 0.28, 0.12)); light('fill', (-2, -3, 0), 3, 60 * k, (0.5, 0.6, 1))
c = bpy.data.cameras.new('cam'); c.lens = num('lens', 50); x = bpy.data.objects.new('cam', c); scene.collection.objects.link(x); x.location = cam; x.rotation_euler = (look - cam).to_track_quat('-Z', 'Y').to_euler(); scene.camera = x
w = bpy.data.worlds.new('w'); scene.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.10, 0.13, 0.28, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.7
r = scene.render; r.engine = 'CYCLES'; r.film_transparent = True; r.resolution_x, r.resolution_y = map(int, o.get('size', '1000x1000').split('x')); r.filepath = out; r.image_settings.color_mode = 'RGBA'
scene.cycles.samples = int(num('samples', 48)); scene.cycles.use_denoising = True; scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'
try:
    p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices(); [setattr(d, 'use', True) for d in p.devices]; scene.cycles.device = 'GPU'
except Exception as e: print('## cpu', e)
print('## actions', [a.name for a in bpy.data.actions]); bpy.ops.render.render(write_still=True)
