"""Reopen the complete set and check the upright cross sections in print order."""

import sys
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import trimesh
from lxml import etree
from manifold3d import Manifold, Mesh

import support
from make import NAMES
from sculpture import ANGLES, BALL_BOTTOM, BASE, CENTRE, R


def as_solid(mesh):
    return Manifold(Mesh(mesh.vertices.astype("f"), mesh.faces.astype("I")))


def check_sculpture(out):
    """Verify the three palms and two raised feet independently of the base."""
    parts = out / "Parts"
    ball = as_solid(trimesh.load_mesh(parts / "Bola.stl"))
    # The entire mark must start at the radius of the recessed grout.
    for angle in ANGLES:
        local = ball.rotate((0, 0, -angle))
        centre = np.array([0, 0, CENTRE])
        for x in (-6, 0, 6):
            for z in (-5, 0, 5):
                hits = local.ray_cast(centre, centre + [x, -22, z])
                if (
                    not hits
                    or abs(np.linalg.norm(hits[0].position - centre) - R) > 0.09
                ):
                    raise ValueError(
                        f"Raised backing behind the mark at {angle} degrees"
                    )

    for i, expected in enumerate((2, 1, 2), start=1):
        figure = as_solid(trimesh.load_mesh(parts / f"Nino-{i}.stl"))
        # Two feet or the inverted figure's two hands and crown.
        if len(figure.slice(BASE + 0.05).decompose()) != (3 if i == 3 else 2):
            raise ValueError(f"Check the stance on Nino-{i}")
        local = figure.rotate((0, 0, -ANGLES[i - 1]))
        if i == 2:
            # One loop above the hand and a single, supported wrist/hip section.
            if figure.genus() != 1 or len(local.slice(24.6).decompose()) != 1:
                raise ValueError("Check the opening and hand contact on the hip")
            sections = sorted(p.bounds() for p in local.slice(28).decompose())
            if len(sections) != 2 or not 3 < sections[1][0] - sections[0][2] < 5.5:
                raise ValueError("Check the elbow clearance")
        if i == 3:
            # Both knees should project forward of the hips and the ball.
            knees = local.slice(38.5).decompose()
            if len(knees) != 2 or any(k.bounds()[1] > -24 for k in knees):
                raise ValueError("Check the forward knee bend")
        contacts = (figure ^ ball).decompose()
        if len(contacts) != expected or any(
            p.volume() < 1 or p.bounding_box()[2] < 45 for p in contacts
        ):
            raise ValueError(f"Check the grip on Nino-{i}")
    base = as_solid(trimesh.load_mesh(parts / "Base.stl"))
    # Allow for the sloped outer edge by sampling just the logo region.
    inside = Manifold.cylinder(0.6, 26, quality=120)
    stamp = inside - base
    if (
        stamp.is_empty()
        or abs(stamp.slice(0.1).area() - stamp.slice(0.48).area()) > 0.01
    ):
        raise ValueError("Check the straight walls of the logo engraving")


def check_paint(path, stl):
    # Read the stored face assignments, including both slicer dialects.
    with ZipFile(path) as archive:
        root = etree.fromstring(archive.read("3D/3dmodel.model"))
    faces = root.findall(".//{*}triangle")
    if len(faces) != len(stl.faces):
        raise ValueError(f"Unexpected print mesh in {path}")
    expected = set(np.flatnonzero(support.underside(stl.triangles_center)))
    for attr in (support.TRIANGLE, "paint_supports"):
        painted = {i for i, f in enumerate(faces) if f.get(attr) == "4"}
        if not painted or painted != expected:
            raise ValueError(f"Check the support paint in {path}")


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

    check_paint(out / "Print" / f"{group}.3mf", obj)
    # Only the bottom of the ball may start above the bed. The slicer must
    # supply a removable tree under this region, even though the final mesh
    # is one solid. No other isolated first layers are expected.
    starts = 0
    model = as_solid(obj)
    previous = model.slice(0.1)
    for z in np.arange(0.28, obj.bounds[1, 2], 0.16):
        section = model.slice(z)
        for region in section.decompose():
            if (region ^ previous).is_empty():
                starts += 1
                if not (
                    BALL_BOTTOM <= z < BALL_BOTTOM + 0.16
                    and all(
                        np.linalg.norm(points, axis=1).max() < support.PAINT_RADIUS
                        for points in region.to_polygons()
                    )
                ):
                    raise ValueError(f"{group} has a floating region at {z:.2f} mm")
        previous = section
    if starts != 1:
        raise ValueError(f"Check the underside of {group}")
    print(f"{group} OK")


if __name__ == "__main__":
    output = Path(sys.argv[1])
    check_sculpture(output)
    for name in NAMES:
        check(output, name)
