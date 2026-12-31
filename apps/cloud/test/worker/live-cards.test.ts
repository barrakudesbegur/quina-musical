import { describe, expect, it } from 'vitest';
import { getJson, hangUp, laptop, now, phone, upload, v } from './clients.ts';
import { JournalBuilder } from '../support/journal-builder.ts';
import type { GameSummary } from '../../src/api.ts';

const gameId = 'g-live';
const edition = '26';
const active = {
  gameId, kind: 'cards.set', ranges: '', seq: 1, atMs: now(),
  liveCards: { enabled: true, edition, since: 1, seen: [], excluded: [] },
};
const follow = { v, type: 'phone.following', gameId, edition };

async function subscribe(cards: string, message = follow) {
  const p = await phone(cards);
  p.client.send({ ...message, cards: [1234] }); // a phone cannot inject numbers in the confirmation
  p.client.send({ v, type: 'clock.ping', id: 1, sentMs: 1 });
  await p.client.until((m) => (m as { type: string }).type === 'clock.pong', 'clock reply');
  return p;
}

describe('private live cards', () => {
  it('Admin and the export use the actual admissions at the time of each claim', async () => {
    const b = new JournalBuilder('g-admissions');
    b.entries.push({ ...active, kind: 'cards.set', gameId: b.gameId });
    b.entries.push({ kind: 'cards.followed', gameId: b.gameId, atMs: b.nowMs, seq: 2, cards: [100], added: [] });
    b.entries.push({ kind: 'cards.followed', gameId: b.gameId, atMs: b.nowMs, seq: 3, cards: [103, 200], added: [100, 101, 102, 103] });
    b.startRound().land(1);
    b.decide(b.claim(101, 'line'), 'valid', 'complete');
    b.decide(b.claim(200, 'bingo'), 'valid', 'complete');
    const { client } = await laptop(b.gameId);
    expect((await upload(client, b.gameId, b.entries)).ackSeq).toBe(b.entries.length);
    for (const route of ['/api/games', '/api/export']) {
      const { games } = await getJson<{ games: Pick<GameSummary, 'gameId' | 'flaggedDecisions'>[] }>(route);
      expect(games.find(g => g.gameId === b.gameId)?.flaggedDecisions).toMatchObject([{ cardId: 200, reasons: ['notSold'] }]);
    }
  });

  it('only confirms current subscriptions, catches up after losing the laptop and forgets the old Game', async () => {
    const mac = await laptop(gameId);
    const ready = await subscribe('1,3');
    await subscribe('5', { ...follow, edition: '99' });
    await subscribe('6', { ...follow, gameId: 'stale' });
    await phone('7'); // an older phone with no confirmation
    await upload(mac.client, gameId, [active]);
    const live = { type: 'cloud.followed', gameId, edition, since: 1 };
    expect(await mac.client.next()).toMatchObject({ ...live, cards: [1, 3] });
    await subscribe('1,3'); // no second notification
    await subscribe('3,4');
    expect(await mac.client.next()).toMatchObject({ ...live, cards: [1, 3, 4] });
    await upload(mac.client, gameId, [{ kind: 'cards.followed', gameId, atMs: now(), seq: 2, cards: [1, 3, 4] }]);
    expect(JSON.stringify(await ready.view())).not.toMatch(/liveCards|cloud.followed|cardsInPlay|excluded/);
    await hangUp(mac.client);
    const offline = await subscribe('8');
    await hangUp(offline.client);
    const back = await laptop(gameId, 2);
    expect(await back.client.next()).toMatchObject({ ...live, cards: [1, 3, 4, 8] });
    const pause = { ...active, seq: 3, liveCards: { ...active.liveCards, enabled: false, since: 3 } };
    await upload(back.client, gameId, [pause]);
    const whilePaused = await subscribe('11');
    await hangUp(whilePaused.client);
    await upload(back.client, gameId, [{ ...active, seq: 4, liveCards: { ...active.liveCards, since: 4 } }]);
    expect(await back.client.next()).toMatchObject({ ...live, since: 4, cards: [1, 3, 4, 8] });
    await subscribe('10');
    expect(await back.client.next()).toMatchObject({ ...live, since: 4, cards: [1, 3, 4, 8, 10] });
    await upload(back.client, gameId, [
      { kind: 'cards.followed', gameId, atMs: now(), seq: 5, cards: [8], added: [] },
      { kind: 'cards.followed', gameId, atMs: now(), seq: 6, cards: [10], added: [8, 10] },
    ]);
    // The full private paste replaces the spare's old observations. Only current
    // subscriptions and fresh observations can return, not the disconnected 8.
    await upload(back.client, gameId, [{ ...active, seq: 7, recovered: true, ranges: '100-102',
      liveCards: { ...active.liveCards, since: 7, seen: [100, 102], inferred: [101], excluded: [11] } }]);
    expect(await back.client.next()).toMatchObject({ ...live, since: 7, cards: [1, 3, 4, 10] });
    const next = 'g-next';
    await hangUp(back.client);
    const fresh = await laptop(next);
    await upload(fresh.client, next, [{ ...active, gameId: next }]);
    // A socket that stayed open must confirm the new Game. Neither the old confirmation nor
    // delayed packets or other editions are evidence that its cards belong to this Game.
    ready.client.send(follow);
    ready.client.send({ ...follow, gameId: next, edition: '99' });
    ready.client.send({ v, type: 'clock.ping', id: 2, sentMs: 2 });
    await ready.client.until((m) => (m as { type: string }).type === 'clock.pong', 'clock reply');
    await subscribe('9', { ...follow, gameId: next });
    expect(await fresh.client.next()).toMatchObject({ ...live, gameId: next, cards: [9] });
    ready.client.send({ ...follow, gameId: next });
    expect(await fresh.client.next()).toMatchObject({ ...live, gameId: next, cards: [9, 1, 3] });
  });
});
