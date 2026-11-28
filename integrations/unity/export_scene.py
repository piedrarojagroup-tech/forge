"""Blender background script: export the active scene as a shared, meter-based engine layout."""
import argparse
import json
import math
import sys
from pathlib import Path

import bpy

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--stops", type=Path, default=Path(__file__).with_name("stops.json"))
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    deps = bpy.context.evaluated_depsgraph_get()
    groups = []
    materials = []
    color_ids = {}
    scale = bpy.context.scene.unit_settings.scale_length
    for source in sorted(bpy.context.scene.objects, key=lambda item: item.name):
        if source.type != "MESH" or source.hide_render:
            continue
        obj = source.evaluated_get(deps)
        mesh = obj.to_mesh()
        try:
            mesh.calc_loop_triangles()
            by_slot = {}
            for tri in mesh.loop_triangles:
                by_slot.setdefault(tri.material_index, []).append(tri)
            for slot, triangles in by_slot.items():
                material = mesh.materials[slot] if slot < len(mesh.materials) else None
                rgba = list(material.diffuse_color) if material else [0.55, 0.55, 0.55, 1]
                if material and material.use_nodes:
                    shader = next((node for node in material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED'), None)
                    if shader:
                        rgba = list(shader.inputs['Base Color'].default_value)
                key = tuple(round(float(v), 4) for v in rgba)
                if key not in color_ids:
                    color_ids[key] = len(materials)
                    materials.append(dict(r=key[0], g=key[1], b=key[2], a=key[3]))
                vertices, normals, indices, lookup = [], [], [], {}
                normal_transform = obj.matrix_world.to_3x3().inverted_safe().transposed()
                for tri in triangles:
                    for index in tri.loops:
                        vertex_id = mesh.loops[index].vertex_index
                        normal = (normal_transform @ mesh.corner_normals[index].vector).normalized()
                        norm = tuple(round(n, 5) for n in normal)
                        vertex_key = (vertex_id, norm)
                        if vertex_key not in lookup:
                            lookup[vertex_key] = len(vertices) // 3
                            pos = (obj.matrix_world @ mesh.vertices[vertex_id].co) * scale
                            vertices.extend(round(v, 5) for v in pos)
                            normals.extend(norm)
                        indices.append(lookup[vertex_key])
                if obj.matrix_world.to_3x3().determinant() < 0:
                    for i in range(0, len(indices), 3):
                        indices[i+1], indices[i+2] = indices[i+2], indices[i+1]
                groups.append(dict(name=source.name, slot=slot, color=color_ids[key],
                                   vertices=vertices, normals=normals, indices=indices))
        finally:
            obj.to_mesh_clear()
    stops = json.loads(args.stops.read_text())
    if not groups or not stops or len({s['id'] for s in stops}) != len(stops):
        raise ValueError("The scene needs visible meshes and unique playable stops.")
    for stop in stops:
        if not (stop['id'] and stop['title'] and stop['text'] and all(math.isfinite(stop[a]) for a in ('x','y'))):
            raise ValueError("Invalid playable stop")
    payload = dict(version=1, title=bpy.context.scene.name, groups=groups, colors=materials, stops=stops)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, ensure_ascii=False, separators=(',', ':'), allow_nan=False))
    print(f"FORGE exported {len(groups)} mesh sections and {len(stops)} playable stops to {args.output}")

if __name__ == "__main__":
    main()
