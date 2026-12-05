// The phones' «Avís» from a console's menu (the user, 5 Dec 2026: "can you make that in the console i can add an avis?"):
// the protocol's messages (packages/protocol/notice.ts), the relay handing a console's `notice.set` to the cloud link
// only, the Avís riding on `link.cloud`, and the console's pure logic (apps/console/logic/notice.ts). The cloud's side
// is apps/cloud's tests (the GameRoom's answers, the link).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROTOCOL_VERSION,
  PUBLIC_FEED,
  linkCloudMessage,
  noticeNowMessage,
  noticeSetMessage,
  noticeText,
  readLinkCloud,
  readNoticeNow,
  readNoticeSet,
} from '@quina/protocol';
import { noticeActions, noticeLanded, noticeStatus, type NoticeSent } from '../../console/logic/notice.ts';
import { peer, startRelay } from './support/relay.ts';

const TEXT = 'El bar tanca a les 00:30';

test('notice.set and notice.now: the text trimmed, none when empty, null clears; too long or not a text is no message', () => {
  assert.equal(noticeText('  hola  '), 'hola');
  assert.equal(noticeText('   '), null);
  assert.equal(noticeText(null), null);
  assert.deepEqual(noticeSetMessage(`  ${TEXT} `), { v: PROTOCOL_VERSION, type: 'notice.set', notice: TEXT });
  assert.deepEqual(noticeSetMessage(''), { v: PROTOCOL_VERSION, type: 'notice.set', notice: null });
  assert.deepEqual(readNoticeSet(noticeSetMessage(TEXT)), { text: TEXT });
  assert.deepEqual(readNoticeSet(noticeSetMessage(null)), { text: null });
  const max = 'x'.repeat(PUBLIC_FEED.maxNoticeLength);
  assert.deepEqual(readNoticeSet({ v: PROTOCOL_VERSION, type: 'notice.set', notice: ` ${max} ` }), { text: max }, 'the limit counts the trimmed text');
  for (const odd of [`${max}x`, 3, undefined, { text: TEXT }]) assert.equal(readNoticeSet({ v: PROTOCOL_VERSION, type: 'notice.set', notice: odd }), null, String(odd));
  assert.equal(readNoticeSet({ v: 0, type: 'notice.set', notice: TEXT }), null);
  assert.equal(readNoticeSet(noticeNowMessage(TEXT)), null, 'not the other one');
  assert.deepEqual(readNoticeNow(noticeNowMessage(TEXT)), { text: TEXT });
  assert.deepEqual(readNoticeNow(noticeNowMessage(null)), { text: null });
  assert.equal(readNoticeNow({ v: PROTOCOL_VERSION, type: 'notice.now' }), null);
});

test("link.cloud carries the Avís while online; absent (unknown) offline, from an older link, or malformed", () => {
  const online = { online: true, phones: 3, screens: [] };
  assert.deepEqual(readLinkCloud(linkCloudMessage({ ...online, notice: { text: TEXT } })), { ...online, notice: { text: TEXT } });
  assert.deepEqual(readLinkCloud(linkCloudMessage({ ...online, notice: { text: null } })), { ...online, notice: { text: null } }, 'none up is known too');
  assert.deepEqual(readLinkCloud(linkCloudMessage(online)), online, 'not known: no field');
  assert.deepEqual(linkCloudMessage({ online: false, phones: null, screens: [], notice: { text: TEXT } }), { v: PROTOCOL_VERSION, type: 'link.cloud', online: false, phones: null, screens: [] }, 'never offline');
  const base = { v: PROTOCOL_VERSION, type: 'link.cloud', ...online };
  for (const odd of [TEXT, { text: 3 }, { text: 'x'.repeat(PUBLIC_FEED.maxNoticeLength + 1) }, null]) assert.deepEqual(readLinkCloud({ ...base, notice: odd }), online, JSON.stringify(odd));
  assert.deepEqual(readLinkCloud({ ...base, online: false, notice: { text: TEXT } }), { online: false, phones: null, screens: [] });
});

test("the relay hands a paired console's notice.set to the cloud link only, checked; nobody else's", async () => {
  const relay = await startRelay([]);
  try {
    const link = await peer(relay.ws, 'cloud', 'laptop-link');
    const show = await peer(relay.ws, 'show', 'show-page');
    const projector = await peer(relay.ws, 'drum', 'screen-1');
    const tablet = await peer(relay.ws, 'tablet', 'Tauleta-1');
    const admin = await peer(relay.ws, 'admin', 'Admin-1');
    projector.send({ v: PROTOCOL_VERSION, type: 'notice.set', notice: 'from a projector' });
    tablet.send({ v: PROTOCOL_VERSION, type: 'notice.set', notice: 'x'.repeat(PUBLIC_FEED.maxNoticeLength + 1) });
    tablet.send({ v: PROTOCOL_VERSION, type: 'notice.set', notice: `  ${TEXT}  ` });
    const heard = await link.hears((m) => m.type === 'notice.set', "the tablet's");
    assert.deepEqual(heard, { v: PROTOCOL_VERSION, type: 'notice.set', notice: TEXT }, 'as the protocol writes it');
    admin.send({ ...noticeSetMessage(null) });
    await link.hears((m) => m.type === 'notice.set' && m.notice === null, "Admin's «Treu»");
    const sets = link.heard.filter((m) => m.type === 'notice.set');
    assert.equal(sets.length, 2, "neither the projector's nor the long one");
    for (const p of [show, projector, admin]) assert.ok(!p.heard.some((m) => m.type === 'notice.set'), 'to the link only');
    for (const p of [link, show, projector, tablet, admin]) p.close();
  } finally {
    await relay.stop();
  }
});

test("the console's send: sending until the Avís heard is the one sent, then done; failed with no answer in time", () => {
  const sent: NoticeSent = { text: TEXT, atMs: 1000, landed: false };
  assert.equal(noticeStatus(null, 5000, 6000), 'idle');
  assert.equal(noticeStatus(sent, 1000, 6000), 'sending');
  assert.equal(noticeStatus(sent, 6999, 6000), 'sending');
  assert.equal(noticeStatus(sent, 7000, 6000), 'failed');
  assert.equal(noticeLanded(sent, null), sent, 'not known: still on its way');
  assert.equal(noticeLanded(sent, { text: 'another' }), sent, 'another Avís (Admin, a moment before)');
  const landed = noticeLanded(sent, { text: TEXT });
  assert.deepEqual(landed, { ...sent, landed: true });
  assert.equal(noticeStatus(landed, 99_000, 6000), 'done', 'done stays done');
  assert.equal(noticeLanded(landed, { text: 'changed later' }), landed, 'a later change leaves it landed');
  const cleared: NoticeSent = { text: null, atMs: 1000, landed: false };
  assert.deepEqual(noticeLanded(cleared, { text: null }), { ...cleared, landed: true }, '«Treu» lands when none is up');
});

test("the menu's buttons: none while the Avís isn't known or a send is on its way; «Publica» a new text that fits, «Treu» one up", () => {
  assert.deepEqual(noticeActions(TEXT, null, 'idle'), { publish: false, clear: false }, 'unknown');
  assert.deepEqual(noticeActions(TEXT, { text: 'old' }, 'sending'), { publish: false, clear: false }, 'sending');
  assert.deepEqual(noticeActions(TEXT, { text: null }, 'idle'), { publish: true, clear: false });
  assert.deepEqual(noticeActions(`  ${TEXT} `, { text: TEXT }, 'done'), { publish: false, clear: true }, 'the one up already');
  assert.deepEqual(noticeActions('   ', { text: TEXT }, 'failed'), { publish: false, clear: true }, 'nothing typed');
  assert.deepEqual(noticeActions('x'.repeat(PUBLIC_FEED.maxNoticeLength + 1), { text: null }, 'idle'), { publish: false, clear: false }, 'too long');
  assert.deepEqual(noticeActions('x'.repeat(PUBLIC_FEED.maxNoticeLength), { text: null }, 'idle'), { publish: true, clear: false });
});
