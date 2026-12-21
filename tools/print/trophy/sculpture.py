"""Millimetres. Front looks towards negative Y. Z is the build direction."""

import itertools

import numpy as np
from manifold3d import CrossSection, Manifold, Mesh
from scipy.interpolate import CubicSpline, PchipInterpolator
from shapely import LineString, affinity, get_parts, orient_polygons, union_all
from skimage.measure import marching_cubes

import artwork

BASE = 10.6
R = 19.2
CENTRE = 60.0
BALL_BOTTOM = CENTRE - R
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
    # A record on a stepped turntable. The concentric runout grooves stay
    # outside the feet, so the entire record finishes in the base colour.
    profile = [
        (0, 0),
        (28.4, 0),
        (29, 0.6),
        (29, 1.3),
        (28.7, 1.65),
        (27.5, 2.1),
        (27.5, 8.94),
        (28.05, 9.52),
        (28.05, 9.92),
        (27.72, 10.31),
        (27, BASE),
    ]
    for r in (26.46, 25.35):
        profile.extend(
            [
                (r + 0.38, BASE),
                (r + 0.17, BASE - 0.32),
                (r - 0.17, BASE - 0.32),
                (r - 0.38, BASE),
            ]
        )
    blank = lathe(profile + [(0, BASE)])
    stamp = solid(artwork.logo(), 0.62).translate((0, 0, -0.1))

    def wrap(p):
        x, y, h = p.T
        y = np.where(y < 3.51, 3.51 + (y - 3.51) * 0.65, y)
        a = x / 27.5
        return np.column_stack(((26.96 + h) * np.sin(a), -(26.96 + h) * np.cos(a), y))

    labels = ("QUINA MUSICAL", "BARRAKUDES", "BEGUR")
    cuts = []
    for label, angle in zip(labels, ANGLES, strict=True):
        phrase = artwork.text(label, 4.55, 1.22)
        phrase = affinity.scale(phrase, 0.81, 1, origin=(0, 0))
        centre = phrase.bounds[2] / 2
        # The Q drops below the baseline. Allow room above the lower lip.
        baseline = 3.62
        art = [affinity.translate(phrase, -centre, baseline)]
        # Vary the equaliser between words, leaving space for the seam.
        extent = np.pi * 27.5 / 3
        for sign in (-1, 1):
            for i, height in enumerate(
                (1.7, 3.8, 2.7, 4.5, 2.25, 3.1, 1.5, 2.95, 4, 1.7)
            ):
                x = extent - 1.08 - 1.81 * i
                if x < centre + 1.57:
                    break
                bar = LineString(
                    [
                        (sign * x, 5.55 - height / 2 + 0.5),
                        (sign * x, 5.55 + height / 2 - 0.5),
                    ]
                )
                art.append(bar.buffer(0.5))
        flat = union_all(art).simplify(0.012)
        cuts.append(solid(flat, 0.82).warp_batch(wrap).rotate((0, 0, angle)))
    return blank - stamp - sum_parts(cuts)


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


def nino(pose):
    """Swept cubic centrelines in (lateral, outward, height, radius) mm."""
    step = 0.19
    origin = (-19, -27, 6)
    x, y, z = [a.astype("f") for a in np.ogrid[-19:19:step, -27:4:step, 6:55:step]]
    d = -y

    def stroke(nodes):
        # Sample only a narrow band near each section. Keep the joins tangent
        # through wrists, shoulders and ankles, without a bead at each knot.
        curve = CubicSpline(np.arange(len(nodes)), nodes, bc_type="natural")
        samples = curve(np.linspace(0, len(nodes) - 1, 12 * (len(nodes) - 1) + 1))
        field = np.full((x.size, y.size, z.size), 50, dtype="f")
        for (u, v, w, r), (U, V, W, s) in itertools.pairwise(samples):
            margin = max(r, s) + 3.6
            spans = [
                slice(
                    max(0, int((a - margin - start) / step)),
                    int((a + margin - start) / step) + 1,
                )
                for a, start in zip((u, -v, w), origin, strict=True)
            ]
            X, Y, Z = x[spans[0]] - u, d[:, spans[1]] - v, z[:, :, spans[2]] - w
            dx, dy, dz = U - u, V - v, W - w
            t = np.clip(
                (X * dx + Y * dy + Z * dz) / (dx * dx + dy * dy + dz * dz), 0, 1
            )
            dist = (
                np.sqrt((X - t * dx) ** 2 + (Y - t * dy) ** 2 + (Z - t * dz) ** 2)
                - r
                - t * (s - r)
            )
            target = field[tuple(spans)]
            np.minimum(target, dist, out=target)
        return field

    # Each figure has an independent line of action, from planted feet to
    # tilted head. Left/right are local to the outward-facing figure.
    if pose == "victory":
        hip, shoulder, head, lean = 0.82, 0.05, 0, 0.036
        # The front foot points out, the other leg carries the weight.
        legs = [(-6.04, 15.25, 18.45, -10.75, 15.7), (5.65, 15.37, 18.55, 7.32, 15.8)]
        hands = [(-12.78, 11.34, 47.95), (12.65, 11.4, 47.68)]
    elif pose == "cheer":
        hip, shoulder, head, lean = 2.45, 0.35, -1.7, 0.135
        legs = [(-5.65, 17.4, 18.7, -9.6, 14.95), (7.5, 15.3, 17.5, 7.65, 14.7)]
        hands = [(11.8, 12.9, 48.25)]
    elif pose == "lunge":
        hip, shoulder, head, lean = -2.65, -0.55, -0.28, -0.092
        legs = [(-10.25, 17.95, 19.5, -8.65, 14.75), (5.5, 15.45, 18.6, 11.4, 14.9)]
        hands = [(-12.45, 12.36, 48.15), (12.57, 11.6, 47.92)]
    else:
        raise ValueError(pose)

    # Model the characteristic silhouette directly in horizontal sections.
    # Shared control points maintain the pinched neck and asymmetric crown.
    levels = [
        21.36,
        22.74,
        24,
        26.8,
        29,
        31.7,
        33.6,
        35.6,
        37.25,
        39.6,
        42,
        44.1,
        45.65,
        46.18,
    ]
    widths = [
        2.4,
        5.55,
        6.12,
        5.27,
        5.79,
        6.14,
        4.27,
        3.05,
        4.27,
        7,
        7.52,
        6.85,
        4.1,
        0.01,
    ]
    depths = [
        2.65,
        3.95,
        4.55,
        4.08,
        4.25,
        4.35,
        3.41,
        2.95,
        3.95,
        5.16,
        5.27,
        4.58,
        2.52,
        0.01,
    ]

    def profile(values, heights):
        return PchipInterpolator(levels, values)(
            np.clip(heights, levels[0], levels[-1])
        ).astype("f")

    cx = profile(
        [hip] * 3 + [hip * 0.62, shoulder, shoulder, shoulder, head * 0.7] + [head] * 6,
        z,
    )
    cy = profile(
        [
            15,
            15,
            15.2,
            15.4,
            15.6,
            15.7,
            16.3,
            16.65,
            17.25,
            17.65,
            17.72,
            17.6,
            17.3,
            17.15,
        ],
        z,
    )
    h = z - lean * (x - head) * np.clip((z - 35) / 4, 0, 1)
    width = profile(widths, h)
    depth = profile(depths, h)
    # Elliptical sections with a slight squaring towards the top.
    power = 2 + 0.35 * np.clip((z - 35) / 5, 0, 1)
    body = (
        (
            (abs((x - cx) / width) ** power + abs((d - cy) / depth) ** power)
            ** (1 / power)
        )
        - 1
    ) * depth
    body = np.maximum(body, np.maximum(h - levels[-1], levels[0] - h))

    for side, (knee, reach, knee_z, ankle, sole) in zip((-1, 1), legs, strict=True):
        leg = stroke(
            [
                (hip + side * 2.85, 15.25, 23.96, 3.36),
                (knee, reach, knee_z, 3.12),
                (ankle, sole, 12.58, 2.91),
            ]
        )
        # Softly flattened, turned-out ends, continuous with the shins.
        toe = (
            np.sqrt(
                ((x - ankle - 0.7 * side) * 0.91) ** 2
                + ((d - sole - 0.62) * 0.85) ** 2
                + ((z - 10.86) * 1.24) ** 2
            )
            - 3.36
        )
        body = blend(body, blend(leg, toe, 2.1), 2.74)

    for tip, out, height in hands:
        sign = np.sign(tip)
        arm = stroke(
            [
                (shoulder + sign * 3.25, 15.3, 31.12, 3.07),
                (shoulder + sign * 7.98, 14.45, 34.8, 2.81),
                (tip * 0.907, 13.8, 39.78, 2.51),
                (tip * 1.04, 13.04, height - 2.48, 2.18),
            ]
        )
        # Flatten the palm against the lower hemisphere. Its broad face
        # follows the globe, and the fingers are one swept, tapered end.
        u = (x - tip) * sign
        v = d - out
        w = z - height
        radial = 0.70 * u + 0.71 * v
        across = 0.71 * u - 0.70 * v
        palm = (
            np.sqrt(
                ((radial * 0.77 - w * 0.64) / 2.07) ** 2
                + abs((w * 0.77 + radial * 0.64) / 3.18) ** 2.64
                + abs(across / 2.73) ** 2.65
            )
            - 1
        ) * 2.25
        body = blend(body, blend(arm, palm, 2.18), 2.7)

    if pose == "cheer":
        # The free arm echoes the low bent arm of nino-beguda.
        arm = stroke(
            [
                (shoulder - 3.1, 15.1, 31.4, 3.1),
                (-8.55, 15.4, 29.32, 2.74),
                (-11.16, 15.68, 27.34, 2.49),
                (-8.9, 16.15, 26.35, 2.24),
                (-3.73, 16.32, 25.09, 2.33),
            ]
        )
        body = blend(body, arm, 2.4)

    for u, w in [(-2.2, 40.86), (2.2, 41.28)]:
        radius = np.hypot(x - head - u, (h - w) * 0.985)
        groove = np.hypot(radius - 1.6, (d - 22.6) * 0.51) - 0.72
        body = -blend(-body, groove, 0.22)
    return field_mesh(body, origin, step, 0.013).trim_by_plane((0, 0, 1), BASE - 0.12)


def ball():
    """One continuous tiled surface. Repeat six tile columns per dancer."""
    n = 504
    lon, lat = np.meshgrid(np.arange(n) * 2 * np.pi / n, np.linspace(-1.527, 1.39, 231))
    u = lon * 12 / (2 * np.pi)
    v = lat / 0.489
    # Preserve the glints in their original angular coordinates. The denser
    # grid has eighteen columns and a three-by-three opening at each mark.
    columns = lon * 18 / (2 * np.pi)
    rows = lat / 0.329
    col = (columns + 3) % 6 - 3

    def smooth(t):
        t = np.clip(t, 0, 1)
        return t * t * (3 - 2 * t)

    def tile(t):
        return smooth((0.5 - np.abs(t - np.round(t)) - 0.055) / 0.115)

    # Incise only the joints. A number sits on the same sphere as the
    # surrounding mirrors, with no lip or separate plaque behind it.
    grid = tile(columns) * tile(rows)
    clear = smooth((1.74 - (abs(col) ** 3 + abs(rows) ** 3) ** (1 / 3)) / 0.34)
    depth = 0.9 * smooth((lat + 1.04) / 0.94)
    radius = R + (0.9 - depth * (1 - np.maximum(grid, clear))) * smooth(
        (lat + 1.23) / 0.33
    ) * smooth((1.37 - lat) / 0.23)
    # Convex glints lie on top of the mirror tiles, between the numerals.
    for a, b, size, tilt in [
        (-0.61, 1.39, 0.9, -0.15),
        (1.52, 0.17, 0.55, 0.21),
        (4.69, 1.44, 0.78, 0.28),
        (6.27, -0.26, 0.73, -0.24),
        (7.51, 1.44, 0.78, 0.05),
        (9.46, 0.63, 0.94, -0.1),
    ]:
        dx = ((u - a + 6) % 12 - 6) * np.cos(b * 0.489)
        dz = v - b
        X = dx * np.cos(tilt) + dz * np.sin(tilt)
        Z = dz * np.cos(tilt) - dx * np.sin(tilt)
        distance = (np.hypot(X, 0.007) ** 0.57 + np.hypot(Z, 0.007) ** 0.57) ** (
            1 / 0.57
        )
        glint = 1.98 * smooth((0.76 - distance / size) / 0.37)
        radius = np.maximum(radius, R + glint)
    verts = np.stack(
        [
            radius * np.cos(lat) * np.sin(lon),
            -radius * np.cos(lat) * np.cos(lon),
            CENTRE + radius * np.sin(lat),
        ],
        axis=-1,
    ).reshape(-1, 3)
    # Close both polar circles before joining the fluted cap.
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
    return globe + (
        cap + sum_parts([rib.rotate((0, 0, i * 20)) for i in range(18)])
    ).translate((0, 0, CENTRE - 56))


def sum_parts(parts):
    from manifold3d import OpType

    return Manifold.batch_boolean(parts, OpType.Add)


def round_mark(name):
    """Build the artwork in tangent coordinates, bevel it and wrap onto the globe."""
    from scipy.ndimage import distance_transform_edt
    from shapely import contains_xy

    step = 0.1
    x, z, h = np.ogrid[-10:10:step, -9:9:step, -1:2.5:step]
    mask = contains_xy(artwork.mark(name), x[:, :, 0], z[:, :, 0])
    distance = step * (distance_transform_edt(~mask) - distance_transform_edt(mask))
    field = np.maximum(
        np.maximum(h - 2.18, -0.48 - h), distance[:, :, None] + 0.74 * (h - 1.49)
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
