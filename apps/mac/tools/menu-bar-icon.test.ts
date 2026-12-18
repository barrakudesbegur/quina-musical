// The menu-bar icon's art (D623): DiscoBall.swift is badge.svg's paths as they are now (else `node
// apps/mac/tools/menu-bar-icon.ts`), and the reader refuses what it can't read rather than drawing it wrong.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { BADGE_SVG, SWIFT_FILE, readBadge, swiftSource } from './menu-bar-icon.ts';

test('DiscoBall.swift is generated from the player app’s badge.svg as it is now', () => {
  const badge = readBadge(fs.readFileSync(BADGE_SVG, 'utf8'));
  assert.equal(fs.readFileSync(SWIFT_FILE, 'utf8'), swiftSource(badge), 'stale: node apps/mac/tools/menu-bar-icon.ts');
  // The ball shows; the grid's six lines cut it; the hanger shows again over them.
  assert.deepEqual(badge.layers.map((l) => [l.shows, l.fill, l.lineWidth]), [
    [true, true, 24], [false, false, 22], [false, false, 22], [false, false, 22], [false, false, 22], [false, false, 22], [false, false, 22], [true, false, 22],
  ]);
  assert.deepEqual([badge.side, badge.tx, badge.ty, badge.scale], [96, 10.9, -4.8, 0.27]);
});

test('a path command or a colour it can’t read is refused', () => {
  const svg = (d: string, colour = '#000') =>
    `<svg viewBox="0 0 96 96"><defs><mask id="m"><path d="${d}" fill="none" stroke="${colour}" stroke-width="22"/></mask></defs><g transform="translate(1 2) scale(0.5)"><rect fill="#fff" mask="url(#m)"/></g></svg>`;
  assert.equal(readBadge(svg('M1 2L3 4C5 6 7 8 9 10Z')).layers[0]!.commands.length, 4);
  assert.throws(() => readBadge(svg('M1 2l3 4')), /path command «l»/);
  assert.throws(() => readBadge(svg('M1 2Q3 4 5 6')), /path command «Q»/);
  assert.throws(() => readBadge(svg('M1 2L3 4 5 6')), /implicit repeated L/);
  assert.throws(() => readBadge(svg('M1 2', '#888')), /not all white or all black/);
});
