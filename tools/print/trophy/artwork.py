"""Read the same vector sources as the cards and the round indicator."""

import re
from functools import cache
from pathlib import Path
from xml.etree import ElementTree

import numpy as np
import shapely
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont
from shapely import LineString, Polygon, affinity, union_all
from svgpathtools import parse_path

ROOT = Path(__file__).resolve().parents[3]
CARDS = ROOT / "apps/cards/src/assets"


def contours(data, step):
    for subpath in parse_path(data).continuous_subpaths():
        points = []
        for segment in subpath:
            n = max(1, int(np.ceil(segment.length() / step)))
            points.extend(segment.point(i / n) for i in range(n))
        points.append(subpath.end)
        yield [(p.real, p.imag) for p in points]


def filled(data, step=0.2):
    shape = Polygon()
    for ring in contours(data, step):
        if len(ring) > 2:
            shape = shape.symmetric_difference(Polygon(ring).buffer(0))
    return shape


def fit(shape, width, height):
    x, y, X, Y = shape.bounds
    scale = min(width / (X - x), height / (Y - y))
    return affinity.scale(
        affinity.translate(shape, -(x + X) / 2, -(y + Y) / 2),
        scale,
        scale,
        origin=(0, 0),
    )


def logo():
    svg = ElementTree.parse(CARDS / "logo-transparent-negre-rotated.svg")
    paths = [filled(p.attrib["d"]) for p in svg.findall("./{*}g/{*}path")]
    art = fit(union_all(paths), 43, 43).simplify(0.026)
    # Give tiny islands inside the lettering, eyes and cup a printable connection.
    art = union_all(
        [
            Polygon(
                p.exterior, [hole for hole in p.interiors if Polygon(hole).area >= 0.15]
            )
            for p in shapely.get_parts(art)
        ]
    )
    ties = [
        shapely.shortest_line(ring, polygon.exterior).buffer(0.36)
        for polygon in shapely.get_parts(art)
        for ring in polygon.interiors
        if Polygon(ring).area < 16
    ]
    return art - union_all(ties)


@cache
def letters():
    return TTFont(CARDS / "LondrinaSolid/LondrinaSolid-Regular.ttf")


def text(value, height, tracking):
    font = letters()
    glyphs = font.getGlyphSet()
    scale = height / font["OS/2"].sCapHeight
    cursor = 0
    shapes = []
    for c in value:
        if c == " ":
            cursor += height * 0.53
            continue
        pen = SVGPathPen(glyphs)
        glyphs[font.getBestCmap()[ord(c)]].draw(pen)
        glyph = affinity.scale(
            filled(pen.getCommands(), 18), scale, scale, origin=(0, 0)
        )
        left, _, right, _ = glyph.bounds
        shapes.append(affinity.translate(glyph, cursor - left, 0))
        cursor += right - left + tracking
    return union_all(shapes)


def mark(name):
    if name.isdigit():
        return fit(text(name, 13, 1.6), 17, 13.5)
    registry = (ROOT / "packages/ui/icons/line.ts").read_text()
    key = {"Especial": "star-solid", "Desgraciat": "sad-face"}[name]
    block = registry.split(f"'{key}': [", 1)[1].split("]", 1)[0]
    paths = re.findall(r"'(M[^']+)'", block)
    if name == "Especial":
        shape = filled(paths[0])
    else:
        shape = union_all(
            [LineString(c).buffer(1.1) for p in paths for c in contours(p, 0.15)]
        )
    return fit(affinity.scale(shape, 1, -1), 15.5, 14)
