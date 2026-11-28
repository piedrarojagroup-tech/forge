"""Build the editable Chang'an demo art from its route and illustrated strap silhouette.

Blender background entry point; use --render for scene images. Requires Blender with a functioning background runtime.
"""
import argparse
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent
args = argparse.ArgumentParser()
args.add_argument("--render", action="store_true")
args.add_argument("--geometry", type=Path, default=ROOT / "geometry.json")
args.add_argument("--output", type=Path, default=ROOT)
opts = args.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
OUT = opts.output.resolve()
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = "ChangAn"
scene.unit_settings.system = "METRIC"
bpy.context.preferences.filepaths.save_version = 0


data=json.loads(opts.geometry.read_text())
materials={}
for name,spec in data["materials"].items():
    mat=bpy.data.materials.new(name)
    mat.diffuse_color=spec["color"]
    mat.use_nodes=True
    shader=mat.node_tree.nodes.get("Principled BSDF")
    for key,value in [("Base Color",spec["color"]),("Roughness",.72),("Metallic",spec["metal"]),("Emission Color",spec["color"]),("Emission Strength",spec["glow"])]:
        shader.inputs[key].default_value=value
    materials[name]=mat
meshes={}
for name,spec in data["meshes"].items():
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(spec["vertices"],[],spec["triangles"])
    for name_mat in spec["materials"]: mesh.materials.append(materials[name_mat])
    for face,index in zip(mesh.polygons,spec["materialIndices"]): face.material_index=index
    mesh.update()
    meshes[name]=mesh

for inst in data["instances"]:
    group=inst["group"]
    collection=bpy.data.collections.get(group)
    if collection is None:
        collection=bpy.data.collections.new(group)
        scene.collection.children.link(collection)
    obj=bpy.data.objects.new(inst["name"],meshes[inst["mesh"]])
    collection.objects.link(obj)
    obj["asset_id"]=inst["mesh"]
    obj.location=inst["position"]
    obj.rotation_euler.z=math.radians(inst["yaw"])
    if inst["name"]=="Occluding courtyard pillar": post=obj

def aim(obj,target):
    obj.rotation_euler=(Vector(target)-obj.location).to_track_quat("-Z","Y").to_euler()

def camera(name,pos,target,ortho=None,lens=38):
    c=bpy.data.cameras.new(name); ob=bpy.data.objects.new(name,c)
    scene.collection.objects.link(ob);ob.location=pos;aim(ob,target)
    c.lens=lens
    if ortho:
        c.type="ORTHO";c.ortho_scale=ortho
    return ob

overview=camera("Overview",(21,-18,24),(0,9.3,.5),32)
views=[(overview,"changan-overview"),(camera("Gate arrival",(-2.65,-3.75,1.7),(.9,4.0,1.6),lens=24),"changan-gate"),
       (camera("Market fork",(1.5,3.4,2.05),(-1.2,10.5,1.4),lens=25),"changan-market"),
       (camera("Coachman court",(.2,12.85,1.75),(-.6,17.25,1.36),lens=28),"changan-court")]
camera("Actual witness eye",(2,18,1.62),(5.3,20.3,1.62))
sun=bpy.data.lights.new("Late sun","SUN");sun.energy=3.5;sun.angle=math.radians(9);sun.color=(1,.78,.55)
sunobj=bpy.data.objects.new("Late sun",sun);scene.collection.objects.link(sunobj)
sunobj.location=(-12,-8,19);aim(sunobj,(0,8,0))
scene.world=bpy.data.worlds.new("Dust blue sky");scene.world.use_nodes=True
bg=scene.world.node_tree.nodes.get("Background");bg.inputs["Color"].default_value=(.57,.72,.81,1);bg.inputs["Strength"].default_value=.62
scene.render.engine="CYCLES";scene.cycles.samples=12;scene.cycles.use_denoising=True
scene.render.resolution_x=1024;scene.render.resolution_y=768;scene.render.resolution_percentage=100
scene.render.image_settings.file_format="JPEG";scene.render.image_settings.quality=88
scene.camera=overview
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=="VIEW_3D": area.spaces.active.region_3d.view_perspective="CAMERA"
bpy.context.view_layer.update()
eye=Vector((2,18,1.62));target=Vector((5.3,20.3,1.62))
hit,_,_,_,occluder,_=scene.ray_cast(bpy.context.evaluated_depsgraph_get(),eye,(target-eye).normalized(),distance=(target-eye).length)
assert hit and occluder==post, "The designed witness sightline must be occluded by the courtyard pillar"
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"changan.blend"),compress=True)
bpy.ops.export_scene.fbx(filepath=str(OUT/"changan.fbx"),object_types={"MESH"},axis_forward="-Z",axis_up="Y",
                         apply_unit_scale=True,global_scale=1.0,add_leaf_bones=False,bake_anim=False)
if opts.render:
    for cam,filename in views:
        scene.camera=cam;scene.render.filepath=str(OUT/(filename+".jpg"))
        bpy.ops.render.render(write_still=True)
print("FORGE_ART_OK",len(meshes),len(data["instances"]),occluder.name)
