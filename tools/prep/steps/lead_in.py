"""The lead-in a hook starts with until somebody sets it: how long before it a transition may start bringing the song in.

It looks for what a DJ would want heard before the landing, in this order:
  1. the voice: the hook's sung line often starts before its downbeat («and I… will always»), so the lead-in starts where
     that line does, after the last breath before the hook;
  2. a drop into the hook: the bars before it are clearly quieter and end in a fill or a rise, so it starts with the last
     bar of them;
  3. nothing stands out: last year's usual one-second fade (73% of 2025's 386 hand-set hooks used 1 s or more).
It is a suggestion: the page shows it as one, and a hook with a lead-in set by hand never uses it.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

HOP_SEC = 0.05
FLOOR_DB = -90.0
DEFAULT_SEC = 1.0
MAX_SEC = 6.0
# A voice sings within this of its loud level in the song; a breath is quieter than that for at least BREATH_SEC.
SINGS_UNDER_LOUD_DB = 18.0
SINGS_AT_LEAST_DB = -42.0
BREATH_SEC = 0.25
# A line that starts closer than this to the hook starts on it.
ON_HOOK_SEC = 0.12
# Room before the first syllable, so its consonant isn't cut.
AIR_SEC = 0.08
# A lead-in this much quieter than the hook's first bar is a wait, not a rise: two beats of it at most.
QUIET_DB = 14.0
QUIET_BEATS = 2
# The hook drops when its first bar is this much louder than the bar before it.
DROP_DB = 4.0


def _loud(level: np.ndarray) -> float:
    return float(np.percentile(level, 95)) if len(level) else FLOOR_DB


def sung_from(vocals: np.ndarray, sec: float) -> float | None:
    """Where the line being sung at the hook (or right up to it) began: seconds before `sec`, None when nobody sings
    into the hook or the voice has no breath within reach."""
    threshold = max(_loud(vocals) - SINGS_UNDER_LOUD_DB, SINGS_AT_LEAST_DB)
    at = int(round(sec / HOP_SEC))
    first = max(0, at - int(round((MAX_SEC + BREATH_SEC) / HOP_SEC)))
    sings = vocals[first:at] > threshold
    breath = int(round(BREATH_SEC / HOP_SEC))
    if not len(sings) or not sings[-breath:].any():
        return None
    quiet = 0
    for back in range(1, len(sings) + 1):
        quiet = 0 if sings[-back] else quiet + 1
        if quiet == breath:
            return (back - breath) * HOP_SEC
    return None


def drops(levels: dict[str, np.ndarray], sec: float, bar: float) -> bool:
    """The band gets clearly louder at the hook than in the bar before it (a voice coming in alone is no drop)."""
    total = 10 * np.log10(sum(10 ** (levels[part] / 10) for part in levels if part != "vocals"))
    at, span = int(round(sec / HOP_SEC)), max(1, int(round(bar / HOP_SEC)))
    before, after = total[max(0, at - span):at], total[at:at + span]
    return bool(len(before) and len(after) and np.mean(after) - np.mean(before) >= DROP_DB)


def quiet_before(levels: dict[str, np.ndarray], sec: float, lead: float, bar: float) -> bool:
    """The song over the lead-in is far quieter than at the hook."""
    total = 10 * np.log10(sum(10 ** (level / 10) for level in levels.values()))
    at = int(round(sec / HOP_SEC))
    before, after = total[max(0, at - int(lead / HOP_SEC)):at], total[at:at + max(1, int(round(bar / HOP_SEC)))]
    return bool(len(before) and len(after) and np.mean(after) - np.mean(before) >= QUIET_DB)


def suggest(levels: dict[str, np.ndarray], sec: float, beats: list[float], beats_per_bar: int = 4) -> float:
    k = int(np.argmin(np.abs(np.asarray(beats) - sec)))
    beat = float(beats[k] - beats[k - 1]) if k else (float(beats[1] - beats[0]) if len(beats) > 1 else 0.5)
    bar = beat * beats_per_bar
    line = sung_from(levels["vocals"], sec)
    if line is not None and line > ON_HOOK_SEC:
        lead = line + AIR_SEC
        if quiet_before(levels, sec, lead, bar):
            lead = min(lead, QUIET_BEATS * beat)
    elif drops(levels, sec, bar):
        lead = bar
    else:
        lead = DEFAULT_SEC
    return round(float(min(lead, MAX_SEC, sec)), 2)


def fill(hooks: list[dict], levels_file: Path, beats: list[float], beats_per_bar: int = 4) -> None:
    """Every hook nobody set a lead-in for gets the suggested one, the one the hook editor shows dashed: the levels file's
    at the hook's nearest beat (tools/prep/levels.py). A file made on other beats is asked again from its levels. Without
    the file, or the beats, a hook keeps none and plays without a lead-in."""
    due = [hook for hook in hooks if hook.get("downbeatSec") is not None and hook.get("leadInSec") is None]
    if not due or not len(beats) or not levels_file.exists():
        return
    doc = json.loads(levels_file.read_text())
    ready = doc["leadIn"] if len(doc["leadIn"]) == len(beats) else None
    levels = None if ready else {part: np.asarray(level, dtype=float) for part, level in doc["parts"].items()}
    for hook in due:
        sec = hook["downbeatSec"]
        beat = int(np.argmin(np.abs(np.asarray(beats) - sec)))
        lead = ready[beat] if ready else suggest(levels, float(beats[beat]), beats, beats_per_bar)
        hook["leadInSec"] = round(min(sec, lead), 4)
