"""Tiny isolated technical Blender smoke test, not a test of art quality.
Run ONLY in fresh --factory-startup background Blender with explicit scratch dir.
"""
import bpy, json, sys, math
from pathlib import Path
from mathutils import Vector

out = Path(sys.argv[sys.argv.index('--')+1]).resolve()
if not out.is_dir() or any(out.iterdir()):
    raise RuntimeError('Smoke test requires an empty scratch directory')
# Never touch a user scene: factory-startup is required by launcher, and a saved file is rejected.
if bpy.data.filepath:
    raise RuntimeError('Refusing to run smoke test in a saved scene')
scene = bpy.context.scene
for obj in list(scene.objects):
    bpy.data.objects.remove(obj, do_unlink=True)
# Extruded profile, actual mesh and evaluated bevel.
verts=[(-0.7,-0.4,0),(0.7,-0.4,0),(0.7,0.4,0),(-0.7,0.4,0),(-0.7,-0.4,0.35),(0.7,-0.4,0.35),(0.7,0.4,0.35),(-0.7,0.4,0.35)]
faces=[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
mesh=bpy.data.meshes.new('Forge_Profile_Mesh'); mesh.from_pydata(verts,[],faces);mesh.update()
obj=bpy.data.objects.new('Forge_Profile',mesh);scene.collection.objects.link(obj)
bevel=obj.modifiers.new('Forge_Bevel','BEVEL');bevel.width=.04;bevel.segments=3
# Real curve profile evaluated into geometry.
curve=bpy.data.curves.new('Forge_Curve_Path','CURVE');curve.dimensions='3D';curve.bevel_depth=.05;curve.bevel_resolution=3
sp=curve.splines.new('BEZIER');sp.bezier_points.add(2)
for pt,co in zip(sp.bezier_points,[(-.65,0,.36),(0,0,.66),(.65,0,.36)]):
    pt.co=co;pt.handle_left_type='AUTO';pt.handle_right_type='AUTO'
co=bpy.data.objects.new('Forge_Curve',curve);scene.collection.objects.link(co)
# PBR graph, real socket connection.
mat=bpy.data.materials.new('Forge_Smoke_Material');mat.use_nodes=True
nodes=mat.node_tree.nodes;links=mat.node_tree.links
p=next(n for n in nodes if n.type=='BSDF_PRINCIPLED');p.inputs['Base Color'].default_value=(.22,.29,.35,1)
noise=nodes.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=12
bump=nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.15;bump.inputs['Distance'].default_value=.01
links.new(noise.outputs['Fac'],bump.inputs['Height']);links.new(bump.outputs['Normal'],p.inputs['Normal']);obj.data.materials.append(mat)
# UV and evaluated geometry inspection.
uv=mesh.uv_layers.new(name='Forge_UV')
for poly in mesh.polygons:
    for i,l in enumerate(poly.loop_indices):uv.data[l].uv=((0,0),(1,0),(1,1),(0,1))[i]
bpy.context.view_layer.update();dep=bpy.context.evaluated_depsgraph_get()
counts={}
for ob in (obj,co):
    ev=ob.evaluated_get(dep);m=ev.to_mesh();counts[ob.name]=len(m.polygons);ev.to_mesh_clear()
assert counts['Forge_Profile']>len(faces) and counts['Forge_Curve']>0
assert len(uv.data)==24 and len(mat.node_tree.links)>=3
# A tiny real render, not a film-quality benchmark. Workbench minimizes resource use.
cam_data=bpy.data.cameras.new('Forge_Camera');cam=bpy.data.objects.new('Forge_Camera',cam_data);scene.collection.objects.link(cam)
cam.location=(2.6,-3.0,2.2);cam.rotation_euler=(Vector((0,0,.25))-cam.location).to_track_quat('-Z','Y').to_euler();cam_data.type='ORTHO';cam_data.ortho_scale=2.5;scene.camera=cam
scene.render.engine='BLENDER_WORKBENCH';scene.render.resolution_x=320;scene.render.resolution_y=240;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG';scene.render.filepath=str(out/'smoke.png')
bpy.ops.wm.save_as_mainfile(filepath=str(out/'smoke.blend'))
bpy.ops.render.render(write_still=True)
assert (out/'smoke.png').is_file()
(out/'smoke.json').write_text(json.dumps({'ok':True,'blender':bpy.app.version_string,'evaluated_polygon_counts':counts,'uv_loops':len(uv.data),'material_links':len(mat.node_tree.links),'scope':'native mesh, curve, modifier, UV, shader node and render mechanism only'},indent=2))
