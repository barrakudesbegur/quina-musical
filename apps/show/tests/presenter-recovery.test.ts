import assert from 'node:assert/strict';
import test from 'node:test';
import { makeCommand, newReqId, projectorState, tabletClientId } from '@quina/protocol';
import { PACE } from '../engine/src/config.ts';
import { cardSongIds } from '../engine/src/game/cards.ts';
import { freshPossibleWin } from '../engine/src/game/presenter.ts';
import { dataTest, NO_CARD } from './support/data.ts';
import { setup, songs, allCards, type Harness } from './support/harness.ts';

const row = [1, 2, 3, 4];
const other = [5, 6, 7, 8];
const face = { ...NO_CARD, lines: [row, other, [9, 10, 11, 12]] };
const landings = (ids: number[]) => ids.map((songId, position) => ({ songId, position, undone: false }));

test('only the newly completed eligible prize matters, including cards outside the display cap', () => {
  const valid = Array.from({ length: 65 }, (_, i) => ({ ...face, id: i + 1 }));
  const phaseModel = { valid, kind: 'line' as const, start: 0 };
  const game = { phaseModel, landings: landings([...row, ...other]) };
  assert.equal(freshPossibleWin(game), null, 'the first Line was complete long ago');
  assert.equal(freshPossibleWin({ ...game, lineEligible: (id, i) => id === 65 && i === 1 }), 'line');
  assert.equal(freshPossibleWin({ ...game, lineEligible: () => false }), null);
  const bingo = { phaseModel: { ...phaseModel, kind: 'bingo' as const }, landings: landings(face.lines.flat()) };
  assert.equal(freshPossibleWin(bingo), 'bingo');
  bingo.landings.at(-1)!.undone = true;
  assert.equal(freshPossibleWin(bingo), null);
  assert.equal(freshPossibleWin({ ...game, phaseModel: { ...phaseModel, kind: 'standing' } }), null);
  assert.equal(freshPossibleWin({ ...game, landings: landings([...row, 12]) }), null);
});

const tablet = 'tablet-1';
const mac = 'mac-2';
const passive = 'tablet-3';
const catalog = new Set(songs.map((s) => s.id));
const winner = allCards.find((c) => c.type === 'normal' && cardSongIds(c).flat().every((id) => catalog.has(id))) ?? NO_CARD;
const winningSongs = cardSongIds(winner).flat();
const queue = [...winningSongs, ...songs.map((s) => s.id).filter((id) => !winningSongs.includes(id))];
function clients(h: Harness, ...others: string[]) {
  const tablets = [mac, ...others];
  h.log.push(...h.show.clientsChanged([...tablets, 'admin'], tablets, others));
}
function next(h: Harness, from: string, via: 'tap' | 'wii' = 'tap') {
  h.dispatch({ ...makeCommand('next'), from, reqId: newReqId(from, via) });
}
function play(from = tablet, count = 4, cardsInPlay = String(winner.id), via: 'tap' | 'wii' = 'tap') {
  const h = setup({ cards: [winner], cardsInPlay, fixedQueue: queue, settings: { autoAdvance: true } });
  h.send('unlock');
  clients(h, tablet, passive, 'cloud:remote');
  for (let i = 0; i < count; i++) {
    next(h, from, via);
    h.until(() => h.show.position === i && h.show.status === 'playing');
  }
  return h;
}

dataTest('losing the active tablet on a Line keeps Auto, repeats the same song, then gives the returning tablet time', () => {
  const h = play();
  const show = h.show;
  clients(h, passive);
  const s = show.snapshot();
  assert.equal(s.waitingForTablet, 'line');
  assert.equal(s.autoAtMs, null);
  assert.equal(s.game.autoAdvance, true);
  assert.equal(projectorState({ ...s, v: 1 }).waitingForTablet, undefined);
  const position = show.position;
  const journal = show.journalSeq;
  const cur = show.current!;
  const end = cur.endCtx;
  const repeated = h.advance(end - h.env.now() + 1);
  assert.ok(repeated.some((e) => e.type === 'cue' && e.songId === cur.songId));
  assert.equal(show.position, position);
  assert.equal(show.journalSeq, journal);
  assert.equal(show.hold, null);
  clients(h, tablet);
  assert.equal(show.snapshot().waitingForTablet, undefined);
  assert.ok(show.timers.autoAt! >= h.env.now() + PACE.minAfterHoldSec);
  h.advance(PACE.minAfterHoldSec - 0.1);
  assert.equal(show.transition, null);
  h.until(() => show.transition != null);
  assert.equal(h.show.transition?.targetPos, position + 1);
});

dataTest('non-winning songs move on, then the winning landing waits even with a passive console and the Mac online', () => {
  const h = play(tablet, 3);
  clients(h, passive);
  assert.equal(h.show.snapshot().waitingForTablet, undefined);
  h.until(() => h.show.position === 3);
  assert.equal(h.show.snapshot().waitingForTablet, 'line');
  clients(h, passive, 'cloud:other');
  assert.equal(h.show.snapshot().waitingForTablet, 'line');
  next(h, mac, 'wii');
  assert.ok(h.show.transition);
  assert.equal(h.show.snapshot().waitingForTablet, undefined);
});

dataTest('cloud presenters count, the laptop, Wii alone, background clients and unrelated internet outages do not', () => {
  const cloud = play('cloud:remote');
  clients(cloud, passive);
  assert.equal(cloud.show.snapshot().waitingForTablet, 'line');
  const local = play(mac);
  clients(local);
  assert.equal(local.show.snapshot().waitingForTablet, undefined);
  const active = play();
  clients(active, tablet);
  assert.equal(active.show.snapshot().waitingForTablet, undefined);
  const remote = play(tablet, 4, String(winner.id), 'wii');
  clients(remote);
  assert.equal(remote.show.snapshot().waitingForTablet, undefined);
});

dataTest('newly listed cards can stop an automatic press, never a manual press or a real claim', () => {
  const h = play(tablet, 4, '');
  clients(h);
  assert.equal(h.show.snapshot().waitingForTablet, undefined);
  h.send('addCardsInPlay', { ranges: String(winner.id) });
  assert.equal(h.show.snapshot().waitingForTablet, 'line');
  h.send('removeCardsInPlay', { ranges: String(winner.id) });
  assert.equal(h.show.snapshot().waitingForTablet, undefined);
  h.send('addCardsInPlay', { ranges: String(winner.id) });
  h.send('claim', { cardId: winner.id });
  clients(h, tablet);
  assert.equal(h.show.scene, 'check');
  assert.equal(h.show.timers.autoAt, null);
  assert.equal(h.show.snapshot().waitingForTablet, undefined);
  assert.equal(h.show.game.autoAdvance, true);
});

dataTest('the full card waits only when it is the open prize, and a deliberate hold owns the song', () => {
  const h = play(tablet, 12);
  clients(h);
  assert.equal(h.show.snapshot().waitingForTablet, undefined, 'an earlier Line cannot stop this song');
  const b = play(tablet, 11);
  b.send('confirmLine');
  clients(b);
  b.until(() => b.show.position === 11);
  assert.equal(b.show.snapshot().waitingForTablet, 'bingo');
  b.send('hold', { on: true });
  clients(b, tablet);
  b.advance(25);
  assert.equal(b.show.status, 'hold');
  assert.equal(b.show.snapshot().waitingForTablet, undefined);
  assert.equal(b.show.timers.autoAt, null);
});

dataTest('a reconnect near run-out cannot fire the end-of-song fallback while the presenter is acting', () => {
  const h = play();
  clients(h);
  const cur = h.show.current!;
  h.advance(h.show.runOutAt(cur, 0, 0) - h.env.now() - 0.8);
  clients(h, tablet);
  h.advance(1.5);
  assert.equal(h.show.position, 3);
  assert.equal(h.show.transition, null);
  h.send('setGame', { autoAdvance: false });
  h.advance(20);
  assert.equal(h.show.game.autoAdvance, false);
  assert.equal(h.show.transition, null);
});

dataTest('a Wii-only round protects a sole remote, and its reload can recover alongside a passive screen', () => {
  const h = setup({ cards: [winner], cardsInPlay: String(winner.id), fixedQueue: queue, settings: { autoAdvance: true } });
  h.send('unlock');
  const first = tabletClientId('Tauleta', 'abcdef12', 'aaaa');
  const reload = tabletClientId('Escenari', 'abcdef12', 'bbbb');
  clients(h, first);
  clients(h, first, passive);
  for (let i = 0; i < 4; i++) {
    next(h, mac, 'wii');
    h.until(() => h.show.position === i);
  }
  clients(h, passive);
  assert.equal(h.show.snapshot().waitingForTablet, 'line');
  clients(h, passive, 'Tauleta-xxxxxxxx_bbbb');
  assert.equal(h.show.snapshot().waitingForTablet, 'line');
  clients(h, passive, reload);
  assert.equal(h.show.snapshot().waitingForTablet, undefined);
  assert.ok(h.show.timers.autoAt! >= h.env.now() + PACE.minAfterHoldSec);
  clients(h, passive);
  assert.equal(h.show.snapshot().waitingForTablet, 'line');
  next(h, mac);
  assert.ok(h.show.transition);
});

dataTest('a passive cloud viewer joining before the stage does not make an internet outage a tablet loss', () => {
  const h = setup({ cards: [winner], cardsInPlay: String(winner.id), fixedQueue: queue });
  h.send('unlock');
  clients(h, 'cloud:observer');
  clients(h, 'cloud:observer', tablet);
  for (let i = 0; i < 4; i++) {
    next(h, mac, 'wii');
    h.until(() => h.show.position === i);
  }
  clients(h, tablet);
  assert.equal(h.show.snapshot().waitingForTablet, undefined);
  clients(h);
  assert.equal(h.show.snapshot().waitingForTablet, 'line');
  clients(h, tablet);
  h.send('padOpen', { pad: 'claim' });
  h.advance(PACE.minAfterHoldSec + 1);
  assert.equal(h.show.transition, null);
});
