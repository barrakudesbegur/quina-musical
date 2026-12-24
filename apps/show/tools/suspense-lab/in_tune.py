"""Is the kit in tune with the song? Compares the two rendered apart (lab.ts --solo kit, --solo song) over the stretch where
the kit plays notes: how many cents apart they are, and how much of what the kit plays the song has too, by half bars.

    tools/prep/.venv/bin/python apps/show/tools/suspense-lab/in_tune.py OUT_DIR
"""
import json
import sys
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf

SR = 22050
NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]


def fine(y):
    """Energy by 10-cent steps of the octave over time."""
    c = np.abs(librosa.cqt(y, sr=SR, hop_length=1024, fmin=librosa.note_to_hz("C3"), n_bins=120 * 4, bins_per_octave=120))
    return np.sqrt(c).reshape(4, 120, -1).sum(axis=0)


def cents(f):
    """The tuning of a stretch: the circular mean of where its strongest pitches fall in the semitone."""
    p = f.sum(axis=1)
    p = np.maximum(p - np.percentile(p, 60), 0)
    return np.angle(np.sum(p * np.exp(2j * np.pi * np.arange(120) / 10))) / (2 * np.pi) * 100


out = Path(sys.argv[1])
for row in json.loads((out / "index.json").read_text()):
    if not row["file"].endswith(".kit.wav") or len(row.get("steps", [])) < 3:
        continue
    pair = [sf.read(out / row["file"].replace(".kit.", e), always_2d=True) for e in (".kit.", ".song.")]
    a, b = row["steps"][2], row["release"]
    kit, song = (fine(librosa.resample(y[int(a * sr): int(b * sr)].mean(axis=1), orig_sr=sr, target_sr=SR)) for y, sr in pair)
    n = min(kit.shape[1], song.shape[1])
    # Semitones on the song's own tuning.
    shift = int(round(cents(song) / 10))
    semis = lambda f: np.roll(f[:, :n], 5 - shift, axis=0).reshape(12, 10, -1).max(axis=1)
    k, s = semis(kit), semis(song)
    half = int(round(120 / row["bpmTo"] * SR / 1024))
    shared, sour = [], []
    for i in range(0, n - half, half):
        kk, ss = k[:, i:i + half].mean(axis=1), s[:, i:i + half].mean(axis=1)
        kk, ss = np.maximum(kk - np.median(kk), 0), ss / ss.max()
        top = [p for p in range(12) if kk[p] > 0.45 * max(kk.max(), 1e-9)]
        for p in top:
            # Sour: the kit holds a note the song barely has, a semitone from one it has.
            near = max(ss[(p + 1) % 12], ss[(p - 1) % 12])
            shared.append(ss[p] >= 0.55)
            if ss[p] < 0.8 * near and ss[p] < 0.6:
                sour.append(f"{NAMES[p]}@{a + i * 1024 / SR:.1f}")
    print(f"{row['file']:28} kit {cents(kit):+5.0f} cents, song {cents(song):+5.0f}  notes the song has too {100 * np.mean(shared):3.0f}%  sour {len(sour)}/{len(shared)} {' '.join(sour[:12])}")
