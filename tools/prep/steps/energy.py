"""Per-bar energy: RMS in dB and mean onset strength (normalized 0..1 per song)."""
from __future__ import annotations

import numpy as np

ONSET_SR = 22050
ONSET_HOP = 512


def onset_envelope(mono: np.ndarray, sr: int) -> np.ndarray:
    import librosa

    y = librosa.resample(mono, orig_sr=sr, target_sr=ONSET_SR, res_type="soxr_hq")
    return librosa.onset.onset_strength(y=y, sr=ONSET_SR, hop_length=ONSET_HOP)


def per_bar(mono: np.ndarray, sr: int, downbeats: np.ndarray, onset_env: np.ndarray) -> dict:
    rms_db = []
    onset = []
    frame_sec = ONSET_HOP / ONSET_SR
    for a, b in zip(downbeats[:-1], downbeats[1:]):
        seg = mono[int(a * sr): int(b * sr)]
        rms = float(np.sqrt(np.mean(seg.astype(np.float64) ** 2))) if len(seg) else 0.0
        rms_db.append(round(20 * np.log10(max(rms, 1e-6)), 2))
        fa, fb = int(a / frame_sec), max(int(a / frame_sec) + 1, int(b / frame_sec))
        onset.append(float(np.mean(onset_env[fa:fb])) if fa < len(onset_env) else 0.0)
    peak = max(onset) if onset else 1.0
    onset = [round(v / peak, 3) if peak else 0.0 for v in onset]
    return {"barRmsDb": rms_db, "barOnset": onset}


# Where a song's audio dies, as the engine finds it (apps/show/engine/src/plan/repeat.ts audibleEndSec, config.ts REPEAT).
END_REFERENCE_SEC, END_WINDOW_SEC, END_DROP_DB = 3.0, 0.25, -12.0


def audible_end(signal: np.ndarray, sr: int, reference: float) -> float:
    """The end of the last quarter of a second within 12 dB of the 3 s from `reference` (the best hook): the quiet end of a
    fade-out and the silence after it are left out."""
    power = np.mean(np.asarray(signal, dtype=np.float64) ** 2, axis=1) if signal.ndim > 1 else np.asarray(signal, dtype=np.float64) ** 2
    first, last = int(round(reference * sr)), min(len(power), int(round((reference + END_REFERENCE_SEC) * sr)))
    threshold = np.mean(power[first:last]) * 10 ** (END_DROP_DB / 10)
    window = int(round(END_WINDOW_SEC * sr))
    for to in range(len(power), first + window - 1, -window):
        if np.mean(power[to - window:to]) >= threshold:
            return to / sr
    return last / sr


def rms_db(mono: np.ndarray, sr: int, start: float, seconds: float) -> float | None:
    seg = mono[int(max(0, start) * sr): int((start + seconds) * sr)]
    if not len(seg):
        return None
    rms = float(np.sqrt(np.mean(seg.astype(np.float64) ** 2)))
    return round(20 * np.log10(max(rms, 1e-6)), 2)
