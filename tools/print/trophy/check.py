"""Reopen the complete set and check the upright cross sections in print order."""

import sys
from pathlib import Path

import numpy as np
import trimesh
from manifold3d import Manifold, Mesh

from make import NAMES
from sculpture import BASE


def as_solid(mesh):
    return Manifold(Mesh(mesh.vertices.astype("f"), mesh.faces.astype("I")))


def check_sculpture(out):
    """The central arch should never conceal a disconnected hand."""
    parts = out / "Parts"
    ball = as_solid(trimesh.load_mesh(parts / "Bola.stl"))
    for i in range(1, 4):
        figure = as_solid(trimesh.load_mesh(parts / f"Nino-{i}.stl"))
        contacts = (figure ^ ball).decompose()
        # The arch lands below the disco tiles, the two hands on the tiles.
        hands = [p for p in contacts if p.bounding_box()[2] > 48]
        if len(hands) != 2 or min(p.volume() for p in hands) < 1:
            raise ValueError(f"Check both arm ends on Nino-{i}")
    base = as_solid(trimesh.load_mesh(parts / "Base.stl"))
    # Allow for the sloped outer edge by sampling just the logo region.
    inside = Manifold.cylinder(0.6, 26, quality=120)
    stamp = inside - base
    if (
        stamp.is_empty()
        or abs(stamp.slice(0.1).area() - stamp.slice(0.48).area()) > 0.01
    ):
        raise ValueError("Check the straight walls of the logo engraving")


def check(out, name):
    group = f"Quina-{name}"
    scene = trimesh.load_scene(out / "Edit" / f"{group}.3mf")
    expected = {"Bola", "Base", "Nino-1", "Nino-2", "Nino-3", f"Marca-{name}"}
    if set(scene.geometry) != expected:
        raise ValueError(f"{group} has missing or unexpected parts")
    for key, part in scene.geometry.items():
        source = trimesh.load_mesh(out / "Parts" / f"{key}.stl")
        if not (
            part.is_volume
            and source.is_volume
            and np.allclose(part.bounds, source.bounds)
        ):
            raise ValueError(f"{group} has a damaged or displaced {key}")
    if not np.isclose(scene.geometry["Base"].bounds[1, 2], BASE):
        raise ValueError("Check the colour change height")

    obj = trimesh.load_mesh(out / "Print" / f"{group}.stl")
    if not (
        obj.is_volume and obj.body_count == 1 and np.allclose(obj.bounds, scene.bounds)
    ):
        raise ValueError(f"Check the assembled mesh for {group}")

    # An island is a whole connected region that starts in mid-air. This
    # complements the slicer's overhang checks but cannot predict sagging.
    model = as_solid(obj)
    previous = model.slice(0.1)
    for z in np.arange(0.28, obj.bounds[1, 2], 0.16):
        section = model.slice(z)
        for region in section.decompose():
            if (region ^ previous).is_empty():
                raise ValueError(f"{group} has a floating region at {z:.2f} mm")
        previous = section
    print(f"{group} OK")


if __name__ == "__main__":
    output = Path(sys.argv[1])
    check_sculpture(output)
    for name in NAMES:
        check(output, name)
