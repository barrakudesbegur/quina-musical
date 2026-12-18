// The Desgraciat round's small view on the phone (StandTiles, logic/stand-order.ts, logic/nino-art.ts): the two lists'
// order, when a fall leaves its place (the hold, two falls at once, a fall during a glide, «Enrere», reduced motion),
// the count's four sentences, each card's nino, the glide's phone budget, and the stickers drawn in a card's colour.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FINALE_POSES } from '../../../../../packages/rules/finale.ts';
import { ninoArt } from '../../../../player/logic/nino-art.ts';
import { SORT_LEAVING_ELEMENTS, placement, sortBudget, standCount, standOrder, standPose, type PlacementInput } from '../../../../player/logic/stand-order.ts';
import type { StandEntry } from '../../../../player/logic/desgraciat.ts';
import { S } from '../../../../player/strings.ts';

/** The phone's cards in the player's order; `falls` maps a card to the landing position that sank it. */
const cards = (ids: number[], falls: Record<number, number> = {}): StandEntry[] =>
  ids.map((cardId) => ({ cardId, stand: { fall: falls[cardId] === undefined ? null : { songId: 100 + falls[cardId], position: falls[cardId] } } }));

test('the lists: standing in the player’s order, the fallen the latest first (the same landing keeps the player’s order)', () => {
  const all = cards([707, 604, 688, 843, 733], { 707: 2, 843: 3, 688: 3, 604: 5 });
  assert.deepEqual(standOrder(all, new Set()), { up: [707, 604, 688, 843, 733], down: [] }, 'nothing placed yet: every card in its place');
  assert.deepEqual(standOrder(all, new Set([707, 604, 688, 843])), { up: [733], down: [604, 688, 843, 707] });
  assert.deepEqual(standOrder(all, new Set([707])), { up: [604, 688, 843, 733], down: [707] }, 'falls still held stay where they stood');
  assert.deepEqual(standOrder(cards([1, 2]), new Set([1])), { up: [1, 2], down: [] }, 'a placed card that stands again is back in its place');
});

const at = (input: Partial<PlacementInput> & Pick<PlacementInput, 'fallen'>): PlacementInput => ({ placed: new Set(), seenAtMs: new Map(), nowMs: 0, holdMs: 1500, ...input });

test('a fall stays in place for the hold, then leaves; two falls at once leave together', () => {
  const seen = new Map([
    [843, 10_000],
    [802, 10_000],
  ]);
  const held = placement(at({ fallen: [843, 802], seenAtMs: seen, nowMs: 10_400 }));
  assert.deepEqual([...held.placed], []);
  assert.equal(held.wakeInMs, 1100);
  const gone = placement(at({ fallen: [843, 802], placed: held.placed, seenAtMs: seen, nowMs: 11_500 }));
  assert.deepEqual([...gone.placed].sort(), [802, 843]);
  assert.equal(gone.wakeInMs, null);
  const again = placement(at({ fallen: [843, 802], placed: gone.placed, seenAtMs: seen, nowMs: 12_000 }));
  assert.equal(again.placed, gone.placed, 'nothing changed: the same set, so nothing re-sorts');
});

test('cards fallen as the page opens are among the fallen at once', () => {
  assert.deepEqual([...placement(at({ fallen: [1, 2] })).placed].sort(), [1, 2]);
});

test('a fall during a glide: the one already gone stays gone, the new one holds its own time', () => {
  const seen = new Map([
    [707, 0],
    [688, 1_700],
  ]);
  const step = placement(at({ fallen: [707, 688], placed: new Set([707]), seenAtMs: seen, nowMs: 1_800 }));
  assert.deepEqual([...step.placed], [707]);
  assert.equal(step.wakeInMs, 1_400);
  assert.deepEqual([...placement(at({ fallen: [707, 688], placed: step.placed, seenAtMs: seen, nowMs: 3_200 })).placed].sort(), [688, 707]);
});

test('«Enrere»: a card standing again leaves the fallen at once, and goes back to its place', () => {
  const placed = new Set([707, 843]);
  const step = placement(at({ fallen: [707], placed, seenAtMs: new Map([[707, 0]]), nowMs: 99_000 }));
  assert.deepEqual([...step.placed], [707]);
  assert.deepEqual(standOrder(cards([707, 604, 843], { 707: 2 }), step.placed), { up: [604, 843], down: [707] });
  // Undoing the landing that sank a card that another, later landing also sinks: still fallen, re-sorted by that one.
  const later = cards([1, 2, 3], { 1: 4, 2: 3 });
  assert.deepEqual(standOrder(later, new Set([1, 2])).down, [1, 2]);
});

test('reduced motion: no hold, the cards re-sort at once', () => {
  const step = placement(at({ fallen: [5], seenAtMs: new Map([[5, 1000]]), nowMs: 1000, holdMs: 0 }));
  assert.deepEqual([...step.placed], [5]);
  assert.equal(step.wakeInMs, null);
});

test('the count’s words: all, some, one, none (only the phone’s own cards)', () => {
  const words = (standing: number, total: number) => {
    const { before, figure, after } = S.standCount(standCount(standing, total));
    return `${before} ${figure} ${after}`;
  };
  assert.equal(words(8, 8), 'Tots 8 dempeus!');
  assert.equal(words(5, 8), 'Te’n queden 5 de 8 dempeus');
  assert.equal(words(1, 8), 'Només te’n queda 1 dempeus');
  assert.equal(words(0, 8), 'Ja no te’n queda cap dempeus');
  assert.equal(standCount(2, 2).kind, 'all');
  assert.equal(standCount(1, 2).kind, 'one');
});

test('each card’s nino: the finale’s poses by its place, the same all round, none shared up to 8', () => {
  const eight = Array.from({ length: 8 }, (_, i) => standPose(i));
  assert.equal(new Set(eight).size, 8);
  assert.deepEqual(eight, [...FINALE_POSES]);
  assert.equal(standPose(3), standPose(3), 'stable');
  assert.equal(standPose(8), standPose(0), 'the ninth card starts the poses again');
});

test('a mini card’s words, the same in every round: its name and «#123», else «#123» alone (D622)', () => {
  assert.deepEqual(S.tileLabel({ id: 123, name: null }), { label: '#123', number: null });
  assert.deepEqual(S.tileLabel({ id: 123, name: 'Àvia' }), { label: 'Àvia', number: '#123' });
  assert.equal(S.tileName({ id: 123, name: 'Àvia' }), 'Àvia, #123');
});

test('card-sort’s phone budget: the cards that change list first, then the others, on the screen only', () => {
  const moves = [
    { cardId: 1, leaving: false, seen: true },
    { cardId: 2, leaving: true, seen: true },
    { cardId: 3, leaving: false, seen: false },
    { cardId: 4, leaving: false, seen: true },
  ];
  assert.deepEqual([...sortBudget(moves, 24)].sort(), [1, 2, 4]);
  assert.deepEqual([...sortBudget(moves, SORT_LEAVING_ELEMENTS)], [2], 'the leaving card takes the room first');
  assert.deepEqual([...sortBudget(moves, 2)].sort(), [1, 4]);
});

const sticker = (pose: string) => readFileSync(new URL(`../../../../../packages/ui/assets/ninos/nino-${pose}.svg`, import.meta.url), 'utf8');

test('a nino in a card’s colour: the body’s fill becomes currentColor, every other fill stays as the sticker has it', () => {
  for (const pose of [...FINALE_POSES, 'sentat']) {
    const svg = sticker(pose);
    const art = ninoArt(svg);
    assert.match(art.inner, /fill="currentColor"/, pose);
    assert.doesNotMatch(art.inner, /href=|<use\b|<defs>|\bid=/, `${pose}: no ids, so many on one page never clash`);
    const fills = (s: string) => [...s.matchAll(/fill=["']([^"']+)["']/g)].map((m) => m[1].toUpperCase());
    const kept = fills(svg).filter((f) => f === '#FFFFFF' || f === '#17132B' || f === 'NONE');
    assert.deepEqual(fills(art.inner).filter((f) => f !== 'CURRENTCOLOR'), kept, `${pose}: white, ink and none kept`);
    assert.ok(art.aspect > 0.5 && art.aspect < 1.2, pose);
  }
  assert.match(ninoArt(sticker('capita')).inner, /fill="#17132B"/i, 'capita’s ink parts stay ink');
});

test('a small sticker inlined by the build as a data: URL (single quotes) reads the same', () => {
  const svg = sticker('sardana');
  const single = svg.replaceAll('"', "'");
  assert.deepEqual(ninoArt(single).viewBox, ninoArt(svg).viewBox);
  assert.equal(ninoArt(single).inner.match(/currentColor/g)?.length, ninoArt(svg).inner.match(/currentColor/g)?.length);
});
