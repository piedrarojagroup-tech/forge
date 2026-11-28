"""Create, reopen, render and FBX-round-trip the two reference-frame variants.

Run in a fresh Blender background process, passing the GLB output directory:
blender -b --factory-startup --python-exit-code 1 --python blender_check.py -- DIRECTORY
"""
from pathlib import Path
from datetime import datetime, timezone
import json
import sys

import bpy
from mathutils import Vector


def load_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    return set(bpy.data.objects) - before


def mesh_objects():
    return [o for o in bpy.context.scene.objects if o.type == 'MESH']


def objects_report():
    bpy.context.view_layer.update()
    rows = {}
    for o in mesh_objects():
        points = [o.matrix_world @ Vector(p) for p in o.bound_box]
        rows[o.name] = {'minimum': [round(min(p[i] for p in points), 4) for i in range(3)],
                        'maximum': [round(max(p[i] for p in points), 4) for i in range(3)],
                        'origin': [round(v, 4) for v in o.matrix_world.translation],
                        'material': o.active_material.name.split('.')[0]}
    return rows


def check_scene(rows, iron):
    assert len(rows) == 5 and set(rows) == {'Post_L','Post_R','Lintel','Brace_L','Brace_R'}, rows
    assert rows['Post_L']['origin'] == [0.,0.,0.]
    assert rows['Post_R']['origin'][0] == 3.13
    assert max(row['maximum'][2] for row in rows.values()) == 3.
    assert max(row['maximum'][0] for row in rows.values()) == 3.4
    for side in ('Brace_L','Brace_R'):
        assert rows[side]['material'] == ('Iron' if iron else 'Timber'), rows[side]


def cameras(scene):
    focus = Vector((1.7, 0, 1.45))
    for name, position in [('Front', (1.7,-8,1.45)), ('Gameplay', (-2.4,-8,4.2))]:
        cam = bpy.data.cameras.new(name)
        obj = bpy.data.objects.new(name, cam); scene.collection.objects.link(obj)
        obj.location = position
        obj.rotation_euler = (focus-obj.location).to_track_quat('-Z','Y').to_euler()
        cam.type = 'ORTHO'; cam.ortho_scale = 4.7
        scene.camera = obj
    for name, position, power, size in [('Key',(-2,-4,7),650,4), ('Fill',(5,-3,4),250,4)]:
        lamp=bpy.data.lights.new(name,'AREA');lamp.energy=power;lamp.shape='DISK';lamp.size=size
        obj=bpy.data.objects.new(name,lamp);scene.collection.objects.link(obj);obj.location=position
        obj.rotation_euler=(focus-obj.location).to_track_quat('-Z','Y').to_euler()
    world=bpy.data.worlds.new('Neutral studio');world.use_nodes=True
    world.node_tree.nodes.get('Background').inputs[0].default_value=(.55,.51,.46,1)
    scene.world=world
    scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=12
    scene.render.resolution_x=860;scene.render.resolution_y=740;scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'


def run(directory):
    if not bpy.app.background:
        raise RuntimeError('Use a new Blender background process to protect the active file.')
    target = directory/('Blender-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'))
    target.mkdir(exist_ok=False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene;scene.unit_settings.system='METRIC';scene.unit_settings.scale_length=1
    load_glb(directory/'TimberBay.glb')
    cameras(scene)
    expected={}
    for changed,name in [(False,'TimberBay'),(True,'IronBraceBay')]:
        if changed:
            imported = load_glb(directory/'IronBrace.glb')
            part = next(o for o in imported if o.type == 'MESH')
            for label in ('Brace_L','Brace_R'):
                bpy.data.objects[label].data = part.data
            for o in imported: bpy.data.objects.remove(o,do_unlink=True)
        expected[name]=objects_report()
        check_scene(expected[name],changed)
        bpy.ops.file.pack_all()
        bpy.ops.wm.save_as_mainfile(filepath=str(target/(name+'.blend')))
        bpy.ops.object.select_all(action='DESELECT')
        for obj in mesh_objects(): obj.select_set(True)
        bpy.ops.export_scene.fbx(filepath=str(target/(name+'.fbx')),use_selection=True,
             object_types={'MESH'},apply_unit_scale=True,apply_scale_options='FBX_SCALE_UNITS',
             axis_forward='-Z',axis_up='Y',bake_anim=False,path_mode='COPY',embed_textures=True)
    # Open each independently; changed mesh data in B must not leak into A.
    for changed,name in [(False,'TimberBay'),(True,'IronBraceBay')]:
        bpy.ops.wm.open_mainfile(filepath=str(target/(name+'.blend')))
        check_scene(objects_report(),changed)
        assert objects_report()==expected[name]
        scene=bpy.context.scene;scene.render.filepath=str(target/(name+'.png'))
        bpy.ops.render.render(write_still=True)
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.fbx(filepath=str(target/(name+'.fbx')))
        actual=objects_report();check_scene(actual,changed)
        assert actual==expected[name], (actual,expected[name])
    (target/'verification.json').write_text(json.dumps({'blender':bpy.app.version_string,'verified':expected},indent=2))

if __name__=='__main__':
    run(Path(sys.argv[sys.argv.index('--')+1]).resolve())
