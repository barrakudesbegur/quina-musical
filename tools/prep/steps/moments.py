"""What each hook sounds like to the room (D689): data/repertoires/<name>/moments.json, heard once with every hook of a
song side by side, into the hooks of its analysis. The show plans a round's hooks with it
(apps/show/engine/src/plan/round-hooks.ts).

One list per song id, a note per hook:
- `sec`: where the hook was; `moment`: the `sec` of the first hook of the song that feels like the same moment (its own
  when none does);
- `kind`: chorus, drop, riff, chant, verse, prechorus, rap, spoken, bridge, breakdown, intro or outro;
- `energy`: 1 (bare) to 5 (the full band); `known`: how sure the room is to know the song from it, 1 to 10;
- `label`: a few words, for a person reading the file.

A hook takes the note of the nearest one within a second. Moved further by hand, it has none: a moment of its own.
"""
from __future__ import annotations

import json
from pathlib import Path

NEAR_SEC = 1.0
FIELDS = ("moment", "kind", "energy", "known")


def load(path: Path) -> dict[str, list[dict]]:
    """The repertoire's notes by song id; none without the file."""
    return json.loads(path.read_text()) if path.exists() else {}


def fill(hooks: list[dict], notes: list[dict] | None) -> None:
    """Put each hook's note in it."""
    for hook in hooks:
        sec = hook.get("downbeatSec")
        if sec is None or not notes:
            continue
        note = min(notes, key=lambda n: abs(n["sec"] - sec))
        if abs(note["sec"] - sec) <= NEAR_SEC:
            hook.update({field: note[field] for field in FIELDS})
