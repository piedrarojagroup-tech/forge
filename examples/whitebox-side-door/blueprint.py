"""Shared dimensions and mesh recipes for the side-door example."""

def box(x, y, z, width, depth, height, mat):
    """Return a cuboid using center XY and base Z in meters."""
    w, d = width / 2, depth / 2
    base = [(x-w, y-d), (x+w, y-d), (x+w, y+d), (x-w, y+d)]
    vertices = [(px, py, level) for level in (z, z + height) for px, py in base]
    return vertices, mat


def roof(width, depth, base):
    """Make a few large roof planes with a flared silhouette."""
    parts = []
    for side in (-1, 1):
        # Each strip tapers toward the ridge and rises gently at its outer edge.
        profiles = [(0, .55, width / 2 - .12), (.65, .10, width / 2),
                    (1, .15, width / 2 + .15)]
        for (a, az, aw), (b, bz, bw) in zip(profiles, profiles[1:]):
            ay, by = sorted([side * a * depth / 2, side * b * depth / 2])
            if side < 0:
                az, bz, aw, bw = bz, az, bw, aw
            outline = [(-aw, ay, base+az), (aw, ay, base+az),
                       (bw, by, base+bz), (-bw, by, base+bz)]
            parts.append(([(x, y, z - .13) for x, y, z in outline] + outline, 3))
    parts.append(box(0, 0, base+.55, width, .19, .15, 4))
    return parts


def doorway(width, post_height, tall):
    parts = []
    for x in (-width / 2, width / 2):
        parts.extend([box(x, 0, 0, .62, .72, .28, 1),
                      box(x, 0, .28, .39, .47, post_height, 2),
                      box(x, 0, post_height+.2, .74, .67, .20, 2)])
        if tall:
            parts.append(box(x, 0, post_height+.36, .48, .55, .32, 2))
    parts.extend([box(0, 0, post_height+.36, width+.9, .54, .21, 2),
                  box(0, 0, post_height+.55, width+1.08, .76, .17, 1)])
    return parts + roof(width+1.23, 1.75 if tall else 1.35, post_height+.7)


def wall(damaged=False):
    parts = [box(0, 0, 0, 2.95, .73, .18, 1)]
    for row in range(4):
        layer = [(i * .94, .91) for i in (-1, 0, 1)]
        if row % 2:
            layer = [(-1.17, .44), (-.47, .91), (.47, .91), (1.17, .44)]
        if damaged:
            layer = layer[:max(1, 4 - row)]
        for x, width in layer:
            parts.append(box(x, 0, .18 + row * .36, width, .53, .34, (row + int(x > 0)) % 2))
    if not damaged:
        parts.extend(roof(2.96, .89, 1.68))
    return parts


def footstep_parts():
    parts = []
    for index, y in enumerate((-2.18, -1.65, -1.10, -.53, .06, .69, 1.25)):
        x = (-.16 if index % 2 else .16) + max(0, y) * .15
        parts.extend([box(x, y-.09, .014, .13, .14, .016, 7),
                      box(x, y+.07, .014, .18, .19, .016, 7)])
    return parts


PALETTE = [
        ('Limestone', (.54, .51, .45)), ('Cut stone', (.37, .38, .35)),
        ('Weathered timber', (.23, .16, .12)), ('Roof clay', (.22, .26, .25)),
        ('Roof ribs', (.33, .37, .33)), ('Plaster', (.74, .72, .67)),
        ('Ground', (.43, .40, .34)), ('Fresh mud', (.19, .075, .029)),
        ('Exposed route', (.77, .31, .08)), ('Side route', (.05, .55, .45)),
        ('Squad', (.17, .28, .43)), ('Backdrop', (.12, .14, .15)),
]

MODULES = {
    'Main gate': doorway(2.45, 2.4, True),
    'Side gate': doorway(1.40, 1.85, False),
    'Courtyard wall': wall(),
    'Ruined wall': wall(damaged=True),
    'Stone stairs': [box(0, i * .39, 0, 1.7, .40, (i+1) * .20, 1) for i in range(4)],
    'Low stone cover': [box(0, 0, 0, 1.3, .65, .55, 0), box(0, 0, .55, 1.37, .69, .11, 1)],
}

PLACEMENTS = [
    ('Main gate', 'Main gate', (0, 0, 0), 0),
    ('Side gate', 'Side gate', (5.2, 0, 0), 0),
    ('Courtyard wall', 'Front wall west', (-3.1, 0, 0), 0),
    ('Courtyard wall', 'Front wall center', (2.84, 0, 0), 0),
    ('Courtyard wall', 'Rear wall east', (4.9, 5.0, 0), 0),
    ('Courtyard wall', 'Rear wall center', (1.93, 5.0, 0), 0),
    ('Ruined wall', 'Rear wall west', (-1.04, 5.0, 0), 0),
    ('Ruined wall', 'Left boundary north', (-4.55, 3.38, 0), 90),
    ('Ruined wall', 'Left boundary south', (-4.55, .44, 0), 90),
    ('Stone stairs', 'Stairs to north terrace', (-2.8, 2.25, 0), 0),
    ('Low stone cover', 'Approach cover', (2.0, -3.14, 0), 8),
    ('Low stone cover', 'Courtyard cover', (4.0, 2.38, 0), 90),
]

WIDE_CAMERA = ((10.4, -16, 20), (.65, -.05, .1), 20.1)
CLUE_CAMERA = ((5.22, -3.68, 1.55), (5.2, -.10, .10), None)
KIT_CAMERA = ((7, -13, 13), (0, 0, .95), 17.5)
DIRECT_PATH = [(0, -4.65), (0, -.48), (0, 1.7), (1.2, 2.65)]
SIDE_PATH = [(.8, -4.68), (3.85, -4.68), (5.60, -3.13), (5.31, -.76), (5.31, 1.75), (5.21, 2.68)]
SQUAD = [(-.60, -4.85), (0, -5.65), (.64, -4.97)]


def blockout(asset):
    if asset.endswith('gate'):
        width = 2.45 if asset == 'Main gate' else 1.4
        parts = [box(x, 0, 0, .44, .60, 2.4, 5) for x in (-width/2, width/2)]
        parts.append(box(0, 0, 2.4, width+.44, .60, .35, 5))
    elif asset in ('Stone stairs', 'Low stone cover'):
        parts = [(vertices, 5) for vertices, _ in MODULES[asset]]
    else:
        parts = [box(0, 0, 0, 2.95, .60, 1.25, 5)]
    return parts
