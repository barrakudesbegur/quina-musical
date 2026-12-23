"""A hook's suggested lead-in (tools/prep/steps/lead_in.py) on made-up levels."""
from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
import soundfile as sf

import levels as levels_step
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


def test_a_hook_nobody_set_a_lead_in_for_gets_the_one_the_hook_editor_shows(tmp_path: Path):
    file = tmp_path / "7.json"
    doc = levels_step.document(7, levels([(5, 12), (18.6, 30)]), BEATS, True)
    file.write_text(json.dumps(doc))
    hooks = [{"downbeatSec": 20.1}, {"downbeatSec": 20.0, "leadInSec": 0.0}, {"downbeatSec": 0.4}, {"valid": False}]
    lead_in.fill(hooks, file, BEATS)
    assert hooks[0]["leadInSec"] == doc["leadIn"][40] == round(1.4 + lead_in.AIR_SEC, 2), "the nearest beat's"
    assert hooks[1]["leadInSec"] == 0.0, "one set by hand stays, zero included"
    assert hooks[2]["leadInSec"] <= 0.4, "never before the song starts"
    assert hooks[3] == {"valid": False}
    # Beats changed since the file was made: asked again, on the beats of now.
    other = [{"downbeatSec": 20.0}]
    lead_in.fill(other, file, BEATS[:-1])
    assert other[0]["leadInSec"] == hooks[0]["leadInSec"]
    missing = [{"downbeatSec": 20.0}]
    lead_in.fill(missing, tmp_path / "none.json", BEATS)
    assert missing == [{"downbeatSec": 20.0}], "no file, no lead-in: it plays as it did"


def test_whole_song_levels_survive_the_shows_windowed_parts(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    sr, sec = 8000, 12
    beats = [k * 0.5 for k in range(sec * 2)]
    rng = np.random.default_rng(1)
    sounds = {part: rng.normal(0, 0.05, (sr * sec, 2)).astype("float32") for part in (*levels_step.PARTS, "other")}
    cache, data = tmp_path / "cache", tmp_path / "data"
    for folder in (cache, data / "stems", data / "analysis"):
        folder.mkdir(parents=True)
    sf.write(cache / "mix.flac", sum(sounds.values()), sr)
    repertoire = SimpleNamespace(data_dir=data, song_cache=lambda _: cache, stems_cache=lambda _: cache)
    monkeypatch.setattr(levels_step.repertoires, "load", lambda _: repertoire)

    def separated(start: int, end: int) -> None:
        for part in levels_step.PARTS:
            sf.write(cache / f"{part}.{start * sr}.flac", sounds[part][start * sr:end * sr] * 0.5, sr)
        (data / "stems" / "7.json").write_text(json.dumps({"sampleRate": sr, "stemGain": 0.5, "lengthSamples": sr * sec, "stems": list(levels_step.PARTS),
                                                           "windows": [{"startSample": start * sr, "lengthSamples": (end - start) * sr}]}))

    def written(on: list[float]) -> dict:
        (data / "analysis" / "7.json").write_text(json.dumps({"beats": on}))
        levels_step.write_song("any", 7)
        return json.loads((data / "levels" / "7.json").read_text())

    (data / "levels").mkdir()
    separated(4, 8)
    part = written(beats)
    assert not part["whole"] and part["parts"]["vocals"][0] == lead_in.FLOOR_DB, "windowed parts only: silent outside"
    separated(0, sec)
    whole = written(beats)
    assert whole["whole"] and min(whole["parts"]["vocals"]) > -40, "a whole song replaces them"
    separated(4, 8)
    assert written(beats) == whole, "the windowed parts take nothing away"
    shorter = written(beats[:-1])
    assert shorter["parts"] == whole["parts"] and len(shorter["leadIn"]) == len(beats) - 1, "new beats: only the suggestions"
