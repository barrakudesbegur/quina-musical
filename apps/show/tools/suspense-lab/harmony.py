"""What a live remix needs to know of a song to play along with it: its chords, its exact tuning and an even beat grid.

    tools/prep/.venv/bin/python apps/show/tools/suspense-lab/harmony.py OUT_DIR SONG_ID[:HOOK_SEC] …

Writes OUT_DIR/<id>.json for the stretch the stem lanes cover (1 s before the hook to 48 s after it). Shipped, this would be
one more step of the prep. Every beat gets a chord and the notes of it that were really heard, from the bass stem and the other
stem (mix − drums − bass − vocals: the harmony), with a Viterbi pass that likes to change on half bars. A second, independent detector (Essentia's, on the mix) says how far to believe it.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import essentia
import essentia.standard as es
import librosa
import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[4]
DATA = ROOT / "data/out/repertoires/2026"
CACHE = ROOT / "data/cache/repertoires/2026"
SR = 22050
HOP = 512
NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
essentia.log.infoActive = False
essentia.log.warningActive = False


def best_hook(song: int, analysis: dict) -> float:
    override = ROOT / f"data/repertoires/2026/overrides/{song}.json"
    if override.exists():
        for hook in json.loads(override.read_text()).get("autoHooks", {}).values():
            if hook.get("tag") == "best" and "downbeatSec" in hook:
                return hook["downbeatSec"]
    return next(h["downbeatSec"] for h in analysis["hooks"] if h["tag"] == "best")


def even_beats(beats: np.ndarray, span: int = 4) -> np.ndarray:
    """Each beat on a line through its neighbours: a detector's jitter goes, a band that drifts stays."""
    out = beats.copy()
    for k in range(len(beats)):
        idx = np.arange(max(0, k - span), min(len(beats), k + span + 1))
        w = np.exp(-0.5 * ((idx - k) / (span / 2)) ** 2)
        slope, icept = np.polyfit(idx - k, beats[idx], 1, w=np.sqrt(w))
        out[k] = icept
    return out


def tuning_of(y: np.ndarray) -> float:
    """The whole song's tuning in semitones off A440: one record has one. A circular mean of where its strongest
    pitches fall inside the semitone, so there's no grid to fall between."""
    pitches, mags = librosa.piptrack(y=librosa.effects.harmonic(y), sr=SR, n_fft=8192, hop_length=4096, fmin=150, fmax=1800)
    strong = (mags > np.percentile(mags[mags > 0], 92)) & (pitches > 0)
    return float(np.angle(np.sum(np.sqrt(mags[strong]) * np.exp(2j * np.pi * (12 * np.log2(pitches[strong] / 440) % 1)))) / (2 * np.pi))


def voice_of(vocals: np.ndarray, sr: int, times: np.ndarray, t0: float) -> list[list[float]]:
    """How much the singer sings in each half beat, 0 to 1 (1: as loud as they get), so the kit can answer in the gaps."""
    cut = lambda a, b: vocals[int((a - t0) * sr): int((b - t0) * sr)]
    rms = np.array([[np.sqrt(np.mean(cut(a + h * (b - a) / 2, a + (h + 1) * (b - a) / 2) ** 2) + 1e-12) for h in (0, 1)] for a, b in zip(times[:-1], times[1:])])
    top = max(float(np.percentile(rms, 92)), 10 ** (-38 / 20))
    return np.round(np.minimum(1, rms / top), 2).tolist()


def beat_chroma(y: np.ndarray, times: np.ndarray, tuning: float, fmin: str, octaves: int) -> np.ndarray:
    c = np.abs(librosa.cqt(y, sr=SR, hop_length=HOP, fmin=librosa.note_to_hz(fmin), n_bins=36 * octaves, bins_per_octave=36, tuning=tuning * 3))
    semis = c.reshape(octaves * 12, 3, -1)
    e = np.max(semis, axis=1)
    e = np.sqrt(e)
    chroma = e.reshape(octaves, 12, -1).sum(axis=0)
    frames = librosa.time_to_frames(times, sr=SR, hop_length=HOP)
    out = [np.median(chroma[:, max(0, a + 1): max(a + 2, b)], axis=1) for a, b in zip(frames[:-1], frames[1:])]
    return np.array(out)


def templates() -> tuple[np.ndarray, list]:
    rows, names = [], []
    for root in range(12):
        for q, notes in (("maj", (0, 4, 7)), ("min", (0, 3, 7))):
            t = np.full(12, -0.28)
            for n, w in zip(notes, (1.0, 0.9, 0.75)):
                t[(root + n) % 12] = w
            # A seventh is no mistake.
            t[(root + (11 if q == "maj" else 10)) % 12] = 0.0
            rows.append(t / np.linalg.norm(t))
            names.append((root, q))
    return np.array(rows), names


def unit(x: np.ndarray) -> np.ndarray:
    x = x - x.min(axis=1, keepdims=True)
    return x / np.maximum(np.linalg.norm(x, axis=1, keepdims=True), 1e-9)


def chords_of(other: np.ndarray, bass: np.ndarray, in_bar: np.ndarray, key: dict | None) -> list[dict]:
    T, names = templates()
    o, b = unit(other), unit(bass)
    score = o @ T.T
    for s, (root, q) in enumerate(names):
        score[:, s] += 0.32 * b[:, root] + 0.12 * b[:, (root + (4 if q == "maj" else 3)) % 12] + 0.12 * b[:, (root + 7) % 12]
    if key:
        tonic, major = key["pitchClass"], key["mode"] == "major"
        scale = [0, 2, 4, 5, 7, 9, 11] if major else [0, 2, 3, 5, 7, 8, 10]
        inkey = {(tonic + s) % 12 for s in scale}
        for s, (root, q) in enumerate(names):
            notes = {root, (root + (4 if q == "maj" else 3)) % 12, (root + 7) % 12}
            score[:, s] += 0.10 * (len(notes & inkey) - 3)
    n, S = score.shape
    cost = np.where(in_bar == 0, 0.35, np.where(in_bar == 2, 0.5, 1.3))
    best, back = score[0].copy(), np.zeros((n, S), int)
    for k in range(1, n):
        jump = best.max() - cost[k]
        src = np.where(best >= jump, np.arange(S), best.argmax())
        back[k] = src
        best = np.maximum(best, jump) + score[k]
    path = [int(best.argmax())]
    for k in range(n - 1, 0, -1):
        path.append(int(back[k][path[-1]]))
    path.reverse()
    out = []
    k = 0
    while k < n:
        j = k
        while j < n and path[j] == path[k]:
            j += 1
        root, q = names[path[k]]
        # Every note is heard before it's trusted, over the whole chord: louder in the song than the semitones beside it.
        om, bm = unit(other[k:j].mean(axis=0, keepdims=True))[0], unit(bass[k:j].mean(axis=0, keepdims=True))[0]
        tones = [(root + n) % 12 for n in ((0, 4, 7) if q == "maj" else (0, 3, 7))]
        heard = lambda p, m, share: m[p] > 0.16 and m[p] > share * max(m[(p + 1) % 12], m[(p - 1) % 12])
        notes = [p for p, share in zip(tones, (0.9, 1.15, 0.9)) if heard(p, om, share)]
        for i in range(k, j):
            out.append({"root": root, "quality": q, "notes": notes})
        k = j
    return out


def bass_notes(bass: np.ndarray, chords: list[dict], in_bar: np.ndarray, levels: np.ndarray) -> list[int | None]:
    """The note a bass can play under each half bar: the one the song's own bass plays there when it belongs to the chord
    (an inversion keeps its bass), the chord's root when that was heard, else none."""
    out: list[int | None] = []
    k, n = 0, len(chords)
    while k < n:
        j = k + 1
        while j < n and in_bar[j] % 2 and chords[j]["root"] == chords[k]["root"]:
            j += 1
        b, c = unit(bass[k:j].mean(axis=0, keepdims=True))[0], chords[k]
        tones = {(c["root"] + t) % 12 for t in ((0, 4, 7) if c["quality"] == "maj" else (0, 3, 7))}
        own = int(b.argmax())
        loud = levels[k:j].mean() > 0.15 * np.percentile(levels, 90)
        pick = own if loud and own in tones and b[own] > 0.5 else c["root"] if c["root"] in c["notes"] or (loud and b[c["root"]] > 0.4) else None
        out += [pick] * (j - k)
        k = j
    return out


def second_opinion(mix44: np.ndarray, times: np.ndarray, cents: float) -> list[str]:
    ref = 440 * 2 ** (cents / 1200)
    window, spectrum = es.Windowing(type="blackmanharris62"), es.Spectrum()
    peaks = es.SpectralPeaks(orderBy="magnitude", magnitudeThreshold=1e-5, minFrequency=40, maxFrequency=5000, maxPeaks=100)
    hpcp = es.HPCP(size=36, referenceFrequency=ref, harmonics=8, bandPreset=True, minFrequency=40, maxFrequency=5000, bandSplitFrequency=250, weightType="cosine", nonLinear=True, windowSize=1.0)
    frames = [hpcp(*peaks(spectrum(window(f)))) for f in es.FrameGenerator(mix44, frameSize=8192, hopSize=2048, startFromZero=True)]
    chords, _ = es.ChordsDetectionBeats(hopSize=2048)(essentia.array(frames), essentia.array([float(t) for t in times]))
    return list(chords)


def onset_lag(drums: np.ndarray, sr: int, beats: np.ndarray, t0: float) -> tuple[float, float]:
    """How late the drums' attacks are after the grid, and how much they scatter (ms), looking 60 ms around each beat."""
    hop = 48
    env = np.sqrt(np.convolve(drums ** 2, np.ones(240) / 240, "same"))[::hop]
    rise = np.maximum(0, np.diff(env, prepend=env[0]))
    lags = []
    for b in beats:
        c = int((b - t0) * sr / hop)
        lo, hi = c - 60, c + 61
        if lo < 0 or hi >= len(rise):
            continue
        w = rise[lo:hi]
        if w.max() > 0.12 * rise.max():
            # Where the attack starts: the first point at 40% of the steepest.
            lags.append(int(np.argmax(w > 0.4 * w.max())) - 60)
    if not lags:
        return 0.0, 0.0
    return float(np.median(lags)), float(np.percentile(lags, 75) - np.percentile(lags, 25))


def swing_of(y: np.ndarray, sr: int, beats: np.ndarray, t0: float) -> dict:
    """Energy of the attacks at each fraction of the beat: straight eighths at 1/2, a shuffle at 2/3."""
    env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=256)
    t = t0 + np.arange(len(env)) * 256 / sr
    at = lambda f: float(np.mean([env[np.argmin(np.abs(t - (a + f * (b - a))))] for a, b in zip(beats[:-1], beats[1:])]))
    return {"half": round(at(0.5), 2), "third": round(at(1 / 3), 2), "twoThirds": round(at(2 / 3), 2), "quarter": round((at(0.25) + at(0.75)) / 2, 2)}


def analyze(song: int, hook: float | None) -> dict:
    analysis = json.loads((DATA / f"analysis/{song}.json").read_text())
    meta = json.loads((DATA / f"stems/{song}.json").read_text())
    hook = best_hook(song, analysis) if hook is None else hook
    window = next(w for w in meta["windows"] if w["startSec"] <= hook and w["endSec"] >= hook + 1)
    t0, t1 = max(window["startSec"], hook - 1), min(window["endSec"], hook + 48)
    sr = meta["sampleRate"]
    first, n = round(t0 * sr), round((t1 - t0) * sr)
    mix, _ = sf.read(CACHE / f"{song}/mix.flac", start=first, frames=n, dtype="float32", always_2d=True)
    stems = {s: sf.read(CACHE / f"{song}/stems/{s}.{window['startSample']}.flac", start=first - window["startSample"], frames=n, dtype="float32", always_2d=True)[0] / meta["stemGain"] for s in meta["stems"]}
    other = mix - sum(stems.values())
    mono = {"other": other.mean(axis=1), "mix": mix.mean(axis=1), **{k: v.mean(axis=1) for k, v in stems.items()}}
    low = {k: librosa.resample(mono[k], orig_sr=sr, target_sr=SR) for k in ("other", "bass")}
    tuning = tuning_of(librosa.resample(sf.read(CACHE / f"{song}/mix.flac", dtype="float32", always_2d=True)[0].mean(axis=1), orig_sr=sr, target_sr=SR))
    beats = np.array(analysis["beats"])
    even = even_beats(beats)
    in_bar = {b: 0 for b in analysis["downbeatBeatIndex"]}
    keep = [k for k in range(len(beats) - 1) if even[k] >= t0 and even[k + 1] <= t1]
    times = np.array([even[k] for k in keep] + [even[keep[-1] + 1]])
    downs = np.array(analysis["downbeatBeatIndex"])
    pos = np.array([k - downs[downs <= k].max() if (downs <= k).any() else 0 for k in keep])
    keyfile = json.loads((DATA / f"keys/{song}.json").read_text())
    key = next((h for h in keyfile["hooks"].values()), None) or keyfile["global"]
    key = key if key.get("confidence", 0) > 0.55 else None
    bass = beat_chroma(low["bass"], times - t0, tuning, "C1", 3)
    chords = chords_of(beat_chroma(low["other"], times - t0, tuning, "C3", 4), bass, pos, key)
    voice = voice_of(mono["vocals"], sr, times, t0)
    for c, b, v in zip(chords, bass_notes(bass, chords, pos, bass.max(axis=1)), voice):
        c.update(bass=b, voice=v)
    mix44 = librosa.resample(mono["mix"], orig_sr=sr, target_sr=44100).astype("float32")
    other_view = second_opinion(mix44, times - t0, tuning * 100)
    agree = root_agree = 0
    parse = lambda c: (es_pc(c.rstrip("m")), "min" if c.endswith("m") else "maj")
    es_pc = lambda x: {"C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5, "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11}[x]
    for mine, theirs in zip(chords, other_view):
        r, q = parse(theirs)
        root_agree += mine["root"] == r
        agree += mine["root"] == r and mine["quality"] == q
    lag, scatter = onset_lag(mono["drums"], sr, times[:-1], t0)
    rows = [{"beat": int(k), "sec": round(float(even[k]), 4), "inBar": int(p), **c, "second": s} for k, p, c, s in zip(keep, pos, chords, other_view)]
    ibi = np.diff(times)
    return {"songId": song, "title": analysis["title"], "artist": analysis["artist"], "hookSec": hook, "fromSec": round(t0, 4), "toSec": round(t1, 4), "bpm": analysis["tempo"]["bpm"],
            "cents": round(tuning * 100, 1), "key": key and {"pitchClass": key["pitchClass"], "mode": key["mode"], "confidence": key["confidence"]},
            "endSec": round(float(times[-1]), 4), "beats": rows, "swing": swing_of(mono["mix"], sr, times, t0),
            "check": {"sameRoot": round(root_agree / len(rows), 2), "sameChord": round(agree / len(rows), 2), "wholeChords": round(sum(len(c["notes"]) == 3 for c in chords) / len(rows), 2), "noBass": round(sum(c["bass"] is None for c in chords) / len(rows), 2),
                      "gridMovedMs": round(float(np.max(np.abs(even[keep] - beats[keep]))) * 1000, 1), "drumLagMs": lag, "drumScatterMs": scatter, "tempoSpreadPct": round(float(np.std(ibi) / np.mean(ibi)) * 100, 2)}}


if __name__ == "__main__":
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    for arg in [a for a in sys.argv[2:] if a != "-v"]:
        song, _, hook = arg.partition(":")
        r = analyze(int(song), float(hook) if hook else None)
        (out / f"{song}.json").write_text(json.dumps(r, indent=1))
        name = lambda c: NAMES[c["root"]] + ("m" if c["quality"] == "min" else "") + ("" if len(c["notes"]) == 3 else "(" + ",".join(NAMES[p] for p in c["notes"]) + ")") + ("" if c["bass"] == c["root"] else "/" + ("-" if c["bass"] is None else NAMES[c["bass"]]))
        line, last = "", None
        for c in r["beats"]:
            if c["inBar"] == 0:
                line += " |"
            n = name(c)
            line += f" {n}" if n != last or c["inBar"] == 0 else " ."
            last = n
        print(f"{song} {r['title']} · {r['artist']}  hook {r['hookSec']:.1f}  {r['bpm']} BPM  {r['cents']:+} cents  key {r['key']}\n  {r['check']} swing {r['swing']}\n  {line}")
        print("   voice " + "".join(("|" if c["inBar"] == 0 else "") + "".join("#" if v > 0.25 else "." for v in c["voice"]) for c in r["beats"]))
        if "-v" in sys.argv: print("   2nd:" + "".join((" | " if c["inBar"] == 0 else " ") + c["second"] for c in r["beats"]))
