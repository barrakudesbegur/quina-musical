"""PROTOTYPE TOOL: the clips' sound and their beat grids. Writes <out>/<clip>.wav and <out>/<clip>.json
({"grid": [[ms, bpm, beatsPerBar]...], "beats": [ms...]}) from this laptop's prepared songs. Nothing it makes is committed.
python tools/beat-ideas/audio.py <out dir> <music root with intro/ and celebration/>"""
import json, subprocess, sys
from pathlib import Path
import numpy as np
from scipy.io import wavfile

SR = 48000
ROOT = Path(__file__).resolve().parents[2]
OUT, MUSIC = Path(sys.argv[1]), Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
SONGS = json.loads((ROOT / 'data/repertoires/2026/songs.json').read_text())
SONGS = {s['id']: s for s in (SONGS if isinstance(SONGS, list) else SONGS['songs'])}


def decode(path, start, dur, tempo=1.0):
    af = [] if tempo == 1 else ['-af', f'atempo={tempo:.6f}']
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-ss', f'{max(0, start):.6f}', '-t', f'{dur:.6f}', '-i', str(path), *af, '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).copy()


def song(i):
    a = json.loads((ROOT / f'data/out/repertoires/2026/analysis/{i}.json').read_text())
    return ROOT / f"data/media/2026/output/songs/{SONGS[i]['spotifyId']}.opus", np.array(a['beats']), np.array(a['downbeats'])


def HOOK(i): return json.loads((ROOT / f'data/out/repertoires/2026/hooks/{i}.json').read_text())['candidates'][0]['downbeatSec']


def onset_offset(path, beats):
    """How far (ms) the sound's hits are from these beats (its median), by the energy rise within 60 ms of each."""
    t0 = beats[0] - 0.3
    x = decode(path, t0, beats[-1] - t0 + 0.3).mean(1)
    hop = 96
    e = np.add.reduceat(np.abs(np.diff(x, prepend=0)), np.arange(0, len(x) - hop, hop))
    k = np.hanning(9); e = np.convolve(e, k / k.sum(), 'same')
    d = np.maximum(0, e[4:] - e[:-4])
    off = []
    for b in beats:
        c = (b - t0) * SR / hop
        lo, hi = int(c - 30), int(c + 30)
        if lo < 0 or hi >= len(d): continue
        off.append((lo + int(np.argmax(d[lo:hi])) + 2 - c) * hop / SR * 1000)
    return float(np.median(off))


def fade(x, a=0.004, b=0.01):
    n, m = int(a * SR), int(b * SR)
    if n: x[:n] *= np.linspace(0, 1, n)[:, None]
    if m: x[-m:] *= np.linspace(1, 0, m)[:, None]
    return x


class Mix:
    def __init__(self, sec): self.x = np.zeros((int(sec * SR) + SR, 2), np.float32); self.sec = sec
    def add(self, y, at, gain=1.0):
        i = int(round(at * SR))
        if i < 0: y, i = y[-i:], 0
        y = y[:max(0, len(self.x) - i)]
        self.x[i:i + len(y)] += y * gain
    def save(self, name, grid, beats):
        x = self.x[:int(self.sec * SR)]
        rms = np.sqrt((x ** 2).mean()); x = x * (10 ** (-17 / 20) / rms)
        x = np.tanh(x * 1.0) if np.abs(x).max() > 0.98 else x
        n = int(0.25 * SR); x[-n:] *= np.linspace(1, 0, n)[:, None]
        wavfile.write(OUT / f'{name}.wav', SR, (np.clip(x, -1, 1) * 32767).astype(np.int16))
        (OUT / f'{name}.json').write_text(json.dumps({'grid': grid, 'beats': [round(float(b) * 1000, 2) for b in beats], 'ms': round(self.sec * 1000)}))


def bar_bpm(d, k, bars=8):
    s = np.diff(d[k:k + bars + 1]); return 240 / float(np.mean(s))


def plain(name, path, beats, downbeats, at, bars, lead=0.25, tail=0.0):
    k = int(np.argmin(np.abs(downbeats - at)))
    d0 = downbeats[k]
    bpm = bar_bpm(downbeats, k, bars)
    sec = lead + bars * 240 / bpm + tail
    inside = beats[(beats >= d0 - 1e-6) & (beats < d0 + sec - lead)]
    off = onset_offset(path, inside)
    m = Mix(sec); m.add(fade(decode(path, d0 - lead, sec + 0.05)), 0)
    n = np.round((inside - d0) * bpm / 60)
    drift = np.abs((inside - d0) - n * 60 / bpm).max() * 1000
    print(f'{name:12} bpm {bpm:.2f}  {sec:.1f} s  grid drift {drift:.0f} ms  hits {off:+.0f} ms from the grid')
    m.save(name, [[lead * 1000, bpm, 4]], inside - d0 + lead)


def track(name, folder, at, bars, lead=0.25, tail=0.0):
    a = json.loads((ROOT / f'data/out/hold/{name}.json').read_text())
    s = max((s for s in a['sections'] if s['startSec'] <= at), key=lambda s: s['startSec'])
    beat = 60 / s['bpm']
    beats = np.arange(s['startSec'], s['endSec'], beat)
    path = MUSIC / folder / f'{name}.mp3'
    beats = beats + onset_offset(path, beats[(beats > at) & (beats < at + 15)]) / 1000
    return path, beats, beats[::4]


KICK_T = np.arange(int(0.16 * SR)) / SR
KICK = np.sin(2 * np.pi * (48 * KICK_T + 9 * (1 - np.exp(-KICK_T * 38)))) * np.exp(-KICK_T * 20)
rng = np.random.default_rng(3)
def noise(sec, decay, hp=True):
    n = rng.standard_normal(int(sec * SR)); n = np.diff(n, prepend=0) if hp else n
    return (n * np.exp(-np.arange(len(n)) / SR * decay)).astype(np.float32)
st = lambda y: np.repeat(np.asarray(y, np.float32)[:, None], 2, 1)
def riser(sec):
    n = rng.standard_normal(int(sec * SR)); u = np.linspace(0, 1, len(n)); n = np.diff(n, prepend=0)
    return st(n * u ** 2.2 * 0.5)


def landing(name, a_id, a_at, a_bars, b_id, b_at, b_bars, lead=0.25):
    pa, ba, da = song(a_id); pb, bb, db = song(b_id)
    ka, kb = int(np.argmin(np.abs(da - a_at))), int(np.argmin(np.abs(db - b_at)))
    bpa, bpb = bar_bpm(da, ka, a_bars), bar_bpm(db, kb, b_bars)
    land = lead + a_bars * 240 / bpa
    sec = land + b_bars * 240 / bpb
    m = Mix(sec)
    a = decode(pa, da[ka] - lead, land); n = int(1.6 * SR); a[-n:] *= np.linspace(1, 0.12, n)[:, None]
    m.add(fade(a), 0)
    m.add(fade(decode(pb, db[kb], sec - land + 0.05), 0.002), land)
    m.add(riser(2.0), land - 2.0, 0.22); m.add(st(noise(0.9, 5)), land, 0.16)
    m.save(name, [[lead * 1000, bpa, 4], [land * 1000, bpb, 4]], np.concatenate([lead + np.arange(a_bars * 4) * 60 / bpa, bb[(bb >= db[kb] - 1e-6) & (bb < db[kb] + sec - land)] - db[kb] + land]))
    print(f'{name:12} {bpa:.1f} -> {bpb:.1f}  lands at {land:.2f} s of {sec:.1f}')


def remix(name, a_id, a_at, b_id, b_at, blocks, roll_bars, b_bars, lead=0.25):
    """A stand-in for the live remix being tried: the song itself, faster every block, under a party kit, a roll, the landing."""
    pa, ba, da = song(a_id); pb, bb, db = song(b_id)
    ka, kb = int(np.argmin(np.abs(da - a_at))), int(np.argmin(np.abs(db - b_at)))
    base = bar_bpm(da, ka, 8); src = da[ka]; at = lead
    grid, beats, parts = [], [], []
    total_bars = sum(b for b, _ in blocks)
    for i, (bars, tempo) in enumerate(blocks):
        bpm = base * tempo; beat = 60 / bpm
        grid.append([at * 1000, bpm, 4])
        parts.append((fade(decode(pa, src, bars * 240 / base, tempo), 0.004, 0.006), at, 1.0 if i < len(blocks) else 0.5))
        roll_from = bars * 4 - (roll_bars * 4 if i == len(blocks) - 1 else 0)
        for k in range(bars * 4):
            t = at + k * beat; beats.append(t)
            if k < roll_from:
                parts.append((st(KICK), t, 0.62))
                parts.append((st(noise(0.05, 90)), t + beat / 2, 0.10 + 0.04 * i))
                if k % 2: parts.append((st(noise(0.14, 28)), t, 0.16))
        if i == len(blocks) - 1:
            n = roll_bars * 16
            for k in range(n):
                parts.append((st(noise(0.09, 45)), at + roll_from * beat + k * beat / 4, 0.05 + 0.20 * (k / n) ** 1.5))
            parts.append((riser(roll_bars * 4 * beat), at + roll_from * beat, 0.25))
        src += bars * 240 / base; at += bars * 4 * beat
    land = at; bpb = bar_bpm(db, kb, b_bars); sec = land + b_bars * 240 / bpb
    grid.append([land * 1000, bpb, 4])
    m = Mix(sec)
    for y, t, g in parts: m.add(y, t, g)
    m.x[int(land * SR):] = 0
    m.add(fade(decode(pb, db[kb], sec - land + 0.05), 0.002), land, 1.15); m.add(st(noise(1.2, 4)), land, 0.2); m.add(st(KICK), land, 0.8)
    beats += list(bb[(bb >= db[kb] - 1e-6) & (bb < db[kb] + sec - land)] - db[kb] + land)
    m.save(name, grid, np.array(beats))
    print(f'{name:12} {[round(g[1]) for g in grid]} bpm, lands at {land:.2f} s of {sec:.1f}')


plain('window', *song(50), 54.5756, 8)
plain('dance', *song(75), 154.4778, 8)
plain('title', *song(61), 52.9467, 8)
landing('landing', 65, 32.4022, 2, 6, 41.0356, 4)
plain('intro', *track('parasail-minigame', 'intro', 11.7, 1), 11.807, 8)
plain('celebration', *track('mkwii-grand-prix-1st-place', 'celebration', 20.4, 1), 20.4334, 12)
# 194 beats a minute: the screens pulse every second beat (beat-glide.ts maxSidesPerMinute), so the clip's grid does too.
g = json.loads((OUT / 'celebration.json').read_text()); g['grid'] = [[g['grid'][0][0], g['grid'][0][1] / 2, 2]]; g['beats'] = g['beats'][::2]
(OUT / 'celebration.json').write_text(json.dumps(g))
f = json.loads((ROOT / 'data/out/interval/breaks/finesse-remix-feat-cardi-b-bruno-mars.json').read_text())
plain('break', next((ROOT / 'data/media/interval/breaks').glob('29 *')), np.array(f['beats']), np.array(f['downbeats']), 59.63, 6)
plain('finale', *song(122), 137.3556, 8)
plain('tile', *song(24), 52.8133, 6, lead=1.2)
plain('cell', *song(47), HOOK(47), 6, lead=1.2)
plain('line', *song(41), HOOK(41), 6, lead=1.2)
plain('room', *song(66), HOOK(66), 7)
remix('suspense', 11, 33.9933, 133, 56.7822, [(4, 1.03), (5, 1.13)], 1, 3)
