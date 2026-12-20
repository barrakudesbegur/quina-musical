// «Ara sona»'s music panel (IntervalMusic), 5 Dec 2026, the user: "in breaks there's a next song button, can you also add
// a prev song button? it would have no lavel, just the icon, and it disables when there's no prev song. ... I want the
// next button to also be just an icon. and move the song pool selector to the right of the panel, make the selector
// smaller ... and put the prev & next buttons under the selector using same width." The drawn layout is checked on the
// screens (the agent's shots); here, what the code must keep: icon-only buttons with their names, ⏮'s rule, the xs picker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { sceneAllows } from '@quina/protocol';
import { ICONS } from '../../../../console/actions.ts';
import { CONSOLE_COMMANDS } from '../../../../console/config.ts';
import { S } from '../../../../console/strings.ts';
import { LINE_ICONS } from '../../../../../packages/ui/icons/line.ts';

const music = fs.readFileSync(path.resolve(import.meta.dirname, '../../../../console/components/IntervalMusic.svelte'), 'utf8');

test('⏮ and ⏭ are icon-only, with their Catalan names spoken and as the tooltip', () => {
  assert.deepEqual([S.intervalMusic.back, S.intervalMusic.skip], ['Cançó anterior', 'Cançó següent']);
  for (const [id, icon, label] of [['intervalBack', 'skip-back', S.intervalMusic.back], ['intervalSkip', 'skip', S.intervalMusic.skip]] as const) {
    const preset = ICONS[id];
    assert.deepEqual([preset.icon, preset.label, preset.tooltip, preset.stretch, preset.size], [icon, label, true, true, 's'], id);
    assert.ok(icon in LINE_ICONS, `${id}: no drawing ${icon}`);
    assert.match(music, new RegExp(`<IconButton\\s+\\{\\.\\.\\.ICONS\\.${id}\\}`), `${id}: an IconButton`);
  }
  assert.doesNotMatch(music, /<Button\b/, 'no labelled Button left in the panel');
  assert.ok(CONSOLE_COMMANDS.includes('intervalBack'));
  assert.equal(S.commands.intervalBack, 'Cançó anterior', 'a refusal names it');
});

test('⏮ is disabled unless the state says a track played before; it is allowed wherever ⏭ is; the picker is xs', () => {
  assert.ok(music.includes("disabled={unknown || !model.can('intervalBack') || track?.previous !== true || playingThrow !== null}"));
  assert.ok(music.includes("disabled={unknown || !model.can('intervalSkip') || !track || playingThrow !== null}"));
  assert.ok(music.includes("disabled={unknown || !model.can('intervalSet')}"));
  for (const scene of ['interval', 'after', 'before', 'play'] as const) {
    for (const intervalMusic of [true, false]) {
      const ctx = { scene, celebrating: null, introduced: false, paused: false, intervalMusic };
      assert.equal(sceneAllows('intervalBack', ctx), sceneAllows('intervalSkip', ctx), `${scene}, a set ${intervalMusic ? '' : 'not '}playing`);
    }
  }
  assert.match(music, /<SegmentedControl\s+size="xs"/);
});

test('the music control uses Catalan and names Background music separately from the show Pause', () => {
  assert.equal(S.intervalMusic.background, 'Posa música de fons');
  assert.equal(S.intervalMusic.backgroundPlaying, S.volumes.keys.pausa.label);
  assert.equal(S.intervalMusic.silence, S.menu.panic);
  assert.equal(S.pause.start, 'Pausa');
  assert.doesNotMatch(music, /BREAK_SET_OPTIONS|data-testid="break-set"/);
});
