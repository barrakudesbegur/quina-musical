import numpy as np

from audit_beats import kick_times, review


def test_isolated_kicks_at_and_between_beats():
    sr = 48000
    t = np.arange(sr * 8) / sr
    phase = (t - .25) % .5
    kicks = kick_times(np.sin(2 * np.pi * 70 * phase) * np.exp(-30 * phase), sr)
    grid = np.arange(0, 9, .5)
    assert np.allclose(kicks, grid[:16] + .25, atol=.012)
    assert "beats from grid" in review(grid, kicks, 0, 120)[0]
    assert not review(grid + .25, kicks, .25, 120)
    assert not review(grid, grid + np.tile([-.005, .005], 9), 0, 120)


def test_tempo_and_phase_are_independent():
    grid = np.arange(0, 12, .5)
    assert "uneven spacing" in review(np.delete(grid, 4), grid, 0, 120)
    assert "local tempo differs from track" in review(grid / 2, grid, 0, 120)
    assert review(grid, None, 0, 120) == ["no drum recording"]
    assert review(grid, np.array([]), 0, 120) == ["few clear kicks"]
