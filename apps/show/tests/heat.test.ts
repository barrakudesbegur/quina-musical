// The phones' and the projector's public Heat (`heat.sample`): sent a random 4–15 s after a landing, never at it, or
// after a change away from a landing (the cards in play, a round's start), from the round's seeded randomness, with the
// Heat as it is when it goes out, and only with cards in play; at once on a confirmed Line and as a Check takes the screen.
import { dataTest as test } from './support/data.ts';
import assert from 'node:assert/strict';
import type { EventOf } from '@quina/protocol';
import { FLOW } from '../engine/src/config.ts';
import type { Effect } from '../engine/src/show/show.ts';
import { setup, allCards, forceNewRound, type Harness } from './support/harness.ts';

/** Play `landings` songs on auto-advance; every heat sample with the audio clock it was sent at, and the landings. */
function run(seed: number, cardsInPlay: string, landings = 12) {
  const h = setup({ seed, cards: allCards, cardsInPlay, settings: { pace: 11 } });
  h.send('unlock');
  h.send('next');
  const samples: { sentAt: number; event: EventOf<'heat.sample'> }[] = [];
  const landed: number[] = [];
  for (let n = 0; n < 200 * 40 && landed.length < landings; n++) {
    h.clock.t += 0.025;
    for (const e of h.show.tick()) {
      if (e.type !== 'emit') continue;
      if (e.message.type === 'heat.sample') samples.push({ sentAt: h.env.toEpochMs(h.clock.t), event: e.message });
      if (e.message.type === 'transition.landed') landed.push(e.message.atMs);
    }
  }
  assert.equal(landed.length, landings, 'the songs landed');
  // The last landing's sample (sent during a 25 ms tick of `advance`: its exact time is not checked).
  for (const e of h.advance(FLOW.heatSample.maxDelaySec + 1)) {
    if (e.type === 'emit' && e.message.type === 'heat.sample') samples.push({ sentAt: Infinity, event: e.message });
  }
  return { samples, landed, startedAtMs: h.show.round.startedAtMs };
}

test('a Heat sample comes 4–15 s after a landing, never at one, and is sent at its fromMs', () => {
  const { samples, landed, startedAtMs } = run(5, '1-200');
  assert.ok(samples.length >= 3, `${samples.length} samples`);
  for (const { sentAt, event } of samples) {
    assert.ok(!landed.some((atMs) => Math.abs(atMs - event.fromMs) < 1), `a sample at a landing (${event.fromMs})`);
    // After a landing, or the round's first, after its start.
    const after = landed.filter((atMs) => atMs < event.fromMs).at(-1) ?? startedAtMs;
    const delay = event.fromMs - after;
    assert.ok(delay >= FLOW.heatSample.minDelaySec * 1000 - 1 && delay <= FLOW.heatSample.maxDelaySec * 1000 + 1, `${delay} ms after its landing`);
    assert.ok(event.value >= 0 && event.value <= 1);
    assert.ok(event.toMs > event.fromMs && event.toMs - event.fromMs <= 40_000);
    if (Number.isFinite(sentAt)) assert.ok(sentAt >= event.fromMs - 1 && sentAt < event.fromMs + 30, 'sent at its fromMs');
  }
});

test('Heat samples are deterministic for a seed', () => {
  const a = run(9, '1-150').samples.map((s) => s.event);
  const b = run(9, '1-150').samples.map((s) => s.event);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, run(10, '1-150').samples.map((s) => s.event));
});

test('no Heat samples without cards in play; Back drops one not sent yet', () => {
  assert.deepEqual(run(5, '', 4).samples, []);
  const h = setup({ seed: 2, cards: allCards, cardsInPlay: '1-200', settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('next');
  h.until(() => h.show.status === 'playing');
  assert.ok(h.show.heatSample, 'one is due');
  h.send('back');
  assert.equal(h.show.heatSample, null);
  const later = h.advance(FLOW.heatSample.maxDelaySec + 1);
  assert.ok(!later.some((e) => e.type === 'emit' && e.message.type === 'heat.sample'));
});

/** The heat.sample events among `effects`. */
const heatSamples = (effects: readonly Effect[]) => effects.flatMap((e) => (e.type === 'emit' && e.message.type === 'heat.sample' ? [e.message as EventOf<'heat.sample'>] : []));

/** A round with 200 cards in play, landed by hand until the Heat is hot (the projector's fire), its landing's sample sent. */
function hot(seed = 11): Harness {
  const h = setup({ seed, cards: allCards, cardsInPlay: '1-200', settings: { autoAdvance: false } });
  h.send('unlock');
  for (let k = 0; k < 40 && (h.show.snapshot().heat ?? 0) < 0.75; k++) {
    const position = h.show.position;
    h.send('next');
    h.until(() => h.show.position === position + 1 && h.show.status === 'playing');
  }
  assert.ok((h.show.snapshot().heat ?? 0) >= 0.75, 'the Heat got hot');
  return h;
}

test('a confirmed Line cools the Heat at once, with the Bingo climb\'s value (4 Dec: the fire stopped one song late; 7 Dec: still old after a Check)', () => {
  const h = hot();
  h.advance(FLOW.heatSample.maxDelaySec + 1);
  assert.equal(h.show.heatSample, null, 'the landing\'s sample went out');
  const before = h.show.snapshot().heat;
  h.send('hold');
  const confirmed = heatSamples(h.send('confirmLine'));
  const cool = h.show.snapshot().heat;
  assert.ok(cool != null && before != null && cool < before, `${before} → ${cool}`);
  assert.equal(confirmed.length, 1, 'sent with the confirmation');
  assert.equal(confirmed[0].value, cool, 'the new, cooler Heat');
  assert.ok(Math.abs(confirmed[0].fromMs - h.env.toEpochMs(h.clock.t)) < 1, 'starting now');
  assert.equal(h.show.heatSample, null);
  assert.deepEqual(heatSamples(h.advance(FLOW.heatSample.maxDelaySec + 1)), [], 'and nothing more');
});

test('a sample due at a Line\'s confirmation goes out with it, with the new Heat', () => {
  const h = hot();
  assert.ok(h.show.heatSample, 'the last landing\'s sample is still to go');
  const hotHeat = h.show.snapshot().heat;
  h.send('hold');
  const sent = heatSamples(h.send('confirmLine'));
  const cool = h.show.snapshot().heat;
  assert.equal(sent.length, 1);
  assert.equal(sent[0].value, cool);
  assert.notEqual(sent[0].value, hotHeat, 'not the Heat it was drawn with');
  assert.deepEqual(heatSamples(h.advance(FLOW.heatSample.maxDelaySec + 1)), []);
});

test('a Check taking the screen sends a Heat change still due at once; with none due it sends nothing (7 Dec: a Check on the first song)', () => {
  const h = setup({ seed: 6, cards: allCards, cardsInPlay: '1-200', settings: { autoAdvance: false } });
  h.send('unlock');
  h.advance(FLOW.heatSample.maxDelaySec + 1); // the round's first Heat
  h.send('next');
  h.until(() => h.show.status === 'playing');
  assert.ok(h.show.heatSample, 'the first song\'s sample is due');
  const sent = heatSamples(h.send('claim', { cardId: 150 }));
  assert.equal(h.show.scene, 'check');
  assert.equal(sent.length, 1, 'sent as the Check takes the screen');
  assert.equal(sent[0].value, h.show.snapshot().heat);
  assert.ok(Math.abs(sent[0].fromMs - h.env.toEpochMs(h.clock.t)) < 1);
  assert.equal(h.show.heatSample, null);
  // A second card claimed in the same Check, and a Check with nothing due: nothing more.
  assert.deepEqual(heatSamples(h.send('claim', { cardId: 151 })), []);
  assert.deepEqual(heatSamples(h.advance(FLOW.heatSample.maxDelaySec + 1)), []);
});

test('the Desgraciat round: a Check on its first song sends its Heat at once too, its value the standing climb\'s', () => {
  const especial = allCards.filter((c) => c.type === 'especial').slice(0, 120).map((c) => c.id);
  const h = setup({ shuffled: false, seed: 11, cards: allCards, cardsInPlay: especial.join(','), settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('roundIntro', { number: 4, kind: 'desgraciat' });
  h.send('newRound');
  h.advance(FLOW.heatSample.maxDelaySec + 1);
  h.send('next');
  h.until(() => h.show.status === 'playing');
  assert.equal(h.show.round.kind, 'desgraciat');
  assert.ok(h.show.heatSample, 'the first song\'s sample is due');
  const sent = heatSamples(h.send('claim', { cardId: especial[0], kind: 'standing' }));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].value, h.show.snapshot().heat);
});

test('a round\'s start sends its first Heat 4–15 s after the Shuffle, before any landing; the cards changing send one too', () => {
  const h = setup({ seed: 4, cards: allCards, cardsInPlay: '1-200', settings: { autoAdvance: false } });
  h.send('unlock');
  const startedAtMs = h.show.round.startedAtMs;
  assert.ok(h.show.heatSample, 'one is due at the round\'s start');
  const first = heatSamples(h.advance(FLOW.heatSample.maxDelaySec + 1));
  assert.equal(first.length, 1);
  const delay = first[0].fromMs - startedAtMs;
  assert.ok(delay >= FLOW.heatSample.minDelaySec * 1000 - 1 && delay <= FLOW.heatSample.maxDelaySec * 1000 + 1, `${delay} ms after the start`);
  assert.equal(first[0].value, h.show.snapshot().heat);
  // A later round's Shuffle: its own first sample.
  forceNewRound(h, { number: 2 });
  assert.ok(h.show.heatSample, 'round 2\'s first Heat is due');
  const second = heatSamples(h.advance(FLOW.heatSample.maxDelaySec + 1));
  assert.equal(second.length, 1);
  assert.equal(second[0].value, h.show.snapshot().heat);
  // Fewer cards in play: their Heat follows, away from any landing.
  h.send('setCardsInPlay', { ranges: '1-20' });
  const changed = heatSamples(h.advance(FLOW.heatSample.maxDelaySec + 1));
  assert.equal(changed.length, 1);
  assert.equal(changed[0].value, h.show.snapshot().heat);
  // No cards: no Heat, nothing sent.
  h.send('setCardsInPlay', { ranges: '' });
  assert.equal(h.show.heatSample, null);
  assert.deepEqual(heatSamples(h.advance(FLOW.heatSample.maxDelaySec + 1)), []);
});
