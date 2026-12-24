import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FADER_MAX_PERCENT, SPOTIFY_RECOVERING, volumeDb } from '@quina/protocol';
import { SpotifyController, jamLink } from '../night/spotify/controller.ts';
import { SpotifyApi, song } from '../night/spotify/api.ts';
import { Route } from '../night/spotify/route.ts';
import { ConnectRoute, leftovers, type ReceiverState } from '../night/spotify/connect.ts';
import type { EngineCore } from '../engine/src/runtime/core.ts';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
class TestRoute extends Route {
  gain = 0;
  override open() { this.ready = true; this.label = 'Rehearsal'; }
  override level(gain: number) { this.gain = gain; }
}
class Player extends SpotifyApi {
  override connected = true;
  commands: string[] = [];
  id = 'desk';
  override async request(path: string) {
    this.commands.push(path);
    if (path === '/devices') return { devices: [{ type: 'Computer', id: 'desk', name: 'Mac' }] };
    return { device: { id: this.id }, is_playing: true };
  }
}
async function fixture(connect = false) {
  const api = new Player(), route = new TestRoute();
  const show = { scene: 'before', sceneSinceMs: 1, bed: 'interval', bedSet: 'breaks', throwSong: null as {playing: boolean} | null,
    pause: null as {sinceMs: number} | null, volumes: { doors: 100, breaks: 100, master: 100, pausa: 80, end: 100, songsParlem: 45 },
    setLevelDb: () => -6, parlemDb() { return this.pause ? 0 : volumeDb(this.volumes.songsParlem); }, musicPlace: () => 0 };
  const sets = { level: 0, setVolume(value: number) { this.level = value; } };
  const core = { show, doorsPlayer: sets, sets: { breaks: sets, pausa: sets, end: sets } } as unknown as EngineCore;
  const receiver = new TestConnect(() => 'fake', route);
  const output: { label: string | null } = { label: 'test' };
  const controller = new SpotifyController(core, '', () => output.label, api, receiver);
  controller.sync();
  const view = () => controller.view();
  const act = (cmd: string, value?: unknown) => controller.action(cmd, value, view().revision);
  controller.configure({ action: 'prepare', device: 'connect', revision: view().revision });
  route.open();
  if (!connect) receiver.device = api.id;
  route.signalAt = Date.now()+60000;
  return { show, api, route, controller, view, act, sets, receiver, core, output };
}
test('Spotify cannot start on a round or from a stale console, including after Panic', async () => {
  const { show, view, controller, act, route } = await fixture();
  const id = view().revision;
  show.scene = 'play';
  show.bed = 'intro';
  await assert.rejects(act('play'));
  controller.effect({ type: 'stopAll', fadeSec: 0.3 });
  await assert.rejects(controller.action('play', null, id));
  assert.equal(route.gain, 0);
});
test('late Spotify startup after a scene change leaves the local bed alone', async () => {
  const { act, controller, show, route, sets } = await fixture();
  const req = act('play');
  await wait(5);
  show.scene = 'roundStart';
  controller.sync();
  await req;
  assert.equal(route.gain, 0);
  assert.equal(sets.level, 0);
});
test('both local throws interrupt and return once, rescue during a throw cancels that return', async () => {
  const { act, show, route, controller, view } = await fixture();
  await act('play');
  assert.ok(route.gain > 0);
  show.setLevelDb = () => -34;
  controller.sync();
  assert.ok(route.gain < 0.02);
  show.throwSong = {playing: true};
  controller.sync();
  assert.equal(route.gain, 0);
  show.throwSong.playing = false;
  controller.sync();
  await wait(260);
  assert.equal(view().phase, 'live');
  show.throwSong.playing = true;
  controller.sync();
  await act('local');
  show.throwSong = null;
  controller.sync();
  assert.equal(view().phase,'local');
  assert.equal(route.gain,0);
});
test('pause during a check can use Spotify, resume closes it and rejects retries', async () => {
  const { act, show, controller, route, view, sets } = await fixture();
  show.scene = 'check';
  show.pause = { sinceMs: 10 };
  controller.sync();
  await act('play');
  await act('pause');
  assert.equal(sets.level, 0);
  assert.equal(route.gain,0);
  await act('background',false);
  assert.equal(sets.level,-100);
  show.pause = null;
  controller.sync();
  assert.equal(view().eligible,false);
  assert.equal(route.gain,0);
});
test('Spotify pause volume controls only the filler and restores the Background fader', async () => {
  const { show, act, controller, sets, route, view } = await fixture();
  show.pause = { sinceMs: 16 };
  controller.sync();
  assert.equal(view().backgroundVolume, 100);
  show.volumes.songsParlem = 57;
  const volumes = { ...show.volumes };
  await act('play');
  const playing = route.gain;
  assert.equal(view().backgroundVolume, 100);
  await act('backgroundVolume', 150);
  assert.equal(view().backgroundVolume, FADER_MAX_PERCENT);
  await act('backgroundVolume', 95);
  assert.equal(route.gain, playing);
  assert.equal(sets.level, -100);
  await act('pause');
  assert.equal(sets.level, volumeDb(95));
  await act('backgroundVolume', 0);
  assert.equal(sets.level, -Infinity);
  await act('background', false);
  await act('backgroundVolume', 100);
  assert.equal(sets.level, -100);
  await act('background', true);
  assert.equal(sets.level, 0);
  assert.equal(view().volume, 75);
  assert.equal(route.gain, 0);
  await act('local');
  assert.equal(sets.level, 0);
  assert.deepEqual(show.volumes, volumes);
  for (const n of [-1, 151, NaN, '90']) await assert.rejects(act('backgroundVolume', n));
  assert.equal(view().backgroundVolume, 100);
});
test('a separate Spotify pause playlist glides without restarting or changing Descans', async () => {
  const { core, act, controller, sets, show } = await fixture();
  show.volumes.songsParlem = 52;
  const filler = {
    playing: false, starts: 0, level: 0,
    start({levelDb}: {levelDb: number}) { this.starts++; this.level = levelDb; this.playing = true; },
    setVolume(db: number) { this.level = db; },
    stop() { this.playing = false; },
  };
  Object.assign(core.sets, { pausa: {} });
  Object.assign(controller, { fallback: filler });
  await act('play');
  await act('pause');
  assert.equal(filler.level, 0);
  await act('backgroundVolume', 65);
  assert.equal(filler.level, volumeDb(65));
  assert.equal(filler.starts, 1);
  assert.equal(sets.level, -100);
  await act('local');
  assert.equal(filler.playing, false);
  assert.equal(sets.level, -6);
});
test('wrong device never receives playback commands', async () => {
  const { act, api, route, view } = await fixture();
  api.id = 'phone';
  await act('play');
  assert.equal(view().phase,'local');
  assert.equal(route.gain,0);
  await wait(550);
  assert.deepEqual(api.commands, ['']);
});
test('private Jam links and album thumbnails only use Spotify hosts', () => {
  assert.throws(() => jamLink('https://spotify.link.example.org/123'));
  assert.equal(jamLink('https://spotify.link/abc'),'https://spotify.link/abc');
  assert.equal(song({ type: 'track', name: 'Song', album: { images: [{ url: 'https://other.invalid/img' }] } })?.cover, null);
});
test('no delayed start or guest play can reopen Spotify after Panic', async () => {
  const { controller, act, view, route } = await fixture();
  const starting = act('play');
  await wait(5);
  controller.effect({ type: 'stopAll', fadeSec: 0 });
  await starting;
  route.signalAt = Date.now();
  controller.tick();
  assert.equal(view().phase, 'local');
  assert.equal(route.gain, 0);
});

test('each new music scene starts locally, including closing after a break', async () => {
  const { controller, act, view, show, route } = await fixture();
  for (const scene of ['interval', 'after']) {
    await act('play');
    const old = view().revision;
    assert.equal(view().phase, 'live');
    show.scene = scene;
    show.sceneSinceMs++;
    controller.sync();
    assert.equal(view().phase, 'local');
    assert.equal(route.gain, 0);
    await assert.rejects(controller.action('play', null, old));
  }
});

test('signal loss restores local playback and a recovered signal cannot take it over', async () => {
  const { controller, act, view, route, sets } = await fixture();
  await act('play');
  assert.ok(Math.abs(route.gain - 0.75 * 10 ** (-12 / 20)) < 1e-6);
  route.signalAt = Date.now() - 1650;
  controller.tick();
  assert.equal(sets.level, -6);
  route.signalAt = Date.now();
  controller.tick();
  assert.equal(view().phase, 'local');
  assert.equal(route.gain, 0);
});

test('Mac setup cannot be invoked by any console, including the loopback browser', async () => {
  const { act, controller, view, route } = await fixture();
  for (const cmd of ['login','devices','prepare','disconnect','session','test','stop'])
    await assert.rejects(act(cmd,'desk'));
  controller.configure({ action: 'session', secret: 'example' });
  assert.equal(view().phase, 'local');
  assert.equal(route.gain, 0);
  assert.equal('devices' in view(), false);
  assert.equal(JSON.stringify(view()).includes('example'), false);
});

test('the Mac sound test is explicit, bounded and cancelled by the show', async () => {
  const { controller, route, view, show, act } = await fixture();
  const test = () => controller.configure({action: 'test', revision: view().revision});
  assert.equal(controller.status().canTest, true);
  test();
  await wait(270);
  assert.ok(route.gain > 0 && route.gain <= 0.15);
  assert.equal(view().testing, true);
  await assert.rejects(act('next'));
  controller.configure({action: 'stop', revision: view().revision});
  assert.equal(route.gain, 0);
  test();
  show.scene = 'intro';
  controller.sync();
  await wait(270);
  assert.equal(view().phase,'local');
  assert.equal(route.gain,0);
  for (const scene of ['play','interval','after']) {
    show.scene = scene;
    controller.sync();
    assert.throws(test);
  }
  show.pause = {sinceMs: 52};
  controller.sync();
  assert.throws(test);
});

test('the preview automatically returns to local after six seconds', async (t) => {
  const { controller, route, view } = await fixture();
  t.mock.timers.enable({apis: ['Date'], now: Date.now()});
  controller.configure({action: 'test', revision: view().revision});
  await wait(260);
  assert.equal(view().phase,'live');
  t.mock.timers.tick(6001);
  controller.tick();
  assert.equal(view().phase,'local');
  assert.equal(view().testing,false);
  assert.equal(route.gain,0);
});

const recording = (id: string) => ({ id, name: id, type: 'track', album: { name: 'Disc ' + id } });
const playback = (id: string) => ({ device: { id: 'desk' }, is_playing: true, item: recording(id),
  context: { uri: 'spotify:playlist:0123456789012345678901' } });
const upcoming = (current: string, ...tracks: string[]) =>
  ({currently_playing: recording(current), queue: tracks.map(recording)});

test('one Next response advances both titles together and discards a late queue from before the click', async () => {
  const { act, api, view } = await fixture();
  let release!: (v: ReturnType<typeof upcoming>) => void;
  const first = new Promise<ReturnType<typeof upcoming>>(resolve => { release = resolve; });
  let queueReads = 0;
  api.playlistName = async () => 'Festa';
  api.request = async (path: string): Promise<any> => path === '/queue' ?
    ++queueReads === 1 ? first : upcoming('B', 'C', 'D') : playback('A');
  await act('play');
  assert.equal(view().context, 'Llista · Festa');
  await act('next');
  release(upcoming('A', 'B', 'C'));
  await wait(1);
  assert.equal(view().track?.id,'B');
  assert.deepEqual(view().queue.map(t=>t.id),['C','D']);
  assert.equal(view().queue[0]?.album, 'Disc C');
});

test('stale skip acknowledgement is retried and an intentional repeat is preserved', async t => {
  const { act, api, view, controller } = await fixture();
  t.mock.timers.enable({apis:['Date'], now:Date.now()});
  let current = 'A';
  api.playlistName = async () => '';
  api.request = async (path: string): Promise<any> => path === '/queue' ?
    upcoming(current, 'B', 'D') : playback(current);
  await act('play');
  await act('next');
  assert.ok(view().changing);
  current = 'B';
  t.mock.timers.tick(310);
  controller.tick();
  await wait(1);
  assert.equal(view().track?.id,'B');
  assert.deepEqual(view().queue.map(t=>t.id),['B','D']);
  assert.equal(view().changing,false);
});

test('natural transitions do not pair a new title with the old queue', async t => {
  const { act, api, view, controller } = await fixture();
  t.mock.timers.enable({apis:['Date'], now:Date.now()});
  let current = 'A', queue = upcoming('A','B','C');
  api.playlistName = async () => '';
  api.request = async (path: string): Promise<any> => path === '/queue' ? queue : playback(current);
  await act('play');
  current='B';
  t.mock.timers.tick(5100);
  controller.tick();
  await wait(1);
  assert.equal(view().track?.id,'B');
  assert.deepEqual(view().queue.map(t=>t.id),['C']);
  queue = upcoming('B','C','D');
  t.mock.timers.tick(950);
  controller.tick();
  await wait(1);
  assert.deepEqual(view().queue.map(t=>t.id),['C','D']);
});
test('only the Mac imports and clears an invitation, with no change in playback', async () => {
  const { controller, act, view, route } = await fixture();
  const invite = (invitation: string) => controller.configure({action:'invite',invitation,revision:view().revision});
  await assert.rejects(act('jam','https://spotify.link/example'));
  assert.throws(() => invite('https://open.spotify.com/track/1'));
  invite('https://spotify.link/example');
  assert.ok(!('jam' in view()));
  assert.equal(controller.status().invitation,'https://spotify.link/example');
  invite('');
  assert.ok(!('jam' in view()));
  assert.equal(controller.status().invitation, undefined);
  assert.equal(route.gain,0);
});

async function remoteFixture() {
  const f = await fixture();
  const remote = { id: 'A', playing: true, device: 'desk', offline: false };
  f.api.playlistName = async () => '';
  f.api.request = async (path: string): Promise<any> => {
    f.api.commands.push(path);
    if (remote.offline) throw Error('offline');
    if (path === '/queue') return upcoming(remote.id, 'B', 'C');
    return { ...playback(remote.id), is_playing: remote.playing, device: { id: remote.device } };
  };
  await f.act('play');
  f.route.signalAt = Date.now();
  return { ...f, remote };
}
test('Spotify can resume the same track after either kind of confirmed pause, without sending Play', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const { controller, remote, receiver, act, view, route } = await remoteFixture();
  for (const source of ['console','spotify']) {
    if (source === 'console') {
      await act('pause');
      t.mock.timers.tick(1000);
      route.signalAt = Date.now();
      controller.tick();
      await wait(1);
      assert.equal(view().phase, 'paused', 'stale Playing cannot reverse a console pause');
    }
    remote.playing = false;
    t.mock.timers.tick(1050);
    controller.tick();
    await wait(1);
    assert.equal(view().phase, 'paused');
    assert.equal(route.gain, 0);
    remote.playing = true;
    t.mock.timers.tick(3800);
    controller.tick();
    await wait(1);
    assert.equal(view().phase, 'paused', 'the Web API alone is not audio');
    t.mock.timers.tick(450);
    route.signalAt = Date.now();
    controller.tick();
    await wait(1);
    assert.equal(view().phase, 'live');
    assert.ok(route.gain > 0);
  }
  assert.equal(receiver.sent.includes('play'), false);
});

test('different tracks, devices, loss of connection, local music, scene changes and Panic cancel a paused return', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  for (const cause of ['track','device','offline','timeout','local','round','panic']) {
    const { controller, remote, act, view, route, show } = await remoteFixture();
    remote.playing = false;
    t.mock.timers.tick(1050);
    controller.tick();
    await wait(1);
    assert.equal(view().phase, 'paused');
    if (cause === 'track') remote.id = 'B';
    if (cause === 'device') remote.device = 'phone';
    if (cause === 'offline') remote.offline = true;
    if (cause === 'timeout') t.mock.timers.tick(12000);
    if (cause === 'local') await act('local');
    if (cause === 'round') show.scene = 'play';
    if (cause === 'panic') controller.effect({ type: 'stopAll', fadeSec: 0 });
    remote.playing = true;
    for (let attempt=0; attempt<2; attempt++) {
      t.mock.timers.tick(1000);
      route.signalAt = Date.now();
      controller.tick();
      await wait(1);
      assert.equal(route.gain, 0, cause);
      assert.notEqual(view().phase, 'live', cause);
      remote.id = 'A';
      remote.device = 'desk';
      remote.offline = false;
    }
  }
});

test('preparation eligibility follows the show and output and never starts playback', async () => {
  const { controller, show, api, route, view } = await fixture();
  controller.configure({ action: 'disconnect', revision: view().revision });
  api.connected = true;
  show.scene = 'play';
  show.bed = 'intro';
  controller.sync();
  assert.equal(controller.status().canPrepare, false);
  show.scene = 'before';
  show.bed = 'interval';
  controller.sync();
  assert.equal(controller.status().canPrepare, true);
  show.throwSong = { playing: true };
  assert.equal(controller.status().canPrepare, false);
  show.throwSong = null;
  controller.configure({ action: 'prepare', device: 'connect', revision: view().revision });
  assert.equal(controller.status().canPrepare, false);
  assert.equal(view().phase, 'local');
  assert.equal(route.gain, 0);
  assert.deepEqual(api.commands, []);
});

class TestConnect extends ConnectRoute {
  sent: string[] = [];
  opened = 0;
  slow = false;
  fail: (message: string, manual?: boolean) => void = () => {};
  override open(_binary: string, _output: string, failed: (message: string, manual?: boolean) => void) {
    this.device = this.slow ? '' : 'sdk';
    this.opened++;
    this.fail = (message, manual) => { this.close(); failed(message, manual); };
  }
  override async command(action: string) { this.sent.push(action); }
}
const event = (id: string, ...next: string[]): ReceiverState => ({
  paused: false, position: 0, context: null, item: recording(id), next: next.map(recording),
});

test('the receiver cannot go live from Connect, another device or a round', async () => {
  const { receiver, act, view, route, show, controller } = await fixture(true);
  route.open();
  receiver.onState?.(event('A','B'));
  assert.equal(view().phase, 'local');
  assert.equal(route.gain, 0);
  await act('play');
  assert.match(view().problem, /Quina Musical/);
  assert.deepEqual(receiver.sent, []);
  show.scene = 'play';
  show.bed = 'intro';
  controller.sync();
  receiver.onState?.(event('B','C'));
  await assert.rejects(act('play'));
  assert.equal(route.gain, 0);
  assert.equal(view().phase, 'local');
});

test('SDK notifications update both slots before stale Web API reads and stay silent after Panic', async () => {
  const { receiver, act, view, route, controller, api } = await fixture(true);
  route.open();
  api.request = async (path): Promise<any> => path === '/queue' ? upcoming('A','B') : {
    device: { id: 'sdk' }, is_playing: true, item: recording('A')
  };
  await act('play');
  assert.equal(view().phase, 'live');
  const next = act('next');
  receiver.onState?.(event('B','C','D'));
  await next;
  assert.equal(view().track?.id, 'B');
  assert.deepEqual(view().queue.map(t => t.id), ['C','D']);
  assert.equal(view().changing, false);
  assert.deepEqual(receiver.sent, ['next']);
  controller.effect({ type: 'stopAll', fadeSec: 0 });
  receiver.onState?.(event('C','D'));
  assert.equal(view().phase, 'local');
  assert.equal(route.gain, 0);
  assert.deepEqual(receiver.sent, ['next','pause']);
});

test('Connect resumes a paused selection once and keeps local music until audio and delayed reads agree', async () => {
  const { receiver, act, view, route, api, sets } = await fixture(true);
  route.open();
  route.signalAt = 0;
  let reads = 0;
  api.request = async (path): Promise<any> => {
    if (path === '/queue') return upcoming('A','B');
    reads++;
    if (reads === 3) return null;
    return { device: { id: 'sdk' }, is_playing: reads >= 4, item: recording('A') };
  };
  receiver.command = async action => {
    receiver.sent.push(action);
    receiver.onState?.(event('A','B'));
    route.signalAt = Date.now() + 1;
  };
  const change = act('play');
  await wait(320);
  assert.equal(view().phase, 'starting');
  assert.equal(route.gain, 0);
  assert.equal(sets.level, 0);
  await change;
  assert.equal(view().phase, 'live');
  assert.ok(route.gain > 0);
  assert.equal(sets.level, -100);
  assert.equal(view().problem, '');
  assert.deepEqual(receiver.sent, ['play']);
});
test('a stale playing read with a silent or just-paused receiver still checks the SDK', async () => {
  for (const paused of [true, false]) {
    const { receiver, act, view, route, api } = await fixture(true);
    route.open();
    if (paused) receiver.onState?.({ ...event('A'), paused: true });
    else route.signalAt = 0;
    api.id = 'sdk';
    receiver.command = async action => { receiver.sent.push(action); route.signalAt = Date.now() + 1; };
    await act('play');
    assert.equal(view().phase, 'live');
    assert.deepEqual(receiver.sent, ['play']);
  }
});
test('cancelling while Spotify is catching up cannot open the mixer or retry Play', async () => {
  for (const cause of ['local','panic','intro','device']) {
    const { receiver, act, view, route, api, controller, show } = await fixture(true);
    route.open();
    let device = 'sdk', playing = false;
    api.request = async () => ({ device: { id: device }, is_playing: playing, item: recording('A') });
    const starting = act('play');
    await wait(250);
    assert.equal(view().phase, 'starting');
    if (cause === 'local') await act('local');
    if (cause === 'panic') controller.effect({ type: 'stopAll', fadeSec: 0 });
    if (cause === 'intro') { show.scene = 'intro'; controller.sync(); }
    if (cause === 'device') device = 'phone';
    playing = true;
    await starting;
    assert.equal(route.gain, 0);
    assert.equal(view().phase, 'local');
    assert.equal(receiver.sent.filter(action => action === 'play').length, 1);
    if (cause === 'device') assert.match(view().problem, /Quina Musical/);
    else assert.equal(view().problem, '');
  }
});
test('empty context, muted device and restricted device have actionable errors and send no commands', async () => {
  const { receiver, act, view, route, api } = await fixture(true);
  route.open();
  for (const [state, expected] of [
    [{device: {id:'sdk'}, is_playing:false}, /cançó/],
    [{device: {id:'sdk', volume_percent:0}, is_playing:true}, /volum/],
    [{device: {id:'sdk', is_restricted:true}, is_playing:true}, /controlar/],
  ] as const) {
    api.request = async () => state;
    await act('play');
    assert.match(view().problem, expected);
    assert.equal(route.gain, 0);
    assert.equal(view().phase, 'local');
  }
  assert.deepEqual(receiver.sent, []);
});

test('Previous preserves both following rows through partial SDK windows and stale reads', async () => {
  const { receiver, act, api, view } = await fixture();
  api.request = async (path): Promise<any> => path === '/queue' ? upcoming('B','C','D') : playback('B');
  api.playlistName = async () => '';
  await act('play');
  const back = act('previous');
  receiver.onState?.(event('A'));
  assert.deepEqual(view().queue.map(t => t.id), ['B','C','D']);
  receiver.onState?.(event('A','B'));
  await back;
  assert.deepEqual(view().queue.map(t => t.id), ['B','C','D']);
  receiver.onState?.(event('B','C','D'));
  receiver.onState?.(event('A','B'));
  assert.deepEqual(view().queue.map(t => t.id), ['B','C','D']);
});

test('Previous keeps a truncated API acknowledgement stable for just one refresh', async t => {
  const { act, api, view, controller } = await fixture();
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  let queue = upcoming('B','C','D');
  api.request = async (path): Promise<any> => path === '/queue' ? queue : playback('B');
  api.playlistName = async () => '';
  await act('play');
  queue = upcoming('A','B');
  await act('previous');
  assert.deepEqual(view().queue.map(t => t.id), ['B','C','D']);
  t.mock.timers.tick(600);
  controller.tick();
  await wait(1);
  assert.deepEqual(view().queue.map(t => t.id), ['B']);
});

test('selecting Spotify over Background music mutes the correct player and uses the normal scene gain', async () => {
  for (const scene of ['before', 'interval', 'after']) {
    const { show, controller, core, act, route } = await fixture();
    show.scene = scene;
    show.bedSet = scene === 'after' ? 'end' : 'breaks';
    controller.sync();
    await act('play');
    const regular = route.gain;
    await act('local');
    const quiet = { level: 0, setVolume(value: number) { this.level = value; } };
    core.sets.pausa = quiet as unknown as EngineCore['sets']['pausa'];
    show.bedSet = 'pausa';
    show.setLevelDb = (set = show.bedSet) => set === 'pausa' ? -20 : -6;
    controller.sync();
    await act('play');
    assert.equal(route.gain, regular);
    assert.equal(quiet.level, -100);
    await act('local');
    assert.equal(quiet.level, -20);
  }
});

test('an idle or displaced receiver does not publish playback from another account device', async t => {
  const local = await fixture();
  await local.act('queue');
  assert.deepEqual(local.api.commands, []);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const { controller, remote, act, view } = await remoteFixture();
  await act('pause');
  remote.device = 'other-device';
  remote.id = 'private-song';
  t.mock.timers.tick(4100);
  await act('queue');
  assert.equal(view().phase, 'local');
  assert.equal(view().track, null);
  assert.deepEqual(view().queue, []);
  assert.equal(view().context, '');
  controller.shutdown();
});

test('Local can cancel its pending Play but cannot interrupt a later Mac test or a different scene', async () => {
  const { controller, view, act } = await fixture();
  const start = view().revision;
  const playing = act('play');
  await controller.action('local', undefined, start);
  await playing;
  assert.equal(view().phase, 'local');
  await assert.rejects(controller.action('local', undefined, start));
  const revision = view().revision;
  controller.configure({ action: 'test', revision });
  await assert.rejects(controller.action('local', undefined, revision));
  assert.equal(view().testing, true);
  assert.equal(view().track, null);
  controller.shutdown();
});

test('a Pause owns Spotify eligibility even over silence, and silencing the player stops Spotify', async () => {
  const { show, controller, view, act, receiver, route } = await fixture();
  Object.assign(show, { silenceAsked: true });
  controller.sync();
  assert.equal(view().eligible, false);
  const pause = { sinceMs: 42, music: 'pausa' };
  show.pause = pause;
  controller.sync();
  assert.equal(view().eligible, true);
  await act('play');
  assert.equal(view().phase, 'live');
  pause.music = 'silent';
  controller.effect({ type: 'pausaMusic', on: false, set: 'pausa', at: 0, fadeSec: 0.3, levelDb: 0 });
  assert.equal(route.gain, 0);
  assert.equal(view().phase, 'local');
  await new Promise(resolve => setTimeout(resolve, 550));
  assert.ok(receiver.sent.includes('pause'));
  assert.equal(view().eligible, true);
  show.pause = null;
  controller.sync();
  assert.equal(view().eligible, false);
});

test('a silent show Pause has no local player to trim when Spotify pauses', async () => {
  const { show, controller, sets, act } = await fixture();
  const pause = { sinceMs: 42, music: 'silent' };
  show.pause = pause;
  const filler = {
    playing: false,
    start() { this.playing = true; },
    stop() { this.playing = false; },
  };
  Object.assign(controller, { fallback: filler });
  controller.sync();
  await act('play');
  await act('pause');
  assert.equal(sets.level, 0);
  assert.equal(filler.playing, true);
  await act('local');
  assert.equal(filler.playing, false);
});

// A receiver that was ready, with «Prepara el so en engegar el show» on. The clock only moves through `after`.
async function readyFixture(t: test.TestContext, automatic = true) {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const f = await fixture(true);
  f.controller.configure({ action: 'session', secret: 'example', automatic });
  const network = { away: false, reads: 0 };
  f.api.request = async () => {
    network.reads++;
    if (network.away) throw Error('fetch failed');
    return { device: { id: 'sdk' }, is_playing: true, item: recording('A') };
  };
  f.controller.tick();
  const after = async (seconds: number) => {
    t.mock.timers.tick(seconds * 1000);
    f.controller.tick();
    await wait(1);
    f.controller.tick();
  };
  return { ...f, network, after };
}

test('a lost receiver is prepared again by itself, and only a presenter brings Spotify back', async t => {
  const { controller, receiver, act, view, route, sets, after } = await readyFixture(t);
  await act('play');
  assert.equal(view().phase, 'live');
  receiver.fail('S’ha desconnectat el receptor. Torna’l a activar.');
  assert.equal(view().phase, 'local');
  assert.equal(route.gain, 0);
  assert.equal(sets.level, -6);
  const lost = view().problem;
  assert.equal(lost, SPOTIFY_RECOVERING);
  assert.equal(controller.status().problem, lost);
  assert.equal(controller.status().canPrepare, true, 'the Mac can still do it by hand');
  await after(4.9);
  assert.equal(receiver.opened, 1);
  receiver.slow = true;
  await after(0.2);
  assert.equal(receiver.opened, 2);
  assert.equal(controller.status().preparing, true);
  assert.equal(view().problem, lost, 'one text for the whole recovery');
  receiver.device = 'new';
  route.signalAt = Date.now();
  receiver.onState?.(event(''));
  controller.tick();
  assert.equal(view().ready, true);
  assert.equal(view().phase, 'local');
  assert.equal(route.gain, 0);
  assert.equal(sets.level, -6);
  assert.equal(view().problem, '', 'being ready is not a problem');
  await after(30);
  assert.equal(view().phase, 'local');
  // Spotify still has the old device: the presenter hears what to do on choosing Spotify.
  await act('play');
  assert.equal(view().problem, 'A Spotify, tria «Quina Musical» a Dispositius.');
  assert.equal(view().phase, 'local');
  assert.equal(route.gain, 0);
  assert.deepEqual(receiver.sent.filter(action => action !== 'pause'), []);
  assert.equal(receiver.opened, 2);
});

test('recovery waits longer after each failure and never opens Chrome while the network is away', async t => {
  const { receiver, network, view, after } = await readyFixture(t);
  network.away = true;
  receiver.fail('not_ready');
  const lost = view().problem;
  for (const [i, seconds] of [5, 15, 30, 60, 60, 60].entries()) {
    await after(seconds - 0.5);
    assert.equal(network.reads, i, `too early after ${i} failures`);
    await after(0.6);
    assert.equal(network.reads, i + 1);
    assert.equal(view().problem, lost);
  }
  assert.equal(receiver.opened, 1);
  network.away = false;
  await after(61);
  assert.equal(receiver.opened, 2);
  // It comes and goes: ready again, but not for long enough to start over.
  await after(10);
  receiver.fail('not_ready');
  await after(59);
  assert.equal(receiver.opened, 2);
  await after(1.1);
  assert.equal(receiver.opened, 3);
  await after(61);
  receiver.fail('not_ready');
  await after(5.1);
  assert.equal(receiver.opened, 4);
});

test('what needs a person stays manual, with its message', async t => {
  const causes: Record<string, (f: Awaited<ReturnType<typeof readyFixture>>) => RegExp | string> = {
    'automatic preparation off': f => { f.receiver.fail('Torna’l a activar.'); return /Torna’l a activar/; },
    'account, permission or Chrome': f => { f.receiver.fail('Cal un compte Spotify Premium.', true); return /Premium/; },
    'refused while recovering': f => {
      f.receiver.fail('not_ready');
      Object.assign(f.receiver, { device: '' });
      f.controller.configure({ action: 'prepare', device: 'connect', revision: f.view().revision });
      f.receiver.fail('Cal permetre l’àudio del sistema al Mac.', true);
      return /permetre/;
    },
    'another output': f => { f.output.label = 'other'; f.controller.tick(); return /sortida/; },
    'another output while waiting': f => { f.receiver.fail('not_ready'); f.output.label = null; f.controller.tick(); return /sortida/; },
    'never ready': f => {
      f.controller.configure({ action: 'disconnect', revision: f.view().revision });
      f.controller.configure({ action: 'session', secret: 'other', automatic: true });
      f.controller.configure({ action: 'prepare', device: 'connect', revision: f.view().revision });
      f.receiver.fail('No es pot connectar.');
      return /No es pot connectar/;
    },
    disconnect: f => {
      f.receiver.fail('not_ready');
      f.controller.configure({ action: 'disconnect', revision: f.view().revision });
      f.controller.configure({ action: 'session', secret: 'other', automatic: true });
      return '';
    },
    'the end of the show': f => { f.receiver.fail('not_ready'); f.controller.shutdown(); return ''; },
  };
  for (const [name, cause] of Object.entries(causes)) {
    const f = await readyFixture(t, name !== 'automatic preparation off');
    const expected = cause(f);
    const { opened } = f.receiver;
    for (const seconds of [6, 16, 31, 61]) await f.after(seconds);
    assert.equal(f.receiver.opened, opened, name);
    assert.equal(f.network.reads, 0, name);
    if (typeof expected === 'string') assert.equal(f.view().problem, expected, name);
    else assert.match(f.view().problem, expected, name);
    t.mock.timers.reset();
  }
});

test('recovery waits for a scene where the receiver may be prepared', async t => {
  for (const place of ['pause', 'interval']) {
    const { show, controller, receiver, network, after } = await readyFixture(t);
    show.scene = 'play';
    show.bed = 'intro';
    controller.sync();
    receiver.fail('not_ready');
    for (const seconds of [6, 60, 300]) await after(seconds);
    assert.equal(receiver.opened, 1);
    assert.equal(network.reads, 0);
    if (place === 'pause') show.pause = { sinceMs: 10 };
    else {
      Object.assign(show, { scene: 'interval', bed: 'interval', throwSong: { playing: true } });
      await after(1);
      assert.equal(receiver.opened, 1, 'not over a song throw');
      show.throwSong = null;
    }
    await after(1);
    assert.equal(receiver.opened, 2, place);
    t.mock.timers.reset();
  }
});

test('switching automatic preparation off stops a recovery, and an expired session waits for the next one', async t => {
  const { api, controller, receiver, network, view, after } = await readyFixture(t);
  receiver.fail('not_ready');
  controller.configure({ action: 'session', secret: 'example', automatic: false });
  assert.equal(view().problem, '', 'the console falls back to «Activa el receptor»');
  await after(100);
  assert.equal(network.reads, 0);
  controller.configure({ action: 'session', secret: 'example', automatic: true });
  const read = api.request;
  api.request = async () => {
    network.reads++;
    api.disconnect();
    api.problem = 'Torna a connectar Spotify al Mac.';
    throw Error('Revisa Spotify al Mac.');
  };
  await after(1);
  api.request = read;
  for (const seconds of [16, 60, 60]) await after(seconds);
  assert.equal(network.reads, 1);
  assert.match(view().problem, /Torna a connectar Spotify/);
  controller.configure({ action: 'session', secret: 'renewed', automatic: true });
  await after(1);
  assert.equal(receiver.opened, 2);
});

test('the audio helper says which failures need a person', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'quina-route-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [line, manual] of [['manual Cal permetre l’àudio del sistema al Mac.', true], ['error Ha canviat el procés.', false]] as const) {
    const helper = join(dir, 'helper');
    writeFileSync(helper, `#!/bin/sh\necho '${line}'\nread done\n`, { mode: 0o755 });
    const failure = await new Promise(resolve => new Route().open(helper, 'desk', (...args) => resolve(args), 1));
    assert.deepEqual(failure, [line.slice(line.indexOf(' ') + 1), manual]);
  }
});

test('only a receiver whose show is gone counts as left over, never the person’s own Chrome', () => {
  const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome --headless=new --enable-audio-output';
  const list = [
    `  501     1 ${chrome} --user-data-dir=/tmp/T/quina-connect-Ab12Cd --autoplay-policy=x http://127.0.0.1:1/#k`,
    `  502   400 ${chrome} --user-data-dir=/tmp/T/quina-connect-InUse1 http://127.0.0.1:2/#k`,
    `  503     1 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome`,
    `  504     1 ${chrome} --user-data-dir=/tmp/T/quina-connect-Ab12Cd/other`,
    `  505     1 ${chrome} --user-data-dir=/elsewhere/quina-connect-Ab12Cd`,
    `  506     1 vim /tmp/T/quina-connect-Ab12Cd`,
    `  507     1 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome --user-data-dir=/tmp/T/quina-connect-Person`,
    `  508     1 ${chrome} --user-data-dir=/Users/me/quina-connect-Person`,
    `  509     1 ${chrome} --user-data-dir=/tmp/T/quina-connect-something-else`,
    `  510     1 sh -c ${chrome} --user-data-dir=/tmp/T/quina-connect-Ab12Cd`,
  ].join('\n');
  assert.deepEqual(leftovers(list, '/tmp/T/quina-connect-'), [{ pid: 501, profile: '/tmp/T/quina-connect-Ab12Cd' }]);
});
