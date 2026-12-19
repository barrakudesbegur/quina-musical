// The Admin API of ordering through comandes (D401, D403, D404), as zod schemas: the Worker checks Admin's bodies with
// them, and Admin's «Comandes» panel (apps/admin/ordering) checks the answers with the same ones, so the two never drift.
// Pure: it runs in the Worker, in Node and in the browser.
//
//   GET  /api/ordering/link    → LinkAnswer: the current Game's link (null: none yet)
//   PUT  /api/ordering/link    OrderingLink → LinkSave (400 with every issue)
//   POST /api/ordering/sync    → OrderingStatus, after sending both card entries again («Sincronitza ara»)
//   GET  /api/ordering/status  → OrderingStatus: the link, the windows as computed now, and the last PATCH results
//   GET  /api/ordering/choices?environment=production|staging[&eventId=evt_…] → Choices: its events, that event's menu
//   GET  /ordering.json        → protocol OrderingConfig, public (phones)
import * as z from 'zod';
import { CARD_ENTRY_TYPES, ROUND_KINDS } from '@quina/protocol';
import { OrderingLinkSchema } from './link.ts';
import type { SaleMoment, SaleWindow } from './sale-windows.ts';
import { COMANDES_ENVIRONMENTS, type SecretKind } from './secrets.ts';
import { EntryResultSchema, SaleAvailabilitySchema } from './sync.ts';

export { OrderingLinkSchema, type OrderingLink } from './link.ts';

export const SaleMomentSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('playing'), round: z.number().int(), roundKind: z.enum(ROUND_KINDS), cardType: z.string() }),
  z.object({ kind: z.literal('between'), comingRound: z.number().int() }),
  z.object({ kind: z.literal('over') }),
]) satisfies z.ZodType<SaleMoment>;

export const SaleWindowSchema = z.object({
  cardType: z.string(),
  why: z.enum(['onSale', 'playing', 'noRoundsLeft', 'over']),
  availability: SaleAvailabilitySchema,
  priceRound: z.number().int().nullable(),
  priceCents: z.number().int().nullable(),
  priceLabel: z.string().nullable(),
}) satisfies z.ZodType<SaleWindow>;

/** GET /api/ordering/link. `gameId`: the current Game (null before the laptop's first; a link saved then is the first Game's). */
export const LinkAnswerSchema = z.object({ gameId: z.string().nullable(), link: OrderingLinkSchema.nullable() });
export type LinkAnswer = z.output<typeof LinkAnswerSchema>;

/** PUT /api/ordering/link's answer: saved for the current Game, or refused (400) with each issue on a line. */
export const LinkSaveSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), gameId: z.string().nullable(), link: OrderingLinkSchema }),
  z.object({ ok: z.literal(false), issues: z.array(z.string()) }),
]);
export type LinkSave = z.output<typeof LinkSaveSchema>;

/** Why the windows can't be sent, or can only be sent in part. */
export const OrderingProblemSchema = z.discriminatedUnion('code', [
  /** No Game plan in the cloud: no rounds, so no windows. */
  z.object({ code: z.literal('noPlan') }),
  /** The Worker has no secret key (`csk_…`) for the link's comandes environment (secrets.ts SECRET_NAMES): nothing can be sent. */
  z.object({ code: z.literal('noSecretKey'), environment: z.enum(COMANDES_ENVIRONMENTS) }),
  /** card-types.json couldn't be read: every price is unknown (availability is still sent). */
  z.object({ code: z.literal('cardTypes'), detail: z.string() }),
  /** card-types.json has no price for this type: its price isn't sent. */
  z.object({ code: z.literal('noPrice'), cardType: z.string() }),
]);
export type OrderingProblem = z.output<typeof OrderingProblemSchema>;

/** The link's event as comandes says: its name, `status` (draft, open, closed: only open takes orders) and whether customers are paused. */
export const EventCheckSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), name: z.string(), status: z.string(), paused: z.boolean() }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);

const failed = z.object({ ok: z.literal(false), error: z.string() });

/** GET /api/ordering/choices: what Admin offers by name instead of ids. */
export const ChoicesSchema = z.object({
  /** The environment's events, newest first (comandes's `GET /events/summaries`, with its secret key). */
  events: z.discriminatedUnion('ok', [
    z.object({
      ok: z.literal(true),
      events: z.array(z.object({ id: z.string(), name: z.string(), status: z.string(), startsAt: z.string().nullable(), paused: z.boolean() })),
    }),
    failed,
  ]),
  /** The asked event's menu entries players see, in menu order (null: no event asked). */
  menu: z
    .discriminatedUnion('ok', [
      z.object({
        ok: z.literal(true),
        entries: z.array(z.object({ id: z.string(), name: z.string(), category: z.string(), illustration: z.string().nullable(), priceCents: z.number().int().nullable() })),
      }),
      failed,
    ])
    .nullable(),
});
export type Choices = z.output<typeof ChoicesSchema>;

/**
 * The link's comandes environment, as its apiBase's host names it (link.ts environmentOf), and whether the Worker has
 * each of that environment's secrets (secrets.ts; the secret key counts only when it is a `csk_…` one). Never a value.
 */
export const EnvironmentStatusSchema = z.object({
  name: z.enum(COMANDES_ENVIRONMENTS),
  secrets: z.object({ secretKey: z.boolean(), webhookSecret: z.boolean(), proofKey: z.boolean() }) satisfies z.ZodType<Record<SecretKind, boolean>>,
});
export type EnvironmentStatus = z.output<typeof EnvironmentStatusSchema>;

/** One card entry's sync: its comandes id, its last attempt, and whether the windows want something comandes doesn't have yet. */
export const EntryStatusSchema = z.object({
  cardType: z.enum(CARD_ENTRY_TYPES),
  entryId: z.string().nullable(),
  last: EntryResultSchema.nullable(),
  pending: z.boolean(),
});

/** GET /api/ordering/status and POST /api/ordering/sync. */
export const OrderingStatusSchema = z.object({
  nowMs: z.number(),
  gameId: z.string().nullable(),
  link: OrderingLinkSchema.nullable(),
  /** The link's comandes environment and its secrets (null: no link, or an apiBase this cloud can't use). */
  environment: EnvironmentStatusSchema.nullable(),
  /** The comandes event the link names, as comandes says (null: no link to check). */
  event: EventCheckSchema.nullable(),
  /** The windows now (null without a plan). */
  windows: z.object({ moment: SaleMomentSchema, windows: z.array(SaleWindowSchema) }).nullable(),
  problems: z.array(OrderingProblemSchema),
  entries: z.array(EntryStatusSchema),
  /** The next retry, after `attempt` failures in a row. */
  retry: z.object({ attempt: z.number().int(), atMs: z.number() }).nullable(),
  /** A sync is on its way now. */
  syncing: z.boolean(),
  /**
   * The phones' /ordering.json in D1 (the GameRoom's mirror): `behind` while D1 refuses the current config, which is
   * retried every 30 s, since `sinceMs` (the first refusal in a row; null when not behind).
   */
  configMirror: z.object({ behind: z.boolean(), sinceMs: z.number().nullable() }),
  /** This cloud takes comandes on plain http at localhost (ORDERING_DEV_HOSTS: `wrangler dev` and the tests only). */
  devHosts: z.boolean(),
});
export type OrderingStatus = z.output<typeof OrderingStatusSchema>;
