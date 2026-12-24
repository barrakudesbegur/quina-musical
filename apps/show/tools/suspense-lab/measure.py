"""Numbers for the lab's clips: loudness before and during, how the bands balance, how the kick sits on the grid, and whether
every note the kit plays is in the song's own chroma. Reads OUT_DIR/index.json.

    tools/prep/.venv/bin/python apps/show/tools/suspense-lab/measure.py OUT_DIR [reference.flac:from:to]
"""
import json
import sys
from pathlib import Path

import librosa
import numpy as np
import pyloudnorm
import soundfile as sf

BANDS = [(30, 65), (65, 140), (140, 400), (400, 1200), (1200, 3500), (3500, 8000), (8000, 16000)]


def bands(y, sr):
    p = np.mean(np.abs(librosa.stft(y, n_fft=8192)) ** 2, axis=1)
    f = librosa.fft_frequencies(sr=sr, n_fft=8192)
    e = np.array([p[(f >= a) & (f < b)].sum() for a, b in BANDS])
    return " ".join(f"{10 * np.log10(x / e.sum()):6.1f}" for x in e)


def line(name, y, sr):
    lufs = pyloudnorm.Meter(sr).integrated_loudness(y)
    mono = y.mean(axis=1)
    crest = 20 * np.log10(np.abs(y).max() / np.sqrt((mono ** 2).mean()))
    print(f"  {name:14} {lufs:6.1f} LUFS  peak {20 * np.log10(np.abs(y).max()):5.1f}  crest {crest:4.1f}  | {bands(mono, sr)}")


out = Path(sys.argv[1])
for ref in sys.argv[2:]:
    path, a, b = ref.split(":")
    info = sf.info(path)
    y, sr = sf.read(path, start=int(float(a) * info.samplerate), stop=int(float(b) * info.samplerate), always_2d=True)
    print(f"reference {path}")
    line("", y, sr)
print(" " * 48 + "| " + " ".join(f"{a:>6}" for a, _ in BANDS))
for row in json.loads((out / "index.json").read_text()):
    y, sr = sf.read(out / row["file"], always_2d=True)
    cut = lambda a, b: y[int(a * sr): int(b * sr)]
    print(row["file"], f"{row['bpmFrom']} -> {row['bpmTo']}")
    line("song", cut(0, row["opens"]), sr)
    steps = [*row.get("steps", [row["opens"]]), row["release"]]
    for k, (a, b) in enumerate(zip(steps, steps[1:])):
        if b - a > 1:
            line(f"step {k + 1}", cut(a, b), sr)
    line("next song", cut(row["lands"] + 0.5, row["seconds"]), sr)
