// Ordering through comandes inside the GameRoom (D401, D403, D404): each Game's link, the card sale windows sent to
// comandes's card entries, and what phones (/ordering.json) and Admin (the «Comandes» panel) read. The GameRoom only
// calls in (game-room.ts, "ordering through comandes"): after an upload, a Game switch, a plan save, and from its alarm.
// Its I/O comes in as OrderingDeps, so Node tests run it with fakes; workerd tests run it in the real GameRoom.
//
// What it costs the GameRoom's Durable Object (the 30 Nov outage was its rows written): every write is one row of the
// `ordering` table (`link:<gameId>`, `sync`), counted with the GameRoom's own (its write guard and today's usage). A link
// saved is one row, a new Game's copy one, and each sync attempt one, plus one for the alarm when it failed in a way that
// may pass. A night of D192's 12 rounds is about 25 syncs: each round's Intro and its Bingo, nothing else (no landing,
// Check or Line changes a window). test/node/ordering-room.test.ts counts them. With the link off, nothing is written.
import { CARD_ENTRY_TYPES, type GamePlan, type GameRecord, type JournalEntry, type OrderingConfig } from '@quina/protocol';
import type { SecretKey } from '../../../../packages/comandes/index.ts';
import type { LinkAnswer, LinkSave, OrderingProblem, OrderingStatus } from './api.ts';
import { loadCardTypePrices, type CardTypePrices } from './card-types.ts';
import { eventName, isSecretKey, menuVariants, patchCardEntry, type EventCheck, type FetchFn, type MenuVariants, type RequestOutcome } from './comandes.ts';
import { ORDERING } from './config.ts';
import { OrderingLinkSchema, linkIssues, linkKey, type OrderingLink } from './link.ts';
import { saleWindows, type SaleWindows } from './sale-windows.ts';
import { EMPTY_SYNC, SyncStateSchema, afterAttempt, patchBody, stalePatches, waitingForRetry, wantedPatches, withoutRetry, type Attempted, type SyncState, type WantedPatch } from './sync.ts';

/** The Worker's settings for ordering: a secret and a var (wrangler.jsonc). */
export interface OrderingEnv {
  /** comandes's secret key, `csk_…` (`wrangler secret put COMANDES_SECRET_KEY`): one for both events. */
  COMANDES_SECRET_KEY?: string;
  /** The VAPID public key phones subscribe with (agent C's Web Push); absent, /ordering.json says `push: null`. */
  VAPID_PUBLIC_KEY?: string;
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
  secretKey(): string | null;
  vapidPublicKey(): string | null;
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

  constructor(deps: OrderingDeps) {
    this.deps = deps;
  }

  // ---- the GameRoom's hooks -------------------------------------------------------------------------------------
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
    this.kick();
  }

  /** The plan was saved: its rounds may have changed. */
  planChanged(): void {
    this.kick();
  }

  /**
   * The GameRoom's alarm went off: a retry that is due runs now. Answers when ordering next wants the alarm (a retry not
   * due yet, or the one this attempt left), or null.
   */
  async alarm(nowMs: number): Promise<number | null> {
    const retry = this.sync().retry;
    if (!retry) return null;
    if (retry.atMs > nowMs) return retry.atMs;
    await this.run('changed');
    return this.sync().retry?.atMs ?? null;
  }

  // ---- phones and Admin -----------------------------------------------------------------------------------------
  /** /ordering.json: the current Game's comandes event while its link is on. */
  config(): OrderingConfig {
    const { link } = this.currentLink();
    if (link?.enabled !== true) return { enabled: false };
    const vapidPublicKey = this.deps.vapidPublicKey();
    return { enabled: true, apiBase: link.apiBase, clientKey: link.clientKey, eventId: link.eventId, cardEntries: link.cardEntries, push: vapidPublicKey !== null && vapidPublicKey !== '' ? { vapidPublicKey } : null };
  }

  linkNow(): LinkAnswer {
    return this.currentLink();
  }

  /** Admin saves the current Game's link: checked, one row (none when it's the same), then a sync. */
  saveLink(body: unknown): LinkSave {
    const parsed = OrderingLinkSchema.safeParse(body);
    if (!parsed.success) return { ok: false, issues: linkIssues(parsed.error) };
    const link = parsed.data;
    const { gameId, link: before } = this.currentLink();
    if (JSON.stringify(before) !== JSON.stringify(link)) this.deps.store.write(linkKey(gameId), JSON.stringify(link));
    this.linkCache = { gameId, link };
    this.kick();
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
    if (this.secretKey() === null) problems.push({ code: 'noSecretKey' });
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
      event: link ? await this.eventCheck(link) : null,
      windows,
      problems,
      entries: CARD_ENTRY_TYPES.map((cardType) => ({ cardType, entryId: link?.cardEntries[cardType] ?? null, last: state.last[cardType] ?? null, pending: pending.has(cardType) })),
      retry: state.retry,
      syncing: this.running !== null,
    };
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
    const secretKey = this.secretKey();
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
    return patchCardEntry(this.deps.fetch, patch.target, keys, patchBody(patch.values, variantIds));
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

  /** The Worker's secret key, when it is one of comandes's (`csk_…`): anything else is as good as none. */
  private secretKey(): SecretKey | null {
    const key = this.deps.secretKey();
    return key !== null && isSecretKey(key) ? key : null;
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
