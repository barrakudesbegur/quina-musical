"""Millimetres. Front looks towards negative Y. Z is the build direction."""

import itertools

import numpy as np
from manifold3d import CrossSection, Manifold, Mesh
from scipy.interpolate import CubicSpline
from shapely import LineString, affinity, get_parts, orient_polygons, union_all
from skimage.measure import marching_cubes

import artwork

BASE = 10.6
R = 19.2
CENTRE = 61.2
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


def nino():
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

    body = stroke(
        [
            (-0.35, 14.7, 25.75, 5.25),
            (0.20, 15.7, 29.2, 4.7),
            (0.35, 16.05, 31.7, 4.17),
            (0.20, 16.6, 34.6, 2.92),
            (0.08, 16.9, 37.4, 3.09),
        ]
    )
    for side in (-1, 1):
        leg = stroke(
            [
                (side * 2.35, 14.8, 25.55, 3.86),
                (side * 5.28, 16.5, 22.7, 3.72),
                (side * 7.37, 18.65, 19.68, 3.49),
                (side * 8.45, 17.1, 16.35, 3.15),
                (side * 9.52, 16.35, 13.3, 3.22),
            ]
        )
        toe = (
            np.sqrt(
                ((x - side * 10.54) * 0.90) ** 2
                + ((d - 17.4) * 0.83) ** 2
                + ((z - 10.56) * 1.34) ** 2
            )
            - 3.73
        )
        body = blend(body, blend(leg, toe, 1.8), 3.4)
        arm = stroke(
            [
                (side * 2.55, 14.95, 28.8, 2.98),
                (side * 7.92, 13.1, 33.85, 2.68),
                (side * 10.42, 12.85, 40.6, 2.76),
                (side * 12.14, 13.05, 46.6, 2.85),
                (side * 12.83, 13.72, 50.9, 2.8),
            ]
        )
        body = blend(body, arm, 1.95)

    # The backs grow together into a three-way arch under the ornament.
    arch = stroke(
        [
            (0, 14.4, 26.8, 3.85),
            (0, 10.6, 31.7, 3.55),
            (0, 6.1, 37.5, 3.9),
            (0, 3.4, 42, 4.8),
        ]
    )
    body = blend(body, arch, 2.7)

    # A wide, soft triangular head with a shallow domed crown and a narrow chin.
    h = (z - 41.66 - 0.032 * x) / 5.78
    width = 7.45 + 1.54 * np.clip(h, -1, 1)
    lateral = (x - 0.31 * h) / width
    head = (
        np.sqrt(
            abs(lateral) ** 2.32 + ((d - 17.1 + 0.55 * h) / 5.84) ** 2 + abs(h) ** 2.55
        )
        - 1
    ) * 6.25
    body = blend(body, head, 0.89)
    for u, w in [(-2.17, 41.38), (2.17, 41.68)]:
        radius = np.sqrt((x - u) ** 2 + ((z - w) * 0.99) ** 2)
        groove = (
            np.sqrt((radius - 1.59) ** 2 + ((d - 22.51 + 0.55 * h) * 0.52) ** 2) - 0.70
        )
        body = -blend(-body, groove, 0.24)
    return field_mesh(body, origin, step, 0.013).trim_by_plane((0, 0, 1), BASE - 0.12)


def ball():
    """One continuous tiled surface. Repeat four tile columns per dancer."""
    n = 504
    lon, lat = np.meshgrid(np.arange(n) * 2 * np.pi / n, np.linspace(-0.79, 1.39, 163))
    u = lon * 12 / (2 * np.pi)
    v = lat / 0.489
    # Reserve two columns by two rows for each mark.
    col = (u + 2) % 4 - 2

    def smooth(t):
        t = np.clip(t, 0, 1)
        return t * t * (3 - 2 * t)

    def tile(t):
        return smooth((0.5 - np.abs(t - np.round(t)) - 0.046) / 0.082)

    grid = tile(u - 0.5) * tile(v - 0.5)
    patch = (abs(col) < 1) & (abs(v) < 1)
    # Round off the shoulders of the tiles near the bottom and at the cap.
    radius = R + np.where(
        patch,
        0,
        0.9 * grid * smooth((lat + 0.91) / 0.52) * smooth((1.37 - lat) / 0.23),
    )
    # Round the four corners of each raised number field in angular space.
    qx = abs(col) - 0.78
    qy = abs(v) - 0.80
    edge = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(
        np.maximum(qx, qy), 0
    )
    radius += 0.52 * smooth((0.18 - edge) / 0.105)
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
    # The three arches meet below the ball and support its tapered underside.
    hub = lathe([(0, 41.25), (5.2, 41.25), (13.84, 47.68), (0, 47.68)])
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
        np.maximum(h - 1.72, -0.48 - h), distance[:, :, None] + 0.74 * (h - 1.04)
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
