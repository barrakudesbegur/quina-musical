// The hook editor's session: the song on the page, its hooks and marks, what is selected, and the one sound that plays (the
// song, or a transition into it). Every edit goes through slots.ts, becomes one undo step and is saved at once. The
// components draw it; the pure parts are in their own modules (slots, history, view, keys, transitions/queue).
import type { Analysis } from '../analysis.ts';
import { fetchJson, isRecord } from '../audio/loader.ts';
import { trimDbFor } from '../plan/planner.ts';
import { RECIPES, type RecipeId } from '../plan/recipes.ts';
import { TransitionLab, type Side, type Take } from '../transitions/lab.ts';
import { copyText } from '../transitions/copy.ts';
import { TransitionQueue, type Entry, type Goal } from '../transitions/queue.ts';
import { NO_STEPS, edited, loadSteps, redone, sameFile, storeSteps, undone, type Steps } from './history.ts';
import type { Action } from './keys.ts';
import { readLevels, suggestedLeadIn, type Levels } from './levels.ts';
import { checkOverride, isAutoHooksMeta, type HookCandidate, type Override } from './override.ts';
import { fillPeaks } from './peaks.ts';
import { Player } from './player.ts';
import { Saver } from './saver.svelte.ts';
import {
  accept, addMark, byBeats, hookAt, marksOf, moveMark, nearest, onBars, place, readHooks, remove, removeMark, setAvoided, setLeadIn, slotsOf, statusOf, swap, withHook,
  type Hooks, type MarkView, type PlacedHook, type SlotId, type Song, type SongStatus,
} from './slots.ts';
import { indexRows, type AuditionAnalysis, type IndexRow } from './song-data.ts';
import { following, showing, spanAt, type Span } from './view.ts';

/** A digit on a slot that has a hook also plays from it. A trial: false only selects it. */
const PLAY_ON_SELECT = true;
/** The seconds of a song that must be in before it plays from somewhere; the rest streams in behind. */
const READY_SEC = 12;
const FIRST_VIEW_SEC = 24;
const LAST_SONG = 'hook-editor.song';

export type Selection = { kind: 'hook'; slot: SlotId } | { kind: 'mark'; index: number } | null;

interface OpenSong {
  row: IndexRow;
  /** As the prep last derived it. */
  analysis: AuditionAnalysis;
  candidates: readonly HookCandidate[];
  levels: Levels | null;
  buffer: AudioBuffer;
}
type SongFiles = Pick<OpenSong, 'analysis' | 'candidates' | 'levels'>;

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export class EditorSession {
  rows = $state.raw<readonly IndexRow[]>([]);
  private overrides = $state.raw<ReadonlyMap<number, Override>>(new Map());
  open = $state.raw<OpenSong | null>(null);
  /** The song being opened, while it loads. */
  opening = $state<number | null>(null);
  error = $state<string | null>(null);
  /** What the last key couldn't do. */
  message = $state('');
  selection = $state.raw<Selection>(null);
  view = $state.raw<Span>({ from: 0, to: FIRST_VIEW_SEC });
  /** More of the open song's audio is in: its pictures are drawn again. */
  filled = $state(0);
  /** What an edit under the pointer would save, until it's let go. */
  private draft = $state.raw<Override | null>(null);
  private steps = $state.raw<Steps>(NO_STEPS);

  /** What plays, or would with Space. */
  mode = $state<'song' | 'transition'>('song');
  playing = $state(false);
  /** The playheads as drawn, in the song's seconds and on the transition's clock (tick). */
  songHead = $state(0);
  takeHead = $state(0);
  /** The transition on the page. */
  take = $state.raw<Take | null>(null);
  /** How many transitions wait, and whether something was asked for that isn't ready. */
  queued = $state.raw<{ ready: number; waiting: 'next' | 'again' | null; heardIsOld: boolean; freshReady: boolean; problem: string | null }>({ ready: 0, waiting: null, heardIsOld: false, freshReady: false, problem: null });

  readonly statuses: ReadonlyMap<number, SongStatus> = $derived(new Map(this.rows.map((r) => [r.id, statusOf(r, this.overrides.get(r.id) ?? {})])));
  readonly done = $derived([...this.statuses.values()].filter((s) => s === 'done').length);
  private readonly saved: Override = $derived((this.open && this.overrides.get(this.open.row.id)) ?? {});
  private readonly shown: Override = $derived(this.draft ?? this.saved);
  /** The open song on the bars its file has (slots.ts onBars). */
  readonly analysis: AuditionAnalysis | null = $derived(this.open ? onBars(this.open.analysis, this.shown) : null);
  readonly hooks: Hooks = $derived(this.open ? readHooks(this.open.row.id, this.shown) : new Map());
  readonly slots: readonly SlotId[] = $derived(slotsOf(this.hooks));
  readonly marks: readonly MarkView[] = $derived(this.open ? marksOf(this.open.analysis, this.shown) : []);
  readonly canUndo = $derived(this.steps.past.length > 0);
  readonly canRedo = $derived(this.steps.future.length > 0);
  /** The hook the transitions land on. */
  readonly target: PlacedHook | null = $derived((this.selection?.kind === 'hook' ? this.hooks.get(this.selection.slot) : null) ?? this.hooks.get('best') ?? null);

  readonly saver = new Saver((songId, analysis) => {
    this.files.delete(songId);
    if (this.open?.row.id === songId) this.open = { ...this.open, analysis };
  });
  private readonly lab = new TransitionLab((buffer, from, to) => {
    fillPeaks(buffer, from, to);
    if (buffer === this.open?.buffer) this.filled++;
  });
  private readonly player = new Player(this.lab.ctx, this.lab.clock);
  private readonly queue: TransitionQueue<Take>;
  private readonly files = new Map<number, Promise<SongFiles>>();
  /** The newest thing asked of the sound: an older one still loading gives up. */
  private turn = 0;
  /** The view follows the playhead until the user looks elsewhere. */
  private follows = true;

  constructor() {
    this.player.onEnded = () => (this.playing = false);
    this.queue = new TransitionQueue<Take>({
      render: async (goal, source, options) => {
        const next = this.nextToDo();
        this.lab.keep([goal.songId, source.aId, ...(this.open ? [this.open.row.id] : []), ...(next ? [next.id] : []), ...this.queue.songsInUse()]);
        const [a, b] = await Promise.all([this.outgoing(source.aId), this.incoming(goal)]);
        return this.lab.render(a, b, source, options);
      },
      songsBefore: () => this.rows.map((r) => r.id),
      play: (entry) => this.playTake(entry),
      changed: () => {
        const { ready, waiting, heardIsOld, fresh, problem } = this.queue;
        this.queued = { ready: ready.length, waiting, heardIsOld, freshReady: fresh != null, problem };
      },
    });
  }

  async start(): Promise<void> {
    const [index, overrides] = await Promise.all([fetchJson('/analysis/index.json'), fetchOverrides()]);
    this.overrides = overrides;
    // A song left out of the show has nothing to decide.
    this.rows = indexRows(index).filter((r) => statusOf(r, this.overrides.get(r.id) ?? {}) !== 'out');
    this.lab.cards = this.rows.map(({ id, title, artist }) => ({ id, title, artist }));
    const asked = Number(new URLSearchParams(location.search).get('song')) || Number(localStorage.getItem(LAST_SONG));
    const first = this.rows.find((r) => r.id === asked) ?? this.rows.find((r) => this.statuses.get(r.id) !== 'done') ?? this.rows[0];
    if (!first) throw new Error('no songs prepared');
    await this.openSong(first.id);
  }

  /**
   * The window has the focus again: another tab or an agent may have saved meanwhile. An edit saves the song's whole
   * file, so it must start from the newest one, or it would undo theirs. Not over a save of this page still on its way.
   */
  refresh = async (): Promise<void> => {
    const { saver, open } = this;
    if (!open || !saver.quiet) return;
    const saves = saver.count;
    const now = await fetchOverrides().catch(() => null); // offline: what the page has stands
    if (!now || saver.count !== saves || this.draft || this.open !== open) return;
    const before = this.saved;
    if ([...new Set([...now.keys(), ...this.overrides.keys()])].every((id) => sameFile(now.get(id) ?? {}, this.overrides.get(id) ?? {}))) return;
    this.overrides = now;
    if (sameFile(before, this.saved)) return;
    this.steps = loadSteps(localStorage, open.row.id, this.saved);
    this.selection = null;
    this.say('This song was changed somewhere else: here it is as it is now.');
    this.aim();
  };

  // ------------------------------------------------------------------------------------------ the songs
  private filesOf(id: number): Promise<SongFiles> {
    let files = this.files.get(id);
    if (!files) {
      const optional = (url: string) => fetchJson(url).catch(() => null);
      files = Promise.all([fetchJson(`/analysis/${id}.json`), optional(`/data/hooks/${id}.json`), optional(`/data/levels/${id}.json`)])
        // The song's analysis is checked where its audio is loaded (audio/loader.ts); this one is never handed to the engine's
        // stores, which write their own try into theirs.
        .then(([analysis, hooks, levels]) => ({ analysis: analysis as AuditionAnalysis, candidates: isAutoHooksMeta(hooks) ? hooks.candidates : [], levels: readLevels(levels) }));
      files.catch(() => this.files.delete(id));
      this.files.set(id, files);
    }
    return files;
  }

  async openSong(id: number): Promise<void> {
    const row = this.rows.find((r) => r.id === id);
    if (!row || this.opening === id) return;
    const goesOn = this.playing;
    this.stop();
    this.opening = id;
    this.error = null;
    this.message = '';
    try {
      const [files, { buffer }] = await Promise.all([this.filesOf(id), this.lab.songs.ensure(id)]);
      if (this.opening !== id) return; // another one was asked for meanwhile
      this.open = { row, buffer, ...files };
      this.opening = null;
      this.selection = null;
      this.draft = null;
      this.take = null;
      this.mode = 'song';
      this.steps = loadSteps(localStorage, id, this.overrides.get(id) ?? {});
      this.follows = true;
      this.view = spanAt(files.analysis.source.durationSec, 0, this.view.to - this.view.from, 0);
      this.player.place(0);
      localStorage.setItem(LAST_SONG, String(id));
      history.replaceState(null, '', `?song=${id}`);
      if (goesOn) void this.playSong(0);
      this.lab.songs.fillRest(id);
      this.aim();
      void this.preload();
    } catch (error) {
      if (this.opening !== id) return;
      this.opening = null;
      this.error = `${row.title}: ${errorText(error)}`;
    }
  }

  step(by: 1 | -1): void {
    const at = this.rows.findIndex((r) => r.id === (this.opening ?? this.open?.row.id));
    const row = this.rows[at + by];
    if (row) void this.openSong(row.id);
  }

  /** The next song without its best hook, round the list. */
  private nextToDo(): IndexRow | null {
    const at = this.rows.findIndex((r) => r.id === this.open?.row.id);
    return [...this.rows.slice(at + 1), ...this.rows.slice(0, Math.max(0, at))].find((r) => this.statuses.get(r.id) !== 'done') ?? null;
  }

  /** The next song's files, its first seconds and a transition into it get ready while this one is on the page. */
  private async preload(): Promise<void> {
    const next = this.nextToDo();
    if (!next) return this.queue.lookAhead(null);
    for (const id of [...this.files.keys()]) if (id !== next.id && id !== this.open?.row.id) this.files.delete(id);
    try {
      const files = await this.filesOf(next.id);
      await this.lab.songs.span(next.id, 0, READY_SEC);
      if (this.nextToDo()?.id !== next.id) return;
      const best = readHooks(next.id, this.overrides.get(next.id) ?? {}).get('best');
      this.queue.lookAhead(best ? goalOf(next.id, files, best) : null);
    } catch (error) {
      console.warn('preload', next.id, error); // opening it says why
    }
  }

  // ------------------------------------------------------------------------------------------ the edits
  /** What slots.ts edits. Always from what is saved: a drag's draft is worked out anew from it at each move. */
  private get song(): Song | null {
    const { open, saved } = this;
    return open && { analysis: onBars(open.analysis, saved), override: saved, candidates: open.candidates };
  }

  leadInOf(hook: PlacedHook): number {
    return hook.leadInSec ?? suggestedLeadIn(this.open?.levels ?? null, this.open?.analysis.beats ?? [], hook.sec);
  }

  /** Save an edit as one undo step. One that changes nothing isn't one. */
  private commit(next: Override): void {
    this.draft = null;
    const { open, saved } = this;
    if (!open || sameFile(next, saved)) return;
    this.write(next, edited(this.steps, saved));
  }

  private write(file: Override, steps: Steps): void {
    const id = this.open?.row.id;
    if (id == null) return;
    this.steps = steps;
    storeSteps(localStorage, id, file, steps);
    this.overrides = new Map(this.overrides).set(id, file);
    this.saver.save(id, file);
    this.message = '';
    this.aim();
  }

  private back(to: ReturnType<typeof undone>): void {
    this.draft = null;
    if (!to) return;
    this.write(to.file, to.steps);
    const { selection } = this;
    if (selection?.kind === 'hook' ? !this.hooks.has(selection.slot) : selection && !this.marks[selection.index]) this.selection = null;
    this.aim();
  }
  undo = (): void => this.back(undone(this.steps, this.saved));
  redo = (): void => this.back(redone(this.steps, this.saved));

  /** A drag: `edit` as it would be if let go now. */
  preview(edit: (song: Song) => Override): void {
    if (this.song) this.draft = edit(this.song);
  }
  /** The drag is over: its last preview is the edit. */
  drop(): void {
    if (this.draft) this.commit(this.draft);
  }
  cancelDrag(): void {
    this.draft = null;
  }

  /** A dragged mark is let go at `sec`. */
  dropMark(sec: number): void {
    this.drop();
    this.selectMarkAt(sec);
    this.aim();
  }

  /** Marks are kept in song order, so one that moved may have another place in the list. */
  private selectMarkAt(sec: number): void {
    this.selection = !this.marks.length ? null : { kind: 'mark', index: nearest(this.marks.map((m) => m.sec), sec) };
  }

  setLeadIn(slot: SlotId, sec: number | null): void {
    if (this.song) this.commit(setLeadIn(this.song, slot, sec));
  }

  swap(from: SlotId, to: SlotId): void {
    if (!this.song || from === to || !this.hooks.has(from)) return;
    this.commit(swap(this.song, from, to));
    this.select({ kind: 'hook', slot: to });
  }

  private nudge(beats: number): void {
    const { song, selection } = this;
    if (!song || !selection) return this.say('Select a hook or a mark to move it.');
    if (selection.kind === 'hook') {
      const hook = this.hooks.get(selection.slot);
      if (hook) this.commit(place(song, selection.slot, byBeats(song.analysis, hook.sec, beats), { free: true }));
      return;
    }
    const sec = byBeats(song.analysis, this.marks[selection.index].sec, beats);
    this.commit(moveMark(song, selection.index, sec));
    this.selectMarkAt(sec);
  }

  private delete(): void {
    const { song, selection } = this;
    if (!song || !selection) return;
    this.commit(selection.kind === 'hook' ? remove(song, selection.slot) : removeMark(song, selection.index));
    this.select(null);
  }

  /** The best hook is right: on to the next song without one. */
  private accept(): void {
    if (this.song) this.commit(accept(this.song));
    const next = this.nextToDo();
    if (next) void this.openSong(next.id);
    else this.say('Every song has its best hook.');
  }

  /** The digit of a slot: a new hook where the playhead (or the selected mark) is, or the one it has. */
  pressSlot(n: number): void {
    const { song } = this;
    const slot = this.slots[n - 1];
    if (!song || !slot) return;
    if (this.hooks.has(slot)) return this.selectHook(slot, PLAY_ON_SELECT);
    const mark = this.selection?.kind === 'mark' ? this.marks[this.selection.index] : null;
    const there = hookAt(this.hooks, mark?.sec ?? this.songPosition());
    if (there) {
      this.selectHook(there.slot);
      return this.say('There is already a hook here.');
    }
    this.commit(place(song, slot, mark?.sec ?? this.songPosition(), { leadInSec: mark?.leadInSec }));
    this.select({ kind: 'hook', slot });
  }

  // ------------------------------------------------------------------------------------------ what is selected
  select(selection: Selection): void {
    this.selection = selection;
    this.aim();
  }

  selectHook(slot: SlotId, play = false): void {
    const hook = this.hooks.get(slot);
    if (!hook) return;
    this.select({ kind: 'hook', slot });
    if (play) this.playSong(hook.sec);
    else this.show(hook.sec);
  }

  selectMark(index: number): void {
    const mark = this.marks[index];
    if (!mark) return;
    this.select({ kind: 'mark', index });
    this.seek(mark.sec);
  }

  private say(message: string): void {
    this.message = message;
  }

  // ------------------------------------------------------------------------------------------ the sound
  /** The song's second heard now. In a transition, where the song is in it: the hook comes as it lands. */
  songPosition = (): number => {
    const { take } = this;
    return this.mode === 'transition' && take ? Math.max(0, take.hookSec + this.takePosition() - take.plan.T) : this.player.position();
  };
  /** The transition's second heard now, on its plan's clock. */
  takePosition = (): number => (this.take?.from ?? 0) + (this.mode === 'transition' ? this.player.position() : 0);

  /** Play the open song from `sec`, as soon as those seconds are in. */
  private playSong(sec: number): void {
    const { open } = this;
    if (!open) return;
    this.queue.stopWaiting();
    this.mode = 'song';
    this.playing = true;
    this.follows = true;
    const { songs } = this.lab;
    const { id } = open.row;
    const turn = ++this.turn;
    const from = Math.min(sec, open.buffer.duration - 0.1);
    const best = this.hooks.get('best') ?? null;
    const gainDb = best ? trimDbFor(open.analysis, withHook(open.analysis, best, 0).hook) : 0;
    this.show(from);
    if (songs.has(id, from, from + READY_SEC)) return this.player.play(open.buffer, from, gainDb);
    this.player.place(from);
    songs.span(id, from, from + READY_SEC).then(
      () => turn === this.turn && this.player.play(open.buffer, from, gainDb),
      (error: unknown) => {
        if (turn !== this.turn) return;
        this.playing = false;
        this.error = `${open.row.title}: ${errorText(error)}`;
      },
    );
  }

  /** Move the song's playhead; it plays on if it was playing. */
  seek(sec: number): void {
    const to = Math.max(0, Math.min(sec, (this.open?.buffer.duration ?? 0) - 0.1));
    if (this.playing) return this.playSong(to);
    this.turn++;
    this.mode = 'song';
    this.player.place(to);
    this.show(to);
  }

  seekTake(sec: number): void {
    const { take } = this;
    if (!take) return;
    const at = Math.max(0, sec - take.from);
    if (this.playing) return this.playAt(take, at);
    this.mode = 'transition';
    this.player.place(at);
  }

  private playTake({ take }: Entry<Take>): void {
    this.take = take;
    this.message = '';
    this.playAt(take, 0);
    this.show(take.hookSec);
  }

  private playAt(take: Take, sec: number): void {
    this.turn++;
    this.mode = 'transition';
    this.playing = true;
    this.player.play(take.buffer, sec);
  }

  private toggle(): void {
    if (this.playing || this.queued.waiting) return this.stop();
    if (this.mode === 'song') return this.playSong(this.player.position());
    const { take } = this;
    const at = this.player.position();
    if (take) this.playAt(take, at < take.buffer.duration - 0.1 ? at : 0);
  }

  private stop(): void {
    this.turn++;
    this.queue.stopWaiting();
    this.player.stop();
    this.playing = false;
  }

  // ------------------------------------------------------------------------------------------ the transitions
  /** The hook in hand may have changed: the transitions into it follow. */
  private aim(): void {
    const { open, target } = this;
    this.queue.aim(open && target ? goalOf(open.row.id, open, target) : null);
  }

  next = (): void => this.hear(this.queue.next());
  again = (): void => this.hear(this.queue.again());

  private hear(entry: Entry<Take> | null): void {
    if (entry) return this.playTake(entry);
    // Nothing ready: silence says the key was heard, and it plays the moment it can.
    this.turn++;
    this.player.stop();
    this.playing = false;
  }

  /** The transition on the page is a type the show never uses into this hook. */
  readonly blocked: boolean = $derived(this.take != null && (this.target?.avoid.includes(this.take.plan.recipe) ?? false));

  setBlocked(type: string, blocked: boolean): void {
    const { song, target } = this;
    if (song && target) this.commit(setAvoided(song, target.slot, type, blocked));
  }

  /** When the transition on the page was last copied: its button says so. */
  copied = $state(false);
  private copiedTimer: ReturnType<typeof setTimeout> | undefined;

  /** The transition on the page as text to paste, with where the playhead is in it. */
  copy = async (): Promise<void> => {
    const { take, open } = this;
    const { heard } = this.queue;
    if (!take || !open || !heard) return this.say('Press T first: C copies the transition on the page.');
    const { source, goal } = heard;
    const text = copyText({
      quina: 'transition', type: take.plan.recipe, phase: source.phase, seed: source.seed, asked: source.type, history: source.history,
      from: { song: source.aId, hookSec: take.a.hookSec }, into: { song: goal.songId, hookSec: goal.sec, leadInSec: goal.leadInSec, avoid: goal.avoid },
      atSec: Math.round((this.takeHead - take.plan.T) * 100) / 100,
    }, { from: take.a.title, into: open.row.title });
    try {
      await navigator.clipboard.writeText(text);
    } catch (error) {
      return this.say(`Not copied: ${errorText(error)}`);
    }
    this.copied = true;
    clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => (this.copied = false), 1500);
  };

  private block(): void {
    if (!this.take) return this.say('Press T first: X blocks the transition you hear.');
    this.setBlocked(this.take.plan.recipe, true);
    this.next();
  }

  /** A song as it goes out: on the best hook it has now. */
  private async outgoing(id: number): Promise<Side> {
    const { analysis } = await this.filesOf(id);
    const override = this.overrides.get(id) ?? {};
    const best = readHooks(id, override).get('best') ?? hookOf(analysis);
    if (!best) throw new Error(`${analysis.title} has no hook`);
    return { id, title: analysis.title, ...withHook(onBars(analysis, override), best, 0) };
  }

  /** A song as it comes in, on the queue's hook: the one in hand, or the next song's. */
  private async incoming(goal: Goal): Promise<Side> {
    const { analysis } = await this.filesOf(goal.songId);
    const hook: PlacedHook = { slot: 'best', sec: goal.sec, leadInSec: goal.leadInSec, provisional: false, avoid: goal.avoid };
    return { id: goal.songId, title: analysis.title, ...withHook(onBars(analysis, this.overrides.get(goal.songId) ?? {}), hook, goal.leadInSec) };
  }

  // ------------------------------------------------------------------------------------------ the zoomed view
  /** The user looks somewhere: the view stops following until the playhead is asked for again. */
  look(view: Span): void {
    this.view = view;
    this.follows = false;
  }

  private show(sec: number): void {
    this.follows = true;
    if (this.open) this.view = showing(this.view, this.open.buffer.duration, sec);
  }

  /** Each frame: the playheads, and the view turning the page after the song's. */
  tick(): void {
    this.songHead = this.songPosition();
    this.takeHead = this.takePosition();
    this.follow(this.songHead);
  }

  private follow(sec: number): void {
    const { view } = this;
    if (!this.open || !this.playing || this.draft) return; // nothing moves under a drag
    if (!this.follows) {
      // Back in sight by itself: followed again.
      this.follows = sec >= view.from && sec <= view.to;
      return;
    }
    const next = following(view, this.open.buffer.duration, sec);
    if (next !== view) this.view = next;
  }

  // ------------------------------------------------------------------------------------------ the keys
  act(action: Action): void {
    this.message = '';
    switch (action.do) {
      case 'toggle': return this.toggle();
      case 'stop':
        this.stop();
        return this.select(null);
      case 'seek': return this.mode === 'transition' ? this.seekTake(this.takePosition() + action.sec) : this.seek(this.player.position() + action.sec);
      case 'seekBeats': {
        const { analysis } = this;
        const at = this.songPosition();
        if (!analysis) return;
        const by = byBeats(analysis, at, action.beats) - at;
        return this.mode === 'transition' ? this.seekTake(this.takePosition() + by) : this.seek(at + by);
      }
      case 'nudge': return this.nudge(action.beats);
      case 'mark':
        if (this.song) this.commit(addMark(this.song, this.songPosition()));
        return;
      case 'slot': return this.pressSlot(action.n);
      case 'moveTo': {
        const to = this.slots[action.n - 1];
        if (this.selection?.kind !== 'hook') return this.say('Select a hook first: ⇧ and a digit moves it to that slot.');
        return to && this.swap(this.selection.slot, to);
      }
      case 'delete': return this.delete();
      case 'accept': return this.accept();
      case 'song': return this.step(action.step);
      case 'next': return this.next();
      case 'again': return this.again();
      case 'block': return this.block();
      case 'copy': return void this.copy();
      case 'undo': return this.undo();
      case 'redo': return this.redo();
    }
  }
}

function goalOf(songId: number, { analysis, levels }: SongFiles, hook: PlacedHook): Goal {
  return { songId, sec: hook.sec, leadInSec: hook.leadInSec ?? suggestedLeadIn(levels, analysis.beats, hook.sec), avoid: hook.avoid };
}

/** A song nobody has given a hook in its file: the first the prep found. */
function hookOf(analysis: Analysis): PlacedHook | null {
  const hook = analysis.hooks.find((h) => h.valid);
  return hook ? { slot: 'best', sec: hook.downbeatSec, leadInSec: null, provisional: true, avoid: [] } : null;
}

export const nameOf = (type: string): string => RECIPES[type as RecipeId]?.name ?? type;

async function fetchOverrides(): Promise<ReadonlyMap<number, Override>> {
  const overrides = await fetchJson('/api/overrides');
  if (!isRecord(overrides)) throw new Error('overrides: bad reply');
  return new Map(Object.entries(overrides).map(([id, x]) => [Number(id), checkOverride(x)]));
}
