"""The show's windowed parts cut out of a whole song's (tools/prep/stems.py), with no model: made-up parts."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
import soundfile as sf

import stems

SEC = 200
ARGS = SimpleNamespace(force=False, full=False, model="htdemucs", max_gb=4.0, compression=0.0)


def sha(downbeats: list[float]) -> str:
    return hashlib.sha256(json.dumps(downbeats).encode()).hexdigest()[:16]


@pytest.fixture
def song(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(stems, "MIN_FREE_BYTES", 0)
    n = SEC * stems.SR
    rng = np.random.default_rng(1)
    parts = {name: np.repeat(rng.integers(-3000, 3000, (n // 100, 2)), 100, axis=0).astype(np.int16) for name in stems.KEEP}
    cache = tmp_path / "cache"
    (cache / "7" / "stems").mkdir(parents=True)
    (tmp_path / "analysis").mkdir()
    (tmp_path / "stems").mkdir()
    mix = sum(q.astype(np.int32) for q in parts.values()) * 2 + 500
    sf.write(cache / "7" / "mix.flac", mix.astype(np.int16), stems.SR, compression_level=0.0)
    for name, q in parts.items():
        sf.write(cache / "7" / "stems" / f"{name}.0.flac", q, stems.SR, compression_level=0.0)
    repertoire = SimpleNamespace(cache_dir=cache, analysis_dir=tmp_path / "analysis", stems_dir=tmp_path / "stems",
                                 mix_flac=lambda _: cache / "7" / "mix.flac", stems_cache=lambda _: cache / "7" / "stems")
    st = (cache / "7" / "mix.flac").stat()
    downbeats = [float(t) for t in range(0, SEC, 2)]
    whole = {"model": "htdemucs", "mode": "full", "stemGain": stems.STEM_GAIN, "windows": stems.compute_windows({}, n, True), "warning": None,
             "bars": {name: [-1.0] for name in stems.ALL}, "lines": [[1.0, 2.0]], "timing": {"separateSec": 20.0}, "bytes": 1,
             "source": {"size": st.st_size, "mtimeNs": st.st_mtime_ns, "downbeatsSha": sha(downbeats)}}
    (tmp_path / "stems" / "7.json").write_text(json.dumps(whole))

    def windowed(hooks: list[float], bars: list[float] = downbeats) -> dict:
        (tmp_path / "analysis" / "7.json").write_text(json.dumps({"downbeats": bars, "hooks": [{"valid": True, "downbeatSec": sec} for sec in hooks]}))
        stems.process(repertoire, 7, no_model, ARGS)
        return json.loads((tmp_path / "stems" / "7.json").read_text())

    return SimpleNamespace(parts=parts, folder=cache / "7" / "stems", windowed=windowed, whole=whole)


def no_model():
    raise AssertionError("separated again")


def test_the_shows_windows_are_the_whole_songs_samples(song):
    rec = song.windowed([120.0])
    assert [(w["startSec"], w["endSec"]) for w in rec["windows"]] == [(0, 30), (88, 168)] and rec["mode"] == "windowed"
    assert rec["lines"] == [[1.0, 2.0]] and rec["bars"] == song.whole["bars"], "its sentences and measurements stay"
    assert len(list(song.folder.iterdir())) == 6, "the whole-song files are gone"
    for name, q in song.parts.items():
        for w in rec["windows"]:
            a, length = w["startSample"], w["lengthSamples"]
            assert np.array_equal(sf.read(song.folder / f"{name}.{a}.flac", dtype="int16")[0], q[a:a + length])


def test_moved_bars_are_measured_again(song):
    rec = song.windowed([120.0], [float(t) for t in range(1, SEC, 2)])
    assert {len(bars) for bars in rec["bars"].values()} == {SEC // 2 - 1}
    assert rec["bars"]["other"][3] == pytest.approx(stems.db(500 / 32768), abs=0.01), "the mix less the parts"


def test_a_song_with_windowed_parts_only_is_separated_when_its_hook_moves(song):
    song.windowed([120.0])
    assert song.windowed([120.0])["windows"][1]["startSec"] == 88, "nothing to do"
    with pytest.raises(AssertionError, match="separated again"):
        song.windowed([60.0])
