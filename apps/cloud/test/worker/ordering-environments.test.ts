// comandes's two environments in workerd, with the current Game's link on production (D1's ordering_config row; the
// other ordering tests' links are on staging): a phone's proof is checked with production's proof key, and a webhook
// from staging (a test order that gets ready after the link moved) is still taken, pushed and logged. The PATCH's keys
// per environment are test/node/ordering-room.test.ts's and test/worker/ordering.test.ts's.
import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { customerProof } from '../../../../packages/comandes/index.ts';
import { signWebhook } from '../../../../packages/comandes/webhooks.ts';
import { orderingPush, type OrderingPushEnv } from '../../src/ordering/hooks-route.ts';
import { comandesSecret, SECRET_NAMES, type ComandesEnvironment, type SecretKind } from '../../src/ordering/secrets.ts';
import { fakeBrowser } from '../support/push-browser.ts';

const ordering: OrderingPushEnv = env;
const BASE = 'http://localhost';

function testSecret(kind: SecretKind, environment: ComandesEnvironment): string {
  const value = comandesSecret(ordering, environment, kind);
  if (value === null) throw new Error(`vitest.config.ts sets ${SECRET_NAMES[environment][kind]}`);
  return value;
}

const alphabet = '0123456789abcdefghjkmnpqrstvwxyz';
const ulid = () => `0${[...crypto.getRandomValues(new Uint8Array(25))].map((byte) => alphabet[byte % 32] ?? '0').join('')}`;
const EVENT = `evt_${ulid()}`;
let count = 0;
const newIp = () => `198.51.100.${String(++count)}`;
const newEndpoint = () => `https://fcm.googleapis.com/fcm/send/env-${String(++count)}-${crypto.randomUUID()}`;

beforeAll(async () => {
  const config = { enabled: true, apiBase: 'https://comandes.barrakudesbegur.org/v1', clientKey: `cpk_${'0'.repeat(32)}`, eventId: EVENT, cardEntries: { normal: `ent_${ulid()}`, especial: `ent_${ulid()}` } };
  await env.ORDERING_DB.prepare("INSERT INTO ordering_config (key, json, updated_at) VALUES ('current', ?1, 0) ON CONFLICT (key) DO UPDATE SET json = excluded.json")
    .bind(JSON.stringify(config))
    .run();
});

/** The push services: every push is taken (201) and counted. comandes's API (the order read) knows no order: 404. */
const pushed: string[] = [];
beforeEach(() => {
  vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
    const url = new Request(input).url;
    if (url.startsWith('https://comandes.barrakudesbegur.org/') || url.startsWith('https://comandes-staging.barrakudesbegur.org/')) return Promise.resolve(new Response(null, { status: 404 }));
    pushed.push(url);
    return Promise.resolve(new Response(null, { status: 201 }));
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  pushed.length = 0;
});

async function call(request: Request, e: OrderingPushEnv = ordering): Promise<Response> {
  const ctx = createExecutionContext();
  const response = await orderingPush(request, e, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

async function follow(endpoint: string, customerId: string, proof: string, e: OrderingPushEnv = ordering): Promise<Response> {
  const { subscription } = await fakeBrowser(endpoint);
  const body = JSON.stringify({ eventId: EVENT, customerId, customerProof: proof, subscription });
  return call(new Request(`${BASE}/push/subscriptions`, { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': newIp() }, body }), e);
}

async function ready(orderId: string, customerId: string, environment: ComandesEnvironment): Promise<Request> {
  const order = {
    id: orderId,
    number: 7,
    status: 'ready',
    channel: 'customer',
    customerId,
    handover: { kind: 'pickup' },
    paymentState: 'paid',
    refunded: false,
    totalCents: 450,
    balanceCents: 0,
    updatedAt: new Date().toISOString(),
    version: 2,
  };
  const body = JSON.stringify({ type: 'order.ready', timestamp: new Date().toISOString(), eventId: EVENT, seq: 1, data: { order } });
  const id = `msg_${ulid()}`;
  const timestampSec = Math.floor(Date.now() / 1000);
  const signature = await signWebhook({ id, timestampSec, body, secret: testSecret('webhookSecret', environment) });
  return new Request(`${BASE}/hooks/comandes`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'webhook-id': id, 'webhook-timestamp': String(timestampSec), 'webhook-signature': signature },
    body,
  });
}

describe('the current Game’s link on comandes’s production', () => {
  it('checks a phone’s proof with production’s proof key: staging’s is refused, and without production’s the subscriptions are off', async () => {
    const customerId = `cus_${ulid()}`;
    const production = await customerProof(testSecret('proofKey', 'production'), EVENT, customerId);
    const staging = await customerProof(testSecret('proofKey', 'staging'), EVENT, customerId);
    const refused = await follow(newEndpoint(), customerId, staging);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ ok: false, code: 'badProof' });
    expect((await follow(newEndpoint(), customerId, production)).status).toBe(201);

    const off = await follow(newEndpoint(), customerId, production, { ...ordering, COMANDES_PROOF_KEY: undefined });
    expect(off.status).toBe(503);
    expect(await off.json()).toMatchObject({ code: 'pushOff', error: 'order pushes are off: no COMANDES_PROOF_KEY (comandes production)' });
    // Staging's proof key missing changes nothing here.
    expect((await follow(newEndpoint(), customerId, production, { ...ordering, COMANDES_STAGING_PROOF_KEY: undefined })).status).toBe(201);
  });

  it('takes a staging webhook all the same (its order, its push) and logs where it came from; production’s logs nothing', async () => {
    const customerId = `cus_${ulid()}`;
    const endpoint = newEndpoint();
    expect((await follow(endpoint, customerId, await customerProof(testSecret('proofKey', 'production'), EVENT, customerId))).status).toBe(201);
    const log = vi.spyOn(console, 'log');

    const testOrder = `ord_${ulid()}`;
    const fromStaging = await call(await ready(testOrder, customerId, 'staging'));
    expect(await fromStaging.json()).toEqual({ ok: true, environment: 'staging', push: 'ready' });
    expect(pushed).toEqual([endpoint]);
    expect(log).toHaveBeenCalledWith(`webhook order.ready ${testOrder} from comandes staging, while the current Game's link is production: taken and pushed all the same`);

    log.mockClear();
    const fromProduction = await call(await ready(`ord_${ulid()}`, customerId, 'production'));
    expect(await fromProduction.json()).toEqual({ ok: true, environment: 'production', push: 'ready' });
    expect(pushed).toEqual([endpoint, endpoint]);
    expect(log.mock.calls.flat().filter((line) => String(line).startsWith('webhook '))).toEqual([]);
  });
});
