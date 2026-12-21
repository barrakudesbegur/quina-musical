"""One fused mesh with a small support enforcer painted on the south pole.

Never install a machine profile or export toolpaths. Keep a plain STL for
slicers that discard painted facets when importing 3MF.
"""

from io import BytesIO
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np
from lxml import etree
from trimesh.exchange.threemf import export_3MF

from sculpture import BALL_BOTTOM

PAINT_RADIUS = 6.7
PRUSA = "http://schemas.slic3r.org/3mf/2017/06"
TRIANGLE = f"{{{PRUSA}}}custom_supports"


def underside(centres):
    x, y, z = centres.T
    return (
        (np.hypot(x, y) < PAINT_RADIUS)
        & (z >= BALL_BOTTOM - 0.01)
        & (z < BALL_BOTTOM + 2.25)
    )


def export(mesh, path):
    with (
        ZipFile(BytesIO(export_3MF(mesh))) as source,
        ZipFile(path, "w", compression=ZIP_DEFLATED) as dest,
    ):
        for name in source.namelist():
            data = source.read(name)
            if name == "3D/3dmodel.model":
                root = etree.fromstring(data)
                # A positive placement keeps the entire model inside the build area.
                root.find(".//{*}item").set("transform", "1 0 0 0 1 0 0 0 1 100 100 0")
                faces = root.findall(".//{*}triangle")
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
                etree.cleanup_namespaces(root, top_nsmap={"slic3rpe": PRUSA})
                data = etree.tostring(root, encoding="utf-8", xml_declaration=True)
            dest.writestr(name, data)
