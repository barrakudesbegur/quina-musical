import numpy as np
import pytest
from steps.beats import fixed_grid


def test_measured_grid_includes_pickups_and_keeps_the_anchor():
    beats, bars = fixed_grid(146, 105, 30.05, 4)
    assert np.allclose(np.diff(beats), 60 / 105)
    assert np.allclose(np.diff(beats[bars]), 240 / 105)
    assert beats[bars[13]] == pytest.approx(30.05)
    assert 0 <= beats[0] and beats[-1] < 146
    pickup, bars = fixed_grid(13, 120, 1.25, 4)
    assert pickup[0] == 0.25 and pickup[bars[0]] == 1.25
    with pytest.raises(ValueError):
        fixed_grid(60, 0, 4, 4)


def test_local_edits_preserve_live_tempo_and_reject_stale_timestamps():
    from steps.beats import edit_peaks
    raw = np.array([0, .51, .59, 1.5, 2.01])
    beats, bars = edit_peaks(raw, raw[[0, 2, 4]], {"omitSec": [.59], "insertSec": [1.01]})
    assert np.allclose(beats, [0, .51, 1.01, 1.5, 2.01])
    assert np.allclose(bars, [0, 2.01])
    with pytest.raises(ValueError):
        edit_peaks(beats, bars, {"omitSec": [.59]})
    with pytest.raises(ValueError):
        edit_peaks(beats, bars, {"insertSec": [1.5]})
