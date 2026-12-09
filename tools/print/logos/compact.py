"""Shrinks the logo sheets' PDF without changing a pixel (tools/print/logos/README.md).

    uv run --with pikepdf --with pillow python -I tools/print/logos/compact.py <in.pdf> <out.pdf>

Chrome keeps a JPEG as it is, but stores every other image as raw RGB, even a PNG of a few colours. Here each image
with at most 256 colours is stored again as an indexed image (one byte a pixel, its exact palette), compressed with
the PNG predictor: the same pixels in a fraction of the bytes. JPEGs and images with more colours are left alone.
"""
import sys
import zlib

import numpy as np
import pikepdf
from pikepdf import Name, PdfImage

source, target = sys.argv[1], sys.argv[2]
pdf = pikepdf.open(source)
before = after = 0
for page in pdf.pages:
    for raw in page.get_images().values():
        if raw.get("/Filter") == Name.DCTDecode or raw.get("/SMask") is not None:
            continue
        image = PdfImage(raw).as_pil_image()
        if image.mode != "RGB":
            continue
        pixels = np.asarray(image, dtype=np.uint32)
        height, width = pixels.shape[:2]
        packed = (pixels[..., 0] << 16 | pixels[..., 1] << 8 | pixels[..., 2]).ravel()
        if len(np.unique(packed[:: max(1, packed.size // 200_000)])) > 256:
            continue  # a sample already has too many colours
        values, index = np.unique(packed, return_inverse=True)
        if len(values) > 256:
            continue
        colours = np.stack([values >> 16, values >> 8 & 255, values & 255], axis=1)
        rows = index.astype(np.uint8).reshape(height, width)
        # PNG predictor "Up" (2) on every row: a filter byte, then each byte minus the one above.
        up = np.empty_like(rows)
        up[0] = rows[0]
        up[1:] = rows[1:] - rows[:-1]
        data = zlib.compress(np.hstack([np.full((height, 1), 2, np.uint8), up]).tobytes(), 9)
        old = len(raw.read_raw_bytes())
        if len(data) >= old:
            continue
        before += old
        after += len(data)
        raw.write(data, filter=Name.FlateDecode, decode_parms=pikepdf.Dictionary(
            Predictor=15, Colors=1, BitsPerComponent=8, Columns=width))
        raw.ColorSpace = pikepdf.Array([Name.Indexed, Name.DeviceRGB, len(colours) - 1,
                                        pikepdf.String(colours.astype(np.uint8).tobytes())])
        raw.BitsPerComponent = 8
pdf.save(target, compress_streams=True, object_stream_mode=pikepdf.ObjectStreamMode.generate)
print(f"{target}: indexed images {before / 1e6:.1f} MB → {after / 1e6:.1f} MB")
