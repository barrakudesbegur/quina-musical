// The part of comandes's OpenAPI document that quina uses: the operations marked `x-comandes-quina`, every webhook
// (quina's cloud receives them), the unions quina reads whole (problems, stream events, webhook bodies), and the
// components and security schemes they reach. Pure, for the tests.

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export interface QuinaSubset {
  readonly openapi: unknown;
  readonly info: unknown;
  readonly servers: unknown;
  readonly paths: Record<string, Record<string, unknown>>;
  readonly webhooks: Record<string, unknown>;
  readonly components: { readonly schemas: Record<string, unknown>; readonly securitySchemes: Record<string, unknown> };
}

const SCHEMA_REF = '#/components/schemas/';
const METHODS = new Set(['get', 'put', 'post', 'patch', 'delete']);
const ROOTS = ['Problem', 'PublicStreamEvent', 'CustomerStreamEvent', 'WebhookPayload'];

/** Every `$ref` to a component schema anywhere inside `value`. */
function refsIn(value: unknown, into: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) refsIn(item, into);
    return;
  }
  if (!isRecord(value)) return;
  for (const [key, inner] of Object.entries(value)) {
    if (key === '$ref' && typeof inner === 'string' && inner.startsWith(SCHEMA_REF)) into.add(inner.slice(SCHEMA_REF.length));
    else refsIn(inner, into);
  }
}

function securityNames(operation: unknown, into: Set<string>): void {
  if (!isRecord(operation) || !Array.isArray(operation['security'])) return;
  for (const requirement of operation['security']) {
    if (isRecord(requirement)) for (const name of Object.keys(requirement)) into.add(name);
  }
}

export function extractQuinaSubset(document: Record<string, unknown>): QuinaSubset {
  const allPaths = isRecord(document['paths']) ? document['paths'] : {};
  const components = isRecord(document['components']) ? document['components'] : {};
  const allSchemas = isRecord(components['schemas']) ? components['schemas'] : {};
  const allSchemes = isRecord(components['securitySchemes']) ? components['securitySchemes'] : {};
  const webhooks = isRecord(document['webhooks']) ? document['webhooks'] : {};

  const paths: Record<string, Record<string, unknown>> = {};
  const wanted = new Set<string>();
  const schemes = new Set<string>();
  for (const [route, item] of Object.entries(allPaths)) {
    if (!isRecord(item)) continue;
    for (const [method, operation] of Object.entries(item)) {
      if (!METHODS.has(method) || !isRecord(operation) || operation['x-comandes-quina'] !== true) continue;
      paths[route] = { ...paths[route], [method]: operation };
      refsIn(operation, wanted);
      securityNames(operation, schemes);
    }
  }
  refsIn(webhooks, wanted);
  // The unions quina reads whole: every problem, each stream's events, any webhook body.
  for (const root of ROOTS) wanted.add(root);

  // Close over references between components.
  const schemas: Record<string, unknown> = {};
  const queue = [...wanted];
  for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
    if (Object.hasOwn(schemas, name)) continue;
    const schema = allSchemas[name];
    if (schema === undefined) throw new Error(`The contract references ${name}, which it doesn't define`);
    schemas[name] = schema;
    const inner = new Set<string>();
    refsIn(schema, inner);
    queue.push(...inner);
  }
  const sortedSchemas = Object.fromEntries(Object.keys(schemas).toSorted().map((name) => [name, schemas[name]]));
  const securitySchemes = Object.fromEntries(
    [...schemes].toSorted().flatMap((name) => (allSchemes[name] === undefined ? [] : [[name, allSchemes[name]]])),
  );
  return {
    openapi: document['openapi'],
    info: document['info'],
    servers: document['servers'],
    paths,
    webhooks,
    components: { schemas: sortedSchemas, securitySchemes },
  };
}
