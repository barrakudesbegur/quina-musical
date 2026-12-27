"""Checks the QR cards' PDF (tools/print/qr/README.md); make.ts runs it after every build.

    uv run --with zxing-cpp --with pypdfium2 --with pillow --with pypdf python -I tools/print/qr/check.py <pdf> <mapping.json> [--only f1,f2]

- Every card's QR decodes, at 300 and at 100 dpi, to exactly its code's link, at its card's place: the mapping's order,
  four A6 cards to an A4 page (left to right, then top to bottom), version 4 at error correction Q. The codes are all
  different.
- Each QR's 4-module quiet zone is white all round (nothing drawn into it, no coloured piece behind it).
- The fonts embedded are the app's, Londrina Solid and Nunito, only (no fallback font).
- Nothing prints within 8 mm of a card's edge, but the cut marks on the cut lines.
- Black and white only: no pixel has any colour, and every card's darkest ink is pure black (the app's navy ink, or a
  grey, would fail).
- The cut marks are only at the paper's edges: the cut lines are blank between them (the centre of the sheet included).
Exits 1 on any failure.
"""
import argparse
import json
import math
import sys

import pypdfium2 as pdfium
import zxingcpp
from PIL import ImageChops
from pypdf import PdfReader

MM_PER_PT = 25.4 / 72
CARD_W, CARD_H = 105.0, 148.5
SAFE_MM = 8.0
# make.ts draws every card's QR at version 4, error correction Q (../qr-svg.ts).
VERSION, EC_LEVEL = "4", "Q"
GUIDE_MM = 1.0  # the band along a card's edge where the cut guides may print

parser = argparse.ArgumentParser()
parser.add_argument("pdf")
parser.add_argument("mapping")
parser.add_argument("--only", help="the codes printed, in order (make.ts's --only); all of the mapping's by default")
args = parser.parse_args()

with open(args.mapping, encoding="utf-8") as f:
    mapping = json.load(f)
# The kinds that get a card (make.ts's CARD_KINDS): a `menu` code is the bar's price poster's (prices/check_qr.py).
CARD_KINDS = ("table", "outside", "spare")
codes = [c["code"] for c in mapping["codes"] if c["kind"] in CARD_KINDS]
if args.only is not None:
    wanted = args.only.split(",")
    unknown = [code for code in wanted if code not in codes]
    if unknown:
        sys.exit(f"--only: no card for {', '.join(unknown)}")
    codes = wanted
expected = [mapping["link"].replace("{code}", code) for code in codes]
failures: list[str] = []

if len(set(codes)) != len(codes) or len(set(expected)) != len(expected):
    failures.append("the mapping's codes or links repeat")

pdf = pdfium.PdfDocument(args.pdf)
pages_needed = (len(codes) + 3) // 4
if len(pdf) != pages_needed:
    failures.append(f"{len(pdf)} pages, expected {pages_needed}")

for index in range(len(pdf)):
    w, h = pdf[index].get_size()
    if abs(w * MM_PER_PT - 210) > 0.5 or abs(h * MM_PER_PT - 297) > 0.5:
        failures.append(f"page {index + 1} is {w * MM_PER_PT:.1f} x {h * MM_PER_PT:.1f} mm, not A4 portrait")


def card_box(i: int, dpi: float) -> tuple[int, int, int, int]:
    pos = i % 4
    col, row = pos % 2, pos // 2
    px = dpi / 25.4
    return (round(col * CARD_W * px), round(row * CARD_H * px), round((col + 1) * CARD_W * px), round((row + 1) * CARD_H * px))


found: dict[int, list[str]] = {300: [], 100: []}
quiet_min: list[int] = []
module_mm: list[float] = []
px300 = 300 / 25.4
details: list[str] = []
for dpi in (300, 100):
    images = [pdf[p].render(scale=dpi / 72).to_pil().convert("L") for p in range(len(pdf))]
    for i, url in enumerate(expected):
        page = i // 4
        if page >= len(images):
            failures.append(f"{codes[i]}: no page {page + 1}")
            continue
        crop = images[page].crop(card_box(i, dpi))
        results = zxingcpp.read_barcodes(crop, formats=zxingcpp.BarcodeFormat.QRCode)
        texts = [r.text for r in results]
        found[dpi].append(texts[0] if len(texts) == 1 else "")
        if texts != [url]:
            failures.append(f"{dpi} dpi, page {page + 1} card {i % 4 + 1} ({codes[i]}): read {texts!r}, expected {url!r}")
        elif dpi == 300:
            r = results[0]
            extra = r.extra if isinstance(r.extra, dict) else json.loads(r.extra or "{}")
            details.append(f"{codes[i]:8} page {page + 1} card {i % 4 + 1}  version {extra.get('Version', '?')} EC {r.ec_level} "
                           f"(zxing UEC {extra.get('UEC', '?')})  {r.text}")
            if r.ec_level != EC_LEVEL or extra.get("Version") != VERSION:
                failures.append(f"{codes[i]}: version {extra.get('Version')} at {r.ec_level}, expected {VERSION} at {EC_LEVEL}")
            # The quiet zone: from just outside the symbol (a third of a module, past the edge's anti-aliasing) to 4
            # modules out, every pixel white.
            pos = r.position
            xs = [pos.top_left.x, pos.top_right.x, pos.bottom_left.x, pos.bottom_right.x]
            ys = [pos.top_left.y, pos.top_right.y, pos.bottom_left.y, pos.bottom_right.y]
            modules = 17 + 4 * int(extra.get("Version", "0"))
            module_px = (max(xs) - min(xs)) / modules if modules > 17 else 0
            if module_px <= 0:
                failures.append(f"{codes[i]}: can't size its modules")
            else:
                left, top, right, bottom = min(xs), min(ys), max(xs), max(ys)  # zxing's corners: the symbol's outer edges
                inner, outer = module_px / 3, 4 * module_px
                rings = [
                    (left - outer, top - outer, right + outer, top - inner),
                    (left - outer, bottom + inner, right + outer, bottom + outer),
                    (left - outer, top - outer, left - inner, bottom + outer),
                    (right + inner, top - outer, right + outer, bottom + outer),
                ]
                # Whole pixels inside each band (rounded inwards), so a neighbour's anti-aliasing isn't counted.
                darkest = min(crop.crop((math.ceil(b[0]), math.ceil(b[1]), math.floor(b[2]), math.floor(b[3]))).getextrema()[0] for b in rings)
                quiet_min.append(darkest)
                if darkest < 245:
                    failures.append(f"{codes[i]}: its quiet zone isn't white (darkest {darkest})")
                module_mm.append(module_px / px300)

    if dpi == 300:
        # Ink in the band between the cut guides and the safe inset of every card.
        px = dpi / 25.4
        for i in range(len(codes)):
            page = i // 4
            if page >= len(images):
                continue
            card = images[page].crop(card_box(i, dpi))
            cw, ch = card.size
            g, s = round(GUIDE_MM * px), round(SAFE_MM * px)
            bands = [(g, g, cw - g, s), (g, ch - s, cw - g, ch - g), (g, g, s, ch - g), (cw - s, g, cw - g, ch - g)]
            darkest = min(card.crop(b).getextrema()[0] for b in bands)
            if darkest < 245:
                failures.append(f"{codes[i]}: something prints within {SAFE_MM:g} mm of the card's edge (darkest {darkest})")

for dpi in (300, 100):
    if len(set(t for t in found[dpi] if t)) != len(codes):
        failures.append(f"{dpi} dpi: {len(set(t for t in found[dpi] if t))} distinct links read, expected {len(codes)}")

# Black and white: at 150 dpi, no pixel's red, green and blue differ by more than anti-aliasing's rounding (2), and each
# card's darkest pixel is black. The cut lines are blank from 10 mm inside the paper's edges (the marks are 7 mm).
ink_dpi = 150
ink_px = ink_dpi / 25.4
colour_max = 0
for index in range(len(pdf)):
    rgb = pdf[index].render(scale=ink_dpi / 72).to_pil().convert("RGB")
    r, g, b = rgb.split()
    spread = max(ImageChops.difference(r, g).getextrema()[1], ImageChops.difference(g, b).getextrema()[1],
                 ImageChops.difference(r, b).getextrema()[1])
    colour_max = max(colour_max, spread)
    if spread > 2:
        failures.append(f"page {index + 1}: coloured ink (channels differ by up to {spread})")
    grey = rgb.convert("L")
    for pos in range(4):
        i = index * 4 + pos
        if i >= len(codes):
            continue
        darkest = grey.crop(card_box(i, ink_dpi)).getextrema()[0]
        if darkest > 0:
            failures.append(f"{codes[i]}: its darkest ink is {darkest}, not black (0)")
    w, h = grey.size
    margin = round(10 * ink_px)
    lines = [(round(105 * ink_px) - 2, margin, round(105 * ink_px) + 3, h - margin),
             (margin, round(148.5 * ink_px) - 2, w - margin, round(148.5 * ink_px) + 3)]
    if min(grey.crop(box).getextrema()[0] for box in lines) < 250:
        failures.append(f"page {index + 1}: a cut line is drawn across the sheet (only its ends should be marked)")

fonts: set[str] = set()
for page in PdfReader(args.pdf).pages:
    resources = page.get("/Resources") or {}
    for font in (resources.get("/Font") or {}).values():
        font = font.get_object()
        descriptor = font.get("/FontDescriptor") or {}
        embedded = any(k in descriptor for k in ("/FontFile", "/FontFile2", "/FontFile3"))
        for sub in font.get("/DescendantFonts") or []:
            d = sub.get_object().get("/FontDescriptor") or {}
            embedded = embedded or any(k in d for k in ("/FontFile", "/FontFile2", "/FontFile3"))
        if font.get("/Subtype") == "/Type3":
            # Chrome draws outlined text (the label's ink stroke) as a Type 3 font: its glyphs are drawings in the PDF.
            embedded = True
            name = str(descriptor.get("/FontFamily", "?")).replace(" ", "") + " (Type 3)"
        else:
            name = str(font.get("/BaseFont", "?")).split("+")[-1]
        fonts.add(f"{name}{'' if embedded else ' (NOT embedded)'}")
stray = [f for f in fonts if not (f.startswith("Londrina") or f.startswith("Nunito")) or "NOT" in f]
if stray:
    failures.append(f"unexpected fonts: {sorted(stray)}")

print("\n".join(details))
print(f"fonts: {', '.join(sorted(fonts))}")
print(f"colour: channels differ by at most {colour_max} on any pixel (0 is pure grey); every card's darkest ink is black")
if quiet_min:
    print(f"quiet zones: {len(quiet_min)} checked 4 modules wide, darkest pixel {min(quiet_min)} (255 is white); "
          f"module {sum(module_mm) / len(module_mm):.3f} mm as read at 300 dpi")
print(f"300 dpi: {sum(1 for t in found[300] if t)}/{len(codes)} read; 100 dpi: {sum(1 for t in found[100] if t)}/{len(codes)} read")
if failures:
    print("FAILED:\n  " + "\n  ".join(failures), file=sys.stderr)
    sys.exit(1)
print(f"OK: {len(codes)} distinct codes, each its mapping's link at its card's place, at 300 and 100 dpi; quiet zones white; black and white only; cut marks only at the edges; fonts embedded; "
      f"nothing within {SAFE_MM:g} mm of a card's edge")
