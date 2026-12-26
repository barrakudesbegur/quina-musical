"""What each hook sounds like (tools/prep/steps/moments.py): into the hooks, and from them into the index."""
import json

import analyze
import repertoire as repertoires
from steps import moments

NOTES = [
    {"sec": 60.0, "moment": 60.0, "kind": "chorus", "energy": 5, "known": 10, "label": "Title line"},
    {"sec": 120.0, "moment": 60.0, "kind": "chorus", "energy": 5, "known": 9, "label": "Title line again"},
]


def test_a_hook_takes_the_note_of_the_nearest_one_within_a_second():
    hooks = [{"downbeatSec": 60.4}, {"downbeatSec": 119.2}, {"downbeatSec": 63.0}, {"id": "no downbeat"}]
    moments.fill(hooks, NOTES)
    assert [(h.get("moment"), h.get("known")) for h in hooks] == [(60.0, 10), (60.0, 9), (None, None), (None, None)]
    assert "label" not in hooks[0]
    untouched = [{"downbeatSec": 60.0}]
    moments.fill(untouched, None)
    assert untouched == [{"downbeatSec": 60.0}]


def test_no_file_no_notes(tmp_path):
    assert moments.load(tmp_path / "moments.json") == {}


def test_the_notes_reach_the_index():
    hook = {"id": "7-best-0", "tag": "best", "downbeatSec": 60.0, "valid": True}
    moments.fill([hook], NOTES)
    row = analyze.index_row({"songId": 7, "title": "T", "artist": "A", "source": {"durationSec": 200.0}, "tempo": {"bpm": 120.0, "beatsPerBar": 4,
        "barSecMedian": 2.0, "isStable": True}, "key": None, "loudness": {"gainToTargetDb": 0.0}, "flags": [], "hooks": [hook, {**hook, "id": "7-main-0", "moment": None}]})
    assert {k: row["hooks"][0][k] for k in moments.FIELDS} == {"moment": 60.0, "kind": "chorus", "energy": 5, "known": 10}


def test_the_2026_file_is_whole():
    """Every drafted hook of the night's songs has its note, and every moment is a hook of its song."""
    root = repertoires.load("2026").overrides_dir
    notes = moments.load(root.parent / "moments.json")
    kinds = {"chorus", "drop", "riff", "chant", "verse", "prechorus", "rap", "spoken", "bridge", "breakdown", "intro", "outro"}
    for song, own in notes.items():
        secs = {n["sec"] for n in own}
        for n in own:
            assert n["moment"] in secs and n["moment"] <= n["sec"], song
            assert n["kind"] in kinds and 1 <= n["energy"] <= 5 and 1 <= n["known"] <= 10, song
        hooks = [{"downbeatSec": h["downbeatSec"]} for h in json.loads((root / f"{song}.json").read_text())["autoHooks"].values()]
        moments.fill(hooks, own)
        assert all("known" in h for h in hooks), song
