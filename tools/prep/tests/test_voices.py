"""The voice cues' step (tools/prep/voices.py): the names it prepares, and what it leaves behind. On 4 Dec 2026 the user
dropped the round names and the Descans line ("the others will be done by the presenters") and the rounds' fanfare ("We
dont need a fanfare before the intro"): the index lists only today's names, in the protocol's order, and the dropped
names' prepared files leave data/cache/voice/, while the user's recordings in data/media/voice/ stay. In a temp dir,
with `prepare` stubbed: no ffmpeg or `say`.
"""
from __future__ import annotations

import json

import voices


def test_the_names_are_the_doors_countdown_the_opening_the_goodbye_and_the_chime():
    assert voices.NAMES == ("doors-60", "doors-45", "doors-30", "doors-15", "doors-5", "doors-3", "start", "goodbye",
                            "chime")


def test_a_name_no_longer_played_leaves_the_index_and_the_cache_but_not_the_recordings(tmp_path, monkeypatch, capsys):
    cache, out, media = (tmp_path / d / "voice" for d in ("cache", "out", "media"))
    for folder in (cache, out, media):
        folder.mkdir(parents=True)
    monkeypatch.setattr(voices, "CACHE_DIR", cache)
    monkeypatch.setattr(voices, "OUT_DIR", out)
    monkeypatch.setattr(voices, "SOURCE_DIR", media)
    monkeypatch.setattr(voices.shutil, "which", lambda name: f"/usr/bin/{name}")
    monkeypatch.setattr(voices, "prepare", lambda name, force, previous: {
        "name": name, "durationSec": 2.0, "placeholder": name in voices.LEADS, "source": None})
    # As before 4 Dec: dropped names in the index with their files, a half-written file, and a recording of one.
    dropped = ["round-1", "round-desgraciat", "descans-2min", "fanfare"]
    rows = [{"name": n, "durationSec": 1.0, "placeholder": True, "source": None} for n in (*dropped, *voices.NAMES)]
    (out / "index.json").write_text(json.dumps({"schemaVersion": 1, "voices": rows}))
    for name in (*dropped, *voices.NAMES, "doors-60.tmp"):
        (cache / f"{name}.flac").write_bytes(b"fLaC")
    (media / "round-1.mp3").write_bytes(b"ID3")

    assert voices.main([]) == 0

    index = json.loads((out / "index.json").read_text())
    assert [v["name"] for v in index["voices"]] == list(voices.NAMES)
    assert sorted(p.name for p in cache.iterdir()) == sorted(f"{name}.flac" for name in voices.NAMES)
    assert (media / "round-1.mp3").read_bytes() == b"ID3", "the user's recordings are never touched"
    said = capsys.readouterr().out
    assert "5 no longer played" in said and "fanfare" in said and "doors-60.tmp" in said
    # A second run has nothing to remove.
    assert voices.main([]) == 0
    assert "no longer played" not in capsys.readouterr().out
