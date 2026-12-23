"""The sung lines of a song: where each sentence starts and ends, from the separated voice's level every HOP_SEC.

A transition that takes the song away in the middle of one sounds like a mistake («'Cos I can—»), so the engine lets the
line finish (plan/lines.ts). A line is singing between two breaths. Echo and backing voices fill many of the breaths, so a
stretch too long to be one sentence is split where the voice dips deepest, as long as it really dips.
"""
from __future__ import annotations

import numpy as np

from steps.lead_in import SINGS_AT_LEAST_DB, SINGS_UNDER_LOUD_DB

HOP_SEC = 0.05
# Singers breathe between sentences for about this long; between words it's shorter.
BREATH_SEC = 0.3
# A shorter sound is an ad-lib or the separation's leak, not a line.
LINE_AT_LEAST_SEC = 0.35


# No sentence is longer than this: a longer stretch hides a breath.
LONGEST_SEC = 5.0
# A dip this far under the voice on both sides of it is a breath (dB), and this far in from either end.
DIP_DB = 7.0
EDGE_SEC = 0.8


def _split(level: np.ndarray, first: int, last: int) -> list[tuple[int, int]]:
    """Hops [first, last) as sentences: cut at the deepest dip while it's too long for one."""
    edge = int(round(EDGE_SEC / HOP_SEC))
    if (last - first) * HOP_SEC <= LONGEST_SEC or last - first <= 2 * edge:
        return [(first, last)]
    inside = level[first:last]
    # How deep each hop is under the loudest voice of the second before it and the second after it, whichever is quieter.
    reach = int(round(1.0 / HOP_SEC))
    depth = np.array([min(inside[max(0, k - reach):k].max(), inside[k + 1:k + 1 + reach].max()) - inside[k] for k in range(edge, len(inside) - edge)])
    k = int(np.argmax(depth))
    if depth[k] < DIP_DB:
        return [(first, last)]
    low = first + edge + k
    # The breath: every hop round the lowest one that is nearly as low.
    floor = level[low] + 3.0
    a, b = low, low + 1
    while a > first and level[a - 1] <= floor:
        a -= 1
    while b < last and level[b] <= floor:
        b += 1
    return [*_split(level, first, a), *_split(level, b, last)]


def sung_lines(vocals: np.ndarray) -> list[list[float]]:
    """[start, end] of every line, in seconds."""
    if not len(vocals):
        return []
    threshold = max(float(np.percentile(vocals, 95)) - SINGS_UNDER_LOUD_DB, SINGS_AT_LEAST_DB)
    sings = np.flatnonzero(vocals > threshold)
    if not len(sings):
        return []
    breaks = np.flatnonzero(np.diff(sings) * HOP_SEC > BREATH_SEC + HOP_SEC / 2)
    starts, ends = np.r_[sings[0], sings[breaks + 1]], np.r_[sings[breaks], sings[-1]] + 1
    # Smoothed a little: one quiet hop inside a word is no breath.
    smooth = np.convolve(np.pad(vocals.astype(float), 1, mode="edge"), np.ones(3) / 3, mode="valid")
    lines = [line for a, b in zip(starts, ends) for line in _split(smooth, int(a), int(b))]
    return [[round(a * HOP_SEC, 2), round(b * HOP_SEC, 2)] for a, b in lines if (b - a) * HOP_SEC >= LINE_AT_LEAST_SEC]


def on_breaths(heard: list[list[float]], vocals: np.ndarray) -> list[list[float]]:
    """Sentences heard by ear (tools/listen/lines.ts), each edge on the breath next to it: the quietest hop near it, or
    where the voice comes up out of it."""
    if not len(vocals):
        return heard
    reach = int(round(0.3 / HOP_SEC))
    smooth = np.convolve(np.pad(vocals.astype(float), 1, mode="edge"), np.ones(3) / 3, mode="valid")

    def quiet(sec: float, before: int, after: int) -> float:
        k = int(round(sec / HOP_SEC))
        a, b = max(0, k - before), min(len(smooth), k + after + 1)
        if a >= b:
            return sec
        near = smooth[a:b] + 0.6 * np.abs(np.arange(a, b) - k)  # the nearer of two breaths
        return round((a + int(np.argmin(near))) * HOP_SEC, 2)

    out = []
    for start, end in heard:
        a, b = quiet(start, reach, 1), quiet(end, 2, reach)
        out.append([a, b] if b - a >= LINE_AT_LEAST_SEC else [start, end])
    return out
