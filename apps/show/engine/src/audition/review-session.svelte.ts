// The quick review's session: the song on the page, the decisions as keys and buttons make them, their saves and their
// undo (App.svelte draws it). Every decision is written to the song's overrides file at once (POST /api/override/<id>);
// the relay re-derives the song while the next one already plays, and a save that fails or lands elsewhere than approved
// stays on the page until it is looked at.
import { analysisProblems } from '../analysis.ts';
import { SongLoader, fetchJson, isRecord } from '../audio/loader.ts';
import { checkOverride, isAutoHooksMeta, isSaveReply, type HookCue, type ReviewCandidate, type Override, type SaveReply } from './override.ts';
import {
  approve, barSecAt, changePickup, firstCandidate, landingOf, landingProblem, landingSec, later, mark, moveByBars, moveByBeats, moveTo, nextSong, offsetBeats,
  onBars, progressOf, reject, runUpFrom, sameLanding, nearest, voiceFits, startSong, statusOf, switchMark, type Filter, type Landing, type MarkResult, type SongStatus,
} from './review.ts';
import { ALTERNATE_TAG, BEST_TAG, RESERVE_TAG } from '../plan/hook-tags.ts';
import { indexRows, type AuditionAnalysis, type IndexRow } from './song-data.ts';
import { SongPlayer } from './song-player.ts';
import { reviewCandidates } from './suggestions.ts';
import { refreshPeaks } from './pictures.ts';

const STORE = 'audition.review';
/** A key this soon after a song opens was meant for the one before it. */
const OPEN_GUARD_MS = 400;
/** What a cue waits for: this many seconds from where it plays (the rest streams in behind, much faster than it plays). */
const CUE_SEC = 20;

/** The song open on the page. */
export interface OpenSong {
  row: IndexRow;
  analysis: AuditionAnalysis;
  buffer: AudioBuffer;
  candidates: readonly ReviewCandidate[];
}

/** A decision that can be undone: the song's file before it. */
interface Decision {
  songId: number;
  what: string;
  before: Override;
}

/** A save that needs a look; `retry` when nothing was written. */
export interface SaveProblem {
  songId: number;
  title: string;
  text: string;
  retry: (() => void) | null;
}

interface Stored {
  song: number | null;
  volume: number;
  marks: boolean;
}

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function readStored(): Stored {
  let x: unknown = null;
  try {
    x = JSON.parse(localStorage.getItem(STORE) ?? 'null');
  } catch {
    // Nothing kept: the defaults.
  }
  const r = isRecord(x) ? x : {};
  return { song: typeof r.song === 'number' ? r.song : null, volume: typeof r.volume === 'number' ? r.volume : 0.8, marks: r.marks === true };
}

export class ReviewSession {
  rows = $state.raw<readonly IndexRow[]>([]);
  overrides = $state.raw<ReadonlyMap<number, Override>>(new Map());
  song = $state.raw<OpenSong | null>(null);
  /** The song being opened, while it loads. */
  opening = $state<number | null>(null);
  candidate = $state(0);
  landing = $state.raw<Landing>({ beat: 0, pickupBeats: 0 });
  filter = $state<Filter>('todo');
  playing = $state(false);
  volume = $state(0.8);
  marks = $state(true);
  saving = $state(0);
  /** With the cloud's store (D630): saves this server still has to send to the cloud («Pendent de desar»). */
  pending = $state(0);
  problems = $state.raw<readonly SaveProblem[]>([]);
  decisions = $state.raw<readonly Decision[]>([]);
  /** What the last key did, or why it did nothing. */
  message = $state('');
  /** The browser plays nothing until a key or a click: the first one starts the sound, and does only that. */
  awake = $state(false);
  error = $state<string | null>(null);

  readonly statuses: ReadonlyMap<number, SongStatus> = $derived(new Map(this.rows.map((r) => [r.id, statusOf(r, this.overrides.get(r.id) ?? {})])));
  readonly progress = $derived(progressOf(this.statuses.values()));
  readonly override: Override = $derived((this.song && this.overrides.get(this.song.row.id)) ?? {});
  /** The open song on the bars its file has now (review.ts onBars): what the pictures draw and the decisions keep. */
  readonly analysis: AuditionAnalysis | null = $derived(this.song ? onBars(this.song.analysis, this.override) : null);
  readonly current: ReviewCandidate | null = $derived(this.song?.candidates[this.candidate] ?? null);
  /** Where the candidate was before any nudge. */
  readonly home: Landing | null = $derived(this.analysis && this.current ? landingOf(this.analysis, this.override, this.current) : null);
  readonly nudged: boolean = $derived(this.home != null && !sameLanding(this.home, this.landing));
  /** How many beats the hook is from the candidate's own place (the readout «+1 beat»). */
  readonly offset: number = $derived(this.home ? offsetBeats(this.home, this.landing) : 0);

  readonly cueInfo: HookCue = $derived((this.current && this.override.hookCues?.[this.current.id]) ?? {
    note: this.current?.ai?.note ?? '', voiceSec: this.current?.ai?.voiceSec ?? null,
  });

  readonly invalidVoice = $derived(this.analysis != null && this.cueInfo.voiceSec != null && !voiceFits(this.analysis, this.landing, this.cueInfo.voiceSec));

  private withCue(o: Override, cue: HookCue): Override {
    if (!this.current) return o;
    return { ...o, hookCues: { ...o.hookCues, [this.current.id]: cue } };
  }

  updateCue(patch: Partial<HookCue>): void {
    if (!this.song || this.opening != null || !this.current) return;
    const cue = { ...this.cueInfo, ...patch };
    if (cue.note === this.cueInfo.note && cue.voiceSec === this.cueInfo.voiceSec) return;
    this.decide(this.song.row, 'Updated transition cue', this.withCue(this.override, cue));
  }

  markVoice = (): void => {
    if (!this.analysis) return;
    const sec = Math.round(this.position() * 1000) / 1000;
    if (!voiceFits(this.analysis, this.landing, sec)) {
      this.message = 'Place the cursor at least 0.1 s before the pickup, within 12 s of the hook.';
      return;
    }
    this.updateCue({ voiceSec: sec });
    this.seek(sec, true);
  };

  private readonly player = new SongPlayer();
  /**
   * The songs stream (audio/streamed-song.ts): a song plays as soon as the seconds round its hook are in, and the rest
   * (the whole song's picture) fills in behind (the user, 18 Dec: "picking songs in hooks or transitions should be quick").
   */
  private readonly loader = new SongLoader(this.player.ctx, { stream: { onFill: refreshPeaks } });
  /** Each song's candidates (data/hooks), fetched once: the next song's ahead of time. */
  private readonly hooks = new Map<number, Promise<unknown>>();
  /** The newest cue: an older one still waiting for its seconds gives up. */
  private cueTurn = 0;
  /** Each song's saves, one after the other; the newest decides whether the song is derived (`versions`). */
  private readonly saves = new Map<number, Promise<void>>();
  private readonly versions = new Map<number, number>();
  /** The files' writes, in the order of the decisions. */
  private written: Promise<void> = Promise.resolve();
  /** When the song on the page opened: a second Enter right after it is the last song's. */
  private openedAt = 0;

  async start(): Promise<void> {
    const stored = readStored();
    this.volume = this.player.volume = stored.volume;
    this.marks = stored.marks;
    this.player.onEnded = () => (this.playing = false);
    this.awake = this.player.ctx.state === 'running';
    this.player.ctx.onstatechange = () => (this.awake = this.player.ctx.state === 'running');
    const [index, overrides] = await Promise.all([fetchJson('/analysis/index.json'), fetchJson('/api/overrides')]);
    if (!isRecord(overrides)) throw new Error('overrides: bad reply');
    this.rows = indexRows(index);
    this.overrides = new Map(Object.entries(overrides).map(([id, x]) => [Number(id), checkOverride(x)]));
    const asked = Number(new URLSearchParams(location.search).get('song')) || null;
    const first = startSong(this.rows.map((r) => r.id), this.statuses, { asked, last: stored.song });
    if (first != null) await this.open(first);
  }

  /** The song second heard now, for the pictures. */
  position = (): number => this.player.position();

  private store(): void {
    const stored: Stored = { song: this.song?.row.id ?? null, volume: this.volume, marks: this.marks };
    try {
      localStorage.setItem(STORE, JSON.stringify(stored));
    } catch {
      // Not kept: the next visit starts at the first song to review.
    }
  }

  /** The first key or click: the sound may start. */
  wake(): void {
    this.awake = true;
    void this.player.ctx.resume();
    this.replay();
  }

  // ------------------------------------------------------------------------------------------ songs
  async open(id: number): Promise<void> {
    const row = this.rows.find((r) => r.id === id);
    if (!row) return;
    this.halt();
    this.opening = id;
    this.error = null;
    this.keepDecoded(id);
    try {
      await this.saves.get(id); // its last decision still deriving: then its bars are the ones it has now
      const [{ buffer, analysis }, hooks] = await Promise.all([this.loader.ensure(id), this.hooksOf(id)]);
      if (this.opening !== id) return; // another song was asked for meanwhile
      const candidates = reviewCandidates(analysis, isAutoHooksMeta(hooks) ? hooks.candidates : []);
      this.song = { row, analysis, buffer, candidates };
      this.opening = null;
      this.openedAt = performance.now();
      history.replaceState(null, '', `?song=${id}`);
      this.store();
      this.choose(firstCandidate(this.override, candidates));
      this.loader.fillRest(id, this.analysis ? runUpFrom(this.analysis, this.landing) : 0);
      this.prepareNext();
    } catch (error) {
      if (this.opening !== id) return;
      this.opening = null;
      this.song = null;
      this.error = `${row.title}: ${errorText(error)}`;
    }
  }

  private neighbour(step: 1 | -1, from = this.song?.row.id ?? this.opening): number | null {
    return nextSong(this.rows.map((r) => r.id), this.statuses, this.filter, from ?? null, step);
  }

  private hooksOf(id: number): Promise<unknown> {
    let hooks = this.hooks.get(id);
    if (!hooks) {
      hooks = fetchJson(`/data/hooks/${id}.json`).catch(() => null);
      this.hooks.set(id, hooks);
    }
    return hooks;
  }

  /** The next song's seconds round its first candidate stream in while this one plays, so Enter goes on at once. */
  private prepareNext(): void {
    const next = this.neighbour(1);
    this.keepDecoded(this.song?.row.id ?? null, next);
    if (next == null) return;
    void (async () => {
      const [{ analysis }, hooks] = await Promise.all([this.loader.ensure(next), this.hooksOf(next)]);
      const candidates = reviewCandidates(analysis, isAutoHooksMeta(hooks) ? hooks.candidates : []);
      const override = this.overrides.get(next) ?? {};
      const c = candidates[firstCandidate(override, candidates)];
      if (!c) return;
      const a = onBars(analysis as AuditionAnalysis, override);
      const from = runUpFrom(a, landingOf(a, override, c));
      await this.loader.span(next, from - 1, from + CUE_SEC);
    })().catch(() => {}); // opening it says why
  }

  private keepDecoded(...ids: (number | null)[]): void {
    this.loader.retain(ids);
    for (const id of [...this.hooks.keys()]) if (!ids.includes(id)) this.hooks.delete(id);
  }

  step(step: 1 | -1): void {
    const to = this.neighbour(step);
    if (to != null) void this.open(to);
    else this.message = this.filter === 'all' ? 'There is no other song.' : 'No other song in this list.';
  }

  setFilter(filter: Filter): void {
    this.filter = filter;
    if (this.song) this.prepareNext();
  }

  /** On to the next song of the list after a decision; at the end of it, stay and say so. */
  private goOn(): void {
    const next = this.neighbour(1);
    if (next != null) return void this.open(next);
    this.halt();
    const { todo, later: waiting } = this.progress;
    this.message = todo > 0 ? `The end of this list: ${todo} songs not reviewed yet.` : waiting > 0 ? `Every song seen: ${waiting} waiting in «Later».` : 'Every song has its hook.';
  }

  // ------------------------------------------------------------------------------------------ the hook
  choose(i: number): void {
    const { song, analysis } = this;
    const c = song?.candidates[i];
    if (!analysis || !c) return;
    this.candidate = i;
    this.landing = landingOf(analysis, this.override, c);
    this.replay();
  }

  stepCandidate(step: 1 | -1): void {
    const n = this.song?.candidates.length ?? 0;
    if (n) this.choose((this.candidate + step + n) % n);
  }

  private move(to: (a: AuditionAnalysis, landing: Landing) => Landing): void {
    if (!this.analysis || !this.current) return;
    const moved = to(this.analysis, this.landing);
    if (sameLanding(moved, this.landing)) return;
    this.landing = moved;
    this.replay();
  }

  nudgeBars = (n: number): void => this.move((a, l) => moveByBars(a, l, n));
  nudgeBeats = (n: number): void => this.move((a, l) => moveByBeats(a, l, n));
  nudgePickup = (n: number): void => this.move((_, l) => changePickup(l, n));
  hookAt = (beat = false): void => {
    const sec = this.position();
    this.move((a, l) => beat ? { ...l, beat: nearest(a.beats, sec) } : moveTo(a, l, sec));
  };
  resetNudge = (): void => this.move((_, l) => this.home ?? l);

  // ------------------------------------------------------------------------------------------ the sound
  private cue(from: number, fromSilence = false): void {
    const { song } = this;
    if (!song) return;
    const turn = ++this.cueTurn;
    const id = song.row.id;
    const span: [number, number] = [Math.max(0, from - 1), from + CUE_SEC];
    if (this.loader.has(id, ...span)) return this.cueNow(from, fromSilence);
    // Its seconds are still streaming in: they come in a fraction of a second, then it plays.
    this.player.seek(from);
    this.playing = true;
    this.loader.span(id, ...span).then(() => {
      if (turn === this.cueTurn && this.song?.row.id === id) this.cueNow(from, fromSilence);
    }, (error: unknown) => {
      if (turn !== this.cueTurn) return;
      this.playing = false;
      this.error = `${song.row.title}: ${errorText(error)}`;
    });
  }

  private cueNow(from: number, fromSilence: boolean): void {
    const { song, analysis, landing } = this;
    if (!song || !analysis) return;
    const { buffer } = song;
    const at = landingSec(analysis, landing);
    const beat = barSecAt(analysis, landing) / analysis.tempo.beatsPerBar;
    const count = Array.from({ length: analysis.tempo.beatsPerBar }, (_, k) => at - (analysis.tempo.beatsPerBar - k) * beat);
    this.player.play({ buffer, from, landing: at, count, gainDb: analysis.loudness?.gainToTargetDb ?? 0, fromSilence }, this.marks);
    this.playing = true;
  }

  /** Replay the landing, independently of the cursor. */
  replay = (): void => {
    if (this.analysis) this.cue(runUpFrom(this.analysis, this.landing));
  };

  /** As it starts in the show with no song before it: a count, then its pickup and the hook. */
  landFromSilence = (): void => {
    const { analysis } = this;
    if (!analysis) return;
    const beat = barSecAt(analysis, this.landing) / analysis.tempo.beatsPerBar;
    this.cue(Math.max(0, landingSec(analysis, this.landing) - this.landing.pickupBeats * beat), true);
  };

  seek = (sec: number, play = this.playing): void => {
    if (!this.song || this.opening != null) return;
    const at = Math.max(0, Math.min(sec, this.song.buffer.duration - 0.1));
    if (play) this.cue(at);
    else {
      this.halt();
      this.player.seek(at);
    }
  };

  /** A grain of the song at `sec` while its wave is dragged; `rate` follows the hand. */
  scrub = (sec: number, rate: number): void => {
    if (!this.song) return;
    if (!this.loader.has(this.song.row.id, sec, sec + 1)) void this.loader.span(this.song.row.id, sec - 2, sec + 2).catch(() => {});
    this.player.grain(this.song.buffer, sec, this.song.analysis.loudness?.gainToTargetDb ?? 0, rate);
  };

  halt(): void {
    this.cueTurn++;
    this.player.stop();
    this.playing = false;
  }

  toggle = (): void => {
    if (this.playing) this.halt();
    else this.seek(this.position(), true);
  };

  setVolume(v: number): void {
    this.volume = this.player.volume = v;
    this.store();
  }

  setMarks(on: boolean): void {
    this.marks = on;
    this.store();
  }

  // ------------------------------------------------------------------------------------------ decisions
  /** The song whose decision a key makes now: none while the next one opens. */
  private deciding(): OpenSong | null {
    return this.opening == null && performance.now() - this.openedAt > OPEN_GUARD_MS ? this.song : null;
  }

  approve = (): void => {
    const { analysis, current, landing } = this;
    const song = this.deciding();
    if (!song || !analysis || !current || this.invalidVoice) return;
    const wanted = { sec: landingSec(analysis, landing), pickupBeats: landing.pickupBeats, voiceSec: this.cueInfo.voiceSec };
    const reviewed = current.ai ? this.withCue(this.override, this.cueInfo) : this.override;
    this.decide(song.row, 'Confirmed', approve(analysis, reviewed, current, landing), (derived) => landingProblem(derived, current.id, BEST_TAG, wanted));
    this.goOn();
  };

  /** «M»: the candidate playing marked as an alternate hook (a reserve hook beyond two), or unmarked; the song stays. */
  mark = (): void => this.marking('mark');

  /** ⇧M: the marked candidate playing from alternate to reserve hook, or back. */
  switchMark = (): void => this.marking('switch');

  private marking(how: 'mark' | 'switch'): void {
    const { analysis, current, landing } = this;
    const song = this.deciding();
    if (!song || !analysis || !current || this.invalidVoice) return;
    const who = `Candidate ${this.candidate + 1}`;
    const reviewed = current.ai ? this.withCue(this.override, this.cueInfo) : this.override;
    const result = (how === 'mark' ? mark : switchMark)(analysis, reviewed, song.candidates, current, landing);
    if (!result) {
      this.message = how === 'switch' ? `${who} isn’t marked: M marks it first.` : `${who} is the best hook, and every other candidate is marked or rejected: make another one the best (Enter) first.`;
      return;
    }
    const wanted = { sec: landingSec(analysis, landing), pickupBeats: landing.pickupBeats, voiceSec: this.cueInfo.voiceSec };
    const { tag } = result;
    const name = (id: string) => `candidate ${song.candidates.findIndex((c) => c.id === id) + 1}`;
    this.decide(song.row, markWords(result, how, who, name, this.override), result.override, tag ? (derived) => landingProblem(derived, current.id, tag, wanted) : undefined);
  }

  later = (): void => {
    const song = this.deciding();
    if (!song) return;
    this.decide(song.row, 'Later', later(this.override));
    this.goOn();
  };

  reject = (): void => {
    const { analysis, current } = this;
    const song = this.deciding();
    if (!song || !analysis || !current) return;
    const { override, next } = reject(analysis, this.override, song.candidates, current.id);
    this.decide(song.row, `Rejected candidate ${this.candidate + 1}`, override);
    if (next != null) return this.choose(next);
    this.halt();
    this.message = 'Every candidate is rejected. Play the song from anywhere (click on its picture), press H where the hook starts, then Enter; or leave it for later.';
  };

  undo = (): void => {
    const decision = this.decisions.at(-1);
    if (!decision) return void (this.message = 'Nothing to undo.');
    this.decisions = this.decisions.slice(0, -1);
    const row = this.rows.find((r) => r.id === decision.songId);
    if (!row) return;
    this.put(row, decision.before);
    this.message = `Undone: ${decision.what}, ${row.title}.`;
    void this.open(row.id);
  };

  private decide(row: IndexRow, what: string, override: Override, check?: (derived: AuditionAnalysis) => string | null): void {
    this.decisions = [...this.decisions, { songId: row.id, what, before: this.overrides.get(row.id) ?? {} }];
    this.put(row, override, check);
    this.message = `${what}: ${row.title}, ${row.artist}.`;
  }

  /** Write the song's file now, then derive the song from it in the background, unless a newer decision on it came. */
  private put(row: IndexRow, override: Override, check?: (derived: AuditionAnalysis) => string | null): void {
    this.overrides = new Map(this.overrides).set(row.id, override);
    this.problems = this.problems.filter((p) => p.songId !== row.id);
    this.saving++;
    const version = (this.versions.get(row.id) ?? 0) + 1;
    this.versions.set(row.id, version);
    const written = this.written.then(() => this.post(`/api/override/${row.id}?derive=0`, override));
    this.written = written.then(() => {}, () => {});
    const save = async () => {
      try {
        this.notePending(await written);
        if (this.versions.get(row.id) !== version) return;
        const reply = await this.post(`/api/derive/${row.id}`);
        // The Mac app's review server can't derive (no Python there): the song stays as it is here, and the prep
        // derives it after the agents' pull.
        if (reply.derived === false) return;
        const derived = checkDerived(reply);
        if (this.versions.get(row.id) !== version) return; // derived from a newer file, whose own turn comes
        const open = this.loader.get(row.id);
        if (open) open.analysis = derived;
        const problem = check?.(derived) ?? null;
        if (problem) this.problems = [...this.problems, { songId: row.id, title: row.title, text: `saved, but ${problem}.`, retry: null }];
      } catch (error) {
        if (this.versions.get(row.id) !== version) return;
        this.problems = [...this.problems, { songId: row.id, title: row.title, text: `not saved (${errorText(error)}).`, retry: () => this.put(row, override, check) }];
      } finally {
        this.saving--;
      }
    };
    this.saves.set(row.id, (this.saves.get(row.id) ?? Promise.resolve()).then(save));
  }

  private pendingTimer: ReturnType<typeof setTimeout> | null = null;
  /** How many saves the server still has to send to the cloud; while any, asked again every 5 s until they're sent. */
  private notePending(reply: SaveReply): void {
    if (reply.pending === undefined) return;
    this.pending = reply.pending;
    if (this.pending > 0 && !this.pendingTimer) {
      this.pendingTimer = setTimeout(async () => {
        this.pendingTimer = null;
        try {
          const now: unknown = await fetchJson('/api/review-pending');
          if (isRecord(now) && typeof now.pending === 'number') this.notePending({ ok: true, pending: now.pending });
        } catch {
          this.notePending({ ok: true, pending: this.pending });
        }
      }, 5000);
    }
  }

  private async post(url: string, body?: Override): Promise<SaveReply> {
    const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    const reply: unknown = await response.json();
    if (!isSaveReply(reply)) throw new Error('unexpected reply');
    if (!reply.ok) throw new Error(reply.error ?? reply.log ?? 'the relay refused it');
    return reply;
  }
}

const MARKS: Record<string, string> = { [ALTERNATE_TAG]: 'an alternate hook', [RESERVE_TAG]: 'a reserve hook' };

/** What a mark did, in words: «Candidate 2 marked as an alternate hook», «Candidate 4 made an alternate hook, candidate 3 a reserve hook». */
function markWords(r: MarkResult, how: 'mark' | 'switch', who: string, name: (id: string) => string, before: Override): string {
  if (r.tag == null) return `${who} unmarked`;
  const words = [`${who} ${how === 'mark' ? 'marked as' : 'made'} ${MARKS[r.tag]}`];
  if (r.demoted) words.push(`${name(r.demoted)} a reserve hook`);
  if (r.standIn) words.push(`${name(r.standIn)} is the best hook meanwhile, provisionally`);
  if ((before.downbeatShiftBeats ?? null) !== (r.override.downbeatShiftBeats ?? null)) words.push('the song’s bars moved with it, and its other hooks');
  return words.join(', ');
}

function checkDerived({ analysis }: SaveReply): AuditionAnalysis {
  const problems = analysisProblems(analysis);
  if (problems.length) throw new Error(`the song derived again: ${problems.join(', ')}`);
  return analysis as AuditionAnalysis; // checked just above; the pages' own fields are optional
}
