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
WEB = 0.4
INK = 0.4
INSET = 1
BED_ORIGIN = np.array([16, 4])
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
    for pair in joints.values():
        # Keep openings out of the QR face. On vertical seams put the hook
        # on the wall with more adjacent folds when possible.
        def priority(item):
            (x, y), _ = item
            return (
                np.array_equal(poses[x, y][2], top),
                sum((x + a, y + b) in poses for a, b in DIRECTIONS),
            )

        hook, window = sorted(pair, key=priority, reverse=True)
        yield hook, window


def block(w, h, z, center=(0, 0)):
    return Solid.cube((w, h, z)).translate((center[0] - w / 2, center[1] - h / 2, 0))


def latch():
    # Profile in distance from the fold line and height off the bed. The
    # 0.48 mm tooth engages the other skin without crossing its outer plane.
    profile = [
        (1.1, 0.6),
        (2.65, 0.6),
        (2.1, 1.35),
        (2.1, 7.4),
        (1.3, 7.4),
        (0.32, 6.25),
        (0.32, 5.85),
        (1.1, 5.05),
    ]
    return Section([profile]).extrude(7).transform([[-1, 0, 0, HALF], [0, 0, 1, -3.5], [0, 1, 0, 0]])


def edge_part(part, direction):
    return part.rotate((0, 0, 90 * DIRECTIONS.index(direction)))


def panel_geometry(poses, top):
    panels = {cell: block(SIDE - 2 * INSET, SIDE - 2 * INSET, SKIN) for cell in poses}
    for (a, da), (b, db) in seams(poses, top):
        panels[a] += edge_part(latch(), da)
        slot = block(2.6, 8, 2, (HALF - 6, 0)).translate((0, 0, -0.5))
        panels[b] -= edge_part(slot, db)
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
    return header.translate((0, 20)) + code.translate((0, -4.4))


def position(cell):
    number = int(GRID[cell[1]][cell[0]])
    # Separate opposing hook tips without changing the hinge pitch.
    offset = (number - 1) * np.array([-5, 5])
    return BED_ORIGIN + (np.array(cell) + 0.5) * SIDE + offset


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
                bridge = block(2 * INSET + 0.4, SIDE - 6, WEB)
                base.append(bridge.rotate((0, 0, 90 * dy)).translate((x + HALF * dx, y + HALF * dy, 0)))
    shell = Solid.batch_boolean(base, OpType.Add)
    black = Solid.batch_boolean(inlays, OpType.Add)
    white = shell - black
    assert len(shell.decompose()) == 1
    assert abs(white.volume() + black.volume() - shell.volume()) < 0.001
    return white, black
