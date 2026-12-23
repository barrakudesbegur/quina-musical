// schemas.ts against comandes's contract (contract/openapi.quina.json, vendored by tools/comandes-sync at the commit
// in contract/source.json): every field of every request and answer quina uses, with the same required ones, the
// same enum values and union members, walked from the operations, the streams, the webhooks and the problems. The
// places where quina reads or sends differently are listed in DIFFERENCES, with why; anything else fails, so a
// re-sync that changes the contract shows exactly what to mirror. The contract's own examples must parse too.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import * as z from 'zod/mini';
import { createComandesClient } from './client.ts';
import { CUSTOMER_PROOF_PATTERN } from './customer-proof.ts';
import {
  AvailabilityInputSchema,
  AvailabilitySchema,
  BizumRequestInputSchema,
  BizumRequestSchema,
  CustomerIdentitySchema,
  CustomerStreamEventSchema,
  HandoverInputSchema,
  HandoverPaymentInputSchema,
  IllustrationSchema,
  IssuedCustomerSchema,
  LegalTextsSchema,
  MenuEntryPatchSchema,
  MenuEntrySchema,
  MenuSchema,
  OnlinePaymentSchema,
  OrderCreatedSchema,
  OrderCreateInputSchema,
  OrderLineInputSchema,
  OrderPageSchema,
  OrderSchema,
  OrderSummarySchema,
  PaymentRedirectInputSchema,
  PayAtHandoverInputSchema,
  PaymentRedirectSchema,
  ProblemBodySchema,
  PROBLEM_STATUS,
  PublicEventSchema,
  PublicStreamEventSchema,
  NoContentSchema,
  SavedCardPaymentInputSchema,
  SavedCardPaymentSchema,
  CardFormPaymentInputSchema,
  CardFormPaymentSchema,
  CardFormSchema,
  SavedCardStateSchema,
  TablesSchema,
  UnpaidOrderLimitsSchema,
  WebhookPayloadSchema,
} from './schemas.ts';

type Schema = z.core.$ZodType;
type JsonNode = Record<string, unknown>;

function isNode(value: unknown): value is JsonNode {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function node(value: unknown, what: string): JsonNode {
  if (!isNode(value)) throw new Error(`${what} is not an object`);
  return value;
}
const document = node(
  JSON.parse(fs.readFileSync(new URL('./contract/openapi.quina.json', import.meta.url), 'utf8')),
  'openapi.quina.json',
);
const componentSchemas = node(node(document['components'], 'components')['schemas'], 'components.schemas');

function resolve(node: unknown): JsonNode {
  let current = node;
  for (;;) {
    if (!isNode(current)) throw new Error(`Not a schema: ${JSON.stringify(current)}`);
    const ref = current['$ref'];
    if (typeof ref !== 'string') return current;
    current = componentSchemas[ref.replace('#/components/schemas/', '')];
  }
}

// --- Our side: zod/mini internals, read only here -----------------------------------------------------------------

/** A field of a schema's definition (`type`, `shape`, `options`, `in`, `innerType`, `entries`, `values`…). */
function prop(schema: Schema, key: string): unknown {
  return Reflect.get(schema._zod.def, key);
}

function isSchema(value: unknown): value is Schema {
  return typeof value === 'object' && value !== null && '_zod' in value;
}

function child(schema: Schema, key: string): Schema | undefined {
  const value = prop(schema, key);
  return isSchema(value) ? value : undefined;
}

/** Without optional, default, nullable, readonly and pipe wrappers (a pipe reads as its input). */
function unwrap(schema: Schema): Schema {
  let current = schema;
  for (;;) {
    const type = prop(current, 'type');
    const wrapper = type === 'optional' || type === 'default' || type === 'nullable' || type === 'readonly';
    const inner = type === 'pipe' ? child(current, 'in') : wrapper ? child(current, 'innerType') : undefined;
    if (inner === undefined) return current;
    current = inner;
  }
}

function options(schema: Schema): readonly Schema[] {
  const list = prop(schema, 'options');
  return Array.isArray(list) ? list.filter(isSchema) : [];
}

/** An enum's values: a z.enum, a literal, or an open enum (a union of an enum and a string read as 'unknown'). */
function enumValues(schema: Schema): readonly unknown[] | null {
  const plain = unwrap(schema);
  const type = prop(plain, 'type');
  if (type === 'enum') {
    const entries = prop(plain, 'entries');
    return isNode(entries) ? Object.values(entries) : null;
  }
  if (type === 'literal') {
    const values = prop(plain, 'values');
    return Array.isArray(values) ? values : null;
  }
  if (type === 'union') {
    const first = options(plain)[0];
    return first === undefined ? null : enumValues(first);
  }
  return null;
}

function shape(schema: Schema): Record<string, Schema> | null {
  const plain = unwrap(schema);
  if (prop(plain, 'type') !== 'object') return null;
  const value = prop(plain, 'shape');
  if (!isNode(value)) return null;
  return Object.fromEntries(Object.entries(value).flatMap(([key, inner]) => (isSchema(inner) ? [[key, inner]] : [])));
}

/** Optional on the wire: left out, or read with a default when left out (`RedsysPublic.bizumRequest`, false). */
const isOptional = (schema: Schema): boolean => schema._zod.optin === 'optional' || schema._zod.optin === 'defaulted';

// --- The walk ----------------------------------------------------------------------------------------------------

/** What differs, as `path: what`. */
function compare(json: unknown, ours: Schema, at: string, issues: string[]): void {
  const node = resolve(json);
  const listed = Array.isArray(node['oneOf']) ? node['oneOf'] : Array.isArray(node['anyOf']) ? node['anyOf'] : null;
  // A union of objects (a union of primitives, such as a path's string | integer, has nothing to compare).
  const members = listed?.every((member) => resolve(member)['type'] === 'object') === true ? listed : null;
  if (members !== null) {
    const discriminator = isNode(node['discriminator']) ? node['discriminator']['propertyName'] : undefined;
    const ourMembers = prop(unwrap(ours), 'type') === 'union' ? options(unwrap(ours)) : [ours];
    for (const raw of members) {
      const member = resolve(raw);
      const field = typeof discriminator === 'string' ? discriminator : guessDiscriminator(member);
      const properties = isNode(member['properties']) ? member['properties'] : {};
      const values = field === undefined ? null : constValues(properties[field]);
      if (field === undefined || values === null) {
        issues.push(`${at}: a union member without a discriminator`);
        continue;
      }
      const match = ourMembers.find((candidate) => {
        const ourField = shape(candidate)?.[field];
        const ourValues = ourField === undefined ? null : enumValues(ourField);
        return ourValues !== null && values.every((value) => ourValues.includes(value));
      });
      const label = `${at}<${values.map(String).join('|')}>`;
      if (match === undefined) issues.push(`${label}: not read`);
      else compare(member, match, label, issues);
    }
    return;
  }
  if (Array.isArray(node['enum'])) {
    const ourValues = enumValues(ours);
    const theirs = node['enum'];
    const same = ourValues?.length === theirs.length && theirs.every((value) => ourValues.includes(value));
    if (!same) {
      issues.push(`${at}: enum ${JSON.stringify(theirs)} vs ${JSON.stringify(ourValues)}`);
    }
    return;
  }
  if (node['type'] === 'object' && isNode(node['properties'])) {
    const ourShape = shape(ours);
    if (ourShape === null) {
      issues.push(`${at}: not an object here`);
      return;
    }
    const required = new Set(Array.isArray(node['required']) ? node['required'] : []);
    for (const [key, property] of Object.entries(node['properties'])) {
      const mine = ourShape[key];
      if (mine === undefined) {
        issues.push(`${at}.${key}: not read`);
        continue;
      }
      if (required.has(key) && isOptional(mine)) issues.push(`${at}.${key}: required there, optional here`);
      if (!required.has(key) && !isOptional(mine)) issues.push(`${at}.${key}: optional there, required here`);
      compare(property, mine, `${at}.${key}`, issues);
    }
    for (const key of Object.keys(ourShape)) {
      if (!Object.hasOwn(node['properties'], key)) issues.push(`${at}.${key}: not in the contract`);
    }
    return;
  }
  if (node['type'] === 'array' && node['items'] !== undefined) {
    const element = child(unwrap(ours), 'element');
    if (element === undefined) issues.push(`${at}: not an array here`);
    else compare(node['items'], element, `${at}[]`, issues);
  }
}

function constValues(property: unknown): readonly unknown[] | null {
  if (!isNode(property)) return null;
  if (property['const'] !== undefined) return [property['const']];
  return Array.isArray(property['enum']) ? property['enum'] : null;
}

function guessDiscriminator(member: JsonNode): string | undefined {
  const properties = isNode(member['properties']) ? member['properties'] : {};
  return ['kind', 'type', 'method', 'code'].find((field) => constValues(properties[field]) !== null);
}

/**
 * Where quina differs on purpose. Each line: the path, and why.
 */
const DIFFERENCES: Readonly<Record<string, string>> = {
  'cancelOrder.body: not sent': 'a reason is for members; a customer cancels without one',
  'createOrder.body.paymentChoice: optional there, required here': 'required for customer orders',
  'createOrder.body.expectedTotalCents: optional there, required here': 'required for customer orders',
  'createOrder.body.handover<onTheSpot>: not read': 'members only',
  'createOrder.body.lines[]<customAmount>: not read': 'members only',
  'createOrder.body.lines[]<menuEntry>.giveAway: not read': 'members only',
  'createOrder.body.lines[]<menuEntry>.handOverNow: not read': 'members only: from the tray of a member at a table',
  'createOrder.body.atStationId: not read': 'members only: on the spot, from a station’s bar view',
  'updateMenuEntry.body.stationId: not read': 'outside a secret key’s scopes',
  'updateMenuEntry.body.categoryId: not read': 'outside a secret key’s scopes',
  'updateMenuEntry.body.customerVisible: not read': 'outside a secret key’s scopes',
  'updateMenuEntry.body.sortOrder: not read': 'outside a secret key’s scopes',
  'updateMenuEntry.body.vatRate: not read': 'outside a secret key’s scopes',
  'updateMenuEntry.body.alcohol: not read': 'outside a secret key’s scopes',
  'updateMenuEntry.body.allowNotes: not read': 'outside a secret key’s scopes',
  'updateMenuEntry.body.stockLinks: not read': 'members only: no secret key’s scope allows it',
  'getMenu.boards: not read': 'members only: how their quick-sale board is laid out',
  'getEvent.redsys.cardForm: not in the contract': 'ahead of the pin: AHEAD, below',
};
/** The members-only `history` of an order, wherever an order is. */
const MEMBERS_ONLY = '.history: not read';
/**
 * Required since comandes 6aebd48 (ADR 0011, the webhooks' `change`), read as optional wherever they are, so a
 * comandes still on an older build (production, until it's deployed) reads: a line then falls back to its product's
 * name (line-name.ts `orderLineName`), and a webhook without `change` is decided from its type.
 */
const OLDER_COMANDES = [
  '<menuEntry>.lineName: required there, optional here',
  '<menuEntry>.otherPicks: required there, optional here',
  '.data.change: required there, optional here',
  // Since b7981dc (ADR 0018); absent reads as `never`.
  '.payFirst: required there, optional here',
  // Since 21f4993; absent reads as `always`.
  '.askCashAmount: required there, optional here',
];
/** Members' details of a hold (who's going to collect it, the floor told again): the player shows neither. */
const HOLD_NOT_READ = ['.hold.collector: not read', '.hold.remindedAt: not read'];
const isDifference = (issue: string): boolean =>
  Object.hasOwn(DIFFERENCES, issue) ||
  issue.endsWith(MEMBERS_ONLY) ||
  HOLD_NOT_READ.some((suffix) => issue.endsWith(suffix)) ||
  OLDER_COMANDES.some((suffix) => issue.endsWith(suffix));

interface Operation {
  readonly operationId: string;
  readonly body?: unknown;
  readonly response?: unknown;
}

function operations(): readonly Operation[] {
  const paths = node(document['paths'], 'paths');
  return Object.values(paths).flatMap((item) =>
    isNode(item)
      ? Object.values(item).flatMap((operation): Operation[] => {
          if (!isNode(operation) || typeof operation['operationId'] !== 'string') return [];
          const content = (value: unknown, type: string): unknown => {
            if (!isNode(value) || !isNode(value['content'])) return undefined;
            const media = value['content'][type];
            return isNode(media) ? media['schema'] : undefined;
          };
          const responses = isNode(operation['responses']) ? operation['responses'] : {};
          const ok = Object.entries(responses).find(([status]) => status.startsWith('2'))?.[1];
          return [
            {
              operationId: operation['operationId'],
              body: content(operation['requestBody'], 'application/json'),
              response: content(ok, 'application/json'),
            },
          ];
        })
      : [],
  );
}

const RESPONSES: Readonly<Record<string, Schema>> = {
  getEvent: PublicEventSchema,
  getMenu: MenuSchema,
  getLegalTexts: LegalTextsSchema,
  listTables: TablesSchema,
  createCustomer: IssuedCustomerSchema,
  getMyCustomer: CustomerIdentitySchema,
  createOrder: OrderCreatedSchema,
  listOrders: OrderPageSchema,
  getOrder: OrderSchema,
  cancelOrder: OrderSchema,
  createOnlinePayment: OnlinePaymentSchema,
  createPaymentRedirect: PaymentRedirectSchema,
  requestBizumPayment: BizumRequestSchema,
  payOrderAtHandover: OrderSchema,
  setHandoverPayment: OrderSchema,
  updateMenuEntry: MenuEntrySchema,
  getSavedCard: SavedCardStateSchema,
  forgetSavedCard: NoContentSchema,
  paySavedCard: SavedCardPaymentSchema,
  createCardForm: CardFormSchema,
  payCardForm: CardFormPaymentSchema,
};
const BODIES: Readonly<Record<string, Schema>> = {
  createOrder: OrderCreateInputSchema,
  createPaymentRedirect: PaymentRedirectInputSchema,
  requestBizumPayment: BizumRequestInputSchema,
  payOrderAtHandover: PayAtHandoverInputSchema,
  setHandoverPayment: HandoverPaymentInputSchema,
  updateMenuEntry: MenuEntryPatchSchema,
  paySavedCard: SavedCardPaymentInputSchema,
  payCardForm: CardFormPaymentInputSchema,
};
const STREAMS = ['streamEvent', 'streamCustomerOrders'];
/**
 * Operations the contract marks for quina that quina doesn't call yet: no client method, and their answers and bodies
 * aren't mirrored. Each: the operationId, and why.
 */
const NOT_CALLED: Readonly<Record<string, string>> = {};
/**
 * Client methods ahead of the pin, because comandes has them on a branch and only its main can be pinned: each fails here
 * once the pin has it, to be taken out (with its lines in DIFFERENCES).
 */
const AHEAD: Readonly<Record<string, string>> = {
  createCardForm: 'comandes ADR 0021, on its branch card-form-on-our-page (23 Dec 2026)',
  payCardForm: 'comandes ADR 0021, on its branch card-form-on-our-page (23 Dec 2026)',
};
/** The same for the fields and problem codes that come with them (a charge nobody knows about yet). */
const AHEAD_FIELDS = ['<customerPhone>.confirming: not in the contract'];
const AHEAD_PROBLEMS: readonly string[] = ['amountChanged'];
const called = (operation: Operation): boolean => !Object.hasOwn(NOT_CALLED, operation.operationId);

test('the client has one method per quina operation of the contract, by operationId, but for NOT_CALLED', () => {
  const client = createComandesClient({ baseUrl: 'https://comandes.test/v1', clientKey: 'cpk_test', fetch: () => Promise.reject(new Error('unused')) });
  const ids = new Set(operations().map((operation) => operation.operationId));
  assert.deepEqual(
    Object.keys(client).filter((method) => !Object.hasOwn(AHEAD, method)).toSorted(),
    operations().filter(called).map((operation) => operation.operationId).toSorted(),
  );
  assert.deepEqual(
    Object.keys(NOT_CALLED).filter((operationId) => !ids.has(operationId)),
    [],
    'NOT_CALLED the contract no longer has',
  );
  assert.deepEqual(Object.keys(AHEAD).filter((operationId) => ids.has(operationId)), [], 'AHEAD the contract has by now');
});

test('every answer, request body, stream event, webhook and problem matches the contract, but for DIFFERENCES', () => {
  const issues: string[] = [];
  for (const operation of operations().filter(called)) {
    if (STREAMS.includes(operation.operationId)) continue;
    const response = RESPONSES[operation.operationId];
    assert.ok(response !== undefined && operation.response !== undefined, `${operation.operationId}'s answer`);
    compare(operation.response, response, operation.operationId, issues);
    const body = BODIES[operation.operationId];
    if (operation.body !== undefined) {
      if (body === undefined) issues.push(`${operation.operationId}.body: not sent`);
      else compare(operation.body, body, `${operation.operationId}.body`, issues);
    }
  }
  compare(componentSchemas['PublicStreamEvent'], PublicStreamEventSchema, 'PublicStreamEvent', issues);
  compare(componentSchemas['CustomerStreamEvent'], CustomerStreamEventSchema, 'CustomerStreamEvent', issues);
  compare(componentSchemas['WebhookPayload'], WebhookPayloadSchema, 'WebhookPayload', issues);
  compare(componentSchemas['Problem'], ProblemBodySchema, 'Problem', issues);

  const isAhead = (issue: string): boolean => AHEAD_FIELDS.some((suffix) => issue.endsWith(suffix));
  const unexpected = [...new Set(issues)].filter((issue) => !isDifference(issue) && !isAhead(issue));
  assert.deepEqual(unexpected, []);
  assert.deepEqual(AHEAD_FIELDS.filter((suffix) => !issues.some((issue) => issue.endsWith(suffix))), [], 'AHEAD_FIELDS the contract has by now');
  const stale = Object.keys(DIFFERENCES).filter((difference) => !issues.includes(difference));
  assert.deepEqual(stale, [], 'DIFFERENCES the contract no longer has');
});

test('every problem code has the contract’s HTTP status', () => {
  const problem = resolve(componentSchemas['Problem']);
  assert.ok(Array.isArray(problem['oneOf']));
  const statuses: Record<string, unknown> = {};
  for (const raw of problem['oneOf']) {
    const member = resolve(raw);
    const properties = isNode(member['properties']) ? member['properties'] : {};
    const code = constValues(properties['code'])?.[0];
    assert.ok(typeof code === 'string');
    statuses[code] = constValues(properties['status'])?.[0];
  }
  assert.deepEqual(statuses, Object.fromEntries(Object.entries(PROBLEM_STATUS).filter(([code]) => !AHEAD_PROBLEMS.includes(code))));
  assert.deepEqual(AHEAD_PROBLEMS.filter((code) => Object.hasOwn(statuses, code)), [], 'AHEAD_PROBLEMS the contract has by now');
});

test('the contract’s examples parse', () => {
  const read: Readonly<Record<string, Schema>> = {
    Availability: AvailabilitySchema,
    AvailabilityInput: AvailabilityInputSchema,
    HandoverInput: HandoverInputSchema,
    Illustration: IllustrationSchema,
    MenuEntryPatch: MenuEntryPatchSchema,
    OrderCreateInput: OrderCreateInputSchema,
    OrderLineInput: OrderLineInputSchema,
    OrderSummary: OrderSummarySchema,
    OrderWebhook: WebhookPayloadSchema,
    PublicEvent: PublicEventSchema,
    UnpaidOrderLimits: UnpaidOrderLimitsSchema,
  };
  let parsed = 0;
  for (const [name, schema] of Object.entries(read)) {
    const component = resolve(componentSchemas[name]);
    const examples = Array.isArray(component['examples']) ? component['examples'] : [];
    assert.ok(examples.length > 0, `${name} has no examples`);
    for (const example of examples) {
      const result = z.safeParse(schema, example);
      assert.ok(result.success, `${name}'s example ${JSON.stringify(example).slice(0, 160)}: ${JSON.stringify(result.error?.issues)}`);
      parsed += 1;
    }
  }
  assert.ok(parsed >= Object.keys(read).length);
});

test('the customer proof has the contract’s pattern, and its examples match', () => {
  const proof = resolve(componentSchemas['CustomerProof']);
  assert.equal(proof['pattern'], CUSTOMER_PROOF_PATTERN.source);
  const examples = Array.isArray(proof['examples']) ? proof['examples'] : [];
  assert.ok(examples.length > 0);
  for (const example of examples) assert.ok(typeof example === 'string' && CUSTOMER_PROOF_PATTERN.test(example));
});
