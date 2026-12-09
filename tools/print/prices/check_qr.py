"""Checks the bar poster's QR (tools/print/prices/README.md); make.ts runs it on every bar PDF it builds.

    uv run --with zxing-cpp --with pypdfium2 --with pillow python -I tools/print/prices/check_qr.py <pdf> <url>

The page, rendered at 300 and at 100 dpi (as tools/print/qr/check.py does for the table cards), holds exactly one QR,
which decodes to exactly <url> at error correction Q. Exits 1 otherwise.
"""
import argparse
import json
import sys

import pypdfium2 as pdfium
import zxingcpp

parser = argparse.ArgumentParser()
parser.add_argument("pdf")
parser.add_argument("url")
args = parser.parse_args()

pdf = pdfium.PdfDocument(args.pdf)
failures: list[str] = []
if len(pdf) != 1:
    failures.append(f"{len(pdf)} pages, expected 1")
for dpi in (300, 100):
    image = pdf[0].render(scale=dpi / 72).to_pil().convert("L")
    results = zxingcpp.read_barcodes(image, formats=zxingcpp.BarcodeFormat.QRCode)
    texts = [r.text for r in results]
    if texts != [args.url]:
        failures.append(f"{dpi} dpi: read {texts!r}, expected [{args.url!r}]")
        continue
    r = results[0]
    extra = r.extra if isinstance(r.extra, dict) else json.loads(r.extra or "{}")
    print(f"{args.pdf}: {dpi} dpi  version {extra.get('Version', '?')} EC {r.ec_level}  {r.text}")
    if r.ec_level != "Q":
        failures.append(f"{dpi} dpi: error correction {r.ec_level}, expected Q")
if failures:
    print("FAILED:\n  " + "\n  ".join(failures), file=sys.stderr)
    sys.exit(1)
