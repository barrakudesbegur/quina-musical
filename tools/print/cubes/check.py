"""Simulate assembly. A quarter-circle bend at the neutral axis joins each pair of rigid panels.
With barbs retracted the whole path must be clear. With them extended the last two folds
should engage, then clear the wall at rest. This tests geometry, not force or fatigue.
"""

import itertools

import numpy as np

import geometry as g

# Each path is the ordered strip of five panels on the plate.
PATHS = {
    1: [(0, 0), (1, 0), (2, 0), (3, 0), (3, 1)],
    2: [(0, 1), (1, 1), (2, 1), (2, 2), (3, 2)],
    3: [(0, 2), (1, 2), (1, 3), (2, 3), (3, 3)],
}
ORDER = {1: (0, 1, 2, 3), 2: (0, 1, 2, 3), 3: (2, 3, 1, 0)}


def step(a, b, degrees):
    """Transform from child exterior frame to parent frame for this bend."""
    dx, dy = np.subtract(b, a)
    d = np.array([dx, dy, 0])
    n = np.array([0, 0, 1])
    angle = np.deg2rad(degrees)
    c, s = np.cos(angle), np.sin(angle)
    rot = np.eye(3) + (c - 1) * (np.outer(d, d) + np.outer(n, n)) + s * (np.outer(n, d) - np.outer(d, n))
    setback = (g.SPAN / angle + g.WEB / 2) * np.tan(angle / 2) if angle else g.SPAN / 2
    m = np.eye(4)
    m[:3, :3] = rot
    m[:3, 3] = (g.HALF - g.SETBACK + setback) * (d + rot @ d)
    return m


def validate(number, clipped):
    path = PATHS[number]
    poses, top = g.frames(number)
    panels = g.panel_geometry(poses, top, clipped=clipped)
    chain = [np.eye(4) for _ in path]
    closed = set()
    for step_index, index in enumerate(ORDER[number]):
        # Transform each side relative to the hinge under test.
        for j, (a, b) in enumerate(itertools.pairwise(path)):
            chain[j + 1] = np.eye(4) if j == index else chain[j] @ step(a, b, 90 if j in closed else 0)
        parts = [panels[cell].transform(matrix[:3]) for cell, matrix in zip(path, chain)]
        fixed = g.Solid.batch_boolean(parts[: index + 1], g.OpType.Add)
        moving = g.Solid.batch_boolean(parts[index + 1 :], g.OpType.Add)

        def interference(deg, index=index, fixed=fixed, moving=moving):
            m = chain[index] @ step(path[index], path[index + 1], deg)
            return abs((fixed ^ moving.transform(m[:3])).volume())

        assert interference(90) < 1e-6
        peak = max(interference(deg) for deg in np.r_[np.arange(0, 82, 2), np.arange(82, 90, 0.25)])
        if clipped:
            assert peak < 1e-6, (number, index, "obstructed", peak)
        elif step_index >= 2:
            assert peak > 0.1, (number, index, "missing engagement")
        closed.add(index)


if __name__ == "__main__":
    for number in PATHS:
        validate(number, True)
        validate(number, False)
        print(f"Net {number} cleared the insertion and engagement checks.")
