"""Where a song sings, drums and rests, for the hook editor and for a hook's suggested lead-in.

    tools/prep/.venv/bin/python tools/prep/levels.py [--repertoire NAME|PATH] [--song N ...] [--force]

Reads the separated parts (tools/prep/stems.py, whole songs with --full; outside a stored window a part is silent, -90).
Levels made from a whole song (`whole`) are never made again from the show's windowed parts, which hold only the seconds
round its hooks: only their suggested lead-ins are, when the beats changed.
Writes <dataDir>/levels/<id>.json: each part's level every HOP_SEC, and the suggested lead-in for a hook at each beat
(steps/lead_in.py). The Mac app has no Python, so the page reads the suggestions from here.
It also writes the song's sung sentences into <dataDir>/stems/<id>.json (`lines`), which the engine reads: the ones heard by
ear (tools/listen/lines.ts, kept in data/repertoires/<name>/lines.json), on the voice's breaths; else the voice's own.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import soundfile as sf

sys.path.insert(0, str(Path(__file__).parent))
import repertoire as repertoires  # noqa: E402
from steps import lead_in, lines  # noqa: E402
from steps.output import write_text_if_changed  # noqa: E402

PARTS = ("vocals", "drums", "bass")


def rms_db(signal: np.ndarray, hop: int) -> np.ndarray:
    n = len(signal) // hop
    if not n:
        return np.zeros(0)
    blocks = signal[: n * hop].reshape(n, hop, -1)
    return 10 * np.log10(np.maximum(np.mean(np.square(blocks), axis=(1, 2)), 1e-9))


def song_levels(repertoire: repertoires.Repertoire, song_id: int, stems: dict) -> dict[str, np.ndarray]:
    """Each part's level per hop over the whole song. `other` is the mix less the stored parts."""
    sr = stems["sampleRate"]
    hop = round(lead_in.HOP_SEC * sr)
    mix, _ = sf.read(repertoire.song_cache(song_id) / "mix.flac", dtype="float32", always_2d=True)
    n = len(mix) // hop
    out = {part: np.full(n, lead_in.FLOOR_DB) for part in (*PARTS, "other")}
    for window in stems["windows"]:
        start = window["startSample"]
        rest = mix[start: start + window["lengthSamples"]].copy()
        first = -(-start // hop)  # the first whole hop inside the window
        skip = first * hop - start
        for part in PARTS:
            if part not in stems["stems"]:
                continue
            signal, _ = sf.read(repertoire.stems_cache(song_id) / f"{part}.{start}.flac", dtype="float32", always_2d=True)
            signal = signal / stems["stemGain"]
            size = min(len(rest), len(signal))
            rest[:size] -= signal[:size]
            level = rms_db(signal[skip:], hop)
            out[part][first: first + len(level)] = level[: n - first]
        level = rms_db(rest[skip:], hop)
        out["other"][first: first + len(level)] = level[: n - first]
    return {part: np.maximum(level, lead_in.FLOOR_DB) for part, level in out.items()}


def document(song_id: int, levels: dict[str, np.ndarray], beats: list[float], whole: bool) -> dict:
    return {
        "schemaVersion": 1, "songId": song_id, "hopSec": lead_in.HOP_SEC, "whole": whole,
        "parts": {part: [int(round(float(x))) for x in level] for part, level in levels.items()},
        "leadIn": [lead_in.suggest(levels, sec, beats) for sec in beats],
        "beats": beats_sha(beats),
    }


def beats_sha(beats: list[float]) -> str:
    """Which beats the suggestions are for."""
    return hashlib.sha256(json.dumps(beats).encode()).hexdigest()[:16]


def is_whole(stems: dict) -> bool:
    """The parts hold the whole song, not only the seconds round its hooks."""
    return any(w["startSample"] == 0 and w["lengthSamples"] >= stems["lengthSamples"] for w in stems["windows"])


def heard_lines(repertoire: repertoires.Repertoire) -> dict[str, list[list[float]]]:
    path = repertoire.overrides_dir.parent / "lines.json"
    return json.loads(path.read_text()) if path.exists() else {}


def write_lines(repertoire: repertoires.Repertoire, song_id: int, heard: list[list[float]] | None) -> int:
    """The song's sentences into its stems' metadata, from its levels file. Its date stays: the parts haven't changed."""
    path = repertoire.data_dir / "stems" / f"{song_id}.json"
    levels = repertoire.data_dir / "levels" / f"{song_id}.json"
    if not path.exists() or not levels.exists():
        return 0
    vocals = np.asarray(json.loads(levels.read_text())["parts"]["vocals"], dtype=float)
    stems, date = json.loads(path.read_text()), path.stat()
    sung = lines.on_breaths(heard, vocals) if heard is not None else lines.sung_lines(vocals)
    if stems.get("lines") != sung:
        tmp = path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps({**stems, "lines": sung}, indent=1))
        os.utime(tmp, ns=(date.st_atime_ns, date.st_mtime_ns))
        os.replace(tmp, path)
    return len(sung)


def write_song(repertoire_name: str, song_id: int) -> str:
    repertoire = repertoires.load(repertoire_name)
    stems = json.loads((repertoire.data_dir / "stems" / f"{song_id}.json").read_text())
    beats = json.loads((repertoire.data_dir / "analysis" / f"{song_id}.json").read_text())["beats"]
    target = repertoire.data_dir / "levels" / f"{song_id}.json"
    before = json.loads(target.read_text()) if target.exists() else {}
    whole = is_whole(stems)
    kept = bool(before.get("whole")) and not whole
    if kept:
        levels = {part: np.asarray(level, dtype=float) for part, level in before["parts"].items()}
        doc = {**before, "leadIn": before["leadIn"] if before.get("beats") == beats_sha(beats) else document(song_id, levels, beats, True)["leadIn"],
               "beats": beats_sha(beats)}
    else:
        doc = document(song_id, song_levels(repertoire, song_id, stems), beats, whole)
    write_text_if_changed(target, json.dumps(doc, separators=(",", ":")) + "\n")
    os.utime(target)  # up to date with these parts and this analysis, even when nothing changed
    return f"{song_id}: {'whole-song levels kept, ' if kept else ''}{len(beats)} beats, lead-ins {np.percentile(doc['leadIn'], [10, 50, 90]).round(2).tolist()} s"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    repertoires.add_argument(parser)
    parser.add_argument("--song", type=int, action="append")
    parser.add_argument("--force", action="store_true", help="redo even if the parts haven't changed")
    args = parser.parse_args()
    repertoire = repertoires.load(args.repertoire)
    folder = repertoire.data_dir / "levels"
    folder.mkdir(parents=True, exist_ok=True)
    due = []
    for song in repertoire.songs():
        song_id = song["id"]
        if args.song and song_id not in args.song:
            continue
        sources = [repertoire.data_dir / kind / f"{song_id}.json" for kind in ("stems", "analysis")]
        target = folder / f"{song_id}.json"
        if not all(source.exists() for source in sources):
            print(f"{song_id}: no separated parts yet")
        elif args.force or not target.exists() or target.stat().st_mtime < max(source.stat().st_mtime for source in sources):
            due.append(song_id)
    # A few songs side by side: each holds its whole mix and parts in memory.
    with ProcessPoolExecutor(max_workers=min(4, os.cpu_count() or 1)) as pool:
        for line in pool.map(write_song, [args.repertoire] * len(due), due):
            print(line)
    heard = heard_lines(repertoire)
    ids = [song["id"] for song in repertoire.songs() if not args.song or song["id"] in args.song]
    counts = [write_lines(repertoire, song_id, heard.get(str(song_id))) for song_id in ids]
    print(f"sentences: {sum(counts)} in {sum(n > 0 for n in counts)} songs, {sum(str(i) in heard for i in ids)} heard by ear")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
