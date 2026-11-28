"""Translate an indexed Z-up asset library into named collision/render sections and check its contents."""
import json
import math
from pathlib import Path


def subtract(a,b):
    return tuple(x-y for x,y in zip(a,b))


def cross(a,b):
    return (a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])


def dot(a,b):
    return sum(x*y for x,y in zip(a,b))


def convert(source, stops_path, output):
    library = json.loads(source.read_text())
    materials = list(library["materials"])
    color_ids = {name:i for i,name in enumerate(materials)}
    colors = [dict(zip("rgba", library["materials"][name]["color"])) for name in materials]
    groups = []
    name_counts = {}
    for instance in library["instances"]:
        base_name = instance["name"]
        number = name_counts.get(base_name,0)
        name_counts[base_name] = number+1
        object_name = base_name if number == 0 else f"{base_name}.{number:03d}"
        mesh = library["meshes"][instance["mesh"]]
        angle = math.radians(instance["yaw"])
        c,s = math.cos(angle), math.sin(angle)
        ox,oy,oz = instance["position"]
        vertices = [(ox+c*x-s*y,oy+s*x+c*y,oz+z) for x,y,z in mesh["vertices"]]
        slots = {}
        if len(mesh["triangles"]) != len(mesh["materialIndices"]):
            raise ValueError("Material count mismatch: "+instance["name"])
        for triangle, slot in zip(mesh["triangles"], mesh["materialIndices"]):
            a,b,d = [vertices[i] for i in triangle]
            normal = cross(subtract(b,a), subtract(d,a))
            length = math.sqrt(dot(normal,normal))
            if length < 1e-11:
                continue
            normal = tuple(round(v/length,5) for v in normal)
            if slot not in slots:
                section = dict(name=object_name,slot=slot,color=color_ids[mesh["materials"][slot]],
                               master=instance["mesh"],originX=ox,originY=oy,originZ=oz,yaw=instance["yaw"],
                               vertices=[],normals=[],indices=[])
                slots[slot] = (section,{})
                groups.append(section)
            section, lookup = slots[slot]
            for index in triangle:
                key = (index, normal)
                if key not in lookup:
                    lookup[key] = len(section["vertices"])//3
                    section["vertices"].extend(round(v,5) for v in vertices[index])
                    section["normals"].extend(normal)
                section["indices"].append(lookup[key])
    layout = dict(version=1,title=source.stem,groups=groups,colors=colors,stops=json.loads(stops_path.read_text()))
    output.write_text(json.dumps(layout, ensure_ascii=False, separators=(',', ':'),allow_nan=False))


def hit_fraction(eye, ray, a, b, c):
    edge1, edge2 = subtract(b,a), subtract(c,a)
    p = cross(ray, edge2)
    det = dot(edge1,p)
    if abs(det) < 1e-9:
        return None
    t = subtract(eye,a)
    u = dot(t,p) / det
    if u < 0 or u > 1:
        return None
    q = cross(t,edge1)
    v = dot(ray,q) / det
    if v < 0 or u+v > 1:
        return None
    distance = dot(edge2,q) / det
    return distance if 0 <= distance <= 1 else None


def check_layout(path):
    layout = json.loads(Path(path).read_text())
    stops, groups = layout["stops"], layout["groups"]
    if layout["version"] != 1 or not stops or not groups or len({s["id"] for s in stops}) != len(stops):
        raise ValueError("Layout requires geometry and unique playable stops.")
    checks = []
    for stop in stops:
        if not (stop["id"] and stop["title"] and stop["text"] and all(math.isfinite(stop[a]) for a in ("x","y"))):
            raise ValueError("Invalid stop")
        if stop.get("occluder"):
            eye = (stop["x"],stop["y"],stop["eyeHeight"])
            target = (stop["targetX"],stop["targetY"],stop["targetZ"])
            checks.append(dict(stop=stop,eye=eye,ray=subtract(target,eye),fraction=2.,hit=None))
    total = 0
    for g in groups:
        values, ix = g["vertices"], g["indices"]
        if not (len(values) >= 9 and len(values)%3 == 0 and len(values)==len(g["normals"])
                and all(math.isfinite(v) for v in values+g["normals"])
                and len(ix)%3 == 0 and ix and min(ix)>=0 and max(ix)<len(values)//3
                and 0<=g["color"]<len(layout["colors"])):
            raise ValueError("Invalid section "+g["name"])
        points = list(zip(values[::3],values[1::3],values[2::3]))
        bounds = [(min(axis),max(axis)) for axis in zip(*points)]
        for check in checks:
            eye, ray = check["eye"], check["ray"]
            if any(max(p,p+d)<low or min(p,p+d)>high for (low,high),p,d in zip(bounds,eye,ray)):
                continue
            for start in range(0,len(ix),3):
                fraction = hit_fraction(eye,ray,*(points[i] for i in ix[start:start+3]))
                if fraction is not None and fraction < check["fraction"]:
                    check.update(fraction=fraction,hit=g["name"])
        total += len(ix)//3
    for check in checks:
        if not (check["hit"] or "").startswith(check["stop"]["occluder"]):
            raise ValueError(f'Sightline {check["stop"]["id"]} hits {check["hit"]!r} first')
    return dict(meshSections=len(groups), triangles=total, materials=len(layout["colors"]), stops=len(stops),
                sightlines={c["stop"]["id"]:c["hit"] for c in checks},enginePlaytest="pending")
