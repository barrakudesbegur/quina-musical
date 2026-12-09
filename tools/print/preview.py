"""Draws each page of a PDF as a PNG, to look at what will print (tools/print/README.md).

    uv run --with pypdfium2 --with pillow python -I tools/print/preview.py <in.pdf> <out folder> [--dpi 100]

Writes <out folder>/<pdf name>-<page, from 1>.png.
"""
import argparse
from pathlib import Path

import pypdfium2 as pdfium

parser = argparse.ArgumentParser()
parser.add_argument("pdf")
parser.add_argument("out")
parser.add_argument("--dpi", type=float, default=100)
args = parser.parse_args()
out = Path(args.out)
out.mkdir(parents=True, exist_ok=True)
pdf = pdfium.PdfDocument(args.pdf)
for index, page in enumerate(pdf, start=1):
    target = out / f"{Path(args.pdf).stem}-{index:02d}.png"
    page.render(scale=args.dpi / 72).to_pil().save(target)
    print(target)
