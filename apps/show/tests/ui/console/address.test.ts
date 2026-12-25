// The console between the laptop's two addresses (D684, apps/console/logic/address.ts): the pairing and this device's
// settings go along, and nothing a link says beyond them is kept.
import assert from 'node:assert/strict';
import test from 'node:test';
import { secureOrigin } from '@quina/protocol';
import { CONSOLE } from '../../../../console/config.ts';
import { consoleAt, packDevice, unpackDevice } from '../../../../console/logic/address.ts';

const stored: Record<string, string> = { [CONSOLE.storage.label]: 'Tauleta d’escenari', [CONSOLE.storage.uiSounds]: '0', 'quina.plan.v1': '{}' };
const read = (key: string) => stored[key] ?? null;

test('the pairing token and the settings travel both ways; the plan and anything else stay', () => {
  for (const origin of [secureOrigin('172.20.10.2', 5174), 'http://172.20.10.2:5174']) {
    const url = new URL(consoleAt(origin, 'ABCDEFGH', packDevice(read)));
    assert.equal(url.origin, origin);
    assert.equal(url.pathname + url.search, '/console/?t=ABCDEFGH');
    assert.deepEqual(unpackDevice(url.hash), { [CONSOLE.storage.label]: 'Tauleta d’escenari', [CONSOLE.storage.uiSounds]: '0' });
  }
  assert.equal(new URL(consoleAt('http://10.0.0.5:5174', null, packDevice(() => null))).search, '');
});

test('a link that isn\'t ours sets nothing it shouldn\'t', () => {
  const link = (kept: unknown) => unpackDevice(`#device=${encodeURIComponent(JSON.stringify(kept))}`);
  assert.deepEqual(link({ 'quina.relay.token.v1': 'x', [CONSOLE.storage.label]: 5, [CONSOLE.storage.theme]: 'x'.repeat(501) }), {});
  for (const hash of ['', '#sold', '#device=', '#device=%7B', '#device=null']) assert.equal(unpackDevice(hash), null, hash);
});
