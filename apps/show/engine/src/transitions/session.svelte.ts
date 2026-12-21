// The transition playground's session: the pair and each one's hook, the type, the Phase and the Pace, and the try that
// plays. Any change plays at once, as the pair is ready; App.svelte draws it, lab.ts makes the sound.
import { BEST_TAG, RESERVE_TAG } from '../plan/hook-tags.ts';
import type { PhaseName } from '@quina/protocol';
import { isPhaseName } from '@quina/protocol';
import { fetchJson, isRecord } from '../audio/loader.ts';
import { checkOverride, isAutoHooksMeta, type ReviewCandidate, type Override } from '../audition/override.ts';
import { candidateState, landingOf, landingSec, nearest, statusOf, withLanding, type Landing, type SongStatus } from '../audition/review.ts';
import { reviewCandidates } from '../audition/suggestions.ts';
import { indexRows, type AuditionAnalysis, type IndexRow } from '../audition/song-data.ts';
import { PHASES } from '../config.ts';
import { summarize, type PlanSummary } from '../plan/planner.ts';
import { TransitionLab, drumCards, type Playing, type Side, type Take } from './lab.ts';
import { listening } from '../audition/listening.ts';
import { previewStart, type LeadIn } from './trial.ts';
import { noteInput, type NoteSong, type Replay, type TransitionNote, type Verdict } from './notes.ts';
import { RECIPES } from '../plan/recipes.ts';
import { TYPE_IDS, chances, isTypeId, needsOf, planWords, whyFellBack, type PairFacts, type TypeId } from './types.ts';

const STORE = 'transitions';
export const PACES = [11, 14, 18, 22] as const;
export type Pace = (typeof PACES)[number];
export type Asked = TypeId | 'show';
/** The tries the show's own choice remembers (VARIETY.memory). */
const REMEMBERED = 4;

/** A hook of a song that can be tried: one it has, or a candidate nobody approved. */
export interface HookChoice {
  key: string;
  sec: number;
  landing: Landing;
  words: string;
}

/** One side of the pair, as the page shows it. */
export interface Deck {
  row: IndexRow;
  status: SongStatus;
  /** The song as prepared: a try derives its own (withLanding). */
  analysis: AuditionAnalysis;
  buffer: AudioBuffer;
  choices: readonly HookChoice[];
  choice: number;
}

/** A try that played (or plays), for the page. */
export interface Played {
  playing: Playing;
  take: Take;
  /** Why the asked type didn't play; null when it did, or the show chose. */
  fellBack: string | null;
  /** B was still being stretched to A's tempo: this try left the Blends out (V again once it's ready). */
  blendLater: boolean;
  /** The two songs and their hooks as they played, for a note on it. */
  pair: { a: NoteSong; b: NoteSong };
}

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const randomSeed = (): number => Math.floor(Math.random() * 2 ** 32);
const anyOf = <T>(list: readonly T[]): T | undefined => list[Math.floor(Math.random() * list.length)];

/** The hooks to try: the candidates, with the hook the song has now first, whatever made it. */
export function hookChoices(a: AuditionAnalysis, override: Override, candidates: readonly ReviewCandidate[], asked: Landing | null, from = 'from the review'): HookChoice[] {
  const out: HookChoice[] = [];
  const add = (landing: Landing, words: string) => {
    const sec = landingSec(a, landing);
    if (!out.some((c) => c.landing.beat === landing.beat && c.landing.pickupBeats === landing.pickupBeats)) out.push({ key: `${landing.beat}:${landing.pickupBeats}`, sec, landing, words });
  };
  if (asked) add(asked, asked.voiceSec == null ? from : `${from}, voice at ${asked.voiceSec.toFixed(3)} s`);
  for (const h of a.hooks) {
    if (!h.valid) continue;
    add({ beat: nearest(a.beats, h.downbeatSec), pickupBeats: h.pickupBeats ?? 0 }, h.tag === BEST_TAG ? 'prepared best' : h.tag === RESERVE_TAG ? 'a reserve hook' : 'an alternate hook');
  }
  for (const [i, c] of candidates.entries()) {
    const rejected = candidateState(override, c.id) === 'rejected';
    add(landingOf(a, override, c), rejected ? `candidate ${i + 1}, rejected` : c.label ?? `candidate ${i + 1}`);
  }
  return out;
}

export class PlaygroundSession {
  rows = $state.raw<readonly IndexRow[]>([]);
  a = $state.raw<Deck | null>(null);
  b = $state.raw<Deck | null>(null);
  asked = $state<Asked>('show');
  phase = $state<PhaseName>('mid');
  pace = $state<Pace>(14);
  lead = $state<LeadIn>('short');
  ticks = $state(true);
  solo = $state(false);
  paused = $state(false);
  private embedded = false;
  private loadingPair = false;
  private forceOverlap = false;
  private claim = () => {};

  constructor(embedded = false) {
    this.embedded = embedded;
    if (!embedded) this.claim = listening(this.halt);
    this.lab.onEnded = () => {
      this.playing = false;
      this.paused = false;
    };
  }

  /** The hook editor owns song B, its unsaved landing, and the shared volume knob. */
  preview(rows: readonly IndexRow[], overrides: ReadonlyMap<number, Override>, a: IndexRow, b: IndexRow, landing: Landing, asked: Asked, lead: LeadIn, solo: boolean, overlap: boolean): void {
    this.awake = true;
    void this.lab.ctx.resume();
    this.rows = rows;
    this.overrides = Object.fromEntries(overrides);
    this.asked = asked;
    this.phase = overlap ? 'late' : 'mid';
    this.forceOverlap = overlap;
    this.lead = lead;
    this.solo = solo;
    this.played = null;
    void this.pair(a, b, landing);
  }
  volume = $state(80);
  facts = $state.raw<PairFacts | null>(null);
  played = $state.raw<Played | null>(null);
  playing = $state(false);
  /** What is being got ready, in words; null when nothing is. */
  working = $state<string | null>(null);
  error = $state<string | null>(null);
  awake = $state(false);
  /** The sides whose song is changing while the pair loads (the page dims them). */
  changing = $state.raw<{ a: boolean; b: boolean }>({ a: false, b: false });
  /** The notes on tries, newest first (notes.ts); null until the relay answered. */
  notes = $state.raw<readonly TransitionNote[] | null>(null);
  /** With the cloud's store (D630): notes the server still has to send to the cloud («Pendent de desar»). */
  pending = $state(0);
  private pendingTimer: ReturnType<typeof setTimeout> | null = null;

  readonly lab = new TransitionLab();
  readonly chances = $derived(this.facts ? chances(PHASES[this.phase], this.facts.caps) : null);
  private overrides: Readonly<Record<string, Override>> = {};
  private history: readonly PlanSummary[] = [];
  /**
   * The next A and the next B, got ready while a try plays (decoded, their stems, pre-verbs, lanes and the Blends
   * the next tries would need), so A, B, P and N play at once (the user, 18 Dec: "when i click another pair it takes
   * 6s to play again"). Two songs at most besides the pair: memory stays bounded.
   */
  private ahead: { a: IndexRow | null; b: IndexRow | null } = { a: null, b: null };
  private aheadDecks = new Map<number, Promise<Deck>>();
  /** The newest thing asked for: an older one gives up as it gets ready. */
  private turn = 0;

  async start(): Promise<void> {
    this.restore();

    this.lab.ctx.onstatechange = () => (this.awake = this.lab.ctx.state === 'running');
    void this.loadNotes();
    const [index, overrides] = await Promise.all([fetchJson('/analysis/index.json'), fetchJson('/api/overrides')]);
    if (!isRecord(overrides)) throw new Error('overrides: bad reply');
    this.overrides = Object.fromEntries(Object.entries(overrides).map(([id, x]) => [id, checkOverride(x)]));
    this.rows = indexRows(index).filter((r) => !r.excluded && r.hooks.some((h) => h.valid));
    if (this.rows.length < 2) throw new Error('fewer than two songs can play');
    const params = new URLSearchParams(location.search);
    const asked = (side: 'a' | 'b') => this.rows.find((r) => r.id === Number(params.get(side)));
    const b = asked('b') ?? this.random([asked('a')?.id]);
    const a = asked('a') ?? this.random([b.id]);
    const type = params.get('type');
    const lead = params.get('lead');
    if (lead === 'short' || lead === 'drum') this.lead = lead;
    this.solo = params.get('solo') === '1';
    if (isTypeId(type)) this.asked = type;
    const beat = params.has('beat') ? Number(params.get('beat')) : NaN;
    const voice = params.has('voice') ? Number(params.get('voice')) : NaN;
    const overlay = Number.isFinite(voice) && voice >= 0 ? { voiceSec: voice } : {};
    if (overlay.voiceSec != null) this.phase = 'late';
    await this.pair(a, b, Number.isInteger(beat) && beat >= 0 ? { beat, pickupBeats: Number(params.get('pickup')) || 0, ...overlay } : null);
  }

  private restore(): void {
    try {
      const x: unknown = JSON.parse(localStorage.getItem(STORE) ?? 'null');
      if (!isRecord(x)) return;
      if (isPhaseName(x.phase)) this.phase = x.phase;
      this.pace = PACES.find((p) => p === x.pace) ?? this.pace;
      if (typeof x.volume === 'number') this.volume = x.volume;
      if (typeof x.ticks === 'boolean') this.ticks = x.ticks;
      if (x.lead === 'drum') this.lead = 'drum';
    } catch {
      // Nothing kept: the defaults.
    }
    this.lab.volume = this.volume;
  }

  private store(): void {
    if (this.embedded) return;
    try {
      localStorage.setItem(STORE, JSON.stringify({ phase: this.phase, pace: this.pace, volume: this.volume, ticks: this.ticks, lead: this.lead }));
    } catch {
      // Not kept.
    }
    const { a, b } = this;
    if (a && b) {
      const landing = b.choices[b.choice]?.landing;
      const cue = !landing ? '' : `&beat=${landing.beat}&pickup=${landing.pickupBeats}` +
        (landing.voiceSec == null ? '' : `&voice=${landing.voiceSec}`);
      history.replaceState(null, '', `?a=${a.row.id}&b=${b.row.id}${this.asked === 'show' ? '' : `&type=${this.asked}`}${cue}&lead=${this.lead}&solo=${Number(this.solo)}`);
    }
  }

  wake(): void {
    this.awake = true;
    void this.lab.ctx.resume();
    void this.play();
  }

  // ------------------------------------------------------------------------------------------ the pair
  private random(not: readonly (number | undefined)[]): IndexRow {
    const row = anyOf(this.rows.filter((r) => !not.includes(r.id)));
    if (!row) throw new Error('no other song');
    return row;
  }

  private async load(row: IndexRow, asked: Landing | null = null, askedWords = 'from the review'): Promise<Deck> {
    const override = this.overrides[String(row.id)] ?? {};
    const [song, prepared, hooks] = await Promise.all([this.lab.decode(row.id), fetchJson(`/analysis/${row.id}.json`), fetchJson(`/data/hooks/${row.id}.json`).catch(() => null)]);
    const analysis = prepared as AuditionAnalysis; // the loader checked the same file
    const choices = hookChoices(analysis, override, reviewCandidates(analysis, isAutoHooksMeta(hooks) ? hooks.candidates : []), asked, askedWords);
    const from = asked ? choices.findIndex((c) => c.landing.beat === asked.beat && c.landing.pickupBeats === asked.pickupBeats) : 0;
    return { row, status: statusOf(row, override), analysis, buffer: song.buffer, choices, choice: Math.max(0, from) };
  }

  /**
   * Put this pair on, A's and B's decks kept when they are there already (on either side), and play it: a new draw, or
   * `draw`'s (a note played again), each side on its `landing` when one is given.
   */
  async pair(a: IndexRow, b: IndexRow, bLanding: Landing | null = null, aLanding: Landing | null = null, draw: Draw | null = null): Promise<void> {
    const turn = ++this.turn;
    this.error = null;
    this.facts = null;
    this.working = 'Loading the songs…';
    this.loadingPair = true;
    this.paused = false;
    this.played = null;
    this.changing = { a: a.id !== this.a?.row.id, b: b.id !== this.b?.row.id };
    this.lab.stop();
    this.playing = false;
    // What was got ready ahead stays, but for the songs this pair takes.
    if (this.ahead.a && [a.id, b.id].includes(this.ahead.a.id)) this.ahead.a = null;
    if (this.ahead.b && [a.id, b.id].includes(this.ahead.b.id)) this.ahead.b = null;
    this.lab.keep(this.keptIds([a.id, b.id]));
    const now = [this.a, this.b];
    const from = draw ? 'from a note' : 'from the review';
    const deck = (row: IndexRow, landing: Landing | null) => {
      if (landing) return this.load(row, landing, from);
      const ready = now.find((d) => d?.row.id === row.id) ?? this.aheadDecks.get(row.id);
      this.aheadDecks.delete(row.id);
      return ready ?? this.load(row);
    };
    try {
      const [da, db] = await Promise.all([deck(a, aLanding), deck(b, bLanding)]);
      if (turn !== this.turn) return;
      this.a = da;
      this.b = db;
      this.loadingPair = false;
      this.changing = { a: false, b: false };
      this.store();
      await this.play(draw ?? false);
    } catch (error) {
      if (turn !== this.turn) return;
      this.loadingPair = false;
      this.changing = { a: false, b: false };
      this.working = null;
      this.error = errorText(error);
    }
  }

  choose(side: 'a' | 'b', id: number): void {
    const row = this.rows.find((r) => r.id === id);
    const other = side === 'a' ? this.b : this.a;
    if (!row || !other) return;
    // The other side's song: the two change places.
    if (row.id === other.row.id) return this.swap();
    void (side === 'a' ? this.pair(row, other.row) : this.pair(other.row, row));
  }

  swap = (): void => {
    if (this.a && this.b) void this.pair(this.b.row, this.a.row);
  };
  /** The next A or B got ready ahead, else any other song. */
  private next(side: 'a' | 'b', not: readonly (number | undefined)[]): IndexRow {
    const ready = this.ahead[side];
    return ready && !not.includes(ready.id) ? ready : this.random(not);
  }
  randomB = (): void => {
    if (this.a) void this.pair(this.a.row, this.next('b', [this.a.row.id, this.b?.row.id]));
  };
  randomA = (): void => {
    if (this.b) void this.pair(this.next('a', [this.a?.row.id, this.b.row.id]), this.b.row);
  };
  /** Both new: neither of the two playing now. */
  randomPair = (): void => {
    if (this.rows.length < 4) return;
    const a = this.next('a', [this.a?.row.id, this.b?.row.id]);
    void this.pair(a, this.next('b', [a.id, this.a?.row.id, this.b?.row.id]));
  };
  /** On as in a round: B becomes the song playing, and another comes. */
  goOn = (): void => {
    if (this.a && this.b) void this.pair(this.b.row, this.next('b', [this.a.row.id, this.b.row.id]));
  };

  /** The songs the lab keeps: the pair, and what is got ready ahead. */
  private keptIds(pair: readonly number[]): number[] {
    return [...pair, ...[this.ahead.a?.id, this.ahead.b?.id].filter((id): id is number => id != null && !pair.includes(id))];
  }

  /**
   * Get the next A and B ready while this try plays, one song after the other, and the Blends the next tries would
   * need: A → (next A, B), B → (A, next B), P → (next A, next B), N → (B, next B), S → (B, A). Never awaited: a key
   * pressed meanwhile plays what is ready and waits for the rest as before.
   */
  private async readyAhead(): Promise<void> {
    const { a, b } = this;
    if (!a || !b || this.rows.length < 4) return;
    const taken = [a.row.id, b.row.id];
    const keep = (row: IndexRow | null, other: IndexRow | null) => (row && !taken.includes(row.id) && row.id !== other?.id ? row : null);
    this.ahead.a = keep(this.ahead.a, null) ?? this.random([...taken, this.ahead.b?.id]);
    this.ahead.b = keep(this.ahead.b, this.ahead.a) ?? this.random([...taken, this.ahead.a.id]);
    const ids = this.keptIds(taken);
    this.lab.keep(ids);
    for (const id of [...this.aheadDecks.keys()]) if (!ids.includes(id)) this.aheadDecks.delete(id);
    const still = (row: IndexRow) => this.ahead.a?.id === row.id || this.ahead.b?.id === row.id;
    const sides: Partial<Record<'a' | 'b', Side>> = {};
    try {
      for (const k of ['a', 'b'] as const) {
        const row = this.ahead[k];
        if (!row) continue;
        let deck = this.aheadDecks.get(row.id);
        if (!deck) {
          deck = this.load(row);
          deck.catch(() => this.aheadDecks.delete(row.id));
          this.aheadDecks.set(row.id, deck);
        }
        const side = this.side(await deck);
        if (!still(row)) return;
        await this.lab.warm(side);
        sides[k] = side;
      }
      if (!this.a || !this.b || this.a.row.id !== taken[0] || this.b.row.id !== taken[1]) return;
      const [nowA, nowB] = [this.side(this.a), this.side(this.b)];
      const { a: nextA, b: nextB } = sides;
      const pairs = [nextA && [nextA, nowB], nextB && [nowA, nextB], nextA && nextB && [nextA, nextB], nextB && [nowB, nextB], [nowB, nowA]];
      for (const pair of pairs) if (pair) await this.lab.blend(pair[0], pair[1]);
    } catch (error) {
      console.warn('getting the next songs ready', error); // a key pressed later loads them itself
    }
  }

  chooseHook(side: 'a' | 'b', choice: number): void {
    const deck = this[side];
    if (!deck || !deck.choices[choice]) return;
    this[side] = { ...deck, choice };
    void this.play();
  }

  stepHook(side: 'a' | 'b', step: 1 | -1): void {
    const deck = this[side];
    if (deck?.choices.length) this.chooseHook(side, (deck.choice + step + deck.choices.length) % deck.choices.length);
  }

  // ------------------------------------------------------------------------------------------ the transition
  ask(asked: Asked): void {
    this.asked = asked;
    this.store();
    void this.play();
  }

  stepType(step: 1 | -1): void {
    const all: readonly Asked[] = ['show', ...TYPE_IDS];
    this.ask(all[(all.indexOf(this.asked) + step + all.length) % all.length]);
  }

  setPhase(phase: PhaseName): void {
    this.phase = phase;
    this.store();
    void this.play();
  }

  setPace(pace: Pace): void {
    this.pace = pace;
    this.store();
    void this.play();
  }

  setLead(lead: LeadIn): void {
    this.lead = lead;
    this.store();
    if (this.played && !this.working) {
      this.played = { ...this.played, take: { ...this.played.take, lead } };
      this.seek(previewStart(this.played.playing.plan, lead, this.solo), true);
    } else void this.play(true);
  }

  setTicks(on: boolean): void {
    this.ticks = on;
    this.store();
    if (!this.solo) void this.play(true);
  }

  setSolo(on: boolean): void {
    this.solo = on;
    this.store();
    void this.play(true);
  }

  setVolume(v: number): void {
    this.volume = v;
    this.lab.volume = v;
    this.store();
  }

  // ------------------------------------------------------------------------------------------ the sound
  private side(deck: Deck): Side {
    const { landing } = deck.choices[deck.choice];
    const { analysis, hook } = withLanding(deck.analysis, landing);
    if (landing.voiceSec == null) return { id: deck.row.id, analysis, hook };
    return { id: deck.row.id, analysis, hook: { ...hook, voiceSec: landing.voiceSec }, auditionVoice: !this.embedded || this.forceOverlap };
  }

  /** Play the pair as asked: a new draw, the last one again exactly (`again`), or a given one (a note's). */
  play = async (again: boolean | Draw = false): Promise<void> => {
    const { a, b } = this;
    if (this.loadingPair || !a || !b || !a.choices.length || !b.choices.length) return;
    const turn = ++this.turn;
    this.error = null;
    this.paused = false;
    if (this.awake || this.lab.ctx.state === 'running') this.claim();
    const reuse = again === true ? this.played?.playing.plan : undefined;
    if (again !== true) this.played = null;
    this.working = 'Getting the two songs ready…';
    try {
      const sides = { a: this.side(a), b: this.side(b) };
      this.playing = false;
      // B stretched to A's tempo takes seconds: waited for only when the type asked for is a Blend; else the try plays
      // at once without the Blends, and says so.
      const blendLater = this.lab.blendPending(sides.a, sides.b);
      const waitForBlend = this.asked !== 'show' && needsOf(this.asked).blend;
      if (blendLater && waitForBlend) this.working = 'Stretching B to A’s tempo for the Blend…';
      // The last try fades out while this one gets ready.
      this.lab.stop();
      await this.lab.prepare(sides.a, sides.b, { waitForBlend });
      if (turn !== this.turn) return;
      this.facts = this.lab.facts(sides.a, sides.b, this);
      const last = again === true ? this.played?.take : again || undefined;
      const pair = { a: noteSong(a), b: noteSong(b) };
      const take: Take = {
        asked: this.asked === 'show' ? null : this.asked, phase: this.phase, pace: this.pace, lead: this.lead, ticks: this.ticks, solo: this.solo,
        seed: last?.seed ?? randomSeed(), history: last?.history ?? (this.asked === 'show' ? this.history : []),
      };
      if (!this.awake && this.lab.ctx.state !== 'running') return void (this.working = null);
      const playing = await this.lab.play(sides.a, sides.b, take, drumCards(this.rows.map(({ id, title, artist }) => ({ id, title, artist, cover: `/covers/${id}.jpg` })), sides.a.id, sides.b.id), () => turn === this.turn, reuse);
      if (!playing) return;
      const preparing = blendLater && !waitForBlend && this.lab.blendPending(sides.a, sides.b);
      if (sides.b.auditionVoice && this.asked === 'R1' && !playing.plan.layers.includes('ghostVoice')) {
        this.error = 'No overlap on this try. The vocal stem or enough time before the pickup was unavailable.';
      }
      this.played = { playing, take, fellBack: whyFellBack(this.asked === 'show' ? null : this.asked, playing.plan, this.facts), pair, blendLater: preparing };
      if (!again) this.history = [...this.history, summarize(playing.plan)].slice(-REMEMBERED);
      this.playing = true;
      this.working = null;
      if (!this.embedded) void this.readyAhead();
    } catch (error) {
      if (turn !== this.turn) return;
      this.working = null;
      this.error = errorText(error);
    }
  };

  discard(): void {
    this.halt();
    this.played = null;
    this.error = null;
    this.lab.playing = null;
  }

  halt = (): void => {
    this.turn++;
    this.paused = false;
    this.changing = { a: false, b: false };
    this.working = null;
    this.playing = false;
    this.lab.stop();
  };

  seek(sec: number, play = this.playing): void {
    if (!this.played || this.working) return;
    if (play) this.claim();
    this.lab.seek(sec, play);
    this.paused = !play;
    this.playing = play;
  }

  toggle = (): void => {
    if (this.working) return this.halt();
    if (this.playing || this.paused) return this.seek(this.lab.position(), !this.playing);
    if (this.played) return this.setLead(this.lead);
    void this.play();
  };

  async loadNotes(): Promise<void> {
    try {
      const notes = await fetchJson('/api/transition-notes');
      this.notes = Array.isArray(notes) ? (notes as TransitionNote[]) : [];
    } catch (error) {
      this.notes = [];
      this.error = `The notes couldn’t be read: ${errorText(error)}`;
    }
  }

  /** Save a verdict on a try that played; false (and the page says why) when the relay refused it. */
  async saveNote(played: Played, verdict: Verdict, comment: string): Promise<boolean> {
    const { take, playing: { plan } } = played;
    const body = noteInput({
      verdict, comment, a: played.pair.a, b: played.pair.b, take, askedName: take.asked ? RECIPES[take.asked].name : null,
      played: { type: plan.recipe, name: plan.recipeName, whyNotAsked: played.fellBack, words: planWords(plan) },
    });
    try {
      const response = await fetch('/api/transition-notes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const reply: unknown = await response.json();
      if (!response.ok || !isRecord(reply) || reply.ok !== true) {
        const errors = isRecord(reply) && Array.isArray(reply.errors) ? reply.errors.join('; ') : `HTTP ${response.status}`;
        throw new Error(errors);
      }
      this.notes = [reply.note as TransitionNote, ...(this.notes ?? [])];
      if (typeof reply.pending === 'number') this.notePending(reply.pending);
      return true;
    } catch (error) {
      this.error = `The note wasn’t saved: ${errorText(error)}`;
      return false;
    }
  }

  /** How many saves the server still has to send to the cloud; while any, asked again every 5 s until they're sent. */
  private notePending(pending: number): void {
    this.pending = pending;
    if (pending === 0 || this.pendingTimer) return;
    this.pendingTimer = setTimeout(async () => {
      this.pendingTimer = null;
      const now: unknown = await fetchJson('/api/review-pending').catch(() => null);
      this.notePending(isRecord(now) && typeof now.pending === 'number' ? now.pending : this.pending);
    }, 5000);
  }

  /** Play a note's try again exactly: its pair on its hooks, its type, Phase, Pace and draw. */
  replay = async (r: Replay): Promise<void> => {
    const a = this.rows.find((row) => row.id === r.a);
    const b = this.rows.find((row) => row.id === r.b);
    if (!a || !b) return void (this.error = `Song ${a ? r.b : r.a} can’t play here any more (left out, or no hook).`);
    if (r.asked != null && !isTypeId(r.asked)) return void (this.error = `«${r.asked}» isn’t a type the show plays any more.`);
    this.asked = r.asked ?? 'show';
    this.phase = r.phase;
    this.pace = r.pace as Pace; // a Pace the list has no more still plays as noted
    this.lead = r.lead;
    this.ticks = r.ticks;
    this.solo = r.solo ?? false;
    if (!this.awake) {
      this.awake = true;
      void this.lab.ctx.resume();
    }
    await this.pair(a, b, r.bHook, r.aHook, { seed: r.seed, history: r.history });
  };
}

/** A draw to play: the same seed and history play the same transition. */
export type Draw = Pick<Take, 'seed' | 'history'>;

/** A side of the pair as it plays, for a note. */
function noteSong(deck: Deck): NoteSong {
  const { sec, landing, words } = deck.choices[deck.choice];
  return { id: deck.row.id, title: deck.row.title, artist: deck.row.artist, hook: { sec, ...landing, is: words } };
}
