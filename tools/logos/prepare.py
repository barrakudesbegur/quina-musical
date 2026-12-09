"""Prepare sponsor logos: each one as its original, a transparent logo and the sticker the screens make.

    tools/logos/.venv/bin/python tools/logos/prepare.py data/businesses.json --plan data/editions/2026.plan.json
    tools/logos/.venv/bin/python tools/logos/prepare.py data/businesses.json --all
    … [--only id,id…] [--out DIR]

The catalog (data/businesses.json) has every business once, across years: under the id the plans use, its name, the
file its logo comes from and how to clean it (`logo`), and its public pages (`links`, not read here). A year's plan
(data/editions/<year>.plan.json) says which of them sponsor that year. With --plan, only the plan's sponsors are
prepared, in the plan's order (a plan sponsor the catalog lacks is an error); with --all, every business in the
catalog (the library for future years, never uploaded). The originals are only read. For each business it writes,
under --out (default temp/logos-<year>, from the plan's file name, or temp/logos-all):

- original/<id>.<ext>: the source file, byte for byte (only its name changes);
- transparent/<id>.png: the logo alone on transparency, trimmed to its pixels, at the source's resolution;
- sticker/<id>.png: the die-cut sticker made from it by packages/ui/components/die-cut.ts (through die-cut-cli.ts; the
  same code Admin runs on a logo added later), at the common scale: the file the projector and the phones show as it
  is, every sticker at one zoom (D328, D336);
- comparison.png (and comparison-<n>.png pages): original, transparent and sticker side by side for every business;
- report.md: what was done to each logo and what to look at; with --plan, upload.json: the list
  `npm run edition -- logos` takes, each sponsor's sticker file (sticker/<id>.png, relative to the list), which the
  screens show as it is (D328).

How a logo is cleaned (the `logo` of its catalog entry; every field but `file` is optional):
- `file`: "<source>:<file name>", a source being a folder named in the catalog's `sources`. No `logo`: still missing,
  so the screens show the business's name on a plate.
- `crop`: [left, top, right, bottom], fractions of the source (0–1), applied first (a business card's phone numbers,
  a photo's surroundings).
- `background`:
  - "keep": the file is already transparent; only trimmed (the default when its border is transparent);
  - "edges": the background colour is removed where it touches the border, and in the letters' counters (the
    holes of D, A, B, O, P, R: enclosed patches up to `holes` of the image whose ink also touches the outside), so
    the same colour elsewhere inside the logo stays (the default for a plain border). The logo's antialiased edge is
    unblended from the background, not cut, so the transparent logo has no halo on a dark ground;
  - "all": the background colour is removed everywhere, as a colour-to-alpha (a logo printed on a coloured box: the
    box goes, the ink stays, each pixel unblended from the box's colour);
  - "light-ink" / "dark-ink": for a box that isn't one colour (a photo, a gradient, a watercolour): the ink is
    whatever is lighter (or darker) than the ground, its opacity ramped on luminance between `luma` [low, high]
    (0–255).
- `mask`: "ellipse": after the background, keep only the ellipse inscribed in the (cropped) image (a round badge).
- `erase`: [[left, top, right, bottom], …], fractions of the (cropped) image made transparent: stray bits a crop can't
  reach without cutting a letter (Ca l'Angie: a rubber band above its last «e»).
- `color`: the background colour as "#rrggbb", if the border's median isn't it.
- `tolerance`: how far from the background colour still counts as background (0–1 of the channel range; default .1).
- `holes`: the biggest enclosed patch "edges" clears, as a share of the image (default .02; 0 keeps every one).
- `keepWhite`: [[left, top, right, bottom], …], fractions of the (cropped) image: enclosed patches centred in a box
  always stay. For a logo whose letters are white outlined in a colour in one part only (Motos V. Roses: MOTOS is
  white letters, ROSÉS purple ones whose holes go).
- `ink`: recolours the logo once it's cut out (the user, 28 Nov: logos printed in white on a box are cut out and
  recoloured, so they read on the sticker's white): {"color": "#rrggbb" | "box", "pixels": "all" | "light",
  "boxes": [[left, top, right, bottom], …]}. "box" is the removed background's colour, darkened only as far as it
  needs to read on white (contrast 4.5:1, its hue kept); "light" recolours only the whitish pixels and keeps the
  coloured ones. `boxes` (fractions of the cropped image) recolours only what is inside them, as solid ink: lettering
  in a dark grey on a black box is so near the box's colour that the cut leaves it half transparent (a pale grey once
  recoloured), so inside a box a pixel is opaque once it is as far from the removed background as the box's lettering
  itself. Pàdel Indians (the user, 3 Dec, U273: "only change the color of the text to black"): its two lines of grey
  lettering turn black, its gold crest and rules stay as cut.
- `sticker`: how the white backing is cut, when the default outline doesn't suit the logo. Only these files have it
  so far: the screens cut every logo the plain way until die-cut.ts is told per sponsor.
  - {"shape": "convex"}: the backing fills the cut's convex hull (the user, 28 Nov: Zig Zag's open circle "has like a
    bite");
  - {"reach": 0.2}: a wider closing than die-cut's 6 % of the longer side, so dips are bridged by curves, not straight
    lines (Cambra Clinic's top "a big dip", La Petite "feels like a T and i preffer a V"; convex "too regular").
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps
from scipy import ndimage
from scipy.spatial import ConvexHull

REPO = Path(__file__).resolve().parent.parent.parent
DIE_CUT_CLI = Path(__file__).resolve().parent / "die-cut-cli.ts"

TOLERANCE = 0.10  # max channel difference from the background colour that still counts as background
EDGE_BAND = 0.004  # the band unblended round an "edges" cut, as a share of the longer side (at least 2 px)
NOISE = (0.06, 0.45)  # colour-to-alpha: below the first, background (JPEG noise); above the second, fully opaque
# Every sticker file is at one common scale, so the screens show them all at one zoom (the user, 28 Nov: "always
# proportional to each other", "adjust the sizes of each so they look visually uniform"), with the same rim in pixels.
# Each sticker's size is the "logo soup" normalisation (Dan Paquette's proportional formula with Logo Soup's density
# compensation, github.com/johannschopplich/logo-soup, its defaults), measured on the sticker itself:
#   width = ratio^shape × base × clamp((densityRef / density)^densityExp, 0.5, 2),
# ratio = the sticker's width ÷ height, density = its opacity summed over its box ÷ the box's area. So every box has
# about the same area, a solid, boxy sticker comes out a little smaller and a sparse one a little bigger. The numbers
# live in packages/ui/components/sticker-sizing.json, which Admin's sticker-sizing.ts reads too, so a logo added in
# Admin on the night gets the same size and rim.
SIZING = json.loads((REPO / "packages" / "ui" / "components" / "sticker-sizing.json").read_text())
STICKER_BASE = SIZING["base"]  # px: a round sticker (density π/4) comes out about 455 px across
STICKER_SHAPE = SIZING["shape"]  # 0: equal widths, 1: equal heights, 0.5: equal areas
STICKER_DENSITY_REF = SIZING["densityRef"]
STICKER_DENSITY_EXP = SIZING["densityExp"]  # Logo Soup's densityFactor 0.5 × densityDampening 0.5
STICKER_DENSITY_CLAMP = tuple(SIZING["densityClamp"])
STICKER_BOX_ALPHA = SIZING["boxAlpha"]  # the opacity above which a pixel counts in the sticker's visible box
STICKER_RIM = SIZING["rim"]  # px, round every sticker
SMALL_SIDE = 400  # a source whose longer side is under this is reported as small
INK_CONTRAST = 4.5  # a recoloured box colour is darkened until it reads on white at least this well (WCAG AA)
NEAR_WHITE = 0.94  # a background at least this light in every channel is taken as pure white
HOLES = 0.02  # "edges" also clears enclosed background patches up to this share of the image (letters' counters)


@dataclass
class Logo:
    id: str
    name: str
    file: str | None = None
    crop: list[float] | None = None
    mask: str | None = None
    erase: list[list[float]] | None = None
    background: str | None = None
    color: str | None = None
    tolerance: float = TOLERANCE
    holes: float = HOLES
    keepWhite: list[list[float]] | None = None
    luma: list[float] = field(default_factory=lambda: [60.0, 160.0])
    ink: dict | None = None
    sticker: dict | None = None
    note: str | None = None


@dataclass
class Done:
    logo: Logo
    source: Path | None = None
    background: str | None = None
    notes: list[str] = field(default_factory=list)
    source_size: tuple[int, int] | None = None
    size: tuple[int, int] | None = None


# ---------- pixels (floats 0–1, H×W×4 straight alpha) ----------


def hex_rgb(value: str) -> np.ndarray:
    value = value.lstrip("#")
    return np.array([int(value[i : i + 2], 16) / 255 for i in (0, 2, 4)])


def rgb_hex(rgb: np.ndarray) -> str:
    return "#" + "".join(f"{round(float(c) * 255):02x}" for c in rgb)


def border_of(a: np.ndarray) -> np.ndarray:
    return np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])


def border_color(px: np.ndarray) -> np.ndarray:
    b = border_of(px)
    opaque = b[b[:, 3] > 0.5]
    return np.median((opaque if len(opaque) else b)[:, :3], axis=0)


def unblend(rgb: np.ndarray, bg: np.ndarray) -> np.ndarray:
    """Colour-to-alpha: the least opacity that, over `bg`, gives each pixel's colour."""
    up = np.where(rgb > bg, (rgb - bg) / np.maximum(1 - bg, 1e-6), 0)
    down = np.where(rgb < bg, (bg - rgb) / np.maximum(bg, 1e-6), 0)
    return np.clip(np.maximum(up, down).max(axis=2), 0, 1)


def ramp(x: np.ndarray, low: float, high: float) -> np.ndarray:
    t = np.clip((x - low) / max(high - low, 1e-6), 0, 1)
    return t * t * (3 - 2 * t)


def over_bg(rgb: np.ndarray, bg: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    """The colour that, at `alpha` over `bg`, gives `rgb` back (the unblended colour)."""
    safe = np.maximum(alpha, 1e-6)[..., None]
    return np.clip(bg + (rgb - bg) / safe, 0, 1)


def counters(near: np.ndarray, outside: np.ndarray, holes: float, keep: list[list[float]] | None = None) -> np.ndarray:
    """The background-coloured holes inside letters (the counters of D, A, B, O, P, R…): each enclosed patch of the
    background colour smaller than `holes` of the image, whose surrounding ink also touches the outside. A bigger
    patch (a badge's band, a drawing's fill) stays, and so do the counters of letters drawn on such a fill."""
    if holes <= 0:
        return np.zeros_like(near)
    ink = ~near
    ink_labels, _ = ndimage.label(ink)
    on_outside = set(np.unique(ink_labels[ndimage.binary_dilation(outside, iterations=2) & ink]).tolist()) - {0}
    patches, n = ndimage.label(near & ~outside)
    floor = holes * near.size
    out = np.zeros_like(near)
    for i, box in enumerate(ndimage.find_objects(patches), start=1):
        if box is None:
            continue
        grown = tuple(slice(max(s.start - 3, 0), s.stop + 3) for s in box)
        patch = patches[grown] == i
        if patch.sum() > floor:
            continue
        cy = (box[0].start + box[0].stop) / 2 / near.shape[0]
        cx = (box[1].start + box[1].stop) / 2 / near.shape[1]
        if any(l <= cx <= r and t <= cy <= b for l, t, r, b in keep or []):
            continue
        ring = ndimage.binary_dilation(patch, iterations=2) & ~patch
        around = ink_labels[grown][ring]
        around = around[around > 0]
        # Most of the ink round it, not all: a JPEG's noise leaves specks inside a counter that are ink of their own.
        if around.size and np.isin(around, list(on_outside)).mean() >= 0.9:
            out[grown] |= patch
    return out


def remove_color(px: np.ndarray, bg: np.ndarray, tolerance: float, everywhere: bool, holes: float = HOLES,
                 keep: list[list[float]] | None = None) -> np.ndarray:
    rgb, alpha0 = px[..., :3], px[..., 3]
    # Everywhere, the tolerance is the noise floor: a box's JPEG noise and texture go, not only its exact colour.
    opacity = ramp(unblend(rgb, bg), max(NOISE[0], tolerance) if everywhere else NOISE[0], NOISE[1])
    if everywhere:
        alpha = opacity
    else:
        near = np.abs(rgb - bg).max(axis=2) < tolerance
        labels, _ = ndimage.label(near)
        touching = np.unique(border_of(labels))
        region = np.isin(labels, touching[touching > 0])
        region |= counters(near, region, holes, keep)
        band = max(2, round(max(px.shape[:2]) * EDGE_BAND))
        edge = ndimage.binary_dilation(region, iterations=band) & ~region
        alpha = np.where(region, 0.0, np.where(edge, opacity, 1.0))
    out = px.copy()
    out[..., :3] = np.where((alpha < 1)[..., None], over_bg(rgb, bg, alpha), rgb)
    out[..., 3] = alpha * alpha0
    return out


def key_luma(px: np.ndarray, low: float, high: float, light: bool) -> np.ndarray:
    level = (px[..., :3] @ np.array([0.2126, 0.7152, 0.0722])) * 255  # luminance (Rec. 709)
    alpha = ramp(level, low, high) if light else 1 - ramp(level, low, high)
    out = px.copy()
    out[..., 3] = alpha * px[..., 3]
    return out


def despeckle(px: np.ndarray) -> np.ndarray:
    """Drop specks a colour key leaves in a JPEG's noise: islands far smaller than any letter."""
    solid = px[..., 3] > 0.1
    labels, n = ndimage.label(solid)
    if n < 2:
        return px
    sizes = ndimage.sum(solid, labels, index=np.arange(1, n + 1))
    floor = max(6, px.shape[0] * px.shape[1] * 0.00001)
    small = np.isin(labels, np.flatnonzero(sizes < floor) + 1)
    out = px.copy()
    out[..., 3] = np.where(small, 0, out[..., 3])
    return out


def contrast_on_white(rgb: np.ndarray) -> float:
    linear = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    return 1.05 / (float(linear @ np.array([0.2126, 0.7152, 0.0722])) + 0.05)


def readable(rgb: np.ndarray, contrast: float = INK_CONTRAST) -> np.ndarray:
    """The colour, darkened only as far as it takes to read on the sticker's white (its hue kept)."""
    k = 1.0
    while contrast_on_white(rgb * k) < contrast and k > 0:
        k -= 0.01
    return rgb * max(k, 0)


def recolor(px: np.ndarray, color: np.ndarray, which: str) -> np.ndarray:
    out = px.copy()
    rgb = px[..., :3]
    if which == "all":
        weight = np.ones(rgb.shape[:2])
    else:  # the whitish pixels only: light and unsaturated
        light = ramp(rgb.min(axis=2), 0.62, 0.82)
        saturation = rgb.max(axis=2) - rgb.min(axis=2)
        weight = light * (1 - ramp(saturation, 0.10, 0.25))
    out[..., :3] = rgb * (1 - weight[..., None]) + color * weight[..., None]
    return out


def ink_in_boxes(cut: np.ndarray, source: np.ndarray, bg: np.ndarray | None, color: np.ndarray, boxes: list[list[float]],
                 low: float) -> np.ndarray:
    """`ink` with `boxes`: inside each box (fractions of the cropped image) the logo takes `color` as solid ink, the rest
    stays as cut. With a removed background (`bg`), a pixel inside is opaque once it is as far from it as the box's
    lettering (the 90th percentile of the box's inked pixels' distance, from the source before the cut), fading out
    below that from `low` as the cut does; a pixel the cut left out (a speck, an erased part) stays out."""
    out = cut.copy()
    h, w = cut.shape[:2]
    distance = unblend(source[..., :3], bg) if bg is not None else None
    for l, t, r, b in boxes:
        ys, xs = slice(round(t * h), round(b * h)), slice(round(l * w), round(r * w))
        out[ys, xs, :3] = color
        if distance is None:
            continue
        box = distance[ys, xs]
        inked = box[box > low]
        if not inked.size:
            continue
        level = max(float(np.percentile(inked, 90)), low + 1e-3)
        out[ys, xs, 3] = np.where(cut[ys, xs, 3] > 0, ramp(box, low, level) * source[ys, xs, 3], 0)
    return out


def ellipse_mask(px: np.ndarray) -> np.ndarray:
    h, w = px.shape[:2]
    y, x = np.mgrid[0:h, 0:w]
    d = np.hypot((x + 0.5 - w / 2) / (w / 2), (y + 0.5 - h / 2) / (h / 2))
    out = px.copy()
    out[..., 3] *= np.clip((1 - d) * min(w, h) / 2 + 0.5, 0, 1)
    return out


# What counts when trimming: the logo is the pixels at least this opaque; fainter ones count only within TRIM_PAD
# pixels of it (its anti-aliased edge). So a few near-invisible specks a cleaned photo leaves far from the logo don't
# keep empty canvas round it (Can Pol, 9 Dec: a third of its file empty below the logo, so it sat high wherever the
# file was centred: the logo sheets, the collage, the sticker).
TRIM_SOLID = 0.2
TRIM_PAD = 3


def trim(px: np.ndarray) -> np.ndarray | None:
    alpha = px[..., 3]
    visible = alpha > 8 / 255
    if not visible.any():
        return None
    solid = alpha > TRIM_SOLID
    if not solid.any():  # an all-pale logo: its own pixels are the logo
        solid = visible
    h, w = alpha.shape
    ys, xs = np.nonzero(solid)
    t, b = max(ys.min() - TRIM_PAD, 0), min(ys.max() + TRIM_PAD + 1, h)
    l, r = max(xs.min() - TRIM_PAD, 0), min(xs.max() + TRIM_PAD + 1, w)
    ys, xs = np.nonzero(visible[t:b, l:r])
    return px[t + ys.min() : t + ys.max() + 1, l + xs.min() : l + xs.max() + 1]


def to_image(px: np.ndarray) -> Image.Image:
    return Image.fromarray(np.round(np.clip(px, 0, 1) * 255).astype(np.uint8))


# ---------- one logo ----------


def clean(logo: Logo, path: Path, done: Done) -> np.ndarray | None:
    image = ImageOps.exif_transpose(Image.open(path)).convert("RGBA")
    done.source_size = image.size
    px = np.asarray(image).astype(np.float64) / 255
    if logo.crop:
        h, w = px.shape[:2]
        l, t, r, b = logo.crop
        px = px[round(t * h) : round(b * h), round(l * w) : round(r * w)]
        done.notes.append("cropped")
    source = px
    background = logo.background
    if background is None:
        border = border_of(px)
        background = "keep" if (border[:, 3] < 0.1).mean() > 0.5 else "edges"
    done.background = background
    bg = hex_rgb(logo.color) if logo.color else border_color(px)
    if not logo.color and bg.min() > NEAR_WHITE:
        # A JPEG's "white" (#fdfdfd): unblending from it would turn every brighter speck of noise opaque.
        bg = np.ones(3)
    if background in ("edges", "all"):
        px = remove_color(px, bg, logo.tolerance, everywhere=background == "all", holes=logo.holes, keep=logo.keepWhite)
        done.notes.append(f"background {rgb_hex(bg)} removed ({'everywhere' if background == 'all' else 'from the edges'})")
    elif background in ("light-ink", "dark-ink"):
        px = key_luma(px, logo.luma[0], logo.luma[1], light=background == "light-ink")
        done.notes.append(f"{background} keyed between {logo.luma[0]:.0f} and {logo.luma[1]:.0f}")
    elif background != "keep":
        raise ValueError(f"{logo.id}: unknown background {background!r}")
    if logo.mask == "ellipse":
        px = ellipse_mask(px)
        done.notes.append("cut round")
    if logo.erase:
        h, w = px.shape[:2]
        px = px.copy()
        for l, t, r, b in logo.erase:
            px[round(t * h) : round(b * h), round(l * w) : round(r * w), 3] = 0
        done.notes.append(f"{len(logo.erase)} part(s) erased")
    if background != "keep":
        px = despeckle(px)
    if logo.ink:
        color = readable(bg) if logo.ink.get("color", "box") == "box" else hex_rgb(logo.ink["color"])
        boxes = logo.ink.get("boxes")
        if boxes:
            removed = bg if background in ("edges", "all") else None
            # the cut's own noise floor (remove_color's)
            low = max(NOISE[0], logo.tolerance) if background == "all" else NOISE[0]
            px = ink_in_boxes(px, source, removed, color, boxes, low)
            done.notes.append(f"recoloured {len(boxes)} box(es) to {rgb_hex(color)}, solid")
        else:
            which = logo.ink.get("pixels", "all")
            px = recolor(px, color, which)
            done.notes.append(f"recoloured {'every pixel' if which == 'all' else 'the white'} to {rgb_hex(color)}")
    px = trim(px)
    if px is None:
        done.notes.append("EMPTY after cleaning: LOOK")
        return None
    done.size = (px.shape[1], px.shape[0])
    if max(done.source_size) < SMALL_SIDE:
        done.notes.append(f"small source ({done.source_size[0]}×{done.source_size[1]}): find a bigger one")
    return px


def convex_backing(stuck: Image.Image, supersample: int = 4) -> Image.Image:
    """The sticker with its white backing filling the cut's convex hull (antialiased), the logo untouched on top."""
    solid = np.asarray(stuck)[..., 3] > 127
    ys, xs = np.nonzero(solid)
    points = np.column_stack([xs, ys]).astype(np.float64) + 0.5
    hull = points[ConvexHull(points).vertices]
    big = Image.new("L", (stuck.width * supersample, stuck.height * supersample), 0)
    ImageDraw.Draw(big).polygon([tuple(p * supersample) for p in hull], fill=255)
    alpha = big.resize(stuck.size, Image.Resampling.LANCZOS)
    backing = Image.new("RGBA", stuck.size, (255, 255, 255, 0))
    backing.putalpha(alpha)
    return Image.alpha_composite(backing, stuck)


def die_cut(logo: Image.Image, work: Path, rim: float, reach: float | None) -> Image.Image:
    """packages/ui/components/die-cut.ts on one logo (rim and reach as shares of its longer side)."""
    raw_in, raw_out = work / "in.rgba", work / "out.rgba"
    raw_in.write_bytes(logo.tobytes())
    args = [str(rim)] + ([str(reach)] if reach else [])
    result = subprocess.run(
        ["node", str(DIE_CUT_CLI), str(raw_in), str(logo.width), str(logo.height), str(raw_out), *args],
        check=True, capture_output=True, text=True,
    )
    size = json.loads(result.stdout)
    return Image.frombytes("RGBA", (size["width"], size["height"]), raw_out.read_bytes())


def sticker_box(stuck: Image.Image) -> tuple[int, int, float]:
    """The sticker's visible box (width, height) and its density: the opacity summed over the box ÷ the box's area."""
    alpha = np.asarray(stuck)[..., 3].astype(np.float64) / 255
    ys, xs = np.nonzero(alpha > STICKER_BOX_ALPHA)
    box = alpha[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]
    return box.shape[1], box.shape[0], float(box.sum() / box.size)


def target_width(width: int, height: int, density: float) -> float:
    ratio = width / height
    low, high = STICKER_DENSITY_CLAMP
    scale = min(high, max(low, (STICKER_DENSITY_REF / density) ** STICKER_DENSITY_EXP))
    return ratio**STICKER_SHAPE * STICKER_BASE * scale


def sticker(transparent: Image.Image, work: Path, reach: float | None = None, shape: str | None = None) -> Image.Image:
    """The logo's sticker at the common scale: a STICKER_RIM rim, sized by target_width (measured on the sticker)."""
    if shape not in (None, "convex"):
        raise ValueError(f"unknown sticker shape {shape!r}")
    w, h = transparent.size
    k = target_width(w, h, SIZING["firstDensity"]) / w
    for _ in range(SIZING["rounds"]):
        logo = transparent.resize((max(1, round(w * k)), max(1, round(h * k))), Image.Resampling.LANCZOS)
        stuck = die_cut(logo, work, STICKER_RIM / max(logo.size), reach)
        if shape == "convex":
            stuck = convex_backing(stuck)
        bw, bh, density = sticker_box(stuck)
        want = target_width(bw, bh, density)
        if abs(bw / want - 1) < SIZING["tolerance"]:
            break
        # The rim stays STICKER_RIM px, so only the logo inside scales: aim the logo's width at the box's target.
        k *= max(want - 2 * STICKER_RIM, 1) / max(bw - 2 * STICKER_RIM, 1)
    return stuck


def together(stickers: list[tuple[str, Image.Image]], out: Path, zoom: float = 0.5, width: int = 2600) -> Path:
    """Every sticker at the common scale (× zoom), in rows on the projector's navy, each with its name under it, to
    judge their sizes side by side."""
    gap, pad, label = 34, 36, 30
    try:
        font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 17)
    except OSError:
        font = ImageFont.load_default()
    scaled = [(name, s.resize((round(s.width * zoom), round(s.height * zoom)), Image.Resampling.LANCZOS)) for name, s in stickers]
    rows, row, x = [], [], pad
    for item in scaled:
        if row and x + item[1].width > width - pad:
            rows.append(row)
            row, x = [], pad
        row.append(item)
        x += item[1].width + gap
    if row:
        rows.append(row)
    height = pad * 2 + sum(max(s.height for _, s in r) + label for r in rows) + gap * (len(rows) - 1)
    sheet = Image.new("RGBA", (width, height), NAVY + (255,))
    draw = ImageDraw.Draw(sheet)
    y = pad
    for r in rows:
        tall = max(s.height for _, s in r)
        x = (width - (sum(s.width for _, s in r) + gap * (len(r) - 1))) // 2
        for name, s in r:
            sheet.alpha_composite(s, (x, y + (tall - s.height) // 2))
            text = name if draw.textlength(name, font=font) <= s.width + gap - 6 else name[: max(4, int(len(name) * (s.width + gap) / draw.textlength(name, font=font)) - 2)] + "…"
            draw.text((x + s.width / 2, y + tall + 8), text, fill=(170, 178, 214), font=font, anchor="mt")
            x += s.width + gap
        y += tall + label + gap
    path = out / "stickers-together.png"
    sheet.convert("RGB").save(path, optimize=True)
    return path


# ---------- the comparison sheet ----------

TILE_W, TILE_H, LABEL_H, GAP = 240, 170, 40, 6
NAVY = (22, 28, 64)  # the projector's ground


def checker(w: int, h: int, cell: int = 10) -> Image.Image:
    # Tinted light and dark squares: leftover white or grey shows on both, a halo on the dark ones.
    board = Image.new("RGB", (w, h), (206, 226, 246))
    draw = ImageDraw.Draw(board)
    for y in range(0, h, cell):
        for x in range((y // cell) % 2 * cell, w, cell * 2):
            draw.rectangle((x, y, x + cell - 1, y + cell - 1), fill=(92, 102, 132))
    return board


def framed(image: Image.Image | None, ground: Image.Image, text: str | None = None, font=None) -> Image.Image:
    cell = ground.copy()
    if image is not None:
        thumb = ImageOps.contain(image.convert("RGBA"), (cell.width - 16, cell.height - 16), Image.Resampling.LANCZOS)
        cell.paste(thumb, ((cell.width - thumb.width) // 2, (cell.height - thumb.height) // 2), thumb)
    elif text:
        ImageDraw.Draw(cell).text((12, cell.height // 2 - 8), text, fill=(150, 40, 40), font=font)
    return cell


def comparison(rows: list[tuple[Done, Image.Image | None, Image.Image | None, Image.Image | None]], out: Path, per_page: int = 15) -> list[Path]:
    try:
        font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 14)
        small = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 12)
    except OSError:
        font = small = ImageFont.load_default()
    cols = 3
    cell_w = 3 * TILE_W + 2 * GAP
    cell_h = TILE_H + LABEL_H
    head = 30

    def page(items, title: str) -> Image.Image:
        nrows = (len(items) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * cell_w + (cols + 1) * 24, head + nrows * (cell_h + 18) + 12), (246, 244, 238))
        draw = ImageDraw.Draw(sheet)
        draw.text((24, 8), title, fill=(40, 40, 40), font=font)
        for i, (done, original, transparent, stuck) in enumerate(items):
            x = 24 + (i % cols) * (cell_w + 24)
            y = head + (i // cols) * (cell_h + 18)
            light = Image.new("RGB", (TILE_W, TILE_H), (255, 255, 255))
            sheet.paste(framed(original, light, "no logo yet", font), (x, y))
            sheet.paste(framed(transparent, checker(TILE_W, TILE_H)), (x + TILE_W + GAP, y))
            sheet.paste(framed(stuck, Image.new("RGB", (TILE_W, TILE_H), NAVY)), (x + 2 * (TILE_W + GAP), y))
            look = any("LOOK" in n or "small" in n for n in done.notes) or not done.source
            draw.text((x, y + TILE_H + 4), f"{done.logo.name}  ·  {done.logo.id}{'  !' if look else ''}", fill=(20, 20, 20), font=font)
            info = f"{done.background or 'missing'}"
            if done.source_size:
                info += f"  ·  source {done.source_size[0]}×{done.source_size[1]}"
            draw.text((x, y + TILE_H + 22), info, fill=(110, 110, 110), font=small)
        return sheet

    title = "original  ·  transparent (on light and dark squares)  ·  sticker (on the projector's navy)"
    whole = page(rows, title)
    paths = [out / "comparison.png"]
    whole.save(paths[0], optimize=True)
    for n, start in enumerate(range(0, len(rows), per_page), 1):
        path = out / f"comparison-{n}.png"
        page(rows[start : start + per_page], f"{title}  ·  page {n}").save(path, optimize=True)
        paths.append(path)
    return paths


# ---------- which businesses ----------


class CatalogError(Exception):
    """The catalog can't serve the selection: the ids it lacks, or repeats."""


def logo_of(business: dict) -> Logo:
    """A catalog entry as the logo to prepare: its id and name, and its `logo` settings (none: still missing)."""
    return Logo(id=business["id"], name=business["name"], **business.get("logo", {}))


def select(catalog: dict, plan: dict | None) -> list[Logo]:
    """The logos to prepare: a plan's sponsors, in the plan's order, each from its catalog entry (the same id), or every
    business in the catalog when there's no plan. A plan sponsor the catalog lacks is an error that names them all."""
    businesses: dict[str, dict] = {}
    repeated = []
    for business in catalog["businesses"]:
        if business["id"] in businesses:
            repeated.append(business["id"])
        businesses[business["id"]] = business
    if repeated:
        raise CatalogError(f"in the catalog twice: {', '.join(repeated)}")
    if plan is None:
        return [logo_of(b) for b in catalog["businesses"]]
    missing = [s["id"] for s in plan["sponsors"] if s["id"] not in businesses]
    if missing:
        raise CatalogError(f"plan sponsors not in the catalog (add each with the plan's id): {', '.join(missing)}")
    return [logo_of(businesses[s["id"]]) for s in plan["sponsors"]]


# ---------- main ----------


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("catalog", help="the businesses' catalog: data/businesses.json")
    which = parser.add_mutually_exclusive_group(required=True)
    which.add_argument("--plan", help="a year's plan (data/editions/<year>.plan.json): only its sponsors, in its order")
    which.add_argument("--all", action="store_true", help="every business in the catalog (the library; never uploaded)")
    parser.add_argument("--out")
    parser.add_argument("--only", help="comma-separated business ids (the comparison then shows only these)")
    args = parser.parse_args(argv)
    catalog_path = Path(args.catalog)
    catalog = json.loads(catalog_path.read_text())
    plan_path = Path(args.plan) if args.plan else None
    try:
        logos = select(catalog, json.loads(plan_path.read_text()) if plan_path else None)
    except CatalogError as error:
        print(error, file=sys.stderr)
        return 1
    edition = plan_path.name.split(".")[0] if plan_path else "all"
    sources = {key: (REPO / folder) for key, folder in catalog["sources"].items()}
    out = Path(args.out) if args.out else REPO / "temp" / f"logos-{edition}"
    for folder in sources.values():
        if out.resolve() == folder.resolve():
            print("--out must not be a source folder: the originals are kept as they are", file=sys.stderr)
            return 1
    only = set(args.only.split(",")) if args.only else None
    unknown = (only or set()) - {l.id for l in logos}
    if unknown:
        print(f"not {'in the plan' if plan_path else 'in the catalog'}: {', '.join(sorted(unknown))}", file=sys.stderr)
        return 1
    if not shutil.which("node"):
        print("needs node (the sticker is made by packages/ui/components/die-cut.ts)", file=sys.stderr)
        return 1
    for sub in ("original", "transparent", "sticker"):
        (out / sub).mkdir(parents=True, exist_ok=True)

    rows = []
    if plan_path:
        title, scope = f"Sponsor logos {edition}", f"the sponsors of `{plan_path}`, in its order"
    else:
        title, scope = "Business logos: all", "every business (the library for future years; never uploaded)"
    report = [f"# {title}", "", f"From `{catalog_path}`: {scope}. Folders: original/, transparent/, sticker/.", ""]
    upload = []
    with tempfile.TemporaryDirectory() as tmp:
        for logo in logos:
            if only and logo.id not in only:
                continue
            done = Done(logo)
            original = transparent = stuck = None
            if logo.file:
                key, _, name = logo.file.partition(":")
                path = sources[key] / name
                if not path.is_file():
                    done.notes.append(f"source file not found: {logo.file}: LOOK")
                else:
                    done.source = path
                    for old in (out / "original").glob(f"{logo.id}.*"):
                        old.unlink()
                    ext = (path.suffix or "." + (Image.open(path).format or "img")).lower()
                    shutil.copyfile(path, out / "original" / f"{logo.id}{ext}")
                    original = ImageOps.exif_transpose(Image.open(path)).convert("RGBA")
                    px = clean(logo, path, done)
                    if px is not None:
                        transparent = to_image(px)
                        transparent.save(out / "transparent" / f"{logo.id}.png", optimize=True)
                        settings = logo.sticker or {}
                        stuck = sticker(transparent, Path(tmp), settings.get("reach"), settings.get("shape"))
                        if settings:
                            done.notes.append("sticker " + ", ".join(f"{k} {v}" for k, v in settings.items()))
                        stuck.save(out / "sticker" / f"{logo.id}.png", optimize=True)
                        upload.append({"id": logo.id, "logoFile": f"sticker/{logo.id}.png"})
            else:
                done.notes.append("no logo yet")
            if logo.note:
                done.notes.append(logo.note)
            rows.append((done, original, transparent, stuck))
            source = f"`{logo.file}`" if logo.file else "—"
            size = f"{done.source_size[0]}×{done.source_size[1]} → {done.size[0]}×{done.size[1]}" if done.size and done.source_size else ""
            report.append(f"- **{logo.name}** (`{logo.id}`): {source} {size}. {'; '.join(done.notes)}.")
            print(f"{logo.id:28} {done.background or '-':10} {'; '.join(done.notes)}")

    paths = comparison(rows, out)
    paths.append(together([(r[0].logo.name, r[3]) for r in rows if r[3] is not None], out))
    if not only:
        (out / "report.md").write_text("\n".join(report) + "\n")
        if plan_path:
            (out / "upload.json").write_text(json.dumps({"sponsors": upload}, indent=2) + "\n")
    print(f"\n{len(rows)} {'sponsors' if plan_path else 'businesses'}, {sum(1 for r in rows if r[2] is not None)} logos → {out}\n{paths[0]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
