import test from 'node:test';
import assert from 'node:assert/strict';
import { readAppInbound, type AppOutbound } from '@quina/protocol';
import { SpotifyApi } from '../../show/night/spotify/api.ts';
import { SpotifyHost } from './spotify.ts';
import type { AppClient } from './server.ts';
import type { ShowDown } from '../../show/night/ipc.ts';

class Account extends SpotifyApi {
  override async restore(_client: string, value: string) {
    assert.equal(value, 'old');
    this.useSession('short');
    this.onChange?.('renewed');
  }
  override async request(path: string) {
    assert.equal(path, '/devices');
    return { devices: [{ type: 'Computer', id: 'connect', name: 'Mac' }, { type: 'Phone', id: 'mobile', name: 'Phone' }] };
  }
}
test('Keychain restoration and new Games never prepare or play music', async () => {
  const messages: AppOutbound[] = [], commands: ShowDown[] = [];
  const host = new SpotifyHost(() => assert.fail(), new Account());
  const client: AppClient = { id: 1, ready: true, windowOpen: true, app: 'Mac', send: m => messages.push(structuredClone(m)) };
  await host.handle(client, {type: 'spotify', action: 'restore', secret: 'old'});
  const show = { send: async (m: ShowDown) => { commands.push(m); return { ok: true, message: null }; } };
  host.attach(show);
  host.attach();
  host.attach(show);
  assert.deepEqual(commands, Array(2).fill({type: 'spotify', command: {action:'session', secret:'short', automatic: false}}));
  assert.equal(messages.filter(m => m.type === 'spotify' && m.secret === 'renewed').length,1);
  const last = messages.at(-1);
  assert.ok(last?.type === 'spotify' && last.setup.connected);
  assert.deepEqual(last.setup.devices.map(d => d.id), ['connect']);
  assert.equal(last.setup.route,null);
  assert.equal(JSON.stringify(last.setup).includes('renewed'),false);
  host.status({ revision:'1', local:true, output:'', device:'', testing:false, preparing:false, canTest:false, problem:'' });
  await host.handle(client, {type:'spotify', action:'prepare', device:'mobile', revision:'1'});
  await host.handle(client, {type:'spotify', action:'prepare', device:'connect', revision:'old'});
  assert.equal(commands.length,2);
  await host.handle(client, {type:'spotify', action:'prepare', device:'connect', revision:'1'});
  assert.equal(commands.length,3);
  await host.handle(client, {type:'spotify', action:'disconnect', revision:'1'});
  const clear = messages.at(-1);
  assert.ok(clear?.type === 'spotify' && clear.secret === '' && !clear.setup.connected);
  host.attach(show);
  assert.equal(commands.length,4);
});
test('native setup messages validate before dispatch', () => {
  assert.equal(readAppInbound('{"type":"spotify","action":"play"}'),null);
  assert.equal(readAppInbound('{"type":"spotify","action":"restore","secret":42}'),null);
  assert.ok(readAppInbound('{"type":"spotify","action":"login"}'));
  assert.ok(readAppInbound('{"type":"spotify","action":"automatic","automatic":false}'));
  assert.equal(readAppInbound('{"type":"spotify","action":"automatic"}'),null);
  assert.equal(readAppInbound('{"type":"spotify","action":"automatic","automatic":"yes"}'),null);
});
test('the show hears whether the receiver may be prepared by itself, now and in the next show', async () => {
  const commands: ShowDown[] = [];
  const host = new SpotifyHost(() => assert.fail(), new Account());
  const client: AppClient = { id: 1, ready: true, windowOpen: true, app: 'Mac', send: () => {} };
  await host.handle(client, {type: 'spotify', action: 'automatic', automatic: true});
  const show = { send: async (m: ShowDown) => { commands.push(m); return { ok: true, message: null }; } };
  await host.handle(client, {type: 'spotify', action: 'restore', secret: 'old'});
  host.attach(show);
  await host.handle(client, {type: 'spotify', action: 'automatic', automatic: true});
  await host.handle(client, {type: 'spotify', action: 'automatic', automatic: false});
  host.attach(show);
  assert.deepEqual(commands.map(c => c.type === 'spotify' && c.command.action === 'session' && c.command.automatic),
    [false, true, false, false], 'a client that is not the owner yet is ignored');
});

test('Connect setup targets the private receiver only, never an existing Spotify computer', async () => {
  const messages: AppOutbound[] = [], commands: ShowDown[] = [];
  const api = new Account();
  api.request = () => assert.fail('receiver selection must never enumerate or transfer playback');
  const host = new SpotifyHost(() => assert.fail(), api);
  const client: AppClient = { id: 1, ready: true, windowOpen: true, app: 'Mac', send: m => messages.push(structuredClone(m)) };
  await host.handle(client, {type: 'spotify', action: 'restore', secret: 'old'});
  host.attach({ send: async m => { commands.push(m); return { ok: true, message: null }; } });
  host.status({ revision:'1', local:true, output:'', device:'', testing:false, preparing:false, canTest:false, problem:'' });
  const result = messages.at(-1);
  assert.ok(result?.type === 'spotify');
  assert.deepEqual(result.setup.devices, [{id: 'connect', name: 'Quina Musical'}]);
  await host.handle(client,{type:'spotify',action:'prepare',device:'desk',revision:'1'});
  assert.equal(commands.length,1);
  await host.handle(client,{type:'spotify',action:'prepare',device:'connect',revision:'1'});
  assert.equal(commands.length,2);
});

test('silent registration requires an explicit stopped-show check and verifies the exact device', async () => {
  const messages: AppOutbound[] = [];
  const client: AppClient = { id: 1, ready: true, windowOpen: true, app: 'Mac', send: m => messages.push(structuredClone(m)) };
  let runs = 0;
  const api = new Account();
  api.request = async path => {
    assert.equal(path, '/devices');
    return { devices: [{ type: 'Computer', id: 'real', name: 'Quina Musical' }] };
  };
  const host = new SpotifyHost(() => assert.fail(), api, async (_token, listed) => {
    runs++;
    assert.equal(await listed('other'), false);
    assert.equal(await listed('real'), true);
  });
  const action = readAppInbound('{"type":"spotify","action":"checkReceiver"}');
  assert.ok(action?.type === 'spotify');
  await host.handle(client, {type:'spotify',action:'restore',secret:'old'});
  assert.equal(runs, 0);
  await host.handle(client, action);
  const last = messages.at(-1);
  assert.ok(last?.type === 'spotify' && last.setup.receiverChecked && !last.setup.busy && !last.setup.route);
  host.attach({ send: async m => { assert.equal(m.type, 'spotify'); return {ok: true, message: null}; } });
  await host.handle(client, action);
  assert.equal(runs, 1);
});

test('starting the show cancels a diagnostic, including a late failure', async () => {
  const messages: AppOutbound[] = [];
  const client: AppClient = { id: 1, ready: true, windowOpen: true, app: 'Mac', send: m => messages.push(structuredClone(m)) };
  const host = new SpotifyHost(() => assert.fail(), new Account(), async (_token, _listed, signal) =>
    new Promise((_, reject) => signal.addEventListener('abort', () => reject(Error('late')))));
  await host.handle(client, {type:'spotify',action:'restore',secret:'old'});
  const check = host.handle(client, {type:'spotify', action:'checkReceiver'});
  host.attach({ send: async () => ({ok:true, message:null}) });
  await check;
  const last = messages.at(-1);
  assert.ok(last?.type === 'spotify' && !last.setup.busy && !last.setup.problem && last.setup.receiverChecked === undefined);
});
