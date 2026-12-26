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

    def windowed(hooks: list[float], bars: list[float] = downbeats, turns: list[float] = [], model=no_model) -> dict:
        tagged = [*((sec, "best") for sec in hooks), *((sec, "secondary") for sec in turns)]
        (tmp_path / "analysis" / "7.json").write_text(json.dumps({"downbeats": bars, "hooks": [{"valid": True, "downbeatSec": sec, "tag": tag} for sec, tag in tagged]}))
        stems.process(repertoire, 7, model, ARGS)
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


def spans(rec: dict) -> list[tuple[float, float]]:
    return [(w["startSec"], w["endSec"]) for w in rec["windows"]]


def test_a_turn_hook_gets_a_short_window_of_its_own(song):
    rec = song.windowed([120.0], turns=[60.0, 150.0, 175.0, 5.0])
    # 150 is inside the best hook's (88 to 168) only up to 168, so it has its own, joined with 175's; 5 is inside the intro's.
    assert spans(rec) == [(0, 30), (45.5, 82), (88, 168), (135.5, 197)]
    assert len(list(song.folder.iterdir())) == 12


def test_a_turn_from_the_songs_start_makes_the_intros_window_longer(song):
    assert spans(song.windowed([120.0], turns=[14.0])) == [(0, 36), (88, 168)], "one file starts at 0"


def test_new_turns_leave_the_stored_files_as_they_are(song):
    class Model:
        """The same song, separated again: every sample one step off."""
        torch, device, model_sr = SimpleNamespace(__version__="0"), "cpu", stems.SR

        def __call__(self, mix, seed):
            made = {name: (q.astype(np.float32) + 1) / 32768 / stems.STEM_GAIN for name, q in song.parts.items()}
            return {**made, "other": mix - sum(made.values())}

    song.windowed([120.0])
    before = {p.name: p.read_bytes() for p in song.folder.iterdir()}
    rec = song.windowed([120.0], turns=[60.0], model=Model)
    after = {p.name: p.read_bytes() for p in song.folder.iterdir()}
    assert spans(rec) == [(0, 30), (45.5, 82), (88, 168)]
    assert {name: after[name] for name in before} == before and len(after) == 9
    song.windowed([120.0], turns=[60.0])  # all there: nothing is separated again
    song.windowed([120.0])  # nor when a turn goes: its window stays, unused
