"""Combine the individually verified projects without remeshing the parts."""

import json
from zipfile import ZIP_DEFLATED, ZipFile

from lxml import etree

MODEL = "3D/3dmodel.model"
OBJECTS = "Metadata/model_settings.config"
SETTINGS = "Metadata/project_settings.config"
# Centres in mm, from the front left. Leave the left of the third row
# open for the tower and stagger the bases so tree roots can interleave.
FULL = (
    (82.5, 41),
    (150.5, 41),
    (219, 41),
    (41, 101),
    (118.5, 100),
    (187, 100),
    (82.5, 159),
    (150.5, 161),
    (219, 161),
    (43, 215),
    (118, 219),
    (186.5, 219),
)
FOUR = ((80, 80), (180, 80), (80, 180), (180, 180))
TOWER_WIDTH = 18


def layouts(names):
    if len(names) != 12 or len(set(names)) != 12:
        raise ValueError("The complete plate needs all twelve rounds")
    yield "Quina-12-trofeus.3mf", names, FULL, (17.5, 151)
    for start, label in enumerate(("01-04", "05-08", "09-10-Desgraciat-Especial")):
        yield f"Quina-{label}.3mf", names[start * 4 : start * 4 + 4], FOUR, (18, 121)


def combine(prints, names):
    for filename, group, positions, tower in layouts(names):
        write_plate(prints, prints.parent / filename, group, positions, tower)


def write_plate(prints, target, names, positions, tower):
    config = etree.Element("config")
    plate = etree.Element("plate")
    for key, value in (
        ("plater_id", "1"),
        ("plater_name", "Quina Musical"),
        ("locked", "false"),
    ):
        etree.SubElement(plate, "metadata", key=key, value=value)
    with ZipFile(target, "w", compression=ZIP_DEFLATED) as out:
        with ZipFile(prints / f"Quina-{names[0]}.3mf") as first:
            for path in ("[Content_Types].xml", "_rels/.rels"):
                out.writestr(path, first.read(path))
            settings = json.loads(first.read(SETTINGS))
            settings.update(
                enable_prime_tower="1",
                prime_tower_width=str(TOWER_WIDTH),
                wipe_tower_x=[str(tower[0])],
                wipe_tower_y=[str(tower[1])],
                wipe_tower_rotation_angle="0",
            )
            out.writestr(SETTINGS, json.dumps(settings))
            template = etree.fromstring(first.read(MODEL))
            build = template.find("{*}build")
            for item in list(build):
                build.remove(item)
            resources = template.find("{*}resources")
            for obj in resources.findall("{*}object"):
                resources.remove(obj)
        # Write one assembly at a time. Holding twelve full DOMs in memory
        # can cost several GB even when the zipped file is small.
        with (
            out.open(MODEL, "w") as stream,
            etree.xmlfile(stream, encoding="utf-8") as xml,
        ):
            xml.write_declaration()
            with xml.element(template.tag, template.attrib, nsmap=template.nsmap):
                for tag in template.findall("{*}metadata"):
                    xml.write(tag)
                with xml.element(resources.tag):
                    xml.write(resources.find("{*}basematerials"))
                    for i, name in enumerate(names):
                        with ZipFile(prints / f"Quina-{name}.3mf") as src:
                            root = etree.fromstring(src.read(MODEL))
                            obj = etree.fromstring(src.read(OBJECTS)).find("object")
                        base, top, combined = root.findall("{*}resources/{*}object")
                        ids = [str(i * 3 + j) for j in (1, 2, 3)]
                        for resource, new_id in zip(
                            (base, top, combined), ids, strict=True
                        ):
                            resource.set("id", new_id)
                        obj.set("id", ids[2])
                        for component, part, new_id in zip(
                            combined.findall(".//{*}component"),
                            obj.findall("part"),
                            ids[:2],
                            strict=True,
                        ):
                            component.set("objectid", new_id)
                            part.set("id", new_id)
                        for resource in (base, top, combined):
                            xml.write(resource)
                        config.append(obj)
                        x, y = positions[i]
                        item = root.find("{*}build/{*}item")
                        item.set("objectid", ids[2])
                        item.set("transform", f"1 0 0 0 1 0 0 0 1 {x} {y} 0")
                        build.append(item)
                        instance = etree.SubElement(plate, "model_instance")
                        for k, v in (
                            ("object_id", ids[2]),
                            ("instance_id", "0"),
                            ("identify_id", str(i + 1)),
                        ):
                            etree.SubElement(instance, "metadata", key=k, value=v)
                xml.write(build)
        config.append(plate)
        out.writestr(
            OBJECTS, etree.tostring(config, encoding="utf-8", xml_declaration=True)
        )
