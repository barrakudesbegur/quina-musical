"""Screen each playable hook against its isolated drums, including cached analyses.

    tools/prep/.venv/bin/python tools/prep/audit_beats.py --repertoire 2026

This is a listening shortlist. Syncopation, quiet intros, triplets and real tempo changes
can trigger it. Check the mix and more than one passage before setting fixedGrid.
"""
import argparse
import json

import numpy as np
import soundfile as sf
from scipy.signal import butter, find_peaks, sosfilt

import repertoire as repertoires

SPAN = 30  # seconds of play from each hook


def kick_times(samples, rate):
    """Estimate the attack, not the later maximum, of separated low drum hits."""
    low = sosfilt(butter(3, 120, fs=rate, output="sos"), samples)
    hop = round(rate / 1000)
    envelope = np.abs(low[:len(low) // hop * hop].reshape(-1, hop)).max(axis=1)
    if len(envelope) < 100:
        return np.array([])
    envelope = np.convolve(envelope, np.ones(10) / 10, "same")
    peak = envelope.max()
    hits, _ = find_peaks(envelope, distance=125, height=max(.015, .35 * peak), prominence=.25 * peak)
    attacks = []
    for hit in hits:
        before = envelope[max(0, hit - 85):hit]
        below = np.flatnonzero(before < .22 * envelope[hit])
        attacks.append(hit - len(before) + below[-1] + 1 if len(below) else hit)
    return np.array(attacks) * hop / rate


def review(beats, kicks, start, bpm):
    """Check local spacing independently of phase. Use a circular mean across beat boundaries."""
    grid = np.asarray(beats)
    local = grid[(grid >= start - .01) & (grid <= start + SPAN)]
    issues = []
    intervals = np.diff(local)
    if not len(intervals) or bpm <= 0 or np.any(intervals <= 0):
        return ["incomplete beat grid"]
    if np.any(np.abs(intervals / np.median(intervals) - 1) > .25):
        issues.append("uneven spacing")
    if abs(np.median(intervals) * bpm / 60 - 1) > .15:
        issues.append("local tempo differs from track")
    if kicks is None:
        return issues + ["no drum recording"]
    used = kicks[(kicks >= start - .06) & (kicks < start + SPAN) & (kicks >= grid[0]) & (kicks <= grid[-1])]
    if len(used) < 8:
        return issues + ["few clear kicks"]
    phases = np.interp(used, grid, np.arange(len(grid)))
    alignment = np.mean(np.exp(2j * np.pi * phases))
    offset = np.angle(alignment) / (2 * np.pi)
    if abs(alignment) >= .5 and abs(offset) >= .15:
        issues.append(f"kicks {offset:+.2f} beats from grid ({len(used)} hits)")
    return issues


def read_kicks(rep, song_id, start):
    path = rep.stems_dir / f"{song_id}.json"
    if not path.exists():
        return None
    windows = json.loads(path.read_text())["windows"]
    for window in windows:
        if window["startSec"] <= start < window["endSec"]:
            drums = rep.stems_cache(song_id) / f"drums.{window['startSample']}.flac"
            if not drums.exists():
                return None
            with sf.SoundFile(drums) as audio:
                rate = audio.samplerate
                first = window["startSample"]
                offset = max(0, round((start - .25) * rate) - first)
                audio.seek(offset)
                samples = audio.read((SPAN + 1) * rate, dtype="float32", always_2d=True)
                return kick_times(samples.mean(axis=1), rate) + (first + offset) / rate
    return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    repertoires.add_argument(parser)
    rep = repertoires.from_args(parser.parse_args())
    total = flagged = 0
    for song in rep.songs():
        sid = song["id"]
        doc = json.loads((rep.analysis_dir / f"{sid}.json").read_text())
        for hook in doc["hooks"]:
            if not hook.get("valid"):
                continue
            total += 1
            start = hook["downbeatSec"]
            issues = review(doc["beats"], read_kicks(rep, sid, start), start, doc["tempo"]["bpm"])
            if issues:
                flagged += 1
                print(f"{sid} {song['title']} @ {start:.3f}s — {', '.join(issues)}")
    print(f"{total} hooks checked, {flagged} for review")


if __name__ == "__main__":
    main()
