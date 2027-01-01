// The show state machine: Queue position, transitions, Hold, Back, Pace and auto-advance. Pure logic with
// no Web Audio and no DOM. It takes commands (@quina/protocol), clock ticks and decode results, and returns
// *effects* that the runtime (main.ts) carries out on the audio graph, the drum and the network. Every
// time comes from `env`, so tests drive it with a fake clock and a seeded RNG.
//
// States (GLOSSARY.md):
//   locked      before the first click (browsers need a gesture to start audio)
//   idle        nothing has landed yet in this round, or after Panic
//   playing     a landed song plays; auto-advance may be counting down
//   transition  a Spin is running towards a Landing (Next is ignored)
//   hold        no new song lands; the song plays ducked, or Hold music plays
// Back undoes the last landing (or cancels the running Spin) and always ends in Hold.
//
// The show flow sits on top (docs/protocol.md › Scenes): the scene (before, roundStart, play, check,
// celebration, interval, after), the public tie-free Shuffle, Claims and their Checks, the Celebration, the
// Interval, the Winners and the technical pause. show/flow.ts says which command each scene accepts.
import { includeFollowed, supportedCards, readRecoveryCards, recoveryWithCards, PUBLIC_FEED, roundCardType, addPrizeRecord, allPrizeRecords, changePrizeVisibility, registerVerdict, type WinnerBook } from '@quina/protocol';
import { checkCommand, makeEvent, announceDefault, autoSoundsOf, breakSecAfter, comingRound, drumOrder, formatCardRanges, plannedEndMs, AUTO_SOUNDS, COMMANDS, DEFAULT_POOL, DEFAULT_SIDE, INTERVAL_END_MAX_SEC, RECIPE_IDS, STANDING_LIST_MAX, FADER_MAX_PERCENT, VOLUME_DEFAULTS, defaultCardType, firstPlaySec, foldHooks, foldPlayed, formatResumeToken, isPassingOutcome, knownVolumes, unityVolumes, roundPlan, roundSide, sidePool, volumeDb, winKindsOf } from '@quina/protocol';
import type {
  FollowedCards,
  LiveCards,
  AutoSound,
  LandedHook,
  AutoSounds,
  SoundTestKind,
  Command,
  CommandOf,
  ResumeToken,
  CelebrationInfo,
  CelebrationMusic,
  CheckInfo,
  CheckStep,
  ClaimInfo,
  FinaleFall,
  FinaleInfo,
  FinaleWinner,
  ClimbTarget,
  CommandFields,
  GameRecord,
  GamePlan,
  CardTypeSides,
  IntervalInfo,
  IntervalTrackInfo,
  IntroInfo,
  IntroBreak,
  RecordedClaim,
  ShowScene,
  WinKind,
  WinnerInfo,
  GameSettings,
  JournalEntry,
  JournalEntryBody,
  JournalSettings,
  RecordedRound,
  HistoryEntry,
  HoldReason,
  FakeOutSide,
  PhaseName,
  PossibleWinners,
  FutureInfo,
  RejectReason,
  ReviewOutcome,
  RoundInfo,
  RoundKind,
  ShowEvent,
  ShowEventBody,
  ShowEventType,
  ShowStatus,
  SongRef,
  SoundName,
  StandingInfo,
  BreakSet,
  MusicSet,
  OutOfPlay,
  RoundRef,
  ThrowSong,
  PadHoldEffect,
  TwoLevelButton,
  ConsolePad,
  ThrowInfo,
  ThrowTrackInfo,
  HoldTrackInfo,
  IntroMoment,
  CelebrationMusicPlaying,
  CheckMusicInfo,
  VolumeKey,
  Volumes,
  NightLearned,
  NightSchedule,
} from '@quina/protocol';
import { HOLD, ENGINE, BEST_HOOK_ROUNDS, PHASES, PACE, SUSPENSE, TRIO, FLOW, INTERVAL, INTRO, REPEAT, PAUSA, SCHEDULE, NIGHT, THROW, CHIME, DRUMROLL, TWO_LEVEL, PAD_OPEN, TEST_JUMP } from '../config.ts';
import { cardFace, cardSongIds, completionIndex, queuePositions, validCards, possibleWinners, parseCardRanges, cardCounts, firstWinAt, standingCards, standingCourse, standingRun, type PrintedCard } from '../game/cards.ts';
import { suspenseTiming } from '../plan/check-suspense.ts';
import { suspenseSteps, computeCheck, stepSound, type CheckResult, type CheckSong, type TimedStep } from '../game/check.ts';
import { tieFreeShuffle, type TieFreeShuffle, type TieRule } from '../game/shuffle.ts';
import { sceneAllows, type SceneContext } from '@quina/protocol';
import { phasePlan, standingPlan } from '../game/phase.ts';
import { planTransition, summarize, trimDbFor, LOOKAHEAD_SEC } from '../plan/planner.ts';
import { barSpan, openSuspense, releaseSuspense, suspenseBar, suspenseFromExit, suspenseTease, type SuspenseOpen } from '../plan/suspense.ts';
import { PLACES, drawDecoys, lookEvents, openTrio, releaseTrio, soundsAt, tempoGap, type Look, type Place, type TrioSong } from '../plan/trio.ts';
import { bestHook, pickHook, usableHooks } from '../plan/hooks.ts';
import { isNoted, planRoundHooks, plannedHooks, type PlannedHook, type SongToCome } from '../plan/round-hooks.ts';
import { START_SPECS } from '../plan/starts.ts';
import { tempoMatch } from '../plan/tempo.ts';
import { spinWindow, slotSec, alignedPress, autoPressAt, pressAfterHold, scheduleEstimate, driftNudge, roundLengthSec, roundSongs, gapsOf, slotsSec, autoPaceSec, PACE_LIMITS, type ScheduleEstimate } from '../plan/pace.ts';
import { NightLearner, lateFactor, nightWalk, nextSteer, steerToTarget, steerBreakSec, steerFactor, steerStepPerSong, steerThrowSec, type NightArgs, type NightBreak, type NightNow, type NightRound, type NightWalk } from '../plan/night.ts';
import { musicPlaylist } from '../interval/plan.ts';
import { deckTimeline } from '../plan/timeline.ts';
import { passSeconds, repeatSeam, resumeSec, runOutAt, seamAt, type RepeatSeam } from '../plan/repeat.ts';
import { NO_BEAT, beatInfo, deckBeat, nextBeat, type BeatGrid, type BeatPublication, type BeatSource, type LoopKind } from '../plan/beat.ts';
import { mixSeed, secureRandom, secureShuffle, seededRandom } from '../rng.ts';
import { freshPossibleWin } from '../game/presenter.ts';
import { isCloudConsoleId, reqIdVia, sameTablet, TABLET_PRESS_MS } from '@quina/protocol';
import { fakeOutOf } from '../wheel/solver.ts';

/** A Spin's public drum seed (D237), from its private plan seed through one more mix, so the plan seed stays unsaid. */
const drumSpinSeed = (seed: number): number => Math.floor(seededRandom(seed ^ 0x27d4eb2d)() * 2 ** 32) >>> 0;
/** A fresh public seed for a round's drum order, drawn apart from the Game's seeded stream (D237). */
const freshDrumSeed = (): number => Math.floor(secureRandom() * 2 ** 32) >>> 0;
import type { Analysis, Hook, IndexSong } from '../analysis.ts';
import type { Card } from '../game/cards.ts';
import type { PhaseStep } from '../game/phase.ts';
import type { BlendSource, Plan, PlanError, PlanMemory, SignatureSource } from '../plan/planner.ts';
import type { PlanEvent, StemName } from '../plan/recipes.ts';

/** Which Hold music fits: 'error' after Back and a failed Check, 'hold' otherwise. */
/** Hold music's one mood (D366): a failed Check's fail songs. */
export type HoldMood = 'error';
/** The moods whose track the machine picks before it decides a fanfare (F77): a failed Check's fail song, a Celebration's
 * victory track. */
export type FanfareMood = HoldMood | 'celebration';
/**
 * The track the runtime would start now for a mood (Env.holdPick: at random, never the one heard last, F72) and whether
 * it plays after the app's fanfare: false when it has its own at its start (F77, the user's
 * data/media/<folder>/<name>.json `"fanfare": false`), so it takes the fanfare's place. The effect that starts it names it.
 */
export interface HoldMusicPick {
  track: string;
  fanfare: boolean;
}
/**
 * A Celebration's opening (celebrationOpening), on «Celebrem!» (F9) or as it starts: the Clear fanfare, or a
 * victory track with its own fanfare started in their place (`started`, F77). `pick`: the victory track it picked, which
 * the Celebration's music then plays.
 */
export interface CelebrationOpening {
  started: CelebrationMusic | null;
  pick: HoldMusicPick | null;
}
/** Scene music that is not Hold music: the Celebration's ('winningSong', 'victory'), a music set's ('interval', the
 * set in `bedSet`), a round's intro track, or the Pausa set a Next builds out of as Pausa ends. */
export type Bed = 'winningSong' | 'victory' | 'interval' | 'intro' | 'pausa';

/** The playing song's Repeat (plan/repeat.ts, Q7): `nextAt` is its next seam, `until` the last moment a seam may come
 * (a Suspense's landing), or null to repeat until it is stopped. */
export interface LoopState {
  songId: number;
  seam: RepeatSeam;
  nextAt: number;
  until: number | null;
  /** A song left playing (Aguanta, Parlem, auto-advance off…), or the outgoing song playing on under a Suspense (Q9). */
  purpose: 'stay' | 'suspense';
}

/** The song that is playing (it may be ducked in a Hold). Times are audio-clock seconds. */
export interface PlayingSong {
  songId: number;
  startCtx: number;
  offset: number;
  rate: number;
  landedDownbeatIndex: number | null;
  hookId: string;
  endCtx: number;
}

/**
 * A plan as the show schedules it: the planner's Plan, plus the seed it was planned with, the request that
 * asked for it and the Queue position it lands on.
 */
export type ShowPlan = Plan & { seed: number; reqId: string | null; targetPos: number };

/** The running Spin. `afterLanding`: Back or Hold came too close to the landing, so they act right after it. */
export interface Transition {
  id: string;
  reqId: string | null;
  songId: number;
  targetPos: number;
  plan: ShowPlan;
  spinStart: number;
  T: number;
  fromSongId: number | null;
  aExitStart: number | null;
  fromHoldMusic: boolean;
  afterLanding: null | 'back' | 'hold' | 'claim' | 'stay';
  /** The music the Spin built out of, with no song before it (a round's first landing): Back puts it back (D345). */
  before?: MusicBefore | null;
}

/** The music that played with no song (a bed, or Hold music), as a Spin found it. */
export interface MusicBefore {
  bed: Bed | null;
  bedSet: MusicSet;
  holdMusic: boolean;
  /** A Celebration's music (bed 'winningSong' or 'victory'): its Winning song and hook. */
  winningSongId?: number | null;
  hookId?: string | null;
  /** The victory track (bed 'victory') by name, when the machine picked it (Env.holdPick): the one that comes back. */
  victoryTrack?: string | null;
}

/** An open Suspense: its loop runs bar by bar until it is released (or releases itself). */
export interface SuspenseState {
  id: string;
  reqId: string | null;
  songId: number;
  targetPos: number;
  open: SuspenseOpen;
  seed: number;
  startedAt: number;
  autoReleaseAt: number;
  /** The first loop bar not yet scheduled. */
  nextBar: number;
  fromSongId: number | null;
  fromHoldMusic: boolean;
  /** Over A's loop: the pending songs the drum hovers over and teases in turn (the real next one among them). */
  hover: number[];
  /** Teases played so far (the next one is of `hover[teases % hover.length]`). */
  teases: number;
  /** It started from Aguanta (B held, then A: D144): a cancel goes back to Aguanta, else back to playing. */
  fromStay: boolean;
  /** The outgoing song as it was when its exit started (a Spin turned Suspense after A's exit started): a Back,
   * Parlem, Aguanta or cancel brings it back on this clock (D347). */
  exitedA?: PlayingSong | null;
  /** The music it started from with no outgoing song (D345's rule, D366): a cancel puts it back, and its landing's Back. */
  before?: MusicBefore | null;
}

export interface Landing {
  songId: number;
  position: number;
  T: number;
  atMs: number;
  undone: boolean;
  /** Before the finale, this landing spared everyone (D180). */
  spared?: true;
  /** The hook it landed on (D643); unknown for a round resumed by hand. */
  hookId?: string;
  /** What played before it when no song did (a round's first landing): Back puts it back (D345). */
  before?: MusicBefore | null;
}

/** Next was pressed but the song is still decoding. */
export interface PendingNext {
  reqId: string | null;
  songId: number;
  targetPos: number;
}

export interface HoldState {
  since: number;
  reason: HoldReason;
  /** Parlem: the song ducked under the presenters' voices (Hold music may take over). False is Aguanta (Stay):
   * the song at full volume, nothing landing or advancing. */
  ducked: boolean;
}

// ---- effects: what the runtime must do. Audio-clock times in seconds. -------------------------------------
/** Over a Suspense's loop, the drum swings to `cardId` (a pending song being teased) by `at` and hovers there until `until`. */
export interface SuspenseHoverEffect {
  type: 'suspenseHover';
  cardId: number;
  at: number;
  until: number;
}

/** Re-cue the playing song so `offset` plays at `at`: its Repeat's seam (plan/repeat.ts), the new pass fading in from
 * `fadeSec` before `at` (from the song's first sound) as the old one fades out up to its cut at `at` (equal power). */
export interface CueEffect {
  type: 'cue';
  songId: number;
  at: number;
  offset: number;
  fadeSec: number;
}

/** Send an event to the remotes. */
export interface EmitEffect {
  type: 'emit';
  message: ShowEvent;
}
/** Tell the page a command was refused (the matching `command.rejected` event is emitted too). */
export interface RejectEffect {
  type: 'reject';
  reqId: string | null;
  cmd: string | null;
  reason: RejectReason;
  detail?: string;
}
/** The next song lands on another hook than when it was decoded: get what its transitions play ready there. */
export interface PrepareHookEffect {
  type: 'prepareHook';
  songId: number;
}
/** Decode these songs (the current one and the next two). */
export interface PrefetchEffect {
  type: 'prefetch';
  ids: number[];
  /** Kept decoded too, nothing more: the song before the current one, which Back plays again (D345). */
  keep?: number[];
  /** A landing's: songs not decoded yet start decoding at this context time, not now (ENGINE.decodeAfterLandingSec). */
  decodeAt?: number;
  /** The songs a Suspense would show beside the next one (plan/trio.ts): a few seconds of each. */
  trio?: number[];
}
export interface StartTransitionEffect {
  type: 'startTransition';
  plan: ShowPlan;
  fromHoldMusic: boolean;
  /** `brake`: the drum is already coasting (a released Suspense) and brakes onto the card at T. `fakeOut`: the Spin's
   * fake-out, drawn from the plan seed and the Phase (F61), or none (a brake never fakes out). */
  drum: { removeId: number | null; targetId: number; minLaps: number; brake?: boolean; seed: number; fakeOut: FakeOutSide | null;
    /** A released Trio's looks, the race's included, and when the last one ends. */
    trio?: { looks: readonly Look[]; gapAt: number } };
}
/** A Suspense opens: A's duck and exit, the drum starts coasting (after removing the last song's card). */
export interface StartSuspenseEffect {
  type: 'startSuspense';
  open: SuspenseOpen;
  fromHoldMusic: boolean;
  drum: { removeId: number | null; targetId: number };
  /**
   * The running Spin becomes this Suspense (D177): its build and B's part stop at `cutAt` (audio clock). `keepA`: A is
   * still itself, so it comes back up at once and plays on; else A's exit plays out and the build starts there.
   */
  fromSpin?: { keepA: boolean; cutAt: number };
}
/** The next bar of an open Suspense's loop (graph and synth events only). */
export interface SuspenseBarEffect {
  type: 'suspenseBar';
  bar: number;
  events: PlanEvent[];
}
export interface LandedEffect {
  type: 'landed';
  planId: string;
  plan: ShowPlan;
}
export interface CancelTransitionEffect {
  type: 'cancelTransition';
  planId: string;
  keepOutgoing: boolean;
  /** `ids`: the drum's cards once `insertId` (the last landing, off the drum since the Spin started) is back, in the
   * round's drum order (D237): the drum takes this order and brakes onto `insertId` at its place. */
  drum: { insertId: number | null; selectId: number | null; ids: number[] };
  /** A cancelled Suspense (D144): its build backs out and fades instead of stopping at once. */
  backOut?: boolean;
  /** A Spin cancelled after A's exit started (Aguanta, Parlem or Back; D239, U205): A comes back from its exit, re-cued so
   * song second `offset` plays at `at` (where its own clock says it is), and plays on in the Hold the cancel enters. */
  recueA?: { at: number; offset: number };
}
export interface DuckEffect {
  type: 'duck';
  db: number;
  seconds: number;
  /** When the glide starts (audio clock); now when absent. */
  at?: number;
}
/**
 * A song comes back without a Spin (D345, D347): song second `offset` plays at `at` at `rate`, fading in over `fadeSec`,
 * trimmed as when it landed. The previous song after Back, from its hook; an outgoing song back from its exit after a
 * cancelled Suspense, on its own clock. `fromMusic`: Hold music or a bed plays, and gives way to it.
 */
export interface ReplaySongEffect {
  type: 'replaySong';
  songId: number;
  hookId: string;
  at: number;
  offset: number;
  rate: number;
  trimDb: number;
  fadeSec: number;
  fromMusic: boolean;
}
/** A newly picked track of `mood` (F72): it comes in at `at`, while what plays gives way at once. */
export interface HoldMusicEffect {
  type: 'holdMusic';
  at: number;
  levelDb: number;
  fadeSec: number;
  mood: HoldMood;
  /** Another bed (Hold music of another mood, the Celebration's or the Interval's music) cross-fades to it. */
  switch: boolean;
  /** How fast what plays gives way; absent: over `fadeSec`. A fail song under a failed Check goes under its fanfare as
   * the revealed song does (FLOW.check.endFadeSec, F72). */
  outSec?: number;
  /** The track to start, the machine's pick (Env.holdPick, F77); absent: the runtime picks. */
  track?: string;
}
/** The song washes out (over `fadeSec`, from now) into a newly picked track of `mood`, which comes in at `at` (F72). */
export interface SongToHoldMusicEffect {
  type: 'songToHoldMusic';
  at: number;
  fadeSec: number;
  mood: HoldMood;
  /** How fast the pick comes up; absent: HOLD.handoverInSec. A fail song with its own fanfare comes in at once (F77). */
  inSec?: number;
  /** The track to start, the machine's pick (Env.holdPick, F77); absent: the runtime picks. */
  track?: string;
}
export interface RewindEffect {
  type: 'rewind';
  songId: number;
}
/** Back (a landing undone): `insertId`, the landing before it, comes back and the drum turns back onto it. `ids`: the
 * drum's cards with it back, in the round's drum order (D237), so it returns to its own place, not beside the pointer. */
export interface DrumBackEffect {
  type: 'drumBack';
  insertId: number | null;
  selectId: number | null;
  ids: number[];
}
export interface DrumResetEffect {
  type: 'drumReset';
  ids: number[];
  /** A card to show under the pointer (a restored Game's last landing), else any. */
  selectId?: number;
}
/** Keep this Game journal entry (append it to the local journal, in `seq` order). */
export interface JournalEffect {
  type: 'journal';
  entry: JournalEntry;
}
/** The Shuffle's sound (audio/synth/shuffle.ts) from `at`, its start (`quick`: without its show, only the drum's); null:
 * the Shuffle was dropped before its end. */
export interface ShuffleSoundEffect {
  type: 'shuffleSound';
  at: number | null;
  quick?: true;
}
export interface StopAllEffect {
  type: 'stopAll';
  fadeSec: number;
}
export interface SfxEffect {
  type: 'sfx';
  name: SoundName;
  at?: number;
  /** Its slider (D139): the presenters' pad, the win's or the fail's fanfares, the final-lap stinger. */
  volume: 'padFx' | 'check' | 'winFx' | 'failFx' | 'finalLap';
}
/** Render B's bars before `hookId` stretched to A's tempo, for a Blend (runtime BlendStore). */
export interface PrepareBlendEffect {
  type: 'prepareBlend';
  aSongId: number;
  aBpm: number;
  aHookId: string;
  bSongId: number;
  hookId: string;
  beatsPerBar: number;
  tight: boolean;
}
/** A heartbeat buildup or the resolved reveal. Only a correct non-standing step plays a hook.
 * A new effect cancels the last sound. Only prefetch the next song when it will actually play. */
export interface CheckRevealEffect {
  type: 'checkReveal';
  claimId: string;
  step: TimedStep;
  nextSongId: number | null;
}
/** The music under a Check (the song or Hold music) goes far down (`FLOW.check.duckDb`) or comes back up. */
export interface CheckDuckEffect {
  type: 'checkDuck';
  /** Release the incoming track only. The previous round deck is still sounding under the Check. */
  keepRoundDown?: boolean;
  on: boolean;
  /** Over this long; absent: FLOW.check.duckFadeSec. A track with its own fanfare starts on the cue at its level (F77). */
  fadeSec?: number;
  /** From this context time; absent: now. */
  at?: number;
}
/** Answer `getJournal` with a `journal.entries` event from the local journal (the runtime keeps the entries). */
export interface JournalRequestEffect {
  type: 'journalRequest';
  reqId: string;
  fromSeq: number;
}
/** Stop a Check's sounds now and bring the music back up. */
export interface CancelCheckEffect {
  type: 'cancelCheck';
  claimId: string;
  /** A verdict is replacing the old song. A discard or Back instead restores it. */
  keepRoundDown?: boolean;
}
/**
 * The Celebration's music from `at`: whatever plays (a ducked song, Hold music) gives way. 'winningSong' plays the
 * Winning song from its hook (`hookId`, the one it landed on, else its best) to its end, then Repeats it (Q7); 'victory'
 * is the 'celebration' mood. 'holdMusic' (the chiptune) is refused since D366.
 */
export interface CelebrationMusicEffect {
  type: 'celebrationMusic';
  choice: CelebrationMusic;
  songId: number | null;
  hookId: string | null;
  at: number;
  fadeSec: number;
  levelDb: number;
  /** The victory track to start, the machine's pick (Env.holdPick, F77); absent: the runtime picks. */
  track?: string;
  /**
   * The victory track comes back (restoreMusic: a cancelled Spin, a cancelled Suspense, Back; a show restarted in a
   * Celebration, or in a late Claim's Check over one) or the presenters switch an opened Celebration to it: from its
   * loop, past its intro, so a track with its own fanfare at its start (F77) never plays a second fanfare. Absent (the
   * Celebration's opening music): from its start.
   */
  skipIntro?: true;
}
/**
 * A music set (audio/interval.ts) at `levelDb`: the music playing (the victory track, Hold music, the Winning song's
 * loop, the intro) hands over to its first track on its own downbeat; from silence the track fades in.
 */
export interface IntervalMusicEffect {
  type: 'intervalMusic';
  set: MusicSet;
  at: number;
  fadeSec: number;
  levelDb: number;
  /** Which run of the set this is: the scene's start (epoch ms). The set started again in the same run (picked again in
   * its Break, put back after a silence, back to its Break from an intro) keeps the tracks it played there, which
   * `intervalBack` goes back to; another run starts with none. */
  run: number;
  /** Where another run starts in the Game's order of the set: one past the furthest track of it that came in this Game
   * (`Show.musicNext`), so no track plays again until all have (7 Dec 2026). */
  place: number;
  /** The doors (D366): the break playlist on the doors' slider. */
  doors?: true;
}
/** The playing set's level glides to `db` (Parlem in the Break ducks it under the voices and brings it back, F32). */
export interface SetLevelEffect {
  type: 'setLevel';
  set: MusicSet;
  db: number;
  seconds: number;
}
/** A set moves on to its next track on the playing track's next downbeat. */
export interface IntervalSkipEffect {
  type: 'intervalSkip';
  set: MusicSet;
}
/** A set goes back to the track it played before this one, on the playing track's next downbeat (`intervalSkip`'s mirror). */
export interface IntervalBackEffect {
  type: 'intervalBack';
  set: MusicSet;
}
/** The track of an intro (D129), the Welcome's or a round's, looping from `at` at `levelDb`; whatever plays gives way to
 * it, another intro's track on its downbeat. */
export interface IntroMusicEffect {
  type: 'introMusic';
  moment: IntroMoment;
  at: number;
  fadeSec: number;
  levelDb: number;
}
/** The Check's own Parlem (D363, D368): its sounds (the revealed song or heartbeat, the knocks) duck to `db`, or
 * come back (0). */
export interface CheckTalkEffect {
  type: 'checkTalk';
  db: number;
  seconds: number;
  /** From then on (audio clock); absent: now. */
  at?: number;
}
/** Parlem in a Celebration (D117): the Hold music bus (its victory track or loop) ducks to `db`, or comes back (0). */
export interface BedDuckEffect {
  type: 'bedDuck';
  db: number;
  seconds: number;
}
/** The throw song (D138): play from `offsetSec` at `at` (the break music fades out under it), stop there (it fades
 * back), or end for good. */
export interface ThrowSongEffect {
  type: 'throwSong';
  action: 'play' | 'stop' | 'end';
  at: number;
  offsetSec: number;
  /** `play`: how long it rises to full volume (its song's riseSec, F33); `stop`, `end`: how long it fades out. */
  fadeSec?: number;
  /** With `play`: the track (THROW.songs) and its loudness trim. */
  track?: { name: string; trimDb: number };
}
/** The scene's music stops for good from `at`, over `fadeSec`, with nothing after it: the songs, Hold music, the
 * Celebration's, the sets, the doors'. Not the throw song: the night's last Celebration's music under a storm that carries
 * on into the end screen (D644), whose end music waits for the storm. */
export interface MusicOffEffect {
  type: 'musicOff';
  at: number;
  fadeSec: number;
}
/** «Anunci»'s chime (5 Dec 2026): ring it from `at` (audio clock), `id` telling this ring's reports from another's, or
 * fade the one ringing out over `fadeSec` (Parlem's tap off, 7 Dec 2026; Panic at once). The runtime reports when it
 * starts and ends (Show.chimeStarted, Show.chimeEnded). */
export type ChimeEffect =
  | { type: 'chime'; action: 'ring'; id: number; at: number }
  | { type: 'chime'; action: 'stop'; at: number; fadeSec: number };
/** The drum roll held on the D-pad (D203): start it on `grid` (a beat at `t0`, `beatSec` apart), change its intensity,
 * or let it go: `land` with a hit at `at` (a beat), else it fades out from `at`. */
export interface PadHoldEffectMsg {
  type: 'padHold';
  action: 'start' | 'intensity' | 'release';
  effect: PadHoldEffect;
  at: number;
  intensity: number;
  grid?: { t0: number; beatSec: number };
  land?: boolean;
}
/** Pausa starts (D128): everything playing fades out and is saved where it is (the song deck, Hold music, the
 * Celebration's music, a set, the intro, the throw song, a Check's revealed song). Effects ring out (U113). */
export interface PausePlaybackEffect {
  type: 'pausePlayback';
  at: number;
  fadeSec: number;
}
/** Pausa ends: what it saved resumes from `at`, fading in (D135), the song from `song.offset`; `discard` drops it
 * instead (Next out of Pausa, Panic, the end of the Game). */
export interface ResumePlaybackEffect {
  type: 'resumePlayback';
  at: number;
  fadeSec: number;
  song: { songId: number; offset: number; rate: number } | null;
  discard: boolean;
  /** The level the saved music sets (and the doors' music) come back at: ducked when Parlem was on over them (F32, Q13). */
  setsLevelDb: number;
}
/** The Pausa set on its own player, in or out. */
export type PausaMusicEffect = {
  type: 'pausaMusic';
  set: BreakSet;
  at: number;
  fadeSec: number;
  levelDb: number;
} & (
  /** On: `place` is where it starts in the Game's order of Pausa's set (as IntervalMusicEffect's). */
  | { on: true; place: number; run: number }
  | { on: false }
);
/** Every volume slider (D139, percent; vocabulary.ts volumeDb), gliding to its new level. */
/** The sound test (D229): `kind` on a loop at its slider's level, or null to stop. `songIds`: songs whose snippets
 * stand in for the songs and the Check; `parlemDb`: the Parlem duck, for songsParlem. */
export interface SoundTestEffect {
  type: 'soundTest';
  kind: SoundTestKind | null;
  songIds: number[];
  parlemDb: number;
}
export interface VolumesEffect {
  type: 'volumes';
  volumes: Volumes;
  /** The sounds switched off (D237) are silent whatever their slider says. */
  autoSounds: AutoSounds;
}
/** Pausa's "Tornem de seguida" on the show page (only during a round, a Check or a Celebration, D135). */
export interface PauseOverlayEffect {
  type: 'pauseOverlay';
  on: boolean;
}
/** Something worth a line in the console (the machine itself never logs). */
export interface LogEffect {
  type: 'log';
  level: 'info' | 'warn';
  message: string;
}
/** `testReset` (a rehearsal test tool): reload the page with `fresh=1`, its other URL params kept: a new Game. */
export interface ReloadFreshEffect {
  type: 'reloadFresh';
}
/** What the runtime must do, as a discriminated union on `type`: `switch (effect.type)` narrows it. */
export type Effect =
  | SoundTestEffect
  | EmitEffect
  | RejectEffect
  | PrefetchEffect
  | PrepareHookEffect
  | StartTransitionEffect
  | LandedEffect
  | CancelTransitionEffect
  | DuckEffect
  | ReplaySongEffect
  | CueEffect
  | HoldMusicEffect
  | SongToHoldMusicEffect
  | RewindEffect
  | DrumBackEffect
  | DrumResetEffect
  | ShuffleSoundEffect
  | StopAllEffect
  | SfxEffect
  | PrepareBlendEffect
  | JournalEffect
  | JournalRequestEffect
  | StartSuspenseEffect
  | SuspenseBarEffect
  | SuspenseHoverEffect
  | CheckRevealEffect
  | CheckDuckEffect
  | CheckTalkEffect
  | CancelCheckEffect
  | CelebrationMusicEffect
  | IntervalMusicEffect
  | SetLevelEffect
  | IntervalSkipEffect
  | IntervalBackEffect
  | IntroMusicEffect
  | ThrowSongEffect
  | MusicOffEffect
  | ChimeEffect
  | PadHoldEffectMsg
  | BedDuckEffect
  | PausePlaybackEffect
  | ResumePlaybackEffect
  | PausaMusicEffect
  | VolumesEffect
  | PauseOverlayEffect
  | LogEffect
  | ReloadFreshEffect;
export type EffectType = Effect['type'];
/** One effect by type, for example `EffectOf<'startTransition'>`. */
export type EffectOf<T extends EffectType> = Extract<Effect, { type: T }>;

/** The Check on screen (D107): the presenters pace its reveals, and auto reveals in a row. Audio-clock times. */
/** An answer's sounds are scheduled this far ahead of their time, so no loop tick is late for them. */
const CHECK_ANSWER_LEAD_SEC = 0.035;

export interface CheckRun {
  buildup: TimedStep | null;
  /** When the last suspense gave its answer, by itself or by a press; null for none, and once a step back takes it off. */
  answeredAt: number | null;
  pendingCorrectAt: number | null;
  talkAt: number | null;
  info: CheckInfo;
  /** The songs it may reveal, in order. */
  songs: CheckSong[];
  /** The index of the last song it reveals (the last, or the first ✗), or null: none, the first press is the cue. */
  until: number | null;
  /** A step back turned auto off for this Check (D134); asking for auto again turns it back on. */
  autoOff: boolean;
  /** Auto waits for a press: nothing revealed yet, or a Review continued. */
  awaitPress: boolean;
  /** Auto's next reveal or cue, or null. */
  autoAt: number | null;
  /** When the last reveal's sound ends, or null. */
  soundEndAt: number | null;
  /** After its cue, when the next queued card's Check comes on screen by itself, or null. */
  nextAt: number | null;
  /** After the last card's fail cue with nothing valid: when the round goes back to the fail moment's Hold. */
  failAt: number | null;
  /** After a fail cue: when its fanfare ends, where the fail song comes in (F72: «after the fanfare»); the cue itself
   * when «Fanfàrria de fallada» is off. */
  fanfareEndAt: number | null;
  /** The last card's fail cue already picked the fail song that follows its fanfare (a fail song played under the
   * Check, F72; one with its own fanfare, F77): the round's Hold picks none. */
  failSongPicked: boolean;
  /** The last card's fail cue with nothing valid: the fail song it picked (F77: picked then, to decide the fanfare),
   * which the round's Hold starts; null when the runtime knows none. */
  failPick: HoldMusicPick | null;
  /** After the last card's pass cue: when its Celebration starts (its plaque shows meanwhile). */
  passAt: number | null;
  /** The last card's pass cue opened its Celebration (F9: the fanfare on «Celebrem!»; F77: or its victory track). */
  opening: CelebrationOpening | null;
}

/** Everything the machine needs from the outside world. Times: `now` audio-clock seconds, `nowMs` epoch ms. */
export interface Env {
  /** Ask the relay for a fresh pong when Auto approaches its deadline (live engine only). */
  tabletReady?: (clientId: string) => boolean;
  now: () => number;
  nowMs: () => number;
  toEpochMs: (ctxSec: number) => number;
  /** The song's analysis once it is decoded, else null. */
  analysis: (songId: number) => Analysis | null;
  isDecoded: (songId: number) => boolean;
  /** Secure in the runtime, seeded in tests: the Shuffle's seed, the Phase's seed, the planner's seeds. */
  random: () => number;
  /** Per hook id, the stems decoded around that hook (runtime StemStore). */
  stems?: (songId: number) => Record<string, { parts: StemName[] }> | null;
  /** The planner (tests may swap it). */
  plan?: typeof planTransition;
  /** B's render stretched to A's tempo for one hook, if it is ready (runtime BlendStore). */
  blend?: (aSongId: number, hookId: string) => BlendSource | null;
  /** A Trio's landing song on `hook`, and a song beside it (runtime TrioStore): null until it can play. */
  trioLanding?: (songId: number, hook: Hook) => TrioSong | null;
  trioBeside?: (songId: number) => TrioSong | null;
  /** The song's approved Signatures that are decoded (runtime SignatureStore). */
  signatures?: (songId: number) => readonly SignatureSource[];
  /** Where the decoded song's audio dies (song seconds, plan/repeat.ts audibleEndSec, measured once per buffer): its
   * trailing silence and the quiet end of its fade-out come after; its Repeat is cut there. Null or absent: the file's end. */
  audibleEndSec?: (songId: number) => number | null;
  /** Where the decoded song's first sound is (song seconds, plan/repeat.ts firstSoundSec, measured once per buffer): its
   * Repeat starts again there. Null or absent: the file's start. */
  soundStartSec?: (songId: number) => number | null;
  /** A short sound's length in seconds once loaded (the graph's samples: the stingers load at boot); null or absent
   * when not known. What follows the fail fanfare waits for its end (F72). */
  soundSec?: (name: SoundName) => number | null;
  /** The Hold music track the runtime would start now for `mood` (audio/holdmusic.ts pick), and whether it plays after
   * the app's fanfare (F77); null or absent: none known, so the fanfare plays and the runtime picks. */
  /** The grid of a Check's revealed song as it plays now; null while only its snippet has been decoded. */
  checkBeat?: (now: number) => BeatGrid | null;
  /** The grid of a Celebration's or an intro's music that has really started, including any loop or resumed position. */
  loopBeat?: (kind: LoopKind, now: number) => { grid: BeatGrid; source: BeatSource } | null;
  holdPick?: (mood: FanfareMood) => HoldMusicPick | null;
}

export interface SongInfo {
  id: number;
  title: string;
  artist: string;
  /**
   * Its pools (D178, D268): a round on a side of any of them may draw it, so one song can be in several. Absent or
   * empty: DEFAULT_POOL only.
   */
  pools?: readonly string[];
  /** Its tempo and beats a bar, from the index: which songs can stand beside it in a Trio (plan/trio.ts). */
  bpm?: number;
  beatsPerBar?: number;
  /** Its hooks and what each is, from the index: the round's are planned over the whole Queue, decoded or not
   * (plan/round-hooks.ts). Without any that somebody listened to, a song's slots take turns (plan/hooks.ts). */
  hooks?: IndexSong['hooks'];
  durationSec?: number;
  audibleEndSec?: number;
}

/** Audio-clock time of the pending automatic Next. */
export interface Timers {
  autoAt: number | null;
}

/**
 * The round's Phase plan from the cards in play (game/phase.ts). `kind` is what the round is climbing
 * towards: the Line, then (once a Line is confirmed) the Bingo.
 */
export interface PhaseModel {
  kind: ClimbTarget;
  start: number;
  seed: number;
  valid: Card[];
  plan: PhaseStep[] | null;
}

export interface ShowOptions {
  env: Env;
  songs: SongInfo[];
  cards?: readonly PrintedCard[];
  /** card-types.json: each type's sides and the pool each plays (D178). Without it, every type has one side on pool 1. */
  cardTypes?: readonly CardTypeSides[];
  /** A new Game's cards in play (tests, `?cards=`), journaled as its first `cards.set`. Ignored with `restore`: a resumed
   * Game's cards are its journal's (D341). */
  cardsInPlay?: string;
  /** A fixed Queue (tests, `?queue=`): it bypasses the tie-free Shuffle (seed 0, attempts 0). */
  fixedQueue?: number[] | null;
  settings?: Partial<GameSettings>;
  /** The Game's id for its journal; a new one is drawn when missing. Ignored with `restore`. */
  gameId?: string;
  /**
   * Resume a Game from its journal (`replayJournal`): the round, its Queue and position, the landings,
   * the confirmed Line, cards in play and settings, the scene, the round's Claims and the Game's Winners.
   * Live playback starts fresh (a Check in progress is queued again): nothing plays until unlocked, and a
   * song only with Next.
   */
  restore?: GameRecord | null;
  /** The journal `restore` was replayed from: the night's forecast learns tonight's times from it again (plan/night.ts). */
  restoreJournal?: readonly JournalEntry[] | null;
}

/** An event as the machine builds it, before `makeEvent` stamps the version. */
type EventBody<T extends ShowEventType> = Extract<ShowEventBody, { type: T }>;
type SetGameField = keyof CommandFields['setGame'];

/** The settings `setGame` may change: exactly the fields of the protocol's command. */
const SET_GAME_FIELDS = Object.keys(COMMANDS.setGame) as SetGameField[]; // Object.keys only knows string[]

const round2 = (x: number) => Math.round(x * 100) / 100;
/** The Break an intro came out of, as the journal's record has it (F56). */
const introBreakOf = ({ sinceMs, endMs, endByAuto }: { sinceMs: number; endMs: number | null; endByAuto?: boolean }): IntroBreak => ({ sinceMs, ...(endMs != null ? { endMs, ...(endByAuto ? { endByAuto: true as const } : {}) } : {}) });
/** A throw song's track, as its buttons show it (ThrowTrackInfo). */
const throwTrackInfo = (song: ThrowSong): ThrowTrackInfo => {
  const t = THROW.songs[song];
  return { title: t.title, artist: t.artist, startSec: t.hookSec, dropSec: t.dropSec, durationSec: t.durationSec, cover: t.cover };
};
/** The Celebration a set of valid Claims makes: the round's end (a Bingo, the last card standing) over a Line. */
const roundWin = (kinds: readonly WinKind[]): WinKind => (kinds.includes('standing') ? 'standing' : kinds.includes('bingo') ? 'bingo' : 'line');
/** A Celebration's music when the presenters picked none: a Line loops its Winning song, a Bingo plays the victory track. */
const defaultCelebrationMusic = (kind: WinKind): CelebrationMusic => (kind === 'line' ? 'winningSong' : 'victory');
/** The Shuffle's Tie rule for a round: one last card standing in the Desgraciat round, else no shared first win. */
const tieRule = (kind: RoundKind): TieRule => (kind === 'desgraciat' ? 'none' : 'firstWins');
/** What a round's Phase climbs towards from its first song: the Line, or the Desgraciat round's last card standing. */
const firstClimb = (kind: RoundKind): ClimbTarget => (kind === 'desgraciat' ? 'standing' : 'line');
const PHASE_RANK: Record<PhaseName, number> = { early: 0, mid: 1, late: 2, final: 3 };
/** Salts for the delay of a Heat sample drawn away from a landing (heatChanged), so it differs from the landing's. */
const HEAT_DELAY_SALT = Object.freeze({ cards: 0x43415244, round: 0x524f554e });
/** A Claim with a verdict, or set aside: nothing more happens to it. */
const settled = (c: ClaimInfo) => c.status === 'valid' || c.status === 'invalid' || c.status === 'discarded';
const copyClaim = (c: ClaimInfo): ClaimInfo => ({ ...c, warnings: [...c.warnings], markedCard: c.markedCard.map((s) => ({ ...s })) });

/** Who a command without the relay's `from` came from: the show page itself (never in the relay's client list). */
const OWN_PAGE = 'local';

/** Where a test jump lands (`testJump`, rehearsal test runs only): round `number`'s intro, or that round in play. */
export interface TestJumpTarget {
  /** When it lands (audio clock): once the runtime has let go of what played (TEST_JUMP.settleSec). */
  at: number;
  number: number;
  kind: RoundKind;
  cardType: string;
  side: number;
  pool: string;
  /** In play: its fresh Shuffle and the Queue index of the last counted song (−1: none yet). Null: the intro. */
  play: { drawn: TieFreeShuffle; position: number; lineFrom: number | null; phaseSeed?: number } | null;
}
/** What still goes through while a test jump settles: what only reads, a console letting go of a button, and the test
 * tools themselves (another jump replaces it). */
const DURING_JUMP: ReadonlySet<string> = new Set(['getState', 'getJournal', 'getUpcoming', 'twoLevelHold', 'padOpen', 'testReset', 'testJump', 'testPreview']);

/** Copy one field when the source sets it. The call compiles only if the source's field fits the target's. */
/** A Game id from the clock (no random draw, so seeded shows stay as they were), e.g. `g-2026-11-24-mhv2k1x0`. */
function newGameId(env: Env): string {
  const nowMs = env.nowMs();
  return `g-${new Date(nowMs).toISOString().slice(0, 10)}-${Math.round(nowMs).toString(36)}`;
}

function assignDefined<T, K extends keyof T>(target: T, source: Partial<Pick<T, K>>, key: K) {
  const value = source[key];
  if (value !== undefined) target[key] = value;
}

/** The coming Spin's preview (F17): how far ahead a press now's landings are worked out, and how finely. */
const COMING_SPIN = Object.freeze({ aheadSec: 240, stepSec: 0.25, edgeSec: 0.005 });
const sameT = (a: number | null | undefined, b: number | null | undefined) => a != null && b != null && Math.abs(a - b) < 1e-3;
/** Where a press at `t` lands, by the landings worked out ahead (the last that starts by `t`). */
const landsAt = (lands: readonly { from: number; T: number }[], t: number): number | null =>
  lands.findLast((l) => l.from <= t + 1e-9)?.T ?? lands[0]?.T ?? null;
function sameComing(a: Show['comingSpin'], b: Show['comingSpin']): boolean {
  if (!a || !b) return a === b;
  return a.pressAt === b.pressAt && a.lands.length === b.lands.length && a.lands.every((l, k) => sameT(l.T, b.lands[k].T) && Math.abs(l.from - b.lands[k].from) < 1e-3);
}

/**
 * A press now's landings from `now` to `until` (F17), from the plan's landing for a press at each time (`landAt`):
 * sampled every COMING_SPIN.stepSec, each change of landing found to COMING_SPIN.edgeSec. It stops where no plan fits.
 */
export function comingLands(now: number, until: number, T: number, landAt: (t: number) => number | null): { from: number; T: number }[] {
  const lands = [{ from: now, T }];
  let at = now;
  let last = T;
  for (let t = now + COMING_SPIN.stepSec; t <= until; t += COMING_SPIN.stepSec) {
    const next = landAt(t);
    if (next == null) break;
    if (!sameT(next, last)) {
      let lo = at;
      let hi = t;
      while (hi - lo > COMING_SPIN.edgeSec) {
        const mid = (lo + hi) / 2;
        if (sameT(landAt(mid), last)) lo = mid;
        else hi = mid;
      }
      const edge = landAt(hi) ?? next;
      lands.push({ from: hi, T: edge });
      if (!sameT(edge, next)) lands.push({ from: t, T: next });
      last = next;
    }
    at = t;
  }
  return lands;
}

export class Show {
  readonly env: Env;
  /** Every printed card (cards.json); only the ones in play, of the round's type, count, on the round's side. */
  readonly allCards: readonly PrintedCard[];
  /** card-types.json's sides (D178). */
  readonly cardTypes: readonly CardTypeSides[];
  /** The edition's Game plan (setPlan), or null: only the Schedule and the Interval's countdown read it. */
  plan: GamePlan | null = null;
  liveCards?: LiveCards;
  private freshGame: boolean;
  private manualField: boolean;
  private readonly printedTypes: ReadonlyMap<number, string>;
  cardsAtShuffle?: string;
  rehearsal = false;
  cardsInPlayText = '';
  cardsInPlay: number[] = [];
  /** The last `addCardsInPlay` taken (D234): the state's `cards.lastAdd`. Not journaled. */
  cardsLastAdd: { reqId: string; added: string; alreadyIn: string } | null = null;
  /** The last `removeCardsInPlay` taken: the state's `cards.lastRemove`. Not journaled. */
  cardsLastRemove: { reqId: string; removed: string; notIn: string; excluded?: string } | null = null;
  /** Out of play (F73), the cards in play valid for the round after, by what they were counted for. */
  comingValid: { key: string; count: number } | null = null;
  /** validCountOf's answers, by cards in play, card type and side. */
  cardsFor = new Map<string, number>();
  phaseModel: PhaseModel = { kind: 'line', start: 0, seed: 0, valid: [], plan: null };
  /** The round's songs from its Queue and cards in play (its first Bingo or last card standing), or null. */
  expectedSongs: number | null = null;
  /**
   * Seconds the round's target end moved after it was journaled, because its expected songs changed (cards in play
   * set mid-round). Not journaled: the Drift adds it, so a different count never reads as time lost.
   */
  targetShiftSec = 0;
  readonly catalog: Map<number, SongInfo>;
  fixedQueue: number[] | null;
  status: ShowStatus = 'locked';
  unlocked = false;
  game: GameSettings;
  round: RoundInfo & { cardType: string; side: number; pool: string } = {
    number: 1, kind: 'normal', cardType: defaultCardType('normal'), side: DEFAULT_SIDE, pool: DEFAULT_POOL, startedAtMs: 0, targetEndMs: 0, lineConfirmed: false,
  };
  queue: number[] = [];
  position = -1;
  current: PlayingSong | null = null;
  transition: Transition | null = null;
  pending: PendingNext | null = null;
  /** Back is waiting for this previous song to be decoded, to play it again (D345). */
  replayWanted: number | null = null;
  /** setPause is under way (its cancels run first). */
  pausing = false;
  /** This page resumed a round from the journal (a restarted show page): it unlocks into Pausa (D366). */
  restoredMidRound = false;
  /** Panic's silence: the safety net leaves it alone until a Spin, a Suspense or a scene's music starts. */
  silenceAsked = false;
  hold: HoldState | null = null;
  /** Private to this engine. A pad closing before its Hold arrives cannot release a different one. */
  private padHoldOwner: { hold: HoldState; reqId: string; from?: string; restoreStay: boolean } | null = null;
  holdMusic = false;
  /** The playing song's Repeat, or null. */
  loop: LoopState | null = null;
  /** The pulse last published (`state.beat`, plan/beat.ts): it changes only when the grid heard changes materially.
   * Not journaled: a resumed Game works it out again. */
  beat: BeatPublication = NO_BEAT;
  /** The rounds whose prizes were revealed, and how (the journal's `prizes.revealed`). */
  prizesRevealed: { round: number; by: 'presenters' | 'intro' }[] = [];
  timers: Timers = { autoAt: null };
  /** Start of the current countdown, independent of the historical landing time. */
  autoFrom: number | null = null;
  /** This round's landings as the planner remembers them (its rotation memory); the state shows their HistoryEntry part. */
  history: (HistoryEntry & PlanMemory)[] = [];
  landings: Landing[] = [];
  nudge = 1;
  /** Auto's second gear on the late and final Phases' songs (plan/night.ts lateFactor); 1: none. */
  late = 1;
  /** The round a Pace picked by hand is for (`handPaceFor`); null: the one in play, or out of play the next. */
  handPaceRound: number | null = null;
  /** Tonight's times, learned from the journal (plan/night.ts): the night's forecast. */
  readonly night = new NightLearner();
  /** Counts setPlan calls: the learned values' cache follows the plan's Breaks. */
  planVersion = 0;
  /** «Auto»'s steer towards the night's target (plan/night.ts: 0 none, 1 as fast as its levers go, −1 as slow). Not
   * journaled: a resumed show works it out again, from 0, as the forecast stands. */
  steer = 0;
  /** The slot the engine aimed the next landing at (pace.ts slotSec), journaled with it (`song.landed`'s slotSec). */
  aimedSlotSec: number | null = null;
  /** The Break whose countdown Auto chose (the round it follows), for the activity log's `schedule.steered`. */
  steeredBreak: { round: number; sec: number; plannedSec: number } | null = null;
  /** No steer has been worked out with a target yet (a new page, or a restarted one: the steer isn't journaled). */
  steerFresh = true;
  /** The phones' timetable in the last state sent, and when to check it again (audio clock): Show.publicMoved. */
  publicSent: NightSchedule['public'] | null = null;
  publicCheckAt = 0;
  seq = 0;
  private controlKey = '';
  private controlRevision = 0;
  transitionCount = 0;
  /** Climbs ('line', 'bingo') whose "final lap" stinger already played this round. */
  readonly stingerClimbs = new Set<ClimbTarget>();
  /** The Celebration music picked during a Check, for the Celebration that may follow (null: the default). */
  celebrationChoice: CelebrationMusic | null = null;
  /** A Suspense held open (status 'transition', no `transition` until it is released). */
  suspense: SuspenseState | null = null;
  /** The next song's hook, chosen early so its Blend render can be prepared. */
  nextHook: { songId: number; hook: Hook } | null = null;
  /** Each song's hooks as the round's plan sees them; empty when nobody listened to the repertoire's (D643's turns). */
  readonly hookCatalog = new Map<number, PlannedHook[]>();
  /** The plan of the round's hooks and what it was made from (roundHooks). PRIVATE: it knows which songs complete a card. */
  hookPlan: { key: string; model: PhaseStep[] | null; before: LandedHook[]; hooks: ReadonlyMap<number, string> } | null = null;
  /**
   * The next transition's seed (its plan's draws: the recipe, the hook's moves, the drum's Spin), drawn once and kept
   * until a Spin starts with it, so the plan the state shows before the press (`comingSpin`) is the one the press then
   * plays (F17).
   */
  spinSeed: number | null = null;
  /**
   * The coming Spin, planned as the press will plan it (F17): at auto-advance's press (`pressAt`), else a press now,
   * whose landing moves on as the playing song's phrase boundaries leave its reach: `lands`, where a press from each
   * `from` on lands (`T`), worked out ahead so the state needs sending again only when they stop being right.
   */
  comingSpin: { pressAt: number | null; lands: { from: number; T: number }[] } | null = null;
  /** The songs counted in this Game's earlier rounds (GameRecord.playedBefore, D174); `played` looks them up. */
  playedBefore: number[] = [];
  played = new Set<number>();
  /** The hooks songs landed on in this Game's earlier rounds (GameRecord.hooksBefore, D643), oldest landing first. */
  hooksBefore: LandedHook[] = [];
  blendRequested = '';
  /** The Game this show belongs to, and the last journal entry's number. */
  gameId: string;
  journalSeq = 0;
  /** The journal has a round (`round.started`, `round.resumed`): none before the night's first Shuffle. */
  roundInJournal = false;
  /** The journal has the settings (a round's entry, `settings.changed`): until then its record has none. */
  settingsInJournal = false;
  /** How this round's Queue was drawn (journaled for debugging). */
  shuffleSeed = 0;
  shuffleAttempts = 0;
  // ---- the show flow ----
  /** A fresh Game is `before` (the doors): no Queue and no song until a round is introduced and shuffled. */
  scene: ShowScene = 'before';
  /** The journal time of the last scene change (0: none yet). */
  sceneSinceMs = 0;
  /** Each music set's order, as far as it has got this Game (the journal's `music.track`, GameRecord.musicNext). Doors, breaks
   * and closing use one cursor. Older journals' separate ordered closing entries do not advance the shuffle. */
  musicNext: Partial<Record<MusicSet, number>> = {};
  /** Pausa, and when it started (audio clock). */
  pause: { sinceMs: number; since: number; music: BreakSet | 'silent' } | null = null;
  /** The Pausa set's track playing, while Pausa is on. */
  pausaNow: IntervalTrackInfo | null = null;
  /** A throw song (D138, D151): which, where it plays from, since `startedAt` (audio clock) while playing. */
  throwSong: { song: ThrowSong; playing: boolean; offsetSec: number; startedAt: number; sinceMs: number } | null = null;
  /** The end screen's music waits for the storm carried on from the last round's Celebration (D644): it starts when the
   * storm ends or is stopped. */
  endMusicDue = false;
  /** «Anunci»'s chime while it rings (Parlem turned on with `announce` on): since when (audio clock and epoch ms), its
   * length once the runtime knows it, and when it ends by itself at the latest. `id` tells one ring's reports from
   * another's. */
  chime: { id: number; since: number; sinceMs: number; endsBy: number; durationMs: number | null } | null = null;
  /** Parlem's chime switch, «Anunci» (`setAnnounce`, the state's `announce`; 5 Dec 2026): on, turning Parlem on rings
   * the chime. Its scene's default (announceDefault) whenever the scene crosses between a round and not, and at every
   * round's intro (setScene); the doors' (on) for a fresh Game. Not journaled. */
  announce = announceDefault('before');
  /** The last ring's id. */
  chimeRings = 0;
  /** The effect held on the D-pad (D203), while held. */
  padHeld: { effect: PadHoldEffect; since: number; sinceMs: number; intensity: number; grid: { t0: number; beatSec: number } } | null = null;
  /** The public Shuffle's animation (audio-clock seconds), while it runs. */
  shuffle: { round: number; startAt: number; endAt: number } | null = null;
  /** The round being introduced, and the Break it came out of (F56): Enrere at the intro goes back to it as it was, its
   * start, the end the presenters set (F31) and its music set (D228). */
  intro: (Omit<IntroInfo, 'afterBreak'> & { cardType: string; side: number; fromBreak: { sinceMs: number; endMs: number | null; endByAuto?: boolean; set: MusicSet } | null }) | null = null;
  /** This round's Claims, oldest first. */
  claims: ClaimInfo[] = [];
  /** Claims made in the whole Game (claim ids count on from it). */
  claimCount = 0;
  /** The Check on screen, paced by the presenters. */
  check: CheckRun | null = null;
  /** A Claim under review whose Check left the screen for another card's, or a Check a reloaded page left mid-way (1.6):
   * its marks, so it comes back where it was (D121). */
  reviewMarks = new Map<string, { revealed: CheckStep[]; autoOff: boolean }>();
  /** The marks each Claim's Check has as last journaled (`claim.revealed`), by claim id; none at 0. */
  journaledReveals = new Map<string, number>();
  /** `checkAuto`: reveal in a row (the Wii's A held, or «Destapa» held on the tablet, D368). */
  checkAutoOn = false;
  /** The Check's own Parlem (D363, D368; the state's `checkParlem`): its sounds ducked under the voices. Not journaled. */
  checkParlem = false;
  /** A Check in a Pausa that may have saved nothing: a page restarted mid-Check (D366), or a claim in a resumed round's
   * Pausa. As that Pausa ends, the last landed song comes back, under the Check's duck, with no `musicAlert` (D371). */
  replayDue = false;
  /** The Desgraciat's finale (D161, D166–D172): its finalists in order; `byHand`, a removal left one standing. */
  finale: { cardIds: number[]; byHand: boolean } | null = null;
  /** The presenters gave the finale's cue (the Celebration is on). */
  finaleCued = false;
  /** Every card of the claim had its cue, an earlier one passed: the press that starts the shared Celebration. */
  celebrationNext: { claimId: string; step: number } | null = null;
  /** The Claims of the Check in progress, and the Celebration it interrupted (it comes back if none is valid). */
  batch: { claimIds: string[]; celebration: CelebrationInfo | null } | null = null;
  /** Start the next queued Claim's Check as soon as nothing is in the way. */
  autoCheck = false;
  celebration: CelebrationInfo | null = null;
  /** The hook the Winning song landed on, for its Celebration loop. */
  winningHook: string | null = null;
  /** The Winning song of the Celebration just left (its music plays on into the next Spin). */
  lastWinningSongId: number | null = null;
  /** The victory track the Celebration's music started (the runtime says which once it is heard, holdTrack): the state
   * names it (F23), on the plaque already when «Celebrem!» started it, and in a late Claim's Check over it (F77,
   * `check.music`). */
  victoryTrack: HoldTrackInfo | null = null;
  /** That victory track by name, as the machine picked it (Env.holdPick; null when the runtime picked): a cancelled
   * Spin built out of it brings the same one back (restoreMusic). */
  victoryTrackName: string | null = null;
  /** The fail song Hold music plays (the runtime says which once it is heard, holdTrack): the state names it in the
   * round's Hold (`holdMusicTrack`) and with a Check (`check.music`), F77. Null until then, and for a file with no title. */
  failTrack: HoldTrackInfo | null = null;
  /** The intro whose music plays or played last, and its track as the state names it (`introTrack`) once the room hears it. */
  introMoment: IntroMoment | null = null;
  introTrack: HoldTrackInfo | null = null;
  interval: IntervalInfo | null = null;
  /** Parlem is on over the scene's own music (F32, Q13): at the doors, in the Break, on the end screen. Each of those
   * scenes starts without it (setScene), and so does each Break. */
  sceneTalk = false;
  /** When this Break ends, as the presenters set it (F31, `intervalEnd`); null: the plan's guide. Each Break starts
   * without it. */
  breakEndMs: number | null = null;
  /** That end is «Auto»'s, chosen as the Break started (steering the night), not the presenters' (`interval.steered`). */
  breakEndAuto = false;
  /** The Interval playlist's track playing (the runtime reports it on each handover), while its music plays. */
  intervalNow: IntervalTrackInfo | null = null;
  winners: WinnerInfo[] = [];
  winnerBook?: WinnerBook;
  /** Scene music playing instead of a song or Hold music. */
  bed: Bed | null = null;
  /** With `bed` 'interval': which set plays. */
  bedSet: MusicSet = 'breaks';
  /** The round's drum order (D237, drumOrder): public, drawn on its own at each round start or resume. */
  drumSeed = 0;
  /** The sound test playing (D229), else null. */
  soundTest: { kind: SoundTestKind; sinceMs: number } | null = null;
  /** A two-level button held on a console (D234), the state's `twoLevelHeld`; `until`: when it clears by itself (audio
   * clock). Not journaled. */
  twoLevelHeld: { button: TwoLevelButton; clientId: string; sinceMs: number; until: number } | null = null;
  // The headless Mac hosts the Wii Remote. HOME goes to the presenter who last drove the round.
  private tablets: readonly string[] = [];
  private presenter: string | null = null;
  // The Wii HOME destination can fall back to the laptop. For Auto we need to remember
  // which remote actually ran the round, even when it disappears from the relay.
  private remoteTablets: readonly string[] = [];
  private activeTablet: string | null = null;
  private tabletChosenByAction = false;
  private silentTablet: string | null = null;
  private waitingForTablet: 'line' | 'bingo' | null = null;
  private resumeAfterTablet: number | null = null;
  /** A console's open pad (Q33, the state's `padOpen`); `until`: when it clears unless its console says it again (audio
   * clock). Not journaled. */
  padOpen: { pad: ConsolePad; clientId: string; ready: boolean; presses: number; sinceMs: number; until: number } | null = null;
  /** The safety net's alert for the consoles (D366, `musicAlert`): until the next landing or scene. Not journaled. */
  musicAlert: { kind: 'silence' | 'loadFailed'; sinceMs: number; song: SongRef | null } | null = null;
  /** The runtime's report of a stalled audio clock (D284, `audioStalled`), else null. Not journaled. */
  audioStall: { sinceMs: number } | null = null;
  /** A test jump settling (`testJump`): Panic stopped what played, and it lands at its `at`. Never set on the night. */
  jump: TestJumpTarget | null = null;
  private previews = new Map<string, {
    number: number; kind: RoundKind; side: number; cardType: string; pool: string;
    cards: string; drawn: TieFreeShuffle; phaseSeed: number;
  }>();
  /** When the phones' next Heat sample goes out (`heat.sample`, audio clock): drawn at the last landing, or at a change of
   * the Heat away from one (heatChanged). It sends the Heat as it is then. */
  heatSample: { at: number } | null = null;
  holdMusicMood: HoldMood = 'error';
  /** The volume sliders (D139). `volumesSet`: this Game set them (a slider, or the plan's while it had none). */
  volumes: Volumes = { ...VOLUME_DEFAULTS };
  volumesSet = false;
  /** The volumes as last journaled (null: none yet): the record shows them, so it always equals the journal's replay. */
  journaledVolumes: JournalSettings['volumes'] | null = null;
  /** A slider moved: journal the volumes once they have been still for `FLOW.volumesJournalSec`. */
  volumesMovedAt: number | null = null;
  out: Effect[] = [];

  constructor({ env, songs, cards = [], cardTypes = [], cardsInPlay = '', fixedQueue = null, settings = {}, gameId, restore = null, restoreJournal = null }: ShowOptions) {
    this.env = env;
    if (restore) for (const entry of restoreJournal ?? []) this.night.observe(entry);
    this.allCards = cards;
    this.freshGame = !restore;
    this.manualField = Boolean(cardsInPlay);
    this.printedTypes = new Map(cards.map((card) => [card.id, card.type]));
    this.liveCards = restore?.liveCards;
    this.cardsAtShuffle = restore?.round?.cardsAtShuffle;
    this.cardTypes = cardTypes;
    this.gameId = restore?.gameId || gameId || newGameId(env);
    this.catalog = new Map(songs.map((s) => [s.id, s]));
    if (songs.some((s) => s.hooks && isNoted({ hooks: s.hooks }))) {
      for (const s of songs) this.hookCatalog.set(s.id, plannedHooks({ ...s, hooks: s.hooks ?? [] }));
    }
    this.fixedQueue = fixedQueue;
    this.game = {
      pace: PACE.defaultSec,
      paceLocked: false,
      autoAdvance: true,
      remoteShake: true,
      announceWins: true,
      phoneMotion: 'free',
      safetyNet: true,
      nextRecipe: null,
      ...settings,
      autoSounds: autoSoundsOf(settings),
    };
    this.takeVolumes(this.game);
    if (AUTO_SOUNDS.some((k) => !this.game.autoSounds[k])) this.pushVolumes();
    if (restore?.musicNext) this.musicNext = { ...restore.musicNext };
    // Its effects wait for the runtime's first flush().
    if (restore?.round) {
      this.restore(restore, restore.round);
      return;
    }
    if (restore) {
      this.journalSeq = restore.seq; // a journal without a round yet: keep numbering it
      this.setPlayed(restore.playedBefore ?? [], restore.hooksBefore ?? []);
    }
    if (restore?.settings) {
      this.takeSettings(restore.settings);
    }
    // The cards in play are the Game's (D341): a resumed Game's are its journal's, a new Game's the ones it was given.
    const ranges = restore ? restore.cardsInPlay : cardsInPlay;
    try {
      this.setCards(ranges);
      if (ranges && !restore) this.journal({ kind: 'cards.set', ranges });
    } catch {}
    // No Queue yet: a round's Queue is drawn at its public Shuffle (`newRound`), never before (R1-Q1), so nothing knows
    // round 1's order at the doors. A Game resumed before its first Shuffle comes back to its scene (the doors, or round
    // 1's intro).
    if (restore) this.restoreFlow(restore);
  }

  // ------------------------------------------------------------------------------------- public API
  /** A new action target invalidates taps in flight. A clock refresh, volume change or a press's own
   * two-level lock must not. The landing count distinguishes replaying the same song after Back. */
  private controlsRevision(): number {
    const check = this.check?.info;
    const key = JSON.stringify([this.gameId, this.round.startedAtMs, this.scene, this.intro?.sinceMs, this.intro?.welcome,
      this.position, this.landings.length, this.pause?.sinceMs, this.transition?.id,
      check?.claimId, check?.startAtMs, check?.reviewing, check?.cue, this.celebrationNext?.claimId]);
    if (key !== this.controlKey) {
      this.controlKey = key;
      this.controlRevision = Math.max(this.controlRevision + 1, Math.floor(this.env.nowMs()));
    }
    return this.controlRevision;
  }

  command(message: unknown): Effect[] {
    const check = checkCommand(message);
    if (!check.ok) {
      this.reject(check.reqId, check.cmd, 'invalid', check.error);
      return this.flush();
    }
    const c = check.command;
    const reqId = c.reqId;
    const cmd: string = c.cmd;
    if (c.cmd === 'hold' && c.ifPadHold !== undefined) {
      const owner = this.padHoldOwner;
      if (!owner || owner.hold !== this.hold || owner.reqId !== c.ifPadHold || owner.from !== c.from ||
          (owner.restoreStay ? !(c.on && c.duck === false) : c.on !== false)) return this.flush();
    }
    // A socket may deliver a buffered tap after losing its connection. Check before any handoff or action.
    if (c.press) {
      const age = this.env.nowMs() - c.press.atMs;
      // A heartbeat and the reveal or cue after it share a step number. The same grace period
      // as checkNext applies at press time too, even when the frame arrives after the grace.
      const answered = this.check?.answeredAt;
      const meantForHeartbeat = c.cmd === 'checkNext' && answered != null &&
        c.press.atMs < this.env.toEpochMs(answered + FLOW.check.suspense.latePressSec);
      // A newer Hold wins over a travelling Next. Compare elapsed time, not the audio output
      // timestamp (it includes speaker latency). Other paired hold/release actions keep their order.
      const beforeHold = c.cmd === 'next' && this.hold && age > Math.ceil((this.env.now() - this.hold.since) * 1000);
      if (age < -50 || age > TABLET_PRESS_MS || c.press.revision !== this.controlsRevision() || meantForHeartbeat || beforeHold) {
        this.reject(reqId, c.cmd, 'stalePress');
        this.emitState();
        return this.flush();
      }
    }
    // A locked page (no "Start show" click yet) still answers, and may be resumed by hand before the click (or, in a
    // test run, reset to a new Game).
    if (this.status === 'locked' && c.cmd !== 'unlock' && c.cmd !== 'getState' && c.cmd !== 'getJournal' && c.cmd !== 'resumeAt' && c.cmd !== 'testReset') {
      this.reject(reqId, c.cmd, 'locked');
      return this.flush();
    }
    // A test jump settling (rehearsal test runs only): the show waits for it to land.
    if (this.jump && !DURING_JUMP.has(c.cmd)) {
      this.reject(reqId, c.cmd, 'busy', 'a test jump is landing');
      return this.flush();
    }
    if (!sceneAllows(c.cmd, this.sceneContext())) {
      this.reject(reqId, c.cmd, 'wrongScene', this.pause ? `paused (scene ${this.scene})` : `scene ${this.scene}`);
      return this.flush();
    }
    // D234's lock, enforced: while a console holds a two-level button, only that sender's Aguanta, Parlem (and its chime
    // switch, «Anunci»), Suspens and Pausa act. Each console locks itself from its last snapshot, so two presses within
    // the network latency could both act; the first `twoLevelHold on` wins here. Consoles sharing a clientId are one sender.
    // Only the held button's commands: the other two-level button works as usual (screens.md).
    const held = this.twoLevelHeld;
    if (held && this.twoLevelButtonOf(c) === held.button && (c.from ?? OWN_PAGE) !== held.clientId) {
      this.reject(reqId, c.cmd, 'busy', `held by ${held.clientId}`);
      return this.flush();
    }
    // Ignore background requests, including a second console reconnecting to watch.
    if (c.from && this.tablets.includes(c.from) && ['roundIntro', 'newRound', 'next', 'hold', 'pause', 'claim', 'padOpen', 'toggleClaimPad'].includes(c.cmd)) {
      this.presenter = c.from;
    }
    switch (c.cmd) {
      case 'unlock':
        this.unlocked = true;
        if (this.status === 'locked') {
          this.status = 'idle';
          this.resumeSceneMusic(); // a resumed Game in its Celebration or Interval gets its music back
        }
        break;
      case 'next':
        // A Suspense lands when B is let go (D133), or `suspense {on: false}`. Aguanta only stops the auto-advance (F41):
        // Next ends it and starts the Spin, as it ends Parlem (D142). The remote's A while B is held never sends Next:
        // it enters the Suspense (D144, D147). During Pausa the tablet's Next plays the transition into the next song (D128).
        // A pad open on a console holds the round until it closes (Q33): Next is refused from every console meanwhile.
        if (this.padOpen) this.reject(reqId, c.cmd, 'padOpen', `the ${this.padOpen.pad} pad is open on ${this.padOpen.clientId}`);
        else if (this.suspense) this.reject(reqId, c.cmd, 'nextBlocked', 'Suspens is on: it lands when B is let go');
        else if (this.finaleDecided()) this.reject(reqId, c.cmd, 'finaleDecided', 'the finale has its winner: the cue comes first');
        else {
          if (this.pause) this.endPause({ forNext: true });
          this.next(reqId);
        }
        break;
      case 'back':
        this.back(reqId);
        break;
      case 'hold':
        this.holdTap(c);
        break;
      case 'setAnnounce':
        this.announce = c.on;
        break;
      case 'suspense':
        // A pad open on a console holds the round until it closes (Q33): no Suspens opens meanwhile (its let-go lands).
        if ((c.on ?? !this.suspense) && this.padOpen) this.reject(reqId, c.cmd, 'padOpen', `the ${this.padOpen.pad} pad is open on ${this.padOpen.clientId}`);
        else if (c.on ?? !this.suspense) this.startSuspense(reqId);
        else if (!this.suspense) this.reject(reqId, c.cmd, 'noSuspense');
        // Cancelled (D144, D145): nothing lands, the build backs out, back to where the Suspense started.
        else if (c.cancel) this.cancelSuspense(this.suspense, 'cancel');
        else this.releaseSuspense(reqId);
        break;
      case 'setPace':
        this.setPace(c);
        break;
      case 'setGame':
        this.setGame(c);
        break;
      case 'setAutoSound':
        this.setAutoSound(c.key, c.on);
        break;
      case 'soundTest': {
        const wasTesting = this.soundTest !== null;
        if (c.kind && (this.current || this.transition || this.holdMusic || (this.bed && !this.doorsMusic()))) {
          this.reject(c.reqId, 'soundTest', 'busy');
          return this.flush();
        }
        this.setSoundTest(c.kind ?? null);
        // The test stopped at the doors: their music comes back (D366). Panic or a scene change stop it silently.
        if (wasTesting && !c.kind && !this.silenceAsked && this.scene === 'before' && !this.bed && !this.current) this.startPlaylist(this.bedSet);
        break;
      }
      case 'setVolume':
        this.setVolume(c.key, c.percent);
        break;
      case 'confirmLine':
        if (this.round.kind === 'desgraciat') this.reject(reqId, c.cmd, 'invalid', 'the Desgraciat round has no Line');
        else this.confirmLine();
        break;
      case 'setLiveCards': {
        const edition = this.plan?.edition;
        if (this.rehearsal || this.scene === 'after' || c.targetGame !== this.gameId ||
            !edition || (this.liveCards && this.liveCards.edition !== edition)) {
          this.reject(reqId, c.cmd, 'invalid', 'live cards require the current Game and edition');
        } else if (c.on !== (this.liveCards?.enabled ?? false)) {
          this.setDetection(edition, c.on);
        }
        break;
      }
      case 'setCardsInPlay': {
        try {
          const previous = this.cardsInPlay;
          this.setCards(c.ranges);
          this.manualField = true;
          if (this.liveCards) {
            const kept = new Set(this.cardsInPlay);
            this.excludeCards([...this.liveCards.excluded, ...previous].filter((id) => !kept.has(id)));
          }
          this.saveCards();
          this.cardsChanged();
        } catch (error) {
          this.reject(reqId, c.cmd, 'invalid', error instanceof Error ? error.message : String(error));
        }
        break;
      }
      case 'addCardsInPlay':
        this.addCards(reqId, c.ranges);
        break;
      case 'removeCardsInPlay':
        this.removeCards(reqId, c.ranges);
        break;
      case 'newRound': {
        // Default: the introduced round; in `before`, round 1 again (the Game has not started); else the next.
        const number = c.number ?? this.intro?.round ?? (this.scene === 'before' ? this.round.number : this.round.number + 1);
        const kind = c.kind ?? this.intro?.kind ?? 'normal';
        // The introduced round's card type and side, when this is that round.
        const introduced = this.intro && this.intro.round === number && this.intro.kind === kind ? this.intro : null;
        const cardType = c.cardType ?? introduced?.cardType ?? defaultCardType(kind);
        const side = c.side ?? introduced?.side ?? this.plannedSide(number, kind, cardType);
        if (this.pastLastRound(reqId, c.cmd, number)) break;
        if (this.roundPool(cardType, side) == null) this.reject(reqId, c.cmd, 'invalid', `card type ${cardType} has no side ${side}`);
        else this.newRound(number, kind, cardType, side);
        break;
      }
      case 'roundIntro': {
        // From the Welcome: the round it opened with, as it was introduced.
        const i = this.intro;
        const kind = c.kind ?? i?.kind ?? 'normal';
        const number = c.number ?? i?.round ?? (this.scene === 'before' ? this.round.number : this.round.number + 1);
        const cardType = c.cardType ?? i?.cardType ?? defaultCardType(kind);
        const side = c.side ?? i?.side ?? this.plannedSide(number, kind, cardType);
        if (this.pastLastRound(reqId, c.cmd, number)) break;
        if (this.roundPool(cardType, side) == null) this.reject(reqId, c.cmd, 'invalid', `card type ${cardType} has no side ${side}`);
        else if (c.welcome && this.scene !== 'before') this.reject(reqId, c.cmd, 'invalid', 'the Welcome opens the night, at the doors');
        else this.roundIntro(number, kind, cardType, side, { welcome: c.welcome });
        break;
      }
      case 'claim': {
        // Once the presenters choose a finale, only its cue may open the winning Claim.
        // This also covers late single and batch commands during Pausa or the Celebration.
        if (this.finale) {
          this.reject(reqId, c.cmd, 'wrongScene', 'the finale replaces standing checks');
          break;
        }
        const kind = c.kind ?? this.phaseModel.kind;
        // Several numbers from the claim pad: one Claim each, checked in turn (D110). checkCommand lets exactly one of the two through.
        const cardIds = c.cardIds ?? (c.cardId != null ? [c.cardId] : []);
        const unknown = this.unknownCards(cardIds);
        if (!winKindsOf(this.round.kind).includes(kind)) this.reject(reqId, c.cmd, 'invalid', `a ${this.round.kind} round isn't won by a ${kind}`);
        // A number that isn't printed refuses the whole claim, privately (D126): the presenter retypes it.
        // `detail`: the unknown numbers, comma-separated, so the claim pad marks the wrong chip and keeps the others.
        else if (unknown.length) this.reject(reqId, c.cmd, 'unknownCard', unknown.join(','));
        else for (const cardId of cardIds) this.claim(cardId, kind);
        break;
      }
      case 'checkNext':
        this.checkNext(c.claimId, c.step);
        break;
      case 'checkBack':
        this.checkBack(c.claimId, c.step);
        break;
      case 'checkAuto':
        this.setCheckAuto(c.on);
        break;
      case 'checkReview': {
        const claim = this.undecidedClaim(reqId, c.cmd, c.claimId);
        if (claim) this.checkReview(reqId, claim);
        break;
      }
      case 'reviewEnd': {
        const claim = this.undecidedClaim(reqId, c.cmd, c.claimId);
        if (claim) this.reviewEnd(reqId, claim, c.outcome);
        break;
      }
      case 'checkStart': {
        const claim = this.undecidedClaim(reqId, c.cmd, c.claimId);
        if (!claim) break;
        if (claim.status === 'reviewing') this.reject(reqId, c.cmd, 'invalid', `claim ${claim.claimId} is under review: reviewEnd continues it`);
        else this.showCheck(claim);
        break;
      }
      case 'winnerAdd':
      case 'winnerArchive': {
        if (c.targetGame !== this.gameId || c.version !== (this.winnerBook?.version ?? 0)) {
          this.reject(reqId, c.cmd, 'invalid', 'La llista ha canviat. Revisa-la i torna-ho a provar.');
          break;
        }
        const atMs = this.env.nowMs();
        if (c.cmd === 'winnerArchive') {
          if (!changePrizeVisibility(this, c.claimId, c.remove, atMs)) {
            this.reject(reqId, c.cmd, 'invalid', 'Aquest premi ja té un registre actiu o no existeix.');
            break;
          }
          this.journal({ kind: 'winner.archived', claimId: c.claimId, remove: c.remove }, atMs);
          break;
        }
        const planned = roundPlan(this.plan, c.round);
        const card = this.allCards.find(card => card.id === c.cardId);
        if (!planned || !winKindsOf(planned.kind).includes(c.kind) || !card || card.type !== roundCardType(planned) ||
            !cardFace(card, this.plannedSide(c.round, planned.kind, roundCardType(planned)))) {
          this.reject(reqId, c.cmd, 'invalid', 'Revisa la ronda, el premi i el cartró.');
          break;
        }
        const claimId = 'manual-' + (this.journalSeq + 1);
        const name = c.name?.trim() || null;
        if (!addPrizeRecord(this, { claimId, round: c.round, kind: c.kind, cardId: c.cardId,
          winningSongId: null, position: -1, atMs, name, notes: null })) {
          this.reject(reqId, c.cmd, 'invalid', 'Aquest premi ja consta a la llista o a Eliminats.');
          break;
        }
        this.journal({ kind: 'winner.added', claimId, round: c.round, cardId: c.cardId, winKind: c.kind, name }, atMs);
        break;
      }
      case 'winnerInfo':
        this.winnerInfo(reqId, c);
        break;
      case 'celebrationMusic':
        // «Música de fons» was the synthesized chiptune, gone since D366.
        if (c.choice === 'holdMusic') {
          this.reject(c.reqId, 'celebrationMusic', 'invalid', 'no background music since D366');
          return this.flush();
        }
        // In a Check it is kept for the Celebration that may follow.
        if (this.celebration) this.setGame(this.celebration.kind === 'line' ? { lineMusic: c.choice } : { bingoMusic: c.choice });
        else this.celebrationChoice = c.choice;
        break;
      case 'interval':
        this.startInterval();
        break;
      case 'intervalSet':
        // Music only. A stale press must not interrupt a sound test or start a second playlist under a throw.
        if (this.pause) this.changePauseMusic(c.set);
        else if (c.set === 'silent') this.reject(reqId, c.cmd, 'wrongScene');
        else if (this.soundTest || this.throwSong?.playing) this.reject(reqId, c.cmd, 'busy');
        else this.playIntervalMusic(c.set === 'breaks' && this.scene === 'after' ? 'end' : c.set);
        break;
      case 'intervalEnd':
        this.setBreakEnd(reqId, c.endMs);
        break;
      case 'intervalSkip':
        // The scene rules let it through only while a set plays; the runtime picks the downbeat.
        this.out.push({ type: 'intervalSkip', set: this.pause && this.pause.music !== 'silent' ? this.pause.music : this.bedSet });
        return this.flush(); // the state changes when the next track takes over (intervalTrack)
      case 'intervalBack': {
        // The same, back: only to a track the set played before this one in its run (the runtime's report says so).
        const playing = this.pause ? this.pausaNow : this.bed === 'interval' ? this.intervalNow : null;
        if (!playing?.previous) this.reject(reqId, 'intervalBack', 'invalid', 'no track played before this one');
        else this.out.push({ type: 'intervalBack', set: this.pause && this.pause.music !== 'silent' ? this.pause.music : this.bedSet });
        return this.flush();
      }
      case 'throw':
        this.throwTap('throw', c.restart ?? false);
        break;
      case 'padHold':
        this.padHold(c.effect, c.on, c.intensity);
        break;
      case 'twoLevelHold':
        this.twoLevelHold(reqId, c.button, c.on, c.from ?? OWN_PAGE);
        break;
      case 'padOpen':
        this.setPadOpen(reqId, c.pad, c.ready ?? true, c.from ?? OWN_PAGE);
        break;
      case 'toggleClaimPad': {
        if (this.round.kind === 'desgraciat' || this.suspense || this.padOpen?.pad === 'finale') break;
        const owner = this.padOpen?.clientId ?? this.presenter ?? this.tablets[0];
        if (owner) this.emit({ type: 'claimPad.toggle', owner, round: this.round.number });
        break;
      }
      case 'padPress':
        this.pressPad(reqId);
        break;
      case 'finale':
        this.setFinale(reqId, c.cardIds);
        break;
      case 'finaleCue':
        this.finaleCue(reqId);
        break;
      case 'storm':
        // During the last round's play the round holds first (Parlem), so no song lands unheard under the storm (D155). In
        // its Celebration nothing lands: the Celebration's music fades under it (D642).
        if (this.scene === 'play' && !(this.throwSong?.song === 'storm' && this.throwSong.playing) && this.status !== 'hold') this.holdOn(reqId);
        this.throwTap('storm', c.restart ?? false);
        break;
      case 'endGame':
        // Within 0.15 s of a landing a Spin can no longer be cancelled: press again.
        if (this.transition && this.transition.T - this.env.now() < HOLD.cancelMinSec) this.reject(reqId, c.cmd, 'busy');
        // A Claim under review holds the round in its Check (D118).
        else if (this.claims.some((cl) => cl.status === 'reviewing')) this.reject(reqId, c.cmd, 'claimOpen', 'a claim is under review');
        else this.endGame();
        break;
      case 'pause':
        this.setPause(c.on ?? !this.pause, reqId);
        break;
      case 'panic':
        this.panic();
        break;
      case 'sfx': {
        // The protocol only lets known sound names through; the engine still plays only the sounds it has.
        const known: readonly string[] = [...ENGINE.sfx, ...ENGINE.stingers];
        if (known.includes(c.name)) this.out.push({ type: 'sfx', name: c.name, volume: 'padFx' });
        else this.reject(reqId, c.cmd, 'unknownSfx');
        return this.flush(); // no state change worth broadcasting
      }
      case 'overrideNextRecipe':
        this.game.nextRecipe = c.recipe ?? null;
        break;
      case 'getState':
        break;
      case 'getJournal':
        this.out.push({ type: 'journalRequest', reqId, fromSeq: c.fromSeq ?? 1 });
        return this.flush(); // nothing changed
      case 'getUpcoming':
        // PRIVATE, only when asked (D170): the order never rides on the state.
        // Out of play (F73) it answers for the last round started (the state's round, which the consoles key answers by):
        // none of its songs comes, and the round after's Queue is drawn at its Shuffle.
        this.emit({ type: 'upcoming', reqId, round: this.round.number, position: this.position, songs: this.queueAhead() ? this.queue.slice(this.position + 1).map((id) => this.songRef(id)) : [] });
        return this.flush();
      case 'resumeAt':
        this.resumeAt(c);
        break;
      case 'revealPrizes':
        this.revealPrizes(c.round, 'presenters');
        break;
      case 'testReset':
        // Rehearsal test runs only (the relay's --test, the page's relay.mode): the runtime reloads the page on a new Game.
        this.out.push({ type: 'reloadFresh' });
        return this.flush();
      case 'testPreview':
        this.previewRound(reqId, c.round, c.from ?? '');
        return this.flush();
      case 'testJump':
        this.testJump(reqId, c.round, c.songs ?? null, c.check, c.cardId, c.preview, c.from);
        break;
      default:
        // checkCommand only lets known commands through, and the compiler checks every one is handled here.
        c satisfies never;
        this.reject(reqId, cmd, 'unknownCommand');
    }
    // A read-only watcher, a refreshed label or a Wii action is not a presenter handoff.
    if (c.from && this.remoteTablets.includes(c.from) && reqIdVia(c.reqId) !== 'wii' &&
        ['roundIntro', 'newRound', 'next', 'hold', 'pause', 'suspense', 'claim', 'checkNext'].includes(c.cmd) &&
        !this.out.some((e) => e.type === 'reject')) {
      this.activeTablet = c.from;
      this.tabletChosenByAction = true;
    }
    this.maybeAutoCheck();
    this.emitState(c.cmd === 'getState' ? c.reqId : undefined);
    return this.flush();
  }

  /** Called every few tens of milliseconds by the runtime. */
  tick(): Effect[] {
    this.tickAt(this.env.now());
    // The beat also moves on its own (the outgoing song's exit starting, a drift): sent when nothing else sent it. So does
    // the phones' timetable, through a long Break or Check.
    if (this.refreshBeat() || this.publicMoved(this.env.now())) this.emitState();
    return this.flush();
  }

  /** One tick of the machine at `now` (its effects wait in `out`). */
  tickAt(now: number) {
    // A test jump settling: nothing moves until it lands (Panic left nothing playing).
    if (this.jump) {
      if (now < this.jump.at) return;
      this.landJump(this.jump);
    }
    if (this.volumesMovedAt != null && now >= this.volumesMovedAt + FLOW.volumesJournalSec) {
      this.journal({ kind: 'settings.changed', settings: this.journalSettings() });
      this.volumesMovedAt = null;
    }
    if (this.twoLevelHeld && now >= this.twoLevelHeld.until) {
      this.twoLevelHeld = null; // a lost release never locks the other consoles (D234)
      this.emitState();
    }
    if (this.padOpen && now >= this.padOpen.until) {
      this.padOpen = null; // a vanished console never keeps «Següent» refused for long (Q33)
      this.emitState();
    }
    if (this.unlocked) this.tickFlow(now);
    if (this.chime && now >= this.chime.endsBy) {
      this.chime = null; // a ring the runtime never reported ended (its file missing, the audio stalled)
      this.emitState();
    }
    if (this.status !== 'transition' && this.status !== 'locked') this.prepareNext();
    // Pausa froze what plays: no timer runs, no loop repeats, nothing lands (endPause moves them all on).
    if (this.pause) return;
    const t = this.transition;
    if (t && now >= t.T) this.land(t);
    // After any landing in this tick, which replaces a sample not yet sent: never one at a landing.
    this.sendHeatSample(now);
    if (this.suspense) this.tickSuspense(this.suspense, now);
    this.tickStay(now);
    this.tickLoop(now);
    const cur = this.current;
    const active = this.activeTablet;
    const stage = active && !isCloudConsoleId(active) ? this.remoteTablets.find(id => sameTablet(active, id)) : undefined;
    if (this.silentTablet && (stage !== this.silentTablet || this.env.tabletReady?.(stage))) {
      this.silentTablet = null;
      this.emitState();
    }
    if (this.status === 'playing' && !this.transition && !this.pending && !this.waitingForTablet &&
        (this.resumeAfterTablet === null || !this.padOpen)) {
      const fallback = cur && this.autoAdvanceAllowed() ? this.runOutAt(cur, 0, 0) - this.spin().dTarget - 1 : Infinity;
      const deadline = Math.max(this.resumeAfterTablet ?? 0, Math.min(this.timers.autoAt ?? Infinity, fallback));
      // Start half a second early. A stale connection must not carry a winning song
      // past either deadline while the general heartbeat is still counting misses.
      const silent = stage && deadline - now <= 0.5 && this.env.tabletReady?.(stage) === false;
      if (now >= deadline) {
        if (silent && freshPossibleWin(this)) this.silentTablet = stage;
        // Both the scheduled press and the song-end fallback must pass the same last check.
        this.syncTabletWait();
        if (!this.waitingForTablet) {
          this.timers.autoAt = null;
          this.next(null);
        }
        this.emitState();
      }
    }
    this.previewSpin(now);
  }

  /**
   * The relay's client list (`relay.clients`): a two-level button held on a console that has left is let go (D234), so
   * a dropped link never locks the others.
   */
  clientsChanged(clientIds: readonly string[], tablets: readonly string[] = [], remoteTablets: readonly string[] = []): Effect[] {
    const wasAway = this.tabletAway();
    this.remoteTablets = remoteTablets;
    this.chooseStageTablet();
    this.tablets = tablets;
    if (this.presenter && !tablets.includes(this.presenter)) this.presenter = null;
    const held = this.twoLevelHeld;
    if (held && held.clientId !== OWN_PAGE && !clientIds.includes(held.clientId)) {
      this.twoLevelHeld = null;
      this.emitState();
    }
    // A pad open on a console that has left closes with it (Q33).
    const pad = this.padOpen;
    if (pad && pad.clientId !== OWN_PAGE && !clientIds.includes(pad.clientId)) {
      this.padOpen = null;
      this.emitState();
    }
    if (wasAway !== this.tabletAway()) this.emitState();
    return this.flush();
  }

  /**
   * The runtime's audio-clock watchdog (D284): the clock stalled since `sinceMs` (epoch ms), or null once it advances
   * again. Only the private state carries it (the consoles' alert, the preflight); not journaled, nothing on the
   * projector. The state is emitted when it changes.
   */
  audioStalled(sinceMs: number | null): Effect[] {
    if ((this.audioStall?.sinceMs ?? null) !== sinceMs) {
      this.audioStall = sinceMs == null ? null : { sinceMs };
      this.emitState();
    }
    return this.flush();
  }

  /** The runtime finished decoding a song. */
  decoded(songId: number): Effect[] {
    const p = this.pending;
    if (p && p.songId === songId && !this.shuffleRunning()) {
      this.pending = null;
      this.beginTransition(p.reqId, p.songId, p.targetPos);
      this.emitState();
    }
    // Back was waiting for the previous song (it wasn't decoded): it comes back now.
    if (this.replayWanted === songId) {
      this.replayWanted = null;
      if (this.status === 'hold' && this.hold?.reason === 'back' && !this.current && this.queue[this.position] === songId) {
        this.replayFromHook(songId, this.env.now() + 0.05);
        this.emitState();
      }
    }
    return this.flush();
  }

  decodeFailed(songId: number, detail?: string): Effect[] {
    const p = this.pending;
    if (p && p.songId === songId) {
      this.pending = null;
      this.reject(p.reqId, 'next', 'decodeFailed', detail);
      // Nothing playing: the same path as the silence watchdog's (D366, the user: an error).
      if (!this.current && !this.holdMusic && this.bed == null) this.silence('loadFailed', songId);
      this.emitState();
    }
    return this.flush();
  }

  // ----------------------------------------------------------------------------------- the round
  /**
   * Start a round: draw its Queue with the tie-free Shuffle and journal it. `stop` silences everything first;
   * `shuffle` runs the public Shuffle (`shuffle.scheduled`; the scene becomes `play` when it ends);
   * `keepMusic` lets the Interval music go on under it, so the first Spin builds out of it.
   */
  startRound(number: number, kind: RoundKind, cardType: string, side: number, { stop = false, keepPace = false, shuffle = false, keepMusic = false } = {}) {
    if (stop) this.out.push({ type: 'stopAll', fadeSec: 0.3 });
    this.foldPlayed(number);
    const pool = this.roundPool(cardType, side) ?? DEFAULT_POOL;
    const drawn = this.drawQueue(cardType, kind, side, pool);
    this.queue = drawn.queue;
    this.shuffleSeed = drawn.seed;
    this.shuffleAttempts = drawn.attempts;
    this.drumSeed = freshDrumSeed();
    // The seed is a secret (with the cards it gives the Queue): never in a log.
    if (drawn.tied) this.out.push({ type: 'log', level: 'warn', message: `round ${number}: every Shuffle up to ${FLOW.shuffleMaxAttempts} had a Tie; kept the last` });
    this.position = -1;
    this.resetLive({ keepMusic });
    this.chooseStageTablet();
    this.landings = [];
    // The round's Claims, Check, Celebration and Interval end with it; the Winners stay with the Game.
    this.claims = [];
    this.reviewMarks.clear();
    this.finale = null;
    this.finaleCued = false;
    this.celebrationChoice = null;
    this.check = null;
    this.batch = null;
    this.autoCheck = false;
    this.celebration = null;
    this.winningHook = null;
    this.interval = null;
    this.intro = null;
    this.dropShuffle();
    // «Auto» plays every round at its own Pace (the default; the Especial's longer songs, PACE.specialSec); a Pace picked
    // by hand for this round stays (Q35; autoReturns).
    if (!this.game.paceLocked && !keepPace) this.game.pace = autoPaceSec(kind);
    this.aimedSlotSec = null;
    const nowMs = this.env.nowMs();
    // The round's target end comes from the Pace it starts with, its first plays and its cards in play (its slots' gaps);
    // Drift is measured against it.
    const valid = validCards(this.allCards, this.cardsInPlay, cardType, side);
    this.round = { number, kind, cardType, side, pool, startedAtMs: nowMs, targetEndMs: nowMs + 1000 * this.roundTargetSec(kind, valid.length), lineConfirmed: false };
    // A secret seed drawn at the Shuffle blurs this round's Phase; it stays with the Queue.
    this.phaseModel = { kind: firstClimb(kind), start: 0, seed: Math.floor(this.env.random() * 2 ** 32) >>> 0, valid, plan: null };
    this.expectedSongs = null;
    this.targetShiftSec = 0;
    this.rebuildPhase({ songsMove: 'target' });
    // With the night's target, the round's own target is the night's forecast of its end (its intro, learned times, steer).
    const nightEnd = this.nightRoundEndAtStart();
    if (nightEnd != null) this.round.targetEndMs = Math.round(nightEnd);
    this.journal({
      kind: 'round.started',
      round: number,
      roundKind: kind,
      cardType,
      ...(side !== DEFAULT_SIDE ? { side } : {}),
      queue: [...this.queue],
      phaseSeed: this.phaseModel.seed,
      startedAtMs: this.round.startedAtMs,
      targetEndMs: this.round.targetEndMs,
      settings: this.journalSettings(),
      shuffleSeed: this.shuffleSeed,
      shuffleAttempts: this.shuffleAttempts,
      drumSeed: this.drumSeed,
    });
    if (shuffle) {
      const now = this.env.now();
      const quick = this.quickShuffle(number);
      this.shuffle = { round: number, startAt: now, endAt: now + (quick ? FLOW.quickShuffleSec : FLOW.shuffleSec) };
      this.emit({
        type: 'shuffle.scheduled', round: number, kind, songCount: this.queue.length,
        startAtMs: this.env.toEpochMs(now), endAtMs: this.env.toEpochMs(this.shuffle.endAt),
      });
      this.out.push({ type: 'shuffleSound', at: now, ...(quick ? { quick } : {}) });
    }
    this.out.push({ type: 'drumReset', ids: drumOrder(this.queue, this.drumSeed) });
    this.prefetch();
    // The round's first Heat, on its way 4–15 s after the Shuffle starts (journaled above: the round is in play).
    this.heatChanged('round');
  }

  /**
   * Plan B (`resumeAt`): resume a round by hand on a page with no journal. The seeded Shuffle rebuilds the
   * round's Queue from its seed and the cards in play; the songs up to `position` count from now. A Queue
   * that doesn't match what the token says (draw number, song at the position) is refused, never resumed, and so is a
   * resume before the sold cards are entered (`noCardsInPlay`): a code without its `-A` draw number would rebuild the
   * Shuffle without them and resume with no cards in play. The refusals' details are Catalan: Admin and the consoles show
   * them as they are.
   */
  resumeAt(c: CommandOf<'resumeAt'>) {
    if (this.transition || this.suspense || this.pending || this.check) return this.reject(c.reqId, c.cmd, 'busy');
    const refuse = (detail: string) => this.reject(c.reqId, c.cmd, 'cannotResume', detail);
    const saved = c.recovery ? readRecoveryCards(c.recovery) : null;
    if (c.recovery && (!saved || saved.code !== formatResumeToken({
      ...c, shuffleAttempts: c.shuffleAttempts ?? 0, lastSongId: c.lastSongId ?? null, lineConfirmedFrom: c.lineConfirmedFrom ?? null,
    }) || c.shuffleAttempts == null || this.unknownCards([...parseCardRanges(saved.shuffle), ...parseCardRanges(saved.current)]).length)) {
      return refuse('Els cartrons de recuperació no corresponen a aquest codi o a aquesta edició.');
    }
    // Phones can arrive before a fresh spare receives the paste. Their list is not the operator's
    // reconstruction of the original draw. An explicit empty list in the paste is still authoritative.
    if (saved?.live && ((this.plan && saved.live.edition !== this.plan.edition) ||
        this.unknownCards([...saved.live.seen, ...saved.live.excluded]).length)) {
      return refuse('La detecció desada no correspon a aquesta edició.');
    }
    const untouchedSpare = this.freshGame && !this.roundInJournal && !this.manualField;
    const restoreCards = untouchedSpare ? saved?.current : undefined;
    if (this.allCards.length && (untouchedSpare || !this.cardsInPlay.length) && restoreCards === undefined) {
      return this.reject(c.reqId, c.cmd, 'noCardsInPlay');
    }
    const cardType = c.cardType ?? defaultCardType(c.kind);
    const side = c.side ?? DEFAULT_SIDE;
    const pool = this.roundPool(cardType, side);
    if (pool == null) return this.reject(c.reqId, c.cmd, 'cannotResume', `els cartrons «${cardType}» no tenen cara ${side}`);
    // A previous round on this laptop is relevant only for this exact draw. A fresh spare
    // uses the companion ranges or, for a paper code, the manually entered list.
    const sameDraw = this.roundInJournal && this.round.number === c.round && this.round.kind === c.kind &&
      this.round.cardType === cardType && this.round.side === side && this.shuffleSeed === c.shuffleSeed;
    const original = sameDraw ? this.cardsAtShuffle : undefined;
    if (saved && original !== undefined && saved.shuffle !== original) return refuse('Els cartrons no coincideixen amb els de la barreja.');
    const cardsAtShuffle = original ?? saved?.shuffle ?? this.cardsInPlayText;
    const cards = validCards(this.allCards, parseCardRanges(cardsAtShuffle), cardType, side);
    const drawn = tieFreeShuffle({ pool: this.poolSongs(pool), cards, seed: c.shuffleSeed, maxAttempts: FLOW.shuffleMaxAttempts, rule: tieRule(c.kind) });
    if (sameDraw && (drawn.attempts !== this.shuffleAttempts || drawn.queue.length !== this.queue.length ||
        drawn.queue.some((id, i) => id !== this.queue[i]))) return refuse('La barreja no coincideix amb la de la partida desada.');
    const lineFrom = c.kind === 'desgraciat' ? null : c.lineConfirmedFrom ?? null;
    if (c.shuffleAttempts != null && drawn.attempts !== c.shuffleAttempts) {
      return refuse('amb aquests cartrons venuts la barreja no surt igual: han de ser els mateixos que abans');
    }
    if (c.position >= drawn.queue.length) return refuse(`aquesta quina té ${drawn.queue.length} cançons, no n'hi ha cap ${c.position + 1}a`);
    if (c.lastSongId != null && (c.position < 0 || drawn.queue[c.position] !== c.lastSongId)) {
      return refuse(`la cançó ${c.lastSongId} no és la ${c.position + 1}a d'aquesta barreja: reviseu el codi`);
    }
    if (lineFrom != null && lineFrom > c.position + 1) return refuse(`la línia no es pot haver confirmat a la cançó ${lineFrom + 1}: encara no ha sonat`);
    // Commit neither list until the seed, draw number, position and counted song have checked out.
    this.freshGame = false;
    if (restoreCards !== undefined) {
      this.setCards(restoreCards);
      // A new activation rejects late pre-paste deliveries. Older three-field lines
      // have no observation history and keep the spare's explicit switch setting.
      const live = saved?.live ?? (this.liveCards && {
        edition: this.liveCards.edition, enabled: this.liveCards.enabled, seen: [], excluded: [],
      });
      if (live && !this.rehearsal) this.liveCards = { ...live, since: this.journalSeq + 1 };
      this.saveCards(true);
    }
    const spared = sameDraw ? this.sparedPositions().filter(p => p <= c.position) : saved?.spared;
    this.setSoundTest(null);
    this.resumeRound({ number: c.round, kind: c.kind, cardType, side, pool, drawn, position: c.position, lineFrom, cardsAtShuffle, spared });
  }

  /**
   * A round resumed from its Shuffle `drawn`, with its songs up to `position` counted from now (−1: none yet) and the
   * Line confirmed from `lineFrom` (or not): `resumeAt` once its token checks out, and a test jump into play. Journaled as
   * `round.resumed`, which puts the Game in `play` from now; the projector hears of the scene too. Hold music until Next.
   */
  resumeRound({ number, kind, cardType, side, pool, drawn, position, lineFrom, phaseSeed, cardsAtShuffle, spared }: {
    cardsAtShuffle?: string;
    spared?: number[];
    number: number; kind: RoundKind; cardType: string; side: number; pool: string; drawn: TieFreeShuffle; position: number; lineFrom: number | null; phaseSeed?: number;
  }) {
    this.resetLive();
    this.foldPlayed(number);
    this.queue = drawn.queue;
    this.shuffleSeed = drawn.seed;
    this.shuffleAttempts = drawn.attempts;
    this.drumSeed = freshDrumSeed();
    this.position = position;
    const now = this.env.now();
    const nowMs = this.env.nowMs();
    this.landings = this.queue.slice(0, position + 1).map((songId, p) => ({ songId, position: p, atMs: nowMs, undone: false, T: now, ...(spared?.includes(p) ? { spared: true as const } : {}) }));
    this.claims = [];
    this.reviewMarks.clear();
    this.finale = null;
    this.finaleCued = false;
    this.celebrationChoice = null;
    this.check = null;
    this.batch = null;
    this.autoCheck = false;
    this.celebration = null;
    this.winningHook = null;
    this.interval = null;
    this.intro = null;
    this.dropShuffle();
    const valid = validCards(this.allCards, this.cardsInPlay, cardType, side);
    this.round = { number, kind, cardType, side, pool, startedAtMs: nowMs, targetEndMs: nowMs + 1000 * this.roundTargetSec(kind, valid.length), lineConfirmed: lineFrom != null };
    this.phaseModel = { kind: lineFrom != null ? 'bingo' : firstClimb(kind), start: lineFrom ?? 0, seed: phaseSeed ?? (Math.floor(this.env.random() * 2 ** 32) >>> 0), valid, plan: null };
    this.expectedSongs = null;
    this.targetShiftSec = 0;
    this.rebuildPhase({ songsMove: 'target' });
    this.aimedSlotSec = null;
    this.updateNudge({ free: true });
    this.journal({
      ...(cardsAtShuffle !== undefined ? { cardsAtShuffle } : {}),
      ...(spared?.length ? { spared } : {}),
      kind: 'round.resumed', round: number, roundKind: kind, cardType, ...(side !== DEFAULT_SIDE ? { side } : {}), queue: [...this.queue], phaseSeed: this.phaseModel.seed,
      startedAtMs: this.round.startedAtMs, targetEndMs: this.round.targetEndMs, settings: this.journalSettings(),
      shuffleSeed: this.shuffleSeed, shuffleAttempts: this.shuffleAttempts, drumSeed: this.drumSeed, position, lineConfirmedFrom: lineFrom,
    }, nowMs);
    // A jump directly into play or a manual recovery bypasses roundIntro.
    // Reuse its reveal so a replay and the cloud see the same progress.
    this.revealPrizes(number, 'intro');
    // The journal entry puts the Game in `play` from now (also from `play`: a test jump); the projector hears of a change.
    const previous = this.scene;
    this.scene = 'play';
    this.sceneAnnounce(previous);
    this.sceneSinceMs = nowMs;
    if (previous !== 'play') this.emit({ type: 'scene.changed', scene: 'play', previous, atMs: nowMs });
    this.out.push(this.drumResetEffect(position));
    this.prefetch();
    this.heatChanged('round');
    // A show resumed mid-round comes back in Pausa until the presenters press Next (D366).
    if (this.unlocked) {
      this.enterHold('music');
      this.autoPausa();
    }
  }

  /** The state's `resume`: how to resume this round by hand elsewhere, while it is in play (from its Shuffle until the
   * Game leaves its Celebration). Null for a fixed test Queue, and out of play (Q36): at the doors no round has started,
   * and in a Break, at an intro or after the night the last round is over, so its code would bring it back into play. A
   * replacement laptop takes the night back from the cloud instead (the Mac app's «Continua la partida», Admin's «Fes-la
   * servir al portàtil»). */
  resumeToken(): ResumeToken | null {
    if (this.fixedQueue?.length || this.outOfPlay()) return null;
    const point = {
      round: this.round.number,
      kind: this.round.kind,
      cardType: this.round.cardType,
      ...(this.round.side !== DEFAULT_SIDE ? { side: this.round.side } : {}),
      shuffleSeed: this.shuffleSeed,
      shuffleAttempts: this.shuffleAttempts,
      position: this.position,
      lastSongId: this.position >= 0 ? this.queue[this.position] ?? null : null,
      lineConfirmedFrom: this.round.lineConfirmed ? this.phaseModel.start : null,
    };
    const text = formatResumeToken(point);
    const original = this.cardsAtShuffle;
    return {
      ...point, text,
      ...(original !== undefined && (this.liveCards || original !== this.cardsInPlayText)
        ? { recovery: recoveryWithCards(text, original, this.cardsInPlayText, this.liveCards, this.sparedPositions()) } : {}),
    };
  }

  /**
   * The round's Queue: the tie-free Shuffle of its pool (game/shuffle.ts) from a secret seed, checked against the cards
   * in play valid for a round of this card type and side. A fixed Queue bypasses it (seed 0, attempts 0).
   */
  drawQueue(cardType: string, kind: RoundKind, side: number, pool: string): { queue: number[]; seed: number; attempts: number; tied: boolean } {
    const fixed = this.fixedQueue?.filter((id) => this.catalog.has(id));
    if (fixed?.length) return { queue: fixed, seed: 0, attempts: 0, tied: false };
    const seed = Math.floor(this.env.random() * 2 ** 32) >>> 0;
    const cards = validCards(this.allCards, this.cardsInPlay, cardType, side);
    return tieFreeShuffle({ pool: this.poolSongs(pool), cards, seed, maxAttempts: FLOW.shuffleMaxAttempts, rule: tieRule(kind) });
  }

  // ------------------------------------------------------------------------------------------ pools (D178)
  /** A song's pools (D268: a song may be in several): its own, else DEFAULT_POOL only. */
  poolsOf(songId: number): readonly string[] {
    const pools = this.catalog.get(songId)?.pools;
    return pools?.length ? pools : [DEFAULT_POOL];
  }

  /**
   * A pool's songs, in the catalogue's order (the order is part of the Shuffle's rule), a song shared with another
   * pool included (D268). A pool with no songs (a repertoire not split into pools yet) plays the whole repertoire,
   * with a warning: a round never starts empty.
   */
  poolSongs(pool: string): number[] {
    const ids = [...this.catalog.keys()];
    const songs = ids.filter((id) => this.poolsOf(id).includes(pool));
    if (songs.length || !ids.length) return songs;
    this.out.push({ type: 'log', level: 'warn', message: `pool ${pool} has no songs: the round plays the whole repertoire` });
    return ids;
  }

  /** The pool a round of this card type and side plays (card-types.json); null when the type has no such side. */
  roundPool(cardType: string, side: number): string | null {
    return sidePool(this.cardTypes, cardType, side);
  }

  /** The side the plan gives round `number`, when it plans that round as this kind and card type; else 1. */
  plannedSide(number: number, kind: RoundKind, cardType: string): number {
    const planned = roundPlan(this.plan, number);
    return planned && planned.kind === kind && (planned.cardType || defaultCardType(kind)) === cardType ? roundSide(planned) : DEFAULT_SIDE;
  }

  /** Round `number` shuffles without its show: «Barreja a cada quina» is off, and it isn't the night's first. */
  quickShuffle(number: number): true | null {
    return this.game.shuffleEveryRound === false && number !== (this.plan?.rounds[0]?.number ?? 1) ? true : null;
  }

  /** Another round, or a way out of this one, before the Shuffle's animation has ended: its sound goes with it. */
  dropShuffle() {
    if (this.shuffle) this.out.push({ type: 'shuffleSound', at: null });
    this.shuffle = null;
  }

  /** The public Shuffle is still animating: no song may land yet. */
  shuffleRunning(): boolean {
    return this.shuffle != null && this.env.now() < this.shuffle.endAt;
  }

  /**
   * Live playback back to rest: nothing playing, spinning or held. The Game (Queue, landings) is untouched.
   * `keepMusic`: the Interval music goes on.
   */
  resetLive({ keepMusic = false } = {}) {
    const bed = keepMusic ? this.bed : null;
    this.current = null;
    this.transition = null;
    this.suspense = null;
    this.pending = null;
    this.hold = null;
    this.holdMusic = false;
    this.bed = bed;
    this.heatSample = null;
    this.timers = { autoAt: null };
    this.history = [];
    this.nudge = 1;
    this.late = 1;
    this.stingerClimbs.clear();
    this.nextHook = null;
    this.blendRequested = '';
    this.status = this.unlocked ? 'idle' : 'locked';
  }

  // ------------------------------------------------------------------------------------- journal
  /** Resume the Game in `record` (see ShowOptions.restore). Writes no journal entry: nothing new happened. */
  restore(record: GameRecord, round: RecordedRound) {
    this.restoredMidRound = true;
    this.gameId = record.gameId;
    this.journalSeq = record.seq;
    if (record.settings) {
      this.takeSettings(record.settings);
      this.game.nextRecipe = null;
    }
    try {
      this.setCards(record.cardsInPlay);
    } catch {} // ranges were checked when they were entered
    this.queue = [...round.queue];
    this.position = Math.min(round.position, this.queue.length - 1);
    this.setPlayed(record.playedBefore ?? [], record.hooksBefore ?? []);
    this.resetLive();
    const now = this.env.now();
    const nowMs = this.env.nowMs();
    // Landing times on this page's audio clock (in the past, possibly before it started).
    this.landings = round.landings.map((l) => ({ songId: l.songId, position: l.position, atMs: l.atMs, undone: l.undone, ...(l.spared ? { spared: true as const } : {}), T: now - (nowMs - l.atMs) / 1000, ...(l.hookId != null ? { hookId: l.hookId } : {}) }));
    const cardType = round.cardType ?? defaultCardType(round.kind);
    const side = round.side ?? DEFAULT_SIDE;
    this.round = {
      number: round.number, kind: round.kind, cardType, side, pool: this.roundPool(cardType, side) ?? DEFAULT_POOL,
      startedAtMs: round.startedAtMs, targetEndMs: round.targetEndMs, lineConfirmed: round.climbingTo === 'bingo',
    };
    this.phaseModel = { kind: round.climbingTo, start: round.climbFrom, seed: round.phaseSeed, valid: [], plan: null };
    this.shuffleSeed = round.shuffleSeed;
    this.shuffleAttempts = round.shuffleAttempts;
    // A journal from before the drum's order has none: a fresh one (the drum only needs one per round).
    this.drumSeed = round.drumSeed ?? freshDrumSeed();
    this.finale = round.finale ? { cardIds: [...round.finale.cardIds], byHand: round.finale.byHand === true } : null;
    // The journal's target already counts the round's songs as they were when it started.
    this.expectedSongs = null;
    this.targetShiftSec = 0;
    this.rebuildPhase({ songsMove: 'none' });
    this.aimedSlotSec = null;
    this.restoreFlow(record);
    // A restarted page: Auto's steer is worked out again as the forecast stands (it isn't journaled).
    this.updateNudge({ free: true });
    // The drum keeps the cards not yet played, with the last landing under the pointer.
    this.out.push(this.drumResetEffect(this.position));
    this.prefetch();
  }

  /**
   * The show flow of a resumed Game: its scene, the round's Claims (a Check that was running is queued again)
   * and the Game's Winners. The Celebration and the Interval come back from the scene and the Claims.
   */
  restoreFlow(record: GameRecord) {
    this.roundInJournal = record.round != null;
    this.settingsInJournal = record.settings != null;
    this.scene = record.scene;
    this.announce = announceDefault(this.scene);
    this.sceneSinceMs = record.sceneSinceMs;
    this.claimCount = record.claimCount;
    this.winners = record.winners.map((w) => ({ ...w }));
    this.winnerBook = structuredClone(record.winnerBook);
    this.prizesRevealed = (record.prizesRevealed ?? []).map((r) => ({ ...r }));
    // An intro out of a Break remembers it (F56); a restart plays the breaks' set there, as it does in a Break.
    const fromBreak = record.intro?.fromBreak;
    this.intro = record.intro
      ? {
        round: record.intro.round, kind: record.intro.kind, cardType: record.intro.cardType ?? defaultCardType(record.intro.kind), side: record.intro.side ?? DEFAULT_SIDE, sinceMs: record.sceneSinceMs,
        fromBreak: fromBreak ? { sinceMs: fromBreak.sinceMs, endMs: fromBreak.endMs ?? null, endByAuto: fromBreak.endByAuto === true, set: 'breaks' } : null,
        ...(record.intro.welcome ? { welcome: true as const } : {}),
      }
      : null;
    const inPlay = new Set(this.cardsInPlay);
    this.claims = record.claims.map((c): ClaimInfo => ({
      claimId: c.claimId, round: c.round, cardId: c.cardId, kind: c.kind, atMs: c.atMs, position: c.position,
      status: c.verdict ?? (c.reviewing ? 'reviewing' : 'queued'), outcome: null, completeSince: null,
      warnings: this.allCards.some((card) => card.id === c.cardId) && !inPlay.has(c.cardId) ? ['notSold'] : [],
      markedCard: [], revealUntil: null, cueNext: false,
    }));
    this.journaledReveals = new Map(record.claims.flatMap((c) => (c.revealed ? [[c.claimId, c.revealed] as const] : [])));
    for (const c of this.claims) {
      if (settled(c)) continue;
      const result = this.evaluate(c);
      // A Check the page was reloaded in comes back at its marks (1.6), as a Review does (D121): no song replayed.
      const marks = result.steps.slice(0, this.journaledReveals.get(c.claimId) ?? 0);
      if (marks.length) this.reviewMarks.set(c.claimId, { revealed: marks.map((m) => ({ songId: m.songId, landed: m.landed, atMs: record.sceneSinceMs, durationMs: 0 })), autoOff: false });
    }
    // The Check under way: the Claim that began it and those made since (an earlier card's pass still counts for its
    // Celebration), as the journal's order has them: the Claim's time is read just before its Check's (GameRecord).
    // A late Claim's Check keeps the Celebration it interrupted, to come back to if no card of it is valid.
    if (this.scene === 'check') {
      const claimIds = [...(record.checkClaimIds ?? [])];
      this.batch = { claimIds, celebration: record.checkFromCelebration ? this.interruptedCelebration(claimIds) : null };
      // Every card had its cue before the restart (the last pass's plaque, the shared Celebration waiting for its press,
      // a last ✗'s moment): with a pass among them their Celebration waits for the presenters' «Celebrem!», as after a
      // last card's fail; with none the Check ends once it goes on (maybeAutoCheck), as that ✗'s moment would have.
      const last = claimIds.at(-1);
      if (last && this.checkOver() && this.batchWinners().length) this.celebrationNext = { claimId: last, step: 0 };
    }
    if (this.scene === 'celebration') {
      // Its music isn't journaled: a Line's comes back as its Winning song, a Bingo's as the victory track.
      const kind = roundWin(this.claims.filter((c) => c.status === 'valid').map((c) => c.kind));
      this.celebration = this.celebrationOf(kind, this.sceneSinceMs, this.preferredMusic(kind));
    }
    if (this.scene === 'interval') {
      this.breakEndMs = record.intervalEndMs ?? null;
      this.breakEndAuto = record.intervalEndByAuto === true && this.breakEndMs != null;
      this.interval = this.intervalFrom(this.sceneSinceMs);
    }
    // A finale already celebrated (or past it) had its cue.
    this.finaleCued = this.finale != null && (this.scene === 'celebration' || this.scene === 'interval' || this.scene === 'after');
  }

  /**
   * The Celebration a resumed late Claim's Check interrupted: the round's win among the Claims decided before that Check,
   * rebuilt as a resumed Celebration is (its music the kind's own).
   */
  interruptedCelebration(checkClaimIds: readonly string[]): CelebrationInfo | null {
    const kinds = this.claims.filter((c) => c.status === 'valid' && !checkClaimIds.includes(c.claimId)).map((c) => c.kind);
    if (!kinds.length) return null;
    const kind = roundWin(kinds);
    return this.celebrationOf(kind, this.sceneSinceMs, this.preferredMusic(kind));
  }

  /** The Game as this show holds it, in the shape `replayJournal` produces from its journal. */
  record(): GameRecord {
    return {
      gameId: this.gameId,
      seq: this.journalSeq,
      cardsInPlay: this.cardsInPlayText,
      ...(this.liveCards ? { liveCards: this.liveCards } : {}),
      settings: this.settingsInJournal ? this.recordSettings() : null,
      scene: this.scene,
      sceneSinceMs: this.sceneSinceMs,
      intro: this.intro ? { round: this.intro.round, kind: this.intro.kind, cardType: this.intro.cardType, side: this.intro.side, ...(this.intro.fromBreak ? { fromBreak: introBreakOf(this.intro.fromBreak) } : {}), ...(this.intro.welcome ? { welcome: true as const } : {}) } : null,
      ...(this.scene === 'interval' && this.breakEndMs != null ? { intervalEndMs: this.breakEndMs, ...(this.breakEndAuto ? { intervalEndByAuto: true as const } : {}) } : {}),
      claims: this.claims.map((c): RecordedClaim => ({
        claimId: c.claimId, round: c.round, cardId: c.cardId, kind: c.kind, position: c.position, atMs: c.atMs,
        verdict: c.status === 'valid' || c.status === 'invalid' || c.status === 'discarded' ? c.status : null,
        ...(c.status === 'reviewing' ? { reviewing: true as const } : {}),
        ...(this.journaledReveals.get(c.claimId) ? { revealed: this.journaledReveals.get(c.claimId) } : {}),
      })),
      checkClaimIds: this.scene === 'check' ? [...(this.batch?.claimIds ?? [])] : [],
      checkFromCelebration: this.scene === 'check' && this.batch?.celebration != null,
      claimCount: this.claimCount,
      winners: this.winners.map((w) => ({ ...w })),
      ...(this.winnerBook ? { winnerBook: structuredClone(this.winnerBook) } : {}),
      prizesRevealed: this.prizesRevealed.map((r) => ({ ...r })),
      playedBefore: [...this.playedBefore],
      ...(this.hooksBefore.length ? { hooksBefore: this.hooksBefore.map((h) => ({ ...h })) } : {}),
      ...(Object.keys(this.musicNext).length ? { musicNext: { ...this.musicNext } } : {}),
      round: !this.roundInJournal ? null : {
        ...(this.cardsAtShuffle !== undefined ? { cardsAtShuffle: this.cardsAtShuffle } : {}),
        number: this.round.number,
        kind: this.round.kind,
        cardType: this.round.cardType,
        side: this.round.side,
        queue: [...this.queue],
        phaseSeed: this.phaseModel.seed,
        startedAtMs: this.round.startedAtMs,
        targetEndMs: this.round.targetEndMs,
        position: this.position,
        climbingTo: this.phaseModel.kind,
        climbFrom: this.phaseModel.start,
        landings: this.landings.map(({ position, songId, atMs, undone, hookId, spared }) => ({ position, songId, atMs, undone, ...(spared ? { spared } : {}), ...(hookId != null ? { hookId } : {}) })),
        shuffleSeed: this.shuffleSeed,
        shuffleAttempts: this.shuffleAttempts,
        drumSeed: this.drumSeed,
        ...(this.finale ? { finale: { cardIds: [...this.finale.cardIds], ...(this.finale.byHand ? { byHand: true as const } : {}) } } : {}),
      },
    };
  }

  journalSettings(): JournalSettings {
    const { nextRecipe: _testOnly, volumes: _kept, ...rest } = this.game;
    // Older cloud validators require the nullable field. It is never consulted on replay.
    const settings = { ...rest, phaseOverride: null, autoSounds: { ...this.game.autoSounds } };
    // Absent until this Game set them, so a fresh Game still takes the plan's (D139).
    if (!this.volumesSet) return settings;
    // Keep an older mix in its original form until the first fader edit.
    const volumes = this.volumesMovedAt === null && this.journaledVolumes
      ? this.journaledVolumes : { ...this.volumes, scale: 'unity' as const };
    return { ...settings, volumes: { ...volumes } };
  }

  /** The settings as the journal has them: the volumes as last journaled (a slider still moving isn't yet). */
  recordSettings(): JournalSettings {
    const { volumes: _live, ...settings } = this.journalSettings();
    return this.journaledVolumes ? { ...settings, volumes: { ...this.journaledVolumes } } : settings;
  }

  /** Settings that carry volumes (the constructor's, a journal's): the sliders take them, the settings drop them. */
  takeVolumes(settings: GameSettings) {
    const given = settings.volumes;
    delete settings.volumes;
    if (!given) return;
    // A slider saved under its old key (`voices`, before 5 Dec 2026) is today's (`chime`); anything else unknown is left out.
    this.volumes = unityVolumes(given);
    this.volumesSet = true;
    this.journaledVolumes = given.scale === 'unity' ? { ...given } : knownVolumes(given);
    this.pushVolumes();
  }

  /** The sliders and the sounds switched off, for the runtime's gains. */
  pushVolumes() {
    this.out.push({ type: 'volumes', volumes: { ...this.volumes }, autoSounds: { ...this.game.autoSounds } });
  }

  /**
   * A journal's settings over the Game's: its sounds through autoSoundsOf (a journal from before D237 has only the old
   * `finalLapStinger` and `voicesOn`, which the Game no longer keeps), its volumes to the sliders. A journal from before
   * U205 also has the Hold music switch and delay, one from before whats-left 1.2 its own round count, one from before
   * D335 the Phase's «songs until a winner» guess, and one from before D387 the final Phase's auto-advance switch: ignored.
   */
  takeSettings(settings: JournalSettings) {
    const { finalLapStinger: _old, voicesOn: _oldVoices, holdMusicOn: _oldSwitch, holdMusicAfterSec: _oldDelay, roundsTotal: _oldCount, phaseOverride: _oldPhase, songsUntilWinner: _oldGuess, autoAdvanceFinal: _oldFinal, ...rest } = settings;
    this.game = { ...this.game, ...rest, autoSounds: autoSoundsOf(settings) };
    this.takeVolumes(this.game);
  }

  /** The drum after a resume: the songs not yet played and the last landing (under the pointer), in the round's
   * drum order (D237). */
  drumResetEffect(position: number): DrumResetEffect {
    const last = position >= 0 ? this.queue[position] : undefined;
    const ids = this.drumIds(position);
    return last == null ? { type: 'drumReset', ids } : { type: 'drumReset', ids, selectId: last };
  }

  /** The drum's cards at `position`: the songs still to play and the last landing (none before the first), in the
   * round's drum order (D237), as a phone lays them out. Back and a cancelled Spin put a card back at its place in it. */
  drumIds(position: number): number[] {
    const shown = new Set(this.queue.slice(Math.max(0, position)));
    return drumOrder(this.queue, this.drumSeed).filter((id) => shown.has(id));
  }

  /**
   * The lock mirror (D234): one console at a time holds a two-level button. Another console's press meanwhile is refused
   * `busy` (the first holder keeps it), and a release that isn't the holder's, of that button, is ignored. The holder's
   * own press again (the other button) takes over. It clears by itself after TWO_LEVEL.timeoutSec.
   */
  /**
   * The two-level button a command belongs to (D234's lock): Pausa is Parlem's (`hold`), Suspens Aguanta's (`stay`),
   * a Check's reveal and «Seguides» «Destapa»'s (`reveal`, D368); a `hold` is the button of the mode it enters, and its
   * tap off (or a toggle while holding) the current mode's. In a Check a `hold` is always Parlem's.
   */
  twoLevelButtonOf(c: Command): TwoLevelButton | null {
    // Parlem's chime switch («Anunci», 5 Dec 2026) sits on Parlem's button.
    if (c.cmd === 'pause' || c.cmd === 'setAnnounce') return 'hold';
    if (c.cmd === 'suspense') return 'stay';
    if (c.cmd === 'checkNext' || c.cmd === 'checkAuto') return 'reveal';
    if (c.cmd === 'hold' && this.scene === 'check') return 'hold';
    if (c.cmd !== 'hold') return null;
    if (c.duck !== undefined && c.on !== false) return c.duck ? 'hold' : 'stay';
    const holding = this.status === 'hold' && this.hold != null;
    if (c.on === false || (c.on === undefined && holding)) return holding && this.hold?.ducked === false ? 'stay' : 'hold';
    return 'hold';
  }

  twoLevelHold(reqId: string, button: TwoLevelButton, on: boolean, clientId: string) {
    const held = this.twoLevelHeld;
    if (on) {
      if (held && held.clientId !== clientId) return this.reject(reqId, 'twoLevelHold', 'busy', `held by ${held.clientId}`);
      this.twoLevelHeld = { button, clientId, sinceMs: this.env.nowMs(), until: this.env.now() + TWO_LEVEL.timeoutSec[button] };
    } else if (held?.clientId === clientId && held.button === button) this.twoLevelHeld = null;
  }

  /**
   * A console's pad opened, changed or closed (Q33): one open pad at a time, as D234's lock keeps one holder. Another
   * console's while one is open is refused `busy` (quietly: that console asks again once the state shows none); a close
   * that isn't the holder's is ignored. Each say-so of the holder's moves its timeout on (PAD_OPEN.timeoutSec); another
   * pad on the same console starts afresh.
   */
  setPadOpen(reqId: string, pad: ConsolePad | null, ready: boolean, clientId: string) {
    const open = this.padOpen;
    if (pad === null) {
      if (open?.clientId === clientId) this.padOpen = null;
      return;
    }
    if (open && open.clientId !== clientId) return this.reject(reqId, 'padOpen', 'busy', `pad open on ${open.clientId}`);
    const until = this.env.now() + PAD_OPEN.timeoutSec;
    this.padOpen = open?.pad === pad ? { ...open, ready, until } : { pad, clientId, ready, presses: 0, sinceMs: this.env.nowMs(), until };
  }

  /**
   * The open pad's big button, pressed from another console (Q34: the Mac app's Wii remote, whose A the tablet's pad
   * would take): counted in the state (`padOpen.presses`), and the pad's console runs the press its own A would.
   */
  pressPad(reqId: string) {
    const open = this.padOpen;
    if (!open) return this.reject(reqId, 'padPress', 'invalid', 'no pad is open');
    if (!open.ready) return this.reject(reqId, 'padPress', 'notReady', `the ${open.pad} pad can't send yet`);
    open.presses += 1;
  }

  /** The sound test (D229): one kind at a time; the runtime plays it at its slider's level. */
  private lastTestOpener?: number;
  setSoundTest(kind: SoundTestKind | null) {
    if ((this.soundTest?.kind ?? null) === kind) return;
    // Auditions never consume a draw from the Game's shuffle or transition stream.
    const songIds = kind ? secureShuffle(this.catalog.keys()) : [];
    if (kind === 'songs' || kind === 'songsParlem' || kind === 'check' || kind === 'finalLap') {
      if (songIds.length > 1 && songIds[0] === this.lastTestOpener) songIds.push(songIds.shift()!);
      this.lastTestOpener = songIds[0];
    }
    // At the doors the test takes over from the doors' music (the runtime stops it), which comes back after it (D366).
    if (kind && !this.soundTest) {
      this.stopChime();
      this.endThrow(0.04);
      this.releasePad({ land: false });
      if (this.doorsMusic()) this.bed = null;
    }
    this.out.push({ type: 'soundTest', kind, songIds, parlemDb: this.parlemDb() });
    this.soundTest = kind ? { kind, sinceMs: this.env.nowMs() } : null;
  }

  /** The doors play the break playlist (D366), on the doors' slider, from the unlock until the night starts; ducked while
   * Parlem is on there (Q13). */
  startDoorsMusic() {
    this.startPlaylist('breaks');
  }

  doorsMusic(): boolean {
    return this.scene === 'before' && this.bed === 'interval';
  }

  /**
   * Real Pausa by itself (D366), as when a presenter turns it on (the pause set, «Tornem de seguida»): only a show page
   * restarted mid-round or mid-Check, and Back of a first landing that built out of Pausa. A or «Següent» ends it into
   * the next song.
   */
  autoPausa() {
    if (this.pause || this.pausing) return;
    this.setPause(true);
  }

  /**
   * The safety net (D366, the user: "Put the music back", with a switch to turn it off): silence the show did not ask
   * for (the runtime's watchdog) or nothing left to play (the next song failed to load with nothing playing). The
   * consoles get an alert either way (`musicAlert`). With the net on, music comes back: in a round the last landed
   * song from its hook (under the Hold's duck if Parlem is on; it loops if left playing), or before any landing the
   * round's intro; at the doors, a round's intro, the Descans and the end that scene's own music. Never Pausa.
   */
  silence(kind: 'silence' | 'loadFailed', songId: number | null = null) {
    this.musicAlert = { kind, sinceMs: this.env.nowMs(), song: songId != null ? this.songRef(songId) : null };
    if (this.game.safetyNet === false) return;
    if (this.scene === 'before' || this.scene === 'roundStart' || this.scene === 'interval' || this.scene === 'after') return this.sceneMusicAgain();
    const last = this.position >= 0 ? this.queue[this.position] : null;
    if (last != null && this.replayFromHook(last, this.env.now() + 0.05)) {
      if (this.status === 'idle') this.status = 'playing';
      return;
    }
    // No landed song yet (or it isn't decoded): the round's intro.
    this.startIntroMusic(this.env.now());
  }

  /** The runtime's watchdog heard nothing for two checks (main.ts): what the machine thinks plays didn't. */
  silenceHeard(): Effect[] {
    if (this.status === 'locked' || this.pause || this.transition || this.suspense || this.pending) return this.flush();
    // After Panic: silence asked for, until something plays again (Parlem on it keeps it, D366).
    // A sound check deliberately leaves gaps between samples. Never restart the entrance playlist behind it.
    if (this.silenceAsked || this.soundTest) return this.flush();
    this.silence('silence');
    this.emitState();
    return this.flush();
  }

  /** The doors', the intro's, the Descans' or the end's music again (its player had stopped). */
  sceneMusicAgain() {
    const now = this.env.now();
    if (this.scene === 'roundStart') {
      this.startIntroMusic(now);
      return;
    }
    // Recover the playlist that was actually selected, including Background music.
    this.startPlaylist(this.bed === 'interval' ? this.bedSet : this.scene === 'after' ? 'end' : 'breaks');
  }

  /** One automatic sound on or off (D237): applied at once, journaled with the settings. */
  setAutoSound(key: AutoSound, on: boolean) {
    this.game.autoSounds = { ...this.game.autoSounds, [key]: on };
    this.pushVolumes();
    this.journal({ kind: 'settings.changed', settings: this.journalSettings() });
  }

  /** One slider (D139): applied at once, journaled once the sliders are still. */
  setVolume(key: VolumeKey, percent: number) {
    this.volumes[key] = Math.min(percent, FADER_MAX_PERCENT);
    this.volumesSet = true;
    this.volumesMovedAt = this.env.now();
    this.pushVolumes();
    if (key === 'songsParlem' && this.pause?.music === 'pausa')
      this.out.push({ type: 'setLevel', set: 'pausa', db: this.setLevelDb('pausa'), seconds: INTERVAL.volumeGlideSec });
    // The song under Parlem follows its slider at once.
    if (key === 'songsParlem' && !this.pause && this.checkParlem) this.out.push({ type: 'checkTalk', db: this.parlemDb(), seconds: INTERVAL.volumeGlideSec });
    if (key === 'songsParlem' && !this.pause && this.status === 'hold' && this.hold?.ducked && this.current && !this.holdMusic) {
      this.out.push({ type: 'duck', db: this.parlemDb(), seconds: INTERVAL.volumeGlideSec });
    }
    // The doors', the Break's and the end's music under Parlem follows it too (F32, Q13).
    if (key === 'songsParlem' && !this.pause && !this.soundTest && this.sceneTalking() && this.bedSet !== 'pausa') this.out.push({ type: 'setLevel', set: this.bedSet, db: this.setLevelDb(), seconds: INTERVAL.volumeGlideSec });
  }

  /** How far Parlem ducks the song: its slider (D139; the default is the tuned −14 dB). */
  parlemDb(): number {
    // A Pause has its own channel. Never attenuate it again on behalf of the saved scene.
    return this.pause ? 0 : volumeDb(this.volumes.songsParlem);
  }

  /** Append an entry to the Game journal: the runtime keeps it, remotes may keep a copy. */
  journal(body: JournalEntryBody, atMs = this.env.nowMs()) {
    const entry: JournalEntry = { ...body, gameId: this.gameId, seq: ++this.journalSeq, atMs };
    this.night.observe(entry);
    if ('settings' in body && body.settings?.volumes) this.journaledVolumes = { ...body.settings.volumes };
    if ('settings' in body) this.settingsInJournal = true;
    if (body.kind === 'round.started' || body.kind === 'round.resumed') {
      this.roundInJournal = true;
      this.cardsAtShuffle = body.kind === 'round.started' ? this.cardsInPlayText : body.cardsAtShuffle;
    }
    this.out.push({ type: 'journal', entry });
    this.emit({ type: 'journal.entry', entry });
  }

  private setDetection(edition: string, enabled: boolean) {
    this.liveCards = {
      edition, enabled, since: this.journalSeq + 1,
      seen: this.liveCards?.seen ?? [], excluded: this.liveCards?.excluded ?? [],
      ...(this.liveCards?.inferred ? { inferred: this.liveCards.inferred } : {}),
    };
    const joined = enabled && this.admitSupported(this.liveCards);
    this.saveCards();
    if (joined) this.cardsChanged();
  }

  private saveCards(recovered = false) {
    this.journal({ kind: 'cards.set', ranges: this.cardsInPlayText, ...(recovered ? { recovered: true as const } : {}), ...(this.liveCards ? { liveCards: this.liveCards } : {}) });
  }

  private excludeCards(ids: number[]) {
    if (!this.liveCards) return;
    const excluded = [...new Set(ids)].filter((id) => id > 0 && id <= PUBLIC_FEED.maxCardNumber).sort((a, b) => a - b);
    const restored = excluded.length < this.liveCards.excluded.length;
    this.liveCards = { ...this.liveCards, excluded };
    if (this.liveCards.inferred) {
      const blocked = new Set(excluded);
      this.liveCards.inferred = this.liveCards.inferred.filter(id => !blocked.has(id));
      if (!this.liveCards.inferred.length) delete this.liveCards.inferred;
    }
    // Undoing a manual exclusion can give a pending phone its first neighbour.
    if (restored && this.liveCards.enabled) this.admitSupported(this.liveCards);
  }

  /** The link can replay the whole observation set. Only printed numbers enter the journal. This
   * updates the cards used by future landings, never runs a Check or draws another Queue. */
  followCards(message: FollowedCards): Effect[] {
    const live = this.liveCards;
    if (!live?.enabled || this.rehearsal || this.scene === 'after' || message.gameId !== this.gameId ||
        message.since !== live.since || message.edition !== live.edition || message.edition !== this.plan?.edition) return [];
    const seen = new Set(live.seen);
    const cards = [...new Set(message.cards)].filter((id) => !seen.has(id) && this.printedTypes.has(id));
    if (!cards.length) return [];
    const added = this.supportedAdditions(live, cards);
    const next = includeFollowed(live, this.cardsInPlayText, cards, added);
    if (next.cardsInPlay.length > COMMANDS.setCardsInPlay.ranges.maxLength) {
      return [{ type: 'log', level: 'warn', message: 'followed cards exceed the cards in play limit' }];
    }
    const joined = next.cardsInPlay !== this.cardsInPlayText;
    this.liveCards = next.liveCards;
    if (joined) this.setCards(next.cardsInPlay);
    this.journal({ kind: 'cards.followed', cards, added });
    if (joined) this.cardsChanged();
    this.emitState();
    return this.flush();
  }

  private supportedAdditions(live: LiveCards, cards: readonly number[]) {
    const active = new Set(this.cardsInPlay);
    const seen = [...live.seen, ...cards];
    return supportedCards(seen, live.excluded, id => this.printedTypes.get(id)).filter(id => !active.has(id));
  }

  private admitSupported(live: LiveCards): boolean {
    const added = this.supportedAdditions(live, []);
    if (!added.length) return false;
    const next = includeFollowed(live, this.cardsInPlayText, [], added);
    if (next.cardsInPlay.length > COMMANDS.setCardsInPlay.ranges.maxLength) {
      this.out.push({ type: 'log', level: 'warn', message: 'followed cards exceed the cards in play limit' });
      return false;
    }
    this.liveCards = next.liveCards;
    this.setCards(next.cardsInPlay);
    return true;
  }

  /**
   * Merge cards into the cards in play (D234's «Cartrons venuts»): two consoles adding at once keep both. Refused whole
   * when a number isn't printed (`detail`: those numbers, as ranges), or when the merged list would no longer fit in a
   * `cards.set` (setCardsInPlay's limit, which the cloud's journal check keeps too). Journaled as `cards.set` with the
   * merged list, only when something joined.
   */
  addCards(reqId: string, ranges: string) {
    const ids = this.typedCards(reqId, 'addCardsInPlay', ranges);
    if (!ids) return;
    const have = new Set(this.cardsInPlay);
    const added = ids.filter((id) => !have.has(id));
    const merged = formatCardRanges([...this.cardsInPlay, ...added].sort((a, b) => a - b));
    if (added.length && merged.length > COMMANDS.setCardsInPlay.ranges.maxLength) {
      return this.reject(reqId, 'addCardsInPlay', 'invalid', `the cards in play would no longer fit in ${COMMANDS.setCardsInPlay.ranges.maxLength} characters`);
    }
    this.cardsLastAdd = { reqId, added: formatCardRanges(added), alreadyIn: formatCardRanges(ids.filter((id) => have.has(id))) };
    if (!added.length) return;
    this.setCards(merged);
    this.manualField = true;
    if (this.liveCards) this.excludeCards(this.liveCards.excluded.filter((id) => !ids.includes(id)));
    this.saveCards();
    this.cardsChanged();
  }

  /**
   * Take cards out of the cards in play («Cartrons venuts»' «Treu»: one entered by mistake): only the typed ones, so two
   * consoles at once keep each other's changes. Refused whole as `addCards` is (bad ranges, no numbers, a number that
   * isn't printed: a slip like 4500 for 450), or when what is left would no longer fit in a `cards.set` (a range split in
   * two grows). Typed numbers not in play are fine (`cards.lastRemove` names them). Journaled as `cards.set` with what is
   * left ("" once none are), only when something was taken out; the round's Phase follows, as for any change.
   */
  removeCards(reqId: string, ranges: string) {
    const ids = this.typedCards(reqId, 'removeCardsInPlay', ranges);
    if (!ids) return;
    const typed = new Set(ids);
    const have = new Set(this.cardsInPlay);
    const removed = ids.filter((id) => have.has(id));
    const left = formatCardRanges(this.cardsInPlay.filter((id) => !typed.has(id)));
    if (removed.length && left.length > COMMANDS.setCardsInPlay.ranges.maxLength) {
      return this.reject(reqId, 'removeCardsInPlay', 'invalid', `the cards in play would no longer fit in ${COMMANDS.setCardsInPlay.ranges.maxLength} characters`);
    }
    this.cardsLastRemove = { reqId, removed: formatCardRanges(removed), notIn: formatCardRanges(ids.filter((id) => !have.has(id))) };
    if (this.liveCards) {
      const exclude = this.liveCards.enabled ? ids : removed;
      if (exclude.length) this.cardsLastRemove.excluded = formatCardRanges(exclude);
      const before = this.liveCards.excluded;
      this.excludeCards([...before, ...exclude]);
      if (!removed.length && before.length === this.liveCards.excluded.length) return;
    } else if (!removed.length) return;
    this.manualField = true;
    if (removed.length) this.setCards(left);
    this.saveCards();
    if (removed.length) this.cardsChanged();
  }

  /** The cards an add or a remove names, sorted; null once it is refused `invalid`: ranges that can't be read, none, or
   * numbers that aren't printed (`detail`: those numbers, as ranges). */
  typedCards(reqId: string, cmd: 'addCardsInPlay' | 'removeCardsInPlay', ranges: string): number[] | null {
    let ids: number[];
    try {
      ids = parseCardRanges(ranges);
    } catch (error) {
      this.reject(reqId, cmd, 'invalid', error instanceof Error ? error.message : String(error));
      return null;
    }
    if (!ids.length) {
      this.reject(reqId, cmd, 'invalid', 'no card numbers');
      return null;
    }
    const unknown = this.unknownCards(ids);
    if (unknown.length) {
      this.reject(reqId, cmd, 'invalid', formatCardRanges(unknown));
      return null;
    }
    return ids;
  }

  /** The cards in play changed: the round in play's Phase follows them. Out of play (F73) they are the round after's
   * (the state's `cards.validCount`), and the ended round's Phase stays as it ended: the next Shuffle builds the new one. */
  cardsChanged() {
    if (this.outOfPlay() || this.finale) return;
    this.rebuildPhase();
    this.heatChanged('cards');
    this.rescheduleAuto();
  }

  /** Set the cards in play from their ranges; throws on bad ranges and leaves them as they were. */
  setCards(ranges: string) {
    const parsed = parseCardRanges(ranges);
    this.cardsInPlay = parsed;
    this.cardsInPlayText = ranges;
  }

  // ------------------------------------------------------------------------------------- Next
  next(reqId: string | null) {
    if (this.suspense) return this.releaseSuspense(reqId);
    if (this.transition || this.pending) return this.reject(reqId, 'next', 'busy');
    const targetPos = this.position + 1;
    if (targetPos >= this.queue.length) return this.reject(reqId, 'next', 'endOfQueue');
    const songId = this.queue[targetPos];
    // From a Line's Celebration, back to the round.
    if (this.scene === 'celebration') this.leaveCelebration();
    if (this.status === 'hold') this.leaveHold(0.4);
    // A song left playing (D239) plays on from where it is, as on leaving Aguanta.
    if (this.loop?.purpose === 'stay') this.loop = null;
    // A song still decoding, or the Shuffle still animating: it starts as soon as both are done.
    if (!this.env.isDecoded(songId) || this.shuffleRunning()) {
      this.pending = { reqId, songId, targetPos };
      this.prefetch();
      return;
    }
    this.beginTransition(reqId, songId, targetPos);
  }

  /**
   * The transition into `songId` a press at `now` plans: the planner's call, with what the machine and the audio stores
   * have then, and nothing else changed (the press and the coming Spin's preview share it, F17).
   * @returns null while the song is not decoded
   */
  planInto(songId: number, now: number, seed: number, id: string): { planned: Plan | PlanError; A: { songId: number } | null } | null {
    const analysis = this.env.analysis(songId);
    if (!analysis) return null;
    const cur = this.current;
    const aAnalysis = cur ? this.env.analysis(cur.songId) : null;
    const A = cur && aAnalysis && cur.endCtx > now + ENGINE.minOutgoingTailSec
      ? { songId: cur.songId, analysis: aAnalysis, deck: cur, landedDownbeatIndex: cur.landedDownbeatIndex, signatures: this.env.signatures?.(cur.songId) ?? null }
      : null;
    // The hook prepareNext chose, unless the Phase or the landings changed it since.
    const chosen = this.hookFor(songId, analysis);
    const blend = A && chosen ? this.env.blend?.(A.songId, chosen.id) ?? null : null;
    const planner = this.env.plan ?? planTransition;
    const planned = planner({
      now,
      A,
      B: { songId, analysis, stems: this.env.stems?.(songId) ?? null, blend, signatures: this.env.signatures?.(songId) ?? null },
      hookOverride: chosen,
      phase: PHASES[this.phaseName()],
      spin: this.spin(),
      // Mid-round with no song leaving: a quick start. A round's first song keeps its long build.
      quickStart: this.position >= 0 ? { music: this.holdMusic || this.bed != null } : null,
      history: this.history,
      rng: seededRandom(seed),
      // An override that is not a recipe id is ignored, as the planner would ignore it.
      recipeOverride: RECIPE_IDS.find((r) => r === this.game.nextRecipe) ?? null,
      kind: 'next',
      id,
    });
    return { planned, A };
  }

  /** The next transition's seed (spinSeed), drawn when first needed. */
  nextSpinSeed(): number {
    this.spinSeed ??= Math.floor(this.env.random() * 2 ** 32) >>> 0;
    return this.spinSeed;
  }

  /**
   * The coming Spin (F17): the transition a press would plan, at auto-advance's press when one is scheduled, else now,
   * published (`comingSpin`) only while a press would start a Spin from the song playing in a round. The press then
   * plans with the same seed and inputs, so it plays that plan (a press now a loop's tick after the preview: the same
   * landing unless one of A's downbeats left its reach in between). A press now lands on the next of the playing song's
   * phrase boundaries in reach, which moves on as the song plays: its landings ahead are worked out once (comingLands),
   * and checked at every tick against the plan a press now would get; only when they stop being right (the inputs
   * changed: a landing, a decode, the Pace, a loop's jump) are they worked out and sent again.
   */
  previewSpin(now: number) {
    const was = this.comingSpin;
    const coming = this.comingSpinAt(now, was);
    if (coming === was) return;
    this.comingSpin = coming;
    if (!sameComing(coming, was)) this.emitState();
  }

  /** The coming Spin at `now`: `was` while it is still right, else worked out again (null when no press would Spin). */
  comingSpinAt(now: number, was: Show['comingSpin']): Show['comingSpin'] {
    if (this.scene !== 'play' || !this.current || this.transition || this.pending || this.suspense || this.pause) return null;
    if (this.status !== 'playing' && this.status !== 'hold') return null;
    const songId = this.queue[this.position + 1];
    if (songId == null || !this.env.isDecoded(songId) || this.shuffleRunning()) return null;
    const pressAt = this.status === 'playing' && this.timers.autoAt != null ? Math.max(now, this.timers.autoAt) : null;
    const landAt = (t: number): number | null => {
      const result = this.planInto(songId, t, this.nextSpinSeed(), 'preview');
      return result && !('error' in result.planned) ? result.planned.T : null;
    };
    const T = landAt(pressAt ?? now);
    if (T == null) return null;
    if (pressAt != null) return was?.pressAt === pressAt && sameT(was.lands[0]?.T, T) ? was : { pressAt, lands: [{ from: pressAt, T }] };
    if (was && was.pressAt == null && sameT(landsAt(was.lands, now), T)) return was;
    // The song's own clock holds until its end, or a loop's next jump back.
    const cur = this.current;
    const until = Math.min(now + COMING_SPIN.aheadSec, cur.endCtx, this.loop?.songId === cur.songId ? this.loop.nextAt : Infinity);
    return { pressAt: null, lands: comingLands(now, until, T, landAt) };
  }

  beginTransition(reqId: string | null, songId: number, targetPos: number) {
    const now = this.env.now();
    if (!this.env.analysis(songId)) return this.reject(reqId, 'next', 'notReady');
    // The seed the coming Spin's preview planned with (F17); a new one for the transition after.
    const seed = this.nextSpinSeed();
    this.spinSeed = null;
    const id = `tr-${++this.transitionCount}`;
    const into = this.planInto(songId, now, seed, id);
    this.nextHook = null;
    this.blendRequested = '';
    if (!into) return this.reject(reqId, 'next', 'notReady');
    const { planned, A } = into;
    this.comingSpin = null;
    if ('error' in planned) return this.reject(reqId, 'next', 'planFailed', planned.error);
    this.startPlaying();
    const plan: ShowPlan = { ...planned, seed, reqId, targetPos };
    this.game.nextRecipe = null;
    this.transition = {
      id,
      reqId,
      songId,
      targetPos,
      plan,
      spinStart: plan.spinStart,
      T: plan.T,
      fromSongId: A ? A.songId : null,
      aExitStart: plan.a?.exitStart ?? null,
      fromHoldMusic: this.holdMusic || this.bed != null,
      afterLanding: null,
      before: A ? null : this.musicNow(),
    };
    // Without a usable outgoing song (it ran out), the runtime fades whatever is left of it.
    if (!A) this.current = null;
    this.status = 'transition';
    this.hold = null;
    this.timers = { autoAt: null };
    const removeId = this.position >= 0 ? this.queue[this.position] : null;
    // Hold music, or the Interval's or Celebration's music, gives way to the build.
    const spinSeed = drumSpinSeed(seed);
    // Whether the drum fakes out (F61): more often the hotter the round, from the private plan seed, so the public spinSeed
    // and the outcome never tell the Phase.
    const fakeOut = fakeOutOf({ seed, phase: plan.phase, durationSec: plan.D });
    this.silenceAsked = false;
    this.out.push({ type: 'startTransition', plan, fromHoldMusic: this.holdMusic || this.bed != null, drum: { removeId, targetId: songId, minLaps: 1, seed: spinSeed, fakeOut } });
    this.bed = null;
    // A "final lap" fanfare as the drum starts, once per climb (towards the Line, then the Bingo), the
    // first time the Phase reaches ENGINE.finalLapStingerPhase, and never before ENGINE.finalLapMinSongs songs of the
    // climb have landed (the climb's songs before this Spin's: its positions from phaseModel.start up to targetPos − 1).
    // Never over a quick start (plan/starts.ts): it is as long as the whole Spin, so the next Spin plays it.
    const climb = this.phaseModel.kind;
    const reached = PHASE_RANK[plan.phase] >= PHASE_RANK[ENGINE.finalLapStingerPhase] && targetPos - this.phaseModel.start >= ENGINE.finalLapMinSongs;
    if (this.game.autoSounds.finalLap && reached && !(plan.recipe in START_SPECS) && !this.stingerClimbs.has(climb)) {
      this.stingerClimbs.add(climb);
      this.out.push({ type: 'sfx', name: ENGINE.finalLapStinger, at: plan.spinStart + 0.05, volume: 'finalLap' });
    }
    this.holdMusic = false;
    this.emit({
      type: 'transition.scheduled',
      id,
      reqId,
      from: A ? A.songId : null,
      to: songId,
      position: targetPos,
      phase: plan.phase,
      recipe: plan.recipe,
      recipeName: plan.recipeName,
      exit: plan.exit,
      shape: plan.shape,
      spinStartAtMs: this.env.toEpochMs(plan.spinStart),
      exitAtMs: this.env.toEpochMs(plan.a?.stopAt ?? plan.T),
      landAtMs: this.env.toEpochMs(plan.T),
      durationMs: Math.round(plan.D * 1000),
      hookId: plan.hook.id,
      bpm: plan.b.bpm ?? null,
      drum: { removeId, targetId: songId, minLaps: 1 },
      spinSeed,
      fakeOut,
    });
  }

  // ---------------------------------------------------------------------------------- Suspense
  // The presenters hold the next transition open: A exits, a loop on B's grid builds bar by bar and the drum
  // coasts, until Next (or `suspense` off) releases it onto the next free bar line. Never automatic.
  /**
   * A Suspense from the song playing (or from Hold music). During a Spin (D176, D177: A held, then B) the Spin becomes
   * the Suspense, with its own id, song and hook: while A's exit hasn't started, over A (A comes back up and plays on); after
   * it, A's exit plays out and the build runs on B's grid; in the Spin's last moment B lands, into Aguanta (B is held).
   */
  startSuspense(reqId: string | null) {
    if (this.suspense) return;
    if (this.pending) return this.reject(reqId, 'suspense', 'busy');
    const spin = this.transition;
    const now = this.env.now();
    if (spin && spin.T - now < HOLD.cancelMinSec) {
      spin.afterLanding = 'stay';
      return;
    }
    const targetPos = spin ? spin.targetPos : this.position + 1;
    if (targetPos >= this.queue.length) return this.reject(reqId, 'suspense', 'endOfQueue');
    const songId = spin ? spin.songId : this.queue[targetPos];
    const analysis = this.env.analysis(songId);
    if (!analysis) return this.reject(reqId, 'suspense', 'notReady');
    const fromStay = !spin && this.status === 'hold' && this.hold?.ducked === false && this.current != null && !this.holdMusic;
    if (!spin && this.status === 'hold') this.leaveHold(0.4);
    const phase = PHASES[this.phaseName()];
    const cur = this.current;
    // A Spin keeps A while A's exit hasn't started; after it, A leaves as the Spin planned.
    const keepA = !spin || (spin.fromSongId != null && spin.aExitStart != null && spin.aExitStart > now + 0.05 && cur?.songId === spin.fromSongId);
    const aAnalysis = cur && keepA ? this.env.analysis(cur.songId) : null;
    // A plays on under the build, Repeating if it reaches its end (Q9): its seam and when the next one comes.
    const aSeam = cur && aAnalysis ? this.seamOf(cur.songId) : null;
    const A = cur && aAnalysis && aSeam && cur.endCtx > now + ENGINE.minOutgoingTailSec
      ? { songId: cur.songId, analysis: aAnalysis, deck: cur, landedDownbeatIndex: cur.landedDownbeatIndex, repeat: { seam: aSeam, firstAt: seamAt(cur, aSeam, now + REPEAT.aheadSec + 0.05) } }
      : null;
    const seed = spin ? spin.plan.seed : Math.floor(this.env.random() * 2 ** 32) >>> 0;
    // Out of a Suspense the song lands on its best hook (D643), whichever one a Spin it came from had picked.
    const chosen = this.hookFor(songId, analysis, { suspense: true, minTailSec: 12 });
    this.nextHook = null;
    this.blendRequested = '';
    const B = { songId, analysis };
    // Three songs that could be the next one (D683), when all three can play; a Spin whose song has begun to leave goes on
    // as a build.
    const trio = chosen && (!spin || (keepA && A)) ? this.trioFor(songId, chosen, seed) : null;
    const open = trio ? openTrio({ now, A, ...trio, phase, releaseBy: now + SUSPENSE.autoReleaseSec })
      : spin && !keepA && spin.fromSongId != null
      ? chosen ? suspenseFromExit({ now, plan: spin.plan, B, hook: chosen, phase }) : { error: 'noHook' as const }
      : openSuspense({ now, A, B, phase, rng: seededRandom(seed), history: this.history, hookOverride: chosen });
    if ('error' in open) return this.reject(reqId, 'suspense', 'planFailed', open.error);
    // The Spin had its whoosh.
    if (spin) open.events = open.events.filter((e) => !(e.kind === 'sfx' && e.name === 'whoosh'));
    this.startPlaying();
    const id = spin ? spin.id : `tr-${++this.transitionCount}`;
    const fromHoldMusic = spin ? spin.fromHoldMusic : this.holdMusic || this.bed != null;
    this.transition = null;
    // Over A the drum hovers over a few pending songs, the real next one among them, teased in turn.
    const hover = open.overA ? this.hoverSongs(songId, seed) : [];
    this.suspense = {
      id, reqId, songId, targetPos, open, seed, startedAt: now, autoReleaseAt: now + SUSPENSE.autoReleaseSec, nextBar: 0,
      fromSongId: A ? A.songId : null, fromHoldMusic, hover, teases: 0, fromStay,
      exitedA: !A && cur && spin?.fromSongId === cur.songId ? { ...cur } : null,
      before: A || (cur && spin?.fromSongId === cur.songId) ? null : spin ? spin.before ?? null : this.musicNow(),
    };
    if (open.overA && A) {
      // A plays on, and starts again if it reaches its end, until the release lands B on it.
      this.loop = { songId: A.songId, seam: A.repeat.seam, nextAt: A.repeat.firstAt, until: null, purpose: 'suspense' };
    } else {
      if (!A) this.current = null;
      this.loop = null; // it leaves: a song left playing doesn't start again under what follows
    }
    if (hover.length) this.prefetch();
    this.status = 'transition';
    this.hold = null;
    this.timers = { autoAt: null };
    // A Spin already took the last song off the drum and stopped what played before it.
    const removeId = !spin && this.position >= 0 ? this.queue[this.position] : null;
    // The Spin's build and B's part stop where the Suspense takes over: at once over A, else where A's exit ends.
    const fromSpin = spin ? { keepA: A != null, cutAt: A ? now : open.loopStart } : undefined;
    this.silenceAsked = false;
    this.out.push({ type: 'startSuspense', open, fromHoldMusic: !spin && fromHoldMusic, drum: { removeId, targetId: songId }, ...(fromSpin ? { fromSpin } : {}) });
    this.bed = null;
    this.holdMusic = false;
    this.emit({
      type: 'suspense.started',
      id,
      reqId,
      ...(spin ? { fromSpin: true as const } : {}),
      from: spin ? spin.fromSongId : A ? A.songId : null,
      to: songId,
      position: targetPos,
      phase: phase.name,
      spinStartAtMs: this.env.toEpochMs(open.spinStart),
      exitAtMs: this.env.toEpochMs(open.loopStart),
      autoReleaseAtMs: this.env.toEpochMs(now + SUSPENSE.autoReleaseSec),
      drum: { removeId, targetId: songId },
    });
    this.tickSuspense(this.suspense, now);
  }

  /** Schedule the loop's bars just ahead of time, and release it when it has run long enough. */
  tickSuspense(s: SuspenseState, now: number) {
    if (now >= s.autoReleaseAt) {
      this.releaseSuspense(null);
      this.emitState();
      return;
    }
    const { open } = s;
    if (open.trio) {
      const { trio } = open;
      for (let at = soundsAt(trio, s.nextBar); at != null && at - SUSPENSE.scheduleAheadSec <= now; at = soundsAt(trio, s.nextBar)) {
        this.out.push({ type: 'suspenseBar', bar: s.nextBar, events: lookEvents(trio, trio.looks[s.nextBar], trio.looks[s.nextBar - 1]) });
        s.nextBar++;
      }
      return;
    }
    while (barSpan(open, s.nextBar).t0 - SUSPENSE.scheduleAheadSec <= now) {
      const events = suspenseBar(open, s.nextBar);
      const tease = this.teaseFor(s, s.nextBar);
      if (tease) {
        events.push(...tease.events);
        // The drum sways on that card until the next tease takes it elsewhere (a phrase later).
        this.out.push({ type: 'suspenseHover', cardId: tease.songId, at: tease.at, until: tease.at + (open.overA?.phraseSec ?? 0) + 1 });
      }
      this.out.push({ type: 'suspenseBar', bar: s.nextBar, events });
      s.nextBar++;
    }
  }

  /**
   * The pending songs a Suspense hovers over: the real next one and up to SUSPENSE.hoverSongs − 1 others still to
   * play this round, in a seeded order (where the real one sits gives nothing away).
   */
  hoverSongs(next: number, seed: number): number[] {
    const rng = seededRandom(seed ^ 0x68e31da4);
    const pending = this.queue.slice(this.position + 2);
    const others: number[] = [];
    while (others.length < SUSPENSE.hoverSongs - 1 && pending.length) others.push(...pending.splice(Math.floor(rng() * pending.length), 1));
    const all = [next, ...others];
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [all[i], all[j]] = [all[j], all[i]];
    }
    return all;
  }

  /** Bar `k`'s tease over A, of the next hovered song whose audio is decoded (it is skipped otherwise). */
  teaseFor(s: SuspenseState, k: number): { events: PlanEvent[]; songId: number; at: number; until: number } | null {
    if (!s.open.overA || !s.hover.length) return null;
    const songId = s.hover[s.teases % s.hover.length];
    const analysis = this.env.analysis(songId);
    const hook = songId === s.songId ? s.open.hook : analysis ? this.usableBest(analysis) : null;
    if (!analysis || !hook) return null;
    const tease = suspenseTease(s.open, k, { songId, analysis, hook });
    if (!tease) return null;
    s.teases++;
    return { ...tease, songId };
  }

  releaseSuspense(reqId: string | null) {
    const s = this.suspense;
    if (!s) return;
    const analysis = this.env.analysis(s.songId);
    if (!analysis) return this.reject(reqId, 'suspense', 'notReady'); // never: it was decoded to open
    const now = this.env.now();
    const { trio } = s.open;
    const race = trio ? releaseTrio({ open: s.open, trio, releaseAt: now, firstFree: s.nextBar, id: s.id }) : null;
    const planned = race?.plan ?? releaseSuspense({
      open: s.open,
      releaseAt: now,
      firstFreeBar: s.nextBar,
      B: { songId: s.songId, analysis, signatures: this.env.signatures?.(s.songId) ?? null },
      rng: seededRandom(s.seed ^ 0x5bd1e995),
      id: s.id,
    });
    const plan: ShowPlan = { ...planned, seed: s.seed, reqId: s.reqId, targetPos: s.targetPos };
    this.suspense = null;
    const overLoop = s.open.overA != null && this.current?.songId === s.open.overA.songId;
    // A Trio's song stopped as it opened, and a cancel during the race still brings it back on its own clock (D347).
    const trioA = trio && s.open.a && this.current?.songId === s.open.a.songId ? s.open.a : null;
    if (overLoop && this.loop) this.loop.until = plan.T; // A's Repeat runs up to the landing
    else if (!trioA) this.current = null; // A left as the Suspense opened
    this.transition = {
      id: s.id,
      reqId: s.reqId,
      songId: s.songId,
      targetPos: s.targetPos,
      plan,
      spinStart: plan.spinStart,
      T: plan.T,
      fromSongId: overLoop || trioA ? s.fromSongId : null,
      aExitStart: overLoop ? plan.a?.exitStart ?? null : trioA?.exitStart ?? null,
      fromHoldMusic: s.fromHoldMusic,
      afterLanding: null,
      before: s.before ?? null,
    };
    const spinSeed = drumSpinSeed(s.seed);
    this.out.push({ type: 'startTransition', plan, fromHoldMusic: false, drum: { removeId: null, targetId: s.songId, minLaps: 0, brake: true, seed: spinSeed, fakeOut: null, ...(race ? { trio: { looks: race.looks, gapAt: race.gapAt } } : {}) } });
    this.emit({
      type: 'transition.scheduled',
      id: s.id,
      reqId: reqId ?? s.reqId,
      from: s.fromSongId,
      to: s.songId,
      position: s.targetPos,
      phase: plan.phase,
      recipe: plan.recipe,
      recipeName: plan.recipeName,
      exit: plan.exit,
      shape: plan.shape,
      spinStartAtMs: this.env.toEpochMs(plan.spinStart),
      exitAtMs: this.env.toEpochMs(s.open.loopStart),
      landAtMs: this.env.toEpochMs(plan.T),
      durationMs: Math.round(plan.D * 1000),
      hookId: plan.hook.id,
      bpm: plan.b.bpm ?? null,
      drum: { removeId: null, targetId: s.songId, minLaps: 0 },
      spinSeed,
      fakeOut: null,
    });
  }

  /**
   * Back, Hold or a cancel during an open Suspense: like a cancelled Spin, nothing lands. A stays if its exit had not
   * started (over A's loop it never left). If it had, A comes back on its own clock, as after a cancelled Spin (D347):
   * ducked in the Hold that Back, Parlem or the cancel enter, at full volume for Aguanta (`stay`), and it loops. Only
   * with no outgoing song (the Suspense built out of music) does Hold music take over. A cancel (D144, D145) of a
   * Suspense whose A never left backs the build out (it fades away rather than stops) and goes back to where the
   * Suspense started: Aguanta, or the song playing on.
   */
  cancelSuspense(s: SuspenseState, reason: 'back' | 'hold' | 'cancel', { stay = false }: { stay?: boolean } = {}) {
    const now = this.env.now();
    // Over A, A never left: it plays on from where it is.
    const overLoop = s.open.overA != null && this.current?.songId === s.open.overA.songId;
    const keepOutgoing = overLoop || (s.fromSongId != null && s.open.a != null && s.open.a.exitStart > now + 0.05 && this.current?.songId === s.fromSongId);
    // A left (its exit started, here or in the Spin the Suspense came from): its clock, to bring it back.
    const exited = keepOutgoing ? null : s.fromSongId != null && this.current?.songId === s.fromSongId ? this.current : s.exitedA ?? null;
    const comesBack = exited != null && this.env.analysis(exited.songId) != null;
    if (!keepOutgoing) this.current = null;
    if (this.loop?.purpose === 'suspense') this.loop = null;
    this.suspense = null;
    const lastId = this.position >= 0 ? this.queue[this.position] : null;
    const backOut = reason === 'cancel';
    this.out.push({ type: 'cancelTransition', planId: s.id, keepOutgoing, drum: { insertId: lastId, selectId: lastId, ids: this.drumIds(this.position) }, ...(backOut ? { backOut } : {}) });
    this.emit({ type: 'transition.cancelled', id: s.id, reason, keptOutgoing: keepOutgoing || comesBack, atMs: this.env.toEpochMs(now) });
    if (comesBack && exited) {
      const at = now + HOLD.recueLeadSec;
      this.replay({ ...exited, startCtx: at, offset: exited.offset + (at - exited.startCtx) * exited.rate }, HOLD.recueFadeSec);
      // A Trio's song stopped at the press: a cancel goes back to where the Suspense started all the same (D144, D145).
      if (backOut && s.open.trio) return this.backFromSuspense(s, now);
      return this.enterHold(reason === 'back' ? 'back' : 'cancel', { duck: !stay });
    }
    if (!backOut || !keepOutgoing) {
      this.enterHold(reason === 'back' ? 'back' : 'cancel');
      // No outgoing song: what the Suspense started from comes back (D345's rule, D366).
      if (!keepOutgoing) this.restoreMusic(s.before ?? null, now);
      return;
    }
    this.backFromSuspense(s, now);
  }

  /** A cancelled Suspense goes back to Aguanta, or to the song playing on, as before it. */
  backFromSuspense(s: SuspenseState, now: number) {
    if (s.fromStay) return this.enterHold('hold', { duck: false });
    // The song plays on, as it did before the Suspense (with the auto-advance off, D145, nothing lands by itself).
    this.status = 'playing';
    this.hold = null;
    this.timers.autoAt = this.autoAdvanceAllowed() ? this.pressAfterRelease(now) : null;
  }

  land(t: Transition) {
    this.musicAlert = null; // a song landed: the music is back
    const plan = t.plan;
    const analysis = this.env.analysis(t.songId);
    const duration = analysis?.source?.durationSec ?? plan.hook.downbeatSec + 60;
    this.current = {
      songId: t.songId,
      startCtx: plan.b.startCtx,
      offset: plan.b.offset,
      rate: plan.b.rate,
      landedDownbeatIndex: plan.hook.downbeatIndex ?? null,
      hookId: plan.hook.id,
      endCtx: plan.b.startCtx + (duration - plan.b.offset) / plan.b.rate,
    };
    this.position = t.targetPos;
    this.transition = null;
    this.status = 'playing';
    this.history.push({ ...summarize(plan), songId: t.songId, phase: plan.phase });
    const atMs = this.env.toEpochMs(t.T);
    // Record a real D180 save before the next phone can change the field. The manual
    // finale always judges its own set, regardless of earlier estimates in the room.
    const before = !this.finale && this.phaseModel.kind === 'standing'
      ? standingCards(this.phaseModel.valid, this.standingQueue().slice(0, t.targetPos)) : [];
    const saved = before.length && before.every(card => cardSongIds(card).some(line => line.includes(t.songId)))
      ? { spared: true as const } : {};
    this.landings.push({ ...saved, songId: t.songId, position: t.targetPos, T: t.T, atMs, undone: false, hookId: plan.hook.id, before: t.before ?? null });
    // The slot this landing was aimed at (from the one before): the night's forecast compares the real gap with it.
    const aimed = t.targetPos > 0 && this.aimedSlotSec != null ? round2(this.aimedSlotSec) : null;
    this.journal({ ...saved, kind: 'song.landed', round: this.round.number, position: t.targetPos, songId: t.songId, hookId: plan.hook.id, ...(aimed != null ? { slotSec: aimed } : {}) }, atMs);
    this.out.push({ type: 'landed', planId: t.id, plan });
    const completes = this.phaseStep(t.targetPos)?.completes ?? 0;
    this.emit({ type: 'transition.landed', id: t.id, songId: t.songId, position: t.targetPos, atMs: this.env.toEpochMs(t.T) });
    this.scheduleHeatSample(t.T, t.targetPos);
    this.updateNudge({ landing: true });
    this.aimedSlotSec = slotSec({ pace: this.songPace(), phase: this.phaseName(), nudge: this.nudge, late: this.late, minStretch: completes > 0 ? PACE.completionStretch : 1 });
    if (t.afterLanding === 'back') this.undo();
    else if (t.afterLanding === 'hold' || t.afterLanding === 'claim') this.enterHold(t.afterLanding);
    // A Suspense pressed in the Spin's last moment (D177): B is held, so the new song goes into Aguanta.
    else if (t.afterLanding === 'stay') this.enterHold('hold', { duck: false });
    else this.scheduleAuto(t.T, completes);
    // The song two ahead decodes once the landing is past (ENGINE.decodeAfterLandingSec).
    this.prefetch(t.T + ENGINE.decodeAfterLandingSec);
    this.emitState();
  }

  /** `completes`: cards this landing probably completes. */
  scheduleAuto(landedAt: number, completes = 0) {
    this.autoFrom = landedAt;
    this.timers.autoAt = this.autoAdvanceAllowed() ? this.autoPressAfter(landedAt, completes, landedAt) : null;
  }

  /**
   * When the automatic Next presses after a landing at `landedAt`: timed back from the playing song's phrase
   * boundary nearest the slot (pace.ts alignedPress), else one slot after the landing. Never before `earliest`.
   */
  autoPressAfter(landedAt: number, completes: number, earliest: number): number {
    const timing = { pace: this.songPace(), phase: this.phaseName(), nudge: this.nudge, late: this.late, minStretch: completes > 0 ? PACE.completionStretch : 1 };
    const slot = slotSec(timing);
    // A slot stretched for a Claim is a minimum: the landing never comes sooner.
    const aligned = this.phrasePress(landedAt + slot, slot, Math.max(earliest, landedAt + PACE.minSoloSec), completes > 0 ? 1 : undefined);
    return aligned ?? Math.max(earliest, autoPressAt({ landedAt, ...timing }));
  }

  /**
   * The press for a landing on the playing song's 4- or 8-bar phrase boundary near `idealLandAt`, counted from
   * the hook it landed on; null when it has none in reach.
   */
  phrasePress(idealLandAt: number, slot: number, earliestPress: number, minShare?: number): number | null {
    const cur = this.current;
    const analysis = cur ? this.env.analysis(cur.songId) : null;
    if (!cur || !analysis || cur.landedDownbeatIndex == null) return null;
    const grid = deckTimeline(analysis, cur, cur.landedDownbeatIndex);
    // A bridge on a slower B lands a little later than A's boundary: leave it room under the Spin's limit.
    const dTarget = Math.min(this.spin().dTarget, PACE.alignedSpinMaxSec);
    const aligned = alignedPress({ grid, idealLandAt, slot, dTarget, earliestPress, latestLand: cur.endCtx - PACE.endMarginSec, lookaheadSec: LOOKAHEAD_SEC, minShare });
    return aligned?.pressAt ?? null;
  }

  autoAdvanceAllowed() {
    if (this.position + 1 >= this.queue.length) return false;
    // The Desgraciat round: never take out the last card standing by itself.
    if (this.phaseModel.kind === 'standing' && this.phaseModel.valid.length && this.standingNow().length <= 1) return false;
    // The finale: never past its winner, nor past its last finalist standing (D169).
    const finale = this.finaleInfo();
    if (finale && (finale.winner || finale.standing.length <= 1)) return false;
    // D387: the final Phase no longer turns it off by itself (nobody could see it had); a landing that probably completes a
    // card still gets its longer slot (autoPressAfter's completionStretch), so the players have time to shout.
    return this.game.autoAdvance;
  }

  private chooseStageTablet(): void {
    // At the doors and before the first Spin a departed setup page has no claim on the round.
    // Once play starts keep the chosen presenter even if a passive screen stays behind.
    if (this.position < 0 && !this.transition && this.tabletAway()) {
      this.activeTablet = null;
      this.tabletChosenByAction = false;
    }
    // On a Wii-led night the only remote may never send an action. Once chosen,
    // a passive second screen cannot take its place just by staying connected.
    if (!this.tabletChosenByAction && (!this.activeTablet || isCloudConsoleId(this.activeTablet))) {
      // Prefer the direct stage connection over an idle cloud page, regardless of join order.
      const direct = this.remoteTablets.filter((id) => !isCloudConsoleId(id));
      if (direct.length === 1) this.activeTablet = direct[0];
      else if (!this.activeTablet && this.remoteTablets.length === 1) this.activeTablet = this.remoteTablets[0];
    }
  }

  private tabletAway(): boolean {
    const active = this.activeTablet;
    return active !== null && !this.remoteTablets.some((id) => sameTablet(active, id));
  }

  /** Re-evaluate on a landing, a card or claim change and a disconnect, before state is
   * published. This is a gate on automatic Next only. No playhead or Auto setting changes. */
  private syncTabletWait(): void {
    if (this.scene !== 'play' || this.status !== 'playing' || !this.current || this.pause ||
        this.suspense || this.transition || (this.pending && this.pending.reqId !== null) ||
        !this.game.autoAdvance || this.position + 1 >= this.queue.length) {
      this.waitingForTablet = null;
      this.silentTablet = null;
      this.resumeAfterTablet = null;
      return;
    }
    const win = this.tabletAway() || this.silentTablet ? freshPossibleWin(this) : null;
    if (win) {
      this.waitingForTablet = win;
      this.timers.autoAt = null;
      this.resumeAfterTablet = null;
      // The next song might still be decoding after an automatic press.
      if (this.pending?.reqId === null) this.pending = null;
    } else if (this.waitingForTablet && !this.padOpen) {
      this.waitingForTablet = null;
      // As after Aguanta, schedule a fresh phrase and keep Repeat available even
      // at a song's very end. A late card correction can also clear the wait.
      this.resumeAfterTablet = this.pressAfterRelease(this.env.now());
      this.timers.autoAt = this.resumeAfterTablet;
    }
  }

  // -------------------------------------------------------------------------------------- Hold
  /**
   * `hold` from Parlem's or Aguanta's button (the consoles', the remote's − / + and B, the Mac's ⏯), with «Anunci»
   * (5 Dec 2026): while Parlem's chime switch is on (`announce`), Parlem coming on (from off, or from Aguanta) rings the
   * chime over the ducked music; letting it go never does. Parlem's tap off works while the chime rings too, from any
   * console, the remote or the Mac's ⏯, and fades the chime out (the user, 7 Dec 2026: "i should be able to toggle off
   * at any point, even before the chime finihes. it should simply fade the chime"; until then a tap while it rang was
   * ignored). Aguanta's tap while it rings switches the Hold and lets the chime ring on.
   */
  holdTap(c: CommandOf<'hold'>) {
    const button = this.twoLevelButtonOf(c);
    const was = this.parlemOn();
    const previous = this.hold;
    const wasStay = previous?.ducked === false;
    this.holdCommand(c.reqId, c.on, c.duck, c.from);
    if (this.scene === 'play' && c.on) {
      // A newer operator's Hold supersedes the pad's, even if the song has not changed.
      // Switching a pre-existing Stay to Parlem grants only the right to switch it back.
      const restoreStay = previous === this.hold;
      this.padHoldOwner = this.hold && c.press && (!restoreStay || (wasStay && this.hold.ducked))
        ? { hold: this.hold, from: c.from, reqId: c.reqId, restoreStay } : null;
    }
    const now = this.parlemOn();
    if (!c.silent && this.scene !== 'check' && this.announce && !was && now && !this.chime) this.ringChime();
    else if (was && !now && button === 'hold') this.stopChime(CHIME.fadeSec);
  }

  /**
   * Parlem is on in this scene, as the consoles show its button pressed (logic/hold-modes.ts activeHoldMode, a Check's
   * talkMode): a Celebration's, the doors', the Break's and the end's, a Check's own, else the round's Hold, ducked.
   */
  parlemOn(): boolean {
    switch (this.scene) {
      case 'celebration':
        return this.celebration?.parlem === true;
      case 'before':
      case 'interval':
      case 'after':
        return this.sceneTalking();
      case 'check':
        return this.checkParlem;
      case 'roundStart':
        return false;
      case 'play':
        return this.status === 'hold' && this.hold != null && this.hold.ducked !== false;
    }
  }

  /**
   * `hold { on, duck }` in this scene (the console's Parlem and Aguanta, the remote's − / + and B): a Celebration's, the
   * doors', the Break's, the end's and a Check's own Parlem, else the round's Hold. `from`: the sender (the relay's
   * stamp).
   */
  holdCommand(reqId: string | null, on: boolean | undefined, duck: boolean | undefined, from: string | undefined) {
    if (this.scene === 'celebration') return this.celebrationHold(reqId, on, duck);
    // Parlem at the doors, in the Break and on the end screen (F32, Q13): it only ducks the scene's music under the
    // voices, and brings it back.
    if (this.scene === 'before' || this.scene === 'interval' || this.scene === 'after') return this.sceneHold(reqId, on, duck);
    // The Check's own Parlem (D363, D368): it ducks the Check's sounds; the round never leaves the Check's Hold.
    if (this.scene === 'check') return this.checkHold(reqId, on, duck);
    const holding = this.status === 'hold';
    const pad = this.padOpen;
    // While holding, `duck` switches between Parlem and Aguanta in place.
    if (holding && on !== false && duck !== undefined) this.holdMode(duck);
    else if (on === true || (on === undefined && !holding)) this.holdOn(reqId, duck ?? true);
    // A pad open on a console holds the round until it closes (F8, F74, Q33): only that console lets the Hold go (it
    // would only take it again); another can still switch it between Parlem and Aguanta, in place.
    else if (holding && pad && pad.clientId !== (from ?? OWN_PAGE)) this.reject(reqId, 'hold', 'padOpen', `the ${pad.pad} pad is open on ${pad.clientId}`);
    else this.release(reqId);
  }

  /** `duck` false: Aguanta (Stay), the song at full volume. */
  holdOn(reqId: string | null, duck = true) {
    if (this.status === 'hold') return;
    void reqId;
    if (this.transition) this.cancel(this.transition, 'hold', { stay: !duck });
    else if (this.suspense) this.cancelSuspense(this.suspense, 'hold', { stay: !duck });
    else {
      if (this.pending) this.pending = null;
      // Parlem again over the music it was tapped off on (D347): the Hold comes back, the music as it is.
      if (!this.current && (this.holdMusic || this.bed != null)) {
        this.status = 'hold';
        this.hold = { since: this.env.now(), reason: 'hold', ducked: true };
        this.timers.autoAt = null;
        return;
      }
      this.enterHold('hold', { duck });
      return;
    }
    if (!duck) this.holdMode(false);
  }

  /**
   * Switch a Hold between Parlem (ducked; Hold music may take over after its delay) and Aguanta (the song at full
   * volume, no Hold music). On Hold music there is no song to bring back, so it stays as it is.
   */
  holdMode(duck: boolean) {
    const hold = this.hold;
    if (!hold || hold.ducked === duck || !this.current || this.holdMusic) return;
    hold.ducked = duck;
    this.out.push({ type: 'duck', db: duck ? this.parlemDb() : 0, seconds: duck ? HOLD.duckSec : HOLD.releaseSec });
  }

  release(reqId: string | null) {
    if (this.status !== 'hold') return this.reject(reqId, 'hold', 'notHolding');
    if (this.current) {
      this.leaveHold(HOLD.releaseSec);
      this.status = 'playing';
      const now = this.env.now();
      this.timers.autoAt = this.autoAdvanceAllowed() ? this.pressAfterRelease(now) : null;
      return;
    }
    // No song (Hold music, the fail music, a bed): Parlem off only ends Parlem (D347). The music plays on, nothing lands
    // and nothing advances by itself: the show waits, idle, for «Següent» (the console's «Reprèn» sends `next` here).
    this.hold = null;
    this.status = 'idle';
    this.timers.autoAt = null;
  }

  /** After a Hold is released with the song still playing: let it breathe, then land on one of its phrases. */
  pressAfterRelease(now: number): number {
    const timing = { pace: this.songPace(), phase: this.phaseName(), nudge: this.nudge, late: this.late };
    this.autoFrom = now;
    const press = pressAfterHold({ now, ...timing });
    const { slot, dTarget } = spinWindow(timing);
    return this.phrasePress(press + LOOKAHEAD_SEC + dTarget, slot, now + PACE.minAfterHoldSec) ?? press;
  }

  /** The Hold over the song playing; with none, only the Hold (Parlem with nothing playing: the silence stays, D366). */
  enterHold(reason: HoldReason, { duck = true }: { duck?: boolean } = {}) {
    const now = this.env.now();
    this.status = 'hold';
    this.hold = { since: now, reason, ducked: true };
    this.timers.autoAt = null;
    if (!this.current) return;
    if (!duck) {
      // Aguanta: the song keeps playing at full volume.
      this.hold.ducked = false;
    } else {
      // Parlem: the song plays on ducked, and Repeats as in Aguanta; it never hands over to Hold music
      // by itself (U205: the user, 28 Nov).
      this.out.push({ type: 'duck', db: this.parlemDb(), seconds: HOLD.duckSec });
    }
  }

  leaveHold(seconds: number) {
    if (this.current) this.out.push({ type: 'duck', db: 0, seconds });
    this.hold = null;
    // Leaving the Hold: the song plays on from where it is, into the rest of it.
    if (this.loop?.purpose === 'stay') this.loop = null;
  }

  // ---------------------------------------------------------------------------------- the Repeat
  /**
   * A song left playing never hands over to other music by itself (D239): in a Hold (Aguanta at full volume, Parlem
   * ducked), or with auto-advance off and nobody pressing Next, it plays to its end and starts again, a Repeat (Q7): cut
   * once its ending gets quiet, back to its first sound over the seam's crossfade (Q8, plan/repeat.ts). Left playing in
   * its quiet tail, it starts again at once.
   */
  tickStay(now: number) {
    const cur = this.current;
    if (!cur || this.loop || this.holdMusic || this.transition || this.pending || this.suspense) return;
    // Any Hold over the song (Aguanta, Parlem ducked), or auto-advance off with nobody pressing Next.
    const leftPlaying = this.status === 'hold' ? this.hold != null : this.status === 'playing' &&
      (!this.autoAdvanceAllowed() || this.waitingForTablet !== null || this.resumeAfterTablet !== null);
    if (!leftPlaying || now < cur.endCtx - REPEAT.lookSec) return;
    const seam = this.seamOf(cur.songId);
    if (!seam) return;
    this.loop = { songId: cur.songId, seam, nextAt: seamAt(cur, seam, now + REPEAT.aheadSec + 0.05), until: null, purpose: 'stay' };
  }

  /** The decoded song's Repeat seam: from its measured first sound and audible end (the file's, when not measured). */
  seamOf(songId: number): RepeatSeam | null {
    const analysis = this.env.analysis(songId);
    if (!analysis) return null;
    return repeatSeam(analysis.source.durationSec, { startSec: this.env.soundStartSec?.(songId) ?? undefined, endSec: this.env.audibleEndSec?.(songId) ?? undefined }, REPEAT.xfadeSec);
  }

  /** The playing song Repeats: it never runs out. */
  looping(cur: PlayingSong): boolean {
    return this.loop?.songId === cur.songId;
  }

  /**
   * When the playing song runs out (context time): Hold music takes over HOLD.runOutLeadSec before its audio dies
   * (Env.audibleEndSec), never later than HOLD.songEndMarginSec before the file ends. Auto-advance reads where its audio
   * dies (no margins).
   */
  runOutAt(cur: PlayingSong, marginSec: number = HOLD.songEndMarginSec, leadSec: number = HOLD.runOutLeadSec): number {
    return runOutAt(cur, this.env.audibleEndSec?.(cur.songId), marginSec, leadSec);
  }

  /** Re-cue each seam of the Repeat a moment ahead; the playing song's clock follows it. */
  tickLoop(now: number) {
    const loop = this.loop;
    const cur = this.current;
    if (!loop) return;
    if (!cur || cur.songId !== loop.songId) {
      this.loop = null;
      return;
    }
    while (now >= loop.nextAt - REPEAT.aheadSec && (loop.until == null || loop.nextAt < loop.until - 1e-6)) {
      // The next pass fades in from the song's first sound over the crossfade that ends at the cut (`at`).
      const at = loop.nextAt;
      const offset = resumeSec(loop.seam);
      const endPos = cur.offset + (cur.endCtx - cur.startCtx) * cur.rate;
      this.out.push({ type: 'cue', songId: cur.songId, at, offset, fadeSec: loop.seam.xfadeSec });
      cur.startCtx = at;
      cur.offset = offset;
      cur.endCtx = at + (endPos - offset) / cur.rate;
      loop.nextAt = at + passSeconds(cur, loop.seam);
    }
  }

  /** The runtime's pick of `mood` now (Env.holdPick, F77), or null when it knows none. */
  holdPick(mood: FanfareMood): HoldMusicPick | null {
    return this.env.holdPick?.(mood) ?? null;
  }

  /** The music fails over to Pausa if it would stop (D366); the fail songs play only after a failed Check (failMusic). */
  /**
   * A failed Check's fail songs (D366: only there): the song washes out into them, or other music cross-fades to them.
   * Each one picks a track again (F72), even over the fail song of a fail before: it comes in at `at` (after the
   * fanfare), and what plays gives way at once (over `outSec`, absent: as the pick fades in). `pick`: the track (F77: the
   * cue picked it to decide its fanfare; absent: the runtime's pick now; null: the runtime picks as it starts), coming
   * up over `inSec` (absent: as Hold music does).
   */
  failMusic(at = this.env.now(), { outSec, inSec, pick = this.holdPick('error') }: { outSec?: number; inSec?: number; pick?: HoldMusicPick | null } = {}) {
    const mood: HoldMood = 'error';
    const track = pick ? { track: pick.track } : {};
    if (this.current) {
      this.out.push({ type: 'songToHoldMusic', at, fadeSec: 3, mood, ...(inSec != null ? { inSec } : {}), ...track });
      this.current = null;
    } else {
      this.out.push({
        type: 'holdMusic', at, levelDb: HOLD.holdMusicLevelDb, fadeSec: inSec ?? HOLD.holdMusicFadeInSec, mood, switch: this.holdMusic || this.bed != null,
        ...(outSec != null ? { outSec } : {}), ...track,
      });
    }
    this.holdMusic = true;
    this.holdMusicMood = mood;
    this.failTrack = null; // until the runtime says which track it started (holdTrack)
    this.bed = null;
  }

  // -------------------------------------------------------------------------------------- Back
  back(reqId: string | null) {
    if (this.scene === 'roundStart') {
      const i = this.intro;
      if (!i || !this.introAfterDoors()) return this.backToBreak(reqId);
      // The night's first intro: from its prizes back to the Welcome (they stay revealed: the phones have seen them).
      if (!i.welcome) return this.roundIntro(i.round, i.kind, i.cardType, i.side, { welcome: true });
      // From the Welcome back to the doors.
      // No Queue has been drawn. Keep the game, its sold cards, the shared music
      // cursor and any prizes already revealed to the phones.
      this.intro = null;
      this.setScene('before');
      return this.startDoorsMusic();
    }
    // In a Check, Enrere acts only while revealing (D127, D134): after a cue its result is on screen and the Check moves
    // on by itself (the next card, the round's Hold) or on its Celebration's press; undoing a landing then strands it.
    if (this.scene === 'check' && (this.check?.info.cue != null || this.celebrationNext)) return this.reject(reqId, 'back', 'invalid', 'the Check had its cue');
    if (this.pending) {
      this.pending = null;
      this.enterHold('back'); // what plays (the Next was still loading) plays on
      return;
    }
    if (this.transition) return this.cancel(this.transition, 'back');
    if (this.suspense) return this.cancelSuspense(this.suspense, 'back');
    if (this.position < 0) return this.reject(reqId, 'back', 'nothingToUndo');
    this.undo();
  }

  /**
   * Enrere at a round's intro (F56): the Break it came out of comes back as it was, its start (so its countdown), the end
   * the presenters set (F31) and its music set (D228), which takes over from the intro track as a Break's does.
   * Journaled: the Break's `scene.changed` carries its start, and its end comes again as `interval.end`, so a restart
   * comes back to the same Break. Its prizes stay revealed (the phones have seen them).
   */
  backToBreak(reqId: string | null) {
    const from = this.introAfterBreak() ? this.intro?.fromBreak : null;
    if (!from) return this.reject(reqId, 'back', 'invalid', 'this intro came out of no Break');
    this.intro = null;
    this.sceneTalk = false;
    this.breakEndMs = from.endMs;
    this.breakEndAuto = from.endMs != null && from.endByAuto === true;
    this.interval = this.intervalFrom(from.sinceMs);
    this.setScene('interval', this.round.number, this.round.kind, this.round.cardType, this.round.side, { sinceMs: from.sinceMs });
    if (from.endMs != null) this.journal({ kind: 'interval.end', round: this.round.number, endMs: from.endMs, ...(this.breakEndAuto ? { by: 'auto' as const } : {}) });
    this.playIntervalMusic(from.set);
  }

  // Undo the last landing: that song stops counting and becomes the next song again. The Queue's order
  // is untouched; only the position moves back. The drum turns back one card. The undone song rewinds out and the
  // previous one comes back from its hook, ducked in Back's Hold, looping near its end until «Següent» (D345); before
  // the round's first landing, what played before it comes back.
  undo() {
    const undoneId = this.queue[this.position];
    const now = this.env.now();
    const rewound = this.current != null;
    if (this.current) {
      this.out.push({ type: 'duck', db: 0, seconds: 0.03 });
      this.out.push({ type: 'rewind', songId: this.current.songId });
      this.current = null;
    }
    const landing = [...this.landings].reverse().find((l) => !l.undone && l.position === this.position);
    if (landing) landing.undone = true;
    this.position -= 1;
    if (landing?.spared && !this.finale) this.rebuildPhase();
    this.journal({ kind: 'landing.undone', round: this.round.number, position: this.position + 1, songId: undoneId });
    this.heatSample = null;
    // Undecided Claims survive a Back; their Checks are out of date and wait to be run again.
    if (this.scene === 'check') this.requeueClaims();
    const prevId = this.position >= 0 ? this.queue[this.position] : null;
    this.out.push({ type: 'drumBack', insertId: prevId, selectId: prevId, ids: this.drumIds(this.position) });
    // The previous song starts as the rewind ends (or at once over music), the bus ducked just before it.
    const at = now + (rewound ? HOLD.rewindSec : 0.05);
    this.loop = null;
    this.status = 'hold';
    this.hold = { since: now, reason: 'back', ducked: true };
    this.timers.autoAt = null;
    this.replayWanted = null;
    if (prevId != null) {
      if (this.replayFromHook(prevId, at)) this.out.push({ type: 'duck', db: this.parlemDb(), seconds: HOLD.duckSec, at: Math.max(now, at - HOLD.duckSec) });
      // Not decoded (a restarted page): it comes back as soon as it is (decoded).
      else this.replayWanted = prevId;
    } else this.restoreMusic(landing?.before ?? null, rewound ? now + HOLD.rewindSec * 0.5 : at); // fading in under the rewind's end
    this.emit({ type: 'landing.undone', songId: undoneId, position: this.position + 1, atMs: this.env.toEpochMs(now) });
    this.prefetch();
  }

  /** `songId` comes back from the hook it landed on (else its best one) at `at`, as the playing song (D345). */
  replayFromHook(songId: number, at: number): boolean {
    const analysis = this.env.analysis(songId);
    if (!analysis) return false;
    const landedHook = [...this.history].reverse().find((h) => h.songId === songId)?.hookId;
    const hook = usableHooks(analysis).find((h) => h.id === landedHook) ?? this.usableBest(analysis);
    if (!hook) return false;
    const offset = Math.max(0, hook.downbeatSec - (hook.pickupSec || 0));
    this.replay({ songId, startCtx: at, offset, rate: 1, landedDownbeatIndex: hook.downbeatIndex ?? null, hookId: hook.id, endCtx: at + analysis.source.durationSec - offset }, HOLD.replayFadeSec);
    return true;
  }

  /** The song `song` plays from its clock (`startCtx`, `offset`), out of whatever music plays now. */
  replay(song: PlayingSong, fadeSec: number) {
    const analysis = this.env.analysis(song.songId);
    const hook = analysis?.hooks.find((h) => h.id === song.hookId);
    const fromMusic = this.holdMusic || this.bed != null;
    this.out.push({
      type: 'replaySong', songId: song.songId, hookId: song.hookId, at: song.startCtx, offset: song.offset, rate: song.rate,
      trimDb: analysis && hook ? trimDbFor(analysis, hook) : 0, fadeSec, fromMusic,
    });
    this.current = song;
    this.holdMusic = false;
    this.bed = null;
  }

  /** The music playing with no song now, as a Spin or a Suspense starts from it (MusicBefore). */
  musicNow(): MusicBefore {
    const celebration = this.bed === 'winningSong' || this.bed === 'victory';
    return {
      bed: this.bed, bedSet: this.bedSet, holdMusic: this.holdMusic,
      ...(celebration ? { winningSongId: this.celebrationSongId(this.celebration) ?? this.lastWinningSongId, hookId: this.winningHook } : {}),
      ...(this.bed === 'victory' ? { victoryTrack: this.victoryTrackName } : {}),
    };
  }

  /**
   * What played before, back (D345's rule, D366; the Orchestrator's proposal to the user, 29 Nov): a round's intro, a
   * break set (the Descans' pause-set pick, D228, the allowed exception), a Celebration's music (the Winning song from its
   * hook, or the victory track), the fail songs it came out of, or Pausa itself when it built out of Pausa (a real Pausa,
   * the overlay included). Nothing before: nothing.
   */
  restoreMusic(before: MusicBefore | null, at: number) {
    if (!before) return;
    if (before.bed === 'intro') {
      this.startIntroMusic(at);
    } else if (before.bed === 'interval') {
      this.out.push({ type: 'intervalMusic', set: before.bedSet, at, fadeSec: INTERVAL.fadeInSec, levelDb: this.setLevelDb(before.bedSet), run: this.sceneSinceMs, place: this.musicPlace(before.bedSet) });
      this.bed = 'interval';
      this.bedSet = before.bedSet;
      this.holdMusic = false;
    } else if (before.bed === 'pausa') this.autoPausa();
    else if (before.bed === 'winningSong' || before.bed === 'victory') {
      // The Celebration's music, as it played: the Winning song from its hook, or the same victory track from its loop, past its
      // intro (a track with its own fanfare there must not play it again: nothing was won, F77).
      const c = FLOW.celebration;
      const choice = before.bed;
      const track = choice === 'victory' ? before.victoryTrack ?? null : null;
      this.out.push({
        type: 'celebrationMusic', choice, songId: before.winningSongId ?? null, hookId: before.hookId ?? null, at, fadeSec: c.musicFadeSec,
        levelDb: choice === 'winningSong' ? c.winningSongDb : c.victoryDb, ...(choice === 'victory' ? { skipIntro: true as const, ...(track ? { track } : {}) } : {}),
      });
      // Its name stays while the same track comes back; another (the runtime's pick) is named as it comes in.
      if (choice === 'victory' && (!track || track !== this.victoryTrackName)) this.victoryTrack = null;
      this.victoryTrackName = track;
      this.bed = choice;
      this.holdMusic = false;
    } else if (before.holdMusic) this.failMusic();
  }

  // Cancel the running Spin `t` (Back or Hold pressed during it). The outgoing song stays, even after its exit
  // started (it comes back from its exit on its own clock): at full volume for Aguanta (`stay`), ducked in the Hold
  // that Parlem or Back enter, and it loops as a song left playing does (D239, U205). Too close to the landing, act
  // right after it (Aguanta then holds the song that lands).
  cancel(t: Transition, reason: 'back' | 'hold', { stay = false }: { stay?: boolean } = {}) {
    const now = this.env.now();
    if (t.T - now < HOLD.cancelMinSec) {
      t.afterLanding = stay ? 'stay' : reason;
      return;
    }
    const aPlaying = t.fromSongId != null && t.aExitStart != null && this.current?.songId === t.fromSongId;
    const exitAhead = aPlaying && t.aExitStart! > now + 0.05;
    const cur = this.current;
    const recueA = aPlaying && !exitAhead && cur && this.env.analysis(cur.songId)
      ? { at: now + HOLD.recueLeadSec, offset: cur.offset + (now + HOLD.recueLeadSec - cur.startCtx) * cur.rate }
      : null;
    const keepOutgoing = exitAhead || recueA != null;
    if (!keepOutgoing) this.current = null;
    if (this.loop?.purpose === 'suspense') this.loop = null; // a released Suspense's A plays on from where it is
    this.transition = null;
    const lastId = this.position >= 0 ? this.queue[this.position] : null;
    this.out.push({ type: 'cancelTransition', planId: t.id, keepOutgoing, drum: { insertId: lastId, selectId: lastId, ids: this.drumIds(this.position) }, ...(recueA ? { recueA } : {}) });
    this.emit({ type: 'transition.cancelled', id: t.id, reason, keptOutgoing: keepOutgoing, atMs: this.env.toEpochMs(now) });
    this.enterHold(reason === 'back' ? 'back' : 'cancel', { duck: !(stay && keepOutgoing) });
    // No outgoing song: the music the Spin built out of comes back (D345's rule, D366).
    if (!keepOutgoing) this.restoreMusic(t.before ?? null, now);
  }

  // ------------------------------------------------------------------------------------ settings
  /**
   * «Ritme» (Q35): «Auto» (`auto: true`) is the engine's Pace, the default, nudged to recover the Drift; any other Pace is
   * picked by hand (`pace`, `delta`, or `auto: false` keeping the one Auto was using) and stays for its round, never
   * nudged (`paceLocked`); then «Auto» comes back by itself (autoReturns).
   */
  setPace({ pace, delta, auto }: CommandFields['setPace']) {
    const byHand = this.game.paceLocked;
    if (auto === true) {
      this.game.pace = this.autoPace();
      this.game.paceLocked = false;
      this.handPaceRound = null;
    } else {
      let value = pace ?? this.game.pace;
      if (delta != null) value += delta;
      this.game.pace = Math.min(PACE_LIMITS[1], Math.max(PACE_LIMITS[0], value));
      this.game.paceLocked = true;
      this.handPaceRound = this.roundEnded() ? this.round.number + 1 : this.handPaceNow();
    }
    // «Auto» picked during a round, from a Pace picked by hand: the round's target was the hand Pace's (fixed at its
    // Shuffle), which Auto would chase (the combined verify of 4 Dec: Tranquil from the Break, Auto just after the
    // Shuffle, and Auto slowed itself 20%). The rest of the round counts at Auto's own Pace from now, so Auto nudges only
    // for the Drift from here on. Journaled with the change, so a resumed round keeps it.
    const targetEndMs = auto === true && byHand ? this.retargetRound() : null;
    this.journal({ kind: 'settings.changed', settings: this.journalSettings(), ...(targetEndMs != null ? { targetEndMs } : {}) });
    this.updateNudge();
    this.rescheduleAuto();
  }

  /** The round a Pace picked now is for: the one in play, or out of play (at the doors, in a Break, in an intro) the next. */
  handPaceNow(): number {
    return (this.outOfPlay() ? this.outOfPlayInfo()?.next?.number : null) ?? this.round.number;
  }

  /**
   * A Pace picked by hand lasts its round, no more (the user, 25 Dec 2026): as `coming` is on its way, «Auto» comes back
   * unless the Pace was picked for it. One picked and forgotten ended a night 17 minutes late: Auto can win nothing back
   * while it's off. After a restart the round it was for is worked out from where the show is.
   */
  autoReturns(coming: number) {
    if (this.game.paceLocked && (this.handPaceRound ?? this.handPaceNow()) < coming) this.setPace({ auto: true });
  }

  /** The round in play's target end set again to its expected end from now, at the Pace it plays now (no Drift then);
   *  null, and nothing changes, with no round in play or once it is won. */
  retargetRound(): number | null {
    if (this.outOfPlay() || this.roundEnded()) return null;
    this.round.targetEndMs = Math.round(this.schedule().roundEndMs);
    // The new target counts the round's songs as they are now.
    this.targetShiftSec = 0;
    return this.round.targetEndMs;
  }

  setGame(fields: CommandFields['setGame']) {
    for (const key of SET_GAME_FIELDS) assignDefined(this.game, fields, key);
    this.journal({ kind: 'settings.changed', settings: this.journalSettings() });
    if (fields.autoAdvance != null) this.rescheduleAuto();
    const run = this.check;
    if (fields.checkTalkAuto != null && run && run.info.kind !== 'standing' && !run.info.reviewing && !run.info.cue) {
      run.talkAt = fields.checkTalkAuto && !this.checkAutoOn && run.until != null && run.info.revealed.length <= run.until
        ? run.soundEndAt : null;
    }
    const c = this.celebration;
    const music = c?.kind === 'line' ? fields.lineMusic : fields.bingoMusic;
    if (c && music && c.music !== music) this.celebrationMusic(this.preferredMusic(c.kind));
  }

  rescheduleAuto() {
    if (this.status !== 'playing') return;
    const last = [...this.landings].reverse().find((l) => !l.undone);
    if (!last || !this.autoAdvanceAllowed()) {
      this.timers.autoAt = null;
      return;
    }
    const completes = this.phaseStep(last.position)?.completes ?? 0;
    this.timers.autoAt = this.autoPressAfter(this.autoFrom ?? last.T, completes, Math.max(this.env.now() + 1, this.resumeAfterTablet ?? 0));
  }

  panic() {
    this.silenceAsked = true; // the watchdog leaves this silence alone, Parlem on it included (D366)
    this.announceCancel('panic');
    this.setSoundTest(null);
    this.stopChime();
    this.releasePad({ land: false });
    this.dropPause(); // nothing saved comes back
    this.endThrow(0.3);
    this.out.push({ type: 'stopAll', fadeSec: 0.3 });
    this.stopCheck(); // a running Check goes back to the queue
    this.current = null;
    this.transition = null;
    this.suspense = null;
    this.pending = null;
    this.hold = null;
    this.holdMusic = false;
    this.bed = null;
    this.loop = null;
    this.timers = { autoAt: null };
    this.status = 'idle';
  }

  /** A Spin or Suspense that Panic or a new round stops: nothing lands, and the remotes stop their Spin. */
  announceCancel(reason: 'panic' | 'newRound') {
    const id = this.transition?.id ?? this.suspense?.id;
    if (!id) return;
    const keptOutgoing = false;
    this.emit({ type: 'transition.cancelled', id, reason, keptOutgoing, atMs: this.env.nowMs() });
  }

  // Choose the next song's hook as soon as it is decoded (again if the Phase changed it), and ask for its Blend render
  // (B's bars before the hook stretched to the current song's tempo) when the two tempos can be matched. Not once the
  // Queue has nothing to come (F73: a won round's Celebration, out of play): its next song never plays.
  prepareNext() {
    if (!this.queueAhead()) return;
    const nextId = this.queue[this.position + 1];
    if (nextId == null) return;
    const analysis = this.env.analysis(nextId);
    if (!analysis) return;
    const hook = this.hookFor(nextId, analysis);
    if (this.nextHook?.songId !== nextId || this.nextHook.hook.id !== hook?.id) {
      this.nextHook = hook ? { songId: nextId, hook } : null;
      this.blendRequested = '';
      // Decoded for this hook already, but for a plan that changed since (Enrere, the Line confirmed, the cards in play).
      if (hook) this.out.push({ type: 'prepareHook', songId: nextId });
    }
    const cur = this.current;
    if (!this.nextHook || !cur) return;
    const key = `${cur.songId}:${this.nextHook.hook.id}`;
    if (this.blendRequested === key) return;
    this.blendRequested = key;
    const aAnalysis = this.env.analysis(cur.songId);
    if (!aAnalysis) return;
    const match = tempoMatch(aAnalysis.tempo.bpm, analysis.tempo.bpm);
    if (match.pairClass === 'none') return;
    this.out.push({
      type: 'prepareBlend', aSongId: cur.songId, aBpm: aAnalysis.tempo.bpm, aHookId: cur.hookId, bSongId: nextId,
      hookId: this.nextHook.hook.id, beatsPerBar: analysis.tempo.beatsPerBar ?? 4, tight: match.pairClass === 'tight',
    });
  }

  // ------------------------------------------------------------------------------------ Phase
  /**
   * The Phase plan and the round's expected songs from its Queue and valid cards. When the songs change, the
   * round's target end moves with them, so the Drift measures only time lost, never a different count: the target
   * itself while the round starts (before it is journaled), else `targetShiftSec`; nothing when resuming from the
   * journal, whose target already counts them.
   */
  rebuildPhase({ songsMove = 'shift' }: { songsMove?: 'target' | 'shift' | 'none' } = {}) {
    const m = this.phaseModel;
    // Before the cards change: a round that gains or loses its valid cards changes its slots' gaps too (gapsOf).
    const before = this.roundSlotsSec();
    m.valid = this.roundFaces(this.finale?.cardIds ?? this.cardsInPlay);
    const queue = this.standingQueue();
    m.plan = this.phasesFor(m, queue);
    const end = !m.valid.length || !this.queue.length ? null
      : this.round.kind === 'desgraciat' ? standingCourse(m.valid, queue).lastStandingAt
      : firstWinAt(m.valid, this.queue, 'bingo')?.index ?? null;
    this.expectedSongs = end == null ? null : end + 1;
    const moveSec = this.roundSlotsSec() - before;
    if (songsMove === 'target' && this.round.targetEndMs) this.round.targetEndMs += 1000 * moveSec;
    else if (songsMove === 'shift') this.targetShiftSec += moveSec;
  }

  // A claimed Line passed its Check: from the next song the Phase climbs again, towards the Bingo.
  confirmLine() {
    if (this.round.lineConfirmed || this.round.kind === 'desgraciat') return;
    this.round.lineConfirmed = true;
    this.phaseModel.kind = 'bingo';
    this.phaseModel.start = this.position + 1;
    this.journal({ kind: 'line.confirmed', round: this.round.number, fromPosition: this.phaseModel.start });
    this.rebuildPhase();
    this.heatOutNow();
    this.rescheduleAuto();
  }

  /** `position`: the Queue index of a landing. */
  phaseStep(position: number): PhaseStep | null {
    const m = this.phaseModel;
    return m.plan?.[position - m.start] ?? null;
  }

  // ---------------------------------------------------------------------------------- show flow
  sceneContext(): SceneContext {
    return {
      scene: this.scene, celebrating: this.celebration?.kind ?? null, introduced: this.intro != null, introAfterBreak: this.introAfterBreak(), introAfterDoors: this.introAfterDoors(), introWelcome: this.intro?.welcome === true, paused: this.pause != null,
      ...(this.soundTest ? { soundTest: true } : {}),
      intervalMusic: this.pause ? this.pause.music !== 'silent' : this.bed === 'interval',
      lastRound: this.isLastRound(),
    };
  }

  /**
   * Move to another scene: journaled (a resumed Game comes back in it) and announced to the projector. `again`: also
   * when it is the scene already (a test jump to an intro from a round's start, which another round's intro replaces).
   * `sinceMs`: back in a scene it left (F56: the Break), since when that scene was on; or the night's first intro at its
   * second step, since its Welcome.
   */
  setScene(scene: ShowScene, round = this.round.number, roundKind: RoundKind = this.round.kind, cardType: string = this.round.cardType, side: number = this.round.side, { again = false, sinceMs, keepThrow = false }: { again?: boolean; sinceMs?: number; keepThrow?: boolean } = {}) {
    if (scene === this.scene && !again) return;
    this.setSoundTest(null); // a scene change ends the sound test (D229)
    this.musicAlert = null;
    this.silenceAsked = false;
    const previous = this.scene;
    const atMs = this.env.nowMs();
    this.scene = scene;
    this.sceneAnnounce(previous);
    // Parlem over a scene's music (Q13) is that scene's: the next one starts without it.
    if (scene !== previous) this.sceneTalk = false;
    // A throw song ends with its scene, except the storm the night's end carries on (D644: endGame).
    if (!keepThrow) this.endThrow();
    if (previous === 'celebration') this.out.push({ type: 'bedDuck', db: 0, seconds: HOLD.releaseSec });
    if (previous === 'check') {
      this.setCheckParlem(false);
      this.replayDue = false;
    }
    if (this.pause) this.out.push({ type: 'pauseOverlay', on: this.pauseOverlay() });
    this.sceneSinceMs = sinceMs ?? atMs;
    this.journal({ kind: 'scene.changed', scene, round, roundKind, cardType, ...(side !== DEFAULT_SIDE ? { side } : {}), ...(sinceMs != null ? { sinceMs } : {}), ...(scene === 'roundStart' && this.intro?.welcome ? { welcome: true as const } : {}) }, atMs);
    // The night's steer follows the scene (out of play it moves freely; in play only at landings).
    if (this.nightTargetMs() != null) this.updateNudge();
    this.emit({ type: 'scene.changed', scene, previous, atMs });
  }

  /**
   * Parlem's chime switch back to its default (announceDefault: on outside a round, off in one) as the scene moved from
   * `previous`: when it crossed between a round and not, and at every round's intro (a round starts there, out of the
   * last round's Celebration too).
   */
  sceneAnnounce(previous: ShowScene) {
    if (this.scene === 'roundStart' || announceDefault(this.scene) !== announceDefault(previous)) this.announce = announceDefault(this.scene);
  }

  /** The first Spin of a fresh Game, or of a round whose Shuffle has run: the round is in play. */
  startPlaying() {
    if (this.scene === 'before' || this.scene === 'roundStart') this.setScene('play');
  }

  /** A Hold for the show flow (Check, Celebration, Interval): no song lands; the scene's music is set apart. */
  flowHold(reason: HoldReason) {
    this.status = 'hold';
    this.hold = { since: this.hold?.since ?? this.env.now(), reason, ducked: this.hold?.ducked ?? true };
    this.timers = { autoAt: null };
  }

  tickFlow(now: number) {
    let changed = false;
    // The Shuffle's animation is over: the round is in play, and a Next pressed meanwhile starts.
    if (this.shuffle && now >= this.shuffle.endAt) {
      this.shuffle = null;
      this.startPlaying();
      changed = true;
    }
    const p = this.pending;
    if (p && this.shuffle == null && this.env.isDecoded(p.songId)) {
      this.pending = null;
      this.beginTransition(p.reqId, p.songId, p.targetPos);
      changed = true;
    }
    if (this.tickCheck(now)) changed = true;
    if (this.maybeAutoCheck()) changed = true;
    // The presenter ends a celebration, even when it runs long.
    if (changed) this.emitState();
  }

  // ---------------------------------------------------------------------------------- Claims and the Check
  /**
   * A Claim: the round stops like a Hold, the Claim queues, and its Check comes on screen when nothing is in the way
   * (nothing revealed: the first reveal waits for a press, D107). In Pausa it ends the Pausa, as «Acaba la pausa» and
   * then the claim would, except that no song lands when there is nothing to come back to.
   */
  claim(cardId: number, kind: WinKind) {
    const from = this.scene;
    // Parlem on as the claim comes in (the round's, or a Celebration's): the Check starts with its own Parlem on (D368).
    const talking = from === 'celebration' ? this.celebration?.parlem === true : from === 'play' && this.status === 'hold' && this.hold != null && this.hold.ducked !== false;
    // In Pausa the Hold comes as it ends, below. (Cancelling a Spin out of Pausa's music brings Pausa back.)
    if (!this.pause) this.claimHold();
    const atMs = this.env.nowMs();
    const known = this.allCards.some((c) => c.id === cardId);
    const claim: ClaimInfo = {
      claimId: `cl-${++this.claimCount}`, round: this.round.number, cardId, kind, atMs, position: this.position,
      status: 'queued', outcome: null, completeSince: null, warnings: known && !this.cardsInPlay.includes(cardId) ? ['notSold'] : [],
      markedCard: [], revealUntil: null, cueNext: false,
    };
    this.evaluate(claim); // the console sees the whole card marked from the claim on (D108)
    this.claims.push(claim);
    this.journal({ kind: 'claim.opened', round: claim.round, claimId: claim.claimId, cardId, winKind: kind, position: claim.position }, atMs);
    this.emit({ type: 'claim.opened', claim: copyClaim(claim) });
    if (from !== 'check') {
      // A Claim during a Celebration (a late one): the Celebration comes back if no Claim of this Check is valid.
      this.batch = { claimIds: [], celebration: from === 'celebration' ? this.celebration : null };
      this.celebration = null;
      this.setScene('check');
      if (this.heatSample) this.heatOutNow();
    }
    (this.batch ??= { claimIds: [], celebration: null }).claimIds.push(claim.claimId);
    if (talking && !this.pause) this.setCheckParlem(true);
    // A new card to check: the Celebration waits for it.
    this.celebrationNext = null;
    this.autoCheck = true;
    if (this.pause) {
      // What Pausa saved plays on under the Check, ducked; with nothing saved (a resumed round), the last landed song.
      this.replayDue = true;
      this.endPause();
      this.claimHold();
    }
  }

  /** A claim's Hold: a Spin in flight is cancelled like Hold does ('hold'); too close to its landing, it comes right after. */
  claimHold() {
    this.holdOn(null);
    if (this.transition?.afterLanding === 'hold') this.transition.afterLanding = 'claim';
    // A claim in Aguanta: the song ducks under the presenters, as in Parlem.
    if (this.hold && !this.hold.ducked) this.holdMode(true);
    if (this.hold) this.hold.reason = 'claim';
  }

  /** A claim's card numbers that aren't printed cards (D126); none when no cards are loaded (nothing to check against). */
  unknownCards(cardIds: readonly number[]): number[] {
    if (!this.allCards.length) return [];
    return cardIds.filter((id) => !this.printedTypes.has(id));
  }

  /** The Claim `claimId` if it is this round's and still undecided; otherwise reject the command. */
  undecidedClaim(reqId: string | null, cmd: string, claimId: string): ClaimInfo | null {
    const claim = this.claims.find((c) => c.claimId === claimId);
    if (!claim) {
      this.reject(reqId, cmd, 'unknownClaim', `no claim ${claimId} in round ${this.round.number}`);
      return null;
    }
    if (settled(claim)) {
      this.reject(reqId, cmd, 'unknownClaim', `claim ${claimId} is already decided`);
      return null;
    }
    return claim;
  }

  /**
   * Put the next Claim's Check on screen when one is due and nothing is in the way: none on screen still undecided, a
   * cued one's moment over. A Claim under review comes first (a resumed Game shows it again), then the queue. A resumed
   * Check with nothing left to decide and no pass ends here, as its last ✗'s moment would have (restoreFlow).
   */
  maybeAutoCheck(): boolean {
    if (!this.autoCheck || this.scene !== 'check' || this.pause || this.transition || this.suspense) return false;
    const run = this.check;
    if (run && run.info.cue == null) return false;
    if (run?.nextAt != null && this.env.now() < run.nextAt) return false;
    const next = this.claims.find((c) => c.status === 'reviewing') ?? this.claims.find((c) => c.status === 'queued');
    this.autoCheck = false;
    if (next) {
      this.showCheck(next);
      return true;
    }
    if (!this.checkOver()) return false;
    // Its last card discarded: plain Parlem, as a discard leaves the round (D142); else the fail moment's Hold.
    const lastId = this.batch?.claimIds.at(-1);
    this.finishBatch(false, this.claims.find((c) => c.claimId === lastId)?.status === 'discarded' ? 'discarded' : 'checkFailed');
    return true;
  }

  /**
   * A Check with nothing left to do but end: every Claim decided, none on screen and no Celebration waiting for its
   * press. Only a resumed one is ever like this (a page restarted after its last card's cue): restoreFlow leaves a
   * pass's Celebration waiting for «Celebrem!», and maybeAutoCheck ends one with none once the Check goes on.
   */
  checkOver(): boolean {
    return this.scene === 'check' && this.check == null && this.celebrationNext == null && this.claims.every(settled);
  }

  /** What the card shows from the counted landings now (game/check.ts); the Claim's PRIVATE view follows it. */
  cardResult(claim: ClaimInfo): CheckResult {
    return computeCheck({
      allCards: this.allCards, cardId: claim.cardId, kind: claim.kind, cardType: this.round.cardType, side: this.round.side,
      cardsInPlay: new Set(this.finale?.cardIds ?? this.cardsInPlay), queue: this.standingQueue(), position: this.position,
    });
  }

  evaluate(claim: ClaimInfo): CheckResult {
    const result = this.cardResult(claim);
    claim.outcome = result.outcome;
    claim.completeSince = result.completeSince;
    // A decision by hand keeps its warning (notPassing, wouldPass).
    claim.warnings = [...result.warnings, ...claim.warnings.filter((w) => w === 'notPassing' || w === 'wouldPass')];
    claim.markedCard = result.markedCard.map((s) => ({ ...s }));
    claim.revealUntil = result.revealUntil;
    claim.cueNext = false;
    return result;
  }

  /**
   * A Claim's Check on screen from the counted landings now, nothing revealed (D107): its first reveal waits for a
   * press, and the music from before the Check plays on at the Claim's level until then. A Claim under review comes
   * back under review.
   */
  showCheck(claim: ClaimInfo) {
    const fanfareEndAt = this.check?.fanfareEndAt ?? null;
    this.stopCheck(this.check?.info.cue != null);
    const result = this.evaluate(claim);
    const reviewing = claim.status === 'reviewing';
    if (!reviewing) claim.status = 'checking';
    claim.cueNext = result.revealUntil == null; // nothing to reveal (wrongType): the first press is the cue
    const info: CheckInfo = {
      claimId: claim.claimId, cardId: claim.cardId, kind: claim.kind, outcome: result.outcome, row: result.row, otherRows: result.otherRows,
      // The printed card's type: the projector shows it as the Check's first step (and a wrongType fails on it).
      cardType: this.allCards.find((c) => c.id === claim.cardId)?.type ?? null, side: this.round.side,
      startAtMs: this.env.nowMs(), total: claim.kind === 'standing' ? result.markedCard.length : result.steps.length, revealed: [], auto: false, cue: null, reviewing,
      suspenseIndices: suspenseSteps(result, claim.kind, this.queue.slice(0, this.position + 1), this.night.playCounts()),
    };
    // A Claim under review comes back from where it was (D121), and so does a Check a reloaded page left mid-way (1.6):
    // its earlier reveals as marks, no song replayed, the next reveal waiting for a press. Only while the card still
    // checks the same way (a Back can change it).
    const marks = this.reviewMarks.get(claim.claimId);
    this.reviewMarks.delete(claim.claimId);
    const still = marks && marks.revealed.length <= result.steps.length && marks.revealed.every((m, i) => result.steps[i].songId === m.songId && result.steps[i].landed === m.landed);
    if (still) info.revealed = marks.revealed.map((m) => ({ ...m }));
    // Its next press: another reveal, or the cue once the reveals are over (as `reveal` leaves it).
    if (still && !reviewing) claim.cueNext = result.revealUntil == null || info.revealed.length > result.revealUntil;
    this.journalReveals(claim, info.revealed.length);
    this.check = { info, buildup: null, answeredAt: null, talkAt: null, pendingCorrectAt: null, songs: result.steps, until: result.revealUntil, autoOff: still ? marks.autoOff : false, awaitPress: true, autoAt: null, soundEndAt: null, nextAt: null, failAt: null, fanfareEndAt: null, failSongPicked: false, failPick: null, passAt: null, opening: null };
    this.waitForPress(this.check);
    if (claim.kind !== 'standing') this.setCheckParlem(true);
    // The music is far down once something is revealed, as it was before the Check left the screen.
    if (still && info.revealed.length) this.out.push({ type: 'checkDuck', on: true });
    // An earlier card's verdict left the round's song far down (D660): it comes back for this card's wait, once that
    // card's Failure fanfare is over.
    else if (this.claims.some((c) => settled(c) && this.batch?.claimIds.includes(c.claimId))) {
      this.out.push({ type: 'checkDuck', on: false, at: Math.max(this.env.now(), fanfareEndAt ?? 0) });
    }
    this.emit({ type: 'check.started', check: this.checkInfo()! });
  }

  /** The marks a Claim's Check has on screen, journaled when they changed (`claim.revealed`): a reloaded page comes back
   * at them (1.6). */
  journalReveals(claim: ClaimInfo, revealed: number) {
    if ((this.journaledReveals.get(claim.claimId) ?? 0) === revealed) return;
    if (revealed) this.journaledReveals.set(claim.claimId, revealed);
    else this.journaledReveals.delete(claim.claimId);
    this.journal({ kind: 'claim.revealed', round: claim.round, claimId: claim.claimId, revealed });
  }

  /** Take the Check off screen: its sounds stop and the music comes back up; one still revealing goes back to the queue. */
  stopCheck(keepRoundDown = false) {
    const run = this.check;
    if (!run) return;
    this.check = null;
    // Under review, its marks wait for it to come back on screen (D121).
    if (run.info.reviewing && run.info.revealed.length) this.reviewMarks.set(run.info.claimId, { revealed: run.info.revealed.map((m) => ({ ...m })), autoOff: run.autoOff });
    this.out.push({ type: 'cancelCheck', claimId: run.info.claimId, keepRoundDown: keepRoundDown && this.current != null });
    const claim = this.claims.find((c) => c.claimId === run.info.claimId);
    if (claim?.status === 'checking') claim.status = 'queued';
    if (claim) claim.cueNext = false;
  }

  /** After a Back: the undecided Claims' Checks are out of date; they wait to be run again (one under review stays so). */
  requeueClaims() {
    this.stopCheck();
    for (const c of this.claims) {
      if (settled(c)) continue;
      if (c.status === 'checking') c.status = 'queued';
      this.evaluate(c);
    }
    this.celebrationNext = null;
    this.autoCheck = false;
  }

  /** Whether a Claim's card passes its Check from the counted landings now (evaluated if it hasn't run yet). */
  passes(claim: ClaimInfo): boolean {
    if (claim.outcome == null) this.evaluate(claim);
    return isPassingOutcome(claim.outcome, claim.kind);
  }

  /**
   * The Check's next reveal waits for a press (D107): a card's Check as it comes on screen, Pausa (U107), a Review
   * continued. «Seguides» goes off with it (D117: it goes no further than the cue), so the big button reads «Destapa»
   * and a tap reveals, never a «Destapant…» that reveals nothing until Parlem turns it off (verify #2).
   */
  waitForPress(run: CheckRun) {
    run.talkAt = null;
    run.pendingCorrectAt = null;
    run.awaitPress = true;
    run.autoAt = null;
    this.checkAutoOn = false;
  }

  /** Auto reveals on this Check now (D117, D134): on, not turned off for it, after its first press, before its cue. */
  autoRevealing(run: CheckRun): boolean {
    return this.checkAutoOn && !run.autoOff && !run.awaitPress && !run.info.reviewing && run.info.cue == null && !this.pause;
  }

  /**
   * `checkNext` (D107): the press that expects `step`. The next song's index reveals it; once the reveals stop, the
   * revealed count is the cue; with `celebrationNext`, its step starts the shared Celebration. Anything else is a
   * press that came late or twice: ignored, silently.
   */
  checkNext(claimId: string, step: number) {
    const cn = this.celebrationNext;
    if (cn) {
      if (cn.claimId === claimId && cn.step === step) {
        this.celebrationNext = null;
        this.finishBatch(true);
      }
      return;
    }
    const run = this.check;
    if (!run || run.info.claimId !== claimId || run.info.reviewing || run.info.cue != null) return;
    if (step !== run.info.revealed.length) return;
    const claim = this.claims.find((c) => c.claimId === claimId);
    if (!claim) return;
    const now = this.env.now();
    if (run.buildup) {
      run.answeredAt = now;
      return this.resolveBuildup(run, now);
    }
    // Too soon to be about the answer: a press on its way to end the suspense, or the second of two that did.
    if (run.answeredAt != null && now < run.answeredAt + FLOW.check.suspense.latePressSec) return;
    if (claim.cueNext) this.cue(run, claim, this.passes(claim));
    else this.reveal(run, claim);
  }

  /** Reveal the next song, setting the visual and audio clocks together. A heartbeat starts without its outcome. */
  reveal(run: CheckRun, claim: ClaimInfo) {
    const k = run.info.revealed.length;
    const song = run.songs[k];
    if (!song) return;
    const now = this.env.now();
    this.resolveCorrect(run, now);
    const start = now + FLOW.check.revealLeadSec;
    const { sound, durationSec } = stepSound(song, claim.kind, FLOW.check);
    const suspense = run.info.suspenseIndices?.includes(k) ? suspenseTiming({ index: k, total: run.info.total, kind: claim.kind }, this.heardGrid(k, start), start, FLOW.check.suspense) : null;
    const delay = suspense?.sec ?? FLOW.check.flashSec;
    // «Destapa» ends the Check's Parlem (D368): the revealed song plays out. A suspense starts at its full level.
    if (suspense) this.setCheckParlem(false, 0.01, start);
    else this.setCheckParlem(false);
    const at = start + delay;
    const timed: TimedStep = { ...song, at, transitionAt: start, durationSec, sound, ...(suspense ? { suspense: suspense.heartbeats } : {}) };
    if (suspense) run.buildup = timed;
    else if (sound === 'snippet') run.pendingCorrectAt = at;
    if (k === 0) this.out.push({ type: 'checkDuck', on: true, ...(suspense ? { fadeSec: FLOW.check.suspense.sinkSec } : {}) });
    const step: CheckStep = {
      songId: song.songId, landed: song.landed, atMs: this.env.toEpochMs(start), durationMs: Math.round(delay * 1000),
      ...(suspense ? { suspense: { heartbeatsMs: suspense.heartbeats.map((s) => Math.round(s * 1000)), answered: false } } : {}),
    };
    run.info.revealed.push(step);
    this.playCheckStep(run, timed);
    // An interrupted heartbeat isn't a mark. A restart can ask for this song again without giving away the answer.
    if (!suspense) this.journalReveals(claim, k + 1);
    run.awaitPress = false;
    run.soundEndAt = at + durationSec;
    const last = run.until == null || k >= run.until;
    claim.cueNext = !suspense && last;
    run.talkAt = sound === 'snippet' && !last && !this.checkAutoOn && this.game.checkTalkAuto !== false ? run.soundEndAt : null;
    run.autoAt = this.autoRevealing(run) ? run.soundEndAt + FLOW.check.gapSec : null;
    this.emit({ type: 'check.revealed', claimId: claim.claimId, index: k, step: { ...step } });
  }

  /** The pulse of what the room hears as a reveal is pressed: the song before it, or at the first one the round's own. */
  heardGrid(index: number, now: number): BeatGrid | null {
    if (index > 0) return this.env.checkBeat?.(now) ?? null;
    const cur = this.current;
    return cur && !this.holdMusic && !this.bed ? this.deckGrid({ songId: cur.songId, startCtx: cur.startCtx, offset: cur.offset, rate: cur.rate }, cur.landedDownbeatIndex, now)?.grid ?? null : null;
  }

  playCheckStep(run: CheckRun, step: TimedStep) {
    const index = run.info.revealed.length;
    const next = run.until != null && index <= run.until ? run.songs[index] : undefined;
    const nextSongId = next && stepSound(next, run.info.kind, FLOW.check).sound !== 'still' ? next.songId : null;
    this.out.push({ type: 'checkReveal', claimId: run.info.claimId, step, nextSongId });
  }

  /** Natural resolution and a second A do exactly the same thing. This press never also cues or advances. */
  resolveBuildup(run: CheckRun, now: number) {
    const pending = run.buildup;
    if (!pending) return;
    run.buildup = null;
    const { songId, landed, durationSec, sound } = pending;
    const at = Math.min(now, pending.at);
    const k = run.info.revealed.length;
    const claim = this.claims.find((c) => c.claimId === run.info.claimId)!;
    const step = run.info.revealed[k - 1];
    run.info.revealed[k - 1] = at < pending.at ? { songId, landed, atMs: this.env.toEpochMs(at), durationMs: 0 } : { ...step, suspense: step.suspense && { ...step.suspense, answered: true } };
    this.playCheckStep(run, { songId, landed, durationSec, sound, at });
    if (sound !== 'still') this.out.push({ type: 'sfx', name: sound === 'miss' ? 'buzzer' : 'correct', volume: 'check', at });
    this.journalReveals(claim, k);
    claim.cueNext = !run.info.reviewing && (run.until == null || k > run.until);
    run.soundEndAt = at + durationSec;
    if (run.talkAt != null) run.talkAt = run.soundEndAt;
    if (run.autoAt != null) run.autoAt = run.soundEndAt + FLOW.check.gapSec;
  }

  /**
   * "Enrere" inside a Check (D127, D134): the mark at `step`, the last revealed, goes, and that cell is next again; the
   * previous song plays again from its hook, or at none the music from before the Check comes back up. Auto turns off
   * for this Check. Only while revealing: a press that doesn't match is ignored, silently.
   */
  checkBack(claimId: string, step: number) {
    const run = this.check;
    if (!run || run.info.claimId !== claimId || run.info.reviewing || run.info.cue != null) return;
    const revealed = run.info.revealed;
    if (step !== revealed.length - 1) return;
    const claim = this.claims.find((c) => c.claimId === claimId);
    if (!claim || claim.status !== 'checking') return;
    if (step === -1) {
      // The same journal and queue behaviour as a manual review followed by discard, in one command.
      this.checkReview(null, claim);
      this.discard(claim);
      return;
    }
    run.talkAt = null;
    run.pendingCorrectAt = null;
    run.buildup = null;
    run.answeredAt = null;
    revealed.pop();
    this.journalReveals(claim, revealed.length);
    run.autoOff = true;
    run.autoAt = null;
    claim.cueNext = false;
    const now = this.env.now();
    this.emit({ type: 'check.unrevealed', claimId, index: step, atMs: this.env.toEpochMs(now) });
    const prev = run.songs[step - 1];
    if (!prev) {
      run.soundEndAt = null;
      this.out.push({ type: 'checkDuck', on: false });
      return;
    }
    const at = now + FLOW.check.revealLeadSec;
    const { sound, durationSec } = stepSound(prev, claim.kind, FLOW.check);
    this.playCheckStep(run, { ...prev, at, durationSec, sound });
    run.soundEndAt = at + durationSec;
  }

  /** `checkAuto` (D117): reveal in a row while on. Turning it on reveals at once a Check waiting for its first press. */
  setCheckAuto(on: boolean) {
    this.checkAutoOn = on;
    if (on && this.check) this.check.talkAt = null;
    // «Seguides» reveals: it ends the Check's Parlem, as «Destapa» does (and Parlem turns it off, checkHold).
    if (on) this.setCheckParlem(false);
    const run = this.check;
    if (!run) return;
    if (!on) {
      run.autoAt = null;
      return;
    }
    run.autoOff = false; // asked for again by hand: this Check reveals by itself after all
    if (run.info.reviewing || run.info.cue != null) return;
    run.awaitPress = false;
    const now = this.env.now();
    run.autoAt = Math.max(now, (run.soundEndAt ?? now) + (run.soundEndAt != null ? FLOW.check.gapSec : 0));
    // Due now (nothing sounding): the reveal comes with this press of the toggle.
    if (run.autoAt <= now) this.tickCheck(now);
  }

  /** The automatic reveals and the next card's turn, as the clock passes them. */
  /** The check bus may be cut by the next song. Give its positive stamp an
   * independent envelope, exactly once, including a press during the build. */
  resolveCorrect(run: CheckRun, now: number) {
    if (run.pendingCorrectAt === null) return;
    this.out.push({ type: 'sfx', name: 'correct', volume: 'check', at: Math.min(now, run.pendingCorrectAt) });
    run.pendingCorrectAt = null;
  }

  tickCheck(now: number): boolean {
    const run = this.check;
    if (!run) return false;
    if (run.buildup && !this.pause && now >= run.buildup.at - CHECK_ANSWER_LEAD_SEC) {
      run.answeredAt = run.buildup.at;
      this.resolveBuildup(run, run.buildup.at);
      return true;
    }
    if (run.pendingCorrectAt !== null && now >= run.pendingCorrectAt - CHECK_ANSWER_LEAD_SEC) this.resolveCorrect(run, run.pendingCorrectAt);
    if (run.talkAt != null && now >= run.talkAt) {
      run.talkAt = null;
      this.setCheckParlem(true);
      return true;
    }
    if (run.autoAt != null && now >= run.autoAt) {
      run.autoAt = null;
      if (!this.autoRevealing(run)) return false;
      const claim = this.claims.find((c) => c.claimId === run.info.claimId);
      if (!claim) return false;
      if (claim.cueNext) this.cue(run, claim, this.passes(claim));
      else this.reveal(run, claim);
      return true;
    }
    if (run.nextAt != null && now >= run.nextAt && this.autoCheck) return this.maybeAutoCheck();
    // The fail moment's Hold waits for Pausa's end, as the Celebration does (its music would start over Pausa's).
    if (run.failAt != null && now >= run.failAt && !this.pause) {
      run.failAt = null;
      // A claim that came in meanwhile is checked first.
      if (this.claims.some((c) => c.status === 'queued' || c.status === 'reviewing')) {
        this.autoCheck = true;
        return this.maybeAutoCheck();
      }
      this.finishBatch(false);
      return true;
    }
    if (run.passAt != null && now >= run.passAt && !this.pause) {
      run.passAt = null;
      this.out.push({ type: 'cancelCheck', claimId: run.info.claimId, keepRoundDown: this.current != null });
      // Its fanfare sounded on the cue (F9), or its victory track started there (F77): run.opening.
      this.finishBatch(true);
      return true;
    }
    return false;
  }

  /**
   * The cue (D109, D110): the card passed (valid) or failed, by its reveals or a Review's decision by hand. A pass that
   * isn't the batch's last card shows its plaque with no fanfare; a fail plays the fail moment. Then the next card's
   * Check comes on screen by itself after a moment, or (none left) the batch ends: the last card's pass shows its plaque
   * too, its song playing on under it, and its Celebration follows a moment later (whats-left 3.4). That cue is the
   * presenters' «Celebrem!»: the Celebration's fanfare sound on it, at once (F9: they came with the
   * Celebration, FLOW.check.passPlaqueSec after the press), and the Celebration then starts without them. A victory
   * track with its own fanfare starts there in their place, its song giving way (F77). The last card's fail picks its
   * fail song on the cue: one with its own fanfare comes in then, in the Failure fanfare's place (F77).
   */
  cue(run: CheckRun, claim: ClaimInfo, pass: boolean, manual = false) {
    const atMs = this.env.nowMs();
    // A fast Celebrem goes straight to the fanfare, without layering a pending reveal on top.
    run.pendingCorrectAt = null;
    run.talkAt = null;
    // The cue ends the Check's Parlem (D368): «Celebrem!» or «Fallada» once they've finished talking.
    this.setCheckParlem(false);
    run.autoAt = null;
    run.awaitPress = false;
    run.info.cue = pass ? 'pass' : 'fail';
    run.info.reviewing = false;
    claim.cueNext = false;
    this.decide(claim, pass, manual);
    const more = this.claims.some((c) => c.status === 'queued' || c.status === 'reviewing');
    // The last card's pass shows its plaque first, its song playing on until the Celebration; a win by hand from a
    // Review goes straight to the fanfare (D121). Otherwise the revealed song fades out under the cue.
    const plaque = pass && !more && !manual;
    if (!plaque) this.out.push({ type: 'cancelCheck', claimId: claim.claimId, keepRoundDown: this.current != null });
    this.emit({ type: 'check.cue', claimId: claim.claimId, cue: run.info.cue, ...(manual ? { manual: true } : {}), atMs });
    // The fail song that follows this cue (the last card's, with nothing valid in a batch outside a Celebration), picked
    // now to decide the fanfare (F77): one with its own takes the Failure fanfare's place, unless «Fanfàrria de fallada»
    // is off (D237: then no fanfare plays anyway, and nothing takes its place).
    const failHold = !pass && !more && !this.batchWinners().length && !this.batch?.celebration;
    run.failPick = failHold ? this.holdPick('error') : null;
    const ownFanfare = this.game.autoSounds.failFanfare && run.failPick?.fanfare === false;
    if (!pass) {
      if (!ownFanfare) this.out.push({ type: 'sfx', name: FLOW.failureFanfare, volume: 'failFx' });
      // With «Fanfàrria de fallada» off (D237) the graph mutes it: nothing to wait for, or its length would be silence.
      const fanfareSec = this.game.autoSounds.failFanfare && !ownFanfare ? (this.env.soundSec?.(FLOW.failureFanfare) ?? 0) : 0;
      run.fanfareEndAt = this.env.now() + fanfareSec;
    }
    if (more) {
      run.nextAt = this.env.now() + FLOW.check.nextCardSec;
      this.autoCheck = true;
      return;
    }
    if (plaque) {
      run.passAt = this.env.now() + FLOW.check.passPlaqueSec;
      run.opening = this.celebrationOpening(this.batchCelebrationMusic());
      return;
    }
    if (pass) return this.finishBatch(true);
    // The last card failed: the Celebration of an earlier one waits for one more press; else its ✗ shows for a moment,
    // as between two cards, and the round goes back to the fail moment's Hold.
    if (this.batchWinners().length) {
      this.celebrationNext = { claimId: claim.claimId, step: run.info.revealed.length + 1 };
      return;
    }
    run.failAt = this.env.now() + FLOW.check.nextCardSec;
    if (ownFanfare) {
      // Its fail song comes in on the cue, at its level, as the fanfare would have (F77): the music under the Check comes
      // back up as fast, the round's song washes out under it from now (D366's wash), a fail song before goes at once.
      this.out.push({ type: 'checkDuck', on: false, fadeSec: FLOW.ownFanfareSec, keepRoundDown: this.current != null });
      this.failMusic(this.env.now(), { outSec: FLOW.ownFanfareSec, inSec: FLOW.ownFanfareSec, pick: run.failPick });
      run.failSongPicked = true;
    } else if (!this.pause && !this.current && this.holdMusic && this.bed == null && !this.batch?.celebration) {
      // A fail song from a fail before plays under the Check (no song, no bed): it goes under the fanfare now, as a
      // revealed song would, and a newly picked one comes in at the fanfare's end, so nothing but the fanfare plays
      // between them (F72: «a random one should play after the fanfare»). Never in Pausa: the Hold, after it, picks then.
      this.failMusic(Math.max(this.env.now(), run.fanfareEndAt ?? 0), { outSec: FLOW.check.endFadeSec, pick: run.failPick });
      run.failSongPicked = true;
    }
  }

  /**
   * The Check's own Parlem (D363, D368): a tap toggles it (`hold {on, duck}`, as on the play screen). It ducks the
   * Check's sounds (the revealed song or heartbeat) and turns «Seguides» off (D368: it stops reveals in a row). It
   * never lands a song and never leaves the Check's Hold: the round's music under the Check stays as it is. Aguanta has
   * nothing to hold in a Check (nothing lands there anyway).
   */
  checkHold(reqId: string | null, on: boolean | undefined, duck: boolean | undefined) {
    if (duck === false && on !== false) return this.reject(reqId, 'hold', 'invalid', 'no Aguanta in a Check: nothing lands there');
    if (this.check) this.check.talkAt = null;
    if (on ?? !this.checkParlem) {
      if (this.checkParlem) return;
      this.setCheckParlem(true);
      if (this.checkAutoOn) this.setCheckAuto(false);
      return;
    }
    if (!this.checkParlem) return this.reject(reqId, 'hold', 'notHolding', 'Parlem is off');
    this.setCheckParlem(false);
  }

  /** The Check's Parlem on or off, its sounds ducked to the Parlem level (the songsParlem slider) or back up. */
  setCheckParlem(on: boolean, seconds: number = on ? HOLD.duckSec : HOLD.releaseSec, at?: number) {
    if (this.checkParlem === on) return;
    this.checkParlem = on;
    this.out.push({ type: 'checkTalk', db: on ? this.parlemDb() : 0, seconds, at });
  }

  /** A Claim decided by its cue (or by hand from a Review), journaled. A valid Claim makes a Winner. */
  decide(claim: ClaimInfo, valid: boolean, manual = false) {
    if (claim.outcome == null) this.evaluate(claim); // still note when it completed
    const verdict = valid ? 'valid' : 'invalid';
    claim.status = verdict;
    const atMs = this.env.nowMs();
    // A Winner's position is the Winning song's (the card's completion), else the landing it was claimed on.
    const position = valid ? claim.completeSince ?? claim.position : claim.position;
    const winningSongId = valid && position >= 0 ? this.queue[position] ?? null : null;
    this.journal({
      kind: 'claim.decided', round: claim.round, claimId: claim.claimId, verdict, winningSongId, position,
      ...(claim.outcome ? { outcome: claim.outcome } : {}), ...(manual ? { manual: true as const } : {}),
    }, atMs);
    if (valid) registerVerdict(this, { round: claim.round, kind: claim.kind, cardId: claim.cardId, claimId: claim.claimId, winningSongId, position, atMs, name: null, notes: null });
    this.emit({ type: 'claim.decided', claimId: claim.claimId, cardId: claim.cardId, verdict, atMs });
  }

  /** "Revisió manual" (D119, D120): a Check put under review before its cue; whatever was playing goes on (D118). */
  checkReview(reqId: string | null, claim: ClaimInfo) {
    if (claim.status === 'reviewing') return;
    const run = this.check?.info.claimId === claim.claimId ? this.check : null;
    if (run?.info.cue != null) return this.reject(reqId, 'checkReview', 'invalid', `claim ${claim.claimId} already had its cue`);
    // A Review interrupts any unsettled heartbeat. Continue will ask for the same song again.
    if (run?.buildup) this.checkBack(claim.claimId, run.info.revealed.length - 1);
    const atMs = this.env.nowMs();
    claim.status = 'reviewing';
    claim.cueNext = false;
    this.journal({ kind: 'claim.reviewing', round: claim.round, claimId: claim.claimId }, atMs);
    if (run) {
      run.info.reviewing = true;
      run.talkAt = null;
      run.autoAt = null;
    }
    this.celebrationNext = null;
    this.emit({ type: 'check.reviewing', claimId: claim.claimId, atMs });
  }

  /**
   * The Review's end (D121): continue the Check from where it was (the next reveal waits for a press); win or lose it
   * by hand, straight to that cue (a PRIVATE warning when it goes against the card); or discard it, silently.
   */
  reviewEnd(reqId: string | null, claim: ClaimInfo, outcome: ReviewOutcome) {
    if (claim.status !== 'reviewing') return this.reject(reqId, 'reviewEnd', 'invalid', `claim ${claim.claimId} is not under review`);
    if (outcome === 'discard') return this.discard(claim);
    // The Claim under review comes back on screen if another took its place meanwhile.
    if (this.check?.info.claimId !== claim.claimId) this.showCheck(claim);
    const run = this.check!;
    if (outcome === 'continue') {
      claim.status = 'checking';
      run.info.reviewing = false;
      this.waitForPress(run);
      claim.cueNext = run.until == null || (run.info.revealed.length > 0 && run.info.revealed.length > run.until);
      this.journal({ kind: 'claim.continued', round: claim.round, claimId: claim.claimId });
      return;
    }
    const win = outcome === 'win';
    const passes = this.passes(claim);
    if (win !== passes) claim.warnings = [...claim.warnings.filter((w) => w !== 'notPassing' && w !== 'wouldPass'), win ? 'notPassing' : 'wouldPass'];
    this.cue(run, claim, win, true);
  }

  /**
   * A Review discarded (D121, D124): no verdict, no fanfare, no failure music. The next card's Check, or the batch's
   * end: an earlier pass's Celebration waits for a press; else the round is back in plain Parlem over the music from
   * before the Check (D142).
   */
  discard(claim: ClaimInfo) {
    this.reviewMarks.delete(claim.claimId);
    claim.status = 'discarded';
    claim.cueNext = false;
    this.journal({ kind: 'claim.discarded', round: claim.round, claimId: claim.claimId });
    if (this.check?.info.claimId === claim.claimId) this.stopCheck(this.batchWinners().length > 0);
    if (this.claims.some((c) => c.status === 'queued' || c.status === 'reviewing')) {
      this.autoCheck = true;
      return;
    }
    if (this.batchWinners().length) {
      this.celebrationNext = { claimId: claim.claimId, step: 0 };
      return;
    }
    this.finishBatch(false, 'discarded');
  }

  /** This Check's valid Claims (the batch's). */
  batchWinners(): ClaimInfo[] {
    const ids = this.batch?.claimIds ?? [];
    return this.claims.filter((c) => c.status === 'valid' && ids.includes(c.claimId));
  }

  /**
   * Every card of the claim had its cue: the shared Celebration if one passed; else the Celebration this Check
   * interrupted comes back, or the round goes back to a Hold: the fail moment's error Hold music, or after a discard
   * plain Parlem over the music from before the Check.
   */
  finishBatch(celebrate: boolean, reason: 'checkFailed' | 'discarded' = 'checkFailed') {
    const batch = this.batch;
    const won = this.batchWinners();
    const fanfareEndAt = this.check?.fanfareEndAt ?? null;
    const failSongPicked = this.check?.failSongPicked ?? false;
    const failPick = this.check?.failPick ?? null;
    const opening = this.check?.opening ?? null;
    this.batch = null;
    this.autoCheck = false;
    this.celebrationNext = null;
    this.check = null;
    if (celebrate && won.length) return this.celebrate(roundWin(won.map((c) => c.kind)), batch?.celebration ?? null, opening);
    if (batch?.celebration) {
      // A late Claim during a Celebration was not valid: the Celebration goes on. Its music too: it played on under the
      // Check, unless the page was reloaded meanwhile (Hold music under the resumed Check).
      this.celebration = { ...batch.celebration, sinceMs: this.env.nowMs() };
      this.setScene('celebration');
      if (!this.celebrationMusicOn(this.celebration.music)) {
        this.flowHold('claim');
        this.startCelebrationMusic(this.celebration.music, this.env.now(), { again: true });
      }
      return;
    }
    this.celebrationChoice = null; // it was for a Celebration that didn't come
    this.setScene('play');
    this.status = 'hold';
    // Q32: the round's Parlem starts as the round comes back, so its time on Parlem's corner counts from 0:00 here, not
    // from the claim (the Check's own time isn't the round's).
    this.hold = { since: this.env.now(), reason, ducked: true };
    this.timers.autoAt = null;
    // The fail song the cue picked comes in after the last card's fail fanfare (F72, F77); what plays under it washes out
    // from now (D366). A fail song under the Check, or one with its own fanfare, came in from the cue already.
    if (reason === 'checkFailed' && !failSongPicked) this.failMusic(Math.max(this.env.now(), fanfareEndAt ?? 0), { pick: failPick });
  }

  /** The Check on screen as the state and events show it (auto as it applies to this Check). */
  checkInfo(): CheckInfo | null {
    const run = this.check;
    if (!run) return null;
    const i = run.info;
    const music = this.checkMusic(run);
    return { ...i, otherRows: [...i.otherRows], revealed: i.revealed.map((s) => ({ ...s })), auto: this.checkAutoOn && !run.autoOff, ...(music ? { music } : {}) };
  }

  /**
   * The Hold music that plays with the Check instead of a round's song (F77, `check.music`): the victory track (its
   * plaque's, started on «Celebrem!», or the Celebration's a late Claim interrupted) or a fail song (the last card's,
   * started on its fail cue, or an earlier fail's), named once the runtime has said which, and whether it is far down.
   */
  checkMusic(run: CheckRun): CheckMusicInfo | null {
    const mood = this.bed === 'victory' ? 'celebration' : this.holdMusic ? 'error' : null;
    if (!mood) return null;
    const track = mood === 'celebration' ? this.victoryTrack : this.failTrack;
    return { mood, track: track && { ...track }, low: this.checkDucked(run) };
  }

  /**
   * The music under the Check is far down now (the `checkDuck` effects): from the first reveal to the cue, a Review
   * included (D191), and on the last card's plaque until its Celebration, unless its cue started a track at its level in
   * the fanfare's place (F77: the duck lifts at once). A fail cue, a pass that isn't the last card's (`cancelCheck`) and a
   * step back to no reveal bring it back up.
   */
  checkDucked(run: CheckRun): boolean {
    const { revealed, cue } = run.info;
    if (!revealed.length) return false;
    if (cue == null) return true;
    return cue === 'pass' && run.passAt != null && !run.opening?.started;
  }

  // ---------------------------------------------------------------------------------- the Desgraciat's finale
  /**
   * The finalists (D161, D168): the whole set, in order, or none to call the finale off. A card new to the set must be
   * a valid card of the round still standing; one already in it may have fallen since (it shows in its group). A
   * removal that leaves one standing makes that one the winner (D169's rule 5).
   */
  setFinale(reqId: string | null, cardIds: readonly number[] | undefined) {
    if (this.round.kind !== 'desgraciat') return this.reject(reqId, 'finale', 'invalid', `a ${this.round.kind} round has no finale`);
    if (this.finale && this.finaleInfo()?.winner && this.finaleCued) return this.reject(reqId, 'finale', 'invalid', 'the finale is over');
    if (!cardIds?.length) {
      if (!this.finale) return;
      this.finale = null;
      this.rebuildPhase();
      this.rescheduleAuto();
      this.journal({ kind: 'finale.set', round: this.round.number, cardIds: [] });
      return;
    }
    const unknown = this.unknownCards(cardIds);
    if (unknown.length) return this.reject(reqId, 'finale', 'unknownCard', unknown.join(','));
    const before = this.finale?.cardIds ?? [];
    if (!before.length && cardIds.length < 2) return this.reject(reqId, 'finale', 'invalid', 'a finale starts with two finalists or more');
    if (new Set(cardIds).size !== cardIds.length) return this.reject(reqId, 'finale', 'invalid', 'duplicate finalist');
    const faces = this.roundFaces(cardIds);
    const valid = new Set(faces.map((c) => c.id));
    const notValid = cardIds.filter((id) => !valid.has(id));
    if (notValid.length) return this.reject(reqId, 'finale', 'invalid', `not a card of this round: ${notValid.join(',')}`);
    // Who stands among these finalists (D180's rule among them): a landing that took out all of them counted for none.
    const counted = this.queue.slice(0, Math.max(0, this.position + 1));
    const now = standingRun(faces, counted).fallAt;
    // D168: a card that has fallen isn't added (one already in the set stays, as fallen).
    const fallen = cardIds.filter((id) => !before.includes(id) && now.has(id));
    if (fallen.length) return this.reject(reqId, 'finale', 'invalid', `already fallen: ${fallen.join(',')}`);
    // D183: nothing by hand brings a fallen finalist back, not even a removal that would undo the landing that took them
    // out (only Enrere undoes a landing).
    const was = before.length ? standingRun(this.phaseModel.valid, counted).fallAt : new Map<number, number>();
    const revived = cardIds.filter((id) => was.has(id) && !now.has(id));
    if (revived.length) return this.reject(reqId, 'finale', 'invalid', `a fallen finalist can't come back: ${revived.join(',')}`);
    const removal = cardIds.length < before.length && cardIds.every((id) => before.includes(id));
    this.finale = { cardIds: [...cardIds], byHand: false };
    this.rebuildPhase();
    const byHand = removal && this.finaleStanding().length === 1;
    this.finale.byHand = byHand;
    this.journal({ kind: 'finale.set', round: this.round.number, cardIds: [...cardIds], ...(byHand ? { byHand: true as const } : {}) });
    this.rescheduleAuto();
  }

  /** The finalists still standing after the counted landings, in their order (before any winning group is decided). */
  finaleStanding(): number[] {
    return this.finaleInfo()?.standing ?? [];
  }

  /**
   * The finale from its finalists and the counted landings (D169): at each landing the finalists with that song fall
   * together, as one group. A landing that would take everyone left takes nobody. One left wins,
   * including when a removal by hand leaves one standing.
   */
  finaleInfo(): FinaleInfo | null {
    const f = this.finale;
    if (!f) return null;
    // The finalists among themselves along the counted landings (D180): a landing takes out each finalist with that
    // song, unless it would take out all of them; then it counts for none, and the finale goes on to exactly one.
    const run = standingRun(this.phaseModel.valid, this.queue.slice(0, Math.max(0, this.position + 1)));
    const atMsOf = (p: number) => this.landings.findLast((l) => !l.undone && l.position === p)?.atMs ?? this.env.nowMs();
    const positions = [...new Set(run.fallAt.values())].sort((a, b) => a - b);
    const fallen: FinaleFall[] = positions.flatMap((p) =>
      f.cardIds.filter((id) => run.fallAt.get(id) === p).map((cardId) => ({ cardId, position: p, songId: this.queue[p] ?? null, atMs: atMsOf(p) })));
    const standing = f.cardIds.filter((id) => !run.fallAt.has(id));
    let winner: FinaleWinner | null = null;
    if (standing.length === 1) {
      const lastFall = positions.at(-1);
      // Left alone by a landing, or by a removal by hand (D169's rule 5).
      winner = f.byHand || lastFall == null
        ? { cardId: standing[0], position: this.position, songId: this.position >= 0 ? this.queue[this.position] ?? null : null, atMs: this.env.nowMs(), byHand: true }
        : { cardId: standing[0], position: lastFall, songId: this.queue[lastFall] ?? null, atMs: atMsOf(lastFall) };
    }
    return { cardIds: [...f.cardIds], standing, fallen, winner, cued: this.finaleCued };
  }

  /** The finale has its winner and waits for the presenters' cue (`finaleCue`): no song lands meanwhile. */
  finaleDecided(): boolean {
    return this.finaleInfo()?.winner != null && !this.finaleCued;
  }

  /**
   * The presenters' cue once the finale has its winner (D169, D180): the winner's Claim is opened and decided valid (the
   * journal's claim.opened and claim.decided, `manual` when a removal by hand decided it), and the Celebration starts
   * with its fanfare.
   */
  finaleCue(reqId: string | null) {
    const info = this.finaleInfo();
    if (!info?.winner) return this.reject(reqId, 'finaleCue', 'invalid', 'the finale has no winner yet');
    if (this.finaleCued) return;
    this.finaleCued = true;
    const w = info.winner;
    const atMs = this.env.nowMs();
    const claim: ClaimInfo = {
      claimId: `cl-${++this.claimCount}`, round: this.round.number, cardId: w.cardId, kind: 'standing', atMs, position: this.position,
      status: 'queued', outcome: null, completeSince: null, warnings: [], markedCard: [], revealUntil: null, cueNext: false,
    };
    this.evaluate(claim);
    claim.completeSince = w.position;
    this.claims.push(claim);
    this.journal({ kind: 'claim.opened', round: claim.round, claimId: claim.claimId, cardId: w.cardId, winKind: 'standing', position: claim.position }, atMs);
    this.emit({ type: 'claim.opened', claim: copyClaim(claim) });
    this.decide(claim, true, w.byHand === true);
    this.timers.autoAt = null;
    this.celebrate('standing', null);
  }

  // ---------------------------------------------------------------------------------- Celebration
  /**
   * A valid Line (it confirms the Line: the Phase climbs towards the Bingo) or a valid Bingo (the round is
   * over): the Clear fanfare, an impact, then the Celebration's music; or a victory track with its own fanfare at once
   * in their place (F77). A Claim during a Celebration that adds a Winner of the same kind keeps its music. `opened`:
   * the opening already happened on the presenters' cue, before the plaque (cue, F9).
   */
  celebrate(kind: WinKind, previous: CelebrationInfo | null, opened: CelebrationOpening | null = null) {
    if (kind === 'line' && !this.round.lineConfirmed) this.confirmLine();
    const same = previous?.kind === kind;
    const music: CelebrationMusic = previous && same ? previous.music : this.celebrationChoice ?? this.preferredMusic(kind);
    this.celebrationChoice = null;
    const celebration = this.celebrationOf(kind, this.env.nowMs(), music);
    if (!same) this.winningHook = this.hookOf(celebration.winningSongId);
    this.celebration = celebration;
    this.setScene('celebration');
    this.flowHold('claim');
    const now = this.env.now();
    const opening = opened ?? this.celebrationOpening(same ? null : music);
    // The music it opened with plays on; another (the presenters changed it during the plaque) comes in under the fanfare.
    if (!same && opening.started !== music) this.startCelebrationMusic(music, now + FLOW.celebration.musicDelaySec, opening.pick ? { pick: opening.pick } : {});
    this.emit({ type: 'celebration.started', celebration: { ...celebration, cardIds: [...celebration.cardIds] } });
  }

  /** The music the batch's Celebration starts (celebrate's rule), or null when it keeps the one playing (it adds a
   * Winner to a Celebration of the same kind). */
  batchCelebrationMusic(): CelebrationMusic | null {
    const kind = roundWin(this.batchWinners().map((c) => c.kind));
    if (this.batch?.celebration?.kind === kind) return null;
    return this.celebrationChoice ?? this.preferredMusic(kind);
  }

  /**
   * The room hears a Hold music track (audio/holdmusic.ts onTrack, as it comes in): a Celebration's victory track is
   * named in the state, with its cover (F23), as the Break's tracks are: `celebration.track`, and with a Check
   * `check.music` (F77); a fail song is too: `holdMusicTrack`, and with a Check `check.music`. The intros' tracks are named
   * too, while they play: `introTrack`.
   */
  holdTrack(mood: 'error' | 'celebration' | 'intro', label: { title: string | null; artist: string | null; cover: string | null }): Effect[] {
    if (!label.title) return this.flush();
    const track = { title: label.title, artist: label.artist, cover: label.cover };
    // The victory track is the scene's music from its start: the Celebration's, or its plaque's when it has its own
    // fanfare (F77: it starts on «Celebrem!», before the Celebration).
    if (mood === 'celebration' && this.bed === 'victory') {
      this.victoryTrack = track;
      this.emitState();
    } else if (mood === 'error' && this.holdMusic) {
      this.failTrack = track;
      this.emitState();
    } else if (mood === 'intro' && this.bed === 'intro') {
      this.introTrack = track;
      this.emitState();
    }
    return this.flush();
  }

  /**
   * The Celebration's opening, now: the Clear fanfare (on the win's slider); or, when the music it starts
   * (`music`; null: it keeps the music playing) is a victory track with its own fanfare at its start (F77), picked now,
   * that track at once in their place, on their beat, with «Fanfàrria de victòria» on (D237: off, no fanfare plays, so
   * nothing takes its place). The track's own fanfare is the fanfare and its hit: the impact goes with the app's. The
   * music under the Check comes back up as fast, and the revealed song gives way. A victory track already playing (a
   * Celebration over one) plays on, so the app's fanfare plays.
   */
  celebrationOpening(music: CelebrationMusic | null): CelebrationOpening {
    const at = this.env.now() + FLOW.celebration.fanfareLeadSec;
    const pick = music === 'victory' && this.bed !== 'victory' ? this.holdPick('celebration') : null;
    if (pick?.fanfare === false && this.game.autoSounds.winFanfare) {
      this.out.push({ type: 'checkDuck', on: false, fadeSec: FLOW.ownFanfareSec, keepRoundDown: this.current != null });
      this.startCelebrationMusic('victory', at, { pick, fadeSec: FLOW.ownFanfareSec });
      return { started: 'victory', pick };
    }
    this.out.push({ type: 'sfx', name: FLOW.celebration.fanfare, at, volume: 'winFx' });
    return { started: null, pick };
  }

  /**
   * Parlem in a Celebration (D117): it only ducks the Celebration's music under the voices, and brings it back; it never
   * ends the Celebration or lands a song (that is Next's, D142). Aguanta has nothing to hold there: the Celebration's
   * music already plays on at full volume and nothing lands by itself.
   */
  celebrationHold(reqId: string | null, on: boolean | undefined, duck: boolean | undefined) {
    const c = this.celebration;
    if (!c) return;
    if (duck === false && on !== false) return this.reject(reqId, 'hold', 'invalid', 'no Aguanta in a Celebration: its music plays on');
    if (on ?? !c.parlem) {
      if (c.parlem) return;
      c.parlem = true;
      this.out.push({ type: 'bedDuck', db: this.parlemDb(), seconds: HOLD.duckSec });
      return;
    }
    if (!c.parlem) return this.reject(reqId, 'hold', 'notHolding', 'Parlem is off');
    c.parlem = false;
    this.out.push({ type: 'bedDuck', db: 0, seconds: HOLD.releaseSec });
  }

  /** Parlem is on over this scene's own music: at the doors, in the Break or on the end screen (F32, Q13). */
  sceneTalking(): boolean {
    return (this.scene === 'before' || this.scene === 'interval' || this.scene === 'after') && this.sceneTalk;
  }

  /** Background music uses the same quiet level as a show Pause. Parlem never ducks it twice. */
  setLevelDb(set = this.bedSet): number {
    return set !== 'pausa' && this.sceneTalking() ? this.parlemDb() : INTERVAL.volumeDb;
  }

  /**
   * Parlem at the doors, in the Break and on the end screen (F32, Q13; GLOSSARY › Hold: the music ducks under the
   * presenters' voices): it only ducks the scene's music (the doors' break playlist, the Break's set or Pausa's when the
   * presenters picked it, D228, the end's set) on Parlem's slider, and brings it back. Nothing lands there anyway, so
   * there is nothing else to hold, and Aguanta has nothing to do there: the music already plays on at full volume.
   */
  sceneHold(reqId: string | null, on: boolean | undefined, duck: boolean | undefined) {
    if (duck === false && on !== false) return this.reject(reqId, 'hold', 'invalid', `no Aguanta in scene ${this.scene}: its music plays on`);
    const talking = this.sceneTalking();
    if (on ?? !talking) {
      if (talking) return;
      this.sceneTalk = true;
      this.out.push({ type: 'setLevel', set: this.bedSet, db: this.setLevelDb(), seconds: HOLD.duckSec });
      return;
    }
    if (!talking) return this.reject(reqId, 'hold', 'notHolding', 'Parlem is off');
    this.sceneTalk = false;
    this.out.push({ type: 'setLevel', set: this.bedSet, db: this.setLevelDb(), seconds: HOLD.releaseSec });
  }

  /**
   * A Celebration's music playing with no Celebration on and no song (the state's `celebrationMusicPlaying`): the bed a
   * Line's Celebration left (its Next, until the Spin starts out of it; what a cancelled Spin or Back brings back), the
   * Celebration a late Claim's Check interrupted, the victory track «Celebrem!» started on the plaque. None in Pausa.
   */
  celebrationMusicPlaying(): CelebrationMusicPlaying | null {
    if (this.celebration || this.current || this.pause) return null;
    if (this.bed === 'victory') return { music: 'victory', winningSongId: null, track: this.victoryTrack && { ...this.victoryTrack } };
    if (this.bed === 'winningSong') return { music: 'winningSong', winningSongId: this.celebrationSongId(this.batch?.celebration) ?? this.lastWinningSongId, track: null };
    return null;
  }

  /** The round's Celebration of `kind`: every valid Claim of that kind shares it; the earliest Winning song leads. */
  preferredMusic(kind: WinKind): CelebrationMusic {
    if (kind === 'standing' && this.game.bingoMusic === 'lastReveal') return 'victory';
    return (kind === 'line' ? this.game.lineMusic : this.game.bingoMusic) ?? defaultCelebrationMusic(kind);
  }

  celebrationSongId(c: CelebrationInfo | null | undefined): number | null {
    return c?.music === 'lastReveal' ? c.lastRevealId ?? c.winningSongId : c?.winningSongId ?? null;
  }

  celebrationOf(kind: WinKind, sinceMs: number, music: CelebrationMusic): CelebrationInfo {
    const ids = new Set(this.claims.filter((c) => c.status === 'valid' && c.kind === kind).map((c) => c.claimId));
    const won = this.winners.filter((w) => ids.has(w.claimId));
    const first = won.filter((w) => w.winningSongId != null).sort((a, b) => a.position - b.position)[0];
    const last = this.claims.findLast((claim) => claim.claimId === won.at(-1)?.claimId);
    const lastRevealId = last && kind !== 'standing' ? this.cardResult(last).steps.slice(0, this.journaledReveals.get(last.claimId) ?? 0).at(-1)?.songId : null;
    return { kind, ...(lastRevealId != null ? { lastRevealId } : {}), round: this.round.number, cardIds: [...new Set(won.map((w) => w.cardId))], winningSongId: first?.winningSongId ?? null, sinceMs, music, parlem: false };
  }

  /** The hook a song landed on this round (its Celebration loops it), if known. */
  hookOf(songId: number | null): string | null {
    if (songId == null) return null;
    if (this.current?.songId === songId) return this.current.hookId;
    return this.history.findLast((h) => h.songId === songId)?.hookId ?? null;
  }

  /**
   * The presenters change the Celebration's music. It has opened already (its fanfare, or a victory track's own in its
   * place, F77), with or without a restart since: the victory track starts past its intro, so one with its own fanfare
   * there never plays a second fanfare (F77: «it plays 2 times and sounds bad»). Picked during the Check instead
   * (`celebrationChoice`), it is the opening's music and starts from its top.
   */
  celebrationMusic(choice: CelebrationMusic) {
    if (!this.celebration) return;
    this.celebration.music = choice;
    this.startCelebrationMusic(choice, this.env.now(), { again: true });
  }

  /** Whether `choice` is what plays as the scene's music now. */
  celebrationMusicOn(choice: CelebrationMusic): boolean {
    return choice !== 'holdMusic' && this.bed === (choice === 'lastReveal' ? 'winningSong' : choice);
  }

  /**
   * The Celebration's music from `at`, fading in over `fadeSec`: a ducked song or Hold music gives way to it. The
   * victory track is `pick` (F77: the opening picked it to decide the fanfare; absent: the runtime's pick now).
   * `again`: a Celebration that already opened gets its music back (a restarted show) or changes it (the presenters):
   * the victory track from its loop, past its intro, so one with its own fanfare there doesn't play a second fanfare (as
   * restoreMusic's after a cancelled Spin).
   */
  startCelebrationMusic(choice: CelebrationMusic, at: number, { pick, fadeSec = FLOW.celebration.musicFadeSec, again = false }: { pick?: HoldMusicPick | null; fadeSec?: number; again?: boolean } = {}) {
    const c = FLOW.celebration;
    const songId = this.celebrationSongId(this.celebration);
    if (choice === 'lastReveal') choice = songId == null ? 'victory' : 'winningSong';
    if (choice === 'winningSong') this.winningHook = this.celebration?.music === 'lastReveal' ? null : this.hookOf(songId);
    const levelDb = choice === 'winningSong' ? c.winningSongDb : choice === 'victory' ? c.victoryDb : HOLD.holdMusicLevelDb;
    const track = choice === 'victory' ? (pick === undefined ? this.holdPick('celebration') : pick) : null;
    this.out.push({
      type: 'celebrationMusic', choice, songId, hookId: this.winningHook, at, fadeSec, levelDb,
      ...(track ? { track: track.track } : {}), ...(again && choice === 'victory' ? { skipIntro: true as const } : {}),
    });
    this.victoryTrack = null; // until the runtime says which track it started (holdTrack)
    this.victoryTrackName = track?.track ?? null;
    this.current = null;
    this.holdMusic = false;
    this.bed = choice === 'holdMusic' ? null : choice;
  }

  /** From a Line's Celebration back to the round (its music gives way to the next Spin's build). */
  leaveCelebration() {
    // Its music plays on into the next Spin, which remembers it (musicNow): its Winning song with it.
    this.lastWinningSongId = this.celebrationSongId(this.celebration);
    this.celebration = null;
    this.setScene('play');
  }

  // ---------------------------------------------------------------------------------- Interval and rounds
  startInterval() {
    this.celebration = null;
    this.sceneTalk = false;
    this.breakEndMs = null;
    this.breakEndAuto = false;
    // «Auto» steers the night (plan/night.ts): a normal Break's countdown is its steer's; the presenters can still move it
    // (F31, D398). Journaled as its end, so a resumed Break keeps it.
    this.autoReturns(this.round.number + 1);
    const steered = this.steeredBreakSec();
    this.interval = this.intervalFrom(this.env.nowMs());
    this.setScene('interval');
    if (steered != null) {
      this.breakEndMs = this.interval.sinceMs + 1000 * steered;
      this.breakEndAuto = true;
      this.interval = this.intervalFrom(this.interval.sinceMs);
      this.journal({ kind: 'interval.end', round: this.round.number, endMs: this.breakEndMs, by: 'auto' });
      this.steeredBreak = { round: this.round.number, sec: steered, plannedSec: breakSecAfter(this.plan, this.round.number, FLOW.intervalGuideSec) };
    }
    this.playIntervalMusic('breaks');
  }

  /** The Interval after this round: its countdown guide is the plan's Interval plus any Throw planned after it, unless the
   * presenters set when it ends (F31). */
  intervalFrom(sinceMs: number): IntervalInfo {
    const plannedSec = breakSecAfter(this.plan, this.round.number, FLOW.intervalGuideSec);
    const guideEndMs = this.breakEndMs ?? sinceMs + 1000 * plannedSec;
    // Auto's countdown says so while it is still Auto's (the console's «Descans de 2:25: anem tard.»).
    const steered = this.breakEndAuto && this.breakEndMs != null ? { sec: Math.round((this.breakEndMs - sinceMs) / 1000), plannedSec } : null;
    return { sinceMs, nextRound: this.round.number + 1, guideEndMs, ...(steered ? { steered } : {}) };
  }

  /**
   * When this Break ends (F31: the consoles move it by minutes or set a clock time): its guide's end, so the projector's,
   * the phones' and the consoles' countdowns follow it at once. Journaled, as the Break's start is (its `scene.changed`);
   * a Plan pushed later keeps it. Rounds still start by hand.
   */
  setBreakEnd(reqId: string | null, endMs: number) {
    const i = this.interval;
    if (!i) return;
    const end = Math.round(endMs);
    if (end < i.sinceMs || end > i.sinceMs + INTERVAL_END_MAX_SEC * 1000) {
      return this.reject(reqId, 'intervalEnd', 'invalid', `the Break ends after it started, within ${INTERVAL_END_MAX_SEC / 3600} h`);
    }
    if (end === i.guideEndMs) return;
    this.breakEndMs = end;
    this.breakEndAuto = false;
    this.interval = this.intervalFrom(i.sinceMs);
    this.journal({ kind: 'interval.end', round: this.round.number, endMs: end });
  }

  /** The planned Interval (the plan's intervalMinutes), else the default guide. */
  intervalSec(): number {
    return this.plan ? this.plan.schedule.intervalMinutes * 60 : FLOW.intervalGuideSec;
  }

  /**
   * The edition's Game plan, as the relay pushes it (`relay.plan`, checked by the runtime): the Schedule then follows
   * the planned rounds' kinds, the planned Interval and Throws. Not part of the Game (not journaled): it is the
   * edition's setup, and a restarted page gets it again from the relay. Its volumes are the exception (D139).
   */
  setPlan(plan: GamePlan | null): Effect[] {
    this.plan = plan;
    this.planVersion++;
    // Only a new Game takes the default. A paused or restored Game keeps its journal's choice.
    if (plan?.edition && this.freshGame && !this.rehearsal && this.scene !== 'after' && this.printedTypes.size) {
      const live = this.liveCards;
      // The relay can replace an old cached plan. Rebind only an untouched game at the doors.
      if (!live || (live.edition !== plan.edition && this.scene === 'before' && !this.manualField &&
          !this.roundInJournal && !this.cardsInPlay.length && !live.seen.length && !live.excluded.length)) {
        this.setDetection(plan.edition, live?.enabled ?? true);
      }
    }
    // A Game that set no volume yet starts from the edition's (D139), never one mid-Game.
    if (plan?.volumes && !this.volumesSet) {
      this.volumes = unityVolumes(plan.volumes);
      this.journaledVolumes = { ...plan.volumes };
      this.volumesSet = true;
      this.pushVolumes();
      this.journal({ kind: 'settings.changed', settings: this.journalSettings() });
    }
    if (this.interval) this.interval = this.intervalFrom(this.interval.sinceMs);
    this.updateNudge();
    this.emitState();
    return this.flush();
  }

  /**
   * A music set (D129): the breaks' in the Interval, the end's after the Game. The music playing, such as the victory
   * track, hands over to it on its own downbeat, so the end of a round flows into the Interval.
   */
  playIntervalMusic(set: MusicSet) {
    if (this.scene !== 'before') this.flowHold('music');
    if (this.bed === 'interval' && this.bedSet === set) return;
    this.startPlaylist(set);
  }

  startPlaylist(set: MusicSet) {
    this.silenceAsked = false;
    this.out.push({
      type: 'intervalMusic', set, at: this.env.now(), fadeSec: INTERVAL.fadeInSec, levelDb: this.setLevelDb(set),
      run: this.sceneSinceMs, place: this.musicPlace(set), ...(this.scene === 'before' && set === 'breaks' ? { doors: true } : {}),
    });
    this.current = null;
    this.holdMusic = false;
    this.bed = 'interval';
    this.bedSet = set;
    this.intervalNow = null;
  }

  /**
   * An intro's music (D129): the Welcome's or the round's own track (intro-music.json), looping low as if in Parlem, from
   * the intro through its Shuffle until the first Spin builds out of it (U99).
   */
  playIntroMusic() {
    this.flowHold('music');
    if (this.bed === 'intro' && this.introMoment === this.introMomentNow()) return;
    this.startIntroMusic(this.env.now());
    this.current = null;
    this.intervalNow = null;
  }

  /** The intro whose music belongs now: the Welcome, the round introduced, or the one whose Shuffle has run. */
  introMomentNow(): IntroMoment {
    return this.intro ? (this.intro.welcome ? 'welcome' : this.intro.round) : this.round.number;
  }

  startIntroMusic(at: number) {
    const moment = this.introMomentNow();
    this.out.push({ type: 'introMusic', moment, at, fadeSec: INTRO.fadeInSec, levelDb: INTRO.levelDb });
    // The runtime names the track as it comes in; the same intro's comes back with its name.
    if (moment !== this.introMoment) this.introTrack = null;
    this.introMoment = moment;
    this.bed = 'intro';
    this.holdMusic = false;
  }

  /**
   * The runtime: a set's track took over at `at` (audio clock). Shown in the state while that set plays; a report that
   * comes after the music gave way is ignored. Pausa's set (D129) plays for Pausa (`pausaNow`) and for a break that
   * picked it (D228, `intervalNow`): one player, so its reports go to whichever is on.
   */
  intervalTrack(track: Omit<IntervalTrackInfo, 'sinceMs'> & { previous: boolean; place: number }, at = this.env.now(), set: MusicSet = this.bedSet): Effect[] {
    const info = { title: track.title, artist: track.artist, index: track.index, count: track.count, cover: track.cover, sinceMs: Math.round(this.env.toEpochMs(at)), previous: track.previous };
    if (this.pause) {
      if (set !== this.pause.music) return this.flush();
      this.pausaNow = info;
    }
    else if (this.bed === 'interval' && this.bedSet === set) this.intervalNow = info;
    else return this.flush();
    // Further along the set's order than any track before it (not one «back» went to): the order goes on after it, in
    // every later run and after a restart. A sound test's tracks never get here.
    if (track.place >= this.musicPlace(set)) {
      const playlist = musicPlaylist(set);
      this.musicNext[playlist] = track.place + 1;
      this.journal({ kind: 'music.track', set: playlist, place: track.place });
    }
    this.emitState();
    return this.flush();
  }

  /** Where a music set's next run starts in the Game's order: one past the furthest track of it that came in this Game. */
  musicPlace(set: MusicSet): number {
    return this.musicNext[musicPlaylist(set)] ?? 0;
  }

  /**
   * Introduce a round: its name and prizes on screen while its intro music plays. No Queue yet. The night's first intro
   * has two steps: `welcome` (the presenters introduce themselves and explain the game: no round named, no prizes yet),
   * then the round's own, as every later round's. Both are one intro, which counts from the Welcome. `again`: a test jump,
   * which may come from `roundStart` itself (the scene rules keep the presenters' intro out of it).
   */
  roundIntro(number: number, kind: RoundKind, cardType: string, side: number, { again = false, welcome = false }: { again?: boolean; welcome?: boolean } = {}) {
    this.autoReturns(number);
    this.pending = null;
    this.celebration = null;
    // Out of a Break, the intro remembers it (F56): Enrere goes back to it as it was. (The journal's replay reads the same
    // from the scene it leaves.)
    const fromBreak = this.scene === 'interval' ? { sinceMs: this.sceneSinceMs, endMs: this.breakEndMs, endByAuto: this.breakEndAuto, set: this.bedSet } : null;
    this.interval = null;
    // Between the Welcome and the prizes: the same intro.
    const sinceMs = this.introAfterDoors() ? this.intro?.sinceMs : undefined;
    this.intro = { round: number, kind, cardType, side, sinceMs: sinceMs ?? this.env.nowMs(), fromBreak, ...(welcome ? { welcome: true as const } : {}) };
    this.setScene('roundStart', number, kind, cardType, side, { again: again || sinceMs !== undefined, sinceMs });
    if (welcome) return this.playIntroMusic();
    // Announcing a round reveals its prizes (unless the plan keeps them all secret: plan.ts revealedRounds).
    this.revealPrizes(number, 'intro');
    // Its intro music, whose own start leads in, straight away: no fanfare for now, the presenters name the round
    // themselves (the user, 4 Dec 2026), and they open the night themselves too, with no recorded voice (5 Dec 2026).
    this.playIntroMusic();
  }

  /** A round's prizes revealed, once per way (the journal's `prizes.revealed`). */
  revealPrizes(round: number, by: 'presenters' | 'intro') {
    if (this.prizesRevealed.some((r) => r.round === round && r.by === by)) return;
    this.prizesRevealed.push({ round, by });
    this.journal({ kind: 'prizes.revealed', round, by });
  }

  /** Run a round's public Shuffle. The intro's music goes on under it (or the breaks'), and the first Spin builds out of it. */
  newRound(number: number, kind: RoundKind, cardType: string, side: number) {
    const keepMusic = (this.bed === 'interval' || this.bed === 'intro') && !this.current && !this.transition && !this.suspense;
    this.announceCancel('newRound');
    this.stopCheck();
    // Journaled before `round.started`, which ends the intro in the record too.
    if (this.scene !== 'roundStart') this.setScene('roundStart', number, kind, cardType, side);
    this.startRound(number, kind, cardType, side, { stop: !keepMusic, shuffle: true, keepMusic });
    if (!keepMusic && this.unlocked) this.playIntroMusic();
  }

  /**
   * The end of the Game: the end's music plays until the laptop is disconnected (D137). A storm from the night's last
   * round's Celebration carries on into the end screen (D644), as if started there: playing, the Celebration's music
   * stops under it and the end's music waits until it ends or is stopped; stopped by a tap, the end's music starts and the
   * next tap resumes it. Every other way to the end, and every other scene change, ends a throw song.
   */
  endGame() {
    const carry = this.scene === 'celebration' && this.isLastRound() && this.throwSong?.song === 'storm' && !this.pause;
    if (this.transition) this.cancel(this.transition, 'hold');
    if (this.suspense) this.cancelSuspense(this.suspense, 'hold');
    this.pending = null;
    this.stopCheck();
    if (this.pause) this.dropPause();
    this.batch = null;
    this.autoCheck = false;
    this.celebrationNext = null;
    this.celebration = null;
    this.interval = null;
    this.intro = null;
    this.dropShuffle();
    this.setScene('after', undefined, undefined, undefined, undefined, { keepThrow: carry });
    if (carry && this.throwSong?.playing) return this.endMusicAfterStorm();
    // The end set from its first song; the presenters say goodbye themselves (5 Dec 2026: no recorded voice).
    this.playIntervalMusic('end');
  }

  /** D644: the storm plays on alone into the end screen; the Celebration's music under it stops for good, silently. */
  endMusicAfterStorm() {
    this.flowHold('music');
    this.out.push({ type: 'musicOff', at: this.env.now(), fadeSec: INTERVAL.fadeInSec });
    this.current = null;
    this.holdMusic = false;
    this.bed = null;
    this.intervalNow = null;
    this.endMusicDue = true;
  }

  /** The storm carried on into the end screen has ended or been stopped (D644): the end's music starts now. */
  startDueEndMusic() {
    if (!this.endMusicDue) return;
    this.endMusicDue = false;
    if (this.scene === 'after') this.playIntervalMusic('end');
  }

  // ------------------------------------------------------------------ rehearsal test tools (TEST_COMMANDS, never the night)
  /** Preparing a slider and landing on it must use the same phase rules and the same draw. */
  private phasesFor({ valid, kind, start, seed }: Omit<PhaseModel, 'plan'>, queue: number[]) {
    if (!valid.length) return null;
    const input = { cards: valid, queue, startPosition: start, seed };
    return kind === 'standing' ? standingPlan(input) : phasePlan({ ...input, kind, cardsInPlayCount: valid.length });
  }

  private previewRound(reqId: string, number: number, owner: string) {
    const planned = roundPlan(this.plan, number);
    const kind = planned?.kind ?? 'normal';
    const cardType = planned?.cardType || defaultCardType(kind);
    const side = this.plannedSide(number, kind, cardType);
    const pool = this.roundPool(cardType, side);
    if (pool == null) return this.reject(reqId, 'testPreview', 'invalid');
    const drawn = this.drawQueue(cardType, kind, side, pool);
    const valid = validCards(this.allCards, this.cardsInPlay, cardType, side);
    const phaseSeed = Math.floor(this.env.random() * 2 ** 32) >>> 0;
    const plan = this.phasesFor({ valid, kind: firstClimb(kind), start: 0, seed: phaseSeed }, drawn.queue);
    // Keep distinct rehearsals from different consoles independent, without retaining an unbounded history.
    if (this.previews.size >= 64) this.previews.delete(this.previews.keys().next().value!);
    this.previews.set(owner + ':' + reqId, { number, kind, side, cardType, pool, cards: this.cardsInPlayText, drawn, phaseSeed });
    this.emit({ type: 'test.preview', reqId, owner, round: number, count: drawn.queue.length, phases: plan?.map(step => step.phase) ?? [] });
  }

  /**
   * `testJump`: round `number`'s intro, or with `songs` that round in play with its first `songs` songs counted, in the
   * same Game (the cards in play, the settings and the volumes stay). The round is the plan's (its kind, card type and
   * side, as `plannedSide` reads it), else a normal round on the default card type. Whatever plays stops at once, as with
   * Panic, and the jump lands once the runtime has let go of it (TEST_JUMP.settleSec, `landJump`): until then every other
   * command is `busy`. A refused jump stops nothing. Another jump meanwhile replaces it.
   */
  testJump(reqId: string, number: number, songs: number | null, check?: 'line' | 'bingo', cardId?: number, preview?: string, owner = '') {
    const planned = roundPlan(this.plan, number);
    const kind = planned?.kind ?? 'normal';
    const cardType = planned?.cardType || defaultCardType(kind);
    const side = this.plannedSide(number, kind, cardType);
    const pool = this.roundPool(cardType, side);
    if (pool == null) return this.reject(reqId, 'testJump', 'invalid', `card type ${cardType} has no side ${side}`);
    let play: TestJumpTarget['play'] = null;
    if (songs != null || check) {
      const prepared = preview ? this.previews.get(owner + ':' + preview) : undefined;
      if (preview && (!prepared || prepared.cards !== this.cardsInPlayText || prepared.number !== number ||
          prepared.kind !== kind || prepared.side !== side || prepared.cardType !== cardType || prepared.pool !== pool))
        return this.reject(reqId, 'testJump', 'invalid', 'preview expired');
      const drawn = prepared?.drawn ?? this.drawQueue(cardType, kind, side, pool);
      let lineFrom: number | null = null;
      if (check) {
        const printed = this.allCards.find((c) => c.id === cardId && c.type === cardType);
        const card = printed && cardFace(printed, side);
        if (!card || kind === 'desgraciat') return this.reject(reqId, 'testJump', 'invalid', 'no matching card for this check');
        const positions = queuePositions(drawn.queue);
        songs = completionIndex(card, positions, check) + 1;
        if (check === 'bingo') lineFrom = completionIndex(card, positions, 'line') + 1;
      }
      if (songs == null || songs > drawn.queue.length) return this.reject(reqId, 'testJump', 'invalid', `round ${number}'s Queue has ${drawn.queue.length} songs, fewer than ${songs}`);
      if (drawn.tied) this.out.push({ type: 'log', level: 'warn', message: `round ${number}: every Shuffle up to ${FLOW.shuffleMaxAttempts} had a Tie; kept the last` });
      play = { drawn, position: songs - 1, lineFrom, ...(prepared ? { phaseSeed: prepared.phaseSeed } : {}) };
    }
    // Panic: nothing lands, and everything stops (the chime, a held effect, Pausa, a throw song, a Check's sounds).
    this.panic();
    this.autoCheck = false; // no Check comes on screen while it settles
    this.jump = { at: this.env.now() + TEST_JUMP.settleSec, number, kind, cardType, side, pool, play };
  }

  /** The test jump lands: the show flow it left is cleared, then the round's intro (as roundIntro) or the round in play
   * (as resumeAt: Hold music until Next). */
  landJump(j: TestJumpTarget) {
    this.jump = null;
    this.clearFlow({ intro: j.play == null });
    if (j.play) {
      this.resumeRound({ number: j.number, kind: j.kind, cardType: j.cardType, side: j.side, pool: j.pool, ...j.play });
    } else {
      this.out.push(this.drumResetEffect(this.position)); // the drum at rest, as a round's end leaves it
      this.roundIntro(j.number, j.kind, j.cardType, j.side, { again: true });
    }
    this.emitState();
  }

  /**
   * Before a test jump lands, the show flow of the moment it left goes, so the moment it lands in is clean: the Check and
   * its batch, the Celebration (and Parlem's duck of its music), the Interval, the intro, the Shuffle, and live playback.
   * An intro keeps the round it left as a round's end does (its Queue, landings and decided Claims), so what was still
   * open there is closed in the journal too: an undecided Claim is discarded (`claim.reviewing`, `claim.discarded`), and
   * a finale not yet cued is called off (`finale.set` with none). A jump into play needs neither: its `round.resumed`
   * starts the round afresh.
   */
  clearFlow({ intro }: { intro: boolean }) {
    if (this.scene === 'celebration') this.out.push({ type: 'bedDuck', db: 0, seconds: HOLD.releaseSec });
    this.stopCheck();
    this.reviewMarks.clear();
    this.batch = null;
    this.autoCheck = false;
    this.celebrationNext = null;
    this.celebrationChoice = null;
    this.celebration = null;
    this.winningHook = null;
    this.interval = null;
    this.intro = null;
    this.dropShuffle();
    this.resetLive();
    if (!intro) return;
    for (const claim of this.claims) {
      if (settled(claim)) continue;
      if (claim.status !== 'reviewing') this.journal({ kind: 'claim.reviewing', round: claim.round, claimId: claim.claimId });
      claim.status = 'discarded';
      claim.cueNext = false;
      this.journal({ kind: 'claim.discarded', round: claim.round, claimId: claim.claimId });
    }
    if (this.finale && !this.finaleCued) {
      this.finale = null;
      this.rebuildPhase();
      this.rescheduleAuto();
      this.journal({ kind: 'finale.set', round: this.round.number, cardIds: [] });
    }
  }

  // --------------------------------------------------------------------------------------------- «Anunci» (5 Dec 2026)
  /** The chime rings from CHIME.leadSec on (Parlem's tap with its chime switch on: holdTap). */
  ringChime() {
    const at = this.env.now() + CHIME.leadSec;
    const id = ++this.chimeRings;
    this.chime = { id, since: at, sinceMs: this.env.toEpochMs(at), endsBy: at + CHIME.maxSec, durationMs: null };
    this.out.push({ type: 'chime', action: 'ring', id, at });
  }

  /** The runtime: ring `id` started at `at` (audio clock) and lasts `durationSec`. */
  chimeStarted(id: number, at: number, durationSec: number): Effect[] {
    const c = this.chime;
    if (c?.id === id) {
      c.since = at;
      c.sinceMs = this.env.toEpochMs(at);
      c.durationMs = Math.round(durationSec * 1000);
      c.endsBy = Math.max(c.endsBy, at + durationSec + 1);
      this.emitState();
    }
    return this.flush();
  }

  /** The runtime: ring `id` rang out (a missing file at once). */
  chimeEnded(id: number): Effect[] {
    if (this.chime?.id === id) {
      this.chime = null;
      this.emitState();
    }
    return this.flush();
  }

  /** The chime stops: at once (Panic), or fading out (Parlem's tap off while it rings: CHIME.fadeSec). */
  stopChime(fadeSec: number = CHIME.cutSec) {
    if (!this.chime) return;
    this.chime = null;
    this.out.push({ type: 'chime', action: 'stop', at: this.env.now(), fadeSec });
  }

  // ---------------------------------------------------------------------------------- the drum roll (D203)
  /** An effect held on the D-pad: start, intensity, or let go (landing on the next beat once held long enough). */
  padHold(effect: PadHoldEffect, on: boolean, intensity?: number) {
    const now = this.env.now();
    const held = this.padHeld;
    if (on) {
      const value = Math.min(1, Math.max(0, intensity ?? held?.intensity ?? 0));
      if (held) {
        held.intensity = value;
        this.out.push({ type: 'padHold', action: 'intensity', effect: held.effect, at: now, intensity: value });
        return;
      }
      const grid = this.beatGrid(now);
      this.padHeld = { effect, since: now, sinceMs: this.env.nowMs(), intensity: value, grid };
      this.out.push({ type: 'padHold', action: 'start', effect, at: now + 0.02, intensity: value, grid });
      return;
    }
    this.releasePad({ land: true });
  }

  /** Let the held effect go: it lands on the next beat when held long enough (and `land`), else it fades out now. */
  releasePad({ land }: { land: boolean }) {
    const held = this.padHeld;
    if (!held) return;
    this.padHeld = null;
    const now = this.env.now();
    const lands = land && now - held.since >= DRUMROLL.landAfterSec;
    const { t0, beatSec } = held.grid;
    const at = lands ? t0 + Math.ceil((now + 0.05 - t0) / beatSec) * beatSec : now;
    this.out.push({ type: 'padHold', action: 'release', effect: held.effect, at, intensity: held.intensity, land: lands });
  }

  /** The beat to play on: the song playing's (a downbeat and its beat length), else DRUMROLL.defaultBpm from now. */
  beatGrid(now: number): { t0: number; beatSec: number } {
    const cur = this.current;
    const analysis = cur ? this.env.analysis(cur.songId) : null;
    if (cur && analysis) {
      const tl = deckTimeline(analysis, cur, cur.landedDownbeatIndex);
      const near = tl.downbeatsBetween(now - 8, now + 8).reduce<{ ctxTime: number; index: number } | null>((b, d) => (!b || Math.abs(d.ctxTime - now) < Math.abs(b.ctxTime - now) ? d : b), null);
      if (near) return { t0: near.ctxTime, beatSec: tl.beatAt(near.index) };
    }
    return { t0: now, beatSec: 60 / DRUMROLL.defaultBpm };
  }

  // ---------------------------------------------------------------------------------- the throw songs
  /**
   * "Llançament" (D138), or the corn-seed storm's button (D151): its song at full volume over the scene's music, which
   * fades out under it. A tap starts it from its hook, stops it while it plays, and resumes it where it stopped;
   * `restart` plays it again from the hook; the other song's button replaces it. Not journaled: it's music.
   */
  throwTap(song: ThrowSong, restart: boolean) {
    const now = this.env.now();
    const t = this.throwSong;
    if (!t || restart || t.song !== song) return this.playThrow(song, THROW.songs[song].hookSec);
    if (t.playing) {
      t.offsetSec += Math.max(0, now - t.startedAt);
      t.playing = false;
      t.sinceMs = this.env.toEpochMs(now);
      this.out.push({ type: 'throwSong', action: 'stop', at: now, offsetSec: t.offsetSec });
      this.startDueEndMusic();
      return;
    }
    this.playThrow(song, t.offsetSec);
  }

  playThrow(song: ThrowSong, offsetSec: number) {
    const at = this.env.now() + THROW.leadSec;
    this.throwSong = { song, playing: true, offsetSec, startedAt: at, sinceMs: this.env.toEpochMs(at) };
    const { name, trimDb, riseSec } = THROW.songs[song];
    this.out.push({ type: 'throwSong', action: 'play', at, offsetSec, fadeSec: riseSec, track: { name, trimDb } });
  }

  /** The throw song on, as the buttons show it: where it is at `sinceMs`. */
  throwInfo(): ThrowInfo | null {
    const t = this.throwSong;
    return t ? { ...throwTrackInfo(t.song), song: t.song, playing: t.playing, sinceMs: t.sinceMs, posSec: round2(t.offsetSec) } : null;
  }

  /** The runtime: the throw song played to its end (the break music is back). */
  throwEnded(): Effect[] {
    if (this.throwSong?.playing) {
      this.throwSong = null;
      this.startDueEndMusic();
      this.emitState();
    }
    return this.flush();
  }

  /** The round in play is the night's last: the plan's last round (D155, whats-left 1.2). Without a plan (a dev run) no
   * round is: the night goes on until it is ended by hand. */
  isLastRound(): boolean {
    return this.plan != null && this.round.number >= this.plan.rounds.length;
  }

  /** A round past the plan's last (whats-left 1.2: after the last round comes only the end of the night), refused. */
  pastLastRound(reqId: string | null, cmd: 'roundIntro' | 'newRound', number: number): boolean {
    const total = this.plan?.rounds.length;
    if (total == null || number <= total) return false;
    this.reject(reqId, cmd, 'invalid', `the plan has ${total} rounds: after the last one comes the end of the night`);
    return true;
  }

  /** The scene changes, or Panic: the throw song stops for good. */
  endThrow(fadeSec: number = THROW.endFadeSec) {
    this.endMusicDue = false; // the scene that ends it starts its own music (Panic, none)
    if (!this.throwSong) return;
    this.throwSong = null;
    this.out.push({ type: 'throwSong', action: 'end', at: this.env.now(), offsetSec: 0, fadeSec });
  }

  // ---------------------------------------------------------------------------------- Pausa
  /**
   * Pausa (D128, D135), at any time: nothing lands (a Spin or Suspense in flight is cancelled, U105), the playback in
   * progress is saved and fades out, and the Pausa set plays. The scene stays underneath; a Check keeps its marks.
   */
  setPause(on: boolean, reqId: string | null = null) {
    if (on === (this.pause != null)) return;
    if (!on) return this.endPause();
    // Within 0.15 s of a landing a Spin can no longer be cancelled: press again.
    if (this.transition && this.transition.T - this.env.now() < HOLD.cancelMinSec) return this.reject(reqId, 'pause', 'busy');
    this.setSoundTest(null); // stop before Pausa captures playback, including manual recovery
    this.pausing = true; // a cancel below must not start a Pausa of its own (autoPausa)
    if (this.transition) this.cancel(this.transition, 'hold');
    if (this.suspense) this.cancelSuspense(this.suspense, 'hold');
    this.pausing = false;
    this.pending = null;
    // A held effect stops without landing. A chime ringing rings on: Pausa's Parlem is on (D128).
    this.releasePad({ land: false });
    const now = this.env.now();
    const run = this.check;
    if (run) {
      // Its marks stay; auto stops and the next reveal waits for a press (U107). The revealed song is saved with the
      // rest of the playback (pausePlayback) and resumes with it, under the Check's duck again.
      this.waitForPress(run);
      run.soundEndAt = null;
    }
    const t = this.throwSong;
    if (t?.playing) {
      t.offsetSec += Math.max(0, now - t.startedAt);
      t.sinceMs = this.env.nowMs();
    }
    this.pause = { sinceMs: this.env.nowMs(), since: now, music: 'pausa' };
    // A break playing Pausa's set (D228): its track plays on as Pausa's, with no new report to name it.
    this.pausaNow = this.bed === 'interval' && this.bedSet === 'pausa' ? this.intervalNow : null;
    this.out.push({ type: 'pausePlayback', at: now, fadeSec: PAUSA.fadeOutSec });
    this.startPauseMusic('pausa');
    this.out.push({ type: 'pauseOverlay', on: this.pauseOverlay() });
  }

  private startPauseMusic(set: BreakSet) {
    // Background music stays at speech level. Break music has its own full-level channel.
    const levelDb = INTERVAL.volumeDb + (set === 'pausa' ? this.parlemDb() : 0);
    const shared = this.bed === 'interval' && this.bedSet === 'pausa' && set === 'pausa';
    this.out.push({
      type: 'pausaMusic', on: true, set, at: this.env.now(), fadeSec: PAUSA.musicFadeInSec,
      levelDb, place: this.musicPlace(set), run: shared ? this.sceneSinceMs : this.pause!.sinceMs,
    });
  }

  private stopPauseMusic(set: BreakSet, at: number) {
    this.out.push({ type: 'pausaMusic', on: false, set, at, fadeSec: PAUSA.musicFadeOutSec, levelDb: INTERVAL.volumeDb });
  }

  private changePauseMusic(music: BreakSet | 'silent') {
    const pause = this.pause!;
    if (pause.music === music && music !== 'silent') return;
    // A second silence can be a request to stop Spotify over an already silent local player.
    this.stopPauseMusic(pause.music === 'silent' ? 'pausa' : pause.music, this.env.now());
    pause.music = music;
    this.pausaNow = null;
    if (music !== 'silent') this.startPauseMusic(music);
  }

  /** "Tornem de seguida" on the projector and phones: only during a round, a Check or a Celebration (D135). */
  pauseOverlay(): boolean {
    return this.pause != null && (this.scene === 'play' || this.scene === 'check' || this.scene === 'celebration');
  }

  /**
   * Pausa ends: what it saved resumes exactly where it was, fading in (D135), under Parlem where the round has Parlem
   * (D128); every timer moves on by the paused time. `forNext`: Next ended it, so the saved playback is dropped and the
   * Spin builds out of the Pausa music instead.
   */
  endPause({ forNext = false }: { forNext?: boolean } = {}) {
    const pause = this.pause;
    if (!pause) return;
    // Nothing to come back to in a round (a Pausa the show came into by itself, D366): it ends into the next song, unless
    // the finale has its winner (finalists removed during Pausa), where no song lands before the cue.
    const decided = this.scene === 'play' && this.finaleDecided();
    const intoNext = !forNext && !decided && this.scene === 'play' && !this.current && !this.holdMusic && this.bed == null && !this.throwSong?.playing && this.position + 1 < this.queue.length;
    if (intoNext) {
      this.endPause({ forNext: true });
      return this.next(null);
    }
    // A break playing Pausa's set (D228): the track Pausa reported plays on as the break's.
    const shared = this.bed === 'interval' && this.bedSet === 'pausa';
    if (shared && pause.music === 'pausa') this.intervalNow = this.pausaNow;
    if (!forNext && shared && pause.music !== 'pausa') this.startPauseMusic('pausa');
    this.pause = null;
    this.pausaNow = null;
    const now = this.env.now();
    const at = now + PAUSA.resumeLeadSec;
    this.out.push({ type: 'pauseOverlay', on: false });
    // The song plays on from where Pausa found it.
    const cur = this.current;
    if (cur) {
      const pos = cur.offset + (pause.since - cur.startCtx) * cur.rate;
      cur.endCtx += at - pause.since;
      cur.startCtx = at;
      cur.offset = pos;
    }
    this.shiftClock(at - pause.since, { song: false });
    const run = this.check;
    if (forNext) {
      // The Pausa music is the bed the Spin builds out of; nothing saved comes back.
      this.out.push({ type: 'resumePlayback', at, fadeSec: 0, song: null, discard: true, setsLevelDb: this.setLevelDb() });
      this.current = null;
      this.loop = null;
      this.holdMusic = false;
      this.bed = pause.music === 'silent' ? null : 'pausa';
      if (this.throwSong) this.endThrow(0);
      return;
    }
    // A show Pause over Background music leaves the same quiet track playing. Respect any mixer edits.
    if (shared && pause.music === 'pausa') {
      this.out.push({ type: 'setLevel', set: 'pausa', db: this.setLevelDb(), seconds: PAUSA.fadeInSec });
    } else if (pause.music !== 'silent') this.stopPauseMusic(pause.music, at);
    this.out.push({ type: 'resumePlayback', at, fadeSec: PAUSA.fadeInSec, song: cur ? { songId: cur.songId, offset: cur.offset, rate: cur.rate } : null, discard: false, setsLevelDb: this.setLevelDb() });
    const t = this.throwSong;
    if (t?.playing) {
      t.startedAt = at;
      t.sinceMs = this.env.toEpochMs(at);
    }
    // In a round, Parlem comes back on over what resumes (D128).
    if (this.scene === 'play' || this.scene === 'before') {
      if (this.status === 'playing' && cur) this.enterHold('pause');
      else if (this.status === 'hold' && this.hold && !this.hold.ducked) this.holdMode(true);
    }
    if (run && run.info.revealed.length && run.info.cue == null) this.out.push({ type: 'checkDuck', on: true });
    if (run?.buildup) {
      const d = at - pause.since;
      const start = run.buildup.transitionAt! + d;
      run.buildup = { ...run.buildup, transitionAt: start, at: run.buildup.at + d };
      const mark = run.info.revealed.at(-1)!;
      run.info.revealed[run.info.revealed.length - 1] = { ...mark, atMs: this.env.toEpochMs(start) };
      run.soundEndAt = run.buildup.at + run.buildup.durationSec;
      this.playCheckStep(run, run.buildup);
    }
    if (this.scene === 'check') {
      // In a Check, its own Parlem comes back on over what resumes (D128, D368), until «Destapa» or the cue.
      this.setCheckParlem(true);
    }
    // A check at the doors interrupted the entrance music before Pausa saved playback.
    if (this.scene === 'before' && !this.bed && !this.current && !this.silenceAsked) this.startPlaylist(this.bedSet);
    // Nothing was saved to resume: after a page restarted mid-Check (D371), a claim in such a Pausa, or with the finale
    // decided. The last landed song comes back, under the Hold (ducked), with no alert: the silence was expected.
    // A Check with nothing left (checkOver) ends at once instead, into the music its end starts (maybeAutoCheck).
    const replay = decided || (this.replayDue && !this.checkOver());
    this.replayDue = false;
    const last = this.position >= 0 ? this.queue[this.position] : null;
    if (replay && !this.current && !this.holdMusic && this.bed == null && last != null && this.replayFromHook(last, at)) {
      // A restarted batch can already have a verdict. Restore its quiet deck even when the only press left is Celebrem.
      if (this.batch && this.claims.some((c) => this.batch?.claimIds.includes(c.claimId) && (c.status === 'valid' || c.status === 'invalid'))) {
        this.out.push({ type: 'checkDuck', on: false, keepRoundDown: true });
      }
      this.out.push({ type: 'duck', db: this.parlemDb(), seconds: HOLD.duckSec, at: Math.max(now, at - HOLD.duckSec) });
    }
  }

  /**
   * Move every audio-clock time of what Pausa froze on by `d` seconds: the playing song's timeline and its loop, the
   * Hold's timers and the Celebration's start. The Interval's countdown is only a guide and runs on (U110).
   */
  shiftClock(d: number, { song = true }: { song?: boolean } = {}) {
    const cur = this.current;
    if (cur && song) {
      cur.startCtx += d;
      cur.endCtx += d;
    }
    if (this.loop) this.loop.nextAt += d;
    if (this.hold) this.hold.since += d;
    if (this.timers.autoAt != null) this.timers.autoAt += d;
    if (this.autoFrom != null) this.autoFrom += d;
    if (this.heatSample) this.heatSample.at += d;
    if (this.celebration) this.celebration.sinceMs += d * 1000;
  }

  /** Panic or the end of the Game during Pausa: it ends with nothing saved to resume. */
  dropPause() {
    if (!this.pause) return;
    if (this.pause.music !== 'silent') this.stopPauseMusic(this.pause.music, this.env.now());
    this.pause = null;
    this.pausaNow = null;
    this.out.push({ type: 'pauseOverlay', on: false });
    this.out.push({ type: 'resumePlayback', at: this.env.now(), fadeSec: 0, song: null, discard: true, setsLevelDb: this.setLevelDb() });
  }

  /**
   * The scene's own music when a resumed Game is unlocked. In `play` (and `before`) the Hold and its Hold music stay
   * until Next.
   */
  resumeSceneMusic() {
    switch (this.scene) {
      case 'celebration':
        if (!this.celebration) return;
        this.flowHold('claim');
        // It opened before the restart: its victory track comes back past its fanfare.
        return this.startCelebrationMusic(this.celebration.music, this.env.now(), { again: true });
      case 'interval':
        return this.playIntervalMusic('breaks');
      case 'after':
        return this.playIntervalMusic('end');
      case 'roundStart':
        return this.playIntroMusic();
      case 'check':
        // The Checks go on (a running one was queued again), in Pausa until the presenters end it (D366).
        this.autoCheck = true;
        if (this.status !== 'hold') this.enterHold('claim');
        if (this.restoredMidRound) {
          this.autoPausa();
          this.replayDue = this.pause != null;
        }
        return;
      case 'before':
        // The doors play the break playlist (D366).
        return this.startDoorsMusic();
      case 'play':
        // A show page restarted mid-round: Pausa until the presenters press Next (D366, superseding D346).
        if (this.restoredMidRound && !this.current) {
          this.enterHold('music');
          this.autoPausa();
        }
        return;
      default:
        this.scene satisfies never;
    }
  }

  /** A Winner's name and notes (PRIVATE), set or edited at any time; an empty string clears one. */
  winnerInfo(reqId: string | null, { targetGame, claimId, name, notes, delivered }: CommandFields['winnerInfo']) {
    if ((targetGame !== undefined || claimId.startsWith('manual-')) && targetGame !== this.gameId)
      return this.reject(reqId, 'winnerInfo', 'unknownClaim', 'La partida ha canviat.');
    claimId = this.winnerBook?.promoted?.[claimId] ?? claimId;
    const winner = allPrizeRecords(this).find((w) => w.claimId === claimId);
    if (!winner) return this.reject(reqId, 'winnerInfo', 'unknownClaim', `no winner for claim ${claimId}`);
    if (name !== undefined) winner.name = name.trim() || null;
    if (notes !== undefined) winner.notes = notes.trim() || null;
    // A repeat tap or retransmission must not move an existing handoff time.
    if (delivered !== undefined) winner.deliveredAtMs = delivered ? winner.deliveredAtMs ?? this.env.nowMs() : null;
    this.journal({ kind: 'winner.noted', claimId, name: winner.name, notes: winner.notes,
      ...(winner.deliveredAtMs !== undefined ? { deliveredAtMs: winner.deliveredAtMs } : {}) });
  }

  // ---------------------------------------------------------------------------------- the phones' Heat
  /**
   * After the landing at `position`: the Heat the state now carries, for the phones a random 4–15 s later
   * (`heat.sample`), so their Heat never moves on a landing. Nothing without cards in play.
   */
  scheduleHeatSample(landedAt: number, position: number) {
    this.heatSample = this.heatNow() == null ? null : { at: landedAt + this.heatDelay(position) };
  }

  /**
   * The Heat changed away from a landing (`cause`): the cards in play, or a round's start (its first Heat). A sample a
   * random 4–15 s from now, like a landing's; one already due keeps its time and sends the new Heat with it.
   */
  heatChanged(cause: 'cards' | 'round') {
    if (this.heatSample || this.heatNow() == null) return;
    this.heatSample = { at: this.env.now() + this.heatDelay(this.position, HEAT_DELAY_SALT[cause]) };
  }

  /**
   * The Heat goes out now, as it is, instead of a random 4–15 s later: a confirmed Line (public already; the Bingo climb
   * starts cool and the garland cools under the Celebration: show-and-music.md › Phase, Heat) and a Check taking the
   * screen with a change still to send (the projector's round is off screen, so no landing shows in it). Then the round
   * comes back at its Heat (7 Dec 2026, the user: "lights still have the old tempetature after a check on the first
   * song"; 4 Dec: "the bulbs fire animation stoped one song late"). Nothing out of play or without cards.
   */
  heatOutNow() {
    this.heatSample = { at: this.env.now() };
    this.sendHeatSample(this.env.now());
  }

  /** The Heat the state carries now (null out of play or without cards in play, D335, D426). */
  heatNow(): number | null {
    return this.outOfPlay() ? null : this.phaseStep(this.position + 1)?.heat ?? null;
  }

  /** The delay after the landing at `position` (or a change of the Heat there, `salt`): from the round's secret seed, so a
   * seed always gives the same. */
  heatDelay(position: number, salt = 0): number {
    const { minDelaySec, maxDelaySec } = FLOW.heatSample;
    return minDelaySec + seededRandom(mixSeed((this.phaseModel.seed ^ 0x48454154 ^ salt) >>> 0, position))() * (maxDelaySec - minDelaySec);
  }

  sendHeatSample(now: number) {
    const sample = this.heatSample;
    if (!sample || now < sample.at) return;
    this.heatSample = null;
    // The Heat as it is now, not as it was when the sample was drawn: a Line confirmed since cools it (4 Dec 2026, the
    // user: "the bulbs fire animation stoped one song late"). Out of play or without cards, nothing.
    const value = this.heatNow();
    if (value == null) return;
    const fromMs = Math.round(this.env.toEpochMs(sample.at));
    // Due next: the Spin in flight's sample, if one is on its way; else the sample holds for a while.
    const t = this.transition;
    const next = t ? Math.round(this.env.toEpochMs(t.T + this.heatDelay(t.targetPos))) : null;
    const toMs = next != null && next > fromMs ? next : fromMs + FLOW.heatSample.holdSec * 1000;
    this.emit({ type: 'heat.sample', value: Math.round(value * 1000) / 1000, fromMs, toMs });
  }

  // ---------------------------------------------------------------------------------- derived
  // The Phase of the coming transition: the presenters' override, else the cards-in-play plan. Without valid cards in
  // play for the round there is no guess (D335): the Phase stays early, and the Heat is null.
  phaseName(): PhaseName {
    // Out of play (F73) there is no Phase: the ended round's plan runs on past its Bingo, to the end of its Queue.
    if (this.outOfPlay()) return 'early';
    return this.phaseStep(this.position + 1)?.phase ?? 'early';
  }

  // Cards that now have a Line or a Bingo. Private to the tablet: "possible", since unsold cards count too.
  possibleWinners(): PossibleWinners {
    const valid = this.phaseModel.valid;
    if (!valid.length || this.phaseModel.kind === 'standing') return { line: [], bingo: [] };
    const landed = this.landings.filter((l) => !l.undone).map((l) => l.songId);
    const strip = (list: ReturnType<typeof possibleWinners>) => list.slice(0, 60).map(({ cardId, lines, completedBy }) => ({ cardId, lines, completedBy }));
    return { line: strip(possibleWinners(valid, landed, 'line')), bingo: strip(possibleWinners(valid, landed, 'bingo')) };
  }

  /**
   * PRIVATE, for the console's Futur tab: where the known Queue first completes a Line and a Bingo on a valid card
   * from the next song on, and the valid cards by songs still missing and by songs marked. Null without cards.
   */
  future(): FutureInfo | null {
    const valid = this.phaseModel.valid;
    // Once the round has ended (F73) no song of it comes: nothing to foretell.
    if (!valid.length || this.roundEnded()) return null;
    const landed = this.landings.filter((l) => !l.undone).map((l) => l.songId);
    const counts = cardCounts(valid, landed);
    const from = this.position + 1;
    if (this.phaseModel.kind === 'standing') {
      const course = standingCourse(valid, this.standingQueue());
      const at = course.lastStandingAt != null && course.lastStandingAt >= from ? course.lastStandingAt : null;
      return {
        lineAt: null, bingoAt: null, toLine: [], toBingo: [], markCounts: counts.marked,
        lastStandingAt: at, standingCurve: at == null ? [] : course.standingAfter.slice(from, at + 1),
      };
    }
    return {
      lineAt: firstWinAt(valid, this.queue, 'line', from)?.index ?? null,
      bingoAt: firstWinAt(valid, this.queue, 'bingo', from)?.index ?? null,
      toLine: counts.toLine,
      toBingo: counts.toBingo,
      markCounts: counts.marked,
      lastStandingAt: null,
      standingCurve: [],
    };
  }

  private sparedPositions() {
    return this.landings.filter(l => l.spared && !l.undone).map(l => l.position);
  }

  private roundFaces(ids: readonly number[]) {
    return validCards(this.allCards, ids, this.round.cardType, this.round.side);
  }

  /** For the room's estimates only, mask a saved song with a non-song at the same
   * position. The real Queue, landings, paper finale and public history are untouched. */
  private standingQueue() {
    if (this.round.kind !== 'desgraciat' || this.finale) return this.queue;
    const queue = [...this.queue];
    for (const position of this.sparedPositions()) queue[position] = -1;
    return queue;
  }

  /** The Desgraciat round's valid cards still standing after the counted landings (D180: never none). */
  standingNow() {
    return standingCards(this.phaseModel.valid, this.standingQueue().slice(0, Math.max(0, this.position + 1)));
  }

  /** PRIVATE, for the console: the Desgraciat round's cards still standing; null in other rounds or without cards. */
  standing(): StandingInfo | null {
    if (this.phaseModel.kind !== 'standing' || !this.phaseModel.valid.length) return null;
    const ids = this.standingNow().map((c) => c.id);
    return { count: ids.length, cardIds: ids.length > STANDING_LIST_MAX ? null : ids };
  }

  /** The Spin out of the song playing, from its own slot (a first play's is longer). */
  spin() {
    return spinWindow({ pace: this.songPace(), phase: this.phaseName(), nudge: this.nudge, late: this.late });
  }

  // ------------------------------------------------------------------------------- first plays (D174, D175)
  /** A song not counted in this Game's earlier rounds: its play gets the longer slot, on its best hook. */
  isFirstPlay(songId: number): boolean {
    return !this.played.has(songId);
  }

  /** The Pace for the song playing's slot: a first play's is the Pace × 18/14 (firstPlaySec). */
  songPace(): number {
    const cur = this.current;
    return cur && this.isFirstPlay(cur.songId) ? firstPlaySec(this.game.pace) : this.game.pace;
  }

  /**
   * The hook `songId`, still to come, lands on: its best one out of a Suspense, on its first play of the night (D174),
   * all through the Desgraciat and the Especial (D669) and when it completes a card; otherwise the one the round's plan
   * gives it (D689, roundHooks). In a repertoire whose hooks nobody listened to, its slots take turns, and the best is
   * for the late and final Phases too (D643, plan/hooks.ts pickHook). Null when it has no usable hook.
   */
  hookFor(songId: number, analysis: Analysis, { suspense = false, minTailSec = Math.min(12, this.spin().slot + 2) } = {}): Hook | null {
    const position = this.queue.indexOf(songId, this.position + 1);
    if (this.hookCatalog.size) {
      const planned = suspense ? null : this.roundHooks().get(position);
      const hook = planned == null ? null : analysis.hooks.find((h) => h.valid && h.id === planned);
      // Without one: its best. So is a hook the index has and the song's own file doesn't.
      return hook ?? pickHook(analysis, { bestHookOnly: true }, [], { minTailSec });
    }
    const phase = position > this.position + 1 ? this.phaseStep(position)?.phase ?? 'early' : this.phaseName();
    const bestHookOnly = suspense || BEST_HOOK_ROUNDS.includes(this.round.kind) || this.isFirstPlay(songId) || PHASES[phase].bestHookOnly;
    return pickHook(analysis, { bestHookOnly }, this.hookHistory(), { minTailSec });
  }

  /** Its best hook, while there is some of the song after it. */
  usableBest(analysis: Analysis): Hook | null {
    return pickHook(analysis, { bestHookOnly: true }, [], { minTailSec: 8 });
  }

  /** The hooks to have ready for a song to come: the one it lands on, and its best, which a Suspense lands on. */
  hooksToLoad(songId: number): string[] {
    const analysis = this.env.analysis(songId);
    if (!analysis) return [];
    return [...new Set([this.hookFor(songId, analysis), bestHook(analysis)].flatMap((h) => (h ? [h.id] : [])))];
  }

  /**
   * The hook each song to come lands on, by its Queue index (plan/round-hooks.ts), over the whole Queue: worked out
   * again only when the round, a landing, the cards in play or the Phase change it. PRIVATE.
   */
  roundHooks(): ReadonlyMap<number, string> {
    const m = this.phaseModel;
    const from = this.position + 1;
    const counted = this.landings.filter((l) => !l.undone);
    const last = counted.at(-1);
    const songs = this.roundSongsNow();
    const key = `${this.round.number} ${this.round.kind} ${from} ${this.phaseName()} ${songs} ${m.start} ${counted.length} ${last?.hookId ?? ''} ${this.queue.join()}`;
    const was = this.hookPlan;
    if (was && was.key === key && was.model === m.plan && was.before === this.hooksBefore) return was.hooks;
    const cards = m.valid.length > 0 && m.kind !== 'standing';
    const always = BEST_HOOK_ROUNDS.includes(this.round.kind);
    const toCome = this.queue.slice(from).map((songId, i): SongToCome => {
      const position = from + i;
      const step = this.phaseStep(position);
      const phase = i === 0 ? this.phaseName() : step?.phase ?? 'early';
      return {
        songId, position, hooks: this.hookCatalog.get(songId) ?? [],
        best: always || this.isFirstPlay(songId) || (cards && (step?.completes ?? 0) > 0),
        near: PHASES[phase].bestHookOnly,
      };
    });
    const wins = [m.start - 1, ...(cards ? (m.plan ?? []).filter((s) => s.completes > 0).map((s) => s.position) : []), Math.round(songs) - 1];
    const hooks = planRoundHooks({
      songs: toCome, history: this.hookHistory(),
      before: last && last.songId === this.queue[this.position] ? this.hookCatalog.get(last.songId)?.find((h) => h.id === last.hookId) ?? null : null,
      wins: [...new Set(wins)].filter((w) => w >= 0).sort((a, b) => a - b),
    });
    this.hookPlan = { key, model: m.plan, before: this.hooksBefore, hooks };
    return hooks;
  }

  /** The hooks songs landed on tonight, oldest first: the earlier rounds', then this round's counted landings (one undone
   * with «Enrere» doesn't count). */
  hookHistory(): LandedHook[] {
    const thisRound = this.landings.flatMap((l) => (!l.undone && l.hookId != null ? [{ songId: l.songId, hookId: l.hookId }] : []));
    return [...this.hooksBefore, ...thisRound];
  }

  setPlayed(list: readonly number[], hooks: readonly LandedHook[]) {
    this.playedBefore = [...list];
    this.played = new Set(list);
    this.hooksBefore = hooks.map((h) => ({ ...h }));
  }

  /** Round `next` starts or is resumed: the round in progress's counted songs join `playedBefore`, and the hooks they
   * landed on `hooksBefore` (as the journal's replay). */
  foldPlayed(next: number) {
    const hooks = foldHooks(this.hooksBefore, { number: this.round.number, landings: this.landings }, next);
    this.setPlayed(foldPlayed(this.playedBefore, { number: this.round.number, queue: this.queue, position: this.position }, next), hooks);
  }

  /** First plays among the Queue's indexes from `from` to before `to`. */
  firstPlaysIn(from: number, to: number): number {
    let n = 0;
    for (let i = Math.max(0, from); i < Math.min(to, this.queue.length); i++) if (this.isFirstPlay(this.queue[i])) n++;
    return n;
  }

  /**
   * The round's slots in seconds as the engine lands them (pace.ts slotsSec, gapsOf): its expected songs, with the first
   * plays among those whose slots count towards its end (all but the last, whose landing ends it), and its valid cards.
   */
  roundSlotsSec(): number {
    const songs = this.roundSongsNow();
    return slotsSec({ pace: this.game.pace, songs, firstPlays: this.firstPlaysIn(0, songs - 1), gaps: gapsOf(this.round.kind, { pace: this.game.pace, auto: !this.game.paceLocked, cards: this.roundCards() }) });
  }

  /** The round in play's valid cards in play: its songs when its Queue has no Bingo yet, and its slots' gaps (gapsOf). */
  roundCards(): number {
    return this.phaseModel.valid.length;
  }

  /** The round in play's expected songs (pace.ts roundSongs): its Queue's exact count, else from its cards. */
  roundSongsNow(): number {
    return roundSongs(this.round.kind, SCHEDULE, this.expectedSongs, this.roundCards());
  }

  /** A round's length from its start, as its target: the Queue just drawn, the songs played before it, its cards. */
  roundTargetSec(kind: RoundKind, cards: number): number {
    return roundLengthSec({ pace: this.game.pace, auto: !this.game.paceLocked, kind, firstPlays: this.firstPlaysIn(0, roundSongs(kind, SCHEDULE, null, cards) - 1), cards });
  }

  /** First plays among the songs whose slots are still to come: the one playing to the second-to-last expected. */
  firstPlaysLeft(): number {
    return this.firstPlaysIn(this.position, this.roundSongsNow() - 1);
  }

  /**
   * Each pool's songs no round will have played by this round's expected end, for later rounds' first plays (D178).
   * A song in several pools counts in each (D268), and once played in any round it is played for all of them: the
   * first plays are the Game's (D174), not a pool's. Once won, and out of play (F73), the round's songs are those it
   * played (they join the Game's at the next Shuffle), and none before the night's first.
   */
  poolsLeft({ landedOnly = false }: { landedOnly?: boolean } = {}): Record<string, { songs: number; unplayed: number }> {
    const played = this.outOfPlay() || this.roundEnded();
    // `landedOnly` (the phones' timetable, never the Queue): the round in play's songs landed so far, not its expected ones.
    const end = played || landedOnly ? (this.roundInJournal ? this.position + 1 : 0) : this.roundSongsNow();
    const thisRound = new Set(this.queue.slice(0, end));
    const out: Record<string, { songs: number; unplayed: number }> = {};
    for (const id of this.catalog.keys()) {
      const unplayed = !this.played.has(id) && !thisRound.has(id);
      for (const pool of this.poolsOf(id)) {
        const p = (out[pool] ??= { songs: 0, unplayed: 0 });
        p.songs++;
        if (unplayed) p.unplayed++;
      }
    }
    return out;
  }

  /**
   * When the round and the night should end (the flag and the moon) and the Drift. In play, from the round's Queue and
   * Pace; once won (its Celebration, a late Tie's Check), the round's end is its win and the Drift stays as it was then.
   * Out of play (F73) there is no round to be late in: no Drift, and the round after counts from when it can start.
   */
  schedule(): ScheduleEstimate & { night?: NightSchedule | null } {
    // With the plan's start, the night aimed at its «Final previst» (plan/night.ts); without one, as before.
    const night = this.nightSchedule();
    if (night) return { ...night.estimate, night: night.night };
    const nowMs = this.env.nowMs();
    if (this.outOfPlay()) return this.scheduleOutOfPlay(nowMs);
    if (this.roundEnded()) return this.scheduleWon(nowMs);
    const plan = this.plan;
    const after = plan?.rounds.filter((r) => r.number > this.round.number) ?? [];
    return scheduleEstimate({
      nowMs,
      round: { ...this.round, targetEndMs: this.round.targetEndMs + 1000 * this.targetShiftSec, songs: this.expectedSongs, firstPlays: this.firstPlaysLeft(), pool: this.round.pool, cards: this.roundCards() },
      game: {},
      position: this.position,
      pace: this.game.pace,
      phase: this.phaseName(),
      lineConfirmed: this.round.lineConfirmed,
      auto: !this.game.paceLocked,
      pools: this.poolsLeft(),
      later: this.laterRounds(after, this.round.number),
    });
  }

  /**
   * The rounds after round `from` as the Schedule counts them (whats-left 1.2): each one's kind and pool, the planned
   * Interval, and what the Breaks with a Throw planned after round `from` or later add to it (each one is its Break's
   * length). Null without a plan: only the round counted itself.
   */
  laterRounds(after: readonly { number: number; kind: RoundKind; cardType: string; side?: number }[], from: number) {
    const plan = this.plan;
    if (!plan) return null;
    const last = after.at(-1)?.number ?? 0;
    return {
      kinds: after.map((r) => r.kind),
      pools: after.map((r) => this.roundPool(r.cardType || defaultCardType(r.kind), roundSide(r)) ?? DEFAULT_POOL),
      cards: after.map((r) => this.validCountOf(r.cardType || defaultCardType(r.kind), roundSide(r))),
      intervalSec: this.intervalSec(),
      throwsSec: (plan.schedule.throws ?? []).filter((b) => b.afterRound >= from && b.afterRound < last).reduce((sum, b) => sum + 60 * b.minutes - this.intervalSec(), 0),
    };
  }

  /**
   * Out of play (F73, the doors' way for every moment between rounds): the round after counts from when it can start
   * (the doors: the plan's start, or now if later; a Break: its end, or now once it's over, so the current Break counts
   * once, with the presenters' end, F31; an intro: its Shuffle), with no Queue yet, as at the doors; then the later
   * rounds with their Breaks. No Drift. After the night (and with no round after) both ends are when it ended.
   */
  scheduleOutOfPlay(nowMs: number): ScheduleEstimate {
    const next = this.outOfPlayInfo()?.next ?? null;
    if (this.scene === 'after' || !next) {
      const endedMs = this.scene === 'after' ? this.sceneSinceMs : nowMs;
      return { roundEndMs: endedMs, gameEndMs: endedMs, roundDriftSec: 0, gameDriftSec: null };
    }
    const startMs =
      this.scene === 'before' ? Math.max(nowMs, this.plan?.schedule.startAtMs ?? nowMs)
      : this.scene === 'interval' ? Math.max(nowMs, this.interval?.guideEndMs ?? nowMs)
      : nowMs + 1000 * (this.quickShuffle(next.number) ? FLOW.quickShuffleSec : FLOW.shuffleSec);
    return this.scheduleFrom(startMs, next);
  }

  /** Round `next` from `startMs` with no Queue yet (no target: no Drift; its Phase the override's, else early), its first
   * plays expected from its pool as a later round's are (Q40), then the rounds after it. */
  scheduleFrom(startMs: number, next: RoundRef): ScheduleEstimate {
    const after = this.plan?.rounds.filter((r) => r.number > next.number) ?? [];
    return scheduleEstimate({
      nowMs: startMs,
      round: { number: next.number, kind: next.kind, targetEndMs: null, songs: null, firstPlays: null, pool: this.roundPool(next.cardType, next.side) ?? DEFAULT_POOL, cards: this.validCountOf(next.cardType, next.side) },
      game: {},
      position: -1,
      // «Auto» starts it at its own Pace (the Especial's longer songs); a Pace picked by hand stays.
      pace: this.game.paceLocked ? this.game.pace : autoPaceSec(next.kind),
      phase: 'early',
      auto: !this.game.paceLocked,
      pools: this.poolsLeft(),
      later: this.laterRounds(after, next.number),
    });
  }

  /**
   * A won round, still in play through its Celebration (F73): its end is its win, and the Drift is frozen there. The
   * night goes on with the Break after it (none after the night's last round), then the round after it as out of play.
   */
  scheduleWon(nowMs: number): ScheduleEstimate {
    const win = this.winners.find((w) => w.round === this.round.number && (w.kind === 'bingo' || w.kind === 'standing') && w.atMs >= this.round.startedAtMs);
    const wonMs = win?.atMs ?? nowMs;
    const roundDriftSec = (wonMs - (this.round.targetEndMs + 1000 * this.targetShiftSec)) / 1000;
    const next = this.isLastRound() ? null : comingRound(this.plan, this.round.number + 1);
    const gameEndMs = next ? this.scheduleFrom(nowMs + 1000 * breakSecAfter(this.plan, this.round.number, FLOW.intervalGuideSec), next).gameEndMs : nowMs;
    return { roundEndMs: wonMs, gameEndMs, roundDriftSec, gameDriftSec: null };
  }

  /**
   * The Pace's nudge for the coming slots. With the night's target, «Auto»'s steer (plan/night.ts) on a normal round's
   * songs (slotSec applies it in the early and mid Phases only), never the Desgraciat's or the Especial's: the steer moves
   * by at most one landing's step while a round plays (`landing`), freely out of play or after a restart (`free`).
   * Without a target, the round's own Drift as before.
   */
  updateNudge({ landing = false, free = false, inPlay }: { landing?: boolean; free?: boolean; inPlay?: boolean } = {}) {
    const targetEndMs = this.nightTargetMs();
    if (targetEndMs != null) {
      const playing = inPlay ?? (!this.outOfPlay() && !this.roundEnded());
      // Keep tracking Auto while the presenters are in manual. The mark previews the
      // very same rate-limited correction that tapping Auto will actually apply.
      // The first steer with a target (at boot, or after a restart, whose plan comes after the journal's replay) goes
      // straight to where the forecast puts it: it was not journaled, and must not climb back one landing at a time.
      if (this.steerFresh) {
        this.steerFresh = false;
        this.steer = this.steerGoal(targetEndMs, inPlay ?? false);
      } else {
        const maxStep = free || !playing ? Infinity : landing ? steerStepPerSong() : 0;
        if (maxStep > 0) this.steer = this.nextSteer(targetEndMs, maxStep, inPlay ?? false);
      }
      const steered = this.steering() && playing && this.round.kind === 'normal';
      this.nudge = steered ? steerFactor(this.steer) : 1;
      this.late = steered ? lateFactor(this.steer) : 1;
      return;
    }
    this.steerFresh = true;
    this.late = 1;
    const { roundDriftSec } = this.schedule();
    this.nudge = driftNudge({ driftSec: roundDriftSec, position: this.position, pace: this.game.pace, phase: this.phaseName(), auto: !this.game.paceLocked, kind: this.round.kind, songs: this.expectedSongs, firstPlays: this.firstPlaysLeft(), cards: this.roundCards() });
  }

  // ------------------------------------------------------------------------ the night (plan/night.ts, the user's 18 Dec)
  /** The night's target: the plan's «Final previst» (protocol plannedEndMs); null without a planned start. */
  nightTargetMs(): number | null {
    return this.plan ? plannedEndMs(this.plan) : null;
  }

  /** «Auto» steers the night: a target, and no Pace picked by hand (Q35: one picked by hand never changes by itself). */
  steering(): boolean {
    return !this.game.paceLocked && this.nightTargetMs() != null;
  }

  /** A Throw is planned in the Break after round `n` (its minutes are fixed: never steered). */
  throwAfter(n: number): boolean {
    return (this.plan?.schedule.throws ?? []).some((t) => t.afterRound === n);
  }

  /** What tonight has taught the forecast so far (plan/night.ts), from the journal; cached until the next entry. */
  learned(): NightLearned {
    const plan = { plannedSec: (n: number) => breakSecAfter(this.plan, n, FLOW.intervalGuideSec), isThrow: (n: number) => this.throwAfter(n) };
    return this.night.learned(plan, SCHEDULE, NIGHT, String(this.planVersion));
  }

  /** «Auto»'s Pace for the round in play, or out of play the round after (autoPaceSec: the Especial's own). */
  autoPace(): number {
    const next = this.outOfPlay() ? this.outOfPlayInfo()?.next : null;
    return autoPaceSec(next ? next.kind : this.round.kind);
  }

  /**
   * Where the night is and what is left of it, for the walk (plan/night.ts). `isPublic` (the phones' Horari and Auto's
   * steer): never the Queue, so the round in play counts its songs from its cards in play, given the songs landed (at
   * least two more), and its first plays from its pool. `inPlay`: the round just shuffled, before its journal entry.
   * `asAuto`: as if «Auto» were on (what it would do while a Pace is picked by hand: its own Pace, the rounds steerable).
   * Without it, a Pace picked by hand counts for its own round only: «Auto» is back for the ones after (autoReturns).
   */
  nightArgs(isPublic: boolean, { inPlay = false, asAuto = false }: { inPlay?: boolean; asAuto?: boolean } = {}): Pick<NightArgs, 'nowMs' | 'now' | 'rounds' | 'breaks'> {
    const nowMs = this.env.nowMs();
    const plan = this.plan;
    const handRound = asAuto || !this.game.paceLocked ? null : this.handPaceRound ?? this.handPaceNow();
    const autoIn = (round: number) => handRound === null || round > handRound;
    const pools = this.poolsLeft({ landedOnly: isPublic });
    const unplayed = new Map(Object.entries(pools).map(([id, p]) => [id, p.unplayed]));
    /** `songs` of pool `id` still to come: its expected first plays (its unplayed share), used up for the rounds after. */
    const useUp = (songs: number, id: string): number => {
      const p = pools[id];
      const left = unplayed.get(id) ?? 0;
      const n = p && p.songs > 0 ? (Math.min(songs, p.songs) * left) / p.songs : 0;
      unplayed.set(id, left - n);
      return n;
    };
    const toCome = (r: RoundRef): NightRound => {
      const cards = this.validCountOf(r.cardType, r.side);
      const songs = roundSongs(r.kind, SCHEDULE, null, cards);
      const auto = autoIn(r.number);
      const pace = auto ? autoPaceSec(r.kind) : this.game.pace;
      const firstPlays = (useUp(songs, this.roundPool(r.cardType, r.side) ?? DEFAULT_POOL) * (songs - 1)) / songs;
      return { number: r.number, kind: r.kind, songs, landed: 0, firstPlays, pace, gaps: gapsOf(r.kind, { pace, auto: false, cards }), steerable: auto && r.kind === 'normal', lineDone: r.kind === 'desgraciat' };
    };
    const after = (n: number) => (plan?.rounds ?? []).filter((r) => r.number > n).flatMap((r) => comingRound(plan, r.number) ?? []);
    const withBreaks = (rounds: NightRound[]) => ({
      rounds,
      breaks: rounds.map((r, i): NightBreak | null => (i < rounds.length - 1 ? { plannedSec: breakSecAfter(plan, r.number, FLOW.intervalGuideSec), throw: this.throwAfter(r.number) } : null)),
    });
    if (!inPlay && this.scene === 'after') return { nowMs, now: { at: 'after', endMs: this.sceneSinceMs }, rounds: [], breaks: [] };
    if (!inPlay && this.outOfPlay()) {
      const next = this.outOfPlayInfo()?.next ?? null;
      if (!next) return { nowMs, now: { at: 'after', endMs: nowMs }, rounds: [], breaks: [] };
      const now: NightNow = this.intro
        ? { at: 'intro', introStartMs: this.intro.sinceMs }
        : this.scene === 'interval' ? { at: 'break', guideEndMs: this.interval?.guideEndMs ?? nowMs, throw: this.throwAfter(this.round.number) }
        : { at: 'before', startMs: plan?.schedule.startAtMs ?? nowMs };
      return { nowMs, now, ...withBreaks([next, ...after(next.number)].map(toCome)) };
    }
    // The round in play (its Celebration included): its songs and first plays from its Queue, or for the phones without it.
    const r = this.round;
    const landed = this.position + 1;
    const cards = this.roundCards();
    const songs = isPublic ? Math.max(roundSongs(r.kind, SCHEDULE, null, cards), landed + 2) : Math.max(this.roundSongsNow(), landed);
    const gapsLeft = Math.max(0, songs - Math.max(1, landed));
    const firstPlays = isPublic ? (useUp(songs - landed, r.pool) * gapsLeft) / Math.max(1, songs - landed) : this.firstPlaysIn(Math.max(0, this.position), songs - 1);
    const pace = asAuto ? autoPaceSec(r.kind) : this.game.pace;
    const current: NightRound = {
      number: r.number, kind: r.kind, songs, landed, firstPlays, pace, gaps: gapsOf(r.kind, { pace, auto: false, cards }),
      steerable: autoIn(r.number) && r.kind === 'normal', lineDone: r.kind === 'desgraciat' || r.lineConfirmed,
    };
    const last = this.landings.findLast((l) => !l.undone && l.position === this.position);
    let now: NightNow;
    const win = !inPlay && this.roundEnded() ? this.roundWin() : null;
    if (win) now = { at: 'won', winMs: win.atMs };
    else if (!last) now = { at: 'intro', introStartMs: this.night.introStartMs(r.number) ?? r.startedAtMs };
    else {
      const lineAtMs = this.night.lineConfirmedMs(r.number);
      const lineInGap = r.kind !== 'desgraciat' && (r.lineConfirmed ? lineAtMs != null && lineAtMs > last.atMs : this.claims.some((c) => c.kind === 'line' && !settled(c)));
      now = { at: 'play', lastLandingMs: last.atMs, lineInGap };
    }
    return { nowMs, now, ...withBreaks([current, ...after(r.number).map(toCome)]) };
  }

  /** «Auto»'s steer from where it is, moved by at most `maxStep` (plan/night.ts nextSteer), from the phones' walk. */
  nextSteer(targetEndMs: number, maxStep: number, inPlay = false): number {
    const args = { ...this.nightArgs(true, { inPlay, asAuto: true }), learned: this.learned() };
    const unsteered = nightWalk({ ...args, steer: 0 });
    const steered = this.steer === 0 ? unsteered : nightWalk({ ...args, steer: this.steer });
    return nextSteer({ current: this.steer, unsteered, steered, targetEndMs, maxStep });
  }

  /**
   * What «Auto» would do while a Pace is picked by hand (NightSchedule.wouldSteer): the steer that ends the night at the
   * target as if it were on (its own Pace, the normal rounds steerable), and the next normal Break's countdown with it.
   */
  wouldSteer(targetEndMs: number, learned: NightLearned): { paceFactor: number; breakSec: number | null } {
    const args = { ...this.nightArgs(true, { asAuto: true }), learned };
    const unsteered = nightWalk({ ...args, steer: 0 });
    const u = this.outOfPlay() || this.roundEnded() ? this.nextSteer(targetEndMs, Infinity) : this.steer;
    const walk = u === 0 ? unsteered : nightWalk({ ...args, steer: u });
    return { paceFactor: Math.round(steerFactor(u) * 1000) / 1000, breakSec: walk.nextBreakSec == null ? null : Math.round(walk.nextBreakSec) };
  }

  /** The steer that ends the night at the target, from the phones' walk (no deadband, no step). */
  steerGoal(targetEndMs: number, inPlay = false): number {
    return steerToTarget(nightWalk({ ...this.nightArgs(true, { inPlay, asAuto: true }), learned: this.learned(), steer: 0 }), targetEndMs);
  }

  /**
   * The phones' timetable moved since the last state the show sent (a long Break or Check, where few states go out):
   * checked every NIGHT.publicCheckSec, true when a time in it moved NIGHT.publicMoveSec or more. Nothing otherwise.
   */
  publicMoved(now: number): boolean {
    if (now < this.publicCheckAt) return false;
    this.publicCheckAt = now + NIGHT.publicCheckSec;
    const sent = this.publicSent;
    const pub = this.nightSchedule()?.night.public ?? null;
    if (!pub || !sent) return pub !== sent;
    const far = (a: number, b: number) => Math.abs(a - b) >= 1000 * NIGHT.publicMoveSec;
    return far(pub.endMs, sent.endMs) || pub.rounds.length !== sent.rounds.length || pub.rounds.some((r, i) => r.number !== sent.rounds[i]!.number || far(r.startMs, sent.rounds[i]!.startMs));
  }

  /** The round in play's win (its Bingo, or the last card standing), once it has one. */
  roundWin(): WinnerInfo | null {
    return this.winners.find((w) => w.round === this.round.number && (w.kind === 'bingo' || w.kind === 'standing') && w.atMs >= this.round.startedAtMs) ?? null;
  }

  /** The round just shuffled: the night's forecast of its end, as its target (null without the night's target). */
  nightRoundEndAtStart(): number | null {
    if (this.nightTargetMs() == null) return null;
    this.updateNudge({ free: true, inPlay: true });
    return nightWalk({ ...this.nightArgs(false, { inPlay: true }), learned: this.learned(), steer: this.steering() ? this.steer : 0 }).roundEndMs;
  }

  /**
   * The Schedule aimed at the night's target (null without one): the console's flag and moon from the forecast with
   * the Queue (and the steer as it stands), and the night's (NightSchedule): the target, the steered end, the steer, and
   * the phones' timetable without the Queue.
   */
  nightSchedule(): { estimate: ScheduleEstimate; night: NightSchedule; walk: NightWalk } | null {
    const targetEndMs = this.nightTargetMs();
    if (targetEndMs == null) return null;
    const learned = this.learned();
    // Out of play (and once won) the steer follows the forecast freely (it is chosen again as a Break or a round
    // starts): the night shows it as it stands now.
    // By hand, what Auto will do once it's back: the round by hand isn't steered, the ones after it are.
    const u = !this.steering() ? steerToTarget(nightWalk({ ...this.nightArgs(true), learned, steer: 0 }), targetEndMs) : this.outOfPlay() || this.roundEnded() ? this.nextSteer(targetEndMs, Infinity) : this.steer;
    const mine = nightWalk({ ...this.nightArgs(false), learned, steer: u });
    const pub = nightWalk({ ...this.nightArgs(true), learned, steer: u });
    let roundEndMs = mine.roundEndMs;
    let roundDriftSec = 0;
    if (!this.outOfPlay()) {
      const target = this.round.targetEndMs + 1000 * this.targetShiftSec;
      const win = this.roundEnded() ? this.roundWin() : null;
      // Once won, the flag and the Drift stay at its win.
      if (win) roundEndMs = win.atMs;
      roundDriftSec = (roundEndMs - target) / 1000;
    }
    const r3 = (x: number) => Math.round(x * 1000) / 1000;
    const night: NightSchedule = {
      targetEndMs,
      steeredEndMs: Math.round(mine.endMs),
      steer: this.steering() ? { paceFactor: r3(steerFactor(u)), breakSec: pub.nextBreakSec == null ? null : Math.round(pub.nextBreakSec) } : null,
      wouldSteer: this.steering() ? null : this.wouldSteer(targetEndMs, learned),
      public: { rounds: pub.starts.map((s) => ({ number: s.number, startMs: Math.round(s.startMs) })), endMs: Math.round(pub.endMs) },
      coming: mine.starts.map((s) => ({ number: s.number, startMs: Math.round(s.startMs) })),
      learned: {
        slotFactor: r3(learned.slotFactor), lineStopSec: Math.round(learned.lineStopSec), checkSec: Math.round(learned.checkSec), celebrationSec: Math.round(learned.celebrationSec),
        introSec: Math.round(learned.introSec), breakOverSec: Math.round(learned.breakOverSec), stopsSec: Math.round(learned.stopsSec), songs: learned.songs, rounds: learned.rounds,
      },
    };
    return { estimate: { roundEndMs, gameEndMs: mine.endMs, roundDriftSec, gameDriftSec: (mine.endMs - targetEndMs) / 1000 }, night, walk: mine };
  }

  /**
   * A Break's countdown as «Auto» steers it, chosen as the Break starts: a normal one's (1–5 min, NIGHT.breakLimitsSec), or
   * a Throw's, only shorter and only in the second gear (NIGHT.throwMinSec). Null when Auto doesn't steer, or when it is the
   * planned one.
   */
  steeredBreakSec(): number | null {
    if (!this.steering() || this.isLastRound()) return null;
    this.updateNudge({ free: true });
    const planned = breakSecAfter(this.plan, this.round.number, FLOW.intervalGuideSec);
    const sec = Math.round(this.throwAfter(this.round.number) ? steerThrowSec(this.steer, planned) : steerBreakSec(this.steer, planned));
    return sec === planned ? null : sec;
  }

  /** `decodeAt`: a landing's, whose new decodes wait until it is past (ENGINE.decodeAfterLandingSec). Nothing once the
   * Queue has nothing to come (F73): the ended round's songs are never needed again. */
  prefetch(decodeAt: number | null = null) {
    if (!this.queueAhead()) return;
    const ids = [this.queue[this.position], this.queue[this.position + 1], this.queue[this.position + 2]].filter((id) => id != null);
    // An open Suspense teases the songs it hovers over: their audio stays decoded too.
    for (const id of this.suspense?.hover ?? []) if (!ids.includes(id)) ids.push(id);
    // The song before the current one stays decoded: Back plays it again (D345).
    const previous = this.position >= 1 ? this.queue[this.position - 1] : null;
    const trio = this.trioDecoys();
    this.out.push({ type: 'prefetch', ids, ...(trio ? { trio } : {}), ...(previous != null && !ids.includes(previous) ? { keep: [previous] } : {}), ...(decodeAt != null ? { decodeAt } : {}) });
  }

  /** The songs that would stand beside the next one in a Suspense (D683: two and a spare), the same ones however often it is
   * asked. */
  trioDecoys(): number[] | null {
    const next = this.catalog.get(this.queue[this.position + 1]);
    if (!next) return null;
    const pending = this.queue.slice(this.position + 2).flatMap((id) => (id === next.id ? [] : this.catalog.get(id) ?? []));
    return drawDecoys(next, pending, seededRandom(mixSeed(next.id, this.position + 1)));
  }

  /**
   * The Trio for a Suspense onto `songId`'s `hook` (D683), the three in drawn places and the window's way round them drawn
   * too (neither says which one lands);
   * null when one of them can't play yet, or no two songs go with it.
   */
  trioFor(songId: number, hook: Hook, seed: number): { three: [TrioSong, TrioSong, TrioSong]; lands: Place; order: Place[] } | null {
    const landing = this.env.trioLanding?.(songId, hook);
    if (!landing) return null;
    // Their tempos where they play, which the index's (the whole song's) may not be.
    const beside = (this.trioDecoys() ?? []).flatMap((id) => this.env.trioBeside?.(id) ?? []).filter((s) => tempoGap(s.bpm, landing.bpm) <= TRIO.farTempo);
    if (beside.length < 2) return null;
    const rng = seededRandom(seed ^ 0x3c6ef372);
    const lands = Math.floor(rng() * 3) as Place;
    const left = [...PLACES];
    const order: Place[] = [];
    while (left.length) order.push(...left.splice(Math.floor(rng() * left.length), 1));
    const three = beside.slice(0, 2);
    three.splice(lands, 0, landing);
    return { three: three as [TrioSong, TrioSong, TrioSong], lands, order };
  }

  /** A song as the remotes see it; an id missing from the catalog still gets a placeholder. */
  songRef(id: number): SongRef {
    const s = this.catalog.get(id);
    return s ? { songId: id, title: s.title, artist: s.artist } : { songId: id, title: String(id), artist: '' };
  }

  // ---------------------------------------------------------------------------------- out of play (F73)
  /**
   * No round is in play (F73, protocol/out-of-play.ts): before the night's first Shuffle, at the doors, at a round's intro
   * (F56's way back included), in a Break and after the night. A round is in play from its Shuffle until the Game leaves
   * its Celebration. `this.round` is still the last round started (the journal's): out of play, the round before.
   */
  outOfPlay(): boolean {
    return !this.roundInJournal || this.intro != null || this.scene === 'before' || this.scene === 'interval' || this.scene === 'after';
  }

  /** The state's `outOfPlay`: the round before and the round after, or null while a round is in play. Never journaled. */
  outOfPlayInfo(): OutOfPlay | null {
    if (!this.outOfPlay()) return null;
    // None at the doors, nor at round 1's intro (an older engine drew round 1 at boot: the round is then the intro's own).
    const previous = this.scene === 'before' || !this.roundInJournal || this.intro?.round === this.round.number ? null : this.round.number;
    const i = this.intro;
    // After the night no round comes, even one the plan still has after an early end (its intro stays allowed, to undo
    // an `endGame` by mistake: then that intro is the round after).
    const next: RoundRef | null = i ? { number: i.round, kind: i.kind, cardType: i.cardType, side: i.side } : this.scene === 'after' ? null : comingRound(this.plan, (previous ?? 0) + 1);
    return { previous, next };
  }

  /** The round in play has its Bingo (in the Desgraciat round, its last card standing): no song of it comes (F73). */
  roundEnded(): boolean {
    return this.roundInJournal && this.winners.some((w) => w.round === this.round.number && (w.kind === 'bingo' || w.kind === 'standing') && w.atMs >= this.round.startedAtMs);
  }

  /** The cards in play valid for a round of this card type and side, for the Schedule's rounds to come (their songs and
   * gaps); kept per cards in play. */
  validCountOf(cardType: string, side: number): number {
    const key = `${this.cardsInPlayText}|${cardType}|${side}`;
    let count = this.cardsFor.get(key);
    if (count === undefined) {
      if (this.cardsFor.size > 64) this.cardsFor.clear();
      count = validCards(this.allCards, this.cardsInPlay, cardType, side).length;
      this.cardsFor.set(key, count);
    }
    return count;
  }

  /** The cards in play valid for a round of `round`'s card type and side (out of play, the round after's). */
  validCountFor(round: RoundRef): number {
    const key = `${this.cardsInPlayText}|${round.cardType}|${round.side}`;
    if (this.comingValid?.key !== key) this.comingValid = { key, count: validCards(this.allCards, this.cardsInPlay, round.cardType, round.side).length };
    return this.comingValid.count;
  }

  /** Recoverable from the journal too. A later test jump to Quina 1 never resets a running game. */
  introAfterDoors(): boolean {
    return this.intro?.round === 1 && !this.roundInJournal && !this.intro.fromBreak;
  }

  /**
   * Enrere at this intro goes back to the Break it came out of (F56): only when that Break leads to it, the round after
   * the one it followed. A test jump from a Break to another round's intro (L13) has nothing to go back to.
   */
  introAfterBreak(): boolean {
    const i = this.intro;
    return i?.fromBreak != null && i.round === this.round.number + 1;
  }

  /**
   * The Queue on hand is the one whose songs come next (2.5): not at the doors (none yet), at a round's intro (the coming
   * round's is drawn at its Shuffle, R1-Q1), in the Interval, after the night, or once a round's end is celebrated; there
   * the last round's leftovers would name a song that never comes.
   */
  queueAhead(): boolean {
    if (!this.roundInJournal || this.intro) return false;
    if (this.scene === 'before' || this.scene === 'interval' || this.scene === 'after') return false;
    return this.scene !== 'celebration' || this.celebration?.kind === 'line';
  }

  /** `songRef`, or null for no song (past the end of the Queue). */
  songInfo(id: number | null | undefined): SongRef | null {
    return id == null ? null : this.songRef(id);
  }

  snapshot(): EventBody<'state'> {
    const now = this.env.now();
    const toMs = (t: number | null) => (t == null ? null : this.env.toEpochMs(t));
    const cur = this.current;
    const schedule = this.schedule();
    const spin = this.spin();
    // Out of play (F73): no Phase, Heat, Futur, standing or finale, and the cards in play count for the round after.
    const out = this.outOfPlayInfo();
    const coming = out?.next ?? null;
    return {
      type: 'state',
      seq: ++this.seq,
      controls: { revision: this.controlsRevision() },
      atMs: this.env.nowMs(),
      status: this.status,
      pending: this.pending ? 'next' : null,
      hold: this.hold ? { sinceMs: this.env.toEpochMs(this.hold.since), reason: this.hold.reason, holdMusic: this.holdMusic, ducked: this.hold.ducked } : null,
      holdMusic: this.holdMusic,
      // The fail song the room hears, by its name (F77): none in Pausa, which plays its own set instead.
      holdMusicTrack: this.holdMusic && !this.pause && this.failTrack ? { ...this.failTrack } : null,
      introTrack: this.bed === 'intro' && !this.pause && this.introTrack ? { ...this.introTrack } : null,
      celebrationMusicPlaying: this.celebrationMusicPlaying(),
      // Never negative: a Repeat's next pass is cued REPEAT.aheadSec before its cut, its clock starting there (tickLoop).
      current: cur ? { ...this.songRef(cur.songId), hookId: cur.hookId, firstPlay: this.isFirstPlay(cur.songId), posSec: round2(Math.max(0, cur.offset + (now - cur.startCtx) * cur.rate)), endsAtMs: toMs(cur.endCtx) } : null,
      beat: this.beat.info ? { ...this.beat.info } : null,
      next: this.queueAhead() ? this.songInfo(this.queue[this.position + 1]) : null,
      queue: { position: this.position, length: this.queue.length },
      round: { ...this.round, drumSeed: this.drumSeed, ...(this.roundEnded() ? { ended: true as const } : {}) },
      outOfPlay: out,
      game: { ...this.game, autoSounds: { ...this.game.autoSounds }, volumes: { ...this.volumes, scale: 'unity' } },
      phase: this.phaseName(),
      heat: this.heatNow(),
      cards: {
        ...(this.plan && !this.rehearsal && this.scene !== 'after' ? { liveGame: this.gameId } : {}),
        ...(this.liveCards && this.plan && this.liveCards.edition !== this.plan.edition ? { liveEditionMismatch: true as const } : {}),
        ...(this.liveCards ? { liveCards: this.liveCards } : {}),
        inPlay: this.cardsInPlayText,
        inPlayCount: this.cardsInPlay.length,
        validCount: out ? (coming ? this.validCountFor(coming) : 0) : this.phaseModel.valid.length,
        phaseSource: !out && this.phaseModel.plan ? 'cards' : 'none',
        climbingTo: out ? (coming ? firstClimb(coming.kind) : 'line') : this.phaseModel.kind,
        lastAdd: this.cardsLastAdd ? { ...this.cardsLastAdd } : null,
        lastRemove: this.cardsLastRemove ? { ...this.cardsLastRemove } : null,
      },
      possibleWinners: out ? { line: [], bingo: [] } : this.possibleWinners(),
      future: out ? null : this.future(),
      standing: out ? null : this.standing(),
      prizes: { revealed: this.prizesRevealed.map((r) => ({ ...r })) },
      pace: { sec: this.game.pace, firstPlaySec: round2(firstPlaySec(this.game.pace)), defaultSec: this.autoPace(), auto: !this.game.paceLocked, nudge: round2(this.nudge), slotSec: round2(spin.slot), spinSec: round2(spin.dTarget) },
      schedule: { ...schedule, roundDriftSec: Math.round(schedule.roundDriftSec), gameDriftSec: schedule.gameDriftSec == null ? null : Math.round(schedule.gameDriftSec), night: schedule.night ?? null, played: this.night.playedRounds() },
      ...(this.waitingForTablet ? { waitingForTablet: this.waitingForTablet } : {}),
      autoAtMs: toMs(this.timers.autoAt),
      autoFromMs: this.timers.autoAt == null ? null : toMs(this.autoFrom),
      comingSpin: this.comingSpin
        ? { pressAtMs: toMs(this.comingSpin.pressAt), lands: this.comingSpin.lands.map((l) => ({ fromMs: this.env.toEpochMs(l.from), landAtMs: this.env.toEpochMs(l.T) })) }
        : null,
      transition: this.transition
        ? { id: this.transition.id, recipe: this.transition.plan.recipe, phase: this.transition.plan.phase, to: this.transition.songId, landAtMs: this.env.toEpochMs(this.transition.T) }
        : null,
      suspense: this.suspense
        ? { id: this.suspense.id, sinceMs: this.env.toEpochMs(this.suspense.open.spinStart), autoReleaseAtMs: this.env.toEpochMs(this.suspense.autoReleaseAt) }
        : null,
      countedSongIds: this.queue.slice(0, this.position + 1),
      landings: this.landings.slice(-10).map((l) => ({ ...this.songRef(l.songId), position: l.position, atMs: l.atMs, undone: l.undone })),
      history: this.history.slice(-8).map(({ recipe, family, exit, songId, hookId, phase }) => ({ recipe, family, exit, songId, hookId, phase })),
      scene: this.scene,
      pause: this.pause ? { sinceMs: this.pause.sinceMs, overlay: this.pauseOverlay(), music: this.pause.music } : null,
      shuffle: this.shuffle ? { round: this.shuffle.round, startAtMs: this.env.toEpochMs(this.shuffle.startAt), endAtMs: this.env.toEpochMs(this.shuffle.endAt), songIds: [...this.queue].sort((a, b) => a - b) } : null,
      intro: this.intro ? { round: this.intro.round, kind: this.intro.kind, cardType: this.intro.cardType, side: this.intro.side, sinceMs: this.intro.sinceMs, afterBreak: this.introAfterBreak(), ...(this.introAfterDoors() ? { afterDoors: true } : {}), ...(this.intro.welcome ? { welcome: true as const } : {}) } : null,
      claims: this.claims.map(copyClaim),
      check: this.checkInfo(),
      celebrationNext: this.celebrationNext ? { ...this.celebrationNext } : null,
      celebration: this.celebration
        ? { ...this.celebration, cardIds: [...this.celebration.cardIds], ...(this.celebration.music === 'victory' && this.victoryTrack ? { track: { ...this.victoryTrack } } : {}) }
        : null,
      interval: this.interval ? { ...this.interval } : null,
      winners: this.winners.map((w) => ({ ...w })),
      winnerBook: { gameId: this.gameId, ...(this.winnerBook ? structuredClone(this.winnerBook) : { version: 0, manual: [], removed: {} }) },
      resume: this.resumeToken(),
      ...(this.pause ? { musicStopped: this.pause.music === 'silent' }
        : this.scene === 'before' || this.scene === 'interval' || this.scene === 'after'
        ? { musicStopped: this.silenceAsked && !this.soundTest && !this.throwSong?.playing } : {}),
      intervalMusic: this.pause
        ? this.pause.music === 'silent' ? null : { set: this.pause.music, track: this.pausaNow ? { ...this.pausaNow } : null }
        : this.bed === 'interval' ? { set: this.bedSet, track: this.intervalNow ? { ...this.intervalNow } : null } : null,
      celebrationChoice: this.celebrationChoice,
      lastRound: this.isLastRound(),
      finale: out ? null : this.finaleInfo(),
      throwSong: this.throwInfo(),
      throwSongs: { throw: throwTrackInfo('throw'), storm: throwTrackInfo('storm') },
      chime: this.chime ? { sinceMs: this.chime.sinceMs, durationMs: this.chime.durationMs } : null,
      announce: this.announce,
      soundTest: this.soundTest ? { ...this.soundTest } : null,
      twoLevelHeld: this.twoLevelHeld
        ? { button: this.twoLevelHeld.button, clientId: this.twoLevelHeld.clientId, label: this.twoLevelHeld.clientId, sinceMs: this.twoLevelHeld.sinceMs }
        : null,
      padHold: this.padHeld ? { effect: this.padHeld.effect, sinceMs: this.padHeld.sinceMs, intensity: this.padHeld.intensity } : null,
      audioStalled: this.audioStall ? { ...this.audioStall } : null,
      musicAlert: this.musicAlert ? { ...this.musicAlert } : null,
      checkParlem: this.checkParlem,
      sceneParlem: this.sceneTalking(),
      padOpen: this.padOpen
        ? { pad: this.padOpen.pad, clientId: this.padOpen.clientId, label: this.padOpen.clientId, ready: this.padOpen.ready, presses: this.padOpen.presses, sinceMs: this.padOpen.sinceMs }
        : null,
    };
  }

  // ---------------------------------------------------------------------------------- the beat
  /**
   * The grid the room hears now (`state.beat`) and the deck it comes from, or null when no song is heard: Pausa, Hold
   * music, scene music (a bed: but a Celebration's and an intro's have their loops' grids), a Check's reveals (its revealed songs over the music, far down), no song, or a song with no
   * grid. Parlem's dip still counts as heard. A Spin's is the incoming song's from the outgoing one's
   * exit start on (from its start without one), anchored on the landing: never before its `transition.scheduled`, which
   * comes with the Spin. A held Suspense's is the outgoing song's while it plays on (under the build, or until its exit
   * starts), else null: the incoming song's beat waits for the release's Spin.
   */
  beatCandidate(now: number): { grid: BeatGrid; source: BeatSource } | null {
    if (this.pause || this.holdMusic) return null;
    if (this.bed && !this.transition && !this.suspense) {
      return this.bed === 'winningSong' || this.bed === 'victory' || this.bed === 'intro' ? this.env.loopBeat?.(this.bed, now) ?? null : null;
    }
    const run = this.check;
    if (this.celebrationNext || (run && (run.info.revealed.length || run.info.cue))) return null; // the round deck is under checkDuck
    const cur = this.current;
    /** The outgoing song still plays as it did: its exit move (which bends its time) hasn't started. */
    const aPlays = (songId: number | null | undefined, exitStart: number | null | undefined) => cur != null && cur.songId === songId && exitStart != null && now < exitStart;
    const t = this.transition;
    // A Trio's race speeds up under a clock of its own: the landing song's beat waits for the breath before it.
    if (t?.plan.trio && now < t.plan.trio.gapAt) return null;
    if (t && !aPlays(t.fromSongId, t.aExitStart)) {
      const { startCtx, offset, rate } = t.plan.b;
      return this.deckGrid({ songId: t.songId, startCtx, offset, rate }, t.plan.hook.downbeatIndex, now);
    }
    const s = this.suspense;
    if (s && !(s.open.overA && cur?.songId === s.open.overA.songId) && !aPlays(s.open.a?.songId, s.open.a?.exitStart)) return null;
    if (!cur) return null;
    return this.deckGrid({ songId: cur.songId, startCtx: cur.startCtx, offset: cur.offset, rate: cur.rate }, cur.landedDownbeatIndex, now);
  }

  /** The grid of the deck `source` at `now` (plan/beat.ts deckBeat), with that source; null without its analysis or a grid. */
  deckGrid(source: BeatSource, landedDownbeatIndex: number | null, now: number): { grid: BeatGrid; source: BeatSource } | null {
    const analysis = this.env.analysis(source.songId);
    const grid = analysis ? deckBeat(analysis, source, landedDownbeatIndex, now) : null;
    return grid ? { grid, source } : null;
  }

  /** Publish the beat heard now when it changed materially (plan/beat.ts nextBeat). @returns whether the value changed */
  refreshBeat(): boolean {
    const now = this.env.now();
    const toMs = (t: number) => this.env.toEpochMs(t);
    const heard = this.beatCandidate(now);
    const next = nextBeat(this.beat, heard && { info: beatInfo(heard.grid, toMs), source: heard.source }, toMs(now));
    const changed = next.info !== this.beat.info;
    this.beat = next;
    return changed;
  }

  // ---------------------------------------------------------------------------------- output
  emit(event: ShowEventBody) {
    this.out.push({ type: 'emit', message: makeEvent(event) });
  }

  emitState(replyTo?: string) {
    this.syncTabletWait();
    this.refreshBeat();
    const state = this.snapshot();
    if (replyTo && state.controls) state.controls.replyTo = replyTo;
    this.publicSent = state.schedule.night?.public ?? null;
    this.emit(state);
  }

  reject(reqId: string | null, cmd: string | null, reason: RejectReason, detail?: string) {
    this.out.push({ type: 'reject', reqId, cmd, reason, detail });
    this.emit({ type: 'command.rejected', reqId, cmd, reason, ...(detail ? { detail } : {}) });
  }

  flush() {
    const out = this.out;
    this.out = [];
    return out;
  }
}
