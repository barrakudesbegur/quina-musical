"""Millimetres. Front looks towards negative Y. Z is the build direction."""

import itertools

import numpy as np
from manifold3d import CrossSection, Manifold, Mesh
from shapely import Polygon, affinity, get_parts, orient_polygons, union_all
from skimage.measure import marching_cubes

import artwork

BASE = 8.2
R = 19.2
CENTRE = 57.6
ANGLES = (0, 120, 240)


def solid(shape, height):
    rings = [
        np.asarray(r.coords)[:-1]
        for p in get_parts(orient_polygons(shape))
        if p.area >= 0.1
        for r in (p.exterior, *p.interiors)
    ]
    return CrossSection(rings).extrude(height)


def lathe(profile):
    return CrossSection([profile]).revolve(240)


def base():
    blank = lathe(
        [
            (0, 0),
            (25.35, 0),
            (26, 0.65),
            (26, 7.2),
            (25.85, 7.7),
            (25.35, 8.1),
            (24.8, BASE),
            (0, BASE),
        ]
    )
    # SVG +Y points down. Viewed from underneath, +Y points down too.
    art = artwork.logo()
    stamp = sum_parts(
        [
            solid(art.buffer(-0.185 * j).simplify(0.03), 0.30 + 0.16 * j).translate(
                (0, 0, -0.1)
            )
            for j in range(6)
        ]
    )

    # Each phrase is centred under a dancer. Read clockwise around the rim.
    def engraving(label):
        phrase = artwork.text(label, 4.9, 1.35 if label == "BEGUR" else 0.78)
        centre = phrase.bounds[2] / 2
        phrase = affinity.translate(phrase, -centre, 0)
        if label == "BEGUR":
            sparkle = Polygon(
                [
                    (0, 2.1),
                    (0.62, 0.62),
                    (2.1, 0),
                    (0.62, -0.62),
                    (0, -2.1),
                    (-0.62, -0.62),
                    (-2.1, 0),
                    (-0.62, 0.62),
                ]
            )
            phrase = union_all(
                [
                    phrase,
                    affinity.translate(sparkle, -16, 2.45),
                    affinity.translate(sparkle, 16, 2.45),
                ]
            )
        return solid(phrase.simplify(0.02), 0.94).warp_batch(wrap)

    def wrap(p):
        x, y, h = p.T
        a = x / 26
        return np.column_stack(
            ((25.26 + h) * np.sin(a), -(25.26 + h) * np.cos(a), y + 1.47)
        )

    labels = ("QUINA MUSICAL", "BARRAKUDES", "BEGUR")
    cutter = sum_parts(
        [
            engraving(label).rotate((0, 0, a))
            for label, a in zip(labels, ANGLES, strict=True)
        ]
    )
    return blank - stamp - cutter


def field_mesh(values, origin, step, tolerance, warp=None):
    v, f, _, _ = marching_cubes(values, 0, spacing=(step,) * 3, allow_degenerate=False)
    v = v + origin
    if warp is not None:
        v = warp(v)
    mesh = Mesh(np.array(v, dtype="f"), np.array(f, dtype="I"))
    result = Manifold(mesh).simplify(tolerance)
    if result.volume() <= 0:
        raise ValueError(f"Bad field surface {result.status()}")
    return result


def blend(a, b, k):
    return np.minimum(a, b) - 0.25 / k * np.maximum(k - np.abs(a - b), 0) ** 2


def nino():
    """Soft union of tapered limbs. Local depth d grows towards the viewer."""
    step = 0.20
    origin = (-16, -18, 3)
    x, y, z = [a.astype("f") for a in np.ogrid[-16:16:step, -18:4:step, 3:51:step]]
    d = -y

    def stroke(nodes):
        result = np.inf
        for (u, v, w, r), (U, V, W, s) in itertools.pairwise(nodes):
            dx, dy, dz = U - u, V - v, W - w
            t = np.clip(
                ((x - u) * dx + (d - v) * dy + (z - w) * dz)
                / (dx * dx + dy * dy + dz * dz),
                0,
                1,
            )
            dist = np.sqrt(
                (x - u - t * dx) ** 2 + (d - v - t * dy) ** 2 + (z - w - t * dz) ** 2
            )
            result = blend(result, dist - r - t * (s - r), 0.55)
        return result

    body = stroke(
        [(-0.6, 7, 18, 4.35), (0.5, 6.6, 23, 3.8), (0, 6, 26, 4.4), (0.45, 6, 32, 3.1)]
    )
    for leg in [
        [(-8.8, 11.8, 8.4, 3.24), (-5.65, 10, 13, 2.85), (-1.7, 7, 18, 3.35)],
        [(7.7, 11, 8.4, 3.15), (5.5, 10, 14, 2.85), (1.2, 7, 18, 3.4)],
    ]:
        body = blend(body, stroke(leg), 2.5)
    for sign in (-1, 1):
        arm = stroke(
            [
                (sign * 2.2, 6.5, 25, 3.15),
                (sign * 7.65, 8.6, 31, 2.45),
                (sign * 11.25, 8.9, 36.7, 2.34),
                (sign * 11.56, 9.3, 41, 2.42),
                (sign * 10.65, 9.4, 45.9, 2.55),
            ]
        )
        body = blend(body, arm, 1.9)

    # Broad tilted crown narrowing to the neck, and paired uneven ring eyes.
    h = (z - 35.85 - 0.105 * x) / 6.45
    width = 6.62 + 1.1 * np.clip(h, -1, 1)
    lateral = (x - 0.45 * h) / width
    head = (np.sqrt(lateral**2 + ((d - 5.45) / 5.75) ** 2 + abs(h) ** 2.75) - 1) * 5.75
    body = blend(body, head, 2.2)
    for u, w in [(-2.01, 36.1), (1.98, 36.84)]:
        radius = np.sqrt((x - u) ** 2 + ((z - w) * 0.94) ** 2)
        groove = np.sqrt((radius - 1.48) ** 2 + ((d - 10.95) * 0.65) ** 2) - 0.67
        body = -blend(-body, groove, 0.17)
    return field_mesh(body, origin, step, 0.032).trim_by_plane((0, 0, 1), BASE - 0.12)


def ball():
    """One continuous tiled surface. Repeat five tile columns per dancer."""
    n = 450
    lon, lat = np.meshgrid(np.arange(n) * 2 * np.pi / n, np.linspace(-0.79, 1.39, 163))
    u = lon * 15 / (2 * np.pi)
    v = lat / 0.385
    # Reserve three columns by two rows for each mark.
    col = (u + 2.5) % 5 - 2.5

    def smooth(t):
        t = np.clip(t, 0, 1)
        return t * t * (3 - 2 * t)

    def tile(t):
        return smooth((0.5 - np.abs(t - np.round(t)) - 0.046) / 0.082)

    grid = tile(u) * tile(v - 0.5)
    patch = (abs(col) < 1.5) & (abs(v) < 1)
    # Round off the shoulders of the tiles near the bottom and at the cap.
    radius = R + np.where(
        patch,
        0,
        0.83 * grid * smooth((lat + 0.91) / 0.52) * smooth((1.37 - lat) / 0.23),
    )
    # Convex glints lie on top of the mirror tiles, between the numerals.
    for a, b in [(-1, 1.5), (2, 0.5)]:
        dx = abs(col - a) * 0.86
        dz = abs(v - b)
        distance = (dx**0.58 + dz**0.58) ** (1 / 0.58)
        glint = 1.89 * smooth((0.94 - distance) / 0.46)
        radius = np.maximum(radius, R + glint)
    verts = np.stack(
        [
            radius * np.cos(lat) * np.sin(lon),
            -radius * np.cos(lat) * np.cos(lon),
            CENTRE + radius * np.sin(lat),
        ],
        axis=-1,
    ).reshape(-1, 3)
    # Close both polar circles before joining the seat and fluted cap.
    i = np.arange(len(verts) - n)
    j = i // n * n + (i + 1) % n
    lo = np.arange(n)
    hi = lo + len(verts) - n
    faces = np.vstack(
        [
            np.c_[i, j, j + n],
            np.c_[i, j + n, i + n],
            np.c_[lo[1:-1], np.zeros(n - 2), lo[2:]],
            np.c_[hi[1:-1], hi[2:], np.full(n - 2, hi[0])],
        ]
    )
    globe = Manifold(Mesh(verts.astype("f"), faces.astype("I"))).simplify(0.023)
    cap = lathe(
        [
            (0, 74),
            (4.95, 74),
            (4.95, 77.1),
            (4.5, 77.6),
            (2.8, 77.6),
            (2.65, 78.35),
            (2.25, 79),
            (1.55, 79.48),
            (0.82, 79.7),
            (0, 79.73),
        ]
    )
    rib = Manifold.cylinder(2.85, 0.56, quality=16).translate((4.8, 0, 74.18))
    # Sloping seat grows out of the three heads, with no free flat ledge.
    hub = Manifold.cylinder(9.2, 2.0, 13.63, quality=150).translate((0, 0, 35))
    return (
        globe
        + hub
        + (cap + sum_parts([rib.rotate((0, 0, i * 20)) for i in range(18)])).translate(
            (0, 0, CENTRE - 56)
        )
    )


def sum_parts(parts):
    from manifold3d import OpType

    return Manifold.batch_boolean(parts, OpType.Add)


def round_mark(name):
    """Build the artwork in tangent coordinates, bevel it and wrap onto the globe."""
    from scipy.ndimage import distance_transform_edt
    from shapely import contains_xy

    step = 0.1
    x, z, h = np.ogrid[-10:10:step, -9:9:step, -1:2:step]
    mask = contains_xy(artwork.mark(name), x[:, :, 0], z[:, :, 0])
    distance = step * (distance_transform_edt(~mask) - distance_transform_edt(mask))
    field = np.maximum(
        np.maximum(h - 1.28, -0.48 - h), distance[:, :, None] + 0.75 * (h - 0.55)
    )

    def wrap(p):
        x, z, h = p.T
        a, b = x / R, z / R
        r = R + h
        return np.column_stack(
            (
                r * np.cos(b) * np.sin(a),
                -r * np.cos(b) * np.cos(a),
                CENTRE + r * np.sin(b),
            )
        )

    return field_mesh(field, (-10, -9, -1), step, 0.022, wrap)
