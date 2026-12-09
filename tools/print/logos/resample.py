"""Resizes logos for print and saves each in its smallest faithful file (tools/print/logos/README.md).

    tools/logos/.venv/bin/python -I tools/print/logos/resample.py < jobs.json
    tools/logos/.venv/bin/python -I tools/print/logos/resample.py --measure < paths.json

Reads a JSON list on stdin: [{"from": path, "to": path without extension, "width": px, "height": px}]. Each logo is
resized with Lanczos on premultiplied alpha (no fringe of the transparent pixels' colour), then flattened onto white:
the page is white, so the PDF needs no transparency. Then:
- a logo in flat colours (it survives a 256-colour palette with no visible change) is saved as that palette PNG, since
  JPEG rings round flat edges;
- any other (a photo, a gradient, a watercolour) as the smaller of a lossless PNG and a JPEG at quality 92 with no
  chroma subsampling.
Prints one JSON line per logo: {"to": the file written, "format": "png-palette" | "png" | "jpeg"}. Every file is read
upright (a phone photo's EXIF orientation applied). With --measure, reads a JSON list of paths and prints each one's
upright {"width", "height", "white", "tolerance"}: `white` when the file's ground is white, off-white, light grey or transparent,
read on its border (the outer 1 %): at least WHITE_BORDER of it near-white with little colour, or transparent. A
share, not the median, so a logo that touches its edge (a badge, a full-width word) still reads as on white.
`tolerance` is how far from the ground's colour still counts as ground when it's removed (prepare.py's `tolerance`):
the tool's 0.1, widened up to 0.16 for a ground that fades (a screenshot's shading), to cover 97 % of its border.
"""
import io
import json
import sys

import numpy as np
from PIL import Image, ImageOps

Image.MAX_IMAGE_PIXELS = None

# A palette is "no visible change" when its worst error stays under this PSNR (dB) over the whole logo.
FLAT_PSNR = 42.0
# The border's share that must be near-white (every channel ≥ 200, channels within 30) or transparent.
WHITE_BORDER = 0.6
JPEG = {"quality": 92, "subsampling": 0, "optimize": True, "progressive": False}


def encode(image: Image.Image, fmt: str, **options) -> bytes:
    out = io.BytesIO()
    image.save(out, fmt, **options)
    return out.getvalue()


def psnr(a: Image.Image, b: Image.Image) -> float:
    diff = np.asarray(a, dtype=np.float64) - np.asarray(b, dtype=np.float64)
    mse = float(np.mean(diff * diff))
    return 99.0 if mse == 0 else 10 * np.log10(255 * 255 / mse)


def upright(path: str) -> Image.Image:
    return ImageOps.exif_transpose(Image.open(path))


def ground(image: Image.Image) -> tuple[bool, float]:
    """Whether the file is on a white ground, and the tolerance that removes that ground."""
    pixels = np.asarray(image.convert("RGBA"), dtype=np.int32)
    edge = max(2, min(pixels.shape[:2]) // 100)
    border = np.concatenate([pixels[:edge].reshape(-1, 4), pixels[-edge:].reshape(-1, 4),
                             pixels[:, :edge].reshape(-1, 4), pixels[:, -edge:].reshape(-1, 4)])
    rgb, alpha = border[:, :3], border[:, 3]
    light = (rgb.min(axis=1) >= 200) & (rgb.max(axis=1) - rgb.min(axis=1) <= 30)
    white = float(np.mean(light | (alpha < 30))) >= WHITE_BORDER
    opaque = light & (alpha >= 30)
    if not opaque.any():
        return white, 0.1
    spread = np.abs(rgb[opaque] - np.median(rgb[opaque], axis=0)).max(axis=1) / 255
    return white, round(float(np.clip(np.percentile(spread, 97) + 0.03, 0.1, 0.16)), 3)


if sys.argv[1:] == ["--measure"]:
    for path in json.load(sys.stdin):
        image = upright(path)
        white, tolerance = ground(image)
        print(json.dumps({"width": image.width, "height": image.height, "white": white, "tolerance": tolerance}))
    sys.exit()

for job in json.load(sys.stdin):
    image = upright(job["from"]).convert("RGBA")
    size = (job["width"], job["height"])
    if image.size != size:
        image = image.convert("RGBa").resize(size, Image.Resampling.LANCZOS).convert("RGBA")
    flat = Image.new("RGB", image.size, (255, 255, 255))
    flat.paste(image, mask=image.getchannel("A"))
    palette = flat.quantize(256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    if psnr(flat, palette.convert("RGB")) >= FLAT_PSNR:
        data, ext, fmt = encode(palette, "PNG", optimize=True), "png", "png-palette"
    else:
        png, jpeg = encode(flat, "PNG", optimize=True), encode(flat, "JPEG", **JPEG)
        data, ext, fmt = (jpeg, "jpg", "jpeg") if len(jpeg) < len(png) else (png, "png", "png")
    to = f"{job['to']}.{ext}"
    with open(to, "wb") as file:
        file.write(data)
    print(json.dumps({"to": to, "format": fmt}))
