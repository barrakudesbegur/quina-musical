// The quina subset of an OpenAPI document: marked operations only, every webhook, and the components they reach.
import assert from 'node:assert/strict';
import test from 'node:test';
import { extractQuinaSubset } from './subset.ts';

const ref = (name: string): { $ref: string } => ({ $ref: `#/components/schemas/${name}` });

const document = {
  openapi: '3.1.1',
  info: { title: 'comandes' },
  servers: [{ url: 'https://comandes.test/v1' }],
  paths: {
    '/events/{eventId}': {
      get: { operationId: 'getEvent', 'x-comandes-quina': true, security: [{ clientKey: [] }], responses: { 200: { content: { 'application/json': { schema: ref('PublicEvent') } } } } },
      patch: { operationId: 'updateEvent', responses: { 200: { content: { 'application/json': { schema: ref('Event') } } } } },
    },
    '/members': { get: { operationId: 'listMembers', security: [{ memberSession: [] }] } },
  },
  webhooks: { 'order.ready': { post: { requestBody: { content: { 'application/json': { schema: ref('OrderWebhook') } } } } } },
  components: {
    schemas: {
      PublicEvent: { type: 'object', properties: { id: ref('EventId'), seller: ref('Organization') } },
      Organization: { type: 'object', properties: { name: { type: 'string' } } },
      EventId: { type: 'string' },
      Event: { type: 'object' },
      OrderWebhook: { type: 'object', properties: { data: ref('OrderSummary') } },
      OrderSummary: { type: 'object' },
      Problem: { oneOf: [ref('NotFoundProblem')] },
      NotFoundProblem: { type: 'object' },
      PublicStreamEvent: { type: 'object' },
      CustomerStreamEvent: { type: 'object' },
      WebhookPayload: { oneOf: [ref('OrderWebhook')] },
    },
    securitySchemes: { clientKey: { type: 'apiKey' }, memberSession: { type: 'http' } },
  },
};

test('keeps the marked operations, every webhook, the unions quina reads whole, and what they reference', () => {
  const subset = extractQuinaSubset(document);
  assert.deepEqual(Object.keys(subset.paths), ['/events/{eventId}']);
  assert.deepEqual(Object.keys(subset.paths['/events/{eventId}'] ?? {}), ['get']);
  assert.deepEqual(Object.keys(subset.webhooks), ['order.ready']);
  assert.deepEqual(Object.keys(subset.components.schemas), [
    'CustomerStreamEvent',
    'EventId',
    'NotFoundProblem',
    'OrderSummary',
    'OrderWebhook',
    'Organization',
    'Problem',
    'PublicEvent',
    'PublicStreamEvent',
    'WebhookPayload',
  ]);
  assert.deepEqual(Object.keys(subset.components.securitySchemes), ['clientKey']);
});

test('a reference to a component the document does not define fails', () => {
  const broken = { ...document, components: { ...document.components, schemas: { ...document.components.schemas, Organization: ref('Missing') } } };
  assert.throws(() => extractQuinaSubset(broken), /Missing/u);
});
