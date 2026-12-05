"""«Anunci»'s chime, at its level, ready for the show (the user, 5 Dec 2026: "an anouncement button, that plays the chime").

The chime comes from the user's recording, data/media/voice/chime.<mp3|m4a|wav|flac|ogg|opus>, when there is one, else
from a placeholder made here (two soft tones). It is decoded to 48 kHz stereo FLAC in data/cache/voice/chime.flac,
normalized by its peak, and listed in data/out/voice/index.json:

    {"schemaVersion": 1, "voices": [{"name", "durationSec", "placeholder", "source"}]}

`placeholder: true` marks a chime still to record (the laptop's preflight warns about it). Placeholders never go in
data/media/voice/, so only the recording is synced. It is redone when its source is newer than its output (or it changes
between a recording and a placeholder); `--force` redoes it. The folders and the index keep the names of the voice cues
they held until 5 Dec 2026, when the presenters took those lines over: a prepared file of any other name (the doors'
countdown, the night's opening, the goodbye, and the older round names) is removed from data/cache/voice/ and from the
index, so the media sync and the relay carry none; their recordings, if any, stay in data/media/voice/.

    tools/prep/.venv/bin/python tools/prep/voices.py [--force]
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

sys.path.insert(0, str(Path(__file__).parent))
import repertoire as repertoires  # noqa: E402

SR = 48000
SOURCE_DIR = repertoires.MEDIA / "voice"
CACHE_DIR = repertoires.CACHE / "voice"
OUT_DIR = repertoires.OUT / "voice"
AUDIO_EXTS = (".mp3", ".m4a", ".wav", ".flac", ".ogg", ".opus")
# The chime by its peak: short, and played on its own slider («Campaneta»).
PEAK_DBFS = -6.0
# The one name prepared here, as the engine fetches it (/voiceaudio/chime.flac; the show's tests check it).
NAMES = ("chime",)


def source_of(name: str) -> Path | None:
    for ext in AUDIO_EXTS:
        path = SOURCE_DIR / f"{name}{ext}"
        if path.exists():
            return path
    return None


def decode(src: Path) -> np.ndarray:
    """Any audio file as 48 kHz stereo float64."""
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "x.wav"
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(src), "-map", "0:a:0", "-ar", str(SR), "-ac", "2",
                        str(wav)], check=True)
        signal, _ = sf.read(wav, dtype="float64", always_2d=True)
    return signal


def tone(freqs_secs: list[tuple[float, float]], gap: float = 0.0) -> np.ndarray:
    """Soft sine notes one after another (a placeholder chime)."""
    parts = []
    for freq, secs in freqs_secs:
        t = np.arange(int(secs * SR)) / SR
        env = np.minimum(1.0, t / 0.01) * np.exp(-3.0 * t / secs)
        note = 0.5 * np.sin(2 * np.pi * freq * t) * env + 0.15 * np.sin(4 * np.pi * freq * t) * env
        parts.extend([note, np.zeros(int(gap * SR))])
    mono = np.concatenate(parts)
    return np.stack([mono, mono], axis=1)


def placeholder() -> np.ndarray:
    """Two soft rising tones, until the user's recording is there."""
    return tone([(1046.5, 0.35), (1318.5, 0.6)], gap=0.02)


def level(signal: np.ndarray) -> np.ndarray:
    """The chime by its peak (PEAK_DBFS)."""
    peak = float(np.max(np.abs(signal))) or 1.0
    return signal * (10 ** (PEAK_DBFS / 20) / peak)


def prepare(name: str, force: bool, previous: dict) -> dict:
    src = source_of(name)
    flac = CACHE_DIR / f"{name}.flac"
    is_placeholder = src is None
    was = previous.get(name)
    fresh = (flac.exists() and was is not None and was.get("placeholder") == is_placeholder
             and (is_placeholder or flac.stat().st_mtime >= src.stat().st_mtime))
    if fresh and not force:
        return was
    signal = level(placeholder() if is_placeholder else decode(src))
    flac.parent.mkdir(parents=True, exist_ok=True)
    tmp = flac.with_suffix(".tmp.flac")
    sf.write(tmp, signal.astype(np.float32), SR, subtype="PCM_16", format="FLAC")
    tmp.replace(flac)
    return {"name": name, "durationSec": round(len(signal) / SR, 3), "placeholder": is_placeholder,
            "source": None if src is None else repertoires.display(src, repertoires.REPO)}


def prune() -> list[str]:
    """Remove the prepared files (data/cache/voice/*.flac, a half-written one included) of names this tool doesn't know:
    nothing plays them, and the media sync would carry them to every laptop. Returns their names."""
    stale = sorted(p for p in CACHE_DIR.glob("*.flac") if p.stem not in NAMES) if CACHE_DIR.is_dir() else []
    for path in stale:
        path.unlink()
    return [p.stem for p in stale]


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--force", action="store_true", help="redo the chime")
    args = ap.parse_args(argv)
    if shutil.which("ffmpeg") is None:
        print("voices: ffmpeg is needed", file=sys.stderr)
        return 1
    index_path = OUT_DIR / "index.json"
    previous = {}
    if index_path.exists():
        previous = {v["name"]: v for v in json.loads(index_path.read_text()).get("voices", [])}
    rows = {**previous}
    for name in NAMES:
        rows[name] = prepare(name, args.force, previous)
    ordered = [rows[n] for n in NAMES if n in rows]
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    text = json.dumps({"schemaVersion": 1, "voices": ordered}, ensure_ascii=False, indent=1) + "\n"
    if not index_path.exists() or index_path.read_text() != text:
        index_path.write_text(text)
    gone = sorted((set(previous) - set(NAMES)) | set(prune()))
    if gone:
        print(f"voices: {len(gone)} no longer played, out of the index and "
              f"{repertoires.display(CACHE_DIR, repertoires.REPO)}: {', '.join(gone)}")
    tone_only = any(v["placeholder"] for v in ordered)
    print(f"voices: the chime ready in {repertoires.display(CACHE_DIR, repertoires.REPO)}"
          + (f", a placeholder (record it into {repertoires.display(SOURCE_DIR, repertoires.REPO)})" if tone_only else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
