"""What a mashup needs to know of each song: the parts around its hook (its singer's line, its riff, its groove), the notes in
them, their tempo and tuning. One file a song, read by mashup.ts, which chooses who goes with whom.

    tools/prep/.venv/bin/python apps/show/tools/suspense-lab/parts.py OUT_DIR [SONG_ID …]     (all of the repertoire without ids)

Shipped, this would be one more step of the prep: it reads only the split tracks and the analysis the show already has.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[4]
DATA = ROOT / "data/out/repertoires/2026"
CACHE = ROOT / "data/cache/repertoires/2026"
SR, HOP = 22050, 512
# From this many beats before the hook to this many after it (8 bars).
BEFORE, AFTER = 4, 32
ENVELOPE_SEC = 0.02
# How a note sits over a bass note, by the semitones between them (mashup.ts OVER_BASS).
OVER_BASS = (1, -1, 0.25, 0.7, 0.75, 0.35, -0.7, 1, 0.3, 0.6, 0.4, -0.35)


def best_hook(song: int, analysis: dict) -> float:
    override = ROOT / f"data/repertoires/2026/overrides/{song}.json"
    if override.exists():
        for hook in json.loads(override.read_text()).get("autoHooks", {}).values():
            if hook.get("tag") == "best" and "downbeatSec" in hook:
                return hook["downbeatSec"]
    return next(h["downbeatSec"] for h in analysis["hooks"] if h["tag"] == "best")


def walk(beats: np.ndarray, first: int, count: int, step: float) -> np.ndarray:
    """`count` beats on from the `first` one (back when `count` is negative) without a stumble: where the detector doubled,
    skipped or slipped, the tempo it had carries on until its beats fall in with it again."""
    sign = 1 if count > 0 else -1
    out, misses = [float(beats[first])], 0
    for _ in range(abs(count)):
        due = out[-1] + sign * step
        near = float(beats[np.argmin(np.abs(beats - due))])
        close = abs(near - due) < 0.12 * step
        if close:
            step += 0.15 * (abs(near - out[-1]) - step)
        misses = 0 if close else misses + 1
        out.append(near if close else due)
    return np.array(out[1:] if sign > 0 else out[:0:-1])


def even(beats: np.ndarray, span: int = 4) -> np.ndarray:
    """Each beat on a line through its neighbours: a detector's jitter goes, a band that drifts stays."""
    out = beats.copy()
    for k in range(len(beats)):
        idx = np.arange(max(0, k - span), min(len(beats), k + span + 1))
        w = np.exp(-0.5 * ((idx - k) / (span / 2)) ** 2)
        out[k] = np.polyfit(idx - k, beats[idx], 1, w=np.sqrt(w))[1]
    return out


def tuning_of(y: np.ndarray) -> float:
    """How far the song is tuned from A440, in semitones: a circular mean of where its strongest pitches fall."""
    pitches, mags = librosa.piptrack(y=y, sr=SR, n_fft=8192, hop_length=4096, fmin=150, fmax=1800)
    strong = (mags > np.percentile(mags[mags > 0], 96)) & (pitches > 0)
    return float(np.angle(np.sum(np.sqrt(mags[strong]) * np.exp(2j * np.pi * (12 * np.log2(pitches[strong] / 440) % 1)))) / (2 * np.pi))


def chroma(y: np.ndarray, times: np.ndarray, tuning: float, fmin: str, octaves: int) -> list[list[float]]:
    """The notes of each beat (12, C first), each beat's loudest at 1; all 0 where there's next to nothing."""
    c = np.abs(librosa.cqt(y, sr=SR, hop_length=HOP, fmin=librosa.note_to_hz(fmin), n_bins=36 * octaves, bins_per_octave=36, tuning=tuning * 3))
    e = np.sqrt(np.max(c.reshape(octaves * 12, 3, -1), axis=1)).reshape(octaves, 12, -1).sum(axis=0)
    frames = librosa.time_to_frames(times, sr=SR, hop_length=HOP)
    rows = np.array([np.median(e[:, a + 1: max(a + 2, b)], axis=1) for a, b in zip(frames[:-1], frames[1:])])
    floor = 0.06 * np.percentile(rows.max(axis=1), 90)
    out = []
    for r in rows:
        r = np.maximum(r - np.median(r), 0)
        out.append((np.round(r / r.max(), 2) if r.max() > floor else np.zeros(12)).tolist())
    return out


def db(x: np.ndarray) -> float:
    return round(float(10 * np.log10(np.mean(x ** 2) + 1e-10)), 1)


def lines_of(lines: list[list[float]], hook: float, step: float) -> list[list[float]]:
    """The sung sentences from the hook on, in beats from it: where a singer can come in and be left."""
    beats = [[round((a - hook) / step, 2), round((b - hook) / step, 2)] for a, b in lines]
    return [[a, b] for a, b in beats if b > 0.5 and a < 18 and b - a < 20]


def drives(drums: list[float], bass: list[float], mix: list[float]) -> bool:
    """A groove to stand on: drums and a bass that carry the song, all the way."""
    loud = lambda part, least: np.mean(np.array(part) - np.array(mix) > least) > 0.85
    return loud(drums, -14) and loud(bass, -20)


def groove_of(meta: dict, cut, beats: np.ndarray, hook: int, step: float, voice: list, tuning: float) -> dict | None:
    """A song whose hook has no drums or no bass (a break): eight bars of it that do, whole bars from the hook, on the notes
    its hook line fits best."""
    found = []
    for w in meta["windows"]:
        first = int(np.argmax(beats >= w["startSec"] + 0.4))
        first += (hook - first) % 4
        for k in range(first, len(beats) - AFTER - 1, 4):
            g = np.concatenate([[beats[k]], walk(beats, k, AFTER, step)])
            if g[-1] > w["endSec"] - 0.4:
                break
            if np.std(np.diff(g)) / np.mean(np.diff(g)) < 0.03:
                found.append((w, g))
    best = None
    for w in meta["windows"]:
        own = [g for ww, g in found if ww is w]
        if not own:
            continue
        t0 = own[0][0]
        parts = cut(w, t0, own[-1][-1])
        sr = meta["sampleRate"]
        for g in own:
            rows = {k: [db(parts[k][int((a - t0) * sr): int((b - t0) * sr)]) for a, b in zip(g[:-1], g[1:])] for k in ("drums", "bass", "mix")}
            if not drives(rows["drums"], rows["bass"], rows["mix"]):
                continue
            y = librosa.resample(parts["bass"][int((g[0] - t0) * sr): int((g[-1] - t0) * sr)], orig_sr=sr, target_sr=SR)
            notes = chroma(y, g - g[0], tuning, "C1", 3)
            v, b = np.array(voice[:AFTER]), np.array(notes[:AFTER])
            fits = sum(float(np.dot(v[:, i], b[:, j])) * OVER_BASS[(i - j) % 12] for i in range(12) for j in range(12)) / max(1e-6, float(np.sum(v.sum(1) * b.sum(1))))
            score = fits + 0.02 * float(np.mean(rows["drums"]))
            if best is None or score > best[0]:
                best = (score, {"beats": np.round(g, 4).tolist(), "bass": notes, "windowStartSample": w["startSample"], "fits": round(fits, 2)})
    return best and best[1]


def analyze(song: int) -> dict | None:
    analysis = json.loads((DATA / f"analysis/{song}.json").read_text())
    meta = json.loads((DATA / f"stems/{song}.json").read_text())
    if analysis["tempo"]["beatsPerBar"] != 4:
        return None
    hook = best_hook(song, analysis)
    beats = np.array(analysis["beats"])
    at = int(np.argmin(np.abs(beats - hook)))
    step = float(np.median(np.diff(beats[max(0, at - 8): at + 17])))
    grid = even(np.concatenate([walk(beats, at, -BEFORE, step), [beats[at]], walk(beats, at, AFTER, step)]))
    sr = meta["sampleRate"]
    window = next((w for w in meta["windows"] if w["startSec"] <= max(0, grid[0]) and w["endSec"] >= grid[-1]), None)
    if window is None or grid[0] < 0:
        return None

    def cut(window: dict, a: float, b: float) -> dict[str, np.ndarray]:
        first, n = round(a * sr), round((b - a) * sr)
        mix = sf.read(CACHE / f"{song}/mix.flac", start=first, frames=n, dtype="float32", always_2d=True)[0]
        stems = {s: sf.read(CACHE / f"{song}/stems/{s}.{window['startSample']}.flac", start=first - window["startSample"], frames=n, dtype="float32", always_2d=True)[0] / meta["stemGain"] for s in meta["stems"]}
        stems["other"] = mix - sum(stems.values())
        stems["mix"] = mix
        return {k: v.mean(axis=1) for k, v in stems.items()}

    t0 = grid[0]
    parts = cut(window, t0, grid[-1])
    low = {k: librosa.resample(parts[k], orig_sr=sr, target_sr=SR) for k in ("vocals", "other", "bass")}
    whole = librosa.resample(sf.read(CACHE / f"{song}/mix.flac", dtype="float32", always_2d=True)[0].mean(axis=1), orig_sr=sr, target_sr=SR)
    tuning = tuning_of(whole)
    times = grid - t0
    n = int(ENVELOPE_SEC * sr)
    v = parts["vocals"][: len(parts["vocals"]) // n * n].reshape(-1, n)
    envelope = np.sqrt(np.mean(v ** 2, axis=1))
    # Its groove: how much louder the low drums are on the beat than between the beats.
    kick = librosa.resample(parts["drums"], orig_sr=sr, target_sr=2000)
    push = lambda t: float(np.sqrt(np.mean(kick[max(0, int(t * 2000)): int((t + 0.09) * 2000) + 1] ** 2) + 1e-10))
    on = np.array([push(t) for t in times[BEFORE:-1]])
    out = {"songId": song, "title": analysis["title"], "artist": analysis["artist"], "bpm": round(60 / float(np.median(np.diff(grid))), 2),
           "wobblePct": round(100 * float(np.std(np.diff(grid)) / np.mean(np.diff(grid))), 2), "cents": round(tuning * 100, 1), "before": BEFORE,
           # The hook is beat `before` of these.
           "beats": np.round(grid, 4).tolist(),
           "notes": {"vocals": chroma(low["vocals"], times, tuning, "C3", 4), "other": chroma(low["other"], times, tuning, "C3", 4), "bass": chroma(low["bass"], times, tuning, "C1", 3)},
           "levelDb": {k: [db(parts[k][int(a * sr): int(b * sr)]) for a, b in zip(times[:-1], times[1:])] for k in ("vocals", "other", "bass", "drums", "mix")},
           "voice": {"stepSec": ENVELOPE_SEC, "level": np.round(envelope / max(1e-6, np.percentile(envelope, 95)), 2).tolist()},
           "kick": {"db": round(20 * np.log10(float(np.median(on))), 1), "steady": round(float(np.mean(on > 0.5 * np.median(on))), 2)},
           "windowStartSample": window["startSample"], "lines": lines_of(meta.get("lines") or [], hook, step)}
    out["groove"] = None if drives(out["levelDb"]["drums"][BEFORE:], out["levelDb"]["bass"][BEFORE:], out["levelDb"]["mix"][BEFORE:]) else groove_of(meta, cut, beats, at, step, out["notes"]["vocals"][BEFORE:], tuning) or False
    riff = None
    signatures = DATA / f"signatures/{song}.json"
    for s in json.loads(signatures.read_text())["signatures"] if signatures.exists() else []:
        start = s["startSec"] + s["anchorSec"]
        first = int(np.argmin(np.abs(beats - start)))
        w = next((w for w in meta["windows"] if w["startSec"] <= start and w["endSec"] >= s["endSec"] + 0.5), None)
        if not s["approved"] or w is None or s["beats"] < 4 or first + s["beats"] >= len(beats):
            continue
        g = np.concatenate([[beats[first]], walk(beats, first, int(s["beats"]), step)])
        audio = cut(w, g[0], g[-1])["other"]
        riff = {"kind": s["kind"], "beats": np.round(g, 4).tolist(), "notes": chroma(librosa.resample(audio, orig_sr=sr, target_sr=SR), g - g[0], tuning, "C3", 4),
                "levelDb": [db(audio[int((a - g[0]) * sr): int((b - g[0]) * sr)]) for a, b in zip(g[:-1], g[1:])], "windowStartSample": w["startSample"]}
        break
    out["riff"] = riff
    return out


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    ids = [int(a) for a in sys.argv[2:]] or sorted(int(p.stem) for p in (DATA / "stems").glob("*.json") if p.stem.isdigit())
    for song in ids:
        row = analyze(song)
        if row is None:
            print(f"{song}: left out (no split tracks around its hook, or not in four)", flush=True)
            continue
        (folder / f"{song}.json").write_text(json.dumps(row))
        print(f"{song} {row['title']} {row['bpm']} BPM, kick {row['kick']}, riff {row['riff'] and row['riff']['kind']}", flush=True)
