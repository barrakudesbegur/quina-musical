// The GameRoom's write circuit breaker (src/domain/write-guard.ts), its sliding counts, and the per-socket message cap
// (src/domain/rate-cap.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { SlidingCount } from '../../src/domain/sliding-count.ts';
import { WRITE_GUARD, WriteGuard, statementOf } from '../../src/domain/write-guard.ts';
import { FLOOD_CLOSE, MESSAGE_CAPS, MessageRate, floodReason } from '../../src/domain/rate-cap.ts';

const T = Date.UTC(2026, 11, 27, 19, 0);
const journal = statementOf('INSERT INTO journal (game_id, seq, at_ms, kind, entry) VALUES (?, ?, ?, ?, ?)');
const snapshot = statementOf('INSERT INTO snapshot (id, body) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET body = excluded.body');
const projector = statementOf('INSERT INTO projector (key, body) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET body = excluded.body');
const usage = statementOf('INSERT INTO usage (day, body) VALUES (?, ?) ON CONFLICT (day) DO UPDATE SET body = excluded.body');

function logged() {
  const lines = { error: [] as string[], info: [] as string[] };
  return { lines, log: { error: (l: string) => lines.error.push(l), info: (l: string) => lines.info.push(l) } };
}

test('a sliding count forgets what is older than its window', () => {
  const c = new SlidingCount(60_000);
  c.add(T, 5);
  c.add(T + 30_000, 2);
  assert.equal(c.sum(T + 30_000), 7);
  assert.equal(c.sum(T + 60_500), 2, 'the first bucket slid out');
  assert.equal(c.sum(T + 200_000), 0);
  c.add(T + 200_000, 1);
  assert.equal(c.sum(T + 200_000), 1, 'a reused slot starts again from zero');
});

test('each statement is a kind of write, by its table: journal, snapshot, optional (usage, projector), essential (the rest, the schema)', () => {
  assert.deepEqual(journal, { key: 'INSERT journal', kind: 'journal' });
  assert.deepEqual(snapshot, { key: 'INSERT snapshot', kind: 'snapshot' });
  assert.deepEqual(projector, { key: 'INSERT projector', kind: 'optional' });
  assert.deepEqual(usage, { key: 'INSERT usage', kind: 'optional' });
  assert.deepEqual(statementOf('INSERT INTO plan_history (saved_at_ms) VALUES (?)'), { key: 'INSERT plan_history', kind: 'essential' });
  assert.deepEqual(statementOf('DELETE FROM plan_history WHERE saved_at_ms NOT IN (SELECT 1)'), { key: 'DELETE plan_history', kind: 'essential' });
  assert.deepEqual(statementOf('UPDATE media SET name = ? WHERE id = ?'), { key: 'UPDATE media', kind: 'essential' });
  assert.deepEqual(statementOf('CREATE TABLE IF NOT EXISTS usage (day TEXT PRIMARY KEY)'), { key: 'CREATE usage', kind: 'essential' }, 'the schema is never optional');
  assert.deepEqual(statementOf('ALTER TABLE media ADD COLUMN name TEXT'), { key: 'ALTER media', kind: 'essential' });
  assert.equal(statementOf('SELECT body FROM usage ORDER BY day DESC LIMIT 1').kind, null, 'a read');
  assert.equal(statementOf('PRAGMA table_info(media)').kind, null);
});

test('a normal night never trips it: a busy minute is a few dozen rows', () => {
  const { lines, log } = logged();
  const g = new WriteGuard(T, log);
  // Five hours, a landing every 30 s (2 rows), a drum snapshot every 15 s, the usage row once a minute.
  for (let s = 0; s < 5 * 3600; s++) {
    const now = T + s * 1000;
    if (s % 30 === 0) {
      g.wrote(journal, 1, now);
      g.wrote(snapshot, 1, now);
    }
    if (s % 15 === 0 && g.mayWriteOptional(projector, now)) g.wrote(projector, 1, now);
    if (s % 60 === 0 && g.mayWriteOptional(usage, now)) g.wrote(usage, 1, now);
  }
  const state = g.state(T + 5 * 3600_000);
  assert.equal(state.tripped, false);
  assert.equal(state.trips, 0);
  assert.equal(state.sinceWake.skipped, 0);
  assert.deepEqual(lines.error, []);
});

test('a loop of optional writes trips it within its threshold; they are skipped, and the journal and plans still go through', () => {
  const { lines, log } = logged();
  const g = new WriteGuard(T, log);
  let written = 0;
  let i = 0;
  for (; i < 5_000; i++) {
    if (!g.mayWriteOptional(projector, T + i)) break;
    g.wrote(projector, 1, T + i);
    written += 1;
  }
  assert.equal(written, WRITE_GUARD.tripRows, 'tripped at its threshold, not after');
  assert.equal(g.isTripped(T + i), true);
  // While tripped: the loop's writes are skipped, the journal's and the essential ones are not asked.
  for (let k = 0; k < 2_000; k++) assert.equal(g.mayWriteOptional(projector, T + i + k), false);
  g.wrote(journal, 200, T + i + 2_000);
  const state = g.state(T + i + 2_000);
  assert.equal(state.tripped, true);
  assert.equal(state.sinceWake.skipped, 2_001);
  assert.equal(state.lastMinute.rowsWritten, 1_200, 'the journal\'s rows are counted as written');
  assert.ok(state.lastMinute.counted >= 3_000, 'but only the rest counts towards the trip, skipped ones included');
  assert.deepEqual(state.top[0], { statement: 'INSERT projector', rows: 1_000, skipped: 2_001 });
  // One console.error at the trip, naming the statements.
  assert.equal(lines.error.length, 1);
  assert.match(lines.error[0] ?? '', /TRIPPED: 1000 rows .*Top: INSERT projector ×1000/);
});

test('the journal never trips it: a takeover\'s whole-night backlog lands in seconds', () => {
  const g = new WriteGuard(T);
  for (let k = 0; k < 6; k++) {
    g.wrote(journal, 200, T + k * 300);
    g.wrote(snapshot, 1, T + k * 300);
  }
  assert.equal(g.isTripped(T + 2_000), false);
  assert.equal(g.state(T + 2_000).lastMinute.rowsWritten, 1_206);
});

test('while tripped, feed snapshots are spaced out: at most one every few seconds', () => {
  const g = new WriteGuard(T);
  for (let k = 0; k < WRITE_GUARD.tripRows; k++) g.wrote(snapshot, 1, T);
  assert.equal(g.isTripped(T), true);
  let saved = 0;
  for (let ms = 0; ms < 20_000; ms += 10) {
    if (g.maySaveFeedSnapshot(T + ms)) {
      g.wrote(snapshot, 1, T + ms);
      saved += 1;
    }
  }
  // The trip's own save was at 0 s: then 5, 10 and 15 s.
  assert.equal(saved, 20_000 / WRITE_GUARD.snapshotEveryMs - 1, 'one every snapshotEveryMs');
  assert.ok(g.state(T + 20_000).sinceWake.deferred > 1_900);
});

test('it clears after a quiet minute, never while the loop goes on, and logs at most once a minute meanwhile', () => {
  const { lines, log } = logged();
  const g = new WriteGuard(T, log);
  for (let k = 0; k < WRITE_GUARD.tripRows; k++) g.wrote(projector, 1, T);
  // The loop goes on for five minutes, skipped.
  for (let ms = 0; ms < 300_000; ms += 50) g.mayWriteOptional(projector, T + ms);
  assert.equal(lines.error.length, 1 + 4, 'the trip, then one reminder a minute');
  assert.equal(g.isTripped(T + 300_000), true, 'skipped writes keep it tripped');
  assert.match(lines.error[1] ?? '', /still TRIPPED/);
  // The loop stopped: a minute later it clears, once.
  assert.equal(g.isTripped(T + 330_000), true);
  assert.equal(g.isTripped(T + 361_000), false);
  assert.equal(lines.info.length, 1);
  assert.match(lines.info[0] ?? '', /cleared/);
  assert.equal(g.mayWriteOptional(projector, T + 361_001), true);
  const state = g.state(T + 361_001);
  assert.equal(state.trips, 1);
  assert.equal(state.trippedAtMs, T, 'the last trip stays named');
});

test('a socket over its cap is told so once; the caps follow each role', () => {
  const r = MessageRate.forRole('projector');
  // A projector page pinging at its burst's 8 a second for two minutes (today's page leaves the burst after 8 pings, and
  // slows to one every 10 s with no pong): never cut.
  for (let ms = 0; ms < 120_000; ms += 120) assert.equal(r.take(T + ms), true);
  const flood = new MessageRate(MESSAGE_CAPS.perWindow.console);
  let i = 0;
  while (flood.take(T + i)) i++;
  assert.equal(i, MESSAGE_CAPS.perWindow.console);
  assert.equal(flood.over, true);
  assert.equal(flood.take(T + 60_000), false, 'once over, it stays over: the socket is closing');
  // Each cap many times its role's legitimate peak: a console's slider dragged for the whole window at 120 a second
  // (the rate before VOLUME_SEND_EVERY_MS, twelve times today's 10 a second), a projector page in its burst, the link's
  // under 10 a second.
  const slider = MessageRate.forRole('console');
  for (let ms = 0; ms < 60_000; ms += 1_000 / 120) assert.equal(slider.take(T + ms), true, `a slider drag cut at ${ms} ms`);
  assert.ok(MESSAGE_CAPS.perWindow.console >= 1_200 * 1.5);
  assert.ok(MESSAGE_CAPS.perWindow.projector >= 80 * 5);
  assert.ok(MESSAGE_CAPS.perWindow.show >= 100 * 10);
  assert.ok(FLOOD_CLOSE >= 4000 && FLOOD_CLOSE < 5000);
  assert.ok(new TextEncoder().encode(floodReason('show', 12_345)).length <= 123, 'fits a close frame');
});
