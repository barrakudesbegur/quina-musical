"""Automatic hooks (tools/prep/steps/hook_detect.py) on made-up per-bar features, and approved candidates becoming
hooks (tools/prep/steps/hooks.py with_auto_hooks)."""
from __future__ import annotations

import numpy as np

from steps import hook_detect as hd
from steps import hooks as hooks_step


def structure(*sections: tuple[str, int]) -> list[str]:
    """Bar by bar, the section each bar belongs to: ("verse", 8), ("chorus", 8)…"""
    return [name for name, bars in sections for _ in range(bars)]


SONG = structure(("intro", 4), ("verse", 8), ("chorus", 8), ("verse", 8), ("chorus", 8), ("bridge", 4), ("chorus", 8), ("outro", 4))
CHORUS_STARTS = [k for k in range(1, len(SONG)) if SONG[k] == "chorus" and SONG[k - 1] != "chorus"]


def features(seed: int = 1) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Chroma and MFCC that repeat by section (with a little noise), bar levels (the chorus loudest) and vocals
    (silent in the intro, bridge and outro)."""
    rng = np.random.default_rng(seed)
    names = sorted(set(SONG))
    chroma_of = {n: rng.random(12) for n in names}
    mfcc_of = {n: rng.normal(size=13) * 3 for n in names}
    chroma = np.array([chroma_of[n] + 0.05 * rng.random(12) for n in SONG])
    mfcc = np.array([mfcc_of[n] + 0.2 * rng.normal(size=13) for n in SONG])
    level = {"intro": -19, "verse": -18, "chorus": -12, "bridge": -20, "outro": -26}
    bar_db = np.array([level[n] + rng.normal() * 0.3 for n in SONG])
    vocals = np.array([-60.0 if n in ("intro", "bridge", "outro") else -18.0 for n in SONG])
    return chroma, mfcc, bar_db, vocals


def test_the_sections_are_found_and_the_loudest_returning_one_scores_at_its_starts():
    chroma, mfcc, bar_db, _ = features()
    kinds = hd.section_kinds(chroma, mfcc, 5)
    # Every chorus bar is one kind, and no verse bar is that kind.
    chorus_kind = {int(kinds[k]) for k, n in enumerate(SONG) if n == "chorus"}
    assert len(chorus_kind) == 1
    assert all(int(kinds[k]) not in chorus_kind for k, n in enumerate(SONG) if n == "verse")
    starts = hd.chorus_starts(kinds, bar_db)
    best = sorted(range(len(starts)), key=lambda k: -starts[k])[:3]
    assert sorted(best) == CHORUS_STARTS


def test_the_candidates_are_the_chorus_starts_at_least_8_bars_apart_and_on_the_phrase_grid():
    chroma, mfcc, bar_db, vocals = features()
    score, evidence = hd.bar_scores(chroma, mfcc, bar_db, vocals)
    candidates, phase = hd.detect(score, evidence)
    bars = [c.bar for c in candidates]
    # Proposals, not answers: every chorus start is among the top four (the verse after a quiet intro can look like
    # one, and which comes first can change with the BLAS build: a human approves them anyway).
    assert set(CHORUS_STARTS) <= set(bars[:4])
    assert all(abs(a - b) >= hd.MIN_GAP_BARS for i, a in enumerate(bars) for b in bars[i + 1:])
    assert phase == CHORUS_STARTS[0] % 4
    assert set(candidates[0].evidence) == {"chorus", "jump", "vocal"}


def test_energy_jumps_and_vocal_onsets():
    bar_db = np.array([-20.0] * 8 + [-12.0] * 8)
    jump = hd.energy_jump(bar_db)
    assert int(np.argmax(jump)) == 8 and jump[8] == 8.0
    vocals = np.array([-60.0, -60.0, -60.0, -18.0, -18.0, -60.0, -20.0, -60.0, -60.0, -16.0])
    # The first entrance (the first verse) is left out; a single silent bar is no entrance; the return is.
    assert list(hd.vocal_onset(vocals)) == [0, 0, 0, 0, 0, 0, 0, 0, 0, 1]


def test_refine_moves_a_bar_onto_the_grid_only_when_the_grid_bar_scores_nearly_as_well():
    score = np.zeros(20)
    score[9], score[8] = 1.0, 0.95
    assert hd.refine(score, 9, phase=0) == 8
    score[8] = 0.5
    assert hd.refine(score, 9, phase=0) == 9, "not when the grid bar is much weaker"
    assert hd.refine(score, 12, phase=0) == 12, "already on the grid"


def test_a_hand_tag_is_suggested_a_shift_only_onto_a_clearly_better_grid_bar():
    score = np.full(20, 0.2)
    score[8] = 0.6
    assert hd.suggest_shift(score, phase=0, bar=9) == -1
    assert hd.suggest_shift(score, phase=0, bar=8) == 0, "already the best"
    score[8] = 0.3
    assert hd.suggest_shift(score, phase=0, bar=9) == 0, "not clearly better"
    score[10] = 0.9
    assert hd.suggest_shift(score, phase=0, bar=9) == 0, "bar 10 is off the grid"


def test_approved_candidates_become_hooks_after_the_hand_tags():
    song = {"id": 7, "timestamps": [{"tag": "best", "time": 40.0}]}
    override = {"autoHooks": {"7-auto-1": {"tag": "main", "downbeatSec": 90.5}, "7-auto-0": {"tag": "main", "downbeatSec": 62.0}}}
    merged = hooks_step.with_auto_hooks(song, override)
    assert [(s["tag"], s["time"], s.get("auto")) for s in merged["timestamps"]] == [
        ("best", 40.0, None), ("main", 62.0, "7-auto-0"), ("main", 90.5, "7-auto-1")]
    assert hooks_step.with_auto_hooks(song, {}) is song
    downbeats = np.arange(0, 120, 2.0)
    hooks = hooks_step.snap_hooks(merged, downbeats, downbeats, np.arange(len(downbeats)), 120.0, {}, 2.0, 4)
    assert [h["id"] for h in hooks] == ["7-best-0", "7-main-0", "7-main-1"], "the hand tag keeps its id"
    assert hooks[1]["auto"] == "7-auto-0" and hooks[1]["downbeatSec"] == 62.0


def test_alternate_and_reserve_hooks_keep_their_pickups_under_the_ids_the_review_counts():
    """The review (apps/show/engine/src/audition/review.ts autoHookIds) keeps an automatic hook's pickup under the id it
    gets here: per tag, after the song's hand tags, in time order (D643: `main` an alternate hook, `secondary` a reserve)."""
    song = {"id": 7, "timestamps": [{"tag": "main", "time": 10.0}]}
    override = {"autoHooks": {"7-auto-3": {"tag": "secondary", "downbeatSec": 100.0}, "7-auto-2": {"tag": "main", "downbeatSec": 80.0},
                              "7-auto-0": {"tag": "best", "downbeatSec": 40.0}, "7-auto-1": {"tag": "main", "downbeatSec": 60.0}},
                "hookPickupBeats": {"7-best-0": 1.0, "7-main-2": 0.5, "7-secondary-0": 1.5}}
    merged = hooks_step.with_auto_hooks(song, override)
    downbeats = np.arange(0, 120, 2.0)
    hooks = hooks_step.snap_hooks(merged, downbeats, downbeats, np.arange(len(downbeats)), 120.0, override, 2.0, 4)
    assert [(h["id"], h.get("auto"), h["downbeatSec"], h["pickupBeats"], h["valid"]) for h in hooks] == [
        ("7-main-0", None, 10.0, 0.0, True), ("7-best-0", "7-auto-0", 40.0, 1.0, True), ("7-main-1", "7-auto-1", 60.0, 0.0, True),
        ("7-main-2", "7-auto-2", 80.0, 0.5, True), ("7-secondary-0", "7-auto-3", 100.0, 1.5, True)]


def test_an_approved_hook_lands_on_its_own_downbeat_whatever_its_rounding():
    """The page saves the analysis's downbeats, rounded to 4 decimals: on a downbeat at 62.00004 s, 62.0 is that bar, with no
    pickup (it read as a half-beat pickup on 37 of 2026's 135 songs), also after a short bar (song 51 landed a bar early)."""
    song = {"id": 7}
    downbeats = np.array([58.0, 60.0, 61.0, 63.0, 65.0, 67.0]) + 0.00004
    for at in (60.0, 61.0, 63.0, 63.0001):
        merged = hooks_step.with_auto_hooks(song, {"autoHooks": {"7-auto-0": {"tag": "best", "downbeatSec": at}}})
        hook, = hooks_step.snap_hooks(merged, downbeats, downbeats, np.arange(6), 120.0, {}, 2.0, 4)
        assert (hook["downbeatSec"], hook["pickupBeats"], hook["tagBarPositionBeats"], hook["issues"]) == (round(at), 0.0, 0.0, [])
    first = hooks_step.with_auto_hooks(song, {"autoHooks": {"7-auto-0": {"tag": "best", "downbeatSec": 58.0}}})
    assert hooks_step.snap_hooks(first, downbeats, downbeats, np.arange(6), 120.0, {}, 2.0, 4)[0]["pickupBeats"] == 0.0



def test_a_provisional_best_is_the_top_undecided_candidate_and_never_overrides_a_decision():
    import hooks_auto
    doc = {"candidates": [{"id": "7-auto-0", "downbeatSec": 60.0}, {"id": "7-auto-1", "downbeatSec": 90.0}]}
    song = {"id": 7}
    assert hooks_auto.provisional_override(song, {}, doc) == {
        "autoHooks": {"7-auto-0": {"tag": "best", "downbeatSec": 60.0, "provisional": True}}}
    rejected = {"autoHooksRejected": ["7-auto-0"]}
    assert hooks_auto.provisional_override(song, rejected, doc)["autoHooks"] == {
        "7-auto-1": {"tag": "best", "downbeatSec": 90.0, "provisional": True}}, "a rejected candidate is skipped"
    main = {"autoHooks": {"7-auto-0": {"tag": "main", "downbeatSec": 60.0}}}
    assert hooks_auto.provisional_override(song, main, doc)["autoHooks"]["7-auto-1"]["tag"] == "best", "kept as main"
    assert hooks_auto.provisional_override(song, {"autoHooks": {"7-auto-1": {"tag": "best", "downbeatSec": 90.0}}}, doc) is None
    already = hooks_auto.provisional_override(song, {}, doc)
    assert hooks_auto.provisional_override(song, already, doc) is None, "a rerun changes nothing"
    assert hooks_auto.provisional_override({"id": 7, "timestamps": [{"tag": "best", "time": 30.0}]}, {}, doc) is None
    assert hooks_auto.provisional_override(song, {"autoHooksRejected": ["7-auto-0", "7-auto-1"]}, doc) is None
    assert hooks_auto.provisional_override(song, {}, None) is None


def test_only_a_best_hook_plays_as_a_draft():
    song = hooks_step.with_auto_hooks({"id": 7}, {"autoHooks": {
        "7-best": {"tag": "best", "downbeatSec": 40.0, "placed": True, "provisional": True},
        "7-alternate-1": {"tag": "main", "downbeatSec": 60.0, "placed": True, "provisional": True},
        "7-alternate-2": {"tag": "main", "downbeatSec": 80.0, "placed": True}}})
    assert [(s["tag"], s["time"]) for s in song["timestamps"]] == [("best", 40.0), ("main", 80.0)]


def test_the_provisional_flag_rides_into_the_hook_and_the_index():
    import analyze
    song = {"id": 7}
    override = {"autoHooks": {"7-auto-0": {"tag": "best", "downbeatSec": 62.0, "provisional": True},
                              "7-auto-2": {"tag": "main", "downbeatSec": 90.0}}}
    merged = hooks_step.with_auto_hooks(song, override)
    assert [s.get("provisional") for s in merged["timestamps"]] == [True, None]
    downbeats = np.arange(0, 120, 2.0)
    hooks = hooks_step.snap_hooks(merged, downbeats, downbeats, np.arange(len(downbeats)), 120.0, {}, 2.0, 4)
    assert [h.get("provisional") for h in hooks] == [True, None]
    a = {"songId": 7, "title": "T", "artist": "A", "source": {"durationSec": 120.0}, "tempo": {"bpm": 120.0, "beatsPerBar": 4, "barSecMedian": 2.0,
         "isStable": True}, "key": None, "loudness": {"gainToTargetDb": 0.0}, "flags": [], "hooks": hooks}
    assert [h.get("provisional") for h in analyze.index_row(a)["hooks"]] == [True, None]


def test_a_placed_hook_lands_exactly_where_it_was_put_with_its_lead_in():
    beats = np.arange(0, 100, 0.5)
    bars = np.arange(0, 100, 2.0)

    def derive(entry, **override):
        song = hooks_step.with_auto_hooks({"id": 7}, {"autoHooks": {"7-best": {"tag": "best", **entry}}})
        return hooks_step.snap_hooks(song, beats, bars, np.arange(0, 200, 4), 100, override, 2.0, 4)[0]

    # On a beat that starts no bar, and between two beats: neither the bars nor an old pickup move it.
    for sec in (41.5, 41.73):
        hook = derive({"downbeatSec": sec, "placed": True, "leadInSec": 2.5, "avoid": ["R6"]}, hookPickupBeats={"7-best-0": 1})
        assert (hook["downbeatSec"], hook["pickupSec"], hook["leadInSec"], hook["avoid"]) == (sec, 0, 2.5, ["R6"])
        assert bars[hook["downbeatIndex"]] == 42, "the nearest bar line, for the song's phrases"
    assert "leadInSec" not in derive({"downbeatSec": 40.0, "placed": True}), "nobody set it"
    assert derive({"downbeatSec": 1.5, "placed": True, "leadInSec": 4})["leadInSec"] == 1.5, "not before the song starts"
    assert derive({"downbeatSec": 40.3})["downbeatSec"] == 40, "a hook from before the editor still snaps to a bar"
