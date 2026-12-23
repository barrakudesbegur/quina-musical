"""A hook's suggested lead-in (tools/prep/steps/lead_in.py) on made-up levels."""
from __future__ import annotations

import numpy as np

from steps import lead_in

BEATS = [k * 0.5 for k in range(120)]


def levels(sings: list[tuple[float, float]], band: list[tuple[float, float, float]] = ((0, 60, -20),)) -> dict[str, np.ndarray]:
    n = int(60 / lead_in.HOP_SEC)
    out = {part: np.full(n, lead_in.FLOOR_DB) for part in ("vocals", "drums", "bass", "other")}
    at = lambda sec: int(round(sec / lead_in.HOP_SEC))
    for a, b in sings:
        out["vocals"][at(a):at(b)] = -15
    for a, b, db in band:
        out["drums"][at(a):at(b)] = db
    return out


def test_it_starts_where_the_line_sung_into_the_hook_starts():
    sung = levels([(5, 12), (18.6, 30)])
    assert lead_in.suggest(sung, 20, BEATS) == round(1.4 + lead_in.AIR_SEC, 2)
    # A gap shorter than a breath is inside the line.
    assert lead_in.suggest(levels([(5, 12), (17, 19), (19.1, 30)]), 20, BEATS) == round(3 + lead_in.AIR_SEC, 2)


def test_a_line_that_starts_on_the_hook_leaves_the_lead_in_to_the_band():
    assert lead_in.suggest(levels([(20, 30)]), 20, BEATS) == lead_in.DEFAULT_SEC
    dropping = levels([(20, 30)], [(0, 20, -30), (20, 60, -12)])
    assert lead_in.suggest(dropping, 20, BEATS) == 2.0, "the last bar before the drop"


def test_a_nearly_silent_lead_in_is_kept_short():
    whisper = levels([(16, 20)], [(0, 20, -60), (20, 60, -10)])
    whisper["vocals"][int(16 / lead_in.HOP_SEC):int(20 / lead_in.HOP_SEC)] = -38
    assert lead_in.suggest(whisper, 20, BEATS) == 1.0, "two beats, not the four seconds of the line"


def test_singing_with_no_breath_in_reach_says_nothing():
    assert lead_in.suggest(levels([(5, 40)]), 20, BEATS) == lead_in.DEFAULT_SEC


def test_never_before_the_song_starts_nor_longer_than_the_most():
    assert lead_in.suggest(levels([]), 0.5, BEATS) == 0.5
    assert lead_in.suggest(levels([(14.2, 30)]), 20, BEATS) <= lead_in.MAX_SEC
