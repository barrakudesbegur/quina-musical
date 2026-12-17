// The load test's own rules (loadtest/): it can only reach its own cloud, its config shares nothing the night writes to,
// it reads the player's page as built, and its verdict says when one machine's limits, not the cloud's, were tested.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { loadtestConfig } from '../../loadtest/cloud.ts';
import { nightUsage, PLANS } from '../../loadtest/model.ts';
import { failureSource, HttpLog, kindOf } from '../../loadtest/net.ts';
import { logoPaths, pageFiles } from '../../loadtest/page.ts';
import { checkTarget, LOADTEST } from '../../loadtest/target.ts';
import { checks, doubts, percentile, verdict, type Numbers } from '../../loadtest/verdict.ts';

test('only the load test\'s own cloud and this machine are targets; never the night\'s, comandes\'s or the relay', () => {
  assert.deepEqual(checkTarget(`https://${LOADTEST.host}`), { ok: true, origin: `https://${LOADTEST.host}`, local: false });
  assert.equal(checkTarget('http://127.0.0.1:8799').ok, true);
  for (const target of ['https://quina.barrakudesbegur.org', 'https://comandes.barrakudesbegur.org', `http://${LOADTEST.host}`, `https://${LOADTEST.host}.evil.org`, 'http://localhost:5174', 'nowhere']) {
    assert.equal(checkTarget(target).ok, false, target);
  }
});

test('its config: the night\'s, under other names, with no bucket, no Cron, no push key and no way to comandes', () => {
  const source = fs.readFileSync(path.resolve(import.meta.dirname, '../../wrangler.jsonc'), 'utf8');
  const config = loadtestConfig(source, { databaseId: 'own', dist: 'd' });
  const text = JSON.stringify(config);
  assert.equal(config.name, LOADTEST.worker);
  assert.deepEqual(config.routes, [{ pattern: LOADTEST.host, custom_domain: true }]);
  assert.deepEqual(config.vars, { EDITION: LOADTEST.edition, VAPID_PUBLIC_KEY: '', VAPID_SUBJECT: `https://${LOADTEST.host}` });
  for (const nights of ['quina-cloud', 'quina-media', '"quina-ordering"', '96de3c81', 'https://quina.', '"crons"', 'r2_buckets', '"quina.barrakudesbegur.org"']) assert.equal(text.includes(nights), false, nights);
  // What makes it the same Worker: the GameRoom's class and migration, the runtime's date, how a deploy restarts it.
  assert.match(text, /"class_name":"GameRoom"/);
  assert.match(text, /"new_sqlite_classes":\["GameRoom"\]/);
  assert.match(text, /"compatibility_date":"2026-11-01"/);
  assert.match(text, /"not_found_handling":"none"/);
  assert.equal(config.workers_dev, false);
});

test('the page\'s files: what it names, what the worker keeps, every cover in both formats; a placeholder page is refused', () => {
  const html = '<link href="/assets/a-1.css"><script src="/assets/a-1.js"></script><script type="application/json" id="covers">{"base":"/assets/covers/","keys":{"12":"abc"}}</script>';
  const files = pageFiles(html, 'x=["/assets/a-1.js","/assets/font-2.woff2"]');
  assert.deepEqual(files.first, ['/assets/a-1.css', '/assets/a-1.js']);
  assert.deepEqual(files.worker, ['/assets/font-2.woff2']);
  assert.deepEqual(files.covers, { jxl: ['/assets/covers/12.abc.jxl'], jpg: ['/assets/covers/12.abc.jpg'] });
  assert.throws(() => pageFiles('<p>placeholder</p>', ''), /not the built player/);
  assert.deepEqual(logoPaths({ sponsors: [{ id: 'a', name: 'A', logo: '/media/x.png' }, { id: 'b', name: 'B', logo: null }] }, true), ['/media/x.jxl']);
});

test('answers are told apart: what runs our Worker, and who refused', () => {
  assert.deepEqual(kindOf('/media/ab.jxl?run=1'), { kind: 'logo /media/*', worker: true });
  assert.equal(kindOf('/26/123').worker, true);
  assert.equal(kindOf('/assets/covers/1.ab.jxl').worker, false);
  assert.equal(failureSource(403, { 'cf-mitigated': 'challenge' }, '<html>'), 'cloudflare');
  assert.equal(failureSource(429, {}, 'error code: 1015'), 'cloudflare');
  assert.equal(failureSource(503, {}, 'the cloud could not do that now: try again'), 'ours');
  assert.equal(failureSource(0, {}, ''), 'network');
  const log = new HttpLog();
  log.add('/26/1', { status: 503, headers: {}, bytes: 3, body: Buffer.from('no'), headersMs: 1, ms: 1 });
  assert.equal(log.failures[0]?.source, 'ours');
});

const GOOD: Numbers = {
  phones: 400, matching: 400, resyncs: 0, requests: 50_000, failures: { ours: 0, cloudflare: 0, network: 0 }, dropped: 0, doorsMs: [900], backMs: [800], landMs: [120], spinMs: [100], pressMs: [90],
  journal: { sent: 10, stored: 10, gaps: 0, conflicts: 0, refused: 0 }, floodsClosed: 0, breakerTrips: 0, busiestMinuteRows: 300, restarts: 0, driverLagMs: 12,
};

test('the verdict: every limit counts, nothing measured fails, and one machine\'s own limits prove nothing', () => {
  assert.equal(verdict(GOOD), 'PASS');
  assert.equal(verdict({ ...GOOD, matching: 399 }), 'FAIL');
  assert.equal(verdict({ ...GOOD, landMs: [] }), 'FAIL');
  assert.equal(verdict({ ...GOOD, landMs: Array.from({ length: 100 }, (_, i) => (i < 90 ? 100 : 1_500)) }), 'FAIL');
  assert.equal(verdict({ ...GOOD, failures: { ours: 0, cloudflare: 3, network: 0 } }), 'INCONCLUSIVE');
  assert.equal(verdict({ ...GOOD, failures: { ours: 0, cloudflare: 0, network: 45 } }), 'PASS');
  assert.equal(verdict({ ...GOOD, failures: { ours: 0, cloudflare: 0, network: 500 } }), 'INCONCLUSIVE');
  assert.equal(verdict({ ...GOOD, driverLagMs: 400 }), 'INCONCLUSIVE');
  assert.equal(doubts(GOOD).length, 0);
  assert.ok(checks(GOOD).every((c) => c.why !== ''));
  assert.equal(percentile([5, 1, 3], 50), 3);
});

test('a whole night needs Workers Paid: the phones\' prices alone pass most of the Free plan\'s day', () => {
  const night = nightUsage({ rowsPerSong: 12, linkMessagesPerSong: 12, logos: 92, logoMissShare: 0.01 });
  assert.ok(night.workerRequests > PLANS.freeDay.workerRequests);
  assert.ok(night.workerRequests < PLANS.paidMonth.workerRequests / 10);
  assert.ok(night.rowsWritten < PLANS.freeDay.rowsWritten / 2);
});
