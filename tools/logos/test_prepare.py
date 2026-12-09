"""The logo preparation: its pixel work on small synthetic images, which businesses it prepares (the catalog and a
year's plan), and the repo's own catalog against its plans.

    tools/logos/.venv/bin/python -m unittest discover -s tools/logos
"""

import contextlib
import io
import json
import shutil
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

from prepare import (
    STICKER_RIM,
    CatalogError,
    contrast_on_white,
    hex_rgb,
    ink_in_boxes,
    key_luma,
    main,
    readable,
    recolor,
    remove_color,
    select,
    sticker_box,
    target_width,
    trim,
    unblend,
)

REPO = Path(__file__).resolve().parent.parent.parent

WHITE = np.array([1.0, 1.0, 1.0])


def canvas(h: int, w: int, rgb) -> np.ndarray:
    px = np.ones((h, w, 4))
    px[..., :3] = rgb
    return px


class Unblend(unittest.TestCase):
    def test_a_colour_unblended_from_its_ground_composites_back(self):
        rgb = np.array([[[0.6, 0.7, 0.8]]])
        bg = np.array([1.0, 1.0, 1.0])
        alpha = unblend(rgb, bg)
        colour = bg + (rgb - bg) / alpha[..., None]
        np.testing.assert_allclose(alpha[..., None] * colour + (1 - alpha[..., None]) * bg, rgb)

    def test_the_ground_itself_is_fully_transparent(self):
        self.assertEqual(unblend(np.array([[[0.2, 0.4, 0.6]]]), np.array([0.2, 0.4, 0.6]))[0, 0], 0)


class RemoveColour(unittest.TestCase):
    def setUp(self):
        # A black ring on white, with white inside the ring: an "O".
        self.px = canvas(40, 40, WHITE)
        y, x = np.mgrid[0:40, 0:40]
        r = np.hypot(x - 19.5, y - 19.5)
        self.px[(r > 8) & (r < 14), :3] = 0

    def test_edges_keeps_the_white_inside_the_logo(self):
        out = remove_color(self.px, WHITE, 0.1, everywhere=False)
        self.assertEqual(out[0, 0, 3], 0)  # the ground
        self.assertEqual(out[20, 20, 3], 1)  # the hole of the "O"
        self.assertEqual(out[20, 9, 3], 1)  # the ring

    def test_edges_clears_a_letters_counter_but_not_a_drawings_fill(self):
        # On 200×200 white: an "O" on the ground (its counter goes), and a big black frame whose white fill stays,
        # with an "O" drawn on that fill (its counter stays too, or the fill would have dark holes on a dark ground).
        px = canvas(200, 200, WHITE)
        y, x = np.mgrid[0:200, 0:200]

        def ring(cx, cy):
            r = np.hypot(x - cx, y - cy)
            px[(r > 5) & (r < 9), :3] = 0

        ring(30, 30)
        px[80:190, 80:190, :3] = 0
        px[86:184, 86:184, :3] = 1
        ring(135, 135)
        out = remove_color(px, WHITE, 0.1, everywhere=False)
        self.assertEqual(out[30, 30, 3], 0)  # the counter of the "O" on the ground
        self.assertEqual(out[100, 100, 3], 1)  # the frame's fill
        self.assertEqual(out[135, 135, 3], 1)  # the counter of the "O" on the fill

    def test_keep_white_keeps_the_patches_in_its_box_only(self):
        # Two "O"s on white: the left one's counter is in the keep box and stays; the right one's goes.
        px = canvas(200, 200, WHITE)
        y, x = np.mgrid[0:200, 0:200]
        for cx in (40, 160):
            r = np.hypot(x - cx, y - 100)
            px[(r > 5) & (r < 9), :3] = 0
        out = remove_color(px, WHITE, 0.1, everywhere=False, keep=[[0.0, 0.0, 0.5, 1.0]])
        self.assertEqual(out[100, 40, 3], 1)
        self.assertEqual(out[100, 160, 3], 0)

    def test_holes_zero_keeps_every_counter(self):
        px = canvas(200, 200, WHITE)
        y, x = np.mgrid[0:200, 0:200]
        r = np.hypot(x - 30, y - 30)
        px[(r > 5) & (r < 9), :3] = 0
        self.assertEqual(remove_color(px, WHITE, 0.1, everywhere=False, holes=0)[30, 30, 3], 1)

    def test_all_clears_the_colour_inside_too(self):
        out = remove_color(self.px, WHITE, 0.1, everywhere=True)
        self.assertEqual(out[20, 20, 3], 0)
        self.assertEqual(out[20, 9, 3], 1)


class Ink(unittest.TestCase):
    def test_light_ink_keeps_white_lettering_off_a_dark_ground(self):
        px = canvas(4, 4, [0.1, 0.1, 0.1])
        px[1:3, 1:3, :3] = 1
        out = key_luma(px, 60, 160, light=True)
        self.assertEqual(out[0, 0, 3], 0)
        self.assertEqual(out[1, 1, 3], 1)

    def test_recolouring_light_pixels_keeps_the_coloured_ones(self):
        px = canvas(1, 2, WHITE)
        px[0, 1, :3] = [0.9, 0.3, 0.5]  # a pink mark
        teal = hex_rgb("#225060")
        out = recolor(px, teal, "light")
        np.testing.assert_allclose(out[0, 0, :3], teal)
        np.testing.assert_allclose(out[0, 1, :3], [0.9, 0.3, 0.5])

    def test_boxes_turn_dark_grey_lettering_on_black_into_solid_ink_and_leave_the_rest(self):
        # Pàdel Indians (U273): a gold crest above, dark grey lettering below, on a black box. The cut leaves the
        # lettering half transparent; inside its box it turns solid black, the gold stays as cut.
        black = np.zeros(3)
        px = canvas(20, 20, black)
        px[2:7, 4:16, :3] = [0.72, 0.57, 0.26]  # gold
        px[12:17, 4:16, :3] = [0.25, 0.29, 0.27]  # the lettering's grey
        px[12:17, 3, :3] = [0.12, 0.14, 0.13]  # its antialiased edge, about half the lettering
        cut = remove_color(px, black, 0.1, everywhere=True)
        self.assertLess(cut[14, 8, 3], 0.7)  # half transparent as cut
        out = ink_in_boxes(cut, px, black, black, [[0, 0.5, 1, 1]], 0.1)
        np.testing.assert_allclose(out[14, 8], [0, 0, 0, 1], atol=1e-6)  # solid black
        self.assertGreater(out[14, 3, 3], 0)
        self.assertLess(out[14, 3, 3], 1)  # the edge still fades
        self.assertEqual(out[18, 8, 3], 0)  # the box's black stays out
        np.testing.assert_allclose(out[:10], cut[:10])  # the gold as cut

    def test_a_box_colour_too_light_for_white_is_darkened_until_it_reads(self):
        orange = hex_rgb("#f17201")
        self.assertLess(contrast_on_white(orange), 4.5)
        dark = readable(orange)
        self.assertGreaterEqual(contrast_on_white(dark), 4.5)
        np.testing.assert_allclose(dark / dark.max(), orange / orange.max())  # the same hue

    def test_a_dark_box_colour_is_kept(self):
        navy = hex_rgb("#2b354f")
        np.testing.assert_allclose(readable(navy), navy)


class Trim(unittest.TestCase):
    def test_trims_to_the_visible_pixels(self):
        px = np.zeros((10, 10, 4))
        px[3:5, 2:8, 3] = 1
        self.assertEqual(trim(px).shape[:2], (2, 6))

    def test_nothing_left_is_none(self):
        self.assertIsNone(trim(np.zeros((3, 3, 4))))

    def test_faint_specks_away_from_the_logo_dont_widen_it(self):
        # Can Pol, 9 Dec: a few near-invisible specks left by a photo's background kept a third of the file empty
        # below the logo, so everything that centres the file showed the logo too high.
        px = np.zeros((40, 40, 4))
        px[5:10, 5:20, 3] = 1
        px[35, 30, 3] = 0.12
        self.assertEqual(trim(px).shape[:2], (5, 15))

    def test_the_soft_edge_next_to_the_logo_stays(self):
        px = np.zeros((20, 20, 4))
        px[5:10, 5:10, 3] = 1
        px[10, 5:10, 3] = 0.1  # anti-aliased edge right under the logo
        self.assertEqual(trim(px).shape[:2], (6, 5))

    def test_a_logo_that_is_all_pale_is_still_trimmed_to_its_pixels(self):
        px = np.zeros((10, 10, 4))
        px[2:4, 3:6, 3] = 0.15
        self.assertEqual(trim(px).shape[:2], (2, 3))


class Sizing(unittest.TestCase):
    """The sizing numbers come from packages/ui/components/sticker-sizing.json, shared with Admin's sticker-sizing.ts."""

    def test_target_width_agrees_with_the_shared_samples(self):
        # The same samples apps/show/tests/ui/ds/sticker-sizing.test.ts checks the TypeScript port against.
        samples = json.loads((Path(__file__).parent / "sizing-samples.json").read_text())["samples"]
        for s in samples:
            self.assertAlmostEqual(target_width(s["width"], s["height"], s["density"]), s["targetWidth"], places=3)

    def test_the_rim_is_the_shared_one(self):
        shared = json.loads((Path(__file__).parent.parent.parent / "packages/ui/components/sticker-sizing.json").read_text())
        self.assertEqual(STICKER_RIM, shared["rim"])

    def test_sticker_box_measures_the_visible_box_and_its_density(self):
        px = np.zeros((20, 30, 4), dtype=np.uint8)
        px[5:15, 4:24, 3] = 255
        px[5:15, 4:14, 3] = 0
        px[5:15, 4:14, 3][:, 0] = 255
        w, h, density = sticker_box(Image.fromarray(px, "RGBA"))
        self.assertEqual((w, h), (20, 10))
        self.assertAlmostEqual(density, (10 * 10 + 10) / 200)


def business(id: str, file: str | None = None) -> dict:
    entry = {"id": id, "name": id.upper()}
    if file:
        entry["logo"] = {"file": file}
    return entry


def plan(*ids: str) -> dict:
    return {"sponsors": [{"id": id, "name": id.upper(), "logo": None} for id in ids]}


class Selection(unittest.TestCase):
    CATALOG = {"sources": {}, "businesses": [business("a", "s:a.png"), business("b", "s:b.png"), business("c")]}

    def test_a_plan_takes_only_its_sponsors_in_its_order(self):
        logos = select(self.CATALOG, plan("c", "a"))
        self.assertEqual([l.id for l in logos], ["c", "a"])
        self.assertIsNone(logos[0].file)  # no logo in the catalog: a name plate
        self.assertEqual(logos[1].file, "s:a.png")

    def test_a_plan_sponsor_missing_from_the_catalog_names_every_missing_id(self):
        with self.assertRaises(CatalogError) as caught:
            select(self.CATALOG, plan("a", "x", "y"))
        self.assertIn("x, y", str(caught.exception))

    def test_all_takes_every_business(self):
        self.assertEqual([l.id for l in select(self.CATALOG, None)], ["a", "b", "c"])

    def test_an_id_twice_in_the_catalog_is_an_error(self):
        with self.assertRaises(CatalogError):
            select({"sources": {}, "businesses": [business("a"), business("a")]}, None)


class RepoCatalog(unittest.TestCase):
    """data/businesses.json serves every plan in data/editions: a business joins a year with the plan's id."""

    def setUp(self):
        self.catalog = json.loads((REPO / "data/businesses.json").read_text())

    def test_every_plan_sponsor_is_in_the_catalog(self):
        plans = sorted((REPO / "data/editions").glob("*.plan.json"))
        self.assertTrue(plans)
        for path in plans:
            with self.subTest(plan=path.name):
                select(self.catalog, json.loads(path.read_text()))

    def test_every_logo_names_a_known_source(self):
        for logo in select(self.catalog, None):
            if logo.file:
                self.assertIn(logo.file.partition(":")[0], self.catalog["sources"], logo.id)


@unittest.skipUnless(shutil.which("node"), "the sticker needs node")
class Run(unittest.TestCase):
    """prepare.py end to end on a small catalog: three logos (black rings on white) and a business without one."""

    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir)
        (self.dir / "src").mkdir()
        y, x = np.mgrid[0:60, 0:80]
        ring = (np.hypot(x - 40, y - 30) > 14) & (np.hypot(x - 40, y - 30) < 24)
        for id in ("a", "b", "c"):
            px = np.full((60, 80, 3), 255, np.uint8)
            px[ring] = 0
            Image.fromarray(px).save(self.dir / "src" / f"{id}.png")
        catalog = {"sources": {"src": str(self.dir / "src")},
                   "businesses": [business("a", "src:a.png"), business("b", "src:b.png"), business("c", "src:c.png"), business("d")]}
        self.catalog = self.dir / "businesses.json"
        self.catalog.write_text(json.dumps(catalog))

    def run_main(self, *args: str) -> tuple[int, str]:
        err = io.StringIO()
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(err):
            code = main([str(self.catalog), *args])
        return code, err.getvalue()

    def plan_file(self, *ids: str) -> str:
        path = self.dir / "2031.plan.json"
        path.write_text(json.dumps(plan(*ids)))
        return str(path)

    def test_a_plan_prepares_only_its_sponsors(self):
        out = self.dir / "out"
        code, _ = self.run_main("--plan", self.plan_file("c", "d", "a"), "--out", str(out))
        self.assertEqual(code, 0)
        self.assertEqual(sorted(p.name for p in (out / "sticker").iterdir()), ["a.png", "c.png"])
        self.assertEqual(sorted(p.name for p in (out / "transparent").iterdir()), ["a.png", "c.png"])
        upload = json.loads((out / "upload.json").read_text())["sponsors"]
        self.assertEqual(upload, [{"id": "c", "logoFile": "sticker/c.png"}, {"id": "a", "logoFile": "sticker/a.png"}])
        report = (out / "report.md").read_text()
        self.assertIn("# Sponsor logos 2031", report)
        self.assertLess(report.index("(`c`)"), report.index("(`d`)"))
        self.assertLess(report.index("(`d`)"), report.index("(`a`)"))
        self.assertNotIn("(`b`)", report)

    def test_a_plan_sponsor_missing_from_the_catalog_stops_before_anything_is_written(self):
        out = self.dir / "out"
        code, err = self.run_main("--plan", self.plan_file("a", "x", "y"), "--out", str(out))
        self.assertEqual(code, 1)
        self.assertIn("x, y", err)
        self.assertFalse(out.exists())

    def test_all_prepares_every_business_and_no_upload_list(self):
        out = self.dir / "all"
        code, _ = self.run_main("--all", "--out", str(out))
        self.assertEqual(code, 0)
        self.assertEqual(sorted(p.name for p in (out / "sticker").iterdir()), ["a.png", "b.png", "c.png"])
        self.assertFalse((out / "upload.json").exists())
        self.assertIn("(`d`)", (out / "report.md").read_text())


if __name__ == "__main__":
    unittest.main()
