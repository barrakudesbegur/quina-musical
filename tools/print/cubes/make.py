"""Generate a two-filament Creality Print project. No machine commands or G-code."""

import argparse
import json
import subprocess
from itertools import combinations
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np
from manifold3d import OpType

from geometry import HALF, ROOT, Section, frames, marker, panel_geometry

MODEL_NS = "http://schemas.microsoft.com/3dmanufacturing/core/2015/02"
MACHINE = "Creality Hi 0.4 nozzle"
COLOURS = ["#FFFFFF", "#141414"]
PRESET = {
    "printer_settings_id": MACHINE,
    "printer_model": "Creality Hi",
    "printer_variant": "0.4",
    "nozzle_diameter": ["0.4"],
    "printable_area": ["0x0", "260x0", "260x260", "0x260"],
    "printable_height": "300",
    "print_settings_id": f"0.20mm Standard @{MACHINE}",
    "filament_settings_id": [f"Generic PLA @{MACHINE}"] * 2,
    "filament_type": ["PLA"] * 2,
    "filament_colour": COLOURS,
    "filament_diameter": ["1.75"] * 2,
    "initial_layer_print_height": "0.2",
    "layer_height": "0.2",
    "enable_prime_tower": "1",
    "prime_tower_width": "42",
    "wipe_tower_x": ["8"],
    "wipe_tower_y": ["204"],
    "brim_type": "no_brim",
    "enable_support": "0",
}


def code_shape(link):
    # Same encoder and error correction as tools/print/qr-svg.ts.
    js = """const {data} = require('qrcode').create(process.argv[1],
              {version:4,errorCorrectionLevel:'Q'}).modules;
            console.log(JSON.stringify([...data]))"""
    data = subprocess.check_output(["node", "-e", js, link], cwd=ROOT)
    bits = np.array(json.loads(data)).reshape(33, 33)
    # Separate diagonal point contacts before extrusion.
    squares = [
        Section.square((1, 1)).translate((col - 16.5, 15.5 - row)) for row, col in np.argwhere(bits)
    ]
    symbol = Section.batch_boolean(squares, OpType.Add)
    return symbol.scale((1.25, 1.25)).offset(-0.08).offset(0.08, quality=8)


def meta(node, **kwargs):
    for k, v in kwargs.items():
        ET.SubElement(node, "metadata", key=k, value=str(v))


def mesh_object(resources, ident, name, solid, colour):
    obj = ET.SubElement(
        resources, "object", id=ident, type="model", name=name, pid="100", pindex=str(colour)
    )
    mesh = ET.SubElement(obj, "mesh")
    vertices = ET.SubElement(mesh, "vertices")
    triangles = ET.SubElement(mesh, "triangles")
    data = solid.to_mesh64()
    for x, y, z in data.vert_properties:
        ET.SubElement(vertices, "vertex", x=f"{x:.7f}", y=f"{y:.7f}", z=f"{z:.7f}")
    for a, b, c in data.tri_verts:
        ET.SubElement(triangles, "triangle", v1=str(a), v2=str(b), v3=str(c))


def xml(element):
    return ET.tostring(element, encoding="utf-8", xml_declaration=True)


def project(path, cubes):
    model = ET.Element(
        "model",
        unit="millimeter",
        xmlns=MODEL_NS,
        **{"xml:lang": "ca", "xmlns:BambuStudio": "http://schemas.bambulab.com/package/2021"},
    )
    ET.SubElement(model, "metadata", name="Application").text = "Creality_Print V7.3.3"
    ET.SubElement(model, "metadata", name="BambuStudio:3mfVersion").text = "1"
    resources = ET.SubElement(model, "resources")
    materials = ET.SubElement(resources, "basematerials", id="100")
    for colour, name in zip(COLOURS, ("Blanc", "Negre")):
        ET.SubElement(materials, "base", name=name, displaycolor=colour)
    build = ET.SubElement(model, "build")
    config = ET.Element("config")
    plate = ET.Element("plate")
    meta(plate, plater_id=1, plater_name="Quina", locked="false")
    # Keep the interleaved nets in a single assembly so auto-arranging
    # their bounding boxes cannot scatter the plate. Each remains a separate shell.
    parent = "10"
    title = "Quina " + " ".join(name for name, _ in cubes)
    item = ET.SubElement(config, "object", id=parent)
    meta(item, name=title, extruder=1)
    components = ET.Element("components")
    for idx, (name, solids) in enumerate(cubes):
        for colour, (solid, desc) in enumerate(zip(solids, ("Cos", "Grafisme"))):
            ident = str(idx * 2 + 1 + colour)
            part_name = f"{name} · {desc}"
            mesh_object(resources, ident, part_name, solid, colour)
            ET.SubElement(components, "component", objectid=ident)
            part = ET.SubElement(item, "part", id=ident, subtype="normal_part")
            meta(part, name=part_name, extruder=colour + 1)
    ET.SubElement(resources, "object", type="model", id=parent, name=title).append(components)
    ET.SubElement(build, "item", objectid=parent)
    meta(ET.SubElement(plate, "model_instance"), object_id=parent, instance_id=0, identify_id=1)
    config.append(plate)
    with ZipFile(path, "w", compression=ZIP_DEFLATED) as z:
        z.writestr(
            "[Content_Types].xml",
            """<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
            <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
            <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
            <Default Extension="config" ContentType="application/octet-stream"/></Types>""",
        )
        z.writestr(
            "_rels/.rels",
            """<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
            <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>""",
        )
        z.writestr("3D/3dmodel.model", xml(model))
        z.writestr("Metadata/model_settings.config", xml(config))
        z.writestr("Metadata/project_settings.config", json.dumps(PRESET))


def validate_fold(number):
    poses, top = frames(number)
    panels = panel_geometry(poses, top)
    folded = [
        s.transform(np.column_stack((poses[cell].T, -HALF * poses[cell][2])))
        for cell, s in panels.items()
    ]
    for a, b in combinations(folded, 2):
        assert (a ^ b).volume() < 1e-6, "Folded panels collide"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "temp" / "cubes")
    parser.add_argument("--labels", nargs="+", default=["A1", "A2", "A3"])
    parser.add_argument(
        "--stickers", action="store_true", help="Leave lids blank for replaceable QR labels"
    )
    args = parser.parse_args()
    args.out.mkdir(exist_ok=True, parents=True)
    data = json.loads((ROOT / "data/editions/2026.qr.json").read_text())
    links = {
        e["label"]: data["link"].replace("{code}", e["code"])
        for e in data["codes"]
        if e["kind"] == "table"
    }
    if (
        not 1 <= len(args.labels) <= 3
        or len(set(args.labels)) != len(args.labels)
        or not set(args.labels) <= links.keys()
    ):
        parser.error("Choose one to three different table labels (A1–E5)")
    cubes = []
    for i, name in enumerate(args.labels, 1):
        validate_fold(i)
        qr = None if args.stickers else code_shape(links[name])
        parts = marker(i, name, qr)
        for part in parts:
            x, y, z, X, Y, Z = part.bounding_box()
            assert 0 < x < X < 260 and 0 < y < Y < 260 and abs(z) < 1e-6 and Z <= 0.800001
        cubes.append((name, parts))
        print(name, round(sum(p.volume() for p in parts) / 1000, 2), "cm³")
    path = args.out / (
        "Quina-crease-" + "-".join(args.labels) + ("-blank" if args.stickers else "") + ".3mf"
    )
    for (_, (a, _)), (_, (b, _)) in combinations(cubes, 2):
        assert a.min_gap(b, 6) > 5, "Packed markers need clearance"
    project(path, cubes)
    print(path)


if __name__ == "__main__":
    main()
