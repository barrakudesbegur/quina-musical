"""Resizes logos for print and saves each in its smallest faithful file (tools/print/logos/README.md).

    tools/logos/.venv/bin/python -I tools/print/logos/resample.py < jobs.json

Reads a JSON list on stdin: [{"from": path, "to": path without extension, "width": px, "height": px}]. Each logo is
resized with Lanczos on premultiplied alpha (no fringe of the transparent pixels' colour), then flattened onto white:
the page is white, so the PDF needs no transparency. Then:
- a logo in flat colours (it survives a 256-colour palette with no visible change) is saved as that palette PNG, since
  JPEG rings round flat edges;
- any other (a photo, a gradient, a watercolour) as the smaller of a lossless PNG and a JPEG at quality 92 with no
  chroma subsampling.
Prints one JSON line per logo: {"to": the file written, "format": "png-palette" | "png" | "jpeg"}.
"""
import io
import json
import sys

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None

# A palette is "no visible change" when its worst error stays under this PSNR (dB) over the whole logo.
FLAT_PSNR = 42.0
JPEG = {"quality": 92, "subsampling": 0, "optimize": True, "progressive": False}


def encode(image: Image.Image, fmt: str, **options) -> bytes:
    out = io.BytesIO()
    image.save(out, fmt, **options)
    return out.getvalue()


def psnr(a: Image.Image, b: Image.Image) -> float:
    diff = np.asarray(a, dtype=np.float64) - np.asarray(b, dtype=np.float64)
    mse = float(np.mean(diff * diff))
    return 99.0 if mse == 0 else 10 * np.log10(255 * 255 / mse)


for job in json.load(sys.stdin):
    image = Image.open(job["from"]).convert("RGBA")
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
