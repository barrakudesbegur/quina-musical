"""Millimetres. Front looks towards negative Y. Z is the build direction."""

import itertools

import numpy as np
from manifold3d import CrossSection, Manifold, Mesh
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter
from shapely import LineString, affinity, get_parts, orient_polygons, union_all
from skimage.measure import marching_cubes

import artwork

BASE = 10.6
R = 19.2
CENTRE = 60.0
TILE = 0.9
BALL_BOTTOM = CENTRE - R - TILE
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


def nino(pose, measurements=None):
    """Swept cubic centrelines in (lateral, outward, height, radius) mm."""
    step = 0.16
    origin = (-19, -30, 3)
    x, y, z = [a.astype("f") for a in np.ogrid[-19:19:step, -30:4:step, 3:55:step]]
    d = -y

    def stroke(nodes, limb, side, toe=None):
        # Sample only a narrow band near each section. Keep the joins tangent
        # through wrists, shoulders and ankles, without a bead at each knot.
        curve = CubicSpline(np.arange(len(nodes)), nodes, bc_type="natural")
        if measurements is not None:
            # Measure the swept centreline, including the ankle-to-toe segment.
            points = curve(np.linspace(0, len(nodes) - 1, 512))[:, :3]
            if toe is not None:
                points = np.vstack([points, toe])
            length = np.linalg.norm(np.diff(points, axis=0), axis=1).sum()
            measurements.append(
                (pose, limb, "left" if side < 0 else "right", round(float(length), 2))
            )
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
        hands = [(-12.35, 10.51, 46.9), (12.29, 10.54, 46.68)]
    elif pose == "cheer":
        hip, shoulder, head, lean = 2.45, 0.35, -1.7, 0.135
        legs = [(-5.65, 17.4, 18.7, -9.6, 14.95), (7.5, 15.3, 17.5, 7.65, 14.7)]
        hands = [(11.65, 11.96, 47.18)]
    elif pose == "handstand":
        # Knees bend out toward the face, ahead of the hips and the ball.
        # The second value in each tuple is the forward reach in body space.
        hip, shoulder, head, lean = -1.32, 0.25, 0.48, 0.065
        legs = [(-5.65, 22.73, 17.55, -3.46, 16.36), (3.53, 22.37, 17.22, 5.73, 16.18)]
        hands = [(-11.38, 19.42, 45.15), (11.92, 19.28, 45.24)]
    else:
        raise ValueError(pose)

    # Body-space cross sections: height, half-width, half-depth, outward
    # centre. Smooth the waist and the flare into the neck as one profile.
    levels, widths, depths, centres = np.array(
        [
            (21.36, 2.4, 2.65, 15),
            (22.74, 5.38, 3.92, 15),
            (24.3, 5.94, 4.52, 15.2),
            (27, 5.47, 4.13, 15.45),
            (29.6, 5.88, 4.27, 15.65),
            (31.45, 5.68, 4.06, 15.95),
            (33.4, 3.59 if pose == "victory" else 3.95, 3.47, 16.35),
            (35.32, 2.87 if pose == "victory" else 3.19, 3.05, 16.8),
            (37.75, 3.14, 3.05, 17.3),
        ]
    ).T

    def profile(values, heights):
        return CubicSpline(levels, values, bc_type="natural")(
            np.clip(heights, levels[0], levels[-1])
        ).astype("f")

    cx = profile(
        [hip] * 3 + [hip * 0.64, shoulder, shoulder, shoulder, head * 0.7, head], z
    )
    cy = profile(centres, z)
    width = profile(widths, z)
    depth = profile(depths, z)
    body = (np.hypot((x - cx) / width, (d - cy) / depth) - 1) * depth
    body = np.maximum(body, np.maximum(z - levels[-1], levels[0] - z))

    # One tilted, tapered superellipsoid from chin to crown. A horizontal
    # spline closing at zero width produced flat temples and a pointed top.
    t = (z - 41.04 - lean * (x - head)) / 5.42
    lateral = (x - head) / (7.47 * (1 + 0.16 * np.tanh(t)))
    head_depth = 16.95 if pose == "handstand" else 17.62
    outward = (d - head_depth + 0.14 * t) / 5.38
    cranium = (np.sqrt(abs(lateral) ** 2.12 + outward**2 + abs(t) ** 2.19) - 1) * 5.35
    body = blend(body, cranium, 0.86 if pose == "victory" else 1.93)

    inverted = pose == "handstand"
    for side, (knee, reach, knee_z, ankle, sole) in zip((-1, 1), legs, strict=True):
        leg = stroke(
            [
                (hip + side * 2.85, 15.25, 23.96, 3.38),
                (knee, reach, knee_z, 3.03),
                (ankle, sole, 12.48, 2.78 if inverted else 2.95),
            ],
            "leg",
            side,
            (
                ankle + (0.52 if inverted else 0.7) * side,
                sole + 0.62,
                10.44 if inverted else 10.86,
            ),
        )
        if inverted:
            # Turn the soles up and round them into two distinct contacts.
            toe = (
                np.sqrt(
                    ((x - ankle - 0.52 * side) * 1.01) ** 2
                    + ((d - sole - 0.62) * 0.93) ** 2
                    + ((z - 10.44) * 0.98) ** 2
                )
                - 3.36
            )
        else:
            toe = (
                np.sqrt(
                    ((x - ankle - 0.7 * side) * 0.91) ** 2
                    + ((d - sole - 0.62) * 0.85) ** 2
                    + ((z - 10.86) * 1.24) ** 2
                )
                - 3.36
            )
        body = blend(
            body, blend(leg, toe, 1.42 if inverted else 2.1), 2.18 if inverted else 3.12
        )

    for tip, out, height in hands:
        sign = np.sign(tip)
        # One continuous limb with a soft end. The contact is made by
        # intersecting the end with the ball or the top of the record.
        arm = stroke(
            [
                (
                    shoulder + sign * 3.25,
                    15.3,
                    30.98 if pose == "victory" else 31.12,
                    3.04,
                ),
                (shoulder + sign * (8.9 if inverted else 8.12), 14.4, 34.94, 2.83),
                (
                    tip * (1.075 if inverted else 0.895),
                    16.97 if inverted else 12.98,
                    39.7,
                    2.53,
                ),
                (
                    tip * 1.065 if inverted else tip,
                    18.33 if inverted else 12.04,
                    height - 2.4,
                    2.56,
                ),
                (
                    tip + sign * 0.22,
                    out if inverted else out + 0.76,
                    height if inverted else height + 0.24,
                    2.79,
                ),
            ],
            "arm",
            sign,
        )
        joint = 2.03 if pose == "victory" else 2.95
        if inverted:
            joint = 0.1 + 2.85 * np.clip((39 - z) / 4, 0, 1)
        body = blend(body, arm, joint)

    # A shallow crease on the back of the hips, fading at both ends.
    body += 0.78 * np.exp(
        -(((x - hip) / 0.8) ** 2)
        - ((z - 23.62) / 1.88) ** 2
        - ((d - 11.35) / 2.45) ** 2
    )
    body = gaussian_filter(np.clip(body, -2.5, 2.5), 0.47 / step)
    if pose == "cheer":
        # Soften the shoulder but keep a visible crease where the wrist
        # rests against the front of the hip. The leg supports it from below.
        arm = stroke(
            [
                (shoulder - 3.1, 15.1, 31.9, 2.92),
                (-8.1, 15.3, 31.58, 2.66),
                (-11.79, 15.66, 29.04, 2.78),
                (-9.78, 16.57, 25.9, 2.53),
                (-4.68, 17.88, 24.62, 2.56),
            ],
            "arm",
            -1,
        )
        arm = gaussian_filter(np.clip(arm, -2.5, 2.5), 0.38 / step)
        body = blend(body, arm, 0.12 + 1.85 * np.clip((z - 27) / 3, 0, 1))

    figure = field_mesh(body, origin, step, 0.007)
    # Use the actual face as the floor of a constant-depth engraved ring.
    rings = []
    # Slightly unequal, off-axis loops like the paired eyes in nino-beguda.
    t = np.linspace(0, 2 * np.pi, 72, endpoint=False)
    for sign in (-1, 1):
        radius = (
            1 + 0.021 * np.sin(3 * t + 0.95 * sign) + 0.011 * np.cos(4 * t + 0.3 * sign)
        )
        x_eye = radius * np.cos(t) * (1 + 0.012 * sign)
        y_eye = radius * np.sin(t) * (1 - 0.019 * sign) - 0.042 * sign * x_eye
        outline = np.column_stack([x_eye, y_eye])
        inner = outline * 1.01 + [0.042 * sign, 0.065]
        ring = CrossSection([outline * 2.03, inner[::-1]]).extrude(9)
        u = sign * 2.30
        rings.append(
            ring.rotate((-90, 0, 0)).translate(
                (head + u, -25, 41.05 + u * lean + 0.245 * sign)
            )
        )
    figure = figure - (sum_parts(rings) - figure.translate((0, 0.63, 0)))
    if inverted:
        figure = figure.mirror((0, 0, 1)).translate((0, 0, 56.12))
    return figure.trim_by_plane((0, 0, 1), BASE - 0.12)


def ball():
    """One continuous tiled surface. Repeat six tile columns per dancer."""
    n = 504
    lon, lat = np.meshgrid(np.arange(n) * 2 * np.pi / n, np.linspace(-1.527, 1.39, 291))
    u = lon * 12 / (2 * np.pi)
    v = lat / 0.489
    # Preserve the glints in their original angular coordinates. The denser
    # grid has eighteen columns and a three-by-three opening at each mark.
    columns = lon * 18 / (2 * np.pi)
    rows = lat / 0.329
    # Below 66 degrees south, one shorter row and a single round tile close
    # the pole. Regular rows would leave slivers around it.
    rows = np.where(rows < -3.5, -3.5 + (lat + 3.5 * 0.329) / 0.2235, rows)
    # Periodic distortions keep the seam closed and let the grout lines
    # lean independently. Fade near the pole and preserve the sparkles.
    columns += 0.031 * np.sin(3 * lat + 2 * lon) + 0.019 * np.sin(7 * lat - 5 * lon)
    rows += 0.029 * np.sin(3 * lon + lat) + 0.016 * np.sin(7 * lon - 4 * lat)
    col = (columns + 3) % 6 - 3

    def smooth(t):
        t = np.clip(t, 0, 1)
        return t * t * (3 - 2 * t)

    def tile(t, ramp=0.115):
        return smooth((0.5 - np.abs(t - np.round(t)) - 0.055) / ramp)

    # Pair the columns around the pole so those tiles stay wide enough to
    # print. Every change of column count falls on a groove between rows.
    across = np.select(
        [rows < -4.5, rows < -3.5], [1, tile(columns / 2 + 0.25)], tile(columns)
    )
    # Slope the lower edge of the tiles on the way down. A steep one would
    # overhang above the groove, where there is no support.
    south = smooth((-lat - 0.1) / 0.6)
    ramp = np.where(rows < np.round(rows), 0.115 + 0.085 * south, 0.115)
    grid = across * tile(np.maximum(rows, -5), ramp)
    # Omit the middle three tiles in each of three rows. The number
    # grows from the groove floor at R, without a raised background.
    bare = (abs(col) < 1.5) & (abs(rows) < 1.5)
    # Shallower grooves soften the converging lines around the cap and the
    # ledges underneath.
    depth = TILE - 0.3 * smooth((lat - 0.35) / 0.6) - 0.35 * south
    radius = R + np.where(bare, 0, TILE - depth * (1 - grid)) * smooth(
        (1.37 - lat) / 0.23
    )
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
    from shapely import contains_xy, distance, points

    step = 0.1
    x, z, h = np.ogrid[-10:10:step, -9:9:step, -1:2.5:step]
    # Sample the original vector outline. Distances to a binary pixel mask
    # produce visible stair steps along the sloping walls of the relief.
    shape = artwork.mark(name)
    u, v = np.broadcast_arrays(x[:, :, 0], z[:, :, 0])
    signed = distance(shape.boundary, points(u, v))
    signed[contains_xy(shape, u, v)] *= -1
    field = np.maximum(
        np.maximum(h - 1.77, -0.48 - h), signed[:, :, None] + 0.74 * (h - 0.64)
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

    return field_mesh(field, (-10, -9, -1), step, 0.006, wrap)
