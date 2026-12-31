// The Game journal: an append-only, numbered record of what happened in the Game (rounds, Queues, landings,
// undos, confirmed Lines, cards in play, settings, scenes, Claims and their verdicts, Winners). The show
// engine writes one entry per fact; a device that restarts, or another device that takes over, replays the
// journal to the same GameRecord and resumes from it. Whoever keeps the Game (the show laptop, and the
// cloud, which extends its record with each upload) keeps the entries in `seq` order; `replayJournal` and
// `extendJournal` share the one reducer every side uses, so they all agree on the result.
// Live playback (decks, effects, the Spin in flight, a Check's snippets) is deliberately not in here: it
// restarts fresh. PRIVATE as a whole: it holds the Queues and the Winners' names.
import { DEFAULT_SIDE, defaultCardType, type AutoSounds, type CheckOutcome, type ClimbTarget, type MusicSet, type RoundKind, type ShowScene, type SoundSettings, type WinKind } from './vocabulary.ts';
import { addPrizeRecord, allPrizeRecords, changePrizeVisibility, registerVerdict, type WinnerBook } from './winner-register.ts';
import { includeFollowed } from './live-cards.ts';
import type { GameSettings, WinnerInfo } from './events.ts';

/**
 * The settings a journal keeps (the one-off `nextRecipe` test override is not one of them). A journal from before
 * D237 lacks `autoSounds` and has the old switches instead (SoundSettings); read its sounds with autoSoundsOf. A
 * journal from before U205 also has the Hold music setting, one from before whats-left 1.2 the engine's own round
 * count, and one from before D335 the Phase's «songs until a winner» guess (OldSettings): read and ignored.
 */
export type JournalSettings = Omit<GameSettings, 'nextRecipe' | 'autoSounds'> & Omit<SoundSettings, 'autoSounds'> & { autoSounds?: AutoSounds } & OldSettings;

/**
 * Settings the engine no longer writes or takes:
 * - before U205 (the user, 28 Nov: Parlem never hands over to Hold music by itself), «Música d'espera»: Hold music
 *   taking over a Parlem after `holdMusicAfterSec`, on or off;
 * - before whats-left 1.2, `roundsTotal`, the engine's own round count (5 by default, whatever the plan said): the
 *   night's rounds are the plan's;
 * - before D335, `songsUntilWinner`, the Phase's guess without cards in play (20 a Game, one less at every landing):
 *   without cards the Phase stays early;
 * - before D387, `autoAdvanceFinal`, whether auto-advance kept going in the final Phase (off by default): the final
 *   Phase keeps auto-advance as the presenters set it, and nothing read the switch since.
 */
export interface OldSettings {
  autoAdvanceFinal?: boolean;
  holdMusicAfterSec?: number;
  holdMusicOn?: boolean;
  roundsTotal?: number;
  /** Read and discard the retired manual phase in older recordings. */
  phaseOverride?: string | null;
  songsUntilWinner?: number;
}

interface EntryBase {
  /** The Game this entry belongs to. */
  gameId: string;
  /** 1, 2, 3… with no gaps within a Game. */
  seq: number;
  /** When it happened (epoch ms). */
  atMs: number;
}

/** A round started: its secure, tie-free Shuffle (the Queue) and the secret seed that blurs its Phase. */
export interface RoundStartedEntry extends EntryBase {
  kind: 'round.started';
  round: number;
  roundKind: RoundKind;
  /** The printed card type the round plays; absent in an older journal: defaultCardType(roundKind). */
  cardType?: string;
  /** The card's side it plays (D178); absent for side 1 (and in an older journal). */
  side?: number;
  queue: number[];
  phaseSeed: number;
  startedAtMs: number;
  targetEndMs: number;
  /** The settings as the round starts (the Pace may reset with a new round). */
  settings: JournalSettings;
  /** The Shuffle's secret seed, kept for debugging (0 for a fixed Queue). */
  shuffleSeed: number;
  /** How many times the Shuffle reshuffled to avoid a Tie: the Queue is draw number `shuffleAttempts` from
   * `shuffleSeed` (0: the first draw was kept). */
  shuffleAttempts: number;
  /** The drum's tile order (drumOrder, D237): PUBLIC, drawn on its own so it tells nothing about the Queue. Absent in an
   * older journal. */
  drumSeed?: number;
}

/**
 * A round resumed by hand (`resumeAt`, plan B): the round as `round.started` would have it, with the songs up
 * to `position` already counted (their real times are unknown: they count from this entry's `atMs`).
 */
export interface RoundResumedEntry extends EntryBase {
  cardsAtShuffle?: string;
  kind: 'round.resumed';
  spared?: number[];
  round: number;
  roundKind: RoundKind;
  /** As in `round.started`. */
  cardType?: string;
  side?: number;
  queue: number[];
  phaseSeed: number;
  startedAtMs: number;
  targetEndMs: number;
  settings: JournalSettings;
  shuffleSeed: number;
  shuffleAttempts: number;
  position: number;
  lineConfirmedFrom: number | null;
  /** As in `round.started`: a resumed round draws a new one. */
  drumSeed?: number;
}

/** A song landed and counts from now. */
export interface SongLandedEntry extends EntryBase {
  kind: 'song.landed';
  /** All standing cards were spared at this landing (D180). */
  spared?: true;
  round: number;
  /** Its Queue index. */
  position: number;
  songId: number;
  /** The hook it landed on (D643: a song heard again lands on the one it landed on longest ago); absent in an older
   * journal. */
  hookId?: string;
  /**
   * The slot the engine aimed this landing at, in s from the landing before (pace.ts slotSec: the Pace, a first play's
   * 18/14, its Phase's stretch, a probable completion's, Auto's steer): the night's forecast learns how the real gaps
   * compare (plan/night.ts). Absent for a round's first landing and in an older journal; the cloud keeps it as any extra
   * field.
   */
  slotSec?: number;
}

/** Back undid the landing at `position`: the song no longer counts and is next again. */
export interface LandingUndoneEntry extends EntryBase {
  kind: 'landing.undone';
  round: number;
  position: number;
  songId: number;
}

/** A claimed Line passed its Check; the Phase climbs towards the Bingo from Queue index `fromPosition`. */
export interface LineConfirmedEntry extends EntryBase {
  kind: 'line.confirmed';
  round: number;
  fromPosition: number;
}

/** The cards in play changed (the ranges as entered; empty clears them). */
export interface CardsSetEntry extends EntryBase {
  kind: 'cards.set';
  /** Replace the spare's pre-paste phone history, including in the room. */
  recovered?: true;
  ranges: string;
  liveCards?: import('./live-cards.ts').LiveCards;
}

/** A setting changed. `settings` holds all of them, as they are now. */
export interface SettingsChangedEntry extends EntryBase {
  kind: 'settings.changed';
  settings: JournalSettings;
  /** The round in play's new target end (epoch ms), when this change set it again: «Auto» picked during a round, from a
   *  Pace picked by hand, counts the rest of the round at Auto's own Pace from then (Q35, the combined verify of 4 Dec).
   *  Absent otherwise, and in an older journal. */
  targetEndMs?: number;
}

/** The show moved to another scene (a resumed laptop must come back in the Interval, not in play). `round` and
 * `roundKind` are the round the scene is about: in `roundStart`, the round being introduced; in `interval` (F56's way
 * back included), the round before the Break, as `throws[].afterRound` counts it (F73: no round is in play there). */
export interface SceneChangedEntry extends EntryBase {
  kind: 'scene.changed';
  scene: ShowScene;
  round: number;
  roundKind: RoundKind;
  /** The round's card type (in `roundStart`, the introduced round's); absent in an older journal. */
  cardType?: string;
  /** The round's side, as `cardType`; absent for side 1. */
  side?: number;
  /** Back in a scene it had left (F56: Enrere at a round's intro, back to the Break): since when that scene was on, so
   * the Break's countdown and guide come back as they were. Absent otherwise: the scene starts at `atMs`. */
  sinceMs?: number;
  /** The night's first intro is at its first step, the Welcome (`roundStart` only). Its second step, the round's name and
   * prizes, is another entry without it, whose `sinceMs` is the Welcome's start: the whole intro has one. */
  welcome?: true;
}

/** A Claim was made. (`winKind`, because `kind` names the entry.) */
export interface ClaimOpenedEntry extends EntryBase {
  kind: 'claim.opened';
  round: number;
  claimId: string;
  cardId: number;
  winKind: WinKind;
  /** The Queue index of the last counted landing when it was made. */
  position: number;
}

/** The presenters decided a Claim. For a valid one, `winningSongId` and `position` are the Winning song and
 * its Queue index; for an invalid one, `winningSongId` is null and `position` is the claim's. */
export interface ClaimDecidedEntry extends EntryBase {
  kind: 'claim.decided';
  round: number;
  claimId: string;
  verdict: 'valid' | 'invalid';
  winningSongId: number | null;
  position: number;
  /** The Check's result when the presenters decided (absent in an older journal). A `valid` verdict is always a
   * passing one (isPassingOutcome), unless `manual`; the cloud flags any other. */
  outcome?: CheckOutcome;
  /** Won or lost by hand from a Review (D121), whatever the card shows; absent otherwise. */
  manual?: true;
}

/** A Claim's Check was put under review before its cue (D118–D120): undecided until the Review ends. */
export interface ClaimReviewingEntry extends EntryBase {
  kind: 'claim.reviewing';
  round: number;
  claimId: string;
}

/** A Review ended with `continue` (D121): the Claim's Check goes on from where it was. */
export interface ClaimContinuedEntry extends EntryBase {
  kind: 'claim.continued';
  round: number;
  claimId: string;
}

/**
 * The marks a Claim's Check has on screen, as the presenters revealed them (D107): after each reveal, a step back
 * (`checkBack`), and a Check starting afresh. A show page reloaded mid-Check comes back at them (1.6), with no song
 * replayed and the next reveal waiting for a press.
 */
export interface ClaimRevealedEntry extends EntryBase {
  kind: 'claim.revealed';
  round: number;
  claimId: string;
  revealed: number;
}

/** A Claim under review was discarded, without a verdict and without any sound (D121). */
export interface ClaimDiscardedEntry extends EntryBase {
  kind: 'claim.discarded';
  round: number;
  claimId: string;
}

/** A Winner's name and notes, as they are now. PRIVATE, like the whole journal. */
export interface WinnerNotedEntry extends EntryBase {
  kind: 'winner.noted';
  deliveredAtMs?: number | null;
  claimId: string;
  name: string | null;
  notes: string | null;
}

/**
 * A round's prizes revealed: by the presenters (`revealPrizes`), or as the round is introduced (`roundIntro`, which
 * a plan with `prizeReveal: 'allSecret'` ignores: plan.ts revealedRounds).
 */
export interface PrizesRevealedEntry extends EntryBase {
  kind: 'prizes.revealed';
  round: number;
  by: 'presenters' | 'intro';
}

/**
 * The Desgraciat's finalists, as the presenters set them (D161, D168): the whole set each time, in order; empty when
 * the finale was called off. `byHand`: this removal left one standing, who wins (D169's rule 5). Who fell, in which
 * group, follows from the landings.
 */
export interface FinaleSetEntry extends EntryBase {
  kind: 'finale.set';
  round: number;
  cardIds: number[];
  byHand?: true;
}

/** When the break ends, as the presenters set it (`intervalEnd`, the user's F31): its guide's end, epoch ms. Only in a
 * break, and only that break's: the next scene forgets it. */
export interface IntervalEndEntry extends EntryBase {
  kind: 'interval.end';
  /** The round the break follows. */
  round: number;
  endMs: number;
  /** `auto`: «Auto» chose it as the Break started, steering the night (the engine's plan/night.ts); absent: the
   * presenters set it. The cloud keeps it as any extra field. */
  by?: 'auto';
}

/**
 * A music set's track came in further along its order than any before it in this Game: `place` is its place in the
 * Game's order of that set (the engine's interval/plan.ts `trackAt`, from the Game's seed), so a resumed Game, on this
 * laptop or another, goes on with the tracks not played yet (the user, 7 Dec 2026: "the same song doesnt play again
 * until all other played, among all breaks"). Doors, breaks and closing all advance `breaks`. Older journals used `end` for a
 * separate ordered playlist.
 */
export interface MusicTrackEntry extends EntryBase {
  kind: 'music.track';
  set: MusicSet;
  place: number;
}

export type JournalEntry =
  | RoundStartedEntry
  | RoundResumedEntry
  | SongLandedEntry
  | LandingUndoneEntry
  | LineConfirmedEntry
  | CardsSetEntry
  // Only previously unseen printed numbers, once per Game. Never a repeated snapshot per phone.
  // Added IDs can include an earlier observation. An explicit empty list means no new cards in play.
  | (EntryBase & { kind: 'cards.followed'; cards: number[]; added?: number[]; deferred?: true })
  | SettingsChangedEntry
  | SceneChangedEntry
  | ClaimOpenedEntry
  | ClaimDecidedEntry
  | ClaimReviewingEntry
  | ClaimContinuedEntry
  | ClaimRevealedEntry
  | ClaimDiscardedEntry
  | (EntryBase & { kind: 'winner.added'; claimId: string; round: number; cardId: number; winKind: WinKind; name: string | null })
  | (EntryBase & { kind: 'winner.archived'; claimId: string; remove: boolean })
  | WinnerNotedEntry
  | PrizesRevealedEntry
  | FinaleSetEntry
  | IntervalEndEntry
  | MusicTrackEntry;
export type JournalEntryKind = JournalEntry['kind'];
type WithoutBase<E> = E extends unknown ? Omit<E, keyof EntryBase> : never;
/** An entry as the engine builds it, before the journal stamps `gameId`, `seq` and `atMs`. */
export type JournalEntryBody = WithoutBase<JournalEntry>;

export interface RecordedLanding {
  spared?: true;
  position: number;
  songId: number;
  atMs: number;
  undone: boolean;
  /** The hook it landed on (`song.landed`); absent in an older journal and for a resumed round's songs. */
  hookId?: string;
}

/** A hook a song landed on (D643). */
export interface LandedHook {
  songId: number;
  hookId: string;
}

/** The last round started, as the journal knows it (GameRecord.round): in play, or out of play the round before. */
export interface RecordedRound {
  /** The cards at the original Shuffle. Later observations never change its Queue or these ranges. */
  cardsAtShuffle?: string;
  number: number;
  kind: RoundKind;
  /** The printed card type it plays. Optional in the type only: the reducer always fills it (defaultCardType(kind)
   * for an older journal), but a record kept from before it may lack it. */
  cardType?: string;
  /** The card's side it plays (D178). Optional in the type only: the reducer fills it (1 when the entry has none). */
  side?: number;
  queue: number[];
  phaseSeed: number;
  startedAtMs: number;
  targetEndMs: number;
  /** Queue index of the last counted landing (−1 before the first). */
  position: number;
  /** What the Phase is climbing towards, and from which Queue index. */
  climbingTo: ClimbTarget;
  climbFrom: number;
  landings: RecordedLanding[];
  shuffleSeed: number;
  shuffleAttempts: number;
  /** The drum's tile order (D237); absent in an older journal. */
  drumSeed?: number;
  /** The Desgraciat's finalists, while its finale is on (`finale.set`); absent otherwise. */
  finale?: { cardIds: number[]; byHand?: true };
}

/** A Claim of the round in progress, as the journal knows it (its Check is live playback: not kept). */
export interface RecordedClaim {
  claimId: string;
  round: number;
  cardId: number;
  kind: WinKind;
  position: number;
  atMs: number;
  /** null while undecided; `discarded` set aside without a verdict (`claim.discarded`, D124). */
  verdict: 'valid' | 'invalid' | 'discarded' | null;
  /** Under review (`claim.reviewing`), until the Review ends; absent otherwise. */
  reviewing?: true;
  /** The marks its Check has on screen (`claim.revealed`), while undecided; absent at none. */
  revealed?: number;
}

/** The Break a round's intro came out of (F56): its start, and its end if the presenters set one (F31). */
export interface IntroBreak {
  sinceMs: number;
  endMs?: number;
  /** Its end was «Auto»'s (`interval.end` `by: 'auto'`), not the presenters'. */
  endByAuto?: true;
}

/** Everything needed to resume the Game: the result of replaying its journal. */
export interface GameRecord {
  gameId: string;
  /** The last entry's `seq` (0 for an empty journal). */
  seq: number;
  cardsInPlay: string;
  liveCards?: import('./live-cards.ts').LiveCards;
  settings: JournalSettings | null;
  /** The last round started (`round.started`, `round.resumed`): the round in play, or out of play (F73: in a Break, at
   * the next round's intro, after the night) the round before. Null before the night's first Shuffle. */
  round: RecordedRound | null;
  /** The scene, and since when (0: the Game has not left `before`). */
  scene: ShowScene;
  sceneSinceMs: number;
  /** In `roundStart` before its Shuffle, the round being introduced (`cardType` as for RecordedRound), and the Break it
   * came out of (F56, absent if none): when it started and, if the presenters set one, its end (`interval.end`), so
   * Enrere at the intro goes back to it as it was. `welcome`: the night's first intro, still at its Welcome. */
  intro: { round: number; kind: RoundKind; cardType?: string; side?: number; fromBreak?: IntroBreak; welcome?: true } | null;
  /** In `interval`, the break's end as the presenters set it (`interval.end`); absent otherwise (the plan's guide). */
  intervalEndMs?: number;
  /** In `interval`, that end is «Auto»'s (its `interval.end` was `by: 'auto'`); absent when the presenters set it. */
  intervalEndByAuto?: true;
  /** The round in progress's Claims, oldest first. */
  claims: RecordedClaim[];
  /**
   * In `check`, the Claims of the Check under way, oldest first: the one that began it and those made during it (a card
   * that passed earlier in it still counts for its Celebration). Known from the journal's order, never from times: a
   * Claim is journaled just before the scene it opens, a few ms earlier on a busy laptop. Empty in any other scene.
   * Optional in the type only: a record kept from before it lacks it, and reads as none.
   */
  checkClaimIds?: string[];
  /**
   * In `check`, whether its first Claim came during a Celebration (a late one): that Celebration comes back if none of the
   * Check's Claims is valid. From the journal's order, as `checkClaimIds`. False in any other scene; optional in the type
   * only, as `checkClaimIds`.
   */
  checkFromCelebration?: boolean;
  /** Claims made in the whole Game: claim ids go on from it. */
  claimCount: number;
  /** The whole Game's Winners (`name` and `notes` are PRIVATE). */
  winners: WinnerInfo[];
  winnerBook?: WinnerBook;
  /** The rounds whose prizes were revealed, and how (plan.ts revealedRounds turns them into what phones see). */
  prizesRevealed: { round: number; by: 'presenters' | 'intro' }[];
  /**
   * The songs counted in this Game's earlier rounds, each once, in the order they first played (D174): a song not in it
   * is a first play, with a longer slot. Folded from each round as the next one starts (foldPlayed). Optional in the type
   * only: a record kept from before it lacks it, and reads as none.
   */
  playedBefore?: number[];
  /**
   * The hooks songs landed on in this Game's earlier rounds (D643), each song and hook once, oldest landing first: a song
   * heard again lands on the hook it landed on longest ago. Folded from each round as the next one starts (foldHooks),
   * from its counted landings that know their hook. Absent while there are none, and in a record kept from before it.
   */
  hooksBefore?: LandedHook[];
  /**
   * Where each music set's order goes on from (`music.track`): one past the furthest place a track of it came in at in
   * this Game. A set missing here starts at its order's first track. Absent before any track came in, and in a journal
   * from before it.
   */
  musicNext?: Partial<Record<MusicSet, number>>;
}

export class JournalError extends Error {
  override name = 'JournalError';
}

type LastEntry = Pick<JournalEntry, 'gameId' | 'seq' | 'atMs'>;

/**
 * «Continua la partida» with two copies to continue, each by its last entry (undefined: empty): whether `theirs`, the
 * cloud's, goes on rather than `mine`, this laptop's. The same Game: only if it has more entries, so the ones this laptop
 * hasn't uploaded yet are never lost, whatever the clocks say. Another Game: if it was played last.
 */
export function goesOn(theirs: LastEntry | undefined, mine: LastEntry | undefined): boolean {
  if (!theirs || !mine) return theirs !== undefined;
  return theirs.gameId === mine.gameId ? theirs.seq > mine.seq : theirs.atMs > mine.atMs;
}

/** Where a Game stands, for a person choosing what to continue (the Mac app's «Continua la partida»): its last entry, and
 * the round and songs counted. The cloud's `/api/ping` gives its current Game's, to organizers and the laptops. */
export interface GameStand extends LastEntry {
  scene: ShowScene;
  /** The last round started (out of play, the one before), or null before the first Shuffle. */
  round: { number: number; kind: RoundKind } | null;
  /** The round being introduced, before its Shuffle. */
  intro: { number: number; kind: RoundKind } | null;
  songsCounted: number;
}

/** `record`'s stand; `atMs`: its last entry's time. */
export function gameStand(record: GameRecord, atMs: number): GameStand {
  const { gameId, seq, scene, round, intro } = record;
  return {
    gameId, seq, atMs, scene,
    round: round && { number: round.number, kind: round.kind },
    intro: scene === 'roundStart' && intro ? { number: intro.round, kind: intro.kind } : null,
    songsCounted: scene === 'before' || !round ? 0 : round.position + 1,
  };
}

/** The record of a Game before its first entry. */
export function emptyRecord(gameId: string): GameRecord {
  return {
    gameId, seq: 0, cardsInPlay: '', settings: null, round: null,
    scene: 'before', sceneSinceMs: 0, intro: null, claims: [], checkClaimIds: [], checkFromCelebration: false, claimCount: 0, winners: [], prizesRevealed: [], playedBefore: [],
  };
}

/**
 * A Game record's round is in play (F73), as the engine's `outOfPlay()` reads its own state: a round started, and the Game
 * at its Shuffle, its songs, a Check or its Celebration; not at the doors, at an intro, in a Break or after the night.
 * Only then is there a resume code (Q36: out of play the last round is over, and its code would bring it back).
 */
export function recordInPlay(record: Pick<GameRecord, 'round' | 'scene' | 'intro'>): boolean {
  return record.round !== null && record.intro === null && (record.scene === 'roundStart' || record.scene === 'play' || record.scene === 'check' || record.scene === 'celebration');
}

/**
 * `playedBefore` as round `next` starts (or is resumed): the round in progress's counted songs (its Queue up to its last
 * counted landing) join it, unless `next` is that same round again (a restart or a resume replaces it). Shared by the
 * journal's replay and the engine, so the two always agree.
 */
export function foldPlayed(playedBefore: readonly number[], round: { number: number; queue: readonly number[]; position: number } | null, next: number): number[] {
  const played = [...playedBefore];
  if (!round || round.number === next) return played;
  const seen = new Set(played);
  for (const songId of round.queue.slice(0, round.position + 1)) {
    if (!seen.has(songId)) {
      seen.add(songId);
      played.push(songId);
    }
  }
  return played;
}

/**
 * `hooksBefore` as round `next` starts (or is resumed), as foldPlayed: the round in progress's counted landings that know
 * their hook join it, each song and hook moving to its latest landing, unless `next` is that same round again.
 */
export function foldHooks(hooksBefore: readonly LandedHook[], round: { number: number; landings: readonly Pick<RecordedLanding, 'songId' | 'hookId' | 'undone'>[] } | null, next: number): LandedHook[] {
  let hooks = hooksBefore.map((h) => ({ ...h }));
  if (!round || round.number === next) return hooks;
  for (const { songId, hookId, undone } of round.landings) {
    if (undone || hookId == null) continue;
    hooks = hooks.filter((h) => h.songId !== songId || h.hookId !== hookId);
    hooks.push({ songId, hookId });
  }
  return hooks;
}

/** The record's `hooksBefore` as round `next` starts: absent while there are none. */
function foldRecordHooks(record: GameRecord, next: number): void {
  const hooks = foldHooks(record.hooksBefore ?? [], record.round, next);
  if (hooks.length) record.hooksBefore = hooks;
  else delete record.hooksBefore;
}

/**
 * Replay a Game's journal into a GameRecord. Entries must be one Game's, in `seq` order with no gaps; a
 * broken journal throws a JournalError rather than resuming from a wrong state.
 */
export function replayJournal(entries: readonly JournalEntry[], gameId = entries[0]?.gameId ?? ''): GameRecord {
  return extendJournal(emptyRecord(gameId), entries);
}

/**
 * Apply more entries to a record: `extendJournal(replayJournal(a), b)` equals `replayJournal([...a, ...b])`.
 * The cloud keeps only the latest record and extends it with each upload, without reading the history
 * back. The record passed in is never changed. The entries must continue it (same Game, `seq` from
 * `record.seq + 1` with no gaps); otherwise it throws a JournalError.
 */
export function extendJournal(record: GameRecord, entries: readonly JournalEntry[]): GameRecord {
  const next = structuredClone(record);
  next.prizesRevealed ??= []; // a record kept from before prize reveals
  next.playedBefore ??= []; // a record kept from before first plays (D174)
  next.checkClaimIds ??= []; // a record kept from before the Check's Claims were kept
  next.checkFromCelebration ??= false;
  for (const entry of entries) {
    if (entry.gameId !== next.gameId) throw new JournalError(`entry ${entry.seq} belongs to game ${entry.gameId}, not ${next.gameId}`);
    if (entry.seq !== next.seq + 1) throw new JournalError(`entry ${entry.seq} follows ${next.seq}: missing or repeated entries`);
    next.seq = entry.seq;
    applyEntry(next, entry);
  }
  return next;
}

function applyEntry(record: GameRecord, entry: JournalEntry): void {
  switch (entry.kind) {
    case 'round.started':
      record.playedBefore = foldPlayed(record.playedBefore ?? [], record.round, entry.round);
      foldRecordHooks(record, entry.round);
      record.settings = { ...entry.settings };
      record.round = {
        cardsAtShuffle: record.cardsInPlay,
        number: entry.round,
        kind: entry.roundKind,
        cardType: entry.cardType ?? defaultCardType(entry.roundKind),
        side: entry.side ?? DEFAULT_SIDE,
        queue: [...entry.queue],
        phaseSeed: entry.phaseSeed,
        startedAtMs: entry.startedAtMs,
        targetEndMs: entry.targetEndMs,
        position: -1,
        climbingTo: entry.roundKind === 'desgraciat' ? 'standing' : 'line',
        climbFrom: 0,
        landings: [],
        // A journal from before the tie-free Shuffle has neither.
        shuffleSeed: entry.shuffleSeed ?? 0,
        shuffleAttempts: entry.shuffleAttempts ?? 0,
        ...(entry.drumSeed != null ? { drumSeed: entry.drumSeed } : {}),
      };
      record.intro = null; // the introduced round has started
      record.claims = [];
      record.checkClaimIds = [];
      record.checkFromCelebration = false;
      return;
    case 'round.resumed':
      record.playedBefore = foldPlayed(record.playedBefore ?? [], record.round, entry.round);
      foldRecordHooks(record, entry.round);
      record.settings = { ...entry.settings };
      record.round = {
        ...(entry.cardsAtShuffle !== undefined ? { cardsAtShuffle: entry.cardsAtShuffle } : {}),
        number: entry.round,
        kind: entry.roundKind,
        cardType: entry.cardType ?? defaultCardType(entry.roundKind),
        side: entry.side ?? DEFAULT_SIDE,
        queue: [...entry.queue],
        phaseSeed: entry.phaseSeed,
        startedAtMs: entry.startedAtMs,
        targetEndMs: entry.targetEndMs,
        position: entry.position,
        climbingTo: entry.roundKind === 'desgraciat' ? 'standing' : entry.lineConfirmedFrom != null ? 'bingo' : 'line',
        climbFrom: entry.lineConfirmedFrom ?? 0,
        landings: entry.queue.slice(0, entry.position + 1).map((songId, position) => ({ position, songId, atMs: entry.atMs, undone: false, ...(entry.spared?.includes(position) ? { spared: true as const } : {}) })),
        shuffleSeed: entry.shuffleSeed,
        shuffleAttempts: entry.shuffleAttempts,
        ...(entry.drumSeed != null ? { drumSeed: entry.drumSeed } : {}),
      };
      record.intro = null;
      record.claims = [];
      record.checkClaimIds = [];
      record.checkFromCelebration = false;
      record.scene = 'play';
      record.sceneSinceMs = entry.atMs;
      return;
    case 'song.landed': {
      const round = currentRound(record, entry);
      if (round.queue[entry.position] !== entry.songId) throw new JournalError(`entry ${entry.seq}: song ${entry.songId} is not at Queue index ${entry.position}`);
      round.position = entry.position;
      round.landings.push({ position: entry.position, songId: entry.songId, atMs: entry.atMs, undone: false, ...(entry.spared ? { spared: true as const } : {}), ...(entry.hookId != null ? { hookId: entry.hookId } : {}) });
      return;
    }
    case 'landing.undone': {
      const round = currentRound(record, entry);
      const landing = round.landings.findLast((l) => !l.undone && l.position === entry.position);
      if (landing) landing.undone = true;
      round.position = entry.position - 1;
      return;
    }
    case 'line.confirmed': {
      const round = currentRound(record, entry);
      round.climbingTo = 'bingo';
      round.climbFrom = entry.fromPosition;
      return;
    }
    case 'cards.followed':
      if (!record.liveCards?.enabled) throw new JournalError(`entry ${entry.seq}: card detection is off`);
      Object.assign(record, includeFollowed(record.liveCards, record.cardsInPlay, entry.cards, entry.deferred ? [] : entry.added ?? entry.cards));
      return;
    case 'cards.set':
      record.cardsInPlay = entry.ranges;
      if (entry.liveCards) record.liveCards = structuredClone(entry.liveCards);
      else delete record.liveCards;
      return;
    case 'prizes.revealed':
      if (!record.prizesRevealed.some((r) => r.round === entry.round && r.by === entry.by)) record.prizesRevealed.push({ round: entry.round, by: entry.by });
      return;
    case 'music.track':
      record.musicNext = { ...record.musicNext, [entry.set]: Math.max(record.musicNext?.[entry.set] ?? 0, entry.place + 1) };
      return;
    case 'interval.end':
      if (record.scene !== 'interval') throw new JournalError(`entry ${entry.seq}: a break's end outside a break`);
      record.intervalEndMs = entry.endMs;
      if (entry.by === 'auto') record.intervalEndByAuto = true;
      else delete record.intervalEndByAuto;
      return;
    case 'finale.set': {
      const round = currentRound(record, entry);
      if (round.kind !== 'desgraciat') throw new JournalError(`entry ${entry.seq}: a finale in a ${round.kind} round`);
      if (entry.cardIds.length) round.finale = { cardIds: [...entry.cardIds], ...(entry.byHand ? { byHand: true as const } : {}) };
      else delete round.finale;
      return;
    }
    case 'settings.changed':
      record.settings = { ...entry.settings };
      if (entry.targetEndMs != null && record.round) record.round.targetEndMs = entry.targetEndMs;
      return;
    case 'scene.changed': {
      // An intro out of a Break remembers it (F56): Enrere there goes back to it, as it was.
      const fromBreak: IntroBreak | null = entry.scene === 'roundStart' && record.scene === 'interval'
        ? { sinceMs: record.sceneSinceMs, ...(record.intervalEndMs != null ? { endMs: record.intervalEndMs, ...(record.intervalEndByAuto ? { endByAuto: true as const } : {}) } : {}) }
        : null;
      record.scene = entry.scene;
      record.sceneSinceMs = entry.sinceMs ?? entry.atMs;
      // A break's end set by the presenters is that break's only (back in it, its `interval.end` follows again).
      delete record.intervalEndMs;
      delete record.intervalEndByAuto;
      // Leaving the Check ends its batch; entering it keeps the Claim journaled just before, which began it.
      if (entry.scene !== 'check') {
        record.checkClaimIds = [];
        record.checkFromCelebration = false;
      }
      // Entering `roundStart` introduces a round; its `round.started` (the Shuffle), or leaving, ends the intro.
      record.intro = entry.scene === 'roundStart'
        ? { round: entry.round, kind: entry.roundKind, cardType: entry.cardType ?? defaultCardType(entry.roundKind), side: entry.side ?? DEFAULT_SIDE, ...(fromBreak ? { fromBreak } : {}), ...(entry.welcome ? { welcome: true as const } : {}) }
        : null;
      return;
    }
    case 'claim.opened': {
      currentRound(record, entry);
      if (record.claims.some((c) => c.claimId === entry.claimId) || record.winners.some((w) => w.claimId === entry.claimId)) {
        throw new JournalError(`entry ${entry.seq}: claim ${entry.claimId} already exists`);
      }
      record.claims.push({ claimId: entry.claimId, round: entry.round, cardId: entry.cardId, kind: entry.winKind, position: entry.position, atMs: entry.atMs, verdict: null });
      record.claimCount += 1;
      // A Claim outside a Check begins one (its `scene.changed` comes next), noting a Celebration it interrupts; one
      // during a Check joins it.
      if (record.scene === 'check') record.checkClaimIds = [...(record.checkClaimIds ?? []), entry.claimId];
      else {
        record.checkClaimIds = [entry.claimId];
        record.checkFromCelebration = record.scene === 'celebration';
      }
      return;
    }
    case 'claim.decided': {
      currentRound(record, entry);
      const claim = record.claims.find((c) => c.claimId === entry.claimId);
      if (!claim) throw new JournalError(`entry ${entry.seq}: no claim ${entry.claimId} in round ${entry.round}`);
      if (claim.verdict) throw new JournalError(`entry ${entry.seq}: claim ${entry.claimId} was already decided`);
      claim.verdict = entry.verdict;
      delete claim.reviewing;
      if (entry.verdict === 'valid') {
        registerVerdict(record, {
          round: entry.round, kind: claim.kind, cardId: claim.cardId, claimId: claim.claimId,
          winningSongId: entry.winningSongId, position: entry.position, atMs: entry.atMs, name: null, notes: null,
        });
      }
      return;
    }
    case 'claim.revealed': {
      currentRound(record, entry);
      const claim = record.claims.find((c) => c.claimId === entry.claimId);
      if (!claim) throw new JournalError(`entry ${entry.seq}: no claim ${entry.claimId} in round ${entry.round}`);
      if (claim.verdict) throw new JournalError(`entry ${entry.seq}: claim ${entry.claimId} was already decided`);
      if (entry.revealed > 0) claim.revealed = entry.revealed;
      else delete claim.revealed;
      return;
    }
    case 'claim.reviewing':
    case 'claim.continued':
    case 'claim.discarded': {
      currentRound(record, entry);
      const claim = record.claims.find((c) => c.claimId === entry.claimId);
      if (!claim) throw new JournalError(`entry ${entry.seq}: no claim ${entry.claimId} in round ${entry.round}`);
      if (claim.verdict) throw new JournalError(`entry ${entry.seq}: claim ${entry.claimId} was already ${claim.verdict === 'discarded' ? 'discarded' : 'decided'}`);
      if (entry.kind === 'claim.reviewing') {
        claim.reviewing = true;
        return;
      }
      // A Review ends with these: its Check goes on, or the Claim is discarded.
      if (!claim.reviewing) throw new JournalError(`entry ${entry.seq}: claim ${entry.claimId} is not under review`);
      delete claim.reviewing;
      if (entry.kind === 'claim.discarded') claim.verdict = 'discarded';
      return;
    }
    case 'winner.added':
      if (entry.claimId !== 'manual-' + entry.seq || !addPrizeRecord(record, {
        claimId: entry.claimId, round: entry.round, cardId: entry.cardId, kind: entry.winKind,
        position: -1, winningSongId: null, atMs: entry.atMs, name: entry.name, notes: null,
      })) throw new JournalError('Invalid manual prize at entry ' + entry.seq);
      return;
    case 'winner.archived':
      if (!changePrizeVisibility(record, entry.claimId, entry.remove, entry.atMs))
        throw new JournalError('Invalid prize correction at entry ' + entry.seq);
      return;
    case 'winner.noted': {
      const winner = allPrizeRecords(record).find((w) => w.claimId === entry.claimId);
      if (!winner) throw new JournalError(`entry ${entry.seq}: no winner for claim ${entry.claimId}`);
      winner.name = entry.name;
      winner.notes = entry.notes;
      if (entry.deliveredAtMs !== undefined) winner.deliveredAtMs = entry.deliveredAtMs;
      return;
    }
    default:
      entry satisfies never;
  }
}

function currentRound(record: GameRecord, entry: JournalEntry & { round: number }): RecordedRound {
  if (!record.round || record.round.number !== entry.round) throw new JournalError(`entry ${entry.seq} is for round ${entry.round}, which has not started`);
  return record.round;
}
