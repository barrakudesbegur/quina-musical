"""Render the release pictures from the exported parts with Blender's Cycles."""

import argparse
import json
import math
from pathlib import Path

import bpy
from mathutils import Vector

ROUNDS = [*map(str, range(1, 11)), "Desgraciat", "Especial"]
COMMON = ("Base", "Nino-1", "Nino-2", "Nino-3", "Bola")
WARM, COOL, WHITE = (1, 0.95, 0.88), (0.9, 0.95, 1), (1, 1, 1)


def link(name, data):
    result = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(result)
    return result


def material(name, colour, roughness, metallic=0):
    result = bpy.data.materials.new(name)
    result.use_nodes = True
    inputs = result.node_tree.nodes["Principled BSDF"].inputs
    inputs["Base Color"].default_value = (*colour, 1)
    inputs["Roughness"].default_value = roughness
    inputs["Metallic"].default_value = metallic
    return result


def aim(item, position, target):
    item.location = position
    direction = Vector(target) - Vector(position)
    item.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def camera(position, target, lens, width, height):
    data = bpy.data.cameras.new("camera")
    data.lens, data.clip_end = lens, 5000
    item = link("camera", data)
    aim(item, position, target)
    scene = bpy.context.scene
    scene.camera = item
    scene.render.resolution_x, scene.render.resolution_y = width, height


def light(position, height, size, power, colour):
    data = bpy.data.lights.new("light", "AREA")
    data.size, data.energy, data.color = size, power, colour
    aim(link("light", data), position, (0, 0, height))


def surroundings(strength, colour=(1, 0.97, 0.92)):
    world = bpy.data.worlds.new("world")
    world.use_nodes = True
    inputs = world.node_tree.nodes["Background"].inputs
    inputs[0].default_value, inputs[1].default_value = (*colour, 1), strength
    bpy.context.scene.world = world


def backdrop(depth=900):
    """A floor that curves up into the wall."""
    turns = [math.pi / 2 * i / 40 for i in range(41)]
    curve = [(depth - 300 + 300 * math.sin(a), 300 - 300 * math.cos(a)) for a in turns]
    profile = [(-1500, 0), *curve, (depth, 2500)]
    data = bpy.data.meshes.new("backdrop")
    data.from_pydata(
        [(x, y, z) for y, z in profile for x in (-4000, 4000)],
        [],
        [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(profile) - 1)],
    )
    data.shade_smooth()
    data.materials.append(material("backdrop", (0.50, 0.43, 0.34), 0.9))
    link("backdrop", data)


class Trophies:
    def __init__(self, parts):
        self.parts = parts
        self.meshes = {}
        self.gold = material("gold", (0.76, 0.33, 0.022), 0.38, 0.2)
        self.black = material("black", (0.018, 0.018, 0.02), 0.42)

    def mesh(self, name):
        if name not in self.meshes:
            bpy.ops.wm.stl_import(filepath=str(self.parts / f"{name}.stl"))
            item = bpy.context.object
            data = item.data
            bpy.data.objects.remove(item)
            data.materials.append(self.black if name == "Base" else self.gold)
            data.shade_smooth()
            data.set_sharp_from_angle(angle=math.radians(38))
            self.meshes[name] = data
        return self.meshes[name]

    def add(self, name, x=0, y=0, turn=0):
        group = link(name, None)
        group.location = (x, y, 0)
        group.rotation_euler[2] = math.radians(turn)
        for part in (*COMMON, f"Marca-{name}"):
            link(part, self.mesh(part)).parent = group


def hero(trophies, _):
    """Three rounds, each showing a different nino in front."""
    surroundings(0.35)
    backdrop()
    trophies.add("5", 0, -20)
    trophies.add("Desgraciat", -82, 42, 134)
    trophies.add("Especial", 82, 42, -134)
    camera((0, -520, 150), (0, 0, 45), 86, 2400, 1260)
    light((-320, -330, 480), 40, 240, 9e6, WARM)
    light((420, -250, 260), 40, 300, 2.6e6, COOL)
    light((0, 320, 420), 60, 260, 3e6, WHITE)


def everyone(trophies, _):
    surroundings(0.35)
    backdrop(1100)
    for i, name in enumerate(ROUNDS):
        row, column = divmod(i, 6)
        trophies.add(name, (column - 2.5) * 78, 75 - row * 150)
    camera((0, -900, 400), (0, 4, 30), 67, 2400, 1200)
    light((-420, -430, 640), 40, 340, 1.7e7, WARM)
    light((560, -350, 360), 40, 400, 5e6, COOL)
    light((0, 420, 560), 60, 360, 6e6, WHITE)


def underside(trophies, _):
    surroundings(0.9, (1, 0.93, 0.8))
    trophies.add("Especial")
    camera((104, -118, -34), (0, 0, 45.5), 112, 1600, 1200)
    light((200, -260, -40), 45, 160, 1.6e6, WARM)
    light((-260, -200, 240), 50, 200, 2.4e6, WHITE)


def supports(trophies, paths):
    if paths is None:
        raise SystemExit("Pass --supports with the supports.json from slice.py")
    surroundings(0.35)
    backdrop()
    trophies.add("Especial")
    data = bpy.data.curves.new("supports", "CURVE")
    data.dimensions, data.bevel_depth, data.bevel_resolution = "3D", 0.21, 1
    data.materials.append(material("supports", (0.02, 0.16, 0.62), 0.5))
    for z, line in json.loads(paths.read_text()):
        points = data.splines.new("POLY").points
        points.add(len(line) - 1)
        points.foreach_set("co", [v for x, y in line for v in (x, y, z, 1)])
    link("supports", data)
    camera((215, -330, 95), (0, 0, 40), 124, 1600, 1400)
    light((-320, -330, 480), 40, 240, 8e6, WARM)
    light((420, -250, 200), 40, 300, 4e6, COOL)


PICTURES = {
    "trofeus": hero,
    "els-dotze": everyone,
    "sota-la-bola": underside,
    "suports": supports,
}


def save(path, draft):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    preferences = bpy.context.preferences.addons["cycles"].preferences
    preferences.compute_device_type = "METAL"
    preferences.get_devices()
    for device in preferences.devices:
        device.use = device.type == "METAL"
    scene.cycles.device = "GPU"
    scene.cycles.samples = 24 if draft else 160
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 5
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = -1.4
    scene.render.resolution_percentage = 40 if draft else 100
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 92
    scene.render.filepath = str(path.resolve())
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("parts", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("pictures", nargs="*", metavar="picture", help=str([*PICTURES]))
    parser.add_argument("--supports", type=Path)
    parser.add_argument("--draft", action="store_true")
    args = parser.parse_args()
    for picture in args.pictures or PICTURES:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        PICTURES[picture](Trophies(args.parts), args.supports)
        save(args.out / f"{picture}.jpg", args.draft)
