"""Export the side-door example as editable glTF when Blender cannot start."""

import argparse
import json
import math
import struct
from itertools import groupby
from pathlib import Path

import numpy as np
from PIL import Image

from blueprint import (
    CLUE_CAMERA, DIRECT_PATH, KIT_CAMERA, MODULES, PALETTE, PLACEMENTS, SIDE_PATH,
    SQUAD, WIDE_CAMERA, blockout, box, footstep_parts,
)


QUADS = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4),
         (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
ASPECT = 1100 / 760
YFOV = 2 * math.atan(36 / (2 * 41 * ASPECT))


def coordinates(vector):
    x, y, z = vector
    return [x, z, -y]


def basis(position, target):
    back = np.subtract(position, target)
    back /= np.linalg.norm(back)
    right = np.cross((0, 0, 1), back)
    right /= np.linalg.norm(right)
    return right, np.cross(back, right), back


def route_parts(points, color):
    parts = []
    for (x1, y1), (x2, y2) in zip(points, points[1:]):
        length = math.hypot(x2 - x1, y2 - y1)
        dx, dy = -.06 * (y2-y1) / length, .06 * (x2-x1) / length
        edge = [(x1+dx, y1+dy), (x1-dx, y1-dy), (x2-dx, y2-dy), (x2+dx, y2+dy)]
        parts.append(([(x, y, z) for z in (.036, .064) for x, y in edge], color))
    return parts


def layout(styled):
    architecture = []
    for asset, name, position, rotation in PLACEMENTS:
        architecture.append((name, MODULES[asset] if styled else blockout(asset), position, rotation))
    architecture.append(('Terrace platform', [box(-2.78, 4.24, 0, 3.05, 1.24, .8, 1 if styled else 5)], (0, 0, 0), 0))
    return {
        'Ground': [('Ground plane', [box(.4, -.13, -.28, 15.5, 13.5, .28, 6 if styled else 5)], (0, 0, 0), 0)],
        'Editable architecture': architecture,
        'Clue': [('Fresh footprints', footstep_parts(), (5.2, 0, 0), 0)],
        'Squad': [(f'Squad {i}', [box(0, 0, 0, .46, .46, .17, 10), box(0, 0, .17, .28, .28, .74, 10)], (x, y, 0), 0)
                  for i, (x, y) in enumerate(SQUAD, 1)],
        'Route guides': [('Main route', route_parts(DIRECT_PATH, 8), (0, 0, 0), 0),
                         ('Side route', route_parts(SIDE_PATH, 9), (0, 0, 0), 0)],
    }


def write_glb(path, groups, cameras):
    data = bytearray()
    model = {'asset': {'version': '2.0', 'generator': 'FORGE courtyard prototype'}, 'scene': 0,
             'scenes': [{'name': path.stem, 'nodes': []}], 'nodes': [], 'meshes': [], 'cameras': [],
             'materials': [{'name': name, 'pbrMetallicRoughness': {'baseColorFactor': [*color, 1],
                           'metallicFactor': 0, 'roughnessFactor': .85}} for name, color in PALETTE],
             'buffers': [], 'bufferViews': [], 'accessors': []}

    def add(key, value):
        model[key].append(value)
        return len(model[key]) - 1

    def accessor(values, target, component, kind, **bounds):
        data.extend(b'\0' * (-len(data) % 4))
        offset = len(data)
        data.extend(values.tobytes())
        view = add('bufferViews', {'buffer': 0, 'byteOffset': offset, 'byteLength': values.nbytes, 'target': target})
        return add('accessors', {'bufferView': view, 'componentType': component, 'type': kind,
                                'count': len(values), **bounds})

    for group_name, objects in groups.items():
        children = []
        for name, parts, position, angle in objects:
            primitives = []
            for mat, components in groupby(sorted(parts, key=lambda pair: pair[1]), key=lambda pair: pair[1]):
                vertices, normals, faces = [], [], []
                for corners, _ in components:
                    for quad in QUADS:
                        corners_gl = [coordinates(corners[i]) for i in quad]
                        normal = np.cross(np.subtract(corners_gl[1], corners_gl[0]), np.subtract(corners_gl[2], corners_gl[0]))
                        normal /= np.linalg.norm(normal)
                        offset = len(vertices)
                        faces.extend(offset + i for i in (0, 1, 2, 0, 2, 3))
                        vertices.extend(corners_gl)
                        normals.extend([normal] * 4)
                array = np.asarray(vertices, dtype='<f4')
                position_id = accessor(array, 34962, 5126, 'VEC3', min=array.min(axis=0).tolist(), max=array.max(axis=0).tolist())
                normal_id = accessor(np.asarray(normals, dtype='<f4'), 34962, 5126, 'VEC3')
                indices = accessor(np.asarray(faces, dtype='<u2'), 34963, 5123, 'SCALAR')
                primitives.append({'attributes': {'POSITION': position_id, 'NORMAL': normal_id}, 'indices': indices, 'material': mat})
            mesh = add('meshes', {'name': name, 'primitives': primitives})
            half_angle = math.radians(angle) / 2
            children.append(add('nodes', {'name': name, 'mesh': mesh, 'translation': coordinates(position),
                                          'rotation': [0, math.sin(half_angle), 0, math.cos(half_angle)]}))
        model['scenes'][0]['nodes'].append(add('nodes', {'name': group_name, 'children': children}))

    for name, (position, target, ortho) in cameras:
        lens = {'znear': .05, 'zfar': 100}
        if ortho is not None:
            lens.update(xmag=ortho / 2, ymag=ortho / (2 * ASPECT))
            kind = 'orthographic'
        else:
            lens.update(yfov=YFOV, aspectRatio=ASPECT)
            kind = 'perspective'
        camera = add('cameras', {'name': name, 'type': kind, kind: lens})
        matrix = [v for axis in (*basis(position, target), position) for v in (*coordinates(axis), 0)]
        matrix[-1] = 1
        model['scenes'][0]['nodes'].append(add('nodes', {'name': name, 'camera': camera, 'matrix': matrix}))

    data.extend(b'\0' * (-len(data) % 4))
    model['buffers'].append({'byteLength': len(data)})
    content = json.dumps(model, separators=(',', ':')).encode()
    content += b' ' * (-len(content) % 4)
    with path.open('wb') as file:
        file.write(struct.pack('<4sII', b'glTF', 2, 28 + len(content) + len(data)))
        file.write(struct.pack('<I4s', len(content), b'JSON'))
        file.write(content)
        file.write(struct.pack('<I4s', len(data), b'BIN\0'))
        file.write(data)


def preview(path, groups, view):
    """Make a flat-shaded draft view directly from the same geometry."""
    position, target, ortho = view
    axes = np.array(basis(position, target))
    canvas = np.full((760, 1100, 3), (35, 39, 43), dtype=np.uint8)
    depth_buffer = np.full((760, 1100), np.inf)
    for objects in groups.values():
        for _, parts, origin, rotation in objects:
            angle = math.radians(rotation)
            sine, cosine = math.sin(angle), math.cos(angle)
            transform = np.array([[cosine, -sine, 0], [sine, cosine, 0], [0, 0, 1]])
            for corners, mat in parts:
                xyz = np.asarray(corners) @ transform.T + origin
                view_xyz = (xyz - position) @ axes.T
                for quad in QUADS:
                    verts = xyz[list(quad)]
                    normal = np.cross(verts[1] - verts[0], verts[2] - verts[0])
                    normal /= np.linalg.norm(normal)
                    eye = axes[2] if ortho else np.subtract(position, verts.mean(0))
                    if np.dot(normal, eye) <= 0:
                        continue
                    viewed = clip_near(view_xyz[list(quad)])
                    if len(viewed) < 3:
                        continue
                    depth = -viewed[:, 2]
                    scale = 1100 / ortho if ortho else 760 / (2 * depth * math.tan(YFOV / 2))
                    pts = np.column_stack((550 + viewed[:, 0] * scale, 380 - viewed[:, 1] * scale))
                    light = .57 + .43 * max(0, float(normal @ np.array([-.36, -.47, .8])))
                    color = tuple(round(255 * (channel * light) ** .68) for channel in PALETTE[mat][1])
                    for i in range(1, len(pts)-1):
                        indices = [0, i, i+1]
                        draw_triangle(canvas, depth_buffer, pts[indices], depth[indices], color, ortho is None)
    Image.fromarray(canvas).save(path)


def clip_near(polygon):
    limit = -.05
    clipped = []
    for a, b in zip(polygon, np.roll(polygon, -1, axis=0)):
        if a[2] <= limit:
            clipped.append(a)
        if (a[2] <= limit) != (b[2] <= limit):
            clipped.append(a + (b-a) * ((limit-a[2]) / (b[2]-a[2])))
    return np.asarray(clipped)


def draw_triangle(canvas, depth_buffer, points, depths, color, perspective):
    x0, y0 = np.maximum(0, np.floor(points.min(axis=0)).astype(int))
    x1, y1 = np.minimum((canvas.shape[1], canvas.shape[0]), np.ceil(points.max(axis=0)).astype(int))
    if x0 >= x1 or y0 >= y1:
        return
    a, b, c = points
    delta = (b[1]-c[1]) * (a[0]-c[0]) + (c[0]-b[0]) * (a[1]-c[1])
    if abs(delta) < 1e-8:
        return
    y, x = np.ogrid[y0:y1, x0:x1]
    r = ((b[1]-c[1]) * (x+.5-c[0]) + (c[0]-b[0]) * (y+.5-c[1])) / delta
    s = ((c[1]-a[1]) * (x+.5-c[0]) + (a[0]-c[0]) * (y+.5-c[1])) / delta
    t = 1-r-s
    inside = (r >= 0) & (s >= 0) & (t >= 0)
    if perspective:
        depths = 1/depths
    depth = r * depths[0] + s * depths[1] + t * depths[2]
    if perspective:
        depth = np.divide(1, depth, out=np.full_like(depth, np.inf), where=inside)
    region = depth_buffer[y0:y1, x0:x1]
    visible = inside & (depth < region)
    region[visible] = depth[visible]
    canvas[y0:y1, x0:x1][visible] = color


def build(output):
    output.mkdir(parents=True, exist_ok=True)
    block, styled = layout(False), layout(True)
    kit = {'Reusable architecture': [(name, parts, ((i % 3 - 1) * 4.5, (1 - i//3)*3 - 1.5, 0), 0)
                                    for i, (name, parts) in enumerate(MODULES.items())]}
    wide = ('Tactical overview', WIDE_CAMERA)
    close = ('Clue inspection', CLUE_CAMERA)
    kit_view = ('Kit overview', KIT_CAMERA)
    for name, groups, cameras in [('01_Whitebox', block, [wide, close]),
                                  ('02_Courtyard', styled, [wide, close]), ('03_Architecture_Kit', kit, [kit_view])]:
        write_glb(output / f'{name}.glb', groups, cameras)
        preview(output / f'{name}.png', groups, cameras[0][1])
    preview(output / '04_Clue_Closeup.png', {k: v for k, v in styled.items() if k != 'Route guides'}, CLUE_CAMERA)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    build(parser.parse_args().output)
