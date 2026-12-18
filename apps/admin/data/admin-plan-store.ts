// Where Admin keeps the Game plan. It wraps a shared PlanStore (ui/data/plan-store.ts: localStorage today,
// the cloud later) and adds two things Admin needs:
// - Inline logos. The shared validator only accepts an upload's path (LOGO_PATH_RE) as a logo, so a plan
//   carrying data URLs would be refused when written. planForStorage keeps them in a side store (by sponsor id)
//   and stores the plan with `logo: null` for them; load() puts them back. The cloud uploads them on save.
// - Defined failures. save() never throws: it reports a full storage (big logos), storage the browser
//   refuses (private mode), or anything else, so the page can keep the draft and say why.
import type { GamePlan } from '../../../packages/ui/plan.ts';
import { LocalPlanStore, type PlanStore } from '../../../packages/ui/data/plan-store.ts';
import { CloudPlanStore, listMedia, planFromHistory, planHistory, uploadMedia, uploadMediaJxl, type FetchLike, type MediaList, type MediaResult, type PlanHistoryItem, type PlanLoad, type PlanVersion } from '../../../packages/ui/data/cloud-plan.ts';
import { isLocalHost } from '../../../packages/ui/client/endpoints.ts';
import { relayTokenForPage } from '../../../packages/ui/client/pairing.ts';
import { isInlineLogo, planForStorage, planFromStorage } from '../logic/plan-check.ts';
import { MANAGE_CONFIG } from '../config.ts';

export interface LogoStore {
  load(): Record<string, string>;
  /** Replaces every stored logo. May throw (a full storage). */
  save(logos: Record<string, string>): void;
}

/** `stale`: the cloud or the relay refused the save because its plan changed since this page loaded it. */
export type SaveFailure = 'quota' | 'stale' | 'error';
/**
 * `saved`: the plan as the store kept it, when that differs from what was sent (cloud: logos became paths).
 * `savedAtMs`: the cloud's or the relay's version of it, the base of the next save (absent: a local store).
 */
export type SaveResult = { ok: true; saved?: GamePlan; savedAtMs?: PlanVersion } | { ok: false; reason: SaveFailure; detail: string };

/** A full localStorage, in every browser's spelling. */
export function isQuotaError(e: unknown): boolean {
  if (typeof e !== 'object' || e === null) return false;
  const { name, code } = e as { name?: unknown; code?: unknown };
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014;
}

/** Whether this browser lets the page write localStorage (private modes and blocked site data don't). */
export function storageWritable(): boolean {
  try {
    const probe = 'quina.manage.probe';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

export class LocalLogoStore implements LogoStore {
  private readonly key: string;

  constructor(key: string = MANAGE_CONFIG.storage.logos) {
    this.key = key;
  }

  load(): Record<string, string> {
    try {
      const raw = localStorage.getItem(this.key);
      const json: unknown = raw ? JSON.parse(raw) : {};
      if (typeof json !== 'object' || json === null || Array.isArray(json)) return {};
      return Object.fromEntries(Object.entries(json).filter((e): e is [string, string] => typeof e[1] === 'string'));
    } catch {
      return {};
    }
  }

  save(logos: Record<string, string>): void {
    if (Object.keys(logos).length) localStorage.setItem(this.key, JSON.stringify(logos));
    else localStorage.removeItem(this.key);
  }
}

/** Demo mode and tests: nothing leaves the page. */
export class MemoryPlanStore implements PlanStore {
  private plan: GamePlan | null;
  private readonly listeners = new Set<(plan: GamePlan | null) => void>();

  constructor(plan: GamePlan | null = null) {
    this.plan = plan;
  }

  load(): GamePlan | null {
    return this.plan;
  }

  save(plan: GamePlan): void {
    this.plan = plan;
    for (const l of this.listeners) l(plan);
  }

  subscribe(listener: (plan: GamePlan | null) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }
}

export class MemoryLogoStore implements LogoStore {
  private logos: Record<string, string> = {};

  load(): Record<string, string> {
    return { ...this.logos };
  }

  save(logos: Record<string, string>): void {
    this.logos = { ...logos };
  }
}

/**
 * Where saves end up:
 * - `cloud`: the cloud's /api/plan, when Admin is served from the cloud hostname;
 * - `relay`: the show laptop's relay (/api/plan, plan B with or without the cloud), when Admin is served by
 *   the laptop or a device paired with it. The relay pushes every save to every screen at once and, when the
 *   cloud is back, the newest save wins there. Logos not uploaded yet stay in this browser until the cloud
 *   takes them (the relay has no media upload);
 * - `local`: this browser's storage (a laptop page whose relay is too old for /api/plan);
 * - `demo`: nowhere beyond the page;
 * - `unavailable`: nowhere, because the browser refuses storage, and the page must say so.
 */
export type StoreKind = 'cloud' | 'relay' | 'local' | 'demo' | 'unavailable';

export class AdminPlanStore {
  readonly plans: PlanStore;
  readonly logos: LogoStore;
  readonly kind: StoreKind;
  /** Set for `cloud` and `relay`: saves go through it. Cloud: logos are uploaded as media first. */
  readonly cloud: CloudPlanStore | null;
  private readonly fetchImpl: FetchLike | null;

  /** Makes the JPEG XL of an uploaded logo (the lazy WASM encoder; tests pass their own). */
  private readonly toJxl: (image: Blob) => Promise<Blob | null>;

  constructor(
    plans: PlanStore,
    logos: LogoStore,
    kind: StoreKind,
    cloud: { store: CloudPlanStore; fetchImpl: FetchLike } | null = null,
    toJxl: (image: Blob) => Promise<Blob | null> = async (image) => (await import('./jxl-encoder.ts')).encodeJxl(image),
  ) {
    this.plans = plans;
    this.logos = logos;
    this.kind = kind;
    this.cloud = cloud?.store ?? null;
    this.fetchImpl = cloud?.fetchImpl ?? null;
    this.toJxl = toJxl;
  }

  /**
   * Served from the cloud: the cloud's plan. Served by the show laptop or a device paired with it: the relay's
   * plan (plan B), with this browser's storage only for logos not uploaded yet. In demo mode: an in-memory copy.
   */
  static forPage(demo: boolean): AdminPlanStore {
    if (!demo && typeof location !== 'undefined' && !isLocalHost(location.hostname)) {
      const fetchImpl: FetchLike = (input, init) => fetch(input, { ...init, credentials: 'same-origin' });
      const store = new CloudPlanStore(fetchImpl);
      return new AdminPlanStore(store, new MemoryLogoStore(), 'cloud', { store, fetchImpl });
    }
    if (!demo && typeof location !== 'undefined' && typeof fetch !== 'undefined') {
      // A paired device proves it with the relay token; the laptop itself needs none.
      const token = relayTokenForPage();
      const fetchImpl: FetchLike = (input, init) =>
        fetch(input, { ...init, cache: 'no-store', credentials: 'same-origin', headers: { ...init?.headers, ...(token ? { authorization: `Bearer ${token}` } : {}) } });
      const store = new CloudPlanStore(fetchImpl);
      return new AdminPlanStore(store, storageWritable() ? new LocalLogoStore() : new MemoryLogoStore(), 'relay', { store, fetchImpl });
    }
    const local = new AdminPlanStore(new LocalPlanStore(), new LocalLogoStore(), storageWritable() ? 'local' : 'unavailable');
    if (!demo && local.kind === 'local') return local;
    // Demo pages (and browsers that refuse storage) start from whatever is stored, and never write it.
    return new AdminPlanStore(new MemoryPlanStore(local.load()), new MemoryLogoStore(), demo ? 'demo' : 'unavailable');
  }

  /** The cloud and the relay: the plan is only known once fetched (or pushed), so the page waits for it. */
  get remote(): boolean {
    return this.cloud !== null;
  }

  /** Fetch the plan from the cloud or the relay, with this browser's logos joined in. Never throws. */
  async loadRemote(): Promise<PlanLoad> {
    if (!this.cloud) return { ok: false, detail: 'no cloud' };
    const got = await this.cloud.refresh();
    if (!got.ok || !got.plan) return got;
    return { ...got, plan: this.withLogos(got.plan) };
  }

  /** The version of the plan `load()` gives: the cloud's or the relay's savedAtMs; null for local stores. */
  version(): PlanVersion {
    return this.cloud?.version() ?? null;
  }

  /** Cloud: upload inline (data URL) logos as media (PNG, then its JPEG XL), then save the whole plan. Never throws. */
  private async saveToCloud(plan: GamePlan, base: PlanVersion, restoredFrom: number | null): Promise<SaveResult> {
    const cloud = this.cloud;
    const fetchImpl = this.fetchImpl;
    if (!cloud || !fetchImpl) return { ok: false, reason: 'error', detail: 'no cloud' };
    const sponsors = [];
    for (const s of plan.sponsors) {
      if (!isInlineLogo(s.logo)) {
        sponsors.push(s);
        continue;
      }
      const png = dataUrlToBlob(s.logo);
      const up = await uploadMedia(fetchImpl, png);
      if (!up.ok) return { ok: false, reason: 'error', detail: `logo ${s.id}: ${up.reason}` };
      // Its JPEG XL: a bonus. If the encoder or the upload fails, the cloud serves the PNG at the .jxl path.
      const jxl = await this.toJxl(png).catch(() => null);
      if (jxl) await uploadMediaJxl(fetchImpl, up.key, jxl);
      sponsors.push({ ...s, logo: up.path });
    }
    const toSave = { ...plan, sponsors };
    const put = await cloud.put(toSave, base, restoredFrom);
    if (!put.ok) return putFailure(put);
    return { ok: true, saved: put.plan, savedAtMs: put.savedAtMs };
  }

  /** The plans saves replaced, newest first (Admin's «Historial», D631); only in the cloud. */
  async history(): Promise<{ ok: true; history: PlanHistoryItem[] } | { ok: false; status: number }> {
    if (this.kind !== 'cloud' || !this.fetchImpl) return { ok: false, status: 0 };
    return planHistory(this.fetchImpl);
  }

  /** One of them, whole, to restore. */
  async historyPlan(savedAtMs: number): Promise<{ ok: true; plan: GamePlan } | { ok: false; detail: string }> {
    if (this.kind !== 'cloud' || !this.fetchImpl) return { ok: false, detail: 'no cloud' };
    return planFromHistory(this.fetchImpl, savedAtMs);
  }

  /** The cloud's media library, for the logo picker; only in the cloud (the relay has no library). */
  async mediaLibrary(): Promise<MediaList> {
    if (this.kind !== 'cloud' || !this.fetchImpl) return { ok: false, status: 0 };
    return listMedia(this.fetchImpl);
  }

  /**
   * Upload one logo to the library (cloud only): its fallback with a name, then its JPEG XL, the one given (the
   * logo tool's) or one encoded here. A failed JPEG XL doesn't fail the upload. Never throws.
   */
  async uploadLogo(fallback: Blob, jxl: Blob | null, name: string): Promise<MediaResult> {
    if (this.kind !== 'cloud' || !this.fetchImpl) return { ok: false, status: 0, reason: 'error' };
    const up = await uploadMedia(this.fetchImpl, fallback, '', name);
    if (!up.ok) return up;
    const jxlBlob = jxl ?? (await this.toJxl(fallback).catch(() => null));
    if (jxlBlob) await uploadMediaJxl(this.fetchImpl, up.key, jxlBlob.type === 'image/jxl' ? jxlBlob : new Blob([jxlBlob], { type: 'image/jxl' }));
    return up;
  }

  /** The stored plan with its logos, or null. Never throws. */
  load(): GamePlan | null {
    try {
      const plan = this.plans.load();
      return plan ? this.withLogos(plan) : null;
    } catch {
      return null;
    }
  }

  private withLogos(plan: GamePlan): GamePlan {
    return planFromStorage(plan, this.logos.load());
  }

  /** Relay: logos not uploaded yet stay in this browser; the rest of the plan goes to the relay. Never throws. */
  private async saveToRelay(plan: GamePlan, base: PlanVersion): Promise<SaveResult> {
    const relay = this.cloud;
    if (!relay) return { ok: false, reason: 'error', detail: 'no relay' };
    const { plan: stored, logos } = planForStorage(plan);
    try {
      this.logos.save(logos);
    } catch (e) {
      return failure(e);
    }
    const put = await relay.put(stored, base);
    if (!put.ok) return putFailure(put);
    return { ok: true, savedAtMs: put.savedAtMs };
  }

  /** Store a valid plan. Local: logos go first (they are the big part, so a full storage shows up there).
   * Cloud and relay: asynchronous, and refused when their plan is no longer version `base`. */
  /** `restoredFrom`: the old version this save brings back («Recupera»; the cloud keeps the plan it replaces). */
  save(plan: GamePlan, base: PlanVersion, restoredFrom: number | null = null): SaveResult | Promise<SaveResult> {
    if (this.kind === 'cloud') return this.saveToCloud(plan, base, restoredFrom);
    if (this.kind === 'relay') return this.saveToRelay(plan, base);
    const { plan: stored, logos } = planForStorage(plan);
    let logoFailure: SaveResult | null = null;
    try {
      this.logos.save(logos);
    } catch (e) {
      logoFailure = failure(e);
    }
    try {
      // Without its logos, the plan itself is small: keep the other edits even when the logos didn't fit.
      this.plans.save(stored);
    } catch (e) {
      return failure(e);
    }
    return logoFailure ?? { ok: true };
  }

  /** Called with the joined plan and its version when either changes (a push, another tab, this page's own save). */
  subscribe(listener: (plan: GamePlan | null, version: PlanVersion) => void): () => void {
    return this.plans.subscribe(() => listener(this.load(), this.version()));
  }
}

function putFailure(put: { errors: string[]; stale: boolean }): SaveResult {
  return { ok: false, reason: put.stale ? 'stale' : 'error', detail: put.errors.slice(0, 3).join(' · ') };
}

function failure(e: unknown): SaveResult {
  if (isQuotaError(e)) return { ok: false, reason: 'quota', detail: '' };
  return { ok: false, reason: 'error', detail: e instanceof Error ? e.message : String(e) };
}

/** A `data:` URL as a Blob, without fetch (works in Node tests too). */
export function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',');
  const meta = dataUrl.slice(5, comma);
  const type = meta.split(';')[0] || 'application/octet-stream';
  const payload = dataUrl.slice(comma + 1);
  if (meta.endsWith(';base64')) {
    const bin = atob(payload);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type });
  }
  return new Blob([decodeURIComponent(payload)], { type });
}
