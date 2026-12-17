// The transition playground's session: the pair and each one's hook, the type, the Phase and the Pace, and the try that
// plays. Any change plays at once, as the pair is ready; App.svelte draws it, lab.ts makes the sound.
import type { PhaseName } from '@quina/protocol';
import { isPhaseName } from '@quina/protocol';
import { fetchJson, isRecord } from '../audio/loader.ts';
import { checkOverride, isAutoHooksMeta, type HookCandidate, type Override } from '../audition/override.ts';
import { candidateState, landingOf, landingSec, nearest, statusOf, withLanding, type Landing, type SongStatus } from '../audition/review.ts';
import { indexRows, type AuditionAnalysis, type IndexRow } from '../audition/song-data.ts';
import { PHASES } from '../config.ts';
import { summarize, type PlanSummary } from '../plan/planner.ts';
import { TransitionLab, drumCards, type Playing, type Side, type Take } from './lab.ts';
import type { LeadIn } from './trial.ts';
import { TYPE_IDS, chances, isTypeId, whyFellBack, type PairFacts, type TypeId } from './types.ts';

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
}

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const randomSeed = (): number => Math.floor(Math.random() * 2 ** 32);
const anyOf = <T>(list: readonly T[]): T | undefined => list[Math.floor(Math.random() * list.length)];

/** The hooks to try: the candidates, with the hook the song has now first, whatever made it. */
export function hookChoices(a: AuditionAnalysis, override: Override, candidates: readonly HookCandidate[], asked: Landing | null): HookChoice[] {
  const out: HookChoice[] = [];
  const add = (landing: Landing, words: string) => {
    const sec = landingSec(a, landing);
    if (!out.some((c) => c.landing.beat === landing.beat && c.landing.pickupBeats === landing.pickupBeats)) out.push({ key: `${landing.beat}:${landing.pickupBeats}`, sec, landing, words });
  };
  for (const h of a.hooks) {
    if (!h.valid) continue;
    add({ beat: nearest(a.beats, h.downbeatSec), pickupBeats: h.pickupBeats ?? 0 }, h.provisional ? 'plays now, not approved' : h.tag === 'best' ? 'approved' : 'a second hook');
  }
  if (asked) add(asked, 'from the review');
  for (const [i, c] of candidates.entries()) {
    const rejected = candidateState(override, c.id) === 'rejected';
    add(landingOf(a, override, c), rejected ? `candidate ${i + 1}, rejected` : `candidate ${i + 1}`);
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
  volume = $state(80);
  facts = $state.raw<PairFacts | null>(null);
  played = $state.raw<Played | null>(null);
  playing = $state(false);
  /** What is being got ready, in words; null when nothing is. */
  working = $state<string | null>(null);
  error = $state<string | null>(null);
  awake = $state(false);

  readonly lab = new TransitionLab();
  readonly chances = $derived(this.facts ? chances(PHASES[this.phase], this.facts.caps) : null);
  private overrides: Readonly<Record<string, Override>> = {};
  private history: readonly PlanSummary[] = [];
  /** The newest thing asked for: an older one gives up as it gets ready. */
  private turn = 0;

  async start(): Promise<void> {
    this.restore();
    this.lab.onEnded = () => (this.playing = false);
    this.lab.ctx.onstatechange = () => (this.awake = this.lab.ctx.state === 'running');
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
    if (isTypeId(type)) this.asked = type;
    const beat = params.has('beat') ? Number(params.get('beat')) : NaN;
    await this.pair(a, b, Number.isInteger(beat) && beat >= 0 ? { beat, pickupBeats: Number(params.get('pickup')) || 0 } : null);
  }

  private restore(): void {
    try {
      const x: unknown = JSON.parse(localStorage.getItem(STORE) ?? 'null');
      if (!isRecord(x)) return;
      if (isPhaseName(x.phase)) this.phase = x.phase;
      this.pace = PACES.find((p) => p === x.pace) ?? this.pace;
      if (typeof x.volume === 'number') this.volume = x.volume;
      if (typeof x.ticks === 'boolean') this.ticks = x.ticks;
      if (x.lead === 'whole') this.lead = 'whole';
    } catch {
      // Nothing kept: the defaults.
    }
    this.lab.volume = this.volume;
  }

  private store(): void {
    try {
      localStorage.setItem(STORE, JSON.stringify({ phase: this.phase, pace: this.pace, volume: this.volume, ticks: this.ticks, lead: this.lead }));
    } catch {
      // Not kept.
    }
    const { a, b } = this;
    if (a && b) history.replaceState(null, '', `?a=${a.row.id}&b=${b.row.id}${this.asked === 'show' ? '' : `&type=${this.asked}`}`);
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

  private async load(row: IndexRow, asked: Landing | null = null): Promise<Deck> {
    const override = this.overrides[String(row.id)] ?? {};
    const [song, prepared, hooks] = await Promise.all([this.lab.decode(row.id), fetchJson(`/analysis/${row.id}.json`), fetchJson(`/data/hooks/${row.id}.json`).catch(() => null)]);
    const analysis = prepared as AuditionAnalysis; // the loader checked the same file
    const choices = hookChoices(analysis, override, isAutoHooksMeta(hooks) ? hooks.candidates : [], asked);
    const from = asked ? choices.findIndex((c) => c.landing.beat === asked.beat && c.landing.pickupBeats === asked.pickupBeats) : 0;
    return { row, status: statusOf(row, override), analysis, buffer: song.buffer, choices, choice: Math.max(0, from) };
  }

  /** Put this pair on, A's and B's decks kept when they are there already (on either side), and play it. */
  async pair(a: IndexRow, b: IndexRow, bLanding: Landing | null = null): Promise<void> {
    const turn = ++this.turn;
    this.error = null;
    this.facts = null;
    this.working = 'Loading the songs…';
    void this.lab.stop();
    this.playing = false;
    this.lab.keep([a.id, b.id]);
    const now = [this.a, this.b];
    const deck = (row: IndexRow, landing: Landing | null) => (landing ? null : now.find((d) => d?.row.id === row.id)) ?? this.load(row, landing);
    try {
      const [da, db] = await Promise.all([deck(a, null), deck(b, bLanding)]);
      if (turn !== this.turn) return;
      this.a = da;
      this.b = db;
      this.store();
      await this.play();
    } catch (error) {
      if (turn !== this.turn) return;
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
  randomB = (): void => {
    if (this.a) void this.pair(this.a.row, this.random([this.a.row.id, this.b?.row.id]));
  };
  /** On as in a round: B becomes the song playing, and another comes. */
  goOn = (): void => {
    if (this.a && this.b) void this.pair(this.b.row, this.random([this.a.row.id, this.b.row.id]));
  };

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
    void this.play();
  }

  setTicks(on: boolean): void {
    this.ticks = on;
    this.store();
  }

  setVolume(v: number): void {
    this.volume = this.lab.volume = v;
    this.store();
  }

  // ------------------------------------------------------------------------------------------ the sound
  private side(deck: Deck): Side {
    const { analysis, hook } = withLanding(deck.analysis, deck.choices[deck.choice].landing);
    return { id: deck.row.id, analysis, hook };
  }

  /** Play the pair as asked: a new draw, or the last one again exactly (`again`). */
  play = async (again = false): Promise<void> => {
    const { a, b } = this;
    if (!a || !b || !a.choices.length || !b.choices.length) return;
    const turn = ++this.turn;
    this.error = null;
    this.working = 'Getting the two songs ready…';
    try {
      const sides = { a: this.side(a), b: this.side(b) };
      this.playing = false;
      await this.lab.stop();
      await this.lab.prepare(sides.a, sides.b);
      if (turn !== this.turn) return;
      this.facts = this.lab.facts(sides.a, sides.b, this);
      const last = again ? this.played?.take : undefined;
      const take: Take = {
        asked: this.asked === 'show' ? null : this.asked, phase: this.phase, pace: this.pace, lead: this.lead, ticks: this.ticks,
        seed: last?.seed ?? randomSeed(), history: last?.history ?? (this.asked === 'show' ? this.history : []),
      };
      if (!this.awake && this.lab.ctx.state !== 'running') return void (this.working = null);
      const playing = await this.lab.play(sides.a, sides.b, take, drumCards(this.rows.map(({ id, title, artist }) => ({ id, title, artist, cover: `/covers/${id}.jpg` })), sides.a.id, sides.b.id), () => turn === this.turn);
      if (!playing) return;
      this.played = { playing, take, fellBack: whyFellBack(this.asked === 'show' ? null : this.asked, playing.plan, this.facts) };
      if (!again) this.history = [...this.history, summarize(playing.plan)].slice(-REMEMBERED);
      this.playing = true;
      this.working = null;
    } catch (error) {
      if (turn !== this.turn) return;
      this.working = null;
      this.error = errorText(error);
    }
  };

  halt = (): void => {
    this.turn++;
    this.working = null;
    this.playing = false;
    void this.lab.stop();
  };

  toggle = (): void => void (this.playing || this.working ? this.halt() : this.play(this.played != null));
}
