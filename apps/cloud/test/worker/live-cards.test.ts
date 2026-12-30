import { describe, expect, it } from 'vitest';
import { hangUp, laptop, now, phone, upload, v } from './clients.ts';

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
    const next = 'g-next';
    await hangUp(back.client);
    const fresh = await laptop(next);
    await upload(fresh.client, next, [{ ...active, gameId: next }]);
    await subscribe('9', { ...follow, gameId: next });
    expect(await fresh.client.next()).toMatchObject({ ...live, gameId: next, cards: [9] });
  });
});
