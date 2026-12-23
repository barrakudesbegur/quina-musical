"""The sung sentences of a song (tools/prep/steps/lines.py) on made-up voices."""
from __future__ import annotations

import numpy as np

from steps import lines


def voice(*parts: tuple[float, float]) -> np.ndarray:
    """(seconds, dB) one after another."""
    return np.concatenate([np.full(int(round(sec / lines.HOP_SEC)), db) for sec, db in parts])


def test_a_breath_ends_a_line_and_a_short_gap_does_not():
    sung = voice((1, -80), (2, -15), (0.15, -60), (1, -15), (0.6, -70), (2, -15), (1, -80))
    assert lines.sung_lines(sung) == [[1.0, 4.15], [4.75, 6.75]]


def test_a_long_stretch_is_split_where_the_voice_dips_even_under_an_echo():
    sung = voice((4, -15), (0.2, -26), (4, -15))
    assert [round(b - a, 1) for a, b in lines.sung_lines(sung)] == [4.0, 4.0]
    assert len(lines.sung_lines(voice((8, -15)))) == 1, "one held note is one line"


def test_a_sentence_heard_by_ear_ends_on_the_breath_next_to_it():
    sung = voice((1, -80), (2, -15), (0.4, -70), (2, -15), (1, -80))
    assert lines.on_breaths([[1.2, 2.9], [3.5, 5.2]], sung) == [[0.9, 3.05], [3.3, 5.45]], "within a hop of it"
    assert lines.on_breaths([[1.0, 3.0]], np.zeros(0)) == [[1.0, 3.0]], "without its voice, as heard"
