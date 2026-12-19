// Ordering through comandes, piece by piece: the link's check, the requests to comandes (the PATCH's errors and
// statuses), the retries' backoff, card-types.json's prices, the phones' /ordering.json (its D1 row as served, and the
// player's reader), and the routes' access.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readOrderingConfig } from '@quina/protocol';
import { COMANDES_API_BASES, OrderingLinkSchema, apiBaseProblem, environmentOf } from '../../src/ordering/link.ts';
import { SECRET_NAMES, comandesSecret } from '../../src/ordering/secrets.ts';
import { eventName, isTransient, menuVariants, patchCardEntry, retryAfter, type FetchFn } from '../../src/ordering/comandes.ts';
import { ORDERING } from '../../src/ordering/config.ts';
import { EMPTY_SYNC, SyncStateSchema, afterAttempt, patchBody, retryDelayMs, stalePatches, wantedPatches } from '../../src/ordering/sync.ts';
import { readCardTypePrices } from '../../src/ordering/card-types.ts';
import { PRICE_LABEL, SALE_REASONS } from '../../src/ordering/strings.ts';
import { OrderingStatusSchema } from '../../src/ordering/api.ts';
import { publicConfigOf, servedConfig } from '../../src/ordering/public-config.ts';
import { findRoute } from '../../src/domain/routes.ts';
import { MAX_PRICE_LABEL_LENGTH, problemType } from '../../../../packages/comandes/index.ts';
import { ASSAIG_EVENT, IDS, MENU, ORDERING_LINK } from '../support/night-plan.ts';

describe('the link (D404)', () => {
  it('names its comandes environment by its host, exactly: production, staging, and the local mock as staging', () => {
    for (const devHosts of [false, true]) {
      assert.equal(environmentOf('https://comandes.barrakudesbegur.org/v1', devHosts), 'production');
      assert.equal(environmentOf('https://COMANDES.barrakudesbegur.org:443/v1', devHosts), 'production');
      assert.equal(environmentOf('https://comandes-staging.barrakudesbegur.org/v1', devHosts), 'staging');
      for (const none of ['https://comandes.barrakudesbegur.org./v1', 'https://comandes-staging.example.org/v1', 'https://x.comandes.barrakudesbegur.org/v1', 'http://comandes.barrakudesbegur.org/v1', 'not a url']) {
        assert.equal(environmentOf(none, devHosts), null, none);
      }
    }
    assert.equal(environmentOf('http://127.0.0.1:8711/v1', true), 'staging');
    assert.equal(environmentOf('http://localhost:8711/v1', true), 'staging');
    assert.equal(environmentOf('http://127.0.0.1:8711/v1', false), null, 'never deployed');
  });

  it('has each environment’s API base, the one Admin saves for «Proves» and «Producció»: it passes everywhere and names its environment', () => {
    assert.deepEqual(COMANDES_API_BASES, { production: 'https://comandes.barrakudesbegur.org/v1', staging: 'https://comandes-staging.barrakudesbegur.org/v1' });
    for (const environment of ['production', 'staging'] as const) {
      const apiBase = COMANDES_API_BASES[environment];
      assert.equal(apiBaseProblem(apiBase, false), null);
      assert.equal(environmentOf(apiBase, false), environment);
      assert.equal(OrderingLinkSchema.shape.apiBase.parse(apiBase), apiBase, 'kept as it is');
    }
  });

  it('keeps each environment’s three secrets under their own names; an empty one is unset', () => {
    assert.deepEqual(SECRET_NAMES, {
      production: { secretKey: 'COMANDES_SECRET_KEY', webhookSecret: 'COMANDES_WEBHOOK_SECRET', proofKey: 'COMANDES_PROOF_KEY' },
      staging: { secretKey: 'COMANDES_STAGING_SECRET_KEY', webhookSecret: 'COMANDES_STAGING_WEBHOOK_SECRET', proofKey: 'COMANDES_STAGING_PROOF_KEY' },
    });
    const env = { COMANDES_SECRET_KEY: 'csk_p', COMANDES_STAGING_SECRET_KEY: 'csk_s', COMANDES_PROOF_KEY: '' };
    assert.equal(comandesSecret(env, 'production', 'secretKey'), 'csk_p');
    assert.equal(comandesSecret(env, 'staging', 'secretKey'), 'csk_s');
    assert.equal(comandesSecret(env, 'production', 'proofKey'), null);
    assert.equal(comandesSecret(env, 'staging', 'webhookSecret'), null);
  });

  it('takes comandes only on https at its two hosts, or the local mock over http where dev hosts are on: the secret key goes nowhere else', () => {
    const elsewhere = 'https on comandes.barrakudesbegur.org or comandes-staging.barrakudesbegur.org only';
    const elsewhereDev = `${elsewhere} (or http on localhost)`;
    for (const devHosts of [false, true]) {
      assert.equal(apiBaseProblem('https://comandes.barrakudesbegur.org/v1', devHosts), null);
      assert.equal(apiBaseProblem('https://comandes-staging.barrakudesbegur.org/v1', devHosts), null);
      assert.equal(apiBaseProblem('https://COMANDES.Barrakudesbegur.org/v1', devHosts), null);
      assert.equal(apiBaseProblem('https://comandes.barrakudesbegur.org:443/v1', devHosts), null, 'the default port, written');
      // URL decodes a percent-encoded host: fetch goes to comandes itself.
      assert.equal(apiBaseProblem('https://comandes%2ebarrakudesbegur.org/v1', devHosts), null);
    }
    // The local mock: only where ORDERING_DEV_HOSTS is true (wrangler dev, the tests), never deployed.
    assert.equal(apiBaseProblem('http://localhost:8711/v1', true), null);
    assert.equal(apiBaseProblem('http://127.0.0.1:8711', true), null);
    assert.equal(apiBaseProblem('http://localhost:8711/v1', false), elsewhere);
    assert.equal(apiBaseProblem('http://127.0.0.1:8711', false), elsewhere);
    // URL reads 0x7f.0.0.1 as 127.0.0.1: this machine, so the same rule.
    assert.equal(apiBaseProblem('http://0x7f.0.0.1/v1', true), null);
    assert.equal(apiBaseProblem('http://0x7f.0.0.1/v1', false), elsewhere);
    // The security review's probe (scratchpad r-scripts/hosts.ts): lookalikes, other names under the domain, a trailing
    // dot, another port, percent-encoding, IDN, NUL, other loopback spellings.
    for (const refused of [
      'https://comandes.example.org/v1',
      'https://barrakudesbegur.org.evil.example/v1',
      'https://evilbarrakudesbegur.org/v1',
      'https://evil.example/comandes.barrakudesbegur.org/v1',
      'https://barrakudesbegur.org/v1',
      'https://fitxes.barrakudesbegur.org',
      'https://quina.barrakudesbegur.org/hooks',
      'https://comandes.barrakudesbegur.org./v1',
      'https://comandes.barrakudesbegur.org.evil.com/v1',
      'https://evil.com\\@comandes.barrakudesbegur.org/v1',
      'https://comandes.barrakudesbegur.org:8443/v1',
      'https://xn--comndes-6ve.barrakudesbegur.org',
      'https://comandes.barrakudesbegur.org%00.evil.com',
      'http://comandes.barrakudesbegur.org/v1',
      'https://localhost:8711/v1',
      'http://192.168.1.10:8711/v1',
      'http://[::1]/v1',
    ]) {
      const devProblem = apiBaseProblem(refused, true);
      assert.ok(devProblem === elsewhereDev || devProblem === 'not a URL', `${refused}: ${String(devProblem)}`);
      assert.notEqual(apiBaseProblem(refused, false), null, refused);
    }
    assert.equal(apiBaseProblem('https://user:pw@comandes.barrakudesbegur.org', false), 'no user, password, query or fragment');
    assert.equal(apiBaseProblem('https://comandes.barrakudesbegur.org/v1?x=1', false), 'no user, password, query or fragment');
    assert.equal(apiBaseProblem('https://evil.com#@comandes.barrakudesbegur.org', false), 'no user, password, query or fragment');
    assert.equal(apiBaseProblem('comandes', false), 'not a URL');
  });

  it('a link to another host is refused when it is saved (the GameRoom then checks its own env’s rule for localhost)', () => {
    const saved = OrderingLinkSchema.safeParse({ ...ORDERING_LINK, apiBase: 'https://comandes.example.org/v1' });
    assert.equal(saved.success, false);
    assert.deepEqual(saved.error?.issues.map((i) => [i.path, i.message]), [[['apiBase'], 'https on comandes.barrakudesbegur.org or comandes-staging.barrakudesbegur.org only (or http on localhost)']]);
  });

  it('trims, drops a trailing slash, and refuses unknown fields and the secret key in place of the client key', () => {
    const parsed = OrderingLinkSchema.parse({ ...ORDERING_LINK, apiBase: ' https://comandes.barrakudesbegur.org/v1// ', eventId: ` ${IDS.assaig} ` });
    assert.equal(parsed.apiBase, 'https://comandes.barrakudesbegur.org/v1');
    assert.equal(parsed.eventId, IDS.assaig);
    assert.equal(OrderingLinkSchema.safeParse({ ...ORDERING_LINK, secretKey: 'csk_x' }).success, false);
    assert.equal(OrderingLinkSchema.safeParse({ ...ORDERING_LINK, clientKey: 'csk_live_x' }).success, false);
    assert.equal(OrderingLinkSchema.safeParse({ ...ORDERING_LINK, eventId: 'evt_../x' }).success, false);
    // comandes's id format: a ULID (26 characters, no i, l, o or u), so a typo is caught when it's saved.
    assert.equal(OrderingLinkSchema.safeParse({ ...ORDERING_LINK, eventId: 'evt_01kd8assaig000000000000000' }).success, false);
    assert.equal(OrderingLinkSchema.safeParse({ ...ORDERING_LINK, eventId: 'evt_01kd8assag00000000000000' }).success, false);
    assert.equal(OrderingLinkSchema.safeParse({ ...ORDERING_LINK, cardEntries: { ...ORDERING_LINK.cardEntries, plata: IDS.otherNormal } }).success, false);
  });
});

describe('the requests to comandes', () => {
  const target = { apiBase: 'https://comandes.barrakudesbegur.org/v1', eventId: 'evt_1', entryId: 'ent_1' };
  const keys = { clientKey: 'cpk_1', secretKey: 'csk_1' } as const;
  const answering = (response: () => Response | Promise<Response>): FetchFn => () => Promise.resolve(response());

  it('the secret key is never sent to a host the link’s check refuses (a link stored before it, say): no request at all', async () => {
    const asked: string[] = [];
    const spy: FetchFn = (input) => {
      asked.push(String(input));
      return Promise.resolve(new Response(null, { status: 200 }));
    };
    const available = { availability: { kind: 'available' } } as const;
    for (const apiBase of ['https://comandes.example.org/v1', 'http://comandes.barrakudesbegur.org/v1', 'http://localhost:8711/v1']) {
      const outcome = await patchCardEntry(spy, { ...target, apiBase }, keys, available, false);
      assert.deepEqual(outcome, { ok: false, status: null, error: `not sent: ${apiBase}: https on comandes.barrakudesbegur.org or comandes-staging.barrakudesbegur.org only`, transient: false, retryAfterMs: null });
    }
    assert.deepEqual(asked, []);
    assert.deepEqual(await patchCardEntry(spy, { ...target, apiBase: 'http://localhost:8711/v1' }, keys, available, true), { ok: true, status: 200 });
    assert.deepEqual(asked, ['http://localhost:8711/v1/events/evt_1/menu/entries/ent_1']);
  });

  it('the PATCH never follows a redirect: it asks fetch for `manual`, and a 3xx is a failure that needs a person', async () => {
    const modes: (string | undefined)[] = [];
    const redirecting: FetchFn = (_input, init) => {
      modes.push(init?.redirect);
      return Promise.resolve(new Response(null, { status: 307, headers: { location: 'https://evil.example/steal' } }));
    };
    const outcome = await patchCardEntry(redirecting, target, keys, { availability: { kind: 'available' } }, false);
    assert.deepEqual(outcome, { ok: false, status: 307, error: 'HTTP 307', transient: false, retryAfterMs: null });
    assert.deepEqual(modes, ['manual']);
  });

  it('a 2xx is taken: the entry comandes answers, or anything else (the cloud doesn’t read it)', async () => {
    const [entry] = MENU.entries;
    assert.deepEqual(await patchCardEntry(answering(() => Response.json(entry)), target, keys, { availability: { kind: 'available' } }, false), { ok: true, status: 200 });
    assert.deepEqual(await patchCardEntry(answering(() => new Response(null, { status: 204 })), target, keys, { availability: { kind: 'available' } }, false), { ok: true, status: 204 });
  });

  it('a problem+json error keeps its code, title and detail; 4xx needs a person, 5xx and 429 are retried', async () => {
    const problem = JSON.stringify({ type: problemType('forbidden'), status: 403, code: 'forbidden', title: 'Out of scope', detail: 'ent_1 is not this key’s' });
    const forbidden = await patchCardEntry(answering(() => new Response(problem, { status: 403, headers: { 'content-type': 'application/problem+json' } })), target, keys, { availability: { kind: 'available' } }, false);
    assert.deepEqual(forbidden, { ok: false, status: 403, error: 'HTTP 403: forbidden · Out of scope · ent_1 is not this key’s', transient: false, retryAfterMs: null });
    const busy = await patchCardEntry(answering(() => new Response('busy', { status: 429, headers: { 'retry-after': '7' } })), target, keys, { availability: { kind: 'available' } }, false);
    assert.deepEqual(busy, { ok: false, status: 429, error: 'HTTP 429', transient: true, retryAfterMs: 7000 });
    // comandes's own rateLimited problem: its retryAfterSeconds, when no header says otherwise.
    const limited = JSON.stringify({ type: problemType('rateLimited'), status: 429, code: 'rateLimited', title: 'Too many requests', retryAfterSeconds: 12 });
    assert.deepEqual(await patchCardEntry(answering(() => new Response(limited, { status: 429, headers: { 'content-type': 'application/problem+json' } })), target, keys, { availability: { kind: 'available' } }, false), {
      ok: false,
      status: 429,
      error: 'HTTP 429: rateLimited · Too many requests',
      transient: true,
      retryAfterMs: 12_000,
    });
    // A code this client doesn't know keeps its own name.
    const later = JSON.stringify({ type: 'https://comandes.barrakudesbegur.org/problems/later', status: 409, code: 'somethingNew', title: 'Later' });
    const unknown = await patchCardEntry(answering(() => new Response(later, { status: 409, headers: { 'content-type': 'application/problem+json' } })), target, keys, { availability: { kind: 'available' } }, false);
    assert.deepEqual(unknown, { ok: false, status: 409, error: 'HTTP 409: somethingNew · Later', transient: false, retryAfterMs: null });
    for (const status of [408, 425, 429, 500, 502, 503, 504]) assert.equal(isTransient(status), true, String(status));
    for (const status of [400, 401, 403, 404, 409, 422]) assert.equal(isTransient(status), false, String(status));
  });

  it('no answer, or none in time, is retried', async () => {
    const offline: FetchFn = () => Promise.reject(new TypeError('fetch failed'));
    assert.deepEqual(await patchCardEntry(offline, target, keys, { availability: { kind: 'available' } }, false), { ok: false, status: null, error: 'no answer: fetch failed', transient: true, retryAfterMs: null });
    const timeout: FetchFn = () => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError'));
    assert.deepEqual(await patchCardEntry(timeout, target, keys, { availability: { kind: 'available' } }, false), {
      ok: false,
      status: null,
      error: `no answer in ${String(ORDERING.requestTimeoutMs / 1000)} s`,
      transient: true,
      retryAfterMs: null,
    });
  });

  it('Retry-After as seconds or an HTTP date', () => {
    assert.equal(retryAfter('120'), 120_000);
    assert.equal(retryAfter('Wed, 21 Oct 2026 07:28:00 GMT', Date.parse('Wed, 21 Oct 2026 07:27:30 GMT')), 30_000);
    assert.equal(retryAfter('soon'), null);
    assert.equal(retryAfter(null), null);
  });

  it('the event’s name, for Admin’s check', async () => {
    assert.deepEqual(await eventName(answering(() => Response.json({ ...ASSAIG_EVENT, later: true })), target.apiBase, 'evt_1', keys), { ok: true, name: 'Assaig', status: 'open', paused: false });
    assert.deepEqual(await eventName(answering(() => new Response(null, { status: 404 })), target.apiBase, 'evt_1', keys), { ok: false, error: 'HTTP 404' });
    assert.deepEqual(await eventName(answering(() => Response.json({ id: 'evt_1', name: 'Assaig' })), target.apiBase, 'evt_1', keys), { ok: false, error: 'comandes answered with something that isn’t an event' });
  });

  it('the menu’s variants by entry; a menu comandes’s contract doesn’t have is retried', async () => {
    const menu = await menuVariants(answering(() => Response.json(MENU)), target.apiBase, 'evt_1', keys);
    assert.ok(menu.ok);
    assert.deepEqual([...menu.variants], [[IDS.normal, [IDS.normalVariant]], [IDS.otherNormal, [IDS.normalVariant]], [IDS.especial, [IDS.especialVariant]]]);
    assert.deepEqual(await menuVariants(answering(() => Response.json({ entries: [] })), target.apiBase, 'evt_1', keys), {
      ok: false,
      status: 200,
      error: 'comandes answered with something that isn’t a menu',
      transient: true,
      retryAfterMs: null,
    });
  });

  it('every request names the app with the client key, the PATCH with the secret key too', async () => {
    const seen: Headers[] = [];
    const spy: FetchFn = (_input, init) => {
      seen.push(new Headers(init?.headers));
      return Promise.resolve(Response.json(MENU));
    };
    await menuVariants(spy, target.apiBase, 'evt_1', keys);
    await patchCardEntry(spy, target, keys, { availability: { kind: 'available' } }, false);
    assert.deepEqual(seen.map((h) => [h.get('comandes-client'), h.get('authorization')]), [['cpk_1', null], ['cpk_1', 'Bearer csk_1']]);
  });
});

describe('the sync’s pieces', () => {
  const windows = [
    { cardType: 'normal', why: 'playing', availability: { kind: 'unavailable', reason: 'Durant la quina' }, priceRound: 4, priceCents: 1050, priceLabel: 'Des de la Quina 4' },
    { cardType: 'especial', why: 'onSale', availability: { kind: 'available' }, priceRound: 4, priceCents: 500, priceLabel: null },
  ] as const;

  it('the body (comandes’s MenuEntryPatch) sends a price for each of the entry’s variants, only when one is known; never a null', () => {
    const label = 'Des de la Quina 4';
    assert.deepEqual(patchBody({ priceCents: 1050, priceLabel: label, availability: { kind: 'available' } }, ['var_1']), {
      prices: { variants: [{ variantId: 'var_1', priceCents: 1050 }] },
      priceLabel: label,
      availability: { kind: 'available' },
    });
    // A fixed price (the especial card) has no label: null takes off any it had, in the same PATCH.
    assert.deepEqual(patchBody({ priceCents: 500, priceLabel: null, availability: { kind: 'available' } }, ['var_2']), { prices: { variants: [{ variantId: 'var_2', priceCents: 500 }] }, priceLabel: null, availability: { kind: 'available' } });
    // No price, no label: both stay as comandes has them.
    assert.deepEqual(patchBody({ priceCents: null, priceLabel: null, availability: { kind: 'unavailable', reason: 'Ja no es ven' } }, ['var_1']), { availability: { kind: 'unavailable', reason: 'Ja no es ven' } });
    assert.deepEqual(patchBody({ priceCents: 1050, priceLabel: label, availability: { kind: 'available' } }, []), { availability: { kind: 'available' } });
  });

  it('the reasons and the price labels fit comandes’s 40 characters', () => {
    for (const reason of Object.values(SALE_REASONS)) assert.ok(reason.trim().length > 0 && reason.length <= 40, reason);
    assert.equal(PRICE_LABEL.fromQuina(3), 'Des de la Quina 3');
    assert.ok(PRICE_LABEL.fromQuina(999).length <= MAX_PRICE_LABEL_LENGTH);
  });

  it('a new label alone is sent again; a sync row kept before labels reads as none, so the label goes out once', () => {
    const wanted = wantedPatches(ORDERING_LINK, windows);
    assert.deepEqual(wanted.map((w) => w.values.priceLabel), ['Des de la Quina 4', null]);
    const after = afterAttempt(EMPTY_SYNC, wanted.map((patch) => ({ patch, outcome: { ok: true, status: 200 } })), 1000, () => 0.5);
    const relabelled = wantedPatches(ORDERING_LINK, [{ ...windows[0], priceLabel: 'Des de la Quina 5' }, windows[1]]);
    assert.deepEqual(stalePatches(relabelled, after).map((p) => p.cardType), ['normal']);
    // The row as the cloud kept it before price labels: no `priceLabel` in its values.
    const old = JSON.parse(JSON.stringify(after), (key, value: unknown) => (key === 'priceLabel' ? undefined : value)) as unknown;
    const read = SyncStateSchema.parse(old);
    assert.equal(read.sent.normal?.values.priceLabel, null);
    assert.deepEqual(stalePatches(wanted, read).map((p) => p.cardType), ['normal']);
  });

  it('what comandes has is not sent again; the same values for another entry are', () => {
    const wanted = wantedPatches(ORDERING_LINK, windows);
    assert.equal(stalePatches(wanted, EMPTY_SYNC).length, 2);
    const after = afterAttempt(EMPTY_SYNC, wanted.map((patch) => ({ patch, outcome: { ok: true, status: 200 } })), 1000, () => 0.5);
    assert.deepEqual(stalePatches(wanted, after), []);
    const moved = wantedPatches({ ...ORDERING_LINK, eventId: IDS.quina }, windows);
    assert.equal(stalePatches(moved, after).length, 2);
  });

  it('the retries back off from about 2 s to a minute, with jitter, and never before Retry-After', () => {
    assert.equal(retryDelayMs(1, () => 0), 1000);
    assert.equal(retryDelayMs(1, () => 0.999_999), 2000);
    assert.equal(retryDelayMs(2, () => 0.999_999), 4000);
    assert.equal(retryDelayMs(6, () => 0.999_999), 60_000);
    assert.equal(retryDelayMs(30, () => 0), 30_000);
    assert.equal(retryDelayMs(1, () => 0, 45_000), 45_000);
    assert.equal(retryDelayMs(1, () => 0, 3_600_000), ORDERING.retryAfterCapMs);
  });
});

describe('card-types.json’s prices', () => {
  it('reads each type’s price and rule, and nothing else', () => {
    const read = readCardTypePrices([{ type: 'normal', name: 'Cartró normal', priceCents: 150, priceRule: 'perRegularRound', sides: [] }, { type: 'especial', priceCents: 500, priceRule: 'fixed' }]);
    assert.ok(read.ok);
    assert.deepEqual([...read.prices], [['normal', { priceCents: 150, priceRule: 'perRegularRound' }], ['especial', { priceCents: 500, priceRule: 'fixed' }]]);
  });

  it('a file that isn’t apps/cards’s says so', () => {
    assert.deepEqual(readCardTypePrices({ types: [] }), { ok: false, problem: 'card-types.json is not what apps/cards writes' });
    assert.equal(readCardTypePrices([{ type: 'normal', priceRule: 'weird' }]).ok, false);
  });
});

describe('/ordering.json from its D1 row (public-config.ts)', () => {
  const stored = { enabled: true as const, apiBase: ORDERING_LINK.apiBase, clientKey: IDS.clientKey, eventId: IDS.assaig, cardEntries: ORDERING_LINK.cardEntries };

  it('the row is the link as phones get it while it’s on, else ordering off; never the push key', () => {
    assert.deepEqual(publicConfigOf(ORDERING_LINK), stored);
    assert.deepEqual(publicConfigOf({ ...ORDERING_LINK, enabled: false }), { enabled: false });
    assert.deepEqual(publicConfigOf(null), { enabled: false });
  });

  it('served with the Worker’s VAPID key (none or empty: push null); no row is ordering off; the player reads it back', () => {
    assert.deepEqual(servedConfig(stored, 'BKey'), { ...stored, push: { vapidPublicKey: 'BKey' } });
    assert.deepEqual(servedConfig(stored, ''), { ...stored, push: null });
    assert.deepEqual(servedConfig(stored, undefined), { ...stored, push: null });
    assert.deepEqual(servedConfig({ enabled: false }, 'BKey'), { enabled: false });
    assert.deepEqual(servedConfig(null, 'BKey'), { enabled: false });
    assert.deepEqual(readOrderingConfig(servedConfig(stored, 'BKey')), servedConfig(stored, 'BKey'));
  });
});

describe('/ordering.json as the player reads it (protocol readOrderingConfig)', () => {
  const on = { enabled: true, apiBase: 'https://comandes.example.org/v1', clientKey: 'cpk_1', eventId: 'evt_1', cardEntries: { normal: 'ent_1', especial: 'ent_2' }, push: { vapidPublicKey: 'BKey' } };

  it('reads it on, off, and with no push key; extra fields are fine', () => {
    assert.deepEqual(readOrderingConfig({ enabled: false }), { enabled: false });
    assert.deepEqual(readOrderingConfig({ ...on, later: 1 }), on);
    assert.deepEqual(readOrderingConfig({ ...on, push: null }), { ...on, push: null });
  });

  it('anything else is null (the player shows no bar corner)', () => {
    for (const bad of [null, [], 'x', {}, { enabled: 'yes' }, { ...on, eventId: '' }, { ...on, cardEntries: { normal: 'ent_1' } }, { ...on, push: { key: 1 } }, { ...on, push: undefined }]) {
      assert.equal(readOrderingConfig(bad), null, JSON.stringify(bad));
    }
  });
});

describe('the routes', () => {
  it('/ordering.json is public; the Admin API is Access’s, and only organizers change anything', () => {
    assert.deepEqual(findRoute('/ordering.json'), { name: 'orderingConfig', websocket: false, access: null, methods: ['GET'] });
    assert.deepEqual(findRoute('/api/ordering/link')?.access, { people: true, services: false });
    assert.deepEqual(findRoute('/api/ordering/link')?.methods, ['GET', 'PUT']);
    assert.deepEqual(findRoute('/api/ordering/sync'), { name: 'orderingSync', websocket: false, access: { people: true, services: false }, methods: ['POST'] });
    assert.deepEqual(findRoute('/api/ordering/status')?.access, { people: true, services: true });
    assert.equal(findRoute('/api/ordering'), null);
  });

  it('the status schema reads what the room answers (Admin parses it with the same schema)', () => {
    const status = {
      nowMs: 1,
      gameId: null,
      link: ORDERING_LINK,
      environment: { name: 'staging', secrets: { secretKey: false, webhookSecret: true, proofKey: true } },
      event: null,
      windows: null,
      problems: [{ code: 'noPlan' }, { code: 'noSecretKey', environment: 'staging' }],
      entries: [{ cardType: 'normal', entryId: null, last: null, pending: false }],
      retry: null,
      syncing: false,
      configMirror: { behind: true, sinceMs: 1 },
      devHosts: false,
    };
    assert.deepEqual(OrderingStatusSchema.parse(status), status);
  });
});
