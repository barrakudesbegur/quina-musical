// Events the show engine emits, and the relay's own messages. Every event is a discriminated union member
// keyed on `type`, so remotes narrow with `switch (event.type)` and never cast. Times are epoch ms
// (ADR 0002: devices share timestamps, never an audio clock). docs/protocol.md explains each event.
import {
  PROTOCOL_VERSION,
  type AutoSounds,
  type EffectSelection,
  type SoundTestKind,
  type CelebrationMusic,
  type CheckOutcome,
  type ClaimStatus,
  type ClaimWarning,
  type ClimbTarget,
  type ExitName,
  type HoldReason,
  type PhaseName,
  type PhaseSource,
  type PhoneMotionMode,
  type ProtocolVersion,
  type RecipeFamily,
  type RecipeId,
  type RecipeShape,
  type RejectReason,
  type Role,
  type RoundKind,
  type ShowScene,
  type ShowStatus,
  type BreakSet,
  type MusicSet,
  type ThrowSong,
  type PadHoldEffect,
  type TwoLevelButton,
  type ConsolePad,
  type SavedVolumes,
  type WinKind,
} from './vocabulary.ts';
import { isCloudConsoleId } from './commands.ts';
import type { DrumMotionKind, DrumSolve, FakeOutSide } from './drum.ts';
import type { JournalEntry } from './journal.ts';
import type { GamePlan } from './plan.ts';
import type { OutOfPlay } from './out-of-play.ts';
import { readPhonesNotice, type PhonesNotice } from './notice.ts';

// ---- the `state` snapshot -----------------------------------------------------------------------------
export interface SongRef {
  songId: number;
  title: string;
  artist: string;
}

export interface HoldInfo {
  sinceMs: number;
  reason: HoldReason;
  holdMusic: boolean;
  /** PRIVATE (never on a phone): false in Aguanta (Stay, the song at full volume), true in Parlem (ducked).
   * Absent from an older engine: ducked. A projector page gets it too: its picture rests under the presenters' voices. */
  ducked?: boolean;
}

/**
 * The pulse of the song the room hears (`ShowState.beat`), so a phone runs a CSS loop phase-aligned to it with no
 * script per frame: period = k · 60000 / bpm ms (k beats a cycle, e.g. `beatsPerBar`), and
 * delay = downbeatAtMs > now ? downbeatAtMs − now : −((now − downbeatAtMs) mod period).
 *
 * It is what plays: after a landing the song runs at its own speed (a Blend stretches only its bars before the
 * hook). From the outgoing song's exit on, it is already the incoming song's, with `downbeatAtMs` = the landing
 * (`landAtMs`), and only after that Spin's `transition.scheduled`. The engine sends a new one when the grid moves (a
 * landing, a Repeat's seam, a Pausa resume, a cancelled Spin) or drifts from this one by more than a few tens of ms;
 * otherwise it stays the same object value. An intro's and a Celebration's music have theirs too. null when no song is
 * heard: Hold music, the Interval, the breaks, Pausa, a Check's reveals, or a song with no beat grid.
 */
export interface BeatInfo {
  /** Beats per minute as heard: the song's local tempo × its playback rate. */
  bpm: number;
  /** Beats in a bar: the song's metre (4 for almost every song; 3 and 2 exist). */
  beatsPerBar: number;
  /** A bar's first beat, epoch ms on the show clock. Normally a recent downbeat (in the past) on the grid playing now;
   * ahead of now only for a Spin's landing (= its `landAtMs`): nothing moves before it. */
  downbeatAtMs: number;
  /** Which bar of its phrase of PHRASE_BARS that downbeat starts: 0 the phrase's first. Phrases count from the hook the
   * song landed on, an intro's from its loop's start. Absent when not known (an older engine, a Celebration's song). */
  phraseBar?: number;
}

/** The bars of a phrase (`BeatInfo.phraseBar`): the engine lands on their starts too. */
export const PHRASE_BARS = 4;

export interface CurrentSong extends SongRef {
  hookId: string;
  /** The song's first play in this Game (D174): its slot is `pace.firstPlaySec`, and it landed on its best hook. */
  firstPlay: boolean;
  /** Position in the song, in seconds, at the snapshot's `atMs`. */
  posSec: number;
  endsAtMs: number | null;
}

export interface RoundInfo {
  number: number;
  kind: RoundKind;
  /** The printed card type it plays: only cards of this type count (and any other fails its Check as `wrongType`).
   * Optional in the type only (added later in v1): the engine always sends it. */
  cardType?: string;
  /** The side of the card it plays (D178): only that side's lines count. Optional in the type only (step A): the
   * engine always sends it; absent means 1. */
  side?: number;
  /** The pool its Queue is a Shuffle of: the side's (card-types.json). Optional in the type only, like `side`. */
  pool?: string;
  /** PUBLIC (D237): the round's drum order, `drumOrder(songIds, drumSeed)`, as journaled on `round.started` and
   * `round.resumed`, so the relay's feed can give it to phones on the venue LAN. Optional in the type only (added
   * later in v1): the engine always sends it. */
  drumSeed?: number;
  startedAtMs: number;
  targetEndMs: number;
  lineConfirmed: boolean;
  /** Its Bingo (in the Desgraciat round, its last card standing) is confirmed: no song of it comes (F73). Set through its
   * Celebration and out of play, until the next Shuffle replaces the round; absent otherwise. The same rule as the
   * phones' PublicRound.ended. Optional in the type only: an older engine sends none. */
  ended?: true;
}

/** The game settings (`setGame`, `setPace`). */
export interface GameSettings {
  /** Seconds from one landing to the next. */
  pace: number;
  /**
   * The Pace was picked by hand (Q35): it stays until the presenters change it, across rounds and Breaks, and the Drift
   * never nudges it. False: «Auto», the engine's Pace (PACE.defaultSec at every round, nudged in early and mid). Named
   * for the lock it replaced: the journal keeps the name, so every journal replays and the cloud's check reads it.
   */
  paceLocked: boolean;
  autoAdvance: boolean;
  /**
   * The remote's shake gesture (D148): the console paired with the remote turns it on or off; every console shows the
   * switch. The engine only keeps it. Default true. Optional in the type only: an older journal lacks it.
   */
  remoteShake?: boolean;
  checkTalkAuto?: boolean;
  lineMusic?: Exclude<CelebrationMusic, 'holdMusic'>;
  bingoMusic?: Exclude<CelebrationMusic, 'holdMusic'>;
  fxUp?: EffectSelection;
  fxRight?: EffectSelection;
  fxDown?: EffectSelection;
  fxLeft?: EffectSelection;
  /**
   * PUBLIC (phones): a card that completes a Line or the Quina shows a big «LÍNIA!» or «QUINA!» over its map on the
   * phones, until the next song lands. The presenters can switch it off; the engine only keeps and journals it.
   * Default true. Optional in the type only: an older journal lacks it, and absent means true.
   */
  announceWins?: boolean;
  /** Public. Older Games omit it and let each player choose. */
  phoneMotion?: PhoneMotionMode;
  /**
   * The safety net (D366): on an unasked silence (the show page's watchdog) or when the next song fails to load with
   * nothing playing, the engine puts music back (in a round the last landed song, else that scene's music). Off: no
   * music comes back; the consoles' alert still shows. Default true. Optional in the type only: an older journal lacks it.
   */
  safetyNet?: boolean;
  /**
   * «Barreja a cada quina»: every round's Shuffle has its show on the projector. Off: only the night's first; the others
   * draw their Queue the same and the drum is simply there. It counts from the next Shuffle. Default true. Optional in
   * the type only: an older journal lacks it, and absent means true.
   */
  shuffleEveryRound?: boolean;
  /** The sounds the engine plays by itself, each on or off (D237, AUTO_SOUNDS; `setAutoSound`), every key. A journal
   * from before D237 lacks it (JournalSettings; autoSoundsOf reads its old switches). */
  autoSounds: AutoSounds;
  nextRecipe: string | null;
  /**
   * The volume sliders, percent 0–VOLUME_MAX (`setVolume`, vocabulary.ts VOLUME_KEYS and volumeDb). The state always has
   * every key. In the journal they are absent until a slider or the plan's `volumes` first set them, so a Game that
   * set none starts from the plan's (D139).
   */
  volumes?: SavedVolumes;
}

export interface CardsInfo {
  /** Only the presenter console gets this. Absent on older shows and while rehearsing. */
  liveGame?: string;
  liveEditionMismatch?: true;
  liveCards?: import('./live-cards.ts').LiveCards;
  /** The cards in play as entered, for example "1-180, 200-215". */
  inPlay: string;
  inPlayCount: number;
  /** Cards in play that count this round: those of the round's card type and side. Out of play (F73), those of the round
   * after (`outOfPlay.next`; 0 when none comes), the cards sold for it. */
  validCount: number;
  phaseSource: PhaseSource;
  /** What the round's Phase climbs towards; out of play, what the round after's will first ('line' when none comes). */
  climbingTo: ClimbTarget;
  /**
   * The last `addCardsInPlay` the engine took (D234), so the console that sent it (its `reqId`) can say what happened:
   * `added`, the numbers that joined the cards in play, and `alreadyIn`, those that were in play already (a second
   * console may have added them a moment before), each as ranges ("" for none). Null until one; not journaled, so a
   * restart forgets it. Optional in the type only.
   */
  lastAdd?: { reqId: string; added: string; alreadyIn: string } | null;
  /**
   * The last `removeCardsInPlay` the engine took («Cartrons venuts»' «Treu»), for the console that sent it (its `reqId`):
   * `removed`, the numbers taken out of the cards in play, and `notIn`, those that weren't in play (a second console may
   * have taken them out a moment before), each as ranges ("" for none). Null until one; not journaled. Optional in the
   * type only.
   */
  lastRemove?: { reqId: string; removed: string; notIn: string; excluded?: string } | null;
}

export interface PossibleWinner {
  cardId: number;
  /** Indexes of the completed lines (0-based). */
  lines: number[];
  /** The song whose landing completed it. */
  completedBy: number | null;
}

/** PRIVATE: the presenters' tablet only, never the projector or the players' phones. */
export interface PossibleWinners {
  line: PossibleWinner[];
  bingo: PossibleWinner[];
}

/**
 * PRIVATE (console only; never the stage, the feed or phones): the Desgraciat round's cards still standing. They are
 * the round's valid cards in play (its card type within the ranges, sold or not: the ranges can't tell) that no
 * counted landing took out. A landing that would take out every card left counts for none of them (D180), so at
 * least one always stands, and there is never a shared win.
 */
export interface StandingInfo {
  count: number;
  /** Sorted; null when more than STANDING_LIST_MAX stand. */
  cardIds: number[] | null;
}
/** The most standing cards `StandingInfo.cardIds` lists. */
export const STANDING_LIST_MAX = 60;

/**
 * PRIVATE (the console's Futur tab, hidden until revealed): what the round's valid cards in play (sold or not)
 * and the known Queue say about the wins to come. Never in the public feed, on the stage or on phones.
 */
export interface FutureInfo {
  /** The Queue index whose landing first completes a Line (a Bingo) on a valid card, from the next song on;
   * null when none ever does. The console shows `at − queue.position` songs. */
  lineAt: number | null;
  bingoAt: number | null;
  /** Valid cards by songs still missing to their first Line: index = songs missing (0 = has one), value = cards. */
  toLine: number[];
  /** The same for the Bingo (index = songs missing to a full card, 0–12). */
  toBingo: number[];
  /** Valid cards by their counted (landed) songs: index = songs marked (0–12), value = cards. */
  markCounts: number[];
  /** Desgraciat round: the Queue index whose landing leaves one card standing; null when none does, or in another
   * round. (`lineAt` and `bingoAt` are null there, `toLine` and `toBingo` empty.) Optional in the type only. */
  lastStandingAt?: number | null;
  /** Desgraciat round: the standing count after each of the next landings, up to the one that leaves one card
   * (included); [] in another round. Optional in the type only. */
  standingCurve?: number[];
}

export interface PaceInfo {
  /** The Pace: a repeat's slot (a song played in an earlier round of this Game). */
  sec: number;
  /** A song's first play in the Game gets this slot instead: `sec` × 18/14 (vocabulary.ts firstPlaySec, D174, D672). */
  firstPlaySec: number;
  /** The Pace each round starts with (PACE_DEFAULT_SEC.repeat), which the console recommends. */
  defaultSec?: number;
  /** «Auto» (Q35): the engine's Pace, `defaultSec`, which the Drift nudge bends (`nudge`). False: picked by hand, it
   * stays until changed. */
  auto: boolean;
  /** The Drift catch-up factor (1 = none). */
  nudge: number;
  slotSec: number;
  spinSec: number;
}

/** Drift > 0 means running late. */
export interface ScheduleInfo {
  roundEndMs: number;
  gameEndMs: number;
  roundDriftSec: number;
  /** The night's Drift: `night.steeredEndMs` minus `night.targetEndMs`, in s; null without a target. */
  gameDriftSec: number | null;
  /** The night aimed at one end (NightSchedule). Absent from an older engine; null without a planned start. */
  night?: NightSchedule | null;
  /**
   * PRIVATE (consoles only: the guide's «Horari» tab; the projector's and the phones' states leave it out): tonight's
   * rounds as they really went, in the order they started, the one introduced or in play last. From the journal, so a
   * resumed show has them too. Absent from an older engine.
   */
  played?: PlayedRound[];
}

/** A round of tonight that has begun (ScheduleInfo.played). */
export interface PlayedRound {
  number: number;
  /** When its intro started (its Shuffle, without an intro). Null when this journal doesn't have it: a round resumed by
   * hand from its code. */
  startMs: number | null;
  /** When it ended, its Celebration over: its Break's start, or the next intro's, or the night's end. Null until then. */
  endMs: number | null;
}

/**
 * The night aimed at one end (the user, 18 Dec 2026: Q1 (a), Q2 (a)). The target is the plan's «Final previst» (start +
 * rounds × roundMinutes + Breaks, as Admin shows it). The forecast learns tonight's real Checks, Celebrations, intros,
 * Breaks and pauses, the latest rounds weighing most, starting from the config's allowances. In Auto, the show steers
 * towards the target over everything left: the Pace of the normal rounds' early and mid songs (down to 70%, D672, up to
 * 120%) and the normal Breaks' countdowns (1–5 min). It never steers the Desgraciat or the Especial ("i preffer to end
 * late than to not take advantage of the special round exitement"), nor a Throw's Descans.
 */
export interface NightSchedule {
  /** The target end, epoch ms. */
  targetEndMs: number;
  /** When the night should end with Auto's steering as it stands (the forecast; gameDriftSec measures it). */
  steeredEndMs: number;
  /**
   * What Auto does now: the factor on the coming normal songs' slots (1 = none, below 1 faster), and the countdown the
   * next normal Break gets, in s (null when no normal Break is left). Null when Auto is off (a Pace picked by hand).
   */
  steer: { paceFactor: number; breakSec: number | null } | null;
  /**
   * What «Auto» would do while a Pace is picked by hand (`steer` is null then), worked out as if it were on, so the
   * console can still show its recommendation (the 19 Dec console: «Auto ↑ 6%» on a white «Auto»): the same shape as
   * `steer`, aimed straight at the target. Null in Auto (`steer` says it). Absent from an older engine.
   */
  wouldSteer?: { paceFactor: number; breakSec: number | null } | null;
  /**
   * PUBLIC-SAFE, for the phones' Horari: when each round not started yet should start, and when the night should end,
   * with the steering. Worked out without the Queue (the round in play counts its expected songs from its cards, given
   * the songs already landed), so it never hints at how close the Quina is.
   */
  public: { rounds: { number: number; startMs: number }[]; endMs: number };
  /**
   * PRIVATE (consoles only): the same starts as `public.rounds` with the round in play's Queue, so they follow from
   * `roundEndMs` (the header's flag) and lead to `steeredEndMs` (its moon); the phones' can start a round before the
   * flag's end. Absent from an older engine.
   */
  coming?: { number: number; startMs: number }[];
  /** What the forecast has learned tonight (NightLearned). Absent from an older engine. */
  learned?: NightLearned;
}

/**
 * What the night's forecast has learned so far (the engine's plan/night.ts), each one the config's allowance moved
 * towards tonight's real times, the latest weighing most. Derived from the journal, so a resumed show learns the same.
 */
export interface NightLearned {
  /** The coming slots over the model's (1: as modelled): tonight's landing gaps against the slots the engine aimed at. */
  slotFactor: number;
  /** A Line's stop beyond its slot (its Check and Celebration), in s. */
  lineStopSec: number;
  /** From a round's last landing to its win (the Bingo's Check, the last card standing's), in s. */
  checkSec: number;
  /** From a round's win to the next scene (its Break, or the end), in s. */
  celebrationSec: number;
  /** From a round's intro to its first landing (the Shuffle and the first Spin included; not the night's first), in s. */
  introSec: number;
  /** How much longer than its countdown a normal Break runs, in s (negative: shorter). */
  breakOverSec: number;
  /** A round's long stops: gaps beyond a few slots (a long Aguanta, Parlem or Pausa), a Back, a refused Claim, in s. */
  stopsSec: number;
  /** How much it rests on: tonight's landing gaps and rounds seen. */
  songs: number;
  rounds: number;
}

export interface TransitionInfo {
  id: string;
  recipe: RecipeId;
  phase: PhaseName;
  /** The incoming song. PRIVATE before `landAtMs`. */
  to: number;
  landAtMs: number;
}

/**
 * The coming Spin, before its press (ShowState.comingSpin, F17): it lasts landAtMs − its press. `pressAtMs`:
 * auto-advance's press, with one entry in `lands`; or null, a press now, which lands on the next of the playing song's
 * phrase boundaries in reach: `lands` says where a press from each `fromMs` on lands (the last entry that starts by the
 * press; worked out ahead, so the state is sent again only when they change).
 */
export interface ComingSpinInfo {
  pressAtMs: number | null;
  lands: { fromMs: number; landAtMs: number }[];
}

/** A Suspense held open (it becomes a normal `transition` once released). */
export interface SuspenseInfo {
  id: string;
  sinceMs: number;
  /** When it releases by itself. */
  autoReleaseAtMs: number;
}

export interface LandingInfo extends SongRef {
  position: number;
  atMs: number;
  undone: boolean;
}

export interface HistoryEntry {
  recipe: RecipeId;
  family: RecipeFamily;
  exit: ExitName | null;
  songId: number;
  hookId: string;
  phase: PhaseName;
}

// ---- the show flow: scenes, Claims, the Check, Celebration, Interval, Winners ---------------------------
/** A Claim of this round. */
export interface ClaimInfo {
  /** 'cl-3': unique within the Game. */
  claimId: string;
  round: number;
  cardId: number;
  kind: WinKind;
  atMs: number;
  /** The Queue index of the last counted landing when the claim was made. */
  position: number;
  status: ClaimStatus;
  /** What its card shows from the counted landings, set when its Check comes on screen. PRIVATE before the cue. */
  outcome: CheckOutcome | null;
  /** PRIVATE (console only): the Queue index at which the card first completed this kind, or null. The
   * console shows "complete since song 34" (index + 1). */
  completeSince: number | null;
  /** PRIVATE (console only). */
  warnings: ClaimWarning[];
  /**
   * PRIVATE (console only, D108): the whole card in its grid order, each song marked landed or not, from the claim
   * on (updated if a Back changes the landings). Empty for a card of the wrong type.
   */
  markedCard: { songId: number; landed: boolean }[];
  /** PRIVATE: the index of the last song its Check reveals (the last, or the first ✗), or null when it reveals none
   * (`wrongType`: the cue comes at once). */
  revealUntil: number | null;
  /** PRIVATE: every song its Check reveals is revealed, so the next press on it is the cue (pass or fail). */
  cueNext: boolean;
}

/** Its length and its beats come from what the room knows already, never from the answer. */
export interface CheckSuspense {
  /** When its heart beats, in ms from the step's `atMs`: the screens pulse with it. */
  heartbeatsMs: number[];
  /** The answer is out (just ahead of its sound). Until then a projector isn't told it (projector.ts publicStep). */
  answered: boolean;
}

/** One revealed song of a Check: its song from the hook on (✓), or the same broken after ~2 s (✗, D319). `durationMs` paces the reveal; the song plays on until the next reveal or the cue (D314). */
export interface CheckStep {
  songId: number;
  landed: boolean;
  /** When its sound starts, set just ahead of the press so sound and screens meet (ADR 0002). */
  atMs: number;
  durationMs: number;
  /** A suspense holds the answer back for `durationMs` (or until a press, which leaves none). */
  suspense?: CheckSuspense;
}

/**
 * The Check on screen, paced by the presenters (D107): each press reveals one song (`revealed`), then the cue. Nothing
 * public says ahead of the cue whether the card passes: `outcome` is PRIVATE until `cue` is set.
 */
export interface CheckInfo {
  /** Console only. Zero-based reveal indices at which a heartbeat precedes the result. */
  suspenseIndices?: number[];
  claimId: string;
  cardId: number;
  kind: WinKind;
  /** PRIVATE until the cue: what the card shows (screens learn the result from `cue`, never ahead of it). */
  outcome: CheckOutcome;
  /** Line: the row played (the completed row, else the row with most landed songs, top row on a tie).
   * Bingo and standing: null (all 12 songs, card order; a standing Check stops on the first landed one). */
  row: number | null;
  /** Line: the other completed rows, which the console mentions. */
  otherRows: number[];
  /** The card's printed type ('normal', 'especial'), shown as the Check's first step; null for `unknownCard`.
   * `wrongType`: it isn't the round's card type (`RoundInfo.cardType`). */
  cardType?: string | null;
  /** The side checked: the round's (D163; the screens label it with the side's `checkLabel` from card-types.json,
   * D266). Optional in the type only: absent means 1. */
  side?: number;
  /** When it came on screen. */
  startAtMs: number;
  /** The most songs the Check can reveal: the card's 12, a Line's 4 (the row played), 0 for `wrongType`. */
  total: number;
  /** The songs revealed so far, in the card's grid order (a Line's: its row's). */
  revealed: CheckStep[];
  /** Revealing in a row (`checkAuto` on, and not turned off for this Check by a step back, D134). */
  auto: boolean;
  /** The cue, once it has played: the card passed (valid) or failed. */
  cue: 'pass' | 'fail' | null;
  /** Under review ("Revisió manual"): the projector stays on the Check and says so (D123). Whether phones see it
   * is U79. */
  reviewing: boolean;
  /**
   * The Hold music that plays with the Check instead of a round's song, as the room hears it (F77), so the consoles name
   * it: absent while the round's song plays, or nothing. Optional in the type only: the engine always sends it when it
   * applies. See CheckMusicInfo.
   */
  music?: CheckMusicInfo;
}

/**
 * The Hold music that plays with a Check (`CheckInfo.music`): a Celebration's victory track (`mood` 'celebration') or a
 * failed Check's fail song ('error'), either
 *  - one with its own fanfare that the cue started at its level, in the app's fanfare's place (F77): the last card's
 *    victory track on «Celebrem!» (its plaque; the Celebration keeps it), the last card's fail song on its fail cue; or
 *  - the music from before the Check: the victory track of the Celebration a late Claim interrupted, the fail song of an
 *    earlier fail.
 */
export interface CheckMusicInfo {
  mood: 'celebration' | 'error';
  /** Its name once the room hears it, as `CelebrationInfo.track`; null until then, and for a track whose file has no
   *  title (the screens name it by its mood). */
  track: HoldTrackInfo | null;
  /** Far down under the Check now (from the first reveal to the cue, a Review included; on the last card's plaque until
   *  its Celebration, unless the cue started it), else at its level: before the first reveal, after a fail cue, and a
   *  track the cue started. */
  low: boolean;
}

/**
 * A Celebration's music that plays with no Celebration on and no song (`ShowState.celebrationMusicPlaying`), so the
 * consoles name what the room hears: the Line's Celebration's music from its Next until the Spin starts out of it; what
 * a cancelled Spin, a cancelled Suspense or Back built out of it brings back (D345's rule, D367: the same victory track,
 * from its loop); the Celebration a late Claim's Check interrupted; the victory track a last card's «Celebrem!» started
 * (F77; with the Check, `check.music` names it too).
 */
export interface CelebrationMusicPlaying {
  music: 'winningSong' | 'victory';
  /** The Winning song from its hook, Repeated ('winningSong'); null for the victory track. */
  winningSongId: number | null;
  /** The victory track by its name once the room hears it, as `CelebrationInfo.track`; null until then, for a file with
   *  no title, and for the Winning song. */
  track: HoldTrackInfo | null;
}

/** A Hold music track as the screens name it (a victory track, a fail song): its title and artist from the track's tags,
 *  its cover on the relay (`/holdcovers/<name>.jpg`, F23) or null. */
export interface HoldTrackInfo {
  title: string;
  artist: string | null;
  cover: string | null;
}

export interface CelebrationInfo {
  kind: WinKind;
  round: number;
  /** Several when claims share the prize. */
  cardIds: number[];
  winningSongId: number | null;
  /** Song at the end of the last successful card's reveal order. */
  lastRevealId?: number | null;
  sinceMs: number;
  /** Default: Line → 'winningSong', Bingo and standing → 'victory'. */
  music: CelebrationMusic;
  /** Parlem is on (D117): its music is ducked under the presenters' voices (`hold`). */
  parlem: boolean;
  /** The victory track playing as its music (`music` 'victory'), once the room hears it (on «Celebrem!» already for one
   *  with its own fanfare: `CheckInfo.music`). Absent otherwise. */
  track?: HoldTrackInfo;
}

/** A Claim the presenters decided valid. */
export interface WinnerInfo {
  /** Private handoff time on the show clock. Missing on claims from earlier versions. */
  deliveredAtMs?: number | null;
  round: number;
  kind: WinKind;
  cardId: number;
  claimId: string;
  winningSongId: number | null;
  /** The Queue index of the Winning song. */
  position: number;
  atMs: number;
  /** PRIVATE: the console and cloud data only; never the projector or phones. */
  name: string | null;
  /** PRIVATE. */
  notes: string | null;
}

export interface IntervalInfo {
  sinceMs: number;
  nextRound: number;
  /** Only a countdown guide: rounds always start by hand. */
  guideEndMs: number;
  /**
   * The countdown «Auto» chose for this Break as it started, steering the night (`sec`, against the plan's `plannedSec`),
   * while its end is still Auto's: absent once the presenters move it, or when Auto didn't steer it. Absent from an
   * older engine.
   */
  steered?: { sec: number; plannedSec: number };
}

/** A track of the Interval playlist (tools/prep/interval.py: title and artist from the playlist). */
export interface IntervalTrackInfo {
  title: string;
  artist: string;
  /** Its place in this Game's shuffled order, 1-based (it wraps after `count` tracks), and the playlist's length. */
  index: number;
  count: number;
  /** Its cover on the show's relay (F23: tools/prep saves it from the track's file, /intervalcovers/<set>/<slug>.jpg), or
   * null when its source has none: the screens show the music note then (and when the file can't be loaded, as a
   * console through the cloud can't). */
  cover: string | null;
  /** When it took over from the music before it. */
  sinceMs: number;
  /** A track played before it since the set started in this scene (5 Dec 2026): `intervalBack` goes back to it. Optional
   * in the type only (added later in v1); the engine always sends it. */
  previous?: boolean;
}

/**
 * The Interval playlist while it plays: in `interval`, while a round is introduced and its Shuffle runs
 * (`roundStart`, and `play` until the first Spin builds out of it), and in `after`. Null otherwise.
 */
export interface IntervalMusicInfo {
  /** Which playlist plays (D129): the breaks', Pausa's or the end's. */
  set: MusicSet;
  /** The track playing; null until the first one takes over (the music before it, such as the victory track, goes on). */
  track: IntervalTrackInfo | null;
}

/**
 * Pausa (D128, D135), over whatever scene is underneath: the playback in progress is saved, and resumes where it was
 * when Pausa ends.
 */
export interface PauseInfo {
  /** Absent on engines without a separate Pause music control. */
  music?: BreakSet | 'silent';
  sinceMs: number;
  /** "Tornem de seguida" shows on the projector and phones: only during a round, a Check or a Celebration (D135). */
  overlay: boolean;
}

/** A finalist who fell (D180: each on their own card, shown as their own nino, never merged with others). */
export interface FinaleFall {
  cardId: number;
  /** The landing's Queue index, and its song. Several finalists can fall on one landing. */
  position: number;
  songId: number | null;
  atMs: number;
}

/** The finale's one winner (D180: never a shared win). */
export interface FinaleWinner {
  cardId: number;
  /** The landing that left them alone, and its song; for a removal by hand, the last counted landing. */
  position: number;
  songId: number | null;
  atMs: number;
  /** Decided by a removal by hand, not by a song (D169's rule 5). */
  byHand?: true;
}

/**
 * The Desgraciat's finale (D161, D166–D172): the finalists entered, the groups that fell, in order (a finalist is out
 * at the landing of a song on their card; the projector fades the group at the next Spin), and the winners once
 * known. Everything follows from the counted landings, so Enrere brings a group back. Public on the projector; the
 * phones' view is U150.
 */
export interface FinaleInfo {
  /** The finalists, in the order entered. */
  cardIds: number[];
  /** The finalists still standing. */
  standing: number[];
  /** The finalists who fell, in the order they did (several on one landing in the order entered). A landing that would
   * take out every finalist left counts for none of them (D180), so the finale goes on until exactly one is left. */
  fallen: FinaleFall[];
  /** The last one standing, by the landings or by a removal by hand; null until then. */
  winner: FinaleWinner | null;
  /** The presenters gave the cue: the Celebration is on. */
  cued: boolean;
}

/** A throw song's track, as its button shows it before and while it plays (seconds into the file). */
export interface ThrowTrackInfo {
  title: string;
  artist: string;
  /** Where a tap starts it (its hook). */
  startSec: number;
  /** Where its drop is. */
  dropSec: number;
  durationSec: number;
  /** Its cover on the show's relay (F23, F48: /holdcovers/<name>.jpg, tools/prep/hold.py saves it from the track's
   * file), or null when the file has none: the screens show the music note then, as for `intervalMusic.track.cover`. */
  cover: string | null;
}

/** A throw song (D138, D151), from its button until it ends or the scene changes. */
export interface ThrowInfo extends ThrowTrackInfo {
  /** Which: a planned Throw's, or the corn-seed storm's. */
  song: ThrowSong;
  /** Playing now; false while a tap has stopped it (the next tap resumes it where it stopped). */
  playing: boolean;
  /** When it last started, resumed or stopped. */
  sinceMs: number;
  /** Its position at `sinceMs`: playing, it moves on in real time from there; stopped, it waits there. */
  posSec: number;
}

/** The round's public Shuffle (the projector animates it; it never reveals the Queue). */
export interface ShuffleInfo {
  round: number;
  startAtMs: number;
  endAtMs: number;
  /**
   * The round's pool, by song id (ascending, never in Queue order): the covers that fly into the drum, and only those
   * can come up (3.1, event.md › Fairness). In the private state only; the phones' PublicShuffle has none.
   */
  songIds: number[];
}

/** The round being introduced (`roundIntro`), before its Shuffle. */
export interface IntroInfo {
  round: number;
  kind: RoundKind;
  /** The card type it will play. Optional in the type only: the engine always sends it. */
  cardType?: string;
  /** The side it will play. Optional in the type only: the engine always sends it; absent means 1. */
  side?: number;
  sinceMs: number;
  /** It came out of a Break: Enrere (`back`) goes back to that Break as it was, its music set and its end (F56; the
   * scene rules' `introAfterBreak`). Optional in the type only: the engine always sends it; absent means false. */
  afterBreak?: boolean;
  /** The night's first intro: Enrere goes back a step before the first Shuffle, from its prizes to the Welcome and from
   * the Welcome to the doors. */
  afterDoors?: boolean;
  /** The night's first intro is at its Welcome: the presenters introduce themselves and explain the game. The screens name
   * no round yet and its prizes stay locked; `roundIntro` goes on to them. Absent at every other intro. */
  welcome?: true;
}

/** The whole show as the engine sees it. Sent after every change and in answer to `getState`. */
export interface ShowState {
  v: ProtocolVersion;
  type: 'state';
  /** PRIVATE: consecutive snapshots for the same presenter action share a revision. Only a fresh
   * answer to getState names its request. Older engines omit this field. */
  controls?: { revision: number; replyTo?: string };
  /** Increases with every snapshot. */
  seq: number;
  atMs: number;
  status: ShowStatus;
  /** 'next' while the next song is still decoding. */
  pending: 'next' | null;
  hold: HoldInfo | null;
  holdMusic: boolean;
  /**
   * The fail song Hold music plays (`holdMusic`), by its name and cover once the room hears it (F77: it comes in after
   * the Failure fanfare, or on the cue with its own), so the consoles name it; the same name as a Check's `music.track`.
   * Null while it is unnamed (not heard yet, or no title in its file), in Pausa (its own set plays), and while no Hold
   * music plays. Not journaled. Optional in the type only: the engine always sends it.
   */
  holdMusicTrack?: HoldTrackInfo | null;
  /**
   * The intro's track (the Welcome's, a round's) by its name and cover once the room hears it, from the intro through its
   * Shuffle until the first Spin takes over. Null otherwise, in Pausa, and for a file with no title. Not journaled.
   * Optional in the type only: the engine always sends it.
   */
  introTrack?: HoldTrackInfo | null;
  /**
   * A Celebration's music that plays with no Celebration on and no song (CelebrationMusicPlaying): the victory track or
   * the Winning song (played on, its Repeat) after a cancelled Spin, for example, which `celebration` no longer names. Null otherwise, and
   * in Pausa (its own set plays). Not journaled. Optional in the type only: the engine always sends it.
   */
  celebrationMusicPlaying?: CelebrationMusicPlaying | null;
  current: CurrentSong | null;
  /** PUBLIC: the pulse of the song the room hears, for the phones' marks to move in time (BeatInfo). null when no
   * song is heard. Optional in the type only (added later in v1): the engine always sends it. Not journaled. */
  beat?: BeatInfo | null;
  /** PRIVATE: the Queue's next song. */
  next: SongRef | null;
  /** `position` is the Queue index of the last counted landing (−1 before the first). */
  queue: { position: number; length: number };
  /**
   * The last round started (the journal's `record.round`): the round in play, or out of play the round before. Its
   * Queue, landings, Claims and Winners go with it until the next Shuffle replaces it. To name a round on screen read
   * out-of-play.ts roundOnScreen(); to ask whether one is in play, roundInPlay().
   */
  round: RoundInfo;
  /**
   * Set exactly when no round is in play (F73: at the doors, in a Break, at a round's intro before its Shuffle, after the
   * night), else null: the round before and the round after (out-of-play.ts). Out of play there is no Phase, Heat or
   * Drift: the state's `heat`, `future`, `standing` and `finale` are null, `possibleWinners` empty, `phase` the
   * override's or early, and `cards.validCount` and `climbingTo` are the round after's. Not journaled. Optional in the
   * type only: an older engine sends none (out-of-play.ts outOfPlayOf works it out then).
   */
  outOfPlay?: OutOfPlay | null;
  game: GameSettings;
  /** The coming transition's Phase. */
  phase: PhaseName;
  /** 0..1 placeholder, or null without cards in play. */
  heat: number | null;
  cards: CardsInfo;
  possibleWinners: PossibleWinners;
  /** PRIVATE: the console's Futur tab; absent without cards in play or from an older engine. */
  future?: FutureInfo | null;
  /** PRIVATE (console only): in a Desgraciat round, the cards still standing; null otherwise or without cards in play. */
  standing?: StandingInfo | null;
  /** The rounds whose prizes were revealed, and how (the journal's `prizes.revealed`; plan.ts revealedRounds). */
  prizes?: { revealed: { round: number; by: 'presenters' | 'intro' }[] };
  pace: PaceInfo;
  schedule: ScheduleInfo;
  /** When auto-advance will press Next, or null. */
  autoAtMs: number | null;
  /** Private presenter cue. Auto is still on, but a possible win is waiting on the tablet. */
  waitingForTablet?: 'line' | 'bingo';
  autoFromMs?: number | null;
  /**
   * The coming Spin (F17), as the engine has already planned it, the plan the press then plays: while a press would
   * start a Spin from the song playing in a round. Null otherwise; absent from an older engine. See ComingSpinInfo.
   */
  comingSpin?: ComingSpinInfo | null;
  transition: TransitionInfo | null;
  suspense: SuspenseInfo | null;
  /** PRIVATE: the counted song IDs up to queue.position. Optional for older engines. */
  countedSongIds?: number[];
  /** The last 10 landings, including any undone. */
  landings: LandingInfo[];
  /** The last 8 transitions. */
  history: HistoryEntry[];
  // ---- the show flow ----
  scene: ShowScene;
  /** The technical pause, or null. */
  pause: PauseInfo | null;
  /** The Shuffle while it runs (scene `roundStart`), else null. */
  shuffle: ShuffleInfo | null;
  /** In `roundStart`, the round being introduced, else null. */
  intro: IntroInfo | null;
  /** This round's Claims, oldest first. */
  claims: ClaimInfo[];
  /** The Check on screen (running, or showing its result until it is decided), else null. */
  check: CheckInfo | null;
  /** The presenter-paced Check (D110): every card of the claim had its cue (or was discarded), the last one didn't pass
   * but an earlier one did, and this press (`checkNext { claimId, step }`) starts the shared Celebration; else null.
   * After a cued fail it's that Claim with its revealed count + 1; after a discard, that Claim with step 0. */
  celebrationNext: { claimId: string; step: number } | null;
  celebration: CelebrationInfo | null;
  interval: IntervalInfo | null;
  /** The whole Game's Winners (`name` and `notes` are PRIVATE). */
  winners: WinnerInfo[];
  /** Private prize records. Presence also signals a Mac that supports manual edits. */
  winnerBook?: import('./winner-register.ts').WinnerBook & { gameId: string };
  /**
   * PRIVATE (tablet only, never a public screen): how to resume this round by hand on another show page
   * (`resumeAt`). Null before the round's Queue exists, or for a fixed test Queue. The seed is a secret:
   * with the cards in play it gives the whole Queue. Optional in the type only (added later in v1); the
   * engine always sends it.
   */
  resume?: ResumeToken | null;
  /** The Interval playlist while it plays, else null (`intervalSkip` is allowed then). Optional in the type only
   * (added later in v1); the engine always sends it. */
  intervalMusic?: IntervalMusicInfo | null;
  /** A local playlist can be started again after Silence all. Also available on a Pause with its own player. */
  musicStopped?: boolean;
  /**
   * The music picked during a Check for the Celebration that may follow (`celebrationMusic` in a Check), or
   * null for the default (Line: the winning song; Bingo: the victory track). Optional in the type only.
   */
  celebrationChoice?: CelebrationMusic | null;
  /** A throw song while it's on (D138, D151), else null. */
  throwSong: ThrowInfo | null;
  /** Each throw song's track, at all times: the buttons name it while idle. */
  throwSongs: Record<ThrowSong, ThrowTrackInfo>;
  /**
   * The chime «Anunci» rang (Parlem turned on with its chime switch on, `announce`; 5 Dec 2026), while it rings, else
   * null: Parlem's button swings its bell meanwhile (its tap off fades the chime out). `durationMs`: the chime's
   * length, once the runtime has started it (null just before). PRIVATE (consoles); not journaled. Optional in the type only: the
   * engine always sends it.
   */
  chime?: { sinceMs: number; durationMs: number | null } | null;
  /**
   * Parlem's chime switch (`setAnnounce`, 5 Dec 2026): on, Parlem's button is «Anunci» (the bell, the word) and turning
   * Parlem on rings the chime. Its default, on outside a round and off in one (`announceDefault`), comes back whenever
   * the scene crosses between the two and at every round's intro. PRIVATE (consoles); not journaled. Optional in the
   * type only, as `chime`: the engine always sends it.
   */
  announce?: boolean;
  /** The sound test playing (D229, `soundTest`), else null. Optional in the type only. */
  soundTest?: { kind: SoundTestKind; sinceMs: number } | null;
  /** An effect held on the D-pad (D203), while held. Optional in the type only, as `chime`. */
  padHold?: { effect: PadHoldEffect; sinceMs: number; intensity: number } | null;
  /**
   * A two-level button held on a console (D234, `twoLevelHold`), else null: the other consoles show that button locked
   * («La manté <label>») until it's let go. `clientId`: the holder console's (the relay's `from`; the console whose own
   * it is shows it as usual). `label`: the holder's name for the screen; the engine knows no display name, so it is
   * the clientId, which starts with the device's label. Optional in the type only, as `chime`.
   */
  twoLevelHeld?: { button: TwoLevelButton; clientId: string; label: string; sinceMs: number } | null;
  /**
   * The audio clock stopped (D284): the context is "running" but its clock advanced under half of wall time for 2 s,
   * and a `resume()` didn't help; `sinceMs` is when it began. Nothing advances meanwhile (no Shuffle ends, no Spin
   * starts). PRIVATE: for the consoles' alert and the preflight, never the projector or the public feed; not
   * journaled. Null when the clock is fine. Optional in the type only, as `chime`: the engine always sends it.
   */
  audioStalled?: { sinceMs: number } | null;
  /**
   * The safety net's alert (D366): the music stopped by itself (`silence`, the show page's watchdog) or the next song
   * couldn't be loaded with nothing playing (`loadFailed`, `song` the one that failed), since `sinceMs`; whether music
   * came back is `game.safetyNet`. Until the next landing or a scene change. PRIVATE: for the consoles' alert, never the
   * projector or the public feed; not journaled. Optional in the type only, as `audioStalled`.
   */
  musicAlert?: { kind: 'silence' | 'loadFailed'; sinceMs: number; song: SongRef | null } | null;
  /**
   * The Check's own Parlem (D363, D368; `hold` in scene `check`): the revealed song, and a ✗'s broken loop, ducked under
   * the presenters' voices. The round's Hold under the Check says nothing about it. A claim made in Parlem starts its
   * Check with it on; «Destapa» (a reveal) and the cue end it; turning it on turns «Seguides» off; Pausa's end turns it
   * on (D128). False outside a Check. PRIVATE (consoles); not journaled. Optional in the type only, as `musicAlert`.
   */
  checkParlem?: boolean;
  /**
   * Parlem over the scene's own music (F32, Q13; `hold` there): at the doors, in the Break and on the end screen it only
   * ducks that music under the presenters' voices (Parlem's slider), and a second tap brings it back. Nothing lands
   * there anyway. False in any other scene. PRIVATE (consoles); not journaled. Optional in the type only, as
   * `checkParlem`.
   */
  sceneParlem?: boolean;
  /**
   * A console's claim pad or finalists' pad is open (Q33, `padOpen`), else null: the pad holds the round (its Aguanta, F8,
   * F74), so «Següent» and opening a Suspens are refused (`padOpen`) from every console and the consoles grey them until
   * the pad closes, and in play the other consoles can't let the Hold go (`hold` off is refused `padOpen`; its button
   * shows locked).
   * `clientId`: the holder console's (the relay's `from`); `label` its name for the screen, as `twoLevelHeld`'s. `ready`:
   * its big button can send now. `presses`: how many times another console pressed it (`padPress`, Q34: the Mac app's
   * Wii remote), counted from 0 when the pad opened; its console runs the press its own A would, once per press it sees.
   * PRIVATE (consoles); not journaled. Optional in the type only, as `twoLevelHeld`.
   */
  padOpen?: { pad: ConsolePad; clientId: string; label: string; ready: boolean; presses: number; sinceMs: number } | null;
  /** The round in play is the night's last: the plan's last round (whats-left 1.2; never without a plan). The corn-seed
   * storm's button shows in it (D155; SceneContext.lastRound), and after it comes only the end of the night. */
  lastRound: boolean;
  /** The Desgraciat's finale while it's on, else null (D161, D166–D172). */
  finale: FinaleInfo | null;
}

/** What `resumeAt` needs, plus `text`, the same as a short code to note on paper (protocol/resume.ts). */
export interface ResumeToken {
  /** Optional private paste for a spare, including the original draw field and the current list. */
  recovery?: string;
  round: number;
  kind: RoundKind;
  /** The round's card type (the Queue depends on it). Optional in the type only: the engine always sends it; a token
   * without one plays defaultCardType(kind). */
  cardType?: string;
  /** The round's side (its pool is the Queue's songs). Optional in the type only: absent means 1. */
  side?: number;
  shuffleSeed: number;
  shuffleAttempts: number;
  /** Queue index of the last counted song (−1 before the first). */
  position: number;
  /** The song at `position`, for the console's preview and the engine's check. */
  lastSongId: number | null;
  /** Where the Bingo climb started, if a Line was confirmed. */
  lineConfirmedFrom: number | null;
  text: string;
}

// ---- the other events ---------------------------------------------------------------------------------
/** A Spin starts. A split-mode drum needs only `drum`, `spinStartAtMs` and `landAtMs` to solve its own Spin. */
export interface TransitionScheduled {
  v: ProtocolVersion;
  type: 'transition.scheduled';
  id: string;
  reqId: string | null;
  from: number | null;
  /** PRIVATE before `landAtMs`. */
  to: number;
  position: number;
  phase: PhaseName;
  recipe: RecipeId;
  recipeName: string;
  exit: ExitName | null;
  shape: RecipeShape;
  spinStartAtMs: number;
  exitAtMs: number;
  landAtMs: number;
  durationMs: number;
  hookId: string;
  bpm: number | null;
  /** `targetId` is the incoming song: PUBLIC from the Spin's start since U206 (PublicSpin.targetId), and the screens
   * reveal it only at `landAtMs`. */
  drum: { removeId: number | null; targetId: number; minLaps: number };
  /** PUBLIC (D237): the drum solver's seed. With the drum's order (drumOrder), spinStartAtMs, landAtMs, `drum.minLaps`
   * and the landing, solveSpin gives the projector's very trajectory. */
  spinSeed: number;
  /** PUBLIC (F61): the Spin's fake-out, its decoy's side, or null for none (drum.ts FakeOutSide; the engine draws it from
   * the private plan seed and the Phase, so only what every screen shows is said). Absent from an engine before F61. */
  fakeOut?: FakeOutSide | null;
}

/**
 * A Suspense started: the outgoing song exits and the build loops until it is released, then a
 * `transition.scheduled` with the same id gives the landing. A split-mode drum coasts until then.
 */
export interface SuspenseStarted {
  v: ProtocolVersion;
  type: 'suspense.started';
  /** A Spin that became this Suspense (D177) keeps its id. */
  id: string;
  reqId: string | null;
  /**
   * The running Spin became this Suspense (`suspense` pressed during it, D176, D177): no `transition.cancelled` comes
   * first, and the drum's Spin carries on into the Suspense. Absent otherwise.
   */
  fromSpin?: true;
  from: number | null;
  /** PRIVATE until it lands. */
  to: number;
  position: number;
  phase: PhaseName;
  spinStartAtMs: number;
  /** When the outgoing song's exit ends (the loop starts there). */
  exitAtMs: number;
  autoReleaseAtMs: number;
  /** PRIVATE until it lands (targetId is the incoming song). */
  drum: { removeId: number | null; targetId: number };
}

/** The Landing: the song counts from now. */
export interface TransitionLanded {
  v: ProtocolVersion;
  type: 'transition.landed';
  id: string;
  songId: number;
  position: number;
  atMs: number;
}

/** A Spin was cancelled and nothing landed. */
export interface TransitionCancelled {
  v: ProtocolVersion;
  type: 'transition.cancelled';
  id: string;
  /** 'panic' and 'newRound' stop it with everything else (nothing lands; remotes stop their Spin). */
  /** `cancel`: a Suspense cancelled (`suspense { on: false, cancel: true }`, D144, D145), its build backing out. */
  reason: 'back' | 'hold' | 'cancel' | 'panic' | 'newRound';
  keptOutgoing: boolean;
  atMs: number;
}

/** Back undid a landing. */
export interface LandingUndone {
  v: ProtocolVersion;
  type: 'landing.undone';
  songId: number;
  position: number;
  atMs: number;
}

/** A command was refused. */
export interface CommandRejected {
  v: ProtocolVersion;
  type: 'command.rejected';
  reqId: string | null;
  cmd: string | null;
  reason: RejectReason;
  detail?: string;
}

/** Every 5 s, from the show engine's runtime. */
export interface EngineHealth {
  v: ProtocolVersion;
  type: 'engine.health';
  atMs: number;
  outputLatencyMs: number | null;
  baseLatencyMs: number | null;
  contextState: string;
  decodedMB: number;
  jsHeapMB: number | null;
  longTasks: number;
  /** The Hold music track playing, or null. */
  holdMusic: string | null;
  /** The show process's resident memory, MB, and whether it is over the engine's budget (Node only; absent on a page). */
  rssMB?: number;
  memoryOver?: boolean;
  /** The resident memory is below `decodedMB`: macOS has paged part of the decoded audio out (compressed or swapped),
   * so the render thread may stall reading it back and the sound break up. This Mac is short of memory (Node only). */
  pagedOut?: boolean;
  /** The audio output where the host can tell (Node): what plays, whether the wanted device is lost (E7), the
   * underruns since the start and the render thread's load (0–1). */
  output?: EngineOutputHealth;
}

export interface EngineOutputHealth {
  /** A device id, 'default' or 'none'. */
  sink: string;
  lost: boolean;
  underrunEvents: number;
  /** How long the underruns lasted in all, seconds, and when the last one was seen (epoch ms; null before the first). */
  underrunSec: number;
  lastUnderrunAtMs: number | null;
  renderLoad: number;
  /** The highest load of one render block since the last engine.health. */
  renderPeak: number;
}

/**
 * A new Game journal entry (journal.ts), for whoever keeps a copy of the journal. PRIVATE: a
 * `round.started` entry carries the whole Queue.
 */
export interface JournalAppended {
  v: ProtocolVersion;
  type: 'journal.entry';
  entry: JournalEntry;
}

/**
 * The answer to `getJournal`: the current Game's entries from the asked `fromSeq` on, in `seq` order (empty when
 * there are none, `gameId` null before the first entry). PRIVATE, like `journal.entry`.
 */
export interface JournalEntries {
  v: ProtocolVersion;
  type: 'journal.entries';
  reqId: string | null;
  gameId: string | null;
  entries: JournalEntry[];
}

/**
 * PRIVATE (tablets only, never a public screen): the answer to `getUpcoming` (D162, D170), the round's songs still to
 * come in the Queue's order. `songs[k]` lands `k + 1` songs from now (Queue index `position + 1 + k`).
 */
export interface Upcoming {
  v: ProtocolVersion;
  type: 'upcoming';
  reqId: string | null;
  round: number;
  /** The Queue index of the last counted landing (−1 before the first). */
  position: number;
  songs: SongRef[];
}

/**
 * A local rehearsal only. The show retains the draw. Each index is a count of
 * songs already played, and names the phase of the following song.
 */
export interface TestPreview {
  v: ProtocolVersion;
  type: 'test.preview';
  owner: string;
  reqId: string;
  round: number;
  count: number;
  phases: PhaseName[];
}

/**
 * The phones' public Heat: ease towards `value` (0..1) between `fromMs` and `toMs`. Sent a random 4–15 s after a
 * landing, never at it, so the Heat never marks the landing that changed it; `toMs` is when the next sample is
 * due (the Spin in flight's), else `fromMs` + 15 s. Only with cards in play. Public (a blurred display value).
 */
export interface HeatSample {
  v: ProtocolVersion;
  type: 'heat.sample';
  value: number;
  fromMs: number;
  toMs: number;
}

/** The scene changed: a trigger for the projector's scene animations. */
export interface SceneChanged {
  v: ProtocolVersion;
  type: 'scene.changed';
  scene: ShowScene;
  previous: ShowScene;
  atMs: number;
}

/** A round's Shuffle: the projector animates it between these times. Never the Queue. */
export interface ShuffleScheduled {
  v: ProtocolVersion;
  type: 'shuffle.scheduled';
  round: number;
  kind: RoundKind;
  startAtMs: number;
  endAtMs: number;
  songCount: number;
}

/** A Claim was made (its `completeSince` and `warnings` are PRIVATE). */
export interface ClaimOpened {
  v: ProtocolVersion;
  type: 'claim.opened';
  claim: ClaimInfo;
}

/** A Claim's Check is on screen, nothing revealed yet (D107): the first reveal waits for a press. */
export interface CheckStarted {
  v: ProtocolVersion;
  type: 'check.started';
  check: CheckInfo;
}

/** A press revealed the Check's song at `index` (its song from the hook on, broken after ~2 s for a ✗, from `step.atMs`). */
export interface CheckRevealed {
  v: ProtocolVersion;
  type: 'check.revealed';
  claimId: string;
  index: number;
  step: CheckStep;
}

/** "Enrere" inside a Check (D127, D134): the mark at `index`, the last revealed, is removed; that cell is next again. */
export interface CheckUnrevealed {
  v: ProtocolVersion;
  type: 'check.unrevealed';
  claimId: string;
  index: number;
  atMs: number;
}

/** The cue: the card passed (the Claim is valid) or failed; `manual` when a Review won or lost it by hand (D121). */
export interface CheckCue {
  v: ProtocolVersion;
  type: 'check.cue';
  claimId: string;
  cue: 'pass' | 'fail';
  manual?: boolean;
  atMs: number;
}

/** A Check put under review before its cue (`checkReview`): the Claim `reviewing`, whatever was playing goes on
 * (D118–D120). What the projector's Review screen and the phones show is U76 and U79. */
export interface CheckReviewing {
  v: ProtocolVersion;
  type: 'check.reviewing';
  claimId: string;
  atMs: number;
}

/** The presenters decided a Claim. */
export interface ClaimDecided {
  v: ProtocolVersion;
  type: 'claim.decided';
  claimId: string;
  cardId: number;
  verdict: 'valid' | 'invalid';
  atMs: number;
}

/** A Celebration starts (or its winning cards change). */
export interface CelebrationStarted {
  v: ProtocolVersion;
  type: 'celebration.started';
  celebration: CelebrationInfo;
}

/**
 * The drum as the engine has it (D348), whole, on every change: its cards, where it rests, the card selected and the
 * motion playing. A page draws it by solving the motion's call again (`solveMotion`, packages/rules/drum-motion.ts:
 * the same samples, so the same tile at the same time) and replaying it between `startMs` and its end, on its own
 * clock mapped to the show's (D277). The relay keeps the latest for a page that connects later; the link forwards it
 * to the cloud, which keeps the latest for its projector pages (the online screens, D300). Times are sound-out epoch
 * ms: when the sound of that moment leaves the speakers.
 */
export interface DrumSnapshot {
  v: ProtocolVersion;
  type: 'drum';
  /** The cards on the drum, in its order (the round's drumOrder, D237; song ids). */
  cards: number[];
  /** Where the drum rests while no motion plays, in cards along `cards`. */
  rest: number;
  /** The card the pointer is locked on (a landing's, or a card that came back), or null. */
  selectedId: number | null;
  /**
   * The motion playing, or null. It starts at `startMs` from where the drum is; at `landMs` it is on `targetId`'s card
   * (selected then), or, with no target, it stops or keeps coasting; once its samples are over the drum rests where it
   * ended.
   */
  motion: { solve: DrumSolve; kind: DrumMotionKind; targetId: number | null; startMs: number; landMs: number } | null;
  /** A Suspense's three songs (D683), while they show in the drum's place; absent otherwise (and from an older engine). */
  trio?: DrumTrio;
  atMs: number;
}

/**
 * A Trio (GLOSSARY): three covers in the drum's place and the window jumping between them, a jump on every look. Which one
 * lands is in none of this: the drum's motion says it (`targetId`), once released.
 */
export interface DrumTrio {
  /** The three as they stand, left to right. */
  songIds: [number, number, number];
  /** The drum starts to open into them. */
  openMs: number;
  /** The window's jumps, in order: to which of the three (0–2), and when. While held, every one until it would release by
   * itself. */
  jumps: { to: number; atMs: number }[];
  /** Once released: when the last look ends (nothing moves from then until the landing), and the landing; null while held. */
  endMs: number | null;
  landMs: number | null;
}

/**
 * A calibration click (D349, D355): the engine plays a click for one projector screen and says when it is heard
 * (`atMs`, sound-out epoch ms); that screen's page (`screenId`, its client id `screen-N`) flashes at `atMs` + its delay,
 * so whoever calibrates sees the flash against the click. The engine sends it (only at the doors or in a Break); the link
 * forwards it to the cloud, for an online screen.
 */
export interface CalibrateTick {
  v: ProtocolVersion;
  type: 'calibrate.tick';
  screenId: string;
  atMs: number;
}

// A one-shot request to the presenter's console. Never replay a HOME press from a snapshot on reconnect.
export interface ClaimPadToggle {
  v: ProtocolVersion;
  type: 'claimPad.toggle';
  owner: string;
  round: number;
}

/** Everything the show engine emits. */
export type ShowEvent =
  | ShowState
  | TransitionScheduled
  | SuspenseStarted
  | TransitionLanded
  | TransitionCancelled
  | LandingUndone
  | CommandRejected
  | EngineHealth
  | JournalAppended
  | JournalEntries
  | Upcoming
  | TestPreview
  | ClaimPadToggle
  | HeatSample
  | SceneChanged
  | ShuffleScheduled
  | ClaimOpened
  | CheckStarted
  | CheckRevealed
  | CheckUnrevealed
  | CheckCue
  | CheckReviewing
  | ClaimDecided
  | CelebrationStarted
  | DrumSnapshot
  | CalibrateTick;
export type ShowEventType = ShowEvent['type'];
/** One event by type, for example `EventOf<'transition.landed'>`. */
export type EventOf<T extends ShowEventType> = Extract<ShowEvent, { type: T }>;

export const EVENT_TYPES = Object.freeze([
  'state',
  'transition.scheduled',
  'suspense.started',
  'transition.landed',
  'transition.cancelled',
  'landing.undone',
  'command.rejected',
  'engine.health',
  'journal.entry',
  'journal.entries',
  'upcoming',
  'test.preview',
  'claimPad.toggle',
  'heat.sample',
  'scene.changed',
  'shuffle.scheduled',
  'claim.opened',
  'check.started',
  'check.revealed',
  'check.unrevealed',
  'check.cue',
  'check.reviewing',
  'claim.decided',
  'celebration.started',
  'drum',
  'calibrate.tick',
] as const satisfies readonly ShowEventType[]);

// ---- relay messages -------------------------------------------------------------------------------------
/** A client's first message after connecting. */
export interface RelayHello {
  v: ProtocolVersion;
  type: 'hello';
  role: Role;
  clientId: string;
  /**
   * The relay token, for a device on the hotspot's LAN (tablet, admin phone, a split drum): it pairs the
   * device. This laptop's own pages need none; `show` and `cloud` are accepted only from this laptop. A socket
   * without a valid hello hears nothing.
   */
  token?: string;
}

/** Who is connected (for example, whether the show page is open). Sent by the relay to everyone. */
export interface RelayClients {
  v: ProtocolVersion;
  type: 'relay.clients';
  /** `console`: a console through the cloud (`cloud.consoles`), its clientId `cloud:<id>`. */
  clients: { role: Role | 'unknown' | 'console'; clientId: string; presenter?: boolean; remoteTablet?: true }[];
}

/**
 * The edition's Game plan, from the relay to every paired screen (the show page and its stage too) and from
 * the cloud to its consoles: on hello and whenever it changes, so a screen that never regains focus (the
 * projector) still follows Admin's edits. The relay sends the laptop's newest copy: the cloud's, or one saved
 * on the laptop's network with no cloud (newest `savedAtMs` wins). Public, like the plan itself.
 */
export interface RelayPlan {
  v: ProtocolVersion;
  type: 'relay.plan';
  plan: GamePlan | null;
  /** When that plan was saved (ms since the epoch, the saver's clock); null when there is no plan. */
  savedAtMs: number | null;
}

/**
 * Whether the relay runs in test mode (its `--test` flag, rehearsal test runs only, never on the night): sent to every
 * paired socket right after its hello, always (`test: false` without the flag). Only with `test: true` does the relay
 * forward the test tools (TEST_COMMANDS) and the show page act on them; consoles may show their test section from it.
 */
export interface RelayMode {
  v: ProtocolVersion;
  type: 'relay.mode';
  test: boolean;
}

/** A `relay.mode` message (untrusted): right version, and `test` a boolean. */
export function isRelayMode(message: unknown): message is RelayMode {
  if (!message || typeof message !== 'object') return false;
  const m = message as Record<string, unknown>;
  return m.v === PROTOCOL_VERSION && m.type === 'relay.mode' && typeof m.test === 'boolean';
}

/**
 * The Wii Remote's status between consoles (Frontend's, 35573a0): the console the remote pairs with publishes it
 * through the relay, and every paired console shows the remote's badges and chip from it. PRIVATE: the relay
 * forwards it from the host console to the other paired consoles only (tablet and admin roles), never to the show
 * page, the drum, the cloud link or phones; it replays the last one per host on every console hello, and reports a
 * host as `{ connected: false, battery: null }` when its socket closes.
 */
export const REMOTE_STATUS_TYPE = 'remote.status';

export interface RemoteStatus {
  connected: boolean;
  /** 0..1, or null until the remote has said. */
  battery: number | null;
  /** When `connected` last changed (show clock, epoch ms). */
  sinceMs: number;
  /** How many times the remote dropped in the host's last 10 minutes (a rolling window; a reconnect doesn't clear it),
   * so the console and the preflight can warn of a remote at the edge of its range. Absent from an older host. */
  drops?: number;
  /** When the latest drop happened (show clock, epoch ms), or null. Absent from an older host. */
  lastDropMs?: number | null;
}

export interface RemoteStatusMessage extends RemoteStatus {
  v: ProtocolVersion;
  type: typeof REMOTE_STATUS_TYPE;
  /** Added by the relay: which console hosts the remote. */
  clientId?: string;
}

export const remoteStatusMessage = (s: RemoteStatus): RemoteStatusMessage => ({ v: PROTOCOL_VERSION, type: REMOTE_STATUS_TYPE, ...s });

/** A `remote.status` message (untrusted), or null. A battery outside 0..1 reads as unknown; malformed `drops` or
 * `lastDropMs` are left out. */
export function readRemoteStatus(message: unknown): (RemoteStatus & { clientId: string }) | null {
  if (!message || typeof message !== 'object') return null;
  const m = message as Record<string, unknown>;
  if (m.v !== PROTOCOL_VERSION || m.type !== REMOTE_STATUS_TYPE || typeof m.connected !== 'boolean' || typeof m.sinceMs !== 'number') return null;
  const battery = typeof m.battery === 'number' && m.battery >= 0 && m.battery <= 1 ? m.battery : null;
  const drops = Number.isInteger(m.drops) && (m.drops as number) >= 0 ? { drops: m.drops as number } : {};
  const lastDrop = m.lastDropMs === null || (typeof m.lastDropMs === 'number' && Number.isFinite(m.lastDropMs)) ? { lastDropMs: m.lastDropMs as number | null } : {};
  return { connected: m.connected, battery, sinceMs: m.sinceMs, ...drops, ...lastDrop, clientId: typeof m.clientId === 'string' ? m.clientId : '' };
}

/**
 * The consoles connected to the cloud (D234's lock through the cloud), from the cloud's GameRoom to the laptop's cloud link,
 * which forwards it to the relay on its socket: whenever the list changes and on every (re)connect. Each id is
 * `cloud:<the console's hello clientId>` (`isCloudConsoleId`), the `from` the cloud stamps on that console's commands.
 * The relay accepts it only from the `cloud` socket, keeps the latest, and folds the ids into `relay.clients` (role
 * `console`), so the engine lets go of a two-level button held by a cloud console that has gone; they all go when the
 * link's socket closes. Never forwarded as such.
 */
export const CLOUD_CONSOLES_TYPE = 'cloud.consoles';
/** The most ids a `cloud.consoles` may carry; a longer list is ignored. */
export const CLOUD_CONSOLES_MAX = 64;

export interface CloudConsoles {
  v: ProtocolVersion;
  type: typeof CLOUD_CONSOLES_TYPE;
  ids: string[];
  tabletIds?: string[];
}

export const cloudConsolesMessage = (ids: readonly string[], tabletIds?: readonly string[]): CloudConsoles => ({
  v: PROTOCOL_VERSION, type: CLOUD_CONSOLES_TYPE, ids: [...ids], ...(tabletIds && { tabletIds: [...tabletIds] }),
});

/** A `cloud.consoles` message's ids (untrusted), or null when anything is off: at most CLOUD_CONSOLES_MAX, each a cloud console's id. */
export function readCloudConsoles(message: unknown): string[] | null {
  if (!message || typeof message !== 'object') return null;
  const m = message as Record<string, unknown>;
  if (m.v !== PROTOCOL_VERSION || m.type !== CLOUD_CONSOLES_TYPE || !Array.isArray(m.ids) || m.ids.length > CLOUD_CONSOLES_MAX) return null;
  return m.ids.every(isCloudConsoleId) ? [...new Set(m.ids as string[])] : null;
}

/**
 * The laptop's cloud link as the consoles' Núvol and Mòbils chips and the Mac app's Pantalles show it (screens.md: the
 * connections always visible): whether the link's socket to the cloud is open, how many phones follow the feed (the
 * cloud's own count, `phones`, null until the link has it), and which online projector screens are on the cloud's
 * `/ws/projector` (`screens`, D300, D349: the GameRoom tells the link as each comes or goes). The link sends it to the
 * relay on its socket on every (re)connect and whenever it changes; the relay accepts it only from the `cloud` socket,
 * keeps the latest and sends it to its paired consoles (tablet, admin: the supervisor too) on change and on their hello,
 * `{ online: false, phones: null, screens: [] }` while no link is on it. Never sent to the cloud, the show page or a
 * projector page. A link from before `screens` sends none: read as no online screens. `notice` is the «Avís» the phones
 * show (notice.ts), as the cloud told the link (`cloud.notice`): absent while the link doesn't know it (offline, a cloud
 * or a link from before it).
 */
export const LINK_CLOUD_TYPE = 'link.cloud';
/** The most phones a `link.cloud` may count; more reads as unknown. */
export const LINK_CLOUD_PHONES_MAX = 100_000;

/** A projector screen on the cloud's `/ws/projector`: its number (its page's `screen-N`). */
export interface OnlineScreen {
  screen: number;
}

export interface LinkCloud {
  online: boolean;
  /** Online presenter consoles, excluding Admin. Unknown on older links. */
  tablets?: number;
  phones: number | null;
  /** The online projector screens, each once, by number; none while offline. */
  screens: OnlineScreen[];
  /** The phones' «Avís» as the cloud has it; absent when not known (never while offline). */
  notice?: PhonesNotice;
}

export interface LinkCloudMessage extends LinkCloud {
  v: ProtocolVersion;
  type: typeof LINK_CLOUD_TYPE;
}

export const linkCloudMessage = (s: LinkCloud): LinkCloudMessage => ({
  v: PROTOCOL_VERSION, type: LINK_CLOUD_TYPE, online: s.online, phones: s.online ? s.phones : null, screens: s.online ? s.screens : [],
  ...(s.online && s.tablets !== undefined ? { tablets: s.tablets } : {}),
  ...(s.online && s.notice ? { notice: { ...s.notice } } : {}),
});

/** The screen number of a `screen-N` client id, or null. */
export const screenNumberOf = (clientId: unknown): number | null => (isScreenClientId(clientId) ? Number(clientId.slice('screen-'.length)) : null);

/**
 * Online screens (untrusted): each a whole screen number as `screen-N` allows, each once, in order, at most
 * RELAY_SCREENS_MAX; anything else (a missing list, an odd entry) reads as none of it.
 */
export function readOnlineScreens(value: unknown): OnlineScreen[] {
  if (!Array.isArray(value) || value.length > RELAY_SCREENS_MAX) return [];
  const numbers: number[] = [];
  for (const entry of value) {
    const screen = entry && typeof entry === 'object' ? (entry as { screen?: unknown }).screen : undefined;
    if (!Number.isInteger(screen) || !isScreenClientId(screenClientId(screen as number))) return [];
    numbers.push(screen as number);
  }
  return [...new Set(numbers)].sort((a, b) => a - b).map((screen) => ({ screen }));
}

/** A `link.cloud` message (untrusted), or null. A count that isn't a whole number from 0 to LINK_CLOUD_PHONES_MAX reads as
 * unknown, and so does any count while offline; offline, no screen is online and the Avís is unknown, as is a malformed one. */
export function readLinkCloud(message: unknown): LinkCloud | null {
  if (!message || typeof message !== 'object') return null;
  const m = message as Record<string, unknown>;
  if (m.v !== PROTOCOL_VERSION || m.type !== LINK_CLOUD_TYPE || typeof m.online !== 'boolean') return null;
  const phones = Number.isInteger(m.phones) && (m.phones as number) >= 0 && (m.phones as number) <= LINK_CLOUD_PHONES_MAX ? (m.phones as number) : null;
  const notice = m.online ? readPhonesNotice(m.notice) : undefined;
  const tablets = typeof m.tablets === 'number' && Number.isSafeInteger(m.tablets) && m.tablets >= 0 ? m.tablets : undefined;
  return { online: m.online, phones: m.online ? phones : null, screens: m.online ? readOnlineScreens(m.screens) : [],
    ...(m.online && tablets !== undefined ? { tablets } : {}), ...(notice ? { notice } : {}) };
}

/** What the relay's consoles hear of the cloud (`link.cloud`), from what each cloud link on it last said (null: nothing
 * yet, offline until it does): an online one's, else offline; offline with no link on the relay. */
export function currentLinkCloud(links: readonly (LinkCloud | null)[]): LinkCloud {
  return links.find((l) => l?.online) ?? { online: false, phones: null, screens: [] };
}

/** The relay's client list with the cloud's consoles folded in, each as role `console` with its `cloud:` id. */
export function withCloudConsoles(clients: RelayClients['clients'], cloudIds: readonly string[], tabletIds: readonly string[] = []): RelayClients['clients'] {
  return [...clients, ...cloudIds.map((clientId) => ({ role: 'console' as const, clientId, ...(tabletIds.includes(clientId) && { presenter: true }) }))];
}

// ---- the projector screens (D348, D349, D355) ------------------------------------------------------------
/** The client id of projector screen `n` (its address is `/projector/?screen=N`). */
export const screenClientId = (n: number): string => `screen-${n}`;

/** Is this a projector screen's client id (`screen-N`, N a whole number from 1)? */
export const isScreenClientId = (value: unknown): value is string => typeof value === 'string' && /^screen-[1-9]\d{0,3}$/.test(value);

/** One projector screen as the Mac app has it: its client id, its name and the delay its page applies (D349, D372). */
export interface ScreenDelay {
  id: string;
  name: string;
  /** Positive: the picture drawn later than the sound leaves the speakers (the page draws at now − delayMs). */
  delayMs: number;
}

/** The most screens a `relay.screens` may carry; a longer list is ignored. */
export const RELAY_SCREENS_MAX = 16;
/** The largest delay either way a screen may take, in ms (anything past it is a typing error). */
export const SCREEN_DELAY_MAX_MS = 2000;

/**
 * Every projector screen's name and delay (D349): from the Mac app's supervisor (its own socket on this laptop) to the
 * relay, which keeps the latest and sends it to every projector page, on its hello and whenever it changes. Each page
 * applies its own delay from its next motion start, never mid-Spin. Public: a delay tells nothing.
 */
export interface RelayScreens {
  v: ProtocolVersion;
  type: 'relay.screens';
  screens: ScreenDelay[];
}

/**
 * «Identifica» (D349, D355): projector screen `screenId` shows its name large until `untilMs` (the show clock, epoch ms).
 * From the supervisor through the relay, to the projector pages only (each shows it only for its own id).
 */
export interface RelayIdentify {
  v: ProtocolVersion;
  type: 'relay.identify';
  screenId: string;
  untilMs: number;
}

/**
 * The page's clock against the relay's (D277, plan §1.3): a page sends `clock.ping` with its own clock (`sentMs`), the relay
 * answers that socket alone with `clock.pong`, adding its own clock (`relayMs`, epoch ms, the show clock on this laptop).
 * The page keeps the round trip with the least delay of the last few (packages/rules/time.ts RoundTripClock).
 */
export interface ClockPing {
  v: ProtocolVersion;
  type: 'clock.ping';
  id: number;
  sentMs: number;
}

export interface ClockPong {
  v: ProtocolVersion;
  type: 'clock.pong';
  id: number;
  sentMs: number;
  relayMs: number;
}

const isRec = (m: unknown): m is Record<string, unknown> => !!m && typeof m === 'object';
const isTimeMs = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** A `relay.screens` message's screens (untrusted), or null when anything is off. Each id once. */
export function readRelayScreens(message: unknown): ScreenDelay[] | null {
  if (!isRec(message) || message.v !== PROTOCOL_VERSION || message.type !== 'relay.screens') return null;
  const list = message.screens;
  if (!Array.isArray(list) || list.length > RELAY_SCREENS_MAX) return null;
  const screens: ScreenDelay[] = [];
  for (const s of list) {
    if (!isRec(s) || !isScreenClientId(s.id) || typeof s.name !== 'string' || s.name.length > 80) return null;
    if (!isTimeMs(s.delayMs) || Math.abs(s.delayMs) > SCREEN_DELAY_MAX_MS) return null;
    if (screens.some((x) => x.id === s.id)) return null;
    screens.push({ id: s.id, name: s.name, delayMs: s.delayMs });
  }
  return screens;
}

/** A `relay.identify` message (untrusted), or null. */
export function readRelayIdentify(message: unknown): RelayIdentify | null {
  if (!isRec(message) || message.v !== PROTOCOL_VERSION || message.type !== 'relay.identify') return null;
  if (!isScreenClientId(message.screenId) || !isTimeMs(message.untilMs)) return null;
  return { v: PROTOCOL_VERSION, type: 'relay.identify', screenId: message.screenId, untilMs: message.untilMs };
}

/** A `clock.ping` (untrusted), or null. */
export function readClockPing(message: unknown): ClockPing | null {
  if (!isRec(message) || message.v !== PROTOCOL_VERSION || message.type !== 'clock.ping') return null;
  if (!Number.isSafeInteger(message.id) || !isTimeMs(message.sentMs)) return null;
  return { v: PROTOCOL_VERSION, type: 'clock.ping', id: message.id as number, sentMs: message.sentMs };
}

/** A `clock.pong` (untrusted), or null. */
export function readClockPong(message: unknown): ClockPong | null {
  if (!isRec(message) || message.v !== PROTOCOL_VERSION || message.type !== 'clock.pong') return null;
  if (!Number.isSafeInteger(message.id) || !isTimeMs(message.sentMs) || !isTimeMs(message.relayMs)) return null;
  return { v: PROTOCOL_VERSION, type: 'clock.pong', id: message.id as number, sentMs: message.sentMs, relayMs: message.relayMs };
}

/** What a remote receives: the engine's events plus the relay's client list, the Game plan and its test mode. */
export type IncomingEvent = ShowEvent | RelayClients | RelayPlan | RelayMode;

type Unversioned<E> = E extends unknown ? Omit<E, 'v'> : never;
/** An event as the engine builds it, before `makeEvent` stamps the version. */
export type ShowEventBody = Unversioned<ShowEvent>;

/** Stamp an event with the protocol version. */
export function makeEvent<E extends ShowEventBody>(event: E): E & { v: ProtocolVersion } {
  return { v: PROTOCOL_VERSION, ...event };
}

/**
 * Accept a message on a remote: right version and a known event type. It trusts the engine for the
 * fields; a remote must still ignore event types it does not handle (additions stay v1).
 */
export function isEvent(message: unknown): message is IncomingEvent {
  if (!message || typeof message !== 'object') return false;
  const m = message as Record<string, unknown>;
  if (m.v !== PROTOCOL_VERSION || typeof m.type !== 'string') return false;
  return (EVENT_TYPES as readonly string[]).includes(m.type) || m.type === 'relay.clients' || m.type === 'relay.plan' || m.type === 'relay.mode';
}
