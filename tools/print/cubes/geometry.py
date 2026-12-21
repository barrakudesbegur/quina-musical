"""One-piece, open-bottom table markers. Coordinates in mm, exterior on Z=0."""

from collections import defaultdict
from functools import lru_cache
from pathlib import Path

import numpy as np
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont
from manifold3d import CrossSection as Section
from manifold3d import Manifold as Solid
from manifold3d import OpType

ROOT = Path(__file__).resolve().parents[3]
# Read from the front of the bed toward the back. The rear left cell stays clear.
GRID = ("1111", "2221", "3322", ".333")
SIDE = 60
HALF = SIDE / 2
SKIN = 0.8
WEB = 0.2
INK = 0.4
# A quarter circle at the neutral axis. Only hinged edges lose this much
# area. All free edges retain a 1 mm setback for the catch and clearance.
SPAN = 1.4
SETBACK = SPAN * 2 / np.pi + WEB / 2
PITCH = SIDE - 2 * SETBACK + SPAN
FREE = 1
BED_ORIGIN = np.array([18, 3.2])
DIRECTIONS = ((1, 0), (0, 1), (-1, 0), (0, -1))


def frames(number):
    """Fold 90 degrees toward the unprinted side. Each basis is right, up, inward."""
    cells = {(x, y) for y, row in enumerate(GRID) for x, ch in enumerate(row) if ch == str(number)}
    root = min(cells)
    poses = {root: np.eye(3, dtype=int)}
    queue = [root]
    for cell in queue:
        u, v, n = poses[cell]
        for dx, dy in DIRECTIONS:
            other = (cell[0] + dx, cell[1] + dy)
            if other not in cells or other in poses:
                continue
            poses[other] = np.array([dx * n if dx else u, dy * n if dy else v, -dx * u - dy * v])
            queue.append(other)
    normals = {tuple(p[2]) for p in poses.values()}
    assert len(normals) == 5
    # The inward normal of the lid points toward the missing sixth face.
    top = sum(p[2] for p in poses.values())
    assert tuple(top) in normals
    return poses, top


def seams(poses, top):
    """Pair free edges by their folded midpoint, independent of the chosen net."""
    joints = defaultdict(list)
    for cell, (u, v, n) in poses.items():
        for dx, dy in DIRECTIONS:
            direction = dx * u + dy * v
            if (cell[0] + dx, cell[1] + dy) in poses or np.array_equal(direction, top):
                continue
            joints[tuple(direction - n)].append((cell, (dx, dy)))
    assert len(joints) == 4
    # Wrap the strip first, drop the lid onto the upward forks, then snap
    # the N's last wall over the two remaining sideways forks.
    # A fork must never point out of a lid or the N's last wall.
    lid = next(c for c, p in poses.items() if np.array_equal(p[2], top))
    wings = {
        c
        for c in poses
        if abs(c[0] - lid[0]) + abs(c[1] - lid[1]) == 1
        and sum((c[0] + i, c[1] + j) in poses for i, j in DIRECTIONS) == 1
    }
    for pair in joints.values():
        a, b = pair
        if a[0] == lid or a[0] in wings:
            a, b = b, a
        yield a, b


def block(w, h, z, center=(0, 0)):
    return Solid.cube((w, h, z)).translate((center[0] - w / 2, center[1] - h / 2, 0))


def fork():
    # Coordinates relative to the outside of the receiving wall. Both
    # prongs deflect in XY. Their shoulders clear the wall by 0.35 mm.
    arm = Section(
        [[(-7.3, 1), (2.05, 1), (2.05, 1.58), (0.65, 3.05), (0.35, 3.05), (0.35, 2.4), (-7.3, 2.4)]]
    )
    return (arm + arm.mirror((0, 1))).extrude(SKIN)


def edge_part(part, direction, shift=0):
    return part.translate((HALF, shift, 0)).rotate((0, 0, 90 * DIRECTIONS.index(direction)))


def bevel():
    """Cut the inside face down at 45 degrees to the one-layer living hinge."""
    end = -SETBACK
    cutter = Section([[(end - SKIN, SKIN + WEB), (end + 0.1, WEB - 0.1), (end + 0.1, SKIN + WEB)]])
    return cutter.extrude(SIDE).transform([[1, 0, 0, 0], [0, 0, 1, -HALF], [0, 1, 0, 0]])


def hinge():
    return block(SPAN + 0.4, SIDE - 2 * SETBACK - 1, WEB)


def panel_geometry(poses, top, clipped=False):
    panels = {}
    for x, y in poses:
        right, back, left, front = [
            HALF - (SETBACK if (x + dx, y + dy) in poses else FREE) for dx, dy in DIRECTIONS
        ]
        panels[x, y] = Solid.cube((right + left, back + front, SKIN)).translate((-left, -front, 0))
        for dx, dy in DIRECTIONS:
            if (x + dx, y + dy) in poses:
                panels[x, y] -= edge_part(bevel(), (dx, dy))
    for (a, da), (b, db) in seams(poses, top):
        # Root reliefs stop short of the lettering. The two edge
        # tangents run in opposite directions once the parts meet.
        shift = 6 if da == (1, 0) else {(1, 1): -11, (3, 3): -6, (2, 3): -6}.get(a, 0)
        # Alternating fingers cover the rest of each seam. One panel
        # reaches the outer plane while its mate stops 0.2 mm short of
        # the inner plane. Leave the corner bends and the latch clear.
        for start, end in [(-26, shift - 5), (shift + 5, 26)]:
            count = round((end - start) / 5)
            pitch = (end - start) / count
            tooth = block(FREE + 0.2, pitch - 0.3, SKIN, (-(FREE + 0.2) / 2, 0))
            for i in range(count):
                center = start + (i + 0.5) * pitch
                if i % 2 == 0:
                    panels[a] += edge_part(tooth, da, center)
                else:
                    panels[b] += edge_part(tooth, db, -center)
        recess = block(8, 6.6, 2, (-3, 0)).translate((0, 0, -0.5))
        panels[a] -= edge_part(recess, da, shift)
        tongue = fork() ^ block(24, 4.8, 2) if clipped else fork()
        panels[a] += edge_part(tongue, da, shift)
        ear = block(3.2, 10, SKIN, (0, 0))
        slot = block(1.6, 5.3, 2, (-0.4, 0)).translate((0, 0, -0.5))
        # Open the centre of the edge, retaining lips over both fork arms.
        slot += block(2, 2.2, 2, (1, 0)).translate((0, 0, -0.5))
        panels[b] += edge_part(ear, db, -shift)
        panels[b] -= edge_part(slot, db, -shift)
    return panels


class Outline(BasePen):
    """Sample the two local TrueType fonts at print resolution."""

    def __init__(self):
        super().__init__(None)
        self.rings = []

    def _moveTo(self, p):
        self.rings.append([p])

    def _lineTo(self, p):
        self.rings[-1].append(p)

    def _qCurveToOne(self, p, q):
        a = np.array(self._getCurrentPoint())
        for t in np.arange(1, 9) / 8:
            self._lineTo((1 - t) ** 2 * a + 2 * t * (1 - t) * np.array(p) + t * t * np.array(q))


@lru_cache
def lettering(text, font, weight, tracking, width, height):
    path = ROOT / f"node_modules/@fontsource/{font}/files/{font}-latin-{weight}-normal.woff"
    with TTFont(path) as tt:
        glyphs = tt.getGlyphSet()
        line = Section()
        x = 0
        for char in text:
            glyph = glyphs[tt.getBestCmap()[ord(char)]]
            pen = Outline()
            glyph.draw(pen)
            line += Section.even_odd(pen.rings).translate((x, 0))
            x += glyph.width + tracking
    x0, y0, x1, y1 = line.bounds()
    return line.translate((-(x0 + x1) / 2, -(y0 + y1) / 2)).scale(
        (width / (x1 - x0), height / (y1 - y0))
    )


def label(name):
    header = lettering("TAULA", "nunito", 900, 260, 31, 4.8)
    code = lettering(name, "londrina-solid", 400, 40, 43, 36)
    return header.translate((0, 19.3)) + code.translate((0, -4.4))


def position(cell):
    number = int(GRID[cell[1]][cell[0]])
    # Separate opposing hook tips without changing the hinge pitch.
    offset = (number - 1) * np.array([-7.85, 7.85])
    return BED_ORIGIN + (np.array(cell) + 0.5) * PITCH + offset


def marker(number, name, qr):
    poses, top = frames(number)
    panels = panel_geometry(poses, top)
    base, inlays = [], []
    for cell, (u, v, n) in poses.items():
        x, y = position(cell)
        base.append(panels[cell].translate((x, y, 0)))
        if np.array_equal(n, top):
            art = qr.mirror((1, 0)) if qr is not None else None
        else:
            # From the build side we see the BACK of the lettering.
            up = (-top @ u, -top @ v)
            art = label(name).mirror((1, 0)).rotate(90 * DIRECTIONS.index((up[1], -up[0])))
        if art is not None:
            inlays.append(art.extrude(INK).translate((x, y, 0)))
        for dx, dy in DIRECTIONS[:2]:
            if (cell[0] + dx, cell[1] + dy) in poses:
                bridge = hinge()
                base.append(
                    bridge.rotate((0, 0, 90 * dy)).translate((x + PITCH / 2 * dx, y + PITCH / 2 * dy, 0))
                )
    shell = Solid.batch_boolean(base, OpType.Add)
    black = Solid.batch_boolean(inlays, OpType.Add)
    white = shell - black
    assert len(shell.decompose()) == 1
    assert abs(white.volume() + black.volume() - shell.volume()) < 0.001
    return white, black
