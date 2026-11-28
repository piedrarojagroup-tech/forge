"""Build the FORGE side-door layout and editable architectural kit in Blender."""

import argparse
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from blueprint import (
    CLUE_CAMERA, DIRECT_PATH, KIT_CAMERA, MODULES, PALETTE, PLACEMENTS, SIDE_PATH,
    SQUAD, WIDE_CAMERA, blockout, box, footstep_parts,
)


def group(scene, name):
    collection = bpy.data.collections.new(name)
    scene.collection.children.link(collection)
    return collection


def material(name, color):
    result = bpy.data.materials.new(name)
    result.diffuse_color = (*color, 1)
    result.use_nodes = True
    shader = result.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = result.diffuse_color
    shader.inputs['Roughness'].default_value = 0.83
    return result


def mesh(collection, name, parts, palette):
    vertices, faces, surface_ids = [], [], []
    quad_faces = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4),
                  (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    for corners, mat in parts:
        offset = len(vertices)
        vertices.extend(corners)
        faces.extend(tuple(offset + i for i in face) for face in quad_faces)
        surface_ids.extend([mat] * len(quad_faces))

    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    for mat in palette:
        data.materials.append(mat)
    for polygon, mat in zip(data.polygons, surface_ids):
        polygon.material_index = mat
    data.update()
    result = bpy.data.objects.new(name, data)
    collection.objects.link(result)
    return result


def place(collection, source, name, location, rotation=0):
    obj = source.copy()
    obj.data = source.data.copy()
    obj.asset_clear()
    obj.name = name
    obj.location = location
    obj.rotation_euler.z = math.radians(rotation)
    collection.objects.link(obj)
    return obj


def route(collection, name, points, mat):
    data = bpy.data.curves.new(name, 'CURVE')
    data.dimensions = '3D'
    data.bevel_depth = .062
    data.bevel_resolution = 2
    spline = data.splines.new('POLY')
    spline.points.add(len(points)-1)
    for point, (x, y) in zip(spline.points, points):
        point.co = (x, y, .071, 1)
    data.materials.append(mat)
    obj = bpy.data.objects.new(name, data)
    collection.objects.link(obj)
    return obj


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()


def camera(collection, name, location, target, orthographic=None):
    data = bpy.data.cameras.new(name)
    data.lens = 41
    if orthographic:
        data.type = 'ORTHO'
        data.ortho_scale = orthographic
    obj = bpy.data.objects.new(name, data)
    collection.objects.link(obj)
    obj.location = location
    aim(obj, target)
    return obj


def setup_scene(scene):
    scene.unit_settings.system = 'METRIC'
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 12
    scene.cycles.use_denoising = True
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 6
    scene.render.resolution_x = 1100
    scene.render.resolution_y = 760
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.world = bpy.data.worlds.new(scene.name)
    scene.world.use_nodes = True
    scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value = .3
    lighting = group(scene, 'Lighting')
    for name, position, energy, size in [
        ('Key', (-6, -4, 13), 2500, 7), ('Fill', (8, 2, 10), 1700, 9),
    ]:
        light = bpy.data.lights.new(name, 'AREA')
        light.energy, light.size = energy, size
        obj = bpy.data.objects.new(name, light)
        lighting.objects.link(obj)
        obj.location = position
        aim(obj, (0, 0, 0))


def build(output, render):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    layout = bpy.context.scene
    layout.name = '01 Layout Whitebox'
    assembled = bpy.data.scenes.new('02 Assembled Courtyard')
    kit = bpy.data.scenes.new('03 Modular Kit')
    palette = [material(name, color) for name, color in PALETTE]
    kit_group = group(kit, 'Drag or duplicate these modules')
    modules = {}
    for index, (name, parts) in enumerate(MODULES.items()):
        obj = mesh(kit_group, name, parts, palette)
        obj.asset_mark()
        obj.asset_data.description = f'{name}. Ground-level origin, meters.'
        obj.location = ((index % 3 - 1) * 4.5, (1 - index // 3) * 3 - 1.5, 0)
        modules[name] = obj

    views = {}
    for scene in (layout, assembled, kit):
        setup_scene(scene)
        backdrop = group(scene, 'Ground')
        mesh(backdrop, 'Backdrop', [box(0, 0, -.39, 200, 200, .08, 11)], palette)
        mesh(backdrop, 'Ground plane', [box(.4, -.13, -.28, 15.5, 13.5, .28, 6 if scene == assembled else 5)], palette)
        cameras = group(scene, 'Cameras')
        wide = camera(cameras, 'Kit overview', *KIT_CAMERA) if scene == kit else camera(cameras, 'Tactical overview', *WIDE_CAMERA)
        scene.camera = wide
        if scene == kit:
            continue

        geometry = group(scene, 'Architecture · editable per module')
        for asset, name, position, orientation in PLACEMENTS:
            if scene == assembled:
                place(geometry, modules[asset], f'Placed · {name}', position, orientation)
                continue
            parts = blockout(asset)
            obj = mesh(geometry, name, parts, palette)
            obj.location, obj.rotation_euler.z = position, math.radians(orientation)
        mesh(geometry, 'Terrace platform', [box(-2.78, 4.24, 0, 3.05, 1.24, .8, 1 if scene == assembled else 5)], palette)

        clue = group(scene, 'Clue · editable footprints')
        footprints = mesh(clue, 'Fresh footprints', footstep_parts(), palette)
        footprints.location.x = 5.2
        units = group(scene, 'Squad · placeholders')
        for i, (x, y) in enumerate(SQUAD, 1):
            unit = mesh(units, f'Squad {i}', [box(0, 0, 0, .46, .46, .17, 10), box(0, 0, .17, .28, .28, .74, 10)], palette)
            unit.location = (x, y, 0)
        guides = group(scene, 'Routes · hide for clean frame')
        route(guides, 'Direct approach', DIRECT_PATH, palette[8])
        route(guides, 'Side-door approach', SIDE_PATH, palette[9])
        if scene == assembled:
            inspection = camera(cameras, 'Clue inspection', *CLUE_CAMERA)
            scene.timeline_markers.new('1 · Tactical overview', frame=1).camera = wide
            scene.timeline_markers.new('48 · Clue inspection', frame=48).camera = inspection
            scene.frame_end = 48
            for guide in guides.objects:
                guide.hide_render = False
                guide.keyframe_insert(data_path='hide_render', frame=1)
                guide.hide_render = True
                guide.keyframe_insert(data_path='hide_render', frame=48)
            scene.frame_set(1)
            views['02_assembled'] = (scene, 1)
            views['03_clue'] = (scene, 48)

    views['01_whitebox'] = (layout, 1)
    views['04_kit'] = (kit, 1)
    bpy.context.window.scene = assembled
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == 'VIEW_3D':
                area.spaces.active.region_3d.view_perspective = 'CAMERA'
                area.spaces.active.shading.color_type = 'MATERIAL'
    output.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(output / 'FORGE_Courtyard.blend'))
    if render:
        for name, (scene, frame) in sorted(views.items()):
            bpy.context.window.scene = scene
            scene.frame_set(frame)
            scene.render.filepath = str(output / f'{name}.png')
            bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output-dir', required=True, type=Path)
    parser.add_argument('--render', action='store_true')
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    build(args.output_dir.resolve(), args.render)
