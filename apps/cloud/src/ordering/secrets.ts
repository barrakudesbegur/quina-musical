// comandes's two environments and the Worker's secrets for each (D401, D404). quina has one cloud, but comandes has a
// staging environment (development, quina's tests) and a production one (the 22 Dec «Assaig», the 27 Dec Quina), each
// with its own keys for quina's API client. The cloud holds both sets side by side, and the current Game's link picks
// one by its apiBase's host (link.ts environmentOf): the tech switches environments with Admin's «Proves» / «Producció»
// choice (and the event's id), never by swapping secrets.
//
// Production keeps the names the cloud had before staging got its own; staging's carry `_STAGING_`. Set with
// `wrangler secret put <name>`, never in wrangler.jsonc; `wrangler dev` reads them from .dev.vars, where the local mock
// (http on localhost, ORDERING_DEV_HOSTS) uses staging's. Pure.

/** comandes's environments: where quina's events live. */
export const COMANDES_ENVIRONMENTS = ['production', 'staging'] as const;
export type ComandesEnvironment = (typeof COMANDES_ENVIRONMENTS)[number];

/**
 * An environment's three secrets for quina's API client:
 * - `secretKey`: `csk_…`, the card entries' PATCH (D403);
 * - `webhookSecret`: `whsec_…`, verifies `POST /hooks/comandes`;
 * - `proofKey`: `cpr_…`, verifies a phone's customerProof at `/push/subscriptions`.
 */
export const SECRET_KINDS = ['secretKey', 'webhookSecret', 'proofKey'] as const;
export type SecretKind = (typeof SECRET_KINDS)[number];

/** Each environment's secret names, as `wrangler secret put` sets them. */
export const SECRET_NAMES = {
  production: { secretKey: 'COMANDES_SECRET_KEY', webhookSecret: 'COMANDES_WEBHOOK_SECRET', proofKey: 'COMANDES_PROOF_KEY' },
  staging: { secretKey: 'COMANDES_STAGING_SECRET_KEY', webhookSecret: 'COMANDES_STAGING_WEBHOOK_SECRET', proofKey: 'COMANDES_STAGING_PROOF_KEY' },
} as const satisfies Record<ComandesEnvironment, Record<SecretKind, string>>;

export type SecretName = (typeof SECRET_NAMES)[ComandesEnvironment][SecretKind];

/** The Worker's comandes secrets: any of them may be missing (a secret not put yet). */
export type ComandesSecretsEnv = Readonly<Partial<Record<SecretName, string>>>;

/** An environment's secret of one kind, or null when it isn't set (an empty value is none). */
export function comandesSecret(env: ComandesSecretsEnv, environment: ComandesEnvironment, kind: SecretKind): string | null {
  const value = env[SECRET_NAMES[environment][kind]];
  return value === undefined || value === '' ? null : value;
}
