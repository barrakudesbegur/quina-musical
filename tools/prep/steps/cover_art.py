"""A track's cover (F23: every song keeps its cover when its source has one, shown or not): the picture embedded in
the audio file (spotDL writes the release's cover into each file it downloads), else an image URL (spotDL's playlist
entry's `cover_url`), saved as one JPEG beside the track's decoded audio. JPEG like the repertoire's covers
(covers.py keeps Spotify's 640 px JPEGs, /covers/<id>.jpg): the relay serves the laptop's screens JPEG only.

A JPEG of at most MAX_PX a side is copied as it is (no re-encode); a bigger one, or another format, is scaled to fit
MAX_PX and encoded as JPEG.
"""
from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path

import covers  # tools/prep/covers.py (the callers have tools/prep on the path, as for `steps`)

# The repertoire's covers (Spotify's) are 640 px a side.
MAX_PX = 640
JPEG_MAGIC = b"\xff\xd8\xff"
# ffmpeg's JPEG quality scale (2 best, 31 worst) for a picture that has to be re-encoded.
JPEG_QSCALE = 3


def embedded_picture(src: Path) -> dict | None:
    """The source's first picture stream (an attached cover), as ffprobe sees it: index, codec, width, height."""
    try:
        out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries",
                              "stream=index,codec_name,width,height:stream_disposition=attached_pic", "-of", "json", str(src)],
                             capture_output=True, text=True, check=False).stdout
        streams = json.loads(out or "{}").get("streams") or []
    except (OSError, ValueError):
        return None
    pictures = [s for s in streams if isinstance(s, dict) and s.get("codec_name")]
    attached = [s for s in pictures if (s.get("disposition") or {}).get("attached_pic") == 1]
    return (attached or pictures or [None])[0]


def _encode_jpeg(src: Path, dest: Path, stream: int | None) -> None:
    """`src`'s picture (stream `stream`, or the image itself) scaled to fit MAX_PX, as a JPEG at `dest`."""
    fit = f"scale='min({MAX_PX},iw)':'min({MAX_PX},ih)':force_original_aspect_ratio=decrease"
    cmd = ["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(src)]
    if stream is not None:
        cmd += ["-map", f"0:{stream}"]
    cmd += ["-frames:v", "1", "-vf", fit, "-c:v", "mjpeg", "-q:v", str(JPEG_QSCALE), "-f", "image2", str(dest)]
    subprocess.run(cmd, check=True, capture_output=True)


def _replace(tmp: Path, dest: Path) -> bool:
    if not tmp.exists() or tmp.stat().st_size == 0 or not tmp.read_bytes()[:3] == JPEG_MAGIC:
        tmp.unlink(missing_ok=True)
        return False
    os.replace(tmp, dest)
    return True


def from_audio(src: Path, dest: Path) -> bool:
    """The picture embedded in `src` as the JPEG `dest`. False when the file has none (or it can't be read)."""
    picture = embedded_picture(src)
    if not picture:
        return False
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_name(f".{dest.name}.tmp")
    small = max(int(picture.get("width") or 0), int(picture.get("height") or 0)) <= MAX_PX
    try:
        if picture.get("codec_name") == "mjpeg" and small:
            subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(src), "-map", f"0:{picture['index']}",
                            "-frames:v", "1", "-c:v", "copy", "-f", "image2", str(tmp)], check=True, capture_output=True)
        else:
            _encode_jpeg(src, tmp, int(picture["index"]))
    except (OSError, subprocess.CalledProcessError):
        tmp.unlink(missing_ok=True)
        return False
    return _replace(tmp, dest)


def from_url(url: str, dest: Path) -> bool:
    """The image at `url` (covers.py's fetch: http(s) or file://) as the JPEG `dest`, re-encoded when it isn't one."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    raw = dest.with_name(f".{dest.name}.download")
    try:
        covers.fetch(url, raw)
    except covers.CoverError as err:
        print(f"warning: cover {url}: {err}")
        return False
    tmp = dest.with_name(f".{dest.name}.tmp")
    try:
        if raw.read_bytes()[:3] == JPEG_MAGIC:
            os.replace(raw, tmp)
        else:
            _encode_jpeg(raw, tmp, None)
    except (OSError, subprocess.CalledProcessError):
        tmp.unlink(missing_ok=True)
        return False
    finally:
        raw.unlink(missing_ok=True)
    return _replace(tmp, dest)


def save(src: Path, dest: Path, url: str | None = None, force: bool = False) -> bool:
    """The track's cover at `dest`: kept when it is there (unless `force`), else from the audio file's own picture
    (offline), else from `url`. A cover that can't be made again (`force` with no network) stays. True when `dest`
    holds a cover afterwards."""
    have = lambda: dest.is_file() and dest.stat().st_size > 0  # noqa: E731
    if have() and not force:
        return True
    if not from_audio(src, dest) and url:
        from_url(url, dest)
    return have()
