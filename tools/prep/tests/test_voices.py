"""The chime's step (tools/prep/voices.py): «Anunci»'s chime is the one name it prepares, and what it leaves behind. On
5 Dec 2026 the presenters took over the recorded voices ("we wont use the voice off recordings"): the index lists the
chime alone, and every other prepared file (the doors' countdown, the opening, the goodbye, the older round names) leaves
data/cache/voice/, while the user's recordings in data/media/voice/ stay. In a temp dir, with `prepare` stubbed: no
ffmpeg.
"""
from __future__ import annotations

import json

import numpy as np

import voices


def test_the_chime_is_the_one_name():
    assert voices.NAMES == ("chime",)


def test_the_chime_by_its_peak_and_its_placeholder_tones():
    tones = voices.placeholder()
    assert tones.shape[1] == 2 and 0.9 < len(tones) / voices.SR < 1.1, "two short tones, stereo"
    assert abs(20 * np.log10(np.max(np.abs(voices.level(tones * 3)))) - voices.PEAK_DBFS) < 1e-6


def test_the_voices_leave_the_index_and_the_cache_but_not_the_recordings(tmp_path, monkeypatch, capsys):
    cache, out, media = (tmp_path / d / "voice" for d in ("cache", "out", "media"))
    for folder in (cache, out, media):
        folder.mkdir(parents=True)
    monkeypatch.setattr(voices, "CACHE_DIR", cache)
    monkeypatch.setattr(voices, "OUT_DIR", out)
    monkeypatch.setattr(voices, "SOURCE_DIR", media)
    monkeypatch.setattr(voices.shutil, "which", lambda name: f"/usr/bin/{name}")
    monkeypatch.setattr(voices, "prepare", lambda name, force, previous: {
        "name": name, "durationSec": 6.0, "placeholder": False, "source": "data/media/voice/chime.wav"})
    # As on 4 Dec: the eight voices and the chime in the index with their files, a half-written file, and the recordings.
    gone = ["doors-60", "doors-45", "doors-30", "doors-15", "doors-5", "doors-3", "start", "goodbye"]
    rows = [{"name": n, "durationSec": 1.0, "placeholder": False, "source": None} for n in (*gone, "chime")]
    (out / "index.json").write_text(json.dumps({"schemaVersion": 1, "voices": rows}))
    for name in (*gone, "chime", "doors-60.tmp"):
        (cache / f"{name}.flac").write_bytes(b"fLaC")
    for name in (*gone, "chime"):
        (media / f"{name}.mp3").write_bytes(b"ID3")

    assert voices.main([]) == 0

    index = json.loads((out / "index.json").read_text())
    assert [v["name"] for v in index["voices"]] == ["chime"]
    assert sorted(p.name for p in cache.iterdir()) == ["chime.flac"]
    assert sorted(p.name for p in media.iterdir()) == sorted(f"{name}.mp3" for name in (*gone, "chime")), \
        "the user's recordings are never touched"
    said = capsys.readouterr().out
    assert "9 no longer played" in said and "goodbye" in said and "doors-60.tmp" in said
    # A second run has nothing to remove.
    assert voices.main([]) == 0
    assert "no longer played" not in capsys.readouterr().out
