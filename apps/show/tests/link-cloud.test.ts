// The consoles' Núvol and Mòbils chips (verify #5; screens.md: the connections always visible): the laptop's cloud link
// tells the relay whether it is online and how many phones follow the feed (protocol events.ts link.cloud), and the relay
// passes it to its paired consoles only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LINK_CLOUD_PHONES_MAX, PROTOCOL_VERSION, currentLinkCloud, linkCloudMessage, readLinkCloud } from '@quina/protocol';
import { peer, startRelay } from './support/relay.ts';

test('link.cloud: online and a whole count are read; an odd count is unknown, and so is any count offline', () => {
  const base = { v: PROTOCOL_VERSION, type: 'link.cloud' };
  assert.deepEqual(readLinkCloud({ ...base, online: true, phones: 312 }), { online: true, phones: 312 });
  assert.deepEqual(readLinkCloud({ ...base, online: true, phones: null }), { online: true, phones: null });
  for (const odd of [-1, 1.5, '12', LINK_CLOUD_PHONES_MAX + 1]) assert.deepEqual(readLinkCloud({ ...base, online: true, phones: odd }), { online: true, phones: null }, String(odd));
  assert.deepEqual(readLinkCloud({ ...base, online: false, phones: 9 }), { online: false, phones: null });
  assert.equal(readLinkCloud({ ...base, online: 'yes', phones: 1 }), null);
  assert.equal(readLinkCloud({ ...base, v: 0, online: true, phones: 1 }), null);
  assert.equal(readLinkCloud({ v: PROTOCOL_VERSION, type: 'remote.status', online: true }), null);
  assert.deepEqual(linkCloudMessage({ online: false, phones: 4 }), { v: PROTOCOL_VERSION, type: 'link.cloud', online: false, phones: null });
  assert.deepEqual(currentLinkCloud([]), { online: false, phones: null }, 'no link: offline');
  assert.deepEqual(currentLinkCloud([null]), { online: false, phones: null }, 'a link that has not said');
  assert.deepEqual(currentLinkCloud([{ online: false, phones: null }, { online: true, phones: 3 }]), { online: true, phones: 3 });
});

test("the relay gives its consoles the link's cloud: offline with no link, then the link's word, on change and on hello", async () => {
  const relay = await startRelay([]);
  try {
    const cloudOf = (m: Record<string, unknown>) => readLinkCloud(m);
    const tablet = await peer(relay.ws, 'tablet', 'Tauleta-1');
    assert.deepEqual(cloudOf(await tablet.hears((m) => m.type === 'link.cloud', 'offline on hello')), { online: false, phones: null });
    // Only the link's socket may say it.
    const other = await peer(relay.ws, 'admin', 'Admin-1');
    other.send({ ...linkCloudMessage({ online: true, phones: 99 }) });
    const link = await peer(relay.ws, 'cloud', 'laptop-link');
    link.send({ ...linkCloudMessage({ online: true, phones: 312 }) });
    const heard = await tablet.hears((m) => m.type === 'link.cloud' && m.online === true, 'the link online');
    assert.deepEqual(cloudOf(heard), { online: true, phones: 312 });
    assert.ok(!tablet.heard.some((m) => m.type === 'link.cloud' && m.phones === 99), "a console's word is ignored");
    assert.ok(!link.heard.some((m) => m.type === 'link.cloud'), 'never back to the link');
    const show = await peer(relay.ws, 'show', 'show-page');
    const later = await peer(relay.ws, 'tablet', 'Tauleta-2');
    assert.deepEqual(cloudOf(await later.hears((m) => m.type === 'link.cloud', 'the replay on hello')), { online: true, phones: 312 });
    assert.ok(!show.heard.some((m) => m.type === 'link.cloud'), 'not to the show page');
    // The link goes: offline.
    link.close();
    const said = () => tablet.heard.filter((m) => m.type === 'link.cloud');
    await tablet.hears(() => said().length === 3, 'a third link.cloud once the link left');
    assert.deepEqual(cloudOf(said()[2]), { online: false, phones: null });
    for (const p of [tablet, other, show, later]) p.close();
  } finally {
    await relay.stop();
  }
});
