"""Reopen the complete set and check the upright cross sections in print order."""

import json
import sys
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import trimesh
from lxml import etree
from manifold3d import Manifold, Mesh
from shapely import polygons, union_all

import plate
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
        if i == 3:
            contact = local.slice(BASE + 0.05).decompose()
            left, crown, right = sorted(p.bounds() for p in contact)
            if (
                figure.genus() != 0
                or max((p[1] + p[3]) / 2 for p in (left, right))
                > (crown[1] + crown[3]) / 2 - 1
            ):
                raise ValueError("Check the handstand clearance or palm placement")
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


def check_project(path, stl):
    # Check the model actually written to the project, including the split.
    volumes = trimesh.load_scene(path).geometry
    base, upper = volumes["Base"], volumes["Trofeu"]
    if not all(m.is_volume and m.body_count == 1 for m in (base, upper)):
        raise ValueError(f"Check print solids in {path}")
    if not np.allclose(
        [base.bounds[1, 2], upper.bounds[0, 2]], BASE, rtol=0, atol=0.0001
    ):
        raise ValueError(f"Check colour boundary in {path}")
    # Four standing feet, two inverted hands and one crown. A sliver from
    # the platter creates extra islands or upward-facing triangles here.
    contact = (np.abs(upper.triangles[:, :, 2] - BASE) < 0.0001).all(axis=1)
    caps = union_all(polygons(upper.triangles[contact, :, :2]))
    if len(getattr(caps, "geoms", ())) != 7 or np.any(
        upper.face_normals[contact, 2] > -0.999
    ):
        raise ValueError(f"Stray faces at the colour change in {path}")
    if abs(base.volume + upper.volume - stl.volume) > 1:
        raise ValueError(f"Volume mismatch in {path}")
    with ZipFile(path) as archive:
        root = etree.fromstring(archive.read("3D/3dmodel.model"))
        obj = etree.fromstring(archive.read("Metadata/model_settings.config")).find(
            "object"
        )
        settings = json.loads(archive.read("Metadata/project_settings.config"))

    def meta(node):
        return {tag.get("key"): tag.get("value") for tag in node.findall("metadata")}

    if (
        not support.SETTINGS.items() <= meta(obj).items()
        or not support.SETTINGS.items() <= settings.items()
    ):
        raise ValueError(f"Check process settings in {path}")
    if settings["filament_colour"] != [part[1] for part in support.PARTS]:
        raise ValueError(f"Check filament colours in {path}")
    if root.find(".//{*}item").get("objectid") != obj.get("id"):
        raise ValueError(f"Check project placement in {path}")
    if len(obj.findall("part")) != 2:
        raise ValueError(f"Expected two print parts in {path}")
    for i, part in enumerate(obj.findall("part"), 1):
        if meta(part)["extruder"] != str(i) or meta(part)["ironing_type"] != (
            "top" if i == 1 else "no ironing"
        ):
            raise ValueError(f"Check part assignment in {path}")
    base_xml, top_xml = root.findall(".//{*}mesh")
    faces = top_xml.findall(".//{*}triangle")
    expected = set(np.flatnonzero(support.underside(upper.triangles_center)))
    for attr in (support.TRIANGLE, "paint_supports"):
        painted = {i for i, f in enumerate(faces) if f.get(attr) == "4"}
        if (
            not painted
            or painted != expected
            or any(f.get(attr) for f in base_xml.findall(".//{*}triangle"))
        ):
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

    check_project(out / "Print" / f"{group}.3mf", obj)
    # Only the bottom of the ball may start above the bed. The slicer must
    # supply a removable tree under this region, even though the final mesh
    # is one solid. No other isolated first layers are expected.
    starts = 0
    model = as_solid(obj)
    previous = model.slice(0.1)
    step = float(support.SETTINGS["layer_height"])
    for z in np.arange(0.2 + step / 2, obj.bounds[1, 2], step):
        section = model.slice(z)
        for region in section.decompose():
            if (region ^ previous).is_empty():
                starts += 1
                if not (
                    BALL_BOTTOM <= z < BALL_BOTTOM + step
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


def check_plate(out, filename, names, positions, tower):
    """Compare every assembly (including painted facets) with its single print."""
    with ZipFile(out / filename) as batch:
        settings = json.loads(batch.read(plate.SETTINGS))
        config = etree.fromstring(batch.read(plate.OBJECTS))
        # Reserve a nominal square plus the tower brim. Actual tower depth
        # and tree paths still depend on the slicer and the loaded spools.
        origin = np.array([float(settings[f"wipe_tower_{axis}"][0]) for axis in "xy"])
        width = float(settings["prime_tower_width"])
        if (
            settings["enable_prime_tower"] != "1"
            or settings["wipe_tower_rotation_angle"] != "0"
            or width != plate.TOWER_WIDTH
            or not np.allclose(origin, tower)
            or np.any(origin < 3)
            or np.any(origin + width + 3 > 260)
        ):
            raise ValueError("Check prime tower placement")
        centres = np.array(positions)
        if np.any(centres < 41) or np.any(centres > 219):
            raise ValueError("Keep 41 mm from each tree centre to the bed edge")
        for i, centre in enumerate(centres):
            if np.any(np.linalg.norm(centres[:i] - centre, axis=1) < 60):
                raise ValueError("Insufficient clearance between bases")
            closest = np.clip(centre, origin - 3, origin + width + 3)
            if np.linalg.norm(closest - centre) < 41:
                raise ValueError("Insufficient clearance around the prime tower")
        objects = config.findall("object")
        instances = config.findall("plate/model_instance")
        if len(objects) != len(names) or len(instances) != len(names):
            raise ValueError(f"Incorrect trophy count in {filename}")
        # Streaming releases each mesh before reading the next one.
        with batch.open(plate.MODEL) as stream:
            tags = etree.iterparse(
                stream, events=("end",), tag=("{*}object", "{*}build")
            )
            for i, name in enumerate(names):
                with ZipFile(out / "Print" / f"Quina-{name}.3mf") as one:
                    xml = etree.fromstring(one.read(plate.MODEL))
                    source = etree.fromstring(one.read(plate.OBJECTS)).find("object")
                ids = [str(i * 3 + j) for j in (1, 2, 3)]
                for expected, new_id in zip(
                    xml.findall("{*}resources/{*}object"), ids, strict=True
                ):
                    _, actual = next(tags)
                    expected.set("id", new_id)
                    if new_id == ids[2]:
                        for child, ref in zip(
                            expected.findall(".//{*}component"), ids[:2], strict=True
                        ):
                            child.set("objectid", ref)
                    if etree.tostring(actual) != etree.tostring(expected):
                        raise ValueError(
                            f"Geometry or support paint changed in batch for {name}"
                        )
                    actual.clear()
                source.set("id", ids[2])
                for part, ref in zip(source.findall("part"), ids[:2], strict=True):
                    part.set("id", ref)
                if (
                    etree.tostring(source) != etree.tostring(objects[i])
                    or instances[i].find("metadata[@key='object_id']").get("value")
                    != ids[2]
                ):
                    raise ValueError(f"Incorrect part settings for {name}")
            _, build = next(tags)
            for i, element in zip(
                range(len(names)), build.findall("{*}item"), strict=True
            ):
                x, y = positions[i]
                pose = np.fromstring(element.get("transform"), sep=" ")
                if element.get("objectid") != str(3 * i + 3) or not np.allclose(
                    pose, [1, 0, 0, 0, 1, 0, 0, 0, 1, x, y, 0]
                ):
                    raise ValueError(f"Incorrect placement at {i}")
    print(f"{filename} OK")


if __name__ == "__main__":
    output = Path(sys.argv[1])
    check_sculpture(output)
    for name in NAMES:
        check(output, name)
    for layout in plate.layouts(NAMES):
        check_plate(output, *layout)
