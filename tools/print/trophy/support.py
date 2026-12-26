"""Creality Hi project with two aligned parts and one painted support patch.

Never install a machine profile or export toolpaths. Keep a plain STL for
slicers that discard painted facets when importing 3MF.
"""

import json
from io import BytesIO
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np
from lxml import etree
from trimesh import Scene
from trimesh.exchange.threemf import export_3MF

from sculpture import BALL_BOTTOM, CENTRE, TILE, R

PAINT_RADIUS = 9.5
TOWER_WIDTH = 18
PRUSA = "http://schemas.slic3r.org/3mf/2017/06"
TRIANGLE = f"{{{PRUSA}}}custom_supports"


def underside(centres):
    """The faces of the lowest tiles, leaving the grooves between them free."""
    x, y, z = centres.T
    height = np.linalg.norm(centres - [0, 0, CENTRE], axis=1) - R
    return (
        (np.hypot(x, y) < PAINT_RADIUS)
        & (z >= BALL_BOTTOM - 0.01)
        & (z < CENTRE)
        & (height > TILE - 0.3)
    )


# Creality Print and Orca use these serialized values at object level.
# Repeat the process settings in the project for readers that import only
# project defaults. No start code or machine commands are included.
SETTINGS = {
    "enable_support": "1",
    "support_type": "tree(manual)",
    "support_style": "organic",
    "support_on_build_plate_only": "1",
    "tree_support_branch_angle_organic": "52",
    "tree_support_branch_diameter_organic": "1.5",
    "tree_support_branch_diameter_angle": "2",
    # Let the branches lean and merge early. At 32 degrees they need twice
    # the trunks for the same contacts.
    "tree_support_angle_slow": "45",
    "support_top_z_distance": "0.2",
    "support_interface_top_layers": "2",
    "layer_height": "0.2",
    "wall_loops": "2",
    "sparse_infill_density": "7%",
    "wall_generator": "arachne",
    "sparse_infill_pattern": "cubic",
    "top_shell_layers": "4",
    "bottom_shell_layers": "3",
    "ironing_type": "no ironing",
    # Give the small islands inside the logo time to stick to the bed.
    "initial_layer_speed": "30",
    "initial_layer_infill_speed": "45",
}


PARTS = [
    ("Base", "#151515", "Generic PLA"),
    ("Trofeu", "#E9AD27", "Generic PLA-Silk"),
]


def tower(x, y):
    """The default position leaves the bed and stops the slicer."""
    return {
        "enable_prime_tower": "1",
        "prime_tower_width": str(TOWER_WIDTH),
        "wipe_tower_x": [str(x)],
        "wipe_tower_y": [str(y)],
        "wipe_tower_rotation_angle": "0",
    }


def project(archive, root, name):
    ns = etree.QName(root).namespace
    for key, value in [
        ("Application", "Creality_Print V7.3.3"),
        ("BambuStudio:3mfVersion", "1"),
        ("BambuStudio:FdmSupportsPaintingVersion", "2"),
        ("Designer", "Quina Musical"),
    ]:
        tag = etree.Element(f"{{{ns}}}metadata", name=key)
        tag.text = value
        root.insert(0, tag)
    resources = root.find(f"{{{ns}}}resources")
    objects = resources.findall(f"{{{ns}}}object")
    assembly = objects[-1]
    object_id = assembly.get("id")
    assembly.set("name", name)
    materials = etree.Element(f"{{{ns}}}basematerials", id="100")
    resources.insert(0, materials)
    for index, (title, colour, _) in enumerate(PARTS):
        etree.SubElement(
            materials, f"{{{ns}}}base", name=title, displaycolor=colour + "FF"
        )
        objects[index].set("pid", "100")
        objects[index].set("pindex", str(index))
    config = etree.Element("config")

    def metadata(parent, values):
        for key, value in values.items():
            etree.SubElement(parent, "metadata", key=key, value=value)

    obj = etree.SubElement(config, "object", id=object_id)
    metadata(obj, {"name": name, "extruder": "1", **SETTINGS})
    for index, (title, _, _) in enumerate(PARTS):
        part = etree.SubElement(
            obj, "part", id=objects[index].get("id"), subtype="normal_part"
        )
        metadata(part, {"name": title, "extruder": str(index + 1)})
    plate = etree.SubElement(config, "plate")
    metadata(plate, {"plater_id": "1", "plater_name": name, "locked": "false"})
    metadata(
        etree.SubElement(plate, "model_instance"),
        {"object_id": object_id, "instance_id": "0", "identify_id": "1"},
    )
    archive.writestr(
        "Metadata/model_settings.config",
        etree.tostring(config, encoding="utf-8", xml_declaration=True),
    )
    printer = "Creality Hi 0.4 nozzle"
    process = {
        **SETTINGS,
        **tower(60, 121),
        "initial_layer_print_height": "0.2",
        "brim_type": "no_brim",
    }
    settings = {
        **process,
        # Creality Print reloads the named presets and keeps only the changes
        # listed here, in the order process, filaments, printer.
        "different_settings_to_system": [";".join(process), *[""] * len(PARTS), ""],
        "printer_settings_id": printer,
        "printer_model": "Creality Hi",
        "printer_variant": "0.4",
        "nozzle_diameter": ["0.4"],
        "printable_height": "300",
        "printable_area": ["0x0", "260x0", "260x260", "0x260"],
        "print_settings_id": f"0.20mm Standard @{printer}",
        "filament_settings_id": [f"{name} @{printer}" for *_, name in PARTS],
        "filament_type": ["PLA"] * 2,
        "filament_colour": [colour for _, colour, _ in PARTS],
        "filament_diameter": ["1.75"] * 2,
    }
    archive.writestr("Metadata/project_settings.config", json.dumps(settings))


def export(base, mesh, path):
    scene = Scene()
    scene.graph.update(frame_to=path.stem, frame_from=scene.graph.base_frame)
    for (title, _, _), part in zip(PARTS, (base, mesh), strict=True):
        scene.add_geometry(
            part, node_name=title, geom_name=title, parent_node_name=path.stem
        )
    with (
        ZipFile(BytesIO(export_3MF(scene))) as source,
        ZipFile(path, "w", compression=ZIP_DEFLATED) as dest,
    ):
        for name in source.namelist():
            data = source.read(name)
            if name == "3D/3dmodel.model":
                root = etree.fromstring(data)
                # A positive placement keeps the entire model inside the build area.
                root.find(".//{*}item").set("transform", "1 0 0 0 1 0 0 0 1 130 130 0")
                faces = root.findall(".//{*}mesh")[1].findall(".//{*}triangle")
                etree.register_namespace("slic3rpe", PRUSA)
                for i in np.flatnonzero(underside(mesh.triangles_center)):
                    triangle = faces[i]
                    if tuple(int(triangle.get(k)) for k in ("v1", "v2", "v3")) != tuple(
                        mesh.faces[i]
                    ):
                        raise ValueError("3MF exporter changed face order")
                    # An undivided triangle with the enforcer state. Both
                    # Prusa and Orca-family readers use this encoding.
                    triangle.set(TRIANGLE, "4")
                    triangle.set("paint_supports", "4")
                project(dest, root, path.stem)
                etree.cleanup_namespaces(
                    root,
                    top_nsmap={
                        "slic3rpe": PRUSA,
                        "BambuStudio": "http://schemas.bambulab.com/package/2021",
                    },
                    keep_ns_prefixes=["BambuStudio"],
                )
                data = etree.tostring(root, encoding="utf-8", xml_declaration=True)
            dest.writestr(name, data)
