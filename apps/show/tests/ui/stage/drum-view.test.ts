// The projector's drum keeps its cards (apps/stage/render/drum.ts): one element per song for the page's life, so each
// cover loads and decodes once. On 29 Nov every Spin's start (the last landing leaves the drum) drew all the cards
// again, on the show page and on the projector page: every cover vanished and faded back in as the drum spun ("when the
// spin starts all covers unload, and load again as it spins"). Here the drum view draws on a fake DOM
// (support/fake-dom.ts), from the engine's own motion and from the projector page's snapshots.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeElement, installFakeDom, made } from '../support/fake-dom.ts';
import { DrumMotion } from '../../../../../packages/rules/drum-motion.ts';
import type { DrumSnapshot } from '@quina/protocol';

installFakeDom();
const { DrumView, fillDrumBand } = await import('../../../../stage/render/drum.ts');
type DrumCard = import('../../../../stage/render/drum.ts').DrumCard;

const IDS = Array.from({ length: 20 }, (_, i) => 40 + i);
const cardOf = (id: number): DrumCard => ({ id, title: '', artist: '', cover: `/covers/${id}.jpg` });

/** A drum view on a fake band, drawing `motion`. */
function drumOn(motion: DrumMotion<DrumCard>) {
  const band = new FakeElement('section');
  const view = new DrumView({ ...fillDrumBand(band as unknown as HTMLElement), motion, reducedMotion: false });
  view.sync();
  const list = view.drumEl as unknown as FakeElement;
  /** The song of a card element, from its cover. */
  const songOf = (card: FakeElement): number => Number(/covers\/(\d+)\.jpg/.exec(String(card.querySelector('.art')?.style.backgroundImage))?.[1]);
  /** The list's card elements, by song. */
  const cards = () => new Map(list.children.map((card) => [songOf(card), card]));
  /** The songs drawn in view, at the last frame. */
  const shown = () => list.children.filter((card) => card.style.visibility === 'visible').map(songOf).sort((a, b) => a - b);
  /** The songs drawn in view and where (their transforms), at the last frame. */
  const placed = () => new Map(list.children.filter((card) => card.style.visibility === 'visible').map((card) => [songOf(card), card.style.transform]));
  return { view, list, cards, shown, placed, songOf };
}

const madeCards = () => made.get('li') ?? 0;

test("a Spin's start keeps every card: the landing that leaves stays hidden, and no card is made again", () => {
  const motion = new DrumMotion<DrumCard>({ reducedMotion: false });
  motion.setCards(IDS.map(cardOf), 5);
  const { view, list, cards, shown } = drumOn(motion);
  const first = cards();
  assert.equal(first.size, IDS.length, 'a card a song');
  const madeBefore = madeCards();
  // Three Spins as the engine runs them (runtime/drum.ts spinDrum): the last landing leaves, then the Spin.
  let at = 10;
  let landing: number | null = null;
  for (const [k, targetId] of [IDS[12]!, IDS[3]!, IDS[17]!].entries()) {
    motion.settle();
    if (landing != null) motion.removeCard(landing);
    motion.startSpin({ targetId, startCtx: at, landAt: at + 6, durationSec: 6, minLaps: 1, seed: 77 + k });
    view.sync();
    for (let t = at; t <= at + 8; t += 1 / 30) view.render(t);
    assert.equal(motion.selectedId, targetId, `Spin ${k + 1} landed`);
    assert.equal(motion.cards.length, IDS.length - k, `Spin ${k + 1}: ${k} landing(s) off the drum`);
    landing = targetId;
    at += 20;
    assert.equal(madeCards(), madeBefore, `Spin ${k + 1}: no card made again`);
    const now = cards();
    assert.equal(now.size, IDS.length, `Spin ${k + 1}: every card still in the list`);
    for (const [id, card] of first) assert.equal(now.get(id), card, `Spin ${k + 1}: song ${id}'s card is the same element`);
    const onDrum = new Set(motion.cards.map((c) => c.id));
    assert.deepEqual(shown().filter((id) => !onDrum.has(id)), [], `Spin ${k + 1}: the cards off the drum are hidden`);
    assert.equal(shown().length, 9, `Spin ${k + 1}: nine cards in view`);
    assert.ok(list.querySelector('.is-selected') === first.get(targetId), `Spin ${k + 1}: its card selected`);
  }
  // A Back undoes the third landing: the second (off the drum since the third Spin started) comes back to its own
  // place with its own card (drum-back, D249).
  const back = IDS.filter((id) => id !== IDS[12]);
  motion.turnBack({ audible: at, cards: back.map(cardOf), targetId: IDS[3]!, select: true });
  view.sync();
  for (let t = at; t <= at + 3; t += 1 / 30) view.render(t);
  assert.equal(motion.selectedId, IDS[3], 'the Back is on the card');
  assert.equal(madeCards(), madeBefore, 'a Back makes no card');
  assert.ok(list.querySelector('.is-selected') === first.get(IDS[3]!), "the card that came back is its own element");
});

test("the projector page's snapshots: a Spin's start or a new round makes only the songs it has never drawn", () => {
  const motion = new DrumMotion<DrumCard>({ reducedMotion: false });
  const load = (cards: number[], rest: number, motionAt: number | null): void => {
    const snapshot: Pick<DrumSnapshot, 'cards' | 'rest' | 'selectedId' | 'motion'> = {
      cards, rest, selectedId: null,
      motion: motionAt == null ? null : {
        solve: { solver: 'spin', cardCount: cards.length, fromIndex: rest, targetIndex: (rest + 7) % cards.length, durationSec: 6, isCalm: false, minLaps: 1, seed: motionAt },
        kind: 'spin', targetId: cards[(rest + 7) % cards.length]!, startMs: motionAt * 1000, landMs: (motionAt + 6) * 1000,
      },
    };
    motion.load(snapshot, cardOf, (ms) => ms / 1000);
  };
  load(IDS, 0, null);
  const { view, cards } = drumOn(motion);
  const first = cards();
  const madeBefore = madeCards();
  // The Spin's snapshot: the last landing off the drum, the motion from its call.
  load(IDS.slice(1), 0, 10);
  view.sync();
  for (let t = 10; t <= 17; t += 1 / 30) view.render(t);
  assert.equal(madeCards(), madeBefore, "a Spin's snapshot makes no card");
  for (const [id, card] of first) assert.equal(cards().get(id), card, `song ${id}'s card is the same element`);
  // A new round: its own drum order, some songs new to this page. Only those get a card; the others keep theirs.
  const round2 = [...IDS.slice(10).reverse(), 90, 91, 92];
  load(round2, 0, null);
  view.sync();
  view.render(30);
  assert.equal(madeCards(), madeBefore + 3, 'a card for each new song only');
  for (const id of IDS.slice(10)) assert.equal(cards().get(id), first.get(id), `song ${id} keeps its card`);
});

// 29 Nov, F24 (the user: «on the drumb, when a spin starts it replaces the covers. it should start with the same ones in
// the same positions visible on the start of the animation»): the last landing left the drum as the Spin was pressed,
// so the card in the window vanished and the cards past it stepped one place towards the window. Now the drum draws them
// as they were until the landing's place has turned out of view (`drum-depart`).
test("a Spin starts from the covers on screen: the same cards in the same places, the landing hidden only as it starts", () => {
  const motion = new DrumMotion<DrumCard>({ reducedMotion: false });
  motion.setCards(IDS.map(cardOf), 5);
  const { view, list, placed, songOf } = drumOn(motion);
  view.render(0);
  const atRest = placed();
  assert.equal(atRest.size, 9);
  // The Spin is pressed: its landing leaves the order now, and the Spin starts on the music's phrase, a second later.
  motion.removeCard(IDS[5]!);
  motion.startSpin({ targetId: IDS[14]!, startCtx: 2, landAt: 9, durationSec: 7, minLaps: 1, seed: 3 });
  view.sync();
  view.render(1);
  assert.deepEqual(placed(), atRest, 'until it starts, nothing moves: the landing is still in the window');
  const leaving = list.children.find((card) => songOf(card) === IDS[5]);
  assert.equal(leaving?.dataset.leaving, '', 'the landing is marked as leaving (the stage flies its cover from there)');
  assert.equal(leaving?.dataset.songId, String(IDS[5]));
  // It starts: the landing leaves the window (hidden: its cover flies into the played cards), every other card is where it was.
  view.render(2 + 1e-4);
  const started = placed();
  assert.ok(!started.has(IDS[5]!), 'the landing is gone from the drum');
  assert.deepEqual([...started.keys()].sort(), [...atRest.keys()].filter((id) => id !== IDS[5]).sort(), 'the same covers');
  for (const [id, transform] of started) {
    const angle = (t: string | undefined) => Number(/rotateY\((-?[\d.]+)deg\)/.exec(t ?? '')?.[1]);
    assert.ok(Math.abs(angle(transform) - angle(atRest.get(id))) < 0.5, `song ${id} in its place`);
  }
  // Once the drum has turned it out of view, today's order is drawn and nothing is leaving.
  for (let t = 2; t <= 10; t += 1 / 30) view.render(t);
  assert.equal(leaving?.dataset.leaving, undefined, 'no card leaving after the landing');
  assert.equal(motion.selectedId, IDS[14]);
});

test("the drum's dance: drawn over the covers' places while it lasts, and gone with it", () => {
  const motion = new DrumMotion<DrumCard>({ reducedMotion: false });
  motion.setCards(IDS.map(cardOf), 5);
  const { view, placed } = drumOn(motion);
  view.render(1);
  const still = placed();
  view.pose = { swell: 0, knock: 0, wave: null, cover: (k) => ({ up: 10 * Math.abs(k), tip: k }) };
  view.render(1.1);
  assert.equal(placed().get(IDS[6]!), `${still.get(IDS[6]!)} translateY(calc(-10.00 * var(--drum-unit))) rotateZ(1.000deg)`);
  view.pose = { swell: 1, knock: 0, wave: null, cover: null };
  view.render(1.2);
  assert.match(placed().get(IDS[5]!)!, /scale\(1\.0600\)$/);
  assert.equal(view.reticle.style.scale, '1.0750');
  view.pose = null;
  view.render(1.3);
  assert.deepEqual(placed(), still);
  assert.equal(view.reticle.style.scale, '');
});

test("a landing's knock pushes every cover beside the window out at once, and the window's towards the room; the drum stays where it is", () => {
  const motion = new DrumMotion<DrumCard>({ reducedMotion: false });
  motion.setCards(IDS.map(cardOf), 5);
  const { view, placed } = drumOn(motion);
  view.render(1);
  const still = placed();
  const angle = (t: string | undefined) => Number(/rotateY\(([-\d.]+)deg/.exec(String(t))?.[1]);
  view.pose = { swell: 0, knock: 1, wave: null, cover: null };
  view.render(1.1);
  const knocked = placed();
  assert.deepEqual([...knocked.keys()].sort(), [...still.keys()].sort(), 'the same covers in view');
  for (const [id, transform] of still) {
    if (id === IDS[5]) assert.match(knocked.get(id)!, /^rotateY\(0\.000deg\).* scale\(1\.0900\)$/);
    else assert.ok(Math.abs(angle(knocked.get(id)) / angle(transform) - 1.13) < 1e-3, String(id));
  }
  assert.equal(view.reticle.style.scale, '1.1100');
  assert.equal(motion.restPosition, 5);
  view.pose = null;
  view.render(1.2);
  assert.deepEqual(placed(), still);
});

test('a Suspense between three songs (D683): only the three are drawn, the window goes with them, and the drum comes back whole, landed or cancelled', () => {
  for (const cancelled of [false, true]) {
    const motion = new DrumMotion<DrumCard>({ reducedMotion: false });
    motion.setCards(IDS.map(cardOf), 5);
    const { view, cards, shown } = drumOn(motion);
    // As the engine does it: the song that was playing leaves the drum as it opens.
    motion.removeCard(IDS[5]!);
    view.sync();
    const three: [number, number, number] = [IDS[12]!, IDS[2]!, IDS[17]!];
    motion.coast({ startCtx: 10, durationSec: 45, spinUpSec: 3, amp1: 3, period1: 8, amp2: 1.5, period2: 20, seed: 9 });
    motion.trio = { songIds: three, openAt: 10, jumps: [{ to: 0, at: 10.5 }, { to: 1, at: 12.5 }, { to: 2, at: 14.5 }], endAt: null, landAt: null };
    const frames = (from: number, to: number) => { for (let t = from; t <= to; t += 1 / 60) view.render(t); };
    frames(10, 13);
    assert.deepEqual(shown(), [...three].sort((a, b) => a - b), 'the three and nothing else');
    assert.equal(cards().get(IDS[2]!)!.lastElementChild!.style.opacity, '0.000', 'the one heard is lit');
    assert.notEqual(cards().get(IDS[12]!)!.lastElementChild!.style.opacity, '0.000');
    frames(13, 15);
    assert.match(String(view.reticle.style.transform), /432/);
    if (cancelled) motion.cancelSpin({ audible: 15, cards: IDS.map(cardOf), targetId: IDS[5]!, select: true });
    else {
      motion.brakeTo({ audible: 15, targetId: IDS[12]!, landAt: 18 });
      motion.trio = { ...motion.trio!, endAt: 16.7, landAt: 18 };
    }
    view.sync();
    frames(15, 21);
    assert.equal(motion.selectedId, cancelled ? IDS[5] : IDS[12]);
    assert.equal(shown().length, 9, 'nine covers in view again');
    for (const [id, card] of cards()) assert.ok(!card.style.opacity, `song ${id} is whole again`);
    assert.equal(view.reticle.style.transform, '');
  }
});
