// What must hold before the soak runs anywhere: the allow-list, and the timeline it's asked for.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { orderTimes, parseBreaks, seeded } from './plan.ts';
import { asCustomerWeb, refusal, refusals, send, STAGING_EVENT_ID, STAGING_ORIGIN } from './target.ts';

test('only staging’s quina-prova and this machine may be called', () => {
  const prova = `${STAGING_ORIGIN}/v1/events/${STAGING_EVENT_ID}`;
  for (const allowed of [prova, `${prova}/orders`, `${prova}/customers/me/stream?x=1`, 'http://localhost:8710/v1/health', 'http://127.0.0.1:8710/_mock/orders']) {
    assert.equal(refusal(allowed), null, allowed);
  }
  for (const refused of [
    prova.replace('comandes-staging.', 'comandes.'),
    'https://quina.barrakudesbegur.org/hooks/comandes',
    `${STAGING_ORIGIN}/v1/events/evt_01m8p7rf7cz88ny13ex10ybwdd/orders`,
    `${prova}x/orders`,
    `${prova}/../evt_01m8p7rf7cz88ny13ex10ybwdd/orders`,
    `${STAGING_ORIGIN}/v1/health`,
    prova.replace('https:', 'http:'),
    prova.replace('.org', '.org:8443'),
    prova.replace('.org', '.org.'),
    prova.replace('.org', '.org.example.com'),
    prova.replace('https://', 'https://user:pass@'),
    'https://localhost:8710/v1',
    'http://localhost.example.com/v1',
    'not a url',
  ]) {
    assert.notEqual(refusal(refused), null, refused);
  }
});

test('a refused call never leaves, and says so', async () => {
  await assert.rejects(send('https://comandes.barrakudesbegur.org/v1/health'));
  assert.equal(refusals.length, 1);
});

test('staging never gets quina’s client key', () => {
  const headers = asCustomerWeb(new Headers({ 'Comandes-Client': 'cpk_x', Authorization: 'Bearer ct_x' }));
  assert.equal(headers.get('Comandes-Client'), null);
  assert.equal(headers.get('Origin'), STAGING_ORIGIN);
  assert.equal(headers.get('Authorization'), 'Bearer ct_x');
});

test('the timeline: a burst inside each break, steady ordering outside, all of it within the night', () => {
  const times = orderTimes({ minutes: 300, breaks: [60, 180, 400], breakMinutes: 6, burst: 45, steady: 50 }, seeded(1));
  const within = (from: number, to: number): number => times.filter((at) => at >= from * 60_000 && at < to * 60_000).length;
  assert.equal(within(60, 66), 45);
  assert.equal(within(180, 186), 45);
  assert.ok(within(60, 63) > 25, 'most order as the break starts');
  assert.ok(Math.abs(within(66, 180) - 95) < 35, 'about 50 an hour between breaks');
  assert.equal(times.filter((at) => at >= 300 * 60_000).length, 0);
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
  assert.deepEqual(parseBreaks('121,60.5'), [60.5, 121]);
  assert.equal(parseBreaks('60,x'), null);
});
