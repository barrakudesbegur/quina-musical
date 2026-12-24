"""PROTOTYPE TOOL: each clip's motion, as drawn, against its song's beats. python tools/beat-ideas/check.py <work dir> [clip ...]"""
import json, sys
from pathlib import Path
import numpy as np
W = Path(sys.argv[1])
STEPS = {'march', 'trio', 'windup'}
EVERY = {'title': (16, 0), 'welcome': (16, 0), 'room': (4, 0), 'break': (8, 2)}  # beats between two peaks, and the first one
FROM = {'intro': 4, 'celebration': 5, 'tile': 3, 'cell': 2, 'line': 4, 'dance': 17, 'landing': 8}
for name in sys.argv[2:] or [p.name[:-17] for p in sorted(W.glob('*.video.probe.json')) if 'draft' not in p.name and 'today' not in p.name]:
    a = json.loads((W / 'audio' / f"{'suspense' if name in STEPS else 'intro' if name == 'welcome' else name}.json").read_text())
    p = json.loads((W / f'{name}.video.probe.json').read_text())
    t = np.array([x[0] for x in p]); v = np.array([float(x[1] or 0) for x in p])
    grid = a['grid']; beats = []
    for i, (at, bpm, _) in enumerate(grid):
        end = grid[i + 1][0] if i + 1 < len(grid) else t[-1]
        beats += [at + k * 60000 / bpm for k in range(int(round((end - at) / (60000 / bpm) + (0 if i + 1 < len(grid) else 0.4))))]
    beats = np.array(beats)
    if name in STEPS:
        land = int(np.argmin(np.abs(beats - grid[-1][0])))
        scale = 288 if name == 'trio' else 1  # px between two covers at two thirds of 432
        off = []
        for b in beats[1:land + 1]:
            x = np.interp(b, t, v) / (432 * 1.0 if name == 'trio' else 1)
            if name == 'trio': x -= 720 / 432
            off.append(abs(x - round(x)))
        print(f'{name:12} on every beat up to the landing within {max(off):.3f} of a cover (median {np.median(off):.3f}), {len(off)} beats')
        continue
    step, first = EVERY.get(name, (1, 0))
    err = []
    if name == 'landing': beats = beats[:12]  # the knock and its three echoes
    for k in range(max(first, 0), len(beats), step):
        if k < FROM.get(name, 0) or beats[k] < t[0] + 90 or beats[k] > t[-1] - 120: continue
        half = 0.3 * (beats[1] - beats[0])
        m = (t > beats[k] - half) & (t < beats[k] + half)
        i = np.flatnonzero(m)[np.argmax(v[m])]
        if v[m].max() - v[m].min() < 1e-3 or i in (0, len(v) - 1): continue
        d = v[i - 1] - 2 * v[i] + v[i + 1]
        err.append(t[i] + (0 if d == 0 else 0.5 * (v[i - 1] - v[i + 1]) / d) * (t[1] - t[0]) - beats[k])
    e = np.array(err)
    print(f'{name:12} {len(e)} peaks, {np.median(e):+.0f} ms median, {np.abs(e).max():.0f} ms the furthest from its beat' if len(e) else f'{name}: nothing moved')
