"""Scales a PDF's pages to another paper size, as vectors: the A4 copy of an A3 poster (tools/print/README.md).

    uv run --with pypdf python -I tools/print/scale-pdf.py <in.pdf> <out.pdf> --to A4

Every page is scaled by one factor (the target width over the page's width) and given the target paper exactly, so
every line, letter and QR module keeps its proportion. Laying the page out again at the smaller size doesn't: Chrome
rounds borders to whole pixels, so the A4's outlines came out up to a quarter thinner than the A3's (the user, 10 Dec:
"the preus-cartrons-A4.pdf has thicker lines than preus-cartrons-A3.pdf").
"""
import argparse

from pypdf import PdfWriter
from pypdf.generic import RectangleObject

PT_PER_MM = 72 / 25.4
PAPER_MM = {"A3": (297, 420), "A4": (210, 297), "A5": (148, 210)}

parser = argparse.ArgumentParser()
parser.add_argument("source")
parser.add_argument("target")
parser.add_argument("--to", choices=sorted(PAPER_MM), required=True)
args = parser.parse_args()

width, height = (mm * PT_PER_MM for mm in PAPER_MM[args.to])
writer = PdfWriter(clone_from=args.source)  # pypdf 7 scales only pages that belong to a writer
for page in writer.pages:
    page.scale_by(width / float(page.mediabox.width))
    box = RectangleObject([0, 0, width, height])
    page.mediabox = box
    page.cropbox = box
with open(args.target, "wb") as out:
    writer.write(out)
print(args.target)
