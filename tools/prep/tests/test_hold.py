"""The composer's loop of a track the console played live (hold.py tune_loop): a whole tune that starts again near-perfectly,
though not to the sample."""
import hold


def tune(start: float, **over) -> dict:
    return {"kind": "bars", "bars": hold.TUNE_BARS, "startSample": int(start * hold.SR), "seamScore": 0.99, "waveCorr": 0.8,
            "jumpDb": -12.0, "naturalJumpDb": 5.0, "rank": 1.0, **over}


def test_the_best_tune_is_the_composers_loop():
    best = tune(5.6, rank=1.05)
    assert hold.tune_loop([tune(3.9), best, tune(7.3)]) == {**best, "kind": "body"}
    assert best["kind"] == "bars"  # the candidates' list keeps what it measured


def test_a_span_that_only_sounds_alike_is_no_tune():
    # A club track's 32 bars: the seam is fine, the notes on its two sides aren't the same ones.
    assert hold.tune_loop([tune(307.5, seamScore=0.97, waveCorr=0.25)]) is None
    assert hold.tune_loop([tune(0.0, seamScore=0.9)]) is None
    assert hold.tune_loop([tune(0.0, jumpDb=6.0)]) is None
    assert hold.tune_loop([]) is None
