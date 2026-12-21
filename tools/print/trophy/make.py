"""Generate reusable source parts and one watertight upright STL per Quina."""

import argparse
import csv
from pathlib import Path

import trimesh

import plate
import sculpture
import support

NAMES = [str(n) for n in range(1, 11)] + ["Desgraciat", "Especial"]


def mesh(part):
    m = part.to_mesh()
    result = trimesh.Trimesh(m.vert_properties, m.tri_verts, process=False)
    if not result.is_volume:
        raise ValueError(f"Invalid surface: {part.status()}")
    return result


def generate(out, names):
    parts = out / "Parts"
    prints = out / "Print"
    editable = out / "Edit"
    for folder in (parts, prints, editable):
        folder.mkdir(parents=True, exist_ok=True)
    foot = sculpture.base()
    poses = ("victory", "cheer", "handstand")
    lengths = []
    dancers = [
        sculpture.nino(pose, lengths).rotate((0, 0, a))
        for pose, a in zip(poses, sculpture.ANGLES, strict=True)
    ]
    with (out / "Limbs.csv").open("w", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(["Pose", "Limb", "Side in front view", "Centreline (mm)"])
        writer.writerows(sorted(lengths))
    globe = sculpture.ball()
    elements = {
        "Base": foot,
        **{f"Nino-{i + 1}": d for i, d in enumerate(dancers)},
        "Bola": globe,
    }
    for key, part in elements.items():
        mesh(part).export(parts / f"{key}.stl")
    # Trim the upper parts before joining them to the base. Cutting a fused,
    # simplified solid can leave wafer-thin gold triangles on the black face.
    upper = sculpture.sum_parts([*dancers, globe])
    body = sculpture.sum_parts(list(elements.values()))
    for name in names:
        symbol = sculpture.round_mark(name)
        marks = sculpture.sum_parts(
            [symbol.rotate((0, 0, a)) for a in sculpture.ANGLES]
        )
        mesh(marks).export(parts / f"Marca-{name}.stl")
        scene = trimesh.Scene()
        group = f"Quina-{name}"
        scene.graph.update(frame_to=group, frame_from=scene.graph.base_frame)
        for key, part in {**elements, f"Marca-{name}": marks}.items():
            scene.add_geometry(
                mesh(part), node_name=key, geom_name=key, parent_node_name=group
            )
        scene.export(editable / f"{group}.3mf")
        solid = (body + marks).simplify(0.004)
        final = mesh(solid)
        gold = mesh(
            (upper + marks).simplify(0.004).trim_by_plane((0, 0, 1), sculpture.BASE)
        )
        path = prints / f"Quina-{name}.stl"
        final.export(path)
        support.export(mesh(foot), gold, prints / f"{group}.3mf")
        # Inspect the actual file after float32 export and vertex welding.
        check = trimesh.load_mesh(path)
        print(
            name,
            len(check.faces),
            check.is_volume,
            check.body_count,
            check.center_mass.round(2),
            flush=True,
        )
        if not check.is_volume or check.body_count != 1:
            raise ValueError(f"Bad solid in {path}")

    if names == NAMES:
        plate.combine(prints, names)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument("rounds", nargs="*")
    args = parser.parse_args()
    generate(args.out, args.rounds or NAMES)
