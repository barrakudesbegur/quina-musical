"""Slice a project with Creality Print, without its window, and measure the result.

Creality Print's command line needs every setting in the file. This expands the
installed profiles into a temporary copy. It never sends anything to a printer.
"""

import argparse
import json
import math
import re
import subprocess
from collections import defaultdict
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np
from shapely import LineString, Point, get_parts, union_all

APP = Path("/Applications/Creality Print.app/Contents")
PROFILES = APP / "Resources/profiles/Creality"
SETTINGS = "Metadata/project_settings.config"
# These describe a profile. They are not print settings.
LABELS = {
    *("type", "name", "from", "inherits", "instantiation", "setting_id"),
    *("filament_id", "compatible_printers", "compatible_prints"),
}
SUPPORT = {"Support", "Support interface"}
OTHER = {"Prime tower", "Custom", "Skirt", "Brim"}


def profile(kind, name):
    data = json.loads((PROFILES / kind / f"{name}.json").read_text())
    base = profile(kind, data["inherits"]) if data.get("inherits") else {}
    return base | {k: v for k, v in data.items() if k not in LABELS}


def expand(source, target):
    with ZipFile(source) as old, ZipFile(target, "w", ZIP_DEFLATED) as new:
        own = json.loads(old.read(SETTINGS))
        spools = [profile("filament", n) for n in own["filament_settings_id"]]
        settings = {
            **profile("machine", own["printer_settings_id"]),
            **profile("process", own["print_settings_id"]),
        }
        for key in set.intersection(*map(set, spools)):
            values = [s[key] for s in spools]
            settings[key] = [v[0] if isinstance(v, list) else v for v in values]
        settings |= own | {
            "from": "project",
            "name": "project_settings",
            "version": "1.9.0.0",
            "flush_volumes_matrix": ["0", "280", "280", "0"],
            "flush_volumes_vector": ["140"] * 4,
        }
        for name in old.namelist():
            new.writestr(
                name, json.dumps(settings) if name == SETTINGS else old.read(name)
            )


def run(project, out):
    out = out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    expand(project, out / "expanded.3mf")
    # Without --cli the same command opens the application window.
    result = subprocess.run(
        [
            APP / "MacOS/CrealityPrint",
            *("--cli", "--slice", "0", "--need-gcode-file"),
            *("--outputdir", out, "--datadir", out / "data"),
            out / "expanded.3mf",
        ],
        check=False,
        capture_output=True,
        text=True,
    )
    (out / "log.txt").write_text(result.stdout + result.stderr)
    if result.returncode:
        raise SystemExit(result.stdout[-1500:] + result.stderr[-1500:])
    return out / "plate_1.gcode"


def arc(start, end, offset, clockwise):
    centre = np.add(start, offset)
    a, b = (math.atan2(*(np.subtract(p, centre)[::-1])) for p in (start, end))
    if clockwise and b >= a:
        b -= 2 * math.pi
    if not clockwise and b <= a:
        b += 2 * math.pi
    radius = math.hypot(*offset)
    steps = max(2, int(abs(b - a) * radius / 0.3))
    turns = np.linspace(a, b, steps + 1)[1:]
    return [
        tuple(centre + radius * np.array([math.cos(t), math.sin(t)])) for t in turns
    ]


def read(path):
    """[(height, {line type: [polyline]})] in bed coordinates."""
    layers, line, kind, at = [], [], "", (0.0, 0.0)

    def flush():
        if layers and len(line) > 1:
            layers[-1][1][kind].append(list(line))
        line.clear()

    for text in path.open(errors="ignore"):
        if text.startswith(";Z:"):
            flush()
            layers.append((float(text[3:]), defaultdict(list)))
        elif text.startswith(";TYPE:"):
            flush()
            kind = text[6:].strip()
        elif re.match(r"G[0-3]\s", text):
            words = re.findall(r"([XYIJE])(-?\d*\.?\d+)", text.split(";")[0])
            v = {k: float(n) for k, n in words}
            to = (v.get("X", at[0]), v.get("Y", at[1]))
            if to == at:
                continue
            if v.get("E", 0) > 0:
                line.extend([] if line else [at])
                if text[1] in "23":
                    offset = (v.get("I", 0), v.get("J", 0))
                    line.extend(arc(at, to, offset, text[1] == "2"))
                else:
                    line.append(to)
            else:
                flush()
            at = to
    flush()
    return layers


def area(lines):
    return union_all([LineString(p).buffer(0.21, quad_segs=3) for p in lines])


def report(layers, centre):
    """Compare these numbers with the last good print before sharing a file."""

    def lines(layer, support):
        return [
            p
            for kind, found in layer.items()
            if kind not in OTHER and (kind in SUPPORT) == support
            for p in found
        ]

    length = sum(LineString(p).length for _, t in layers for p in lines(t, True))
    print(f"support {length / 1000:.1f} m")
    for height in (1, 20, 36):
        layer = min(layers, key=lambda item: abs(item[0] - height))[1]
        trunks = get_parts(area(lines(layer, True)).buffer(0.15))
        print(f"trunks at {height} mm: {len(trunks)}")
    # Plastic more than 0.25 mm past anything printed just below it.
    under = Point(centre).buffer(15)
    below, loose, furthest = [], 0, 0
    for z, layer in layers:
        if not 38 < z < 50:
            continue
        model = area(lines(layer, False)).intersection(under)
        if z > 39 and not model.is_empty:
            held = union_all([a.buffer(0.25) for h, a in below if z - h < 0.65])
            gap = model.difference(held).buffer(-0.05)
            loose += gap.area
            for part in get_parts(gap):
                if part.area > 0.05:
                    reach = (Point(p).distance(held) for p in part.exterior.coords)
                    furthest = max(furthest, *reach)
        below = [*below, (z, model.union(area(lines(layer, True))))][-6:]
    print(f"unsupported under the ball {loose:.1f} mm2, up to {furthest:.2f} mm")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    gcode = run(args.project, args.out)
    for text in gcode.open(errors="ignore"):
        if re.match(r"; (estimated printing time|total filament used \[g\])", text):
            print(text[2:].strip())
    paths = read(gcode)
    drawn = [
        p
        for _, layer in paths
        for kind, found in layer.items()
        if kind != "Custom"
        for line in found
        for p in line
    ]
    low, high = np.min(drawn, axis=0), np.max(drawn, axis=0)
    print(f"on the bed X {low[0]:.1f}-{high[0]:.1f} Y {low[1]:.1f}-{high[1]:.1f}")
    with ZipFile(args.project) as archive:
        model = archive.read("3D/3dmodel.model").decode()
    items = re.findall(r'<item[^>]*transform="([^"]+)"', model)
    if len(items) == 1:
        centre = np.array(items[0].split()[9:11], dtype=float)
        report(paths, centre)
        # The supports in trophy coordinates, for render.py.
        supports = [
            (z, np.round(np.subtract(p, centre), 3).tolist())
            for z, layer in paths
            for kind in SUPPORT
            for p in layer.get(kind, [])
        ]
        (args.out / "supports.json").write_text(json.dumps(supports))
