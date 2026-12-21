"""Small single-material corner specimen taken from the L-shaped marker."""

import struct
import sys
from pathlib import Path

import numpy as np
from manifold3d import Manifold as Solid
from manifold3d import OpType

from geometry import PITCH, block, frames, hinge, panel_geometry


def corner():
    panels = panel_geometry(*frames(1))
    # Three faces that share a corner, two hinges, one complete working latch.
    wall = panels[2, 0].translate((-PITCH, 0, 0))
    base = panels[3, 0]
    lid = panels[3, 1].translate((0, PITCH, 0))
    band = hinge()
    net = Solid.batch_boolean(
        [
            wall,
            base,
            lid,
            band.translate((-PITCH / 2, 0, 0)),
            band.rotate((0, 0, 90)).translate((0, PITCH / 2, 0)),
        ],
        OpType.Add,
    )
    cropped = net ^ block(PITCH + 20, PITCH + 20, 2, (-PITCH / 2, PITCH / 2))
    assert len(cropped.decompose()) == 1
    return cropped


def export(path):
    part = corner()
    mesh = part.to_mesh()
    with path.open("wb") as stream:
        stream.write(struct.pack("<80sI", b"Quina 60 mm corner test", len(mesh.tri_verts)))
        for triangle in mesh.vert_properties[mesh.tri_verts]:
            a, b, c = triangle
            normal = np.cross(b - a, c - a)
            stream.write(
                struct.pack("<12fH", *(normal / np.linalg.norm(normal)), *triangle.flatten(), 0)
            )
    print(path, round(part.volume() / 1000, 2), "cm³")


if __name__ == "__main__":
    export(Path(sys.argv[1]))
