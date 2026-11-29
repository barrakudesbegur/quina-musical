"""Writes tests/support/blend-golden.json, what stretch.py computes, for the Blend's TypeScript port to match.

- Real songs of the 2026 repertoire (their analysis and stems windows copied into the file): stretch.py's plan(),
  the meta and request block of a render(), and every Rubber Band call it makes (input length, output length,
  key frames, engine), with the Rubber Band call itself stubbed out. Reads data/ only.
- The synthetic song of tests/support/blend-synth.ts: rendered for real by stretch.py (native Rubber Band), each
  part's 16-bit samples hashed and summed per 0.1 s.

Everything is written to a temporary repertoire, never into data/. From the repo root:
    tools/prep/.venv/bin/python apps/show/tests/support/blend-fixtures.py
"""
from __future__ import annotations

import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

REPO = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(REPO / "tools" / "prep"))
import repertoire as repertoires  # noqa: E402
import stretch  # noqa: E402
from steps import rubberband as rb  # noqa: E402

OUT = Path(__file__).with_name("blend-golden.json")
REAL = "2026"
# (song, hook, A's BPM, bars, afterBars): direct, a pre-roll clamped at bar 0, double time, half time, unreachable.
REAL_CASES = [
    (11, "11-best-0", 122.17, 8, 1),
    (12, "12-best-0", 104.0, 8, 1),
    (5, "5-best-0", 133.0, 8, 1),
    (3, "3-best-0", 66.0, 8, 1),
    (18, "18-best-0", 186.0, 8, 1),
    (31, "31-best-0", 122.17, 8, 1),
]
SR = stretch.SR
BLOCK = 4800  # samples per checked block (0.1 s)


def blocks(channel: np.ndarray) -> list[list]:
    """Per 0.1 s of one channel's 16-bit samples: a hash prefix, their sum and the sum of their sizes."""
    out = []
    for i in range(0, len(channel), BLOCK):
        x = np.ascontiguousarray(channel[i:i + BLOCK]).astype("<i2")
        out.append([hashlib.sha256(x.tobytes()).hexdigest()[:12], int(x.astype(np.int64).sum()), int(np.abs(x.astype(np.int64)).sum())])
    return out


def manifest(folder: Path, name: str, data_dir: Path, cache_dir: Path) -> repertoires.Repertoire:
    night = repertoires.load(REAL)
    path = folder / f"{name}.json"
    path.write_text(json.dumps({"name": name, "songsJson": str(night.songs_json), "audioDir": str(night.audio_dir),
                                "dataDir": str(data_dir), "cacheDir": str(cache_dir), "overridesDir": str(folder / "overrides")}))
    return repertoires.load(str(path))


def plan_fields(p: dict) -> dict:
    sec = p["section"]
    return {
        "section": {"k0": sec["k0"], "k1": sec["k1"], "bars": sec["bars"], "afterBars": sec["afterBars"],
                    "beatsPerBar": [int(b) for b in sec["beatsPerBar"]], "totalBeats": sec["totalBeats"],
                    "localBpm": float(sec["localBpm"])},
        "choice": {k: p["choice"][k] for k in ("multiple", "ratio", "ok", "mode", "effectiveBpm")},
        "effectiveBpm": p["effectiveBpm"], "beatOut": p["beatOut"],
        "outDownbeats": [float(x) for x in p["outDownbeats"]], "outEnd": float(p["outEnd"]),
        "startSrc": float(p["startSrc"]), "endSrc": float(p["endSrc"]),
        "timeMap": [[float(o), float(s)] for o, s in p["timeMap"]],
        "gridBeats": [float(x) for x in p["gridBeats"]],
    }


def recorded_render(song: int, hook: str, to_bpm: float, bars: int, after: int, rep: repertoires.Repertoire) -> tuple[dict, list]:
    """render() with Rubber Band stubbed (zeros of the right length), one thread so the calls come in order."""
    calls = []

    def fake(audio, sample_rate, out_len, keyframes=None, engine="r3", **_):
        calls.append({"channels": int(audio.shape[0]), "inLen": int(audio.shape[1]), "outLen": int(out_len),
                      "keyframes": [[int(a), int(b)] for a, b in keyframes] if keyframes else None, "engine": engine})
        return np.zeros((audio.shape[0], out_len), dtype=np.float32)

    real_stretch, real_workers = rb.stretch, rb._workers
    rb.stretch, rb._workers = fake, (lambda: 1)
    try:
        result = stretch.render(song, hook, to_bpm, bars, after, stems=True, force=True, repertoire=rep)
    finally:
        rb.stretch, rb._workers = real_stretch, real_workers
    return result, calls


def render_fields(result: dict) -> dict:
    return {
        "request": {k: result["request"][k] for k in ("mode", "tempoMultiple", "targetBeatSec", "startSec", "firstDownbeatSec", "hookSec", "endSec")},
        "durationSec": result["output"]["durationSec"], "downbeatsSec": result["output"]["downbeatsSec"],
        "beatsSec": result["output"]["beatsSec"], "timeMap": result["timeMap"]["points"],
        "stemsWindow": result["stems"].get("window"), "parts": result["parts"],
    }


def anchors(p: dict) -> dict:
    """render()'s sample positions, as it computes them before stretching."""
    start, end = int(np.floor(p["startSrc"] * SR)), int(np.ceil(p["endSrc"] * SR))
    ctx = int(round(stretch.CONTEXT_SEC * SR)) + 1
    a0 = start - ctx
    db, out_db = p["section"]["downbeats"], p["outDownbeats"]
    return {"startSample": start, "endSample": end, "a0": a0, "a1": end + ctx,
            "src": (np.concatenate([[p["startSrc"]], db[1:-1], [p["endSrc"]]]) * SR - a0).tolist(),
            "out": (np.concatenate([[0.0], out_db[1:-1], [p["outEnd"]]]) * SR).tolist()}


def case(song: int, hook: str, to_bpm: float, bars: int, after: int, rep: repertoires.Repertoire) -> dict:
    entry = {"song": song, "hook": hook, "toBpm": to_bpm, "bars": bars, "afterBars": after}
    try:
        p = stretch.plan(song, hook, to_bpm, bars, after, repertoire=rep)
    except stretch.StretchError as err:
        return {**entry, "error": str(err)}
    result, calls = recorded_render(song, hook, to_bpm, bars, after, rep)
    return {**entry, "plan": plan_fields(p), "anchors": anchors(p), "render": render_fields(result), "calls": calls}


def analysis_subset(a: dict) -> dict:
    return {"songId": a["songId"], "source": {"durationSec": a["source"]["durationSec"]}, "tempo": {"bpm": a["tempo"]["bpm"]},
            "beats": a["beats"], "downbeats": a["downbeats"], "downbeatBeatIndex": a["downbeatBeatIndex"],
            "hooks": [{"id": h["id"], "downbeatIndex": h.get("downbeatIndex"), "valid": bool(h.get("valid"))} for h in a["hooks"]]}


def real_songs(tmp: Path) -> list[dict]:
    night = repertoires.load(REAL)
    cache = tmp / "real-cache"
    for song, *_ in REAL_CASES:
        (cache / str(song)).mkdir(parents=True, exist_ok=True)
        (cache / str(song) / "mix.flac").symlink_to(night.mix_flac(song))
    rep = manifest(tmp, "blendreal", night.data_dir, cache)
    songs = {}
    for song, *_ in REAL_CASES:
        stems_meta = json.loads((night.stems_dir / f"{song}.json").read_text())
        songs[song] = {"analysis": analysis_subset(stretch.load_analysis(song, rep)),
                       "stemsMeta": {k: stems_meta[k] for k in ("schemaVersion", "songId", "sampleRate", "stems", "stemGain", "windows")}}
    return [{**case(*c, rep), **songs[c[0]]} for c in REAL_CASES]


def synthetic(tmp: Path) -> list[dict]:
    dump = tmp / "synth-dump"
    subprocess.run(["node", str(REPO / "apps/show/tests/support/blend-synth.ts"), "--dump", str(dump)], check=True)
    song = json.loads((dump / "song.json").read_text())
    sid = song["analysis"]["songId"]
    data, cache = tmp / "synth-data", tmp / "synth-cache"
    (data / "analysis").mkdir(parents=True)
    (data / "stems").mkdir()
    (cache / str(sid) / "stems").mkdir(parents=True)
    (data / "analysis" / f"{sid}.json").write_text(json.dumps(song["analysis"]))
    window = song["stemsMeta"]["windows"][0]["startSample"]
    meta = {**song["stemsMeta"], "pathTemplate": str(cache / str(sid) / "stems" / "{stem}.{startSample}.flac")}
    (data / "stems" / f"{sid}.json").write_text(json.dumps(meta))

    def write(name: str, target: Path) -> None:
        pcm = np.frombuffer((dump / f"{name}.s16").read_bytes(), dtype="<i2").reshape(-1, 2)
        sf.write(str(target), pcm, SR, subtype="PCM_16")

    write("mix", cache / str(sid) / "mix.flac")
    for stem in ("drums", "bass", "vocals"):
        write(stem, cache / str(sid) / "stems" / f"{stem}.{window}.flac")
    rep = manifest(tmp, "blendsynth", data, cache)
    cases = []
    for req in song["requests"]:
        args = (sid, req["hookId"], req["toBpm"], req["bars"], req["afterBars"])
        entry = case(*args, rep)
        result = stretch.render(*args, stems=True, force=True, repertoire=rep)  # native Rubber Band, for real
        folder = Path(result["dir"])
        native = {}
        for part in ("drums", "bass", "vocals"):
            pcm, _ = sf.read(str(folder / f"{part}.flac"), dtype="int16", always_2d=True)
            native[part] = {"length": int(pcm.shape[0]), "blocks": [blocks(ch) for ch in pcm.T]}
        cases.append({**entry, "native": native, "clippedSamples": result["clippedSamples"]})
    return cases


def main() -> int:
    with tempfile.TemporaryDirectory(prefix="blend-fixtures-") as tmp:
        golden = {
            "about": "tests/support/blend-fixtures.py: tools/prep/stretch.py's plans, renders and Rubber Band calls (Rubber Band "
                     "4.0.0, native) for the Blend's TypeScript port (engine/src/audio/stretch/)",
            "real": real_songs(Path(tmp)),
            "synthetic": synthetic(Path(tmp)),
        }
    # NumPy scalars (the plan's floats and bools) as the Python values they hold.
    OUT.write_text(json.dumps(golden, separators=(",", ":"), default=lambda x: x.item()) + "\n")
    print(f"wrote {OUT.relative_to(REPO)} ({OUT.stat().st_size // 1024} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
