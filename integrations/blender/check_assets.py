"""Inspect editable Blender meshes and compare parts intended for direct replacement."""

import argparse
import json
import math
import sys

import bpy
from mathutils import Vector


def inspect_mesh(obj):
    if obj.type != "MESH" or not obj.data.vertices or not obj.data.polygons:
        raise ValueError(f"{obj.name} does not have a nonempty editable mesh")
    scale = obj.matrix_world.to_scale()
    unit = bpy.context.scene.unit_settings.scale_length
    corners = [Vector(point) for point in obj.bound_box]
    minimum = [min(point[axis] for point in corners) for axis in range(3)]
    maximum = [max(point[axis] for point in corners) for axis in range(3)]
    size = [(hi - lo) * abs(factor) * unit for lo, hi, factor in zip(minimum, maximum, scale)]
    if not all(math.isfinite(value) for value in [*minimum, *maximum, *size]):
        raise ValueError(f"{obj.name} has nonfinite bounds")
    return {
        "name": obj.name,
        "mesh": obj.data.name,
        "vertices": len(obj.data.vertices),
        "faces": len(obj.data.polygons),
        "sizeMeters": size,
        "pivotFromMinimumMeters": [-value * abs(factor) * unit for value, factor in zip(minimum, scale)],
        "modifiers": [modifier.type for modifier in obj.modifiers],
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--objects", nargs="+", required=True)
    parser.add_argument("--replacement", nargs=2, action="append", default=[], metavar=("BASE", "VARIANT"))
    parser.add_argument("--tolerance-m", type=float, default=0.001)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    if not math.isfinite(args.tolerance_m) or args.tolerance_m < 0:
        parser.error("--tolerance-m must be finite and nonnegative")
    if not bpy.data.filepath:
        parser.error("Open a saved .blend before running this check")

    meshes = {}
    findings = []
    names = dict.fromkeys([*args.objects, *(name for pair in args.replacement for name in pair)])
    for name in names:
        obj = bpy.context.scene.objects.get(name)
        try:
            if obj is None:
                raise ValueError(f"{name} is missing from the current scene")
            meshes[name] = inspect_mesh(obj)
        except ValueError as error:
            findings.append(str(error))

    for first, second in args.replacement:
        if first not in meshes or second not in meshes:
            continue
        for key in ("sizeMeters", "pivotFromMinimumMeters"):
            if any(abs(a - b) > args.tolerance_m for a, b in zip(meshes[first][key], meshes[second][key])):
                findings.append(f"{first} and {second} differ in {key}")

    print("FORGE_ASSET_CHECK " + json.dumps({
        "passed": not findings,
        "blenderVersion": bpy.app.version_string,
        "objects": list(meshes.values()),
        "replacementPairs": args.replacement,
        "findings": findings,
    }), flush=True)
    if findings:
        raise RuntimeError("FORGE editable-mesh check failed")


if __name__ == "__main__":
    main()
