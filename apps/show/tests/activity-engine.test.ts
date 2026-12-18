// The engine's and the relay's activity rows (runtime/activity.ts, relay/activity.ts; tools/activity/README.md): a
// tap's landing and an auto-advance's, a refused command, a transition planned and cancelled, Aguanta and Parlem, a
// volume drag as one row, nothing for a resumed Game's replay, and who connected to the relay. Fake clock, real
// analysis data (support/harness.ts), the rows checked as a reader takes them.
import { dataTest } from './support/data.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkActivityRow, makeCommand, newReqId, replayJournal, type CommandArgs, type CommandName, type CommandVia, type JournalEntry } from '@quina/protocol';
import { ActivityRecorder, VOLUME_SETTLE_MS, senderLabel } from '../engine/src/runtime/activity.ts';
import { RelayActivity } from '../relay/activity.ts';
import { ActivityLog } from '../night/activity-log.ts';
import type { Effect } from '../engine/src/show/show.ts';
import { allCards, setup, type SetupOptions } from './support/harness.ts';
import { nightPlan2026 } from './support/night-run.ts';

type Row = { kind: string } & Record<string, unknown>;

/** A show whose every run goes through a recorder, as engine.ts wires it; its rows kept in memory. */
function recorded(options: SetupOptions = {}, resumed: { from: string; round: number; position: number } | null = null) {
  const h = setup(options);
  const rows: Row[] = [];
  let mono = 0;
  const timers: { fn: () => void; at: number }[] = [];
  const recorder = new ActivityRecorder(
    { write: (fields) => void rows.push(fields) },
    {
      mono: () => mono,
      audible: () => h.clock.t,
      setTimer: (fn, ms) => {
        const timer = { fn, at: mono + ms };
        timers.push(timer);
        return timer;
      },
      clearTimer: (timer) => void timers.splice(timers.indexOf(timer as never), 1),
    },
  );
  const journal: JournalEntry[] = h.log.flatMap((e) => (e.type === 'journal' ? [e.entry] : []));
  const run = (effects: Effect[]) => {
    for (const e of effects) if (e.type === 'journal') journal.push(e.entry);
    recorder.effects(effects);
  };
  recorder.begin(h.show, resumed);
  /** A command as a console sends it through the relay: `from` its clientId, its reqId with how it was given. */
  const send = <C extends CommandName>(cmd: C, { from = 'tablet-k3x9', via }: { from?: string | null; via?: CommandVia } = {}, ...args: CommandArgs<C>) => {
    const message: Record<string, unknown> = { ...makeCommand(cmd, ...args), reqId: newReqId(senderLabel(from) ?? 'r', via) };
    if (from) message.from = from;
    recorder.command(message, () => run(h.show.command(message)));
    return message.reqId as string;
  };
  /** The 25 ms loop (each tick's run through the recorder) until `done`, the recorder's clock moving with it. */
  const until = (done: () => boolean, maxSec = 180) => {
    for (let n = 0; n < maxSec / 0.025 && !done(); n++) {
      h.clock.t += 0.025;
      mono += 25;
      for (const timer of timers.filter((t) => t.at <= mono)) {
        timers.splice(timers.indexOf(timer), 1);
        timer.fn();
      }
      run(h.show.tick());
    }
    assert.ok(done(), 'condition never met');
  };
  const of = (kind: string) => rows.filter((r) => r.kind === kind);
  return { h, rows, of, send, until, journal, recorder, tick: (ms: number) => until(((end) => () => mono >= end)(mono + ms)) };
}

dataTest('a tap lands a song as `command` with its via and sender; the auto-advance lands the next as `auto`', () => {
  const r = recorded({ settings: { autoAdvance: true } });
  r.send('unlock', { from: null });
  const reqId = r.send('next', { via: 'tap' });
  r.until(() => r.h.show.position === 0 && r.h.show.status === 'playing');
  const handled = r.of('command.handled').find((row) => row.cmd === 'next')!;
  assert.equal(handled.outcome, 'applied');
  assert.deepEqual([handled.reqId, handled.via, handled.client, handled.through, handled.from], [reqId, 'tap', 'tablet', 'relay', 'tablet-k3x9']);
  assert.equal(handled.journalSeqs instanceof Array, true);
  const [planned] = r.of('transition.planned');
  assert.deepEqual([planned.trigger, planned.via, planned.reqId, typeof planned.recipe, typeof planned.landsInS], ['command', 'tap', reqId, 'string', 'number']);
  const [first] = r.of('song.landed');
  assert.deepEqual([first.trigger, first.via, first.client, first.position, first.songId], ['command', 'tap', 'tablet', 0, r.h.show.queue[0]]);
  assert.equal(first.msSincePrevLanding, null, 'the round\'s first landing');
  assert.equal(typeof first.autoDueInMs, 'object', 'no auto-advance was due before the first song');
  assert.equal(first.planId, planned.id);

  r.until(() => r.h.show.position === 1 && r.h.show.status === 'playing');
  const second = r.of('song.landed')[1];
  assert.deepEqual([second.trigger, second.autoReason, second.via, second.reqId], ['auto', 'timer', null, null]);
  assert.ok(typeof second.autoDueInMs === 'number' && Math.abs(second.autoDueInMs) <= 50, `pressed when due (${String(second.autoDueInMs)} ms)`);
  assert.ok(typeof second.msSincePrevLanding === 'number' && second.msSincePrevLanding > 0);
  assert.equal(r.of('transition.planned')[1].trigger, 'auto');
  // Every engine row carries the Game, its journal's seq and the show's place.
  for (const row of r.rows) {
    assert.equal(row.gameId, r.h.show.gameId);
    assert.equal(typeof row.journalSeq, 'number');
    assert.equal(typeof (row.ctx as { scene: string }).scene, 'string', row.kind);
  }
  assert.equal((second.ctx as { songsCounted: number }).songsCounted, 2);
});

dataTest('a press before the auto-advance is due says how early; a refused command says why', () => {
  const r = recorded({ settings: { autoAdvance: true } });
  r.send('unlock', { from: null });
  r.send('next', { via: 'key' });
  r.until(() => r.h.show.status === 'transition');
  const busy = r.send('next', { via: 'tap', from: 'Comandament-mac' });
  const refused = r.of('command.handled').find((row) => row.reqId === busy)!;
  assert.deepEqual([refused.outcome, refused.reason, refused.client], ['refused', 'busy', 'Comandament']);
  r.until(() => r.h.show.position === 0 && r.h.show.status === 'playing');
  r.tick(2000);
  assert.ok(r.h.show.timers.autoAt != null);
  r.send('next', { via: 'tap' });
  r.until(() => r.h.show.position === 1 && r.h.show.status === 'playing');
  const landed = r.of('song.landed')[1];
  assert.equal(landed.trigger, 'command');
  assert.ok(typeof landed.autoDueInMs === 'number' && landed.autoDueInMs > 1000, `the auto-advance was still ${String(landed.autoDueInMs)} ms away`);
});

dataTest('Aguanta and Parlem are state changes with how long they lasted; Back cancels a Spin', () => {
  const r = recorded({ settings: { autoAdvance: false } });
  r.send('unlock', { from: null });
  r.send('next', { via: 'tap' });
  r.until(() => r.h.show.position === 0 && r.h.show.status === 'playing');
  r.send('hold', { via: 'wii' }, { on: true, duck: false });
  r.tick(3000);
  r.send('hold', { via: 'wii' }, { on: false });
  const held = r.of('state.changed').filter((row) => row.field === 'held');
  assert.deepEqual(held.map((row) => [row.from, row.to]), [[null, 'aguanta'], ['aguanta', null]]);
  assert.equal(held[0].reason, 'hold');
  assert.ok(typeof held[1].msInPrevious === 'number' && held[1].msInPrevious >= 3000);
  r.send('hold', { via: 'tap' }, { on: true });
  assert.equal(r.of('state.changed').at(-1)?.to, 'parlem');
  r.send('hold', { via: 'tap' }, { on: false });

  const back = r.send('next', { via: 'tap' });
  assert.equal(r.h.show.status, 'transition');
  const cancel = r.send('back', { via: 'tap' });
  const [cancelled] = r.of('transition.cancelled');
  assert.deepEqual([cancelled.why, cancelled.reqId, cancelled.via], ['back', cancel, 'tap']);
  assert.notEqual(back, cancel);
  assert.equal(r.of('song.landed').length, 1, 'the cancelled Spin never lands');
  // The scene and status moves are rows too.
  assert.ok(r.of('state.changed').some((row) => row.field === 'status' && row.from === 'transition'));
});

dataTest("the night's forecast: a sample at each landing and scene change, else once a minute; Auto's steer as it moves; the presenters' Pace and auto-advance switches with how long they lasted", () => {
  const r = recorded({ cards: allCards, cardsInPlay: '1-300, 500-700', shuffled: false, settings: { autoAdvance: true } });
  r.h.show.setPlan(nightPlan2026(r.h.env.nowMs() - 20 * 60_000)); // twenty minutes late
  r.send('unlock', { from: null });
  r.send('roundIntro', {}, { number: 1, kind: 'normal' });
  r.send('newRound', {}, { number: 1, kind: 'normal' });
  r.until(() => r.h.show.scene === 'play');
  r.send('next', { via: 'tap' });
  r.until(() => r.h.show.position === 3 && r.h.show.status === 'playing', 300);
  const samples = r.of('schedule.sampled');
  assert.ok(samples.filter((row) => row.reason === 'landing').length >= 4, 'one at each landing');
  assert.ok(samples.some((row) => row.reason === 'scene'), 'and at each scene change');
  const last = samples.at(-1)!;
  const night = last.night as { targetEndMs: number; steeredEndMs: number; public: { rounds: unknown[]; endMs: number }; steer: { paceFactor: number } };
  assert.equal(night.targetEndMs, r.h.show.nightTargetMs());
  assert.equal(night.public.rounds.length, 11, 'the rounds to come');
  assert.deepEqual([typeof last.learned, typeof last.gameEndMs, typeof last.roundDriftSec, last.phase, last.position, last.paceAuto], ['object', 'number', 'number', r.h.show.phaseName(), 3, true]);
  // Late: Auto speeds the normal songs up.
  const steered = r.of('schedule.steered');
  assert.ok(steered.length >= 1 && (steered.at(-1)!.paceFactor as number) < 1, JSON.stringify(steered));
  // Nothing landing: one sample a minute (here Aguanta, held for 3 minutes).
  r.send('hold', { via: 'wii' }, { on: true, duck: false });
  const before = r.of('schedule.sampled').length;
  r.tick(180_000);
  const timed = r.of('schedule.sampled').slice(before);
  assert.ok(timed.length >= 2 && timed.length <= 4 && timed.every((row) => row.reason === 'timer'), timed.map((row) => row.reason).join());
  r.send('hold', { via: 'wii' }, { on: false });
  // A Pace by hand and the auto-advance off: state changes with how long the one before lasted; no steer then.
  r.send('setPace', { via: 'tap' }, { pace: 18 });
  r.send('setGame', { via: 'tap' }, { autoAdvance: false });
  r.tick(5000);
  r.send('setGame', { via: 'tap' }, { autoAdvance: true });
  const fields = r.of('state.changed').filter((row) => row.field === 'paceAuto' || row.field === 'autoAdvance');
  assert.deepEqual(fields.map((row) => [row.field, row.from, row.to]), [['paceAuto', true, false], ['autoAdvance', true, false], ['autoAdvance', false, true]]);
  assert.ok((fields[2].msInPrevious as number) >= 5000);
  assert.equal(r.of('schedule.steered').at(-1)?.paceFactor, null, 'by hand: Auto no longer steers');
});

dataTest("a volume drag is one row with its last value; a pad's keep-alive and the shakes of a held effect write none", () => {
  const r = recorded({ settings: { autoAdvance: false } });
  r.send('unlock', { from: null });
  for (const percent of [50, 55, 60, 64]) r.send('setVolume', { via: 'tap' }, { key: 'songs', percent });
  assert.equal(r.of('command.handled').filter((row) => row.cmd === 'setVolume').length, 0, 'nothing while it moves');
  r.tick(VOLUME_SETTLE_MS + 100);
  const volume = r.of('command.handled').filter((row) => row.cmd === 'setVolume');
  assert.equal(volume.length, 1);
  assert.deepEqual([(volume[0].fields as { percent: number }).percent, volume[0].steps], [64, 4]);
  r.send('padHold', { via: 'wii' }, { effect: 'drumroll', on: true });
  for (const intensity of [0.2, 0.5, 0.9]) r.send('padHold', { via: 'wii' }, { effect: 'drumroll', on: true, intensity });
  r.send('padHold', { via: 'wii' }, { effect: 'drumroll', on: false });
  const pads = r.of('command.handled').filter((row) => row.cmd === 'padHold');
  assert.deepEqual(pads.map((row) => [(row.fields as { on: boolean }).on, row.updates ?? null]), [[true, null], [false, 3]]);
  assert.ok(r.of('sound.played').some((row) => row.sound === 'padHold' && row.by === 'command'));
  const before = r.rows.length;
  r.send('getState', { via: 'tap' });
  assert.equal(r.rows.length, before, 'reads write no row');
});

dataTest('no winner names: a winner note keeps them out', () => {
  const r = recorded({ settings: { autoAdvance: false } });
  r.send('unlock', { from: null });
  r.send('winnerInfo', { via: 'tap' }, { claimId: 'cl-1', name: 'Julia', notes: 'table 4' });
  const row = r.of('command.handled').at(-1)!;
  assert.doesNotMatch(JSON.stringify(row), /Julia|table 4/);
});

dataTest("a resumed Game's replay writes no command or landing rows: one engine.resumed", () => {
  const first = recorded({ settings: { autoAdvance: false } });
  first.send('unlock', { from: null });
  for (let i = 0; i < 3; i++) {
    first.send('next', { via: 'tap' });
    first.until(() => first.h.show.position === i && first.h.show.status === 'playing');
  }
  const record = replayJournal(first.journal);
  assert.equal(record.round?.position, 2);
  const again = recorded({ restore: record, settings: { autoAdvance: false } }, { from: 'local', round: record.round!.number, position: record.round!.position });
  assert.deepEqual(again.rows.map((row) => row.kind), ['engine.resumed']);
  assert.deepEqual([again.rows[0].gameId, again.rows[0].resumedSeq, again.rows[0].position], [first.h.show.gameId, record.seq, 2]);
  again.send('unlock', { from: null });
  assert.equal(again.of('song.landed').length, 0);
});

dataTest('the rows pass the reader\'s check, written by the laptop\'s writer', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-engine-'));
  const log = new ActivityLog({ home, src: 'engine', log: () => {} });
  const r = recorded({ settings: { autoAdvance: false } });
  r.send('unlock', { from: null });
  r.send('next', { via: 'tap' });
  r.until(() => r.h.show.position === 0 && r.h.show.status === 'playing');
  for (const row of r.rows) assert.ok(log.write(row) !== null, row.kind);
  const lines = fs.readFileSync(log.file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(lines.length > 4);
  for (const line of lines) assert.equal(checkActivityRow(line).ok, true, line.kind);
  fs.rmSync(home, { recursive: true });
});

test("engine.health: a change of its states is a row, and a sample once a minute", () => {
  const rows: Row[] = [];
  let mono = 0;
  // The health rows only (the forecast's minute sample comes with them: tests/night.test.ts).
  const recorder = new ActivityRecorder({ write: (fields) => void (String(fields.kind).startsWith('health.') && rows.push(fields)) }, { mono: () => mono });
  const show = {
    gameId: 'g-1', journalSeq: 7, audioStall: null, scene: 'play', status: 'playing', roundInJournal: true, round: { number: 1, kind: 'normal' }, position: 3, game: { pace: 30, paceLocked: true, autoAdvance: true, phaseOverride: null }, hold: null, pause: null, suspense: null, sceneTalk: false, checkParlem: false, musicAlert: null, timers: { autoAt: null }, pending: null,
    schedule: () => ({ roundEndMs: 0, gameEndMs: 0, roundDriftSec: 0, gameDriftSec: null, night: null }), steering: () => false, steer: 0, nudge: 1, steeredBreak: null, phaseName: () => 'early', nightTargetMs: () => null,
  };
  recorder.begin(show as never, null);
  const health = (extra: Record<string, unknown> = {}) => ({ v: 1, type: 'engine.health', atMs: 1, contextState: 'running', decodedMB: 400, rssMB: 600, memoryOver: false, pagedOut: false, output: { sink: 'default', lost: false, underrunEvents: 0 }, ...extra });
  recorder.health(health());
  assert.deepEqual(rows.map((r) => r.kind), ['health.sampled']);
  for (let i = 0; i < 5; i++) {
    mono += 5000;
    recorder.health(health());
  }
  assert.equal(rows.length, 1, 'nothing changed, no minute yet');
  mono += 5000;
  recorder.health(health({ output: { sink: 'default', lost: false, underrunEvents: 2 } }));
  assert.deepEqual(rows.at(-1)?.changed, ['underrunEvents']);
  assert.deepEqual(rows.at(-1)?.was, { underrunEvents: 0 });
  // More underruns within the minute wait; another change goes at once.
  const told = rows.length;
  mono += 5000;
  recorder.health(health({ output: { sink: 'default', lost: false, underrunEvents: 5 } }));
  assert.equal(rows.length, told, 'more underruns within the minute: no row yet');
  mono += 5000;
  recorder.health(health({ pagedOut: true, output: { sink: 'default', lost: false, underrunEvents: 6 } }));
  assert.deepEqual(rows.at(-1)?.changed, ['pagedOut']);
  mono += 60_000;
  recorder.health(health({ pagedOut: true, output: { sink: 'default', lost: false, underrunEvents: 9 } }));
  const changed = rows.filter((r) => r.kind === 'health.changed').at(-1);
  assert.deepEqual([changed?.changed, changed?.was], [['underrunEvents'], { underrunEvents: 2 }]);
  assert.equal(rows.at(-1)?.kind, 'health.sampled');
  assert.equal((rows.at(-1)?.ctx as { round: number }).round, 1);
});

test('the relay: who connected, from where, and for how long; a cloud console as the link reports it', () => {
  const rows: Row[] = [];
  let mono = 0;
  const relay = new RelayActivity({ write: (fields) => void rows.push(fields) }, () => mono);
  const tablet = {};
  const link = {};
  relay.hello(tablet, 'Taula-x8k2', 'tablet', 'lan');
  relay.hello(tablet, 'Taula-x8k2', 'tablet', 'lan');
  relay.hello(link, 'link', 'cloud', 'laptop');
  relay.consoles(link, ['cloud:Mobil-9zz']);
  mono += 1500;
  relay.closed(tablet);
  relay.consoles(link, ['cloud:Mobil-9zz']);
  mono += 500;
  relay.closed(link);
  assert.deepEqual(rows.map((r) => [r.kind, r.label, r.role, r.where]), [
    ['client.connected', 'Taula', 'tablet', 'lan'],
    ['client.connected', 'link', 'cloud', 'laptop'],
    ['client.connected', 'Mobil', 'console', 'cloud'],
    ['client.left', 'Taula', 'tablet', 'lan'],
    ['client.left', 'link', 'cloud', 'laptop'],
    ['client.left', 'Mobil', 'console', 'cloud'],
  ]);
  assert.deepEqual(rows.filter((r) => r.kind === 'client.left').map((r) => r.msConnected), [1500, 2000, 2000]);
});
