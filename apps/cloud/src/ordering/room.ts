// Ordering through comandes inside the GameRoom (D401, D403, D404): each Game's link, the card sale windows sent to
// comandes's card entries, the phones' /ordering.json mirrored into D1, and what Admin (the «Comandes» panel) reads. The
// GameRoom only calls in (game-room.ts, "ordering through comandes"): after an upload, a Game switch, a plan save, on
// every call into it, and from its alarm. Its I/O comes in as OrderingDeps, so Node tests run it with fakes; workerd
// tests run it in the real GameRoom.
//
// What it costs the GameRoom's Durable Object (the 30 Nov outage was its rows written): every write is one row of the
// `ordering` table (`link:<gameId>`, `sync`), counted with the GameRoom's own (its write guard and today's usage). A link
// saved is one row, a new Game's copy one, and each sync attempt one, plus one for the alarm when it failed in a way that
// may pass. A night of D192's 12 rounds is about 25 syncs: each round's Intro and its Bingo, nothing else (no landing,
// Check or Line changes a window). test/node/ordering-room.test.ts counts them. With the link off, nothing is written.
//
// The phones' config (public-config.ts) is D1's, not the Durable Object's: the Worker serves /ordering.json from D1's
// `ordering_config` row and never wakes the GameRoom for it. The GameRoom writes that row when the current Game's config
// changes (a link save, a new Game, Admin's resume): one D1 row written per change, none when it's the same, and on
// each wake one statement that writes nothing unless the row is behind. D1 failing never fails a link save: the mirror is
// tried again on every later call into the GameRoom (at most every configRetryMs) and on its alarm, which it sets for
// that (one Durable Object row each, only while D1 refuses).
import { CARD_ENTRY_TYPES, type GamePlan, type GameRecord, type JournalEntry } from '@quina/protocol';
import type { SecretKey } from '../../../../packages/comandes/index.ts';
import type { EnvironmentStatus, LinkAnswer, LinkSave, OrderingProblem, OrderingStatus } from './api.ts';
import { loadCardTypePrices, type CardTypePrices } from './card-types.ts';
import { eventName, isSecretKey, menuVariants, patchCardEntry, type EventCheck, type FetchFn, type MenuVariants, type RequestOutcome } from './comandes.ts';
import { ORDERING } from './config.ts';
import { OrderingLinkSchema, apiBaseProblem, environmentOf, linkIssues, linkKey, type OrderingLink } from './link.ts';
import { publicConfigOf } from './public-config.ts';
import { saleWindows, type SaleWindows } from './sale-windows.ts';
import type { ComandesEnvironment, ComandesSecretsEnv, SecretKind } from './secrets.ts';
import { EMPTY_SYNC, SyncStateSchema, afterAttempt, patchBody, stalePatches, waitingForRetry, wantedPatches, withoutRetry, type Attempted, type SyncState, type WantedPatch } from './sync.ts';

/**
 * The Worker's settings for ordering: comandes's secrets for each environment (secrets.ts: the link's apiBase picks
 * which), and the dev hosts' switch.
 */
export interface OrderingEnv extends ComandesSecretsEnv {
  /** `true` takes comandes on plain http at localhost (link.ts): `wrangler dev` and the tests set it, never wrangler.jsonc. */
  ORDERING_DEV_HOSTS?: string;
}

/** The GameRoom's `ordering` table, as rows of JSON text by key. `write` throws when SQLite refuses it. */
export interface OrderingStore {
  read(key: string): string | null;
  write(key: string, body: string): void;
}

export interface OrderingDeps {
  store: OrderingStore;
  /** The current Game's record (null before the laptop's first Game). */
  game(): GameRecord | null;
  plan(): GamePlan | null;
  /** A static file of the Worker's (its assets binding): card-types.json. */
  fetchAsset(path: string): Promise<Response>;
  /** Requests to comandes. */
  fetch: FetchFn;
  /** One of the Worker's comandes secrets (secrets.ts comandesSecret), or null when it isn't set. */
  secret(environment: ComandesEnvironment, kind: SecretKind): string | null;
  /** Whether comandes may be on this machine (link.ts devHostsOf). */
  devHosts(): boolean;
  /** The phones' config as JSON (public-config.ts), into D1's row; throws when D1 refuses it. */
  publishConfig(json: string): Promise<void>;
  /** The GameRoom's alarm at `atMs`, unless it is already set sooner (it shares it with the laptop's silence check). */
  scheduleAlarm(atMs: number): Promise<void>;
  /** Keep the GameRoom from being evicted until the promise settles (DurableObjectState.waitUntil). */
  waitUntil(promise: Promise<unknown>): void;
  now(): number;
  /** [0, 1): the retries' jitter. */
  random(): number;
  /** A failure, rate-limited by kind (the GameRoom's logEvery). */
  log(kind: string, line: string): void;
}

/** The journal entries that can move a sale window (sale-windows.ts saleMoment reads the scene, the round, its intro and its winners). */
const SALE_ENTRY_KINDS: ReadonlySet<JournalEntry['kind']> = new Set(['scene.changed', 'round.started', 'round.resumed', 'claim.decided']);

const SYNC_KEY = 'sync';

type RunMode = 'changed' | 'force';

export class OrderingRoom {
  private readonly deps: OrderingDeps;
  /** The current Game's link, as last read or saved (memory only: a wake reads it again). */
  private linkCache: { gameId: string | null; link: OrderingLink | null } | null = null;
  private syncCache: SyncState | null = null;
  /** card-types.json's prices: read once per wake (assets change only with a deploy, which starts a new GameRoom). */
  private prices: Promise<CardTypePrices> | null = null;
  private eventCache: { key: string; atMs: number; check: Extract<EventCheck, { ok: true }> } | null = null;
  /** The event's card entries' variants, from its menu: read once per wake, and again after a PATCH comandes refused. */
  private variantCache: { key: string; variants: ReadonlyMap<string, readonly string[]> } | null = null;
  /** The sync on its way, and what to do once it's done: nothing, look again, or send everything again. */
  private running: Promise<void> | null = null;
  private again: RunMode | null = null;
  /** The phones' config as D1's row holds it, as far as this wake knows (null: not known yet). */
  private published: string | null = null;
  /** The mirror on its way. */
  private publishing: Promise<void> | null = null;
  /** When the mirror is next tried by a call into the GameRoom: 0 at a wake (at once), null once D1 has it. */
  private publishDueMs: number | null = 0;
  /** Since when D1 has refused the mirror (the first refusal in a row), or null: Admin's «Els mòbils encara no ho veuen». */
  private mirrorFailingSinceMs: number | null = null;

  constructor(deps: OrderingDeps) {
    this.deps = deps;
  }

  // ---- the GameRoom's hooks -------------------------------------------------------------------------------------
  /**
   * The GameRoom woke, or something called into it (the Worker, a socket opening, the alarm): the phones' config goes to
   * D1 when this wake hasn't put it there yet, at once after a wake, then at most every configRetryMs while D1 refuses it.
   */
  called(): void {
    if (this.publishing !== null || this.publishDueMs === null || this.deps.now() < this.publishDueMs) return;
    this.deps.waitUntil(this.publish());
  }

  /** The laptop's entries were stored: a sync when one of them can move a window. */
  journalled(entries: readonly JournalEntry[]): void {
    if (entries.some((e) => SALE_ENTRY_KINDS.has(e.kind))) this.kick();
  }

  /**
   * The GameRoom moved from Game `from` to `to`. A Game the cloud has no link for starts with `from`'s, kept as its own
   * (one row), so a rehearsal's later Games go on ordering from the same event until the tech changes it (D404).
   */
  gameSwitched(from: string | null, to: string): void {
    this.linkCache = null;
    if (from === to) return;
    if (this.deps.store.read(linkKey(to)) === null) {
      const inherited = this.readLink(from);
      if (inherited) {
        try {
          this.deps.store.write(linkKey(to), JSON.stringify(inherited));
        } catch (error) {
          this.deps.log('ordering link copy', `Game ${to} didn't get Game ${from ?? '(none)'}'s comandes link (Admin can save it): ${errorText(error)}`);
        }
      }
    }
    this.deps.waitUntil(this.publish());
    this.kick();
  }

  /** The plan was saved: its rounds may have changed. */
  planChanged(): void {
    this.kick();
  }

  /**
   * The GameRoom's alarm went off: the phones' config goes to D1 if it's owed, and a sync retry that is due runs now.
   * Answers when ordering next wants the alarm (a retry not due yet, or the one these attempts left), or null.
   */
  async alarm(nowMs: number): Promise<number | null> {
    if (this.publishDueMs !== null) await this.publish();
    const retry = this.sync().retry;
    if (retry && retry.atMs <= nowMs) await this.run('changed');
    const next = Math.min(this.sync().retry?.atMs ?? Number.POSITIVE_INFINITY, this.publishDueMs ?? Number.POSITIVE_INFINITY);
    return Number.isFinite(next) ? next : null;
  }

  // ---- Admin ----------------------------------------------------------------------------------------------------
  linkNow(): LinkAnswer {
    return this.currentLink();
  }

  /**
   * Admin saves the current Game's link: checked, one row (none when it's the same), then a sync. Answers once the
   * phones' config is in D1 (so the Worker's purge of its cached copy that follows serves the new one), or D1 refused it
   * (saved all the same; the mirror tries again later).
   */
  async saveLink(body: unknown): Promise<LinkSave> {
    const parsed = OrderingLinkSchema.safeParse(body);
    if (!parsed.success) return { ok: false, issues: linkIssues(parsed.error) };
    const link = parsed.data;
    const hostProblem = apiBaseProblem(link.apiBase, this.deps.devHosts());
    if (hostProblem !== null) return { ok: false, issues: [`apiBase: ${hostProblem}`] };
    const { gameId, link: before } = this.currentLink();
    if (JSON.stringify(before) !== JSON.stringify(link)) this.deps.store.write(linkKey(gameId), JSON.stringify(link));
    this.linkCache = { gameId, link };
    this.kick();
    await this.publish();
    return { ok: true, gameId, link };
  }

  /** Admin's «Sincronitza ara»: both entries sent again, whatever comandes last took; answers once that's done. */
  async syncNow(): Promise<OrderingStatus> {
    await this.run('force');
    return this.status();
  }

  async status(): Promise<OrderingStatus> {
    const { gameId, link } = this.currentLink();
    const plan = this.deps.plan();
    const state = this.sync();
    const problems: OrderingProblem[] = [];
    const environment = this.environmentStatus(link);
    if (environment !== null && !environment.secrets.secretKey) problems.push({ code: 'noSecretKey', environment: environment.name });
    let windows: SaleWindows | null = null;
    if (!plan) problems.push({ code: 'noPlan' });
    else {
      const prices = await this.cardTypePrices();
      if (!prices.ok) problems.push({ code: 'cardTypes', detail: prices.problem });
      else for (const cardType of CARD_ENTRY_TYPES) if ((prices.prices.get(cardType)?.priceCents ?? null) === null) problems.push({ code: 'noPrice', cardType });
      windows = this.windowsFor(plan, prices);
    }
    const pending = new Set(link?.enabled === true && windows !== null ? stalePatches(wantedPatches(link, windows.windows), state).map((p) => p.cardType) : []);
    return {
      nowMs: this.deps.now(),
      gameId,
      link,
      environment,
      event: link ? await this.eventCheck(link) : null,
      windows,
      problems,
      entries: CARD_ENTRY_TYPES.map((cardType) => ({ cardType, entryId: link?.cardEntries[cardType] ?? null, last: state.last[cardType] ?? null, pending: pending.has(cardType) })),
      retry: state.retry,
      syncing: this.running !== null,
      configMirror: { behind: this.mirrorFailingSinceMs !== null, sinceMs: this.mirrorFailingSinceMs },
      devHosts: this.deps.devHosts(),
    };
  }

  // ---- the phones' config in D1 --------------------------------------------------------------------------------
  /**
   * One mirror at a time: a call while one is on its way waits for it, and it puts the config as it is after each write,
   * so the latest always goes last. Never throws: D1 refusing it is logged, and the mirror is due again in configRetryMs
   * (on the alarm, set for that, or the next call into the GameRoom).
   */
  private publish(): Promise<void> {
    if (this.publishing !== null) return this.publishing;
    if (this.wantedConfig() === this.published) {
      this.publishDueMs = null;
      return Promise.resolve();
    }
    const publishing = this.publishLoop();
    this.publishing = publishing;
    return publishing;
  }

  private async publishLoop(): Promise<void> {
    try {
      for (let wanted = this.wantedConfig(); wanted !== this.published; wanted = this.wantedConfig()) {
        await this.deps.publishConfig(wanted);
        this.published = wanted;
      }
      this.publishDueMs = null;
      this.mirrorFailingSinceMs = null;
      this.publishing = null;
    } catch (error) {
      this.publishing = null;
      this.mirrorFailingSinceMs ??= this.deps.now();
      const dueMs = this.deps.now() + ORDERING.configRetryMs;
      this.publishDueMs = dueMs;
      this.deps.log('ordering config', `the phones' ordering config wasn't written to D1 (tried again within ${String(ORDERING.configRetryMs / 1000)} s): ${errorText(error)}`);
      try {
        await this.deps.scheduleAlarm(dueMs);
      } catch (alarmError) {
        this.deps.log('ordering config alarm', `no alarm for the ordering config's retry (the next call into the GameRoom tries it): ${errorText(alarmError)}`);
      }
    }
  }

  private wantedConfig(): string {
    return JSON.stringify(publicConfigOf(this.currentLink().link));
  }

  // ---- the sync ---------------------------------------------------------------------------------------------------
  /** A sync in the background (kept alive with waitUntil). */
  private kick(): void {
    this.deps.waitUntil(this.run('changed'));
  }

  /**
   * One sync at a time: a call while one is on its way makes it look again once it's done (with the windows as they are
   * then), so the latest wanted values always go last. `force` sends every entry, not only the ones that differ.
   */
  private run(mode: RunMode): Promise<void> {
    if (this.running) {
      if (this.again !== 'force') this.again = mode;
      return this.running;
    }
    const running = this.loop(mode).finally(() => {
      this.running = null;
    });
    this.running = running;
    return running;
  }

  private async loop(first: RunMode): Promise<void> {
    let mode: RunMode | null = first;
    while (mode !== null) {
      try {
        await this.attempt(mode === 'force');
      } catch (error) {
        this.deps.log('ordering sync', `the card entries' sync failed: ${errorText(error)}`);
      }
      mode = this.again;
      this.again = null;
    }
  }

  private async attempt(force: boolean): Promise<void> {
    const state = this.sync();
    const { link } = this.currentLink();
    const secretKey = link ? this.secretKey(link) : null;
    const plan = this.deps.plan();
    if (link?.enabled !== true || secretKey === null || !plan) {
      this.settle(state);
      return;
    }
    const windows = this.windowsFor(plan, await this.cardTypePrices());
    const wanted = wantedPatches(link, windows.windows);
    const todo = force ? wanted : stalePatches(wanted, state);
    if (todo.length === 0) {
      this.settle(state);
      return;
    }
    if (!force && waitingForRetry(state, todo, this.deps.now())) return;
    const keys = { clientKey: link.clientKey, secretKey };
    const menu = todo.some((p) => p.values.priceCents !== null) ? await this.variants(link) : null;
    const attempted: Attempted[] = await Promise.all(todo.map(async (patch: WantedPatch) => ({ patch, outcome: await this.send(patch, menu, keys) })));
    if (attempted.some((a) => !a.outcome.ok)) this.variantCache = null;
    const next = afterAttempt(this.sync(), attempted, this.deps.now(), () => this.deps.random());
    this.saveSync(next);
    for (const { patch, outcome } of attempted) {
      if (!outcome.ok) this.deps.log(`ordering patch ${patch.cardType}`, `comandes didn't take card entry ${patch.target.entryId} (${patch.cardType}): ${outcome.error}${outcome.transient ? '; retried' : ''}`);
    }
    if (next.retry) await this.deps.scheduleAlarm(next.retry.atMs);
  }

  /** One entry's PATCH. A price names the entry's variants, so an entry that isn't on the event's menu can't be priced. */
  private async send(patch: WantedPatch, menu: MenuVariants | null, keys: { clientKey: OrderingLink['clientKey']; secretKey: SecretKey }): Promise<RequestOutcome> {
    let variantIds: readonly string[] = [];
    if (patch.values.priceCents !== null && menu) {
      if (!menu.ok) return menu;
      const found = menu.variants.get(patch.target.entryId);
      if (!found) return { ok: false, status: null, error: `${patch.target.entryId} is not on the event's menu (a wrong id, or not visible to customers)`, transient: false, retryAfterMs: null };
      variantIds = found;
    }
    return patchCardEntry(this.deps.fetch, patch.target, keys, patchBody(patch.values, variantIds), this.deps.devHosts());
  }

  /** The event's card entries' variants (its menu), kept for the wake. */
  private async variants(link: OrderingLink): Promise<MenuVariants> {
    const key = JSON.stringify([link.apiBase, link.eventId, link.clientKey]);
    if (this.variantCache?.key === key) return { ok: true, variants: this.variantCache.variants };
    const menu = await menuVariants(this.deps.fetch, link.apiBase, link.eventId, { clientKey: link.clientKey });
    if (menu.ok) this.variantCache = { key, variants: menu.variants };
    return menu;
  }

  /** Nothing to send: a retry still due is dropped (written only when there was one). */
  private settle(state: SyncState): void {
    if (state.retry) this.saveSync(withoutRetry(state));
  }

  private windowsFor(plan: GamePlan, prices: CardTypePrices): SaleWindows {
    return saleWindows({ plan, record: this.deps.game(), cardTypes: CARD_ENTRY_TYPES, prices: prices.ok ? prices.prices : new Map() });
  }

  /** The link's comandes environment (its apiBase's host), or null when this cloud can't use its apiBase. */
  private environment(link: OrderingLink): ComandesEnvironment | null {
    return environmentOf(link.apiBase, this.deps.devHosts());
  }

  /**
   * The secret key of the link's environment, when it is one of comandes's (`csk_…`): anything else is as good as none,
   * and so is any key for an apiBase that is no environment of this cloud's.
   */
  private secretKey(link: OrderingLink): SecretKey | null {
    const environment = this.environment(link);
    const key = environment === null ? null : this.deps.secret(environment, 'secretKey');
    return key !== null && isSecretKey(key) ? key : null;
  }

  /** Admin's view of the link's environment: which one, and whether each of its secrets is set (never their values). */
  private environmentStatus(link: OrderingLink | null): EnvironmentStatus | null {
    const name = link ? this.environment(link) : null;
    if (!link || name === null) return null;
    const isSet = (kind: SecretKind) => this.deps.secret(name, kind) !== null;
    return { name, secrets: { secretKey: this.secretKey(link) !== null, webhookSecret: isSet('webhookSecret'), proofKey: isSet('proofKey') } };
  }

  private cardTypePrices(): Promise<CardTypePrices> {
    this.prices ??= loadCardTypePrices((path) => this.deps.fetchAsset(path));
    return this.prices;
  }

  // ---- storage ------------------------------------------------------------------------------------------------------
  private currentLink(): { gameId: string | null; link: OrderingLink | null } {
    const gameId = this.deps.game()?.gameId ?? null;
    if (this.linkCache?.gameId !== gameId) this.linkCache = { gameId, link: this.readLink(gameId) };
    return this.linkCache;
  }

  private readLink(gameId: string | null): OrderingLink | null {
    const body = this.deps.store.read(linkKey(gameId));
    if (body === null) return null;
    const parsed = OrderingLinkSchema.safeParse(parseJson(body));
    if (parsed.success) return parsed.data;
    this.deps.log('ordering link read', `Game ${gameId ?? '(none)'}'s stored comandes link doesn't pass the check, read as none: ${linkIssues(parsed.error).join('; ')}`);
    return null;
  }

  private sync(): SyncState {
    if (this.syncCache) return this.syncCache;
    const body = this.deps.store.read(SYNC_KEY);
    const parsed = body === null ? null : SyncStateSchema.safeParse(parseJson(body));
    this.syncCache = parsed?.success === true ? parsed.data : EMPTY_SYNC;
    return this.syncCache;
  }

  /** The new state, in memory whatever happens; a refused write is logged (a wake then sends again: harmless). */
  private saveSync(state: SyncState): void {
    this.syncCache = state;
    try {
      this.deps.store.write(SYNC_KEY, JSON.stringify(state));
    } catch (error) {
      this.deps.log('ordering sync save', `the card entries' sync state wasn't saved (kept in memory): ${errorText(error)}`);
    }
  }

  /** Which event the link names, as comandes says, kept for a while when it answered. */
  private async eventCheck(link: OrderingLink): Promise<EventCheck> {
    const key = JSON.stringify([link.apiBase, link.eventId, link.clientKey]);
    const now = this.deps.now();
    if (this.eventCache?.key === key && now - this.eventCache.atMs < ORDERING.eventNameTtlMs) return this.eventCache.check;
    const check = await eventName(this.deps.fetch, link.apiBase, link.eventId, { clientKey: link.clientKey });
    if (check.ok) this.eventCache = { key, atMs: now, check };
    return check;
  }
}

function parseJson(text: string): unknown {
  try {
    const value: unknown = JSON.parse(text);
    return value;
  } catch {
    return null;
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
