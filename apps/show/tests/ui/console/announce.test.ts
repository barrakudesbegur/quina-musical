// «Anunci» on the console (the user, 5 Dec 2026: "i dont like how the anunci button looks ... And makes all other buttons
// smaller. I think that while not in a round, every time we click parlem, we want the chime. shange the button icon and
// label to be anunci while not in a round. and remove the current anunci button. In case they dont want the chime, can
// you add a small switch ... on the button corner itself"): logic/announce.ts, Parlem's two looks (actions.ts), the
// cluster with no button of its own for it (console.css), and its words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SHOW_SCENES, announceDefault, type ShowState } from '@quina/protocol';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { flowOf } from '../../../../../packages/ui/flow.ts';
import { DEFAULT_CHIME_MS, announceView } from '../../../../console/logic/announce.ts';
import { canSend } from '../../../../console/logic/scene.ts';
import { ACTIONS } from '../../../../console/actions.ts';
import { CONSOLE_COMMANDS } from '../../../../console/config.ts';
import { S, commandText } from '../../../../console/strings.ts';

const NOW = 1_800_000_000_000;
const state = (name: string): ShowState => {
  const fixture = FIXTURES[name];
  assert.ok(fixture, name);
  return fixture(NOW).state;
};

test("the switch's default is the engine's: on outside a round, off in one; the fixtures follow it", () => {
  assert.deepEqual(SHOW_SCENES.filter(announceDefault), ['before', 'interval', 'after']);
  for (const name of ['before', 'beforeMusic', 'interval', 'intervalPausa', 'after', 'afterMusic', 'roundStart', 'shuffle', 'play', 'hold', 'check', 'celebration', 'pause']) {
    const s = state(name);
    assert.equal(s.announce, announceDefault(s.scene), name);
  }
  assert.deepEqual([state('playAnnounce').announce, state('beforeParlem').announce], [true, false], 'turned by hand');
});

test('the switch takes a press in every scene, Pausa too (it only says what Parlem\'s next tap does); never offline', () => {
  for (const name of ['before', 'interval', 'after', 'roundStart', 'play', 'hold', 'stay', 'check', 'celebration', 'pause', 'intervalPausa']) {
    const s = state(name);
    assert.equal(canSend('setAnnounce', { state: s, flow: flowOf(s), online: true }), true, name);
  }
  const s = state('play');
  assert.equal(canSend('setAnnounce', { state: s, flow: flowOf(s), online: false }), false);
});

test("the view: on from the state, locked with Parlem's button, ringing for the chime's length", () => {
  assert.deepEqual(announceView({ state: state('beforeMusic'), canSet: true, locked: false }), { on: true, enabled: true, ringing: false, swingMs: DEFAULT_CHIME_MS });
  assert.deepEqual(announceView({ state: state('play'), canSet: true, locked: false }).on, false);
  const ringing = announceView({ state: state('beforeAnnounce'), canSet: true, locked: false });
  assert.deepEqual([ringing.on, ringing.ringing, ringing.swingMs], [true, true, 6000]);
  // Just tapped: the runtime hasn't said the chime's length yet.
  assert.equal(announceView({ state: { announce: true, chime: { sinceMs: NOW, durationMs: null } }, canSet: true, locked: false }).swingMs, DEFAULT_CHIME_MS);
  // Locked as Parlem is (D234's hold elsewhere, Q33's pad), or offline: no press.
  assert.equal(announceView({ state: state('holdHeldElsewhere'), canSet: true, locked: true }).enabled, false);
  assert.equal(announceView({ state: state('play'), canSet: false, locked: false }).enabled, false);
  assert.deepEqual(announceView({ state: null, canSet: false, locked: false }), { on: false, enabled: false, ringing: false, swingMs: DEFAULT_CHIME_MS });
});

test("Parlem's two looks: «Anunci» is the same button (colour, keys, strip) with the bell, its word and its note", () => {
  const { icon, label, note, ...rest } = ACTIONS.announce;
  const { icon: holdIcon, label: holdLabel, note: holdNote, ...hold } = ACTIONS.hold;
  assert.deepEqual(rest, hold);
  assert.deepEqual([icon, label, note], ['bell', 'Anunci', S.cluster.announceNote]);
  assert.deepEqual([holdIcon, holdLabel, holdNote], ['mic', 'Parlem', S.cluster.talkNote]);
});

test('no button of its own: Parlem and Aguanta share their row again, as wide as each other, in every shape', () => {
  const css = fs.readFileSync(path.resolve(import.meta.dirname, '../../../../console/console.css'), 'utf8');
  assert.doesNotMatch(css, /slot--announce|\bannounce announce\b/, 'no «Anunci» slot in the cluster');
  const areas = [...css.matchAll(/grid-template-areas:([^;]*);/g)].flatMap((m) => [...(m[1] ?? '').matchAll(/'([^']+)'/g)].map((r) => (r[1] ?? '').split(' ')));
  const rows = areas.filter((row) => row.includes('talk') && row.includes('stay'));
  assert.ok(rows.length >= 3, 'play, the doors, the end');
  for (const row of rows) assert.equal(row.filter((a) => a === 'talk').length, row.filter((a) => a === 'stay').length, row.join(' '));
  assert.ok(!fs.existsSync(path.resolve(import.meta.dirname, '../../../../console/components/AnnounceButton.svelte')));
});

test('its words and command: the switch is «Campaneta», its command named in toasts', () => {
  assert.equal(S.cluster.chime, 'Campaneta');
  assert.ok(CONSOLE_COMMANDS.includes('setAnnounce'));
  assert.equal(commandText('setAnnounce'), 'Campaneta de Parlem');
  assert.equal(S.volumes.keys.chime.label, 'Campaneta');
  assert.equal(S.soundTest.plays.chime, "La campaneta de l'Anunci");
});
