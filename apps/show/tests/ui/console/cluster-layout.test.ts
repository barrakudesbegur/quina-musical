// The thumb cluster's layout per scene (D138, D155, D194, D195, D199; F55, F56, F59, F60): which buttons show and where.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHOW_SCENES } from '@quina/protocol';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { flowOf } from '../../../../../packages/ui/flow.ts';
import { clusterLayout, showsClaim, showsEffects, showsStay, showsTalk, shownThrowSongs } from '../../../../console/logic/cluster-layout.ts';
import { canSend } from '../../../../console/logic/scene.ts';

const NOW = 1_800_000_000_000;

test('a break (F55): Parlem beside «Llançament» on top, the Efectes pads, «Introducció» the big button; no Enrere, Comprovar or Aguanta', () => {
  for (const last of [false, true]) assert.deepEqual(clusterLayout('interval', last), { shape: 'break', back: false, line: 'throw', top: null, big: 'roundIntro' });
  const layout = clusterLayout('interval', false);
  assert.deepEqual([showsTalk(layout), showsStay(layout), showsClaim(layout), showsEffects(layout)], [true, false, false, true]);
});

test("a round's intro (F56, F59): Enrere with a return destination, Pausa held, the Efectes pads, «Barreja»; no Parlem, Aguanta or Comprovar", () => {
  assert.deepEqual(clusterLayout('roundStart', false, null, true, true), { shape: 'intro', back: true, line: null, top: null, big: 'shuffle' });
  assert.deepEqual(clusterLayout('roundStart', false, null, true, false), { shape: 'intro', back: false, line: null, top: null, big: 'shuffle' }, "a test jump with no previous scene");
  const layout = clusterLayout('roundStart', false, null, true, true);
  assert.deepEqual([showsTalk(layout), showsStay(layout), showsClaim(layout), showsEffects(layout)], [false, false, false, true]);
  // From the fixtures: the intro out of a Break, where the engine takes Enrere back to it (F56).
  const state = FIXTURES.roundStart(NOW).state;
  const flow = flowOf(state);
  assert.equal(clusterLayout(flow.scene, state.lastRound, null, flow.intro !== null, flow.intro?.afterBreak === true).back, true);
  assert.equal(canSend('back', { state, flow, online: true }), true);
});

test("a round's Shuffle and the wait for its first song look like play (F60)", () => {
  assert.deepEqual(clusterLayout('roundStart', false, null, false), { shape: 'play', back: true, line: null, top: null, big: 'next' });
});

test('the end: «Tempesta» alone in the big place, no Throw (D194), no Enrere or Comprovar (D199)', () => {
  assert.deepEqual(clusterLayout('after', false), { shape: 'end', back: false, line: null, top: null, big: 'storm' });
  assert.deepEqual(clusterLayout('after', true), { shape: 'end', back: false, line: null, top: null, big: 'storm' });
});

test('before the night (D304): «Començar la nit» is the big button, «Guió de la nit» on top, no Enrere or Comprovar', () => {
  assert.deepEqual(clusterLayout('before', false), { shape: 'doors', back: false, line: 'script', top: null, big: 'nightStart' });
});

test("«Tempesta» joins the top row in the night's last round: in play, in its Check (D155) and in its Celebrations (D642)", () => {
  assert.deepEqual(clusterLayout('play', true), { shape: 'play', back: true, line: null, top: 'storm', big: 'next' });
  assert.deepEqual(clusterLayout('check', true), { shape: 'play', back: true, line: null, top: 'storm', big: 'next' });
  assert.deepEqual(clusterLayout('celebration', true, 'bingo'), { shape: 'play', back: true, line: null, top: 'storm', big: 'nightEnd' });
  assert.deepEqual(clusterLayout('celebration', true, 'line'), { shape: 'play', back: true, line: null, top: 'storm', big: 'next' });
  assert.deepEqual(clusterLayout('play', false), { shape: 'play', back: true, line: null, top: null, big: 'next' });
  assert.deepEqual(clusterLayout('check', false), { shape: 'play', back: true, line: null, top: null, big: 'next' });
  for (const kind of ['line', 'bingo', 'standing'] as const) assert.equal(clusterLayout('celebration', false, kind).top, null, `an earlier round's ${kind}`);
  assert.deepEqual(clusterLayout('roundStart', true), { shape: 'play', back: true, line: null, top: null, big: 'next' });
});

test("the night's Welcome: a round's intro but for its big button, on to round 1's prizes; then the round's own", () => {
  assert.deepEqual(clusterLayout('roundStart', false, null, true, true, true), { ...clusterLayout('roundStart', false, null, true, true), big: 'toPrizes' });
  for (const [name, big, cmd, never] of [['openingWelcome', 'toPrizes', 'roundIntro', 'newRound'], ['openingIntro', 'shuffle', 'newRound', 'roundIntro']] as const) {
    const state = FIXTURES[name](NOW).state;
    const flow = flowOf(state);
    assert.equal(clusterLayout(flow.scene, state.lastRound, null, flow.intro !== null, flow.intro?.afterDoors === true, flow.intro?.welcome === true).big, big, name);
    assert.deepEqual([cmd, never, 'back', 'pause'].map((c) => canSend(c as 'back', { state, flow, online: true })), [true, false, true, true], name);
  }
});

test("a round introduced: «Barreja» in Següent's place (the user's F2), then Següent once the Shuffle is drawn", () => {
  for (const last of [false, true]) {
    assert.equal(clusterLayout('roundStart', last, null, true).big, 'shuffle');
    assert.equal(clusterLayout('roundStart', last, null, false).big, 'next', 'shuffled (or shuffling): the first song');
  }
  for (const scene of SHOW_SCENES) if (scene !== 'roundStart') assert.notEqual(clusterLayout(scene, false, null, true).big, 'shuffle', scene);
  // From the fixtures, as ThumbCluster reads them: introduced, then the Shuffle running.
  for (const [name, big] of [['roundStart', 'shuffle'], ['shuffle', 'next']] as const) {
    const state = FIXTURES[name](NOW).state;
    const flow = flowOf(state);
    assert.equal(clusterLayout(flow.scene, state.lastRound, null, flow.intro !== null).big, big, name);
  }
});

test("a Bingo's Celebration (or the last card standing's): «Passa al descans» in Següent's place (F22); a Line's keeps Següent", () => {
  assert.deepEqual(clusterLayout('celebration', false, 'bingo'), { shape: 'play', back: true, line: null, top: null, big: 'interval' });
  assert.equal(clusterLayout('celebration', false, 'standing').big, 'interval');
  assert.equal(clusterLayout('celebration', false, 'line').big, 'next');
  assert.equal(clusterLayout('celebration', false, null).big, 'next', 'no Celebration kind yet');
});

test("the last round's Celebration of its Quina: «Acabar la nit» in Següent's place (D364); a Line's keeps Següent", () => {
  assert.deepEqual(clusterLayout('celebration', true, 'bingo'), { shape: 'play', back: true, line: null, top: 'storm', big: 'nightEnd' });
  assert.deepEqual(clusterLayout('celebration', true, 'standing'), { shape: 'play', back: true, line: null, top: 'storm', big: 'nightEnd' });
  assert.equal(clusterLayout('celebration', true, 'line').big, 'next', 'back to the round');
  assert.equal(clusterLayout('celebration', false, 'line').big, 'next');
  // Only the Celebration: the last round's other scenes keep their big button.
  for (const scene of SHOW_SCENES) if (scene !== 'celebration') assert.notEqual(clusterLayout(scene, true, 'bingo').big, 'nightEnd', scene);
  // The last round's Bingo Celebration, from the fixtures: the engine takes «Acabar la nit» there, and the storm (D642).
  const state = FIXTURES.celebrationLast(NOW).state;
  const flow = flowOf(state);
  assert.equal(clusterLayout(flow.scene, state.lastRound, flow.celebration?.kind ?? null).big, 'nightEnd');
  assert.equal(canSend('endGame', { state, flow, online: true }), true);
  assert.equal(canSend('storm', { state, flow, online: true }), true);
});

test('every button shown is one the scene rules allow, and Enrere and Comprovar only go where neither can ever act; nothing disabled at a break or an intro', () => {
  const cases = {
    before: 'before',
    interval: 'interval',
    afterMusic: 'after',
    lastRound: 'play',
    checkLastRound: 'check',
    play: 'play',
    celebration: 'celebration',
    celebrationBingo: 'celebration',
    celebrationStanding: 'celebration',
    celebrationLast: 'celebration',
    roundStart: 'roundStart',
    shuffle: 'roundStart',
  } as const;
  for (const [name, scene] of Object.entries(cases)) {
    const state = FIXTURES[name](NOW).state;
    const flow = flowOf(state);
    assert.equal(flow.scene, scene, name);
    const layout = clusterLayout(flow.scene, state.lastRound, flow.celebration?.kind ?? null, flow.intro !== null, flow.intro?.afterBreak === true);
    const shown = shownThrowSongs(layout);
    for (const song of shown) assert.equal(canSend(song, { state, flow, online: true }), true, `${name}: ${song}`);
    // Older consoles can still send a throw before the start. Only offer it at a break.
    assert.equal(shown.includes('throw'), scene === 'interval', name);
    if (!shown.includes('storm')) assert.equal(canSend('storm', { state, flow, online: true }), false, `${name}: no storm`);
    if (!layout.back) assert.equal(canSend('back', { state, flow, online: true }), false, `${name}: Enrere can't act`);
    else if (layout.shape === 'intro') assert.equal(canSend('back', { state, flow, online: true }), true, `${name}: Enrere back to the Break`);
    if (!showsClaim(layout)) assert.equal(canSend('claim', { state, flow, online: true }), false, `${name}: Comprovar can't act`);
    // F55, F59: no Aguanta where it can never act; at an intro no Parlem either (Pausa has its own button there).
    if (!showsStay(layout)) assert.equal(canSend('hold', { state, flow, online: true }) && flow.scene !== 'interval', false, `${name}: Aguanta can't act`);
    if (layout.shape === 'intro') assert.equal(canSend('pause', { state, flow, online: true }), true, `${name}: Pausa`);
    if (layout.big === 'roundIntro' || layout.big === 'nightStart') assert.equal(canSend('roundIntro', { state, flow, online: true }), true, `${name}: ${layout.big}`);
    if (layout.big === 'shuffle') assert.equal(canSend('newRound', { state, flow, online: true }), true, `${name}: Barreja`);
    if (layout.big === 'interval') assert.equal(canSend('interval', { state, flow, online: true }), true, `${name}: Passa al descans`);
    if (layout.big === 'next') assert.equal(canSend('newRound', { state, flow, online: true }) || canSend('interval', { state, flow, online: true }), false, `${name}: Barreja or the Interval would be hidden`);
  }
  assert.equal(SHOW_SCENES.length, 7, 'a new scene needs its place here');
});

test('a throw song is on screen once at most', () => {
  for (const scene of SHOW_SCENES) {
    for (const last of [false, true]) {
      const shown = shownThrowSongs(clusterLayout(scene, last));
      assert.equal(new Set(shown).size, shown.length, `${scene} ${last}`);
    }
  }
});
