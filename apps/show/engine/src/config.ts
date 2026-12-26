// Every tunable number of the show engine, in one place. Terms follow GLOSSARY.md. Modules import from
// here instead of keeping their own constants; tests may pass overrides where a function takes `config`.
// (Recipe-internal shapes, such as riser frequencies, still live next to each recipe in plan/recipes.ts.)
// The numbers the remotes share (Pace limits and presets, sound names) come from @quina/protocol.
import { BREAK_GUIDE_SEC, DRUMROLL_LAND_AFTER_SEC, VOLUME_MAX, PACE_DEFAULT_SEC, PACE_FINE_STEP_SEC, PACE_LIMITS_SEC, PACE_PRESETS_SEC, ROUND_ALLOWANCES_SEC, ROUND_SONGS, SFX_NAMES, STINGER_NAMES, volumeDb } from '@quina/protocol';
import type { PhaseName, RoundKind, StingerName, ThrowSong } from '@quina/protocol';
import { QUICK_SHUFFLE_SEC, SHUFFLE_MOTION } from '../../../../packages/rules/shuffle-motion.ts';

export type { PhaseName } from '@quina/protocol';

/**
 * How dressed a Phase's transitions are, beyond the move itself (the user's first listen: too intense
 * everywhere; light, quick and clean early, growing with the Phase).
 */
export interface PhaseDress {
  /** Chance an S1 or S3 move keeps its riser (an S2 build keeps its own: the riser is the build). */
  readonly riser: number;
  /** Every riser's level, against the recipe's, in dB. */
  readonly riserDb: number;
  /** The whoosh as the Spin starts, in dB. */
  readonly whooshDb: number;
}

/**
 * Effects per Phase. Every phase uses produced DJ moves from the first song (the user rejected plain cuts
 * and fades), but early ones are light, quick and clean: a cut on the one, a short echo, a filter or drum
 * swap, and many landings without an impact. Toward a win the builds get longer, the silence before the
 * landing grows, the snare climbs higher and the impacts get bigger and more frequent.
 */
export interface PhaseEffects {
  readonly name: PhaseName;
  /** Recipe id → weight. Keyed by string: a weight may name a recipe that does not exist (yet). */
  readonly weights: Readonly<Record<string, number>>;
  /** S2 bridge lengths, in B's bars: the search takes the one nearest the Pace, preferring one the last builds did not have. */
  readonly bridgeBars: readonly number[];
  /** Chance of a Tease of B before an S2 landing. */
  readonly tease: number;
  /** The same chance when B's own stems cover the hook. */
  readonly stemTease: number;
  /** Chance of layering an approved Signature (B's call before it lands, or A's echoing out). */
  readonly signature: number;
  /** A Signature's level against its normalized loudness, in dB. */
  readonly signatureDb: number;
  /** Silence before the pickup, in B's beats: one is drawn (a value listed twice weighs double), away from the last gaps. */
  readonly gapBeats: readonly number[];
  /** How far the snare roll's pitch climbs. */
  readonly snarePitch: number;
  /** Keep A at unity when the drum starts. Each recipe owns its exit fade. */
  readonly duckDb: number;
  /** Samples layered on the landing impact: [name, gain dB]. */
  readonly impactSamples: ReadonlyArray<readonly [string, number]>;
  /** A win may be near (late and final): a song heard again lands on an anthem, or on its best hook (D689,
   * plan/round-hooks.ts); in a repertoire nobody listened to, always on its best (D643, plan/hooks.ts pickHook). */
  readonly bestHookOnly: boolean;
  readonly autoAdvance: boolean;
  readonly dress: PhaseDress;
}

/** How the Pace plays out in one Phase. */
export interface PhaseTiming {
  /** Slot stretch: 1 keeps the Pace; late phases may stretch a slot by up to about 50%. */
  readonly stretch: number;
  /** The Spin's share of the slot. */
  readonly spinShare: number;
  /** Whether the Drift nudge may act. */
  readonly nudge: boolean;
}

export const PHASES: Readonly<Record<PhaseName, PhaseEffects>> = Object.freeze({
  early: {
    name: 'early',
    // docs/dj-techniques.md › Weights. R8, D10 and D16 need B's stretched render, D8, D10, D15 and D16 A's stem
    // lanes, D11 and D19 B's vocals, D16 B's stretched voice (tight tempos, agreeing keys): without them the rest
    // share the draw. Early is light and clean: the Blend and the drum swap when they fit, else a cut on the one
    // (R1, often a filter swap), a short echo (R2) or a quick strip-down (D8); builds, gates and spirals are
    // rare, and the theatrical moves wait for mid.
    // Out of every draw since 23 December (D666): D6, the fake drop, and D2, the stop-time hits. They leave the
    // longest awkward silences: marked by ear, their "flow" is 3.2 and 4.2 of 10, all types' 7.2. Their code stays: a
    // weight brings them back. D10, the drum swap, is drawn half as much: its new song arrives out of nowhere more often
    // ("intro" 4.5 of 10).
    weights: { R8: 1.6, D10: 0.6, R1: 0.8, R2: 0.7, D8: 0.5, D20: 0.25, D1: 0.2, R6: 0.15, D3: 0.12, R7: 0.12, R4: 0.05, R5: 0.04 },
    bridgeBars: [1, 2],
    tease: 0,
    stemTease: 0.8,
    signature: 0.4,
    signatureDb: -5,
    gapBeats: [0, 0, 0.25],
    snarePitch: 3,
    duckDb: 0,
    impactSamples: [['boom', -12]],
    bestHookOnly: false,
    autoAdvance: true,
    dress: { riser: 0.2, riserDb: -6, whooshDb: -12 },
  },
  mid: {
    name: 'mid',
    // D16 is rare (about 7.5% of pairs qualify), so it is drawn often when it does.
    // Mid keeps the clean moves common and brings in the builds, gates, spirals and chops.
    weights: {
      R8: 1.3, D16: 1, D10: 0.5, R7: 0.4, R2: 0.35, D8: 0.35, R1: 0.35, D20: 0.15, D1: 0.2, D3: 0.2, D11: 0.12, D19: 0.06,
      D15: 0.12, D7: 0.08, R4: 0.12, R5: 0.05, R6: 0.05,
    },
    bridgeBars: [2, 3],
    tease: 0.5,
    stemTease: 1,
    signature: 0.55,
    signatureDb: -4,
    gapBeats: [0, 0.25, 0.5],
    snarePitch: 5,
    duckDb: 0,
    impactSamples: [['boom', -8]],
    bestHookOnly: false,
    autoAdvance: true,
    dress: { riser: 0.55, riserDb: -3, whooshDb: -8 },
  },
  late: {
    name: 'late',
    weights: {
      R7: 0.6, D16: 0.9, D10: 0.4, R8: 0.7, D8: 0.3, D11: 0.2, D19: 0.1, D15: 0.15, D7: 0.1, D3: 0.15, R4: 0.2,
      R5: 0.08, D1: 0.12,
    },
    bridgeBars: [2, 3, 4],
    tease: 1,
    stemTease: 1,
    signature: 0.7,
    signatureDb: -3,
    gapBeats: [0.5, 0.5, 1],
    snarePitch: 7,
    duckDb: 0,
    impactSamples: [['orchestra-hit', -6], ['boom', -8]],
    bestHookOnly: true,
    autoAdvance: true,
    dress: { riser: 0.85, riserDb: -1, whooshDb: -6 },
  },
  final: {
    name: 'final',
    // R10 is no longer the only final move: D8's long strip-down, the braker, the mashup, the scratch, and the final
    // pump and spiral.
    weights: { R10: 0.4, D16: 0.4, D10: 0.2, R8: 0.3, R7: 0.3, D8: 0.3, D15: 0.2, D1: 0.2, D19: 0.1, D3: 0.15, R4: 0.15 },
    bridgeBars: [3, 4],
    tease: 1,
    stemTease: 1,
    signature: 0.85,
    signatureDb: -2,
    gapBeats: [1, 1, 0.5],
    snarePitch: 12,
    duckDb: 0,
    impactSamples: [['orchestra-hit', -3], ['boom', -5]],
    bestHookOnly: true,
    autoAdvance: true, // D387: as the presenters set it, as in every Phase
    dress: { riser: 1, riserDb: 0, whooshDb: -5 },
  },
});

export const PACE = Object.freeze({
  /** The Pace each round starts with: a repeat's slot, last year's median after round 1 (fastest about 11 s). A song's
   * first play in the Game gets 18/14 of the Pace (@quina/protocol firstPlaySec, D174, D672). Shared with the console,
   * which recommends it. */
  defaultSec: PACE_DEFAULT_SEC.repeat,
  /** «Auto»'s Pace in the Especial, the last round: the biggest prize, more show, its songs play longer (the user, 18 Dec
   * 2026: "in especial round we do more show and songs should play longer … it would be a pitty if we rushed through
   * it"). 2025's Especial ran 16.9 s a song against 11–13 s in the rounds before it. A proposal for the user to confirm. */
  specialSec: 17,
  presets: PACE_PRESETS_SEC,
  limits: PACE_LIMITS_SEC,
  fineStepSec: PACE_FINE_STEP_SEC,
  /** The Spin takes about half the Pace, between 3 and 11 s. */
  spinLimits: [3, 11] as const,
  /** Per phase: slot stretch (late, fancy transitions may stretch a slot by up to about 50%), the
   * Spin's share of the slot, and whether the Drift nudge may act. */
  timing: Object.freeze<Record<PhaseName, PhaseTiming>>({
    early: { stretch: 1, spinShare: 0.5, nudge: true },
    mid: { stretch: 1, spinShare: 0.5, nudge: true },
    late: { stretch: 1.25, spinShare: 0.55, nudge: false },
    final: { stretch: 1.25, spinShare: 0.6, nudge: false },
  }),
  /** A landing that probably completes a card (a possible Line or Bingo) stretches its slot by about 50%,
   * so a Claim has time to happen before the next Spin. */
  completionStretch: 1.5,
  /** The system nudges the Pace to recover Drift, in early and mid only: down to 70% (D672: 80% could win back about 10
   * minutes of a whole night), up to 120%. At 70% a repeat's slot is 9.8 s and a first play's 12.6 s: the Spin (half of it)
   * and the song on its own keep about 5 s each, and a landing still has a 4-bar boundary in reach. */
  nudgeLimits: [0.7, 1.2] as const,
  /** «Auto»'s second gear (plan/night.ts lateFactor), once the nudge is at its fastest and the night still ends late: the
   * late and final Phases' stretch down to this share of it, so their songs last a plain slot (17.5 s → 14 s), never less.
   * A landing that probably completes a card keeps its own stretch: people need that time to shout. */
  lateGear: 0.8,
  /** The landed song always plays on its own for at least this long before an automatic Next. */
  minSoloSec: 2,
  /** After a Hold is released with the song still playing, at least this long before an automatic Next. */
  minAfterHoldSec: 4,
  /** An automatic Next lands on the outgoing song's 8-bar (else 4-bar) phrase boundary nearest its slot,
   * between these shares of the slot after the last landing. */
  phraseSlotRange: [0.75, 1.4] as const,
  /** With no phrase boundary in that range (a slow song's 4 bars can straddle it): the nearest one in this one. */
  phraseSlotRangeWide: [0.6, 1.6] as const,
  /** An 8-bar boundary is preferred: a 4-bar one wins only when it is nearer the slot by this share of it. */
  phrase4Penalty: 0.15,
  /** The Spin an automatic Next aims at a phrase boundary with, at most: an S2 bridge on B's slower bars lands
   * a little after A's boundary and must stay inside the Spin's 11 s limit. */
  alignedSpinMaxSec: 10,
  /** An automatic Next lands at least this long before the outgoing song ends. */
  endMarginSec: 1,
});

export const SCHEDULE = Object.freeze({
  /**
   * A round's songs when its Queue and cards in play aren't known yet (later rounds, or no cards in play): this
   * year's 70 songs a Part (D100), measured over 1,500 tie-free Shuffles of the draft cards, with 2025's 190 normal
   * and 151 special cards in play. The first Line at song 14 (10–19), the Bingo at 46 (40–50; special 47), the last
   * card standing at 21 (17–25). Once the Queue and the cards are known, the round uses its exact count.
   */
  lineAtSong: 14,
  bingoAtSong: ROUND_SONGS.normal,
  desgraciatAtSong: ROUND_SONGS.desgraciat,
  /**
   * With valid cards in play but no Queue yet (out of play, a later round), the songs by how many cards play it: the
   * first Bingo at bingoSongsA − bingoSongsB × ln(cards), the last card standing at standingSongsA + standingSongsB ×
   * ln(cards) (more cards: a Bingo sooner, the last card standing later). Fitted on 300 tie-free Shuffles of 2026's pools
   * and temporary cards at each of 30–399 normal and 20–300 especial cards (4 Dec 2026): within 0.4 songs of each mean
   * (sd about 4 songs a round, 3 for the last card standing); at 2025's 190 and 151 cards they give the 46 and 21 above.
   */
  bingoSongsA: 64.4,
  bingoSongsB: 3.57,
  standingSongsA: 1.75,
  standingSongsB: 3.85,
  /** With the songs × the round's Pace, these match 2025's twelve rounds within about 2 minutes each (tests/schedule.test.ts). */
  lineCheckSec: ROUND_ALLOWANCES_SEC.line, // last year 70–134 s, the song's own slot included
  bingoCheckSec: ROUND_ALLOWANCES_SEC.finish, // check plus finish, last year 85–220 s
  /** The night's forecast (plan/night.ts) splits bingoCheckSec: this much of it is the Celebration, from the win to the
   * Break (estimate one minute for the presenters to move on), the rest the Check. */
  celebrationSec: 60,
  /** The night's forecast: from a round's intro to its first landing (the presenters' introduction, the Shuffle, the first
   * Spin). Not the night's first, the welcome: its round starts at the plan's start. */
  introSec: ROUND_ALLOWANCES_SEC.intro,
  /** The night's first intro, the welcome: 2025's took 5.3 min from the Game's start to the first song (the phones'
   * walk counts OPENING_MINUTES = 5 too). Its own allowance, never learned, and never teaching the later intros. */
  welcomeSec: ROUND_ALLOWANCES_SEC.welcome,
  intervalSec: BREAK_GUIDE_SEC, // about 2.5 min (the cloud rebuilds a Break's countdown with it too)
});

/**
 * The night aimed at one end (the user, 18 Dec 2026, Q1 (a), Q2 (a); plan/night.ts). The forecast starts from the
 * allowances above (SCHEDULE) and learns tonight's real times from the journal, the latest weighing most; with the plan's
 * start (its «Final previst» the target), «Auto» steers the rest of the night towards it.
 */
export const NIGHT = Object.freeze({
  /** Landing gaps: a gap's weight halves every this many later landings (about one round)… */
  halfLifeSongs: 46,
  /** …and the allowances count as this many landings (about half a round). These barely matter (the 2025 backtest). */
  priorSongs: 25,
  /** Per-round times (a Line's stop, the Check, the Celebration, an intro, a Break, stops): a value's weight halves each
   * later round, and the allowance counts as one round. A one-off moves the forecast a little, a pattern a lot. */
  halfLifeRounds: 1,
  priorRounds: 1,
  /**
   * A landing gap over the slot the engine aimed it at, on average, with nobody touching anything: the phrase alignment
   * lands near the slot, on average a little later. Measured on whole simulated nights of 2026's repertoire (24 Dec,
   * tests/support/calibrate-schedule.ts, five seeds each): ×1.006 on nights Auto barely steers, ×1.020 an hour late, with
   * Auto at ×0.7 (a shorter slot, the same phrases). It was ×1.03 on the 77 test songs, in the engine of 18 Dec.
   * The plain nights' value: on a steered night the forecast learns the rest as the steer's smaller effect (slotFactor).
   */
  alignRatio: 1.006,
  /** A gap's ratio counts between these; beyond the top, the rest of it is a stop (a long Aguanta, Parlem or Pausa). */
  ratioLimits: [0.25, 3] as const,
  /** A per-round time counts up to this many times its allowance (a one-off beyond it is no pattern: a 10-minute Check
   * moves the later rounds' by 45 s at most, and less once a normal one follows). */
  roundTimeMaxFactor: 2,
  /** A round's stops count up to this much (a 10-minute Pausa is a one-off: the rounds after it allow 30 s for it). */
  stopsMaxSec: 60,
  /** A Break's overrun (or underrun) counts up to this much: one Break 15 minutes over moves the later ones by 90 s. */
  breakOverMaxSec: 180,
  /** «Auto» leaves the steering as it is while the steered end is within this of the target. */
  deadbandSec: 120,
  /** The Pace's factor changes by at most this much a landing (never noticeable). */
  steerStepPerSong: 0.03,
  /** A normal Break's countdown, steered: between these, in s (Q1 (a): 1–5 min instead of the planned length, 2 min this
   * year: D672). */
  breakLimitsSec: [60, 300] as const,
  /** The second gear (PACE.lateGear) also shortens a Throw's Break, down to this, in s: the 10-minute Descans. */
  throwMinSec: 360,
  /** The share of a normal round's songs in its early and mid Phases, the only ones the steer may stretch or squeeze
   * (PACE.timing's nudge). */
  steerableShare: 0.675,
  /** What the second gear takes off the rest of those songs, as the engine really lands them: well under PACE.lateGear's
   * 20%, as they land on phrases and many of them aren't in the late Phases. Measured on whole nights of 2026's repertoire
   * (25 Dec, three seeds: 16.8 s a song down to 15.9 s): about 2 minutes a night. */
  lateGearWins: 0.055,
  /** The activity log's `schedule.sampled`, besides each landing, scene change and Break: at most this often. */
  sampleEverySec: 60,
  /** Out of the states the show sends anyway, the phones' timetable is checked this often (s), and a state is sent when it
   * moved this much (s) from the one last sent: a long Break or Check reaches the phones while it goes on. */
  publicCheckSec: 30,
  publicMoveSec: 30,
});

/** How much longer the engine lands a round's slots than their nominal length (pace.ts gapsOf), for one kind of round. */
export interface GapRow {
  /** A repeat's slot (the Pace) in a normal or special round. */
  repeat: number;
  /** A first play's slot (the Pace × 18/14, D174, D672) in a normal or special round. */
  firstPlay: number;
  /** Any slot in a Desgraciat round: with cards, almost every landing probably takes a card out, so the completion's
   * stretch is the rule. */
  standing: number;
}

/**
 * How much longer the engine lands its songs than their nominal slots, so the Schedule counts the engine's own pace (Q40:
 * "The time predictions have to be accurate"): the phrase alignment (an automatic Next lands on a 4- or 8-bar boundary
 * near the slot, so the gap depends on the Pace), and with valid cards in play (`cards`; `none` without: no Phase, D335)
 * the late and final Phases' stretch (PACE.timing) and a probable completion's (PACE.completionStretch). By hand, for the
 * Pace picked (linear between the presets, the end ones beyond); in «Auto», at its default, with the Drift nudge acting
 * (its early stretching makes Auto's rounds a little longer than the same Pace by hand). Measured on the engine itself
 * (24 Dec 2026, with D672's first plays): whole simulated nights of the real plan, pools and printed cards (200 normal and
 * 150 especial in play, or none), six per value; every landing gap but the Line's over its nominal slot.
 * Recalibrate after any change to the Pace's timing or the phrase alignment: tests/support/calibrate-schedule.ts
 * (apps/show/README.md › Schedule), and @quina/protocol's LANDED_SONG_SEC with it.
 */
export const SCHEDULE_GAPS: {
  readonly byHand: readonly { readonly pace: number; readonly cards: GapRow; readonly none: GapRow }[];
  readonly auto: { readonly cards: GapRow; readonly none: GapRow };
} = Object.freeze({
  byHand: [
    { pace: 11, cards: { repeat: 1.213, firstPlay: 1.118, standing: 1.787 }, none: { repeat: 1.145, firstPlay: 1.081, standing: 1.155 } },
    { pace: 14, cards: { repeat: 1.097, firstPlay: 1.039, standing: 1.69 }, none: { repeat: 1.066, firstPlay: 0.946, standing: 1.07 } },
    { pace: 18, cards: { repeat: 1.039, firstPlay: 1.065, standing: 1.584 }, none: { repeat: 0.948, firstPlay: 0.986, standing: 0.932 } },
    { pace: 22, cards: { repeat: 1.083, firstPlay: 1.064, standing: 1.569 }, none: { repeat: 0.995, firstPlay: 1.009, standing: 0.997 } },
    { pace: 30, cards: { repeat: 1.055, firstPlay: 1.029, standing: 1.479 }, none: { repeat: 0.985, firstPlay: 0.977, standing: 0.974 } },
  ],
  auto: {
    cards: { repeat: 1.113, firstPlay: 1.074, standing: 1.673 },
    none: { repeat: 1.053, firstPlay: 0.947, standing: 1.056 },
  },
});

export const HOLD = Object.freeze({
  /** A Hold's duck glides over this long; how deep is the songsParlem slider (D139: its default is −14 dB). */
  duckSec: 0.5,
  releaseSec: 1,
  /**
   * The fail songs' level (the only Hold music since D366) at the fail slider's 100%: as loud as the songs. Each track's
   * trim (tools/prep/hold.py) brings its first half-minute as it plays to the songs' −14 LUFS, as a song's trim does its
   * hook, so 0 dB here is a song's level (tests/node-audio/levels.test.ts). It was −12 dB, under the presenters' voices;
   * the user, 5 Dec 2026: "the windoes error remix song is in too low volume, rise it. the other fail songs may also
   * need it".
   */
  holdMusicLevelDb: 0,
  holdMusicFadeInSec: 2,
  /** A song that can't loop (no beat grid) hands over to Hold music this long before its file ends, at the latest… */
  songEndMarginSec: 2.5,
  /** …and this long before its audio dies (Env.audibleEndSec: its trailing silence and the end of its fade left out),
   * so Hold music is up before the song is gone. */
  runOutLeadSec: 2,
  /** A song washing out into Hold music (a run-out, the Hold music button, Back, a failed Check): Hold music starts as soon
   * as its loop is ready and comes up over this long, while the song fades out under it over the handover's 3 s. */
  handoverInSec: 1.5,
  /** A Spin cancelled after its exit started (Aguanta, Parlem, Back): the outgoing song is re-cued this far ahead, on its
   * own clock. */
  recueLeadSec: 0.06,
  /** …with a crossfade this long from what its exit left. */
  recueFadeSec: 0.03,
  /** Back (D345): the previous song comes back from its hook as the undone one's rewind ends, fading in this long. */
  replayFadeSec: 0.3,
  /** Back: the undone song rewinds out for this long before Hold music comes in. */
  rewindSec: 1.1,
  /** A Spin closer than this to its landing can no longer be cancelled; Back or Hold act just after it. */
  cancelMinSec: 0.15,
});

/**
 * The Repeat (plan/repeat.ts, GLOSSARY): a song or track left playing plays to its real end, then starts again (Q7, the
 * user's (a) of 3 Dec), on a trimmed restart (Q8 (a)): each pass is cut once its ending gets quiet, and the next comes
 * in over `xfadeSec` into its first sound. Both are measured once per decoded buffer, against the song's best hook from
 * its pickup (`refSec` of it; a track with no hook: all of it). On the page's clips: Mamma Mia cut at 3:26.5, 4.6 s
 * before its fade ends; YMCA at 3:15.8, 2.2 s before its sound ends.
 */
export const REPEAT = Object.freeze({
  /** Each seam is re-cued this long before it comes. */
  aheadSec: 0.35,
  /** A song left playing arms its Repeat this long before its file ends. */
  lookSec: 40,
  /** The seam's crossfade (equal power): the pass fades out over its last 0.15 s up to the cut while the next fades in
   * over the song's first 0.15 s from its first sound. */
  xfadeSec: 0.15,
  refSec: 3,
  /** Where the ending gets quiet (the cut; also where a song's audio dies for the auto-advance, Env.audibleEndSec): from
   * the end back, the end of the last 0.25 s window whose RMS is within 12 dB of the reference's. */
  endWindowSec: 0.25,
  endDropDb: -12,
  /** Where the song starts (its first sound): from the start on, the first 10 ms window within 40 dB of the reference. */
  startWindowSec: 0.01,
  startDropDb: -40,
});

/**
 * The pulse of the song heard (`state.beat`, plan/beat.ts) that phones bob the marks to. Every new value goes out to
 * every phone, so the published one stays unless it changed materially. Measured on the test and 2026 repertoires
 * (data/out): about one drift re-anchor a minute per song (median; 1.5 on average), and 92% of bars within 30 ms of the
 * published grid.
 */
export const BEAT = Object.freeze({
  /** The local tempo: the median of this many bars from the anchor on. */
  tempoBars: 8,
  /** Two values are the same grid within this share of bpm… */
  bpmTolerance: 0.002,
  /** …and with one's downbeat this close to one of the other's (ms, modulo a bar). A song's own downbeats drifting
   * further from the published grid re-anchor it. */
  driftMs: 30,
  /** The same deck re-anchors at most this often (a song whose tempo wanders). */
  minReanchorSec: 4,
});

export const STEMS = Object.freeze({
  /** A stem Teases a hook only if its last bars before the hook are at least this loud (bar RMS, dBFS). */
  teaseMinBarDb: -26,
  teaseBarsChecked: 2,
  /** Stems kept per hook: this long before the hook downbeat, and after it (two bars of its groove, to loop: grooveBed). */
  leadSec: 14,
  tailSec: 6,
  /** P1 stem lanes of the playing song (A): decoded from just before its landed hook to this long after it
   * (the stored window ends at hook + 48 s), and used only this far inside what is decoded. */
  laneLeadSec: 1,
  laneTailSec: 48,
  laneMarginSec: 0.5,
});

/** The outgoing song finishes its sentence (plan/lines.ts). Costs are in the landing search's units (PLANNER.phraseCost). */
export const LINES = Object.freeze({
  /** A sentence with less than this left is over, and one that only just started may go with its first word. */
  overSec: 0.2,
  pickupSec: 0.15,
  /** A's voice alone may finish a sentence this long after its song leaves. */
  finishSec: 2.4,
  /** But never over B's landing: it's over this long before. */
  beforeLandingSec: 0.05,
  finishCost: 0.4,
  /** Cut for good: dearer than another phrase's end, not than landing in the middle of a phrase. */
  cutCost: 2.2,
  /** How many other types are tried when the drawn one cuts the sentence. */
  otherTypes: 5,
  /** The voice is on its own from this long before the move takes it, and its last word rings this long. */
  takeOverSec: 0.35,
  ringSec: 0.25,
  ringSend: 0.35,
});

/** B's lead-in (plan/entrance.ts): how it rises before its hook, and the beat carried through A's gap. */
export const ENTRANCE = Object.freeze({
  /** A shorter lead-in is a cut on the hook. */
  minSec: 0.12,
  /** At most this share of the Pace's longest Spin: A needs the rest to leave. */
  mostOfSpin: 0.6,
  /** After a stop (a brake, a spinback, a tape rush) the song has to come back fast: at most this many of its beats. */
  afterStopBeats: 2,
  /** B may rise over A's beat while the two drift apart less than this over the lead-in, or it's this short. */
  maxDriftBeats: 0.2,
  shortBeats: 1.5,
  /** Else A leaves after this much of the lead-in, and B plays the rest alone. */
  overlapBeats: 1,
  /** B's level: reached over the first `riseShare` of the lead-in (at most `riseMaxSec`), then climbing to `topLevel`. */
  overLevel: 0.55,
  handoffLevel: 0.8,
  topLevel: 0.85,
  riseShare: 0.5,
  riseMaxSec: 1.2,
  /** Its lows wait for the hook: a light high-pass with its drums and bass held back, a strong one without stems. */
  hpfHz: 120,
  hpfNoStemsHz: 420,
  /** A's drums alone through the gap: how loud, the shortest gap worth it, and how loud they must be there (bar RMS). */
  carry: Object.freeze({ level: 0.8, minSec: 0.08, minDrumsDb: -34 }),
  /** The hook's groove looping under a build: its level from the first bar to the last. */
  groove: Object.freeze({ from: 0.5, to: 0.85, fadeMs: 4, hpfHz: 90 }),
  /** With no drums near the hook, a plain kick and clap keep the build's beat. */
  plain: Object.freeze({ kick: 0.4, clap: 0.28 }),
  /** A hard cut of A leaves this much of its last beat ringing in the reverb over B's first beats. */
  tail: Object.freeze({ send: 0.3, outBeats: 2 }),
});

/** Suspense: a transition the presenters hold open (plan/suspense.ts). */
export const SUSPENSE = Object.freeze({
  /** A cancelled Suspense (D144, D145): its build backs out and fades over this long, the song coming back up. */
  backOutSec: 1.2,
  /** It releases by itself after this long (it is never started automatically). */
  autoReleaseSec: 30,
  /** The loop reaches full intensity after this long. */
  rampSec: 24,
  /** Each bar of the loop is scheduled this long before it starts, so a release lands on the next bar or the one after. */
  scheduleAheadSec: 0.35,
  /** The final bar starts at least this long after the release (to schedule it and B). */
  minReleaseLeadSec: 0.25,
  /** The drum spins (`coastSpinUpSec`, at least a lap) to a random card, unrelated to the target, then wanders
   * back and forth around it: swings of `wanderCards` cards, `wanderBars` bars long. */
  coastSpinUpSec: 3,
  wanderCards: [3, 1.5] as const,
  wanderBars: [4, 11] as const,
  /** Exit moves for the outgoing song: as the Suspense starts (when A can't play on under it), or in its final bar. */
  exits: ['echo', 'wash', 'brake', 'spinback'] as const,
  /** A plays on under the build (Q9: no phrase loop), its phrases of this many bars counted from the hook it landed on:
   * a tease comes in each phrase's second bar, and the release lands the next song on a phrase's end. */
  phraseBars: 4,
  /** Over A, A's high-pass climbs to this and its level dips by this as the build reaches full intensity. */
  aHpfTopHz: 350,
  aDipDb: -3,
  /** The drum hovers over this many pending songs (the real next one among them), and each is teased in turn
   * over A: its hook, low-passed, at this level (on its hook's loudness trim). */
  hoverSongs: 3,
  teaseLpfHz: 1100,
  teaseGainDb: -9,
});

/**
 * The Trio (GLOSSARY; plan/trio.ts, D683): a Suspense whose window jumps between three songs. The lab's numbers, as the
 * user heard them (25 Dec 2026).
 */
export const TRIO = Object.freeze({
  /** The two songs beside the next one are drawn among those this close to its tempo; else the nearest, up to `farTempo`. */
  nearTempo: 0.08,
  farTempo: 0.15,
  /** A song whose half bars at its hook differ by more than this can't be cut on its beat. */
  steady: 0.08,
  /** The song playing stops on its first beat this long after the press, and rings on: an echo of half its beat. The last
   * record of the race rings on the same way. */
  stopAfterSec: 0.12,
  ring: { feedback: 0.45, level: 0.8, send: 0.7, beats: 3 } as const,
  /** A first look at a song lasts as many beats (a power of two) as fit in this. */
  lookSec: 3,
  /** The clock against the landing song's tempo: where it starts, what every lap adds, and where the race ends, the laps
   * stopping `raceRoom` short of it. */
  start: 0.96,
  perLap: 0.015,
  top: 1.1,
  raceRoom: 0.03,
  /** The race's looks in beats, and a slower song's (its beat longer than `slowBeatSec`). Never under a beat: shorter ones
   * are syllables, and sound chopped. */
  race: [2, 2, 2, 2, 2, 1, 1] as const,
  slowRace: [2, 2, 2, 1, 1] as const,
  slowBeatSec: 0.42,
  /** A record gives way to the next over this share of its look, up to so many beats: half of it before the beat the window
   * arrives on, half after. The first one comes in over the song that stops, until `firstBeats` after its beat. */
  over: { share: 0.5, beats: 2 } as const,
  firstBeats: 0.5,
  /** A singer's way in is heard whole: its record comes in this long before it. */
  wayInFadeSec: 0.1,
  /** No record plays for about this long (whole beats, at least one) before the landing: only the landing song's drums,
   * under the last record's ring. */
  breathSec: 0.75,
  /** At least this much of it before the song's singer, when they come in before the hook. */
  breathAloneSec: 0.3,
  /** Those drums against its level. `own`: the ones before its hook; `lent`: a bar of its groove instead, soft, as a beat
   * that goes on takes the surprise away. */
  breathFloor: { own: 1.3, lent: 0.32 } as const,
  /** The ring's level as the song lands, which cuts it. */
  breathRing: 0.4,
  /** Its own drums before its hook are used when no beat of them is this much quieter than its groove's bar (dB). */
  breathDrumsDb: -12,
  /** A cut's fade, and the last record's into the breath. */
  cutSec: 0.004,
  lastCutSec: 0.07,
  /** A song is brought as loud as the middle one of the three, by this at most (dB). */
  evenDb: [-6, 4] as const,
  /** A look of a beat or less starts on a word sung within this of the beat (in beats), this long before it. */
  wordBeats: 0.45,
  wordLeadSec: 0.02,
  /** The floor's level against the landing song's: while they hold, and at the end of the race. */
  floor: [1.2, 1.6] as const,
  /** Over the race the records' high-pass climbs. */
  raceHpfHz: [30, 240] as const,
  /** The peg the window clicks on. */
  pegDb: -8,
  /** The song lands this much louder for `landBeats` beats, and settles over as many. */
  landDb: 2.5,
  landBeats: 8,
  /** What is decoded of a song that won't land, round its hook. */
  leadSec: 2,
  tailSec: 5,
  /** A singer's way in is heard only when it is no quieter than this against the bar after it, and at most this many
   * beats long. */
  pickupFloorDb: -8,
  pickupBeats: 1.3,
});

/**
 * A Decoy (GLOSSARY): during a Suspense, a tease of one of the pending songs the drum hovers over, cut off by a tape
 * stop (plan/suspense.ts suspenseTease; its level and low-pass are SUSPENSE.teaseGainDb and teaseLpfHz). The old
 * transition-level Decoys experiment was retired on 2026-11-25: Suspense's teases are the user's version of it.
 */
export const DECOYS = Object.freeze({
  /** A tease plays at least `minSec` and at most `maxSec` before its tape stop. */
  minSec: 0.7,
  maxSec: 2.4,
  /** The tape stop that cuts it off, and the sound on the cut. */
  cutSec: 0.45,
  cutSfx: 'thunk',
});

/** Signatures: short, iconic, approved pieces of a song (tools/prep/signatures.py, approved on the audition page). */
export const SIGNATURES = Object.freeze({
  /** A Signature is resampled to the grid it plays on (A's over S1 and S3, B's hook over S2) only within this
   * (a slight pitch shift); further off, it does not play. */
  maxRateShift: 0.04,
  /** At least this share of a Signature must play (its head may be cut where it cannot start yet). */
  minFit: 0.5,
  fadeSec: 0.012,
});

export const LAYERING = Object.freeze({
  /** Pitch-preserving stretch limits: ±15% (it was ±8% until 2026-12-23: 28% of 2026's pairs, now 49%, for the two types
   * that sound best); its bass and its voice also layer only within ±8%. */
  maxStretch: 0.15,
  tightStretch: 0.08,
  /** Bars rendered before the hook (and after it), by tools/prep/stretch.py through the relay. */
  renderBars: 8,
  renderAfterBars: 1,
  /** Bars of the blend under A: at least this many, else the planner uses another recipe. */
  minBars: 2,
  /** Keys must be compatible with at least this detection confidence to layer B's bass over A. */
  minKeyConfidence: 0.7,
  /** Crossfade from the stretched layer into B's own mix on the pickup. */
  handoverSec: 0.008,
});

/** A value per Phase. */
type ByPhase<T> = Readonly<Record<PhaseName, T>>;

/**
 * The DJ techniques of docs/dj-techniques.md (D1–D16, D19) and the variants of the older recipes: what varies at
 * random, and what scales with the Phase. Levels are linear gains unless named `Db`; lengths in beats or bars
 * of the deck named. The shapes of the moves are in plan/moves.ts, plan/bridges.ts and plan/landing.ts.
 */
export const MOVES = Object.freeze({
  /** D1 Trans gate and pump: A chopped on its own grid over its last bars. */
  gate: Object.freeze({
    /** Its length in A's bars (one is drawn, away from the last builds' lengths); two bars play the long ladder. */
    bars: { early: [1, 1, 2], mid: [1, 2], late: [2, 2, 1], final: [2] } as ByPhase<readonly number[]>,
    /** The gate's closed level (a partial gate keeps the groove early); null closes it to silence. */
    closedDb: { early: -15, mid: -24, late: null, final: null } as ByPhase<number | null>,
    /** Only the pump is drawn: the chop, even partial, was heard as «the music breaking up» in every blind listening
     * (2026-12-23). A test may still force it. */
    modes: { gate: 0, pump: 1, gatePump: 0 },
    duty: [0.5, 0.6] as const,
    /** Chance of the 3-3-2 pattern in the 1/16 stage instead of straight steps. */
    tresillo: 0.2,
    edgeSec: 0.002,
    /** Open steps get a little lift against the perceived level dip. */
    openLiftDb: 1,
    /** A's high-pass reaches at least this before the 1/16 stage (AM sidebands buzz in the lows). */
    fastStageHpfHz: 250,
    hpfToHz: [300, 500, 800] as const,
    riserDb: { early: -12, mid: -10, late: -8, final: -6 } as ByPhase<number>,
    pumpDb: [-6, -14] as const,
    pumpRecoverBeats: 0.7,
    kicks: [0.35, 0.55] as const,
    /** Bars whose drums are this far under the song's median are sparse: the gate would sound like dropouts. */
    sparseDrumsDb: -9,
    finalBusHpfHz: 300,
  }),
  /** D3 Spiral echo-out: A's last beat caught in an echo whose delay shrinks, so the repeats climb. */
  /** D20 Count-in: its length in A's bars, A's low-pass at the end, the claps' level and the chance of stomps. */
  count: Object.freeze({
    bars: { early: [1], mid: [1, 1, 2], late: [1, 2], final: [2] } as ByPhase<readonly number[]>,
    lpfHz: 450,
    level: 0.45,
    stomp: 0.35,
  }),
  spiral: Object.freeze({
    /** Its length in A's bars (one is drawn, away from the last builds' lengths). */
    bars: { early: [1, 1, 2], mid: [1, 2], late: [2, 2, 1], final: [2] } as ByPhase<readonly number[]>,
    delayBeats: [0.5, 0.75, 1] as const,
    endBeats: [1 / 16, 1 / 12] as const,
    feedbackFrom: 0.55,
    feedbackTo: { early: 0.7, mid: 0.75, late: 0.8, final: 0.85 } as ByPhase<number>,
    send: 0.8,
    hpfFromHz: 300,
    hpfToHz: [1500, 2500] as const,
    /** "Spiral down" (only as an R7 exit, a bridge follows): the delay grows and the repeats fall. */
    downChance: 0.25,
    downBeats: [0.25, 1] as const,
  }),
  /** R10 Power-down: at most once in a final stretch (final covers the last 1–3 songs of a climb). */
  powerDown: Object.freeze({ cooldown: 3 }),
  /** The riser under an S1 or S3 move that does not pick its own: a tone riser (noise and a climbing saw) this often,
   * else the noise alone; the risers of the last transitions are turned down (VARIETY.riser). */
  riser: Object.freeze({ tone: 0.35 }),
  /** D2 Stop-time hits: A only on chosen beats, silence between, the crowd fills the gap. */
  hits: Object.freeze({
    holdBeats: [0.2, 0.3] as const,
    openSec: 0.003,
    closeSec: 0.03,
    kick: 0.55,
    thunkDb: -12,
    ringSend: 0.4,
    /** The silence before the pickup, in B's beats, whatever the Phase's gap. */
    minGapBeats: { early: 0.5, mid: 0.5, late: 1, final: 1 } as ByPhase<number>,
    lateRiserChance: 0.3,
    impactBoost: 0.1,
    /** The room's claps between the hits. */
    claps: 0.42,
    /** Never within this many previous transitions (at most one in six). */
    cooldown: 5,
  }),
  /** D8 Stem peel: A taken apart stem by stem, its voice thrown into the echo. */
  peel: Object.freeze({
    bars: { early: [1, 1, 2], mid: [2, 2, 1], late: [2], final: [2, 3, 4] } as ByPhase<readonly number[]>,
    orders: { acapella: 0.5, beat: 0.25, drumsVoice: 0.25 },
    /** Chance a removal slides over a beat instead of cutting on the one. */
    slide: 0.5,
    cutSec: 0.01,
    /** A stem is never exposed alone longer than this many A bars. */
    maxExposedBars: { early: 1, mid: 1, late: 2, final: 2 } as ByPhase<number>,
    reverbSend: [0.15, 0.35] as const,
    hpfHz: 120,
    throwDelayBeats: [0.5, 0.75] as const,
    throwFeedback: 0.5,
  }),
  /** D10 Drum swap: A's drums out, B's stretched drums in, under A's voice. */
  swap: Object.freeze({
    bars: { early: [1, 1, 2], mid: [2, 2, 1], late: [2, 3, 4], final: [2, 3, 4] } as ByPhase<readonly number[]>,
    juggle: 0.3,
    drums: 0.9,
    bass: 0.85,
    /** During the swap, B's kick against A's bassline: A's bass a little down, or A high-passed. */
    aBassDown: -0.29,
    aHpfHz: 80,
    exits: { echo: 0.4, wash: 0.3, throw: 0.3 },
  }),
  /** D9 Ghost Tease: B's voice only through the reverb, behind A's last bars (S1). */
  ghost: Object.freeze({
    chance: { early: 0, mid: 0.4, late: 0.5, final: 0.5 } as ByPhase<number>,
    bars: { early: 0, mid: 1, late: 1.5, final: 2 } as ByPhase<number>,
    send: { early: 0, mid: 0.4, late: 0.5, final: 0.55 } as ByPhase<number>,
    hpfFromHz: 400,
    hpfToHz: [700, 1200] as const,
    /** Keys incompatible or unknown: air more than pitch. */
    airHpfHz: 1500,
    airSend: 0.3,
    /** Keys compatible: "the ghost becomes a voice", B's dry vocals at this level in the ghost's last beat. */
    voiceChance: 0.3,
    voiceDb: -18,
  }),
  /** D11 Vocal-chop stutter build: B's first syllable chopped faster and faster on B's grid (S2). */
  chop: Object.freeze({
    bars: { early: 1, mid: 1, late: 2, final: 2 } as ByPhase<number>,
    grainBeats: [0.25, 0.125] as const,
    rateTo: { early: 1, mid: 1.06, late: 1.12, final: 1.19 } as ByPhase<number>,
    gainDb: { early: -1, mid: 0, late: 1, final: 2 } as ByPhase<number>,
    octaveChance: 0.3,
    octaveDb: -10,
    fadeMs: 3,
    hpfHz: 150,
    /** The grain starts on the syllable's onset, searched this far after the source point, past at most
     * `consonantSec` of noise-like consonant. */
    onsetSearchSec: 0.25,
    consonantSec: 0.03,
    minGapBeats: { early: 0.5, mid: 0.5, late: 1, final: 1 } as ByPhase<number>,
    /** The build under the chops: the snare roll's velocity scale (about −6 dB). */
    rollScale: 0.65,
    /** B sings at its hook when its vocals bar is at least this loud (stems bars, dB). */
    minVocalsDb: -30,
  }),
  /** D12 Pre-verb swell (P3): B's own first beat, reversed through a reverb, inhaled into the landing. */
  preverb: Object.freeze({
    lengthBars: { early: 0.5, mid: 0.75, late: 1, final: 1 } as ByPhase<number>,
    gainDb: { early: -12, mid: -10, late: -8, final: -7 } as ByPhase<number>,
    breathSec: [0.03, 0.06] as const,
    hpfHz: 200,
    /** The render: B's mix from its pickup for one beat, RT60 = this × B's bar, faded in. */
    rt60Bars: 1.25,
    fadeInSec: 0.02,
    minSec: 0.25,
    /** With a gap under this many B beats the swell overlaps A: A must be cut low, or the keys agree. */
    clearGapBeats: 0.5,
    /** Rendered from B's vocals instead of its mix (when B sings at its hook and the render is ready). */
    vocalsChance: 0.5,
  }),
  /** The landing layer, rotated: the reverse cymbal, a dry landing, D12's pre-verb (when rendered) or D14's tape start. */
  landing: Object.freeze({
    // Early lands dry most of the time (no reverse cymbal), the cymbal grows with the Phase.
    weights: {
      early: { cymbal: 0.1, dry: 0.45, preverb: 0.4, tape: 0, open: 0.3 },
      mid: { cymbal: 0.3, dry: 0.3, preverb: 0.5, tape: 0.15, open: 0.25 },
      late: { cymbal: 0.5, dry: 0.1, preverb: 0.5, tape: 0.25, open: 0.15 },
      final: { cymbal: 0.5, dry: 0, preverb: 0.5, tape: 0.25, open: 0.1 },
    } as ByPhase<Readonly<Record<'cymbal' | 'dry' | 'preverb' | 'tape' | 'open', number>>>,
    /** The open landing: B's low-pass starts here and opens over its pickup and this much of its first beat. */
    openFromHz: 500,
    openBeats: 0.25,
    /** What hits on the landing: nothing (many landings, most early), the sub drop alone, or with samples. */
    impactKinds: {
      early: { none: 0.65, sub: 0.25, samples: 0.1 },
      mid: { none: 0.4, sub: 0.3, samples: 0.3 },
      late: { none: 0.15, sub: 0.25, samples: 0.6 },
      final: { none: 0, sub: 0.15, samples: 0.85 },
    } as ByPhase<Readonly<Record<'none' | 'sub' | 'samples', number>>>,
    /** Sample layers on the impact, one set drawn per landing ([name, gain dB]). The orchestra hit is rare: late
     * and final only, never within its cooldown. */
    impacts: {
      early: [[['boom', -14]], [['boom', -16]]],
      mid: [[['boom', -9]], [['boom', -11]], [['horn', -16]]],
      late: [[['orchestra-hit', -6], ['boom', -8]], [['boom', -6]], [['boom', -8]], [['horn', -12]]],
      final: [[['orchestra-hit', -3], ['boom', -5]], [['orchestra-hit', -3]], [['boom', -4]]],
    } as ByPhase<ReadonlyArray<ReadonlyArray<readonly [string, number]>>>,
    /** Transitions after an orchestra hit before the next may come (this round's). */
    orchestraCooldown: { early: 1000, mid: 1000, late: 6, final: 3 } as ByPhase<number>,
    /** The samples sit this far before T (their attack). */
    sampleLeadSec: [0.02, 0.04] as const,
    dryImpactScale: 0.8,
  }),
  /** R7's bridge patterns, independent of its exit (D4 half-time, D13 clap-along, a kick roll). */
  bridges: Object.freeze({
    weights: {
      early: { roll: 1, clap: 0.6, kickroll: 0.4, halftime: 0 },
      mid: { roll: 1, halftime: 0.5, clap: 0.4, kickroll: 0.4 },
      late: { roll: 1, halftime: 0.7, kickroll: 0.4, clap: 0 },
      final: { roll: 1, halftime: 0.6, kickroll: 0, clap: 0 },
    } as ByPhase<Readonly<Record<'roll' | 'halftime' | 'kickroll' | 'clap', number>>>,
    /** Classic roll variety: start at 1/8 sometimes, triplets in the last beat, a tone riser. */
    eighthStart: 0.3,
    tripletEnd: 0.3,
    toneRiser: 0.4,
    kicks: 0.6,
    claps: 0.5,
  }),
  /** D14 Tape start (P5): B powers up from a growl to full speed exactly at its pickup, in the gap. */
  tape: Object.freeze({
    durSec: [0.35, 0.45, 0.6] as const,
    fromRate: 0.25,
    fromDb: -12,
    lpfFromHz: 800,
    /** At least this much of it must fit in the gap (it is shortened to the gap). */
    minSec: 0.3,
    /** Its weight after a stop (R5, R10, D2, D15): "stop → silence → power-up" is a complete gag. */
    afterStop: 2.5,
    /** Its first milliseconds fade in from silence. */
    fadeInSec: 0.005,
  }),
  /** D5 Riff bed: B's approved riff Signature looped on B's grid under R7's bridge (a Tease). */
  riff: Object.freeze({
    chance: { early: 0, mid: 0.3, late: 0.5, final: 0.6 } as ByPhase<number>,
    gainDb: { early: -8, mid: -8, late: -7, final: -6 } as ByPhase<number>,
    variants: { dry: 0.4, throw: 0.35, gate: 0.25 },
    /** The build plays on top with its snare roll about 15 velocity quieter, so the riff speaks. */
    rollScale: 0.88,
    seamFadeSec: 0.005,
    endFadeSec: 0.01,
    /** At least this many of B's bars from the bridge's start to the gap (a two-bar bridge less its pickup and gap). */
    minBars: 1.25,
    throwSend: 0.5,
    throwDelayBeats: [0.5, 0.75] as const,
    throwFeedback: 0.5,
    /** The gate variant: the last bar chopped in eighths of a beat, open half of each. */
    gateStepBeats: 0.125,
    gateDuty: 0.5,
  }),
  /** D6 Fake drop: the build peaks, a beat of silence, a bar of something else, a short re-build, the real landing. */
  fake: Object.freeze({
    kinds: { drums: 0.65, comedy: 0.1, kicks: 0.25 },
    comedy: ['spongebob-boowomp', 'duck-quack', 'anime-wow'] as const,
    comedyDb: -8,
    kick: 0.55,
    impact: 0.5,
    rebuildHpfHz: 500,
    /** The bridge must hold the first build, the fake bar and the re-build. */
    minBridgeBars: 3,
    /** Never within this many transitions: about once per climb to a win. */
    cooldown: 8,
    impactBoost: 0.1,
  }),
  /** D7 Pitch-up rush: A becomes the riser, its tape speed (pitch and tempo) climbing, then a breath and the hook. */
  rush: Object.freeze({
    bars: { early: [1], mid: [1], late: [1, 2], final: [1] } as ByPhase<readonly number[]>,
    semitones: { early: 3, mid: 3, late: 4, final: 4 } as ByPhase<number>,
    maxSemitones: 5,
    hpfToHz: [400, 700] as const,
    liftDb: 1,
    cutSec: 0.03,
    /** A runs ahead of its grid: at least this much silence before the pickup. */
    minGapBeats: { early: 0.5, mid: 0.5, late: 0.5, final: 0.5 } as ByPhase<number>,
    /** Late: a D1 gate on top, synced to A's climbing tempo. */
    gateChance: { early: 0, mid: 0, late: 0, final: 0 } as ByPhase<number>,
    /** A's voice this far above its median level in those bars: a semitone less (no chipmunks). */
    loudVocalsDb: 3,
    riserDb: { early: -12, mid: -10, late: -8, final: -6 } as ByPhase<number>,
  }),
  /** D15 Instrumental braker: A's band brakes to a halt while its singer carries on dry, then the voice is thrown. */
  braker: Object.freeze({
    /** The brake's length, in A's bars. */
    brakeBars: [0.75, 1] as const,
    /** A's voice must be singing in its last bars (stems bars, dB); unknown counts as singing. */
    minVocalsDb: -28,
    lpfToHz: 500,
    rateTo: 0.02,
    /** The dry voice goes into the echo this many of A's beats before the gap. */
    throwBeats: 0.5,
    throwDelayBeats: [0.5, 0.75] as const,
    throwFeedback: 0.5,
    riserDb: { early: -14, mid: -12, late: -10, final: -8 } as ByPhase<number>,
  }),
  /** D16 Acapella-in mashup: A's singer out, B's voice (stretched to A's tempo) sings over A's band. */
  acapella: Object.freeze({
    bars: { early: [1], mid: [1], late: [1, 2], final: [2] } as ByPhase<readonly number[]>,
    vocals: 1,
    hpfHz: 150,
    /** A makes room: a little down and high-passed (there is no mid EQ). */
    aDownDb: -3,
    aHpfHz: 120,
    exits: { echo: 0.6, wash: 0.4 },
    /** B sings in the bars before its hook (stems bars, dB). */
    minVocalsDb: -26,
  }),
  /** D19 Scratch-in (P7): B's first syllable scratched back and forth on B's grid, released into the hook. */
  scratch: Object.freeze({
    /** Beats of scratching before the pickup (S2). */
    beats: { early: 1, mid: 1, late: 2, final: 2 } as ByPhase<number>,
    styles: { baby: 0.45, chirp: 0.3, forward: 0.25 },
    /** How far the hand moves the record each stroke, in B's beats of the source. */
    grainBeats: [0.2, 0.25, 0.3] as const,
    gainDb: { early: -2, mid: -1, late: 0, final: 1 } as ByPhase<number>,
    hpfHz: 150,
    /** Needle noise at the record's normal speed. */
    needleDb: -42,
    /** The crossfader's edges. */
    edgeSec: 0.003,
    /** The release ends this long before the pickup. */
    breathSec: 0.03,
    minGapBeats: { early: 0.5, mid: 0.5, late: 1, final: 1 } as ByPhase<number>,
    /** The build under the scratch: the snare roll's velocity scale. */
    rollScale: 0.7,
  }),
  /** A layer in an S1 gap of at least a beat: D11's one-beat chop or D19's one-beat scratch (they live in the gap). */
  gapLayer: Object.freeze({
    chance: { early: 0, mid: 0.3, late: 0.45, final: 0.45 } as ByPhase<number>,
    kinds: { chop: 0.6, scratch: 0.4 },
    minGapBeats: 1,
  }),
  /** Variants of the older recipes (docs/dj-techniques.md › weakest recipes). */
  variants: Object.freeze({
    R1: {
      kinds: { hpf: 0.5, lpf: 0.3, stab: 0.2 },
      /** The filter's sweep, in A's bars: quick early, longer later. */
      bars: { early: [0.5, 1], mid: [0.5, 1, 2], late: [1, 2], final: [1, 2] } as ByPhase<readonly number[]>,
    },
    R2: { delayBeats: [0.5, 0.5, 0.75, 1] as const, freeze: 0.2, vocalThrow: 0.35, freezeFeedback: 0.92 },
    R4: { lastBeat: 0.35, triplet: 0.3, pitchUp: { early: 0, mid: 0.3, late: 0.4, final: 0.4 } as ByPhase<number>, pitchTo: 1.12 },
    R5: { brakeSec: [0.6, 0.8, 1.0] as const, spinRate: [2.5, 3, 3.5] as const, spinSec: [0.8, 1.0, 1.2] as const },
  }),
});

/**
 * Vocals across a transition (the user's first listen). A song whose singer comes in suddenly at its hook (silent
 * in the bars before, singing on the downbeat) gets a fast, clean move straight into the voice, often with its
 * Signature teased just before. When A is singing as it leaves and B sings at its hook, the landing answers A's
 * line with B's on the downbeat (call and response): the moves that keep A's voice to the end are favoured, and so
 * are landings right after a sung bar of A. Levels are the stems' bar RMS (dBFS).
 */
export const VOCALS = Object.freeze({
  onDb: -26,
  offDb: -36,
  /** Recipe weight factors for a sudden vocal entry: a cut on the one, a short echo or strip-down; builds rare. */
  entryWeights: Object.freeze({ R1: 2.5, R2: 1.8, D8: 1.3, D3: 1.2, R7: 0.4, R4: 0.6, R5: 0.6, R6: 0.5, D1: 0.7 }) as Readonly<Record<string, number>>,
  /** The silence before a sudden vocal entry, in B's beats (none or half a beat: straight into the voice). */
  entryGapBeats: [0, 0, 0.5] as const,
  /** The Signature's chance is multiplied by this before a sudden vocal entry (capped at 1). */
  entrySignature: 1.6,
  /** Recipe weight factors for call and response: moves that keep A's voice until it leaves, mildly (most pop
   * transitions qualify, so a strong factor would flatten the rotation). */
  callWeights: Object.freeze({ R1: 1.15, R2: 1.25, D8: 1.25, D15: 1.25 }) as Readonly<Record<string, number>>,
  /** Within a search pass, a landing right after a sung bar of A costs this much less. */
  callCost: 0.6,
});

export const PLANNER = Object.freeze({
  lookaheadSec: 0.08,
  declickSec: 0.004,
  /** A's exit move starts after the spin-start duck. */
  afterDuckSec: 0.45,
  phraseCost: Object.freeze({ phrase8: 0, phrase4: 1.0, bar: 2.5 }),
  /** An S2 build after A's completed phrase (rather than in place of its last bars) costs this much more. */
  phraseAtExitCost: 0.5,
  driftCostPerSec: 1.0,
  /** Hook-based LUFS trim is clamped to this range (dB). */
  trimLimitsDb: [-12, 6] as const,
  /** songs.json `volume` was the old player's manual loudness fix; it double-compensates LUFS. */
  useLegacyVolume: false,
});

/**
 * The round's hooks (plan/round-hooks.ts, D689). The costs were set on whole simulated nights, whose results the user
 * chose from: about 150 reserves land in a night, and 3 of 10 times a song comes back the room hears a moment again.
 */
export const HOOK_PLAN = Object.freeze({
  /** At least this much of the song left to hear after a hook: the longest slot a returning song gets (17.5 s), with its
   * exit. Less, and the automatic Next comes early. */
  minTailSec: 20,
  /** An anthem: the room knows it at once, at full energy. A breather is no louder than `breatherEnergy`; a twist, the rest. */
  anthem: Object.freeze({ known: 8, energy: 4 }),
  breatherEnergy: 2,
  /** A hook nobody listened to. */
  unheard: Object.freeze({
    best: Object.freeze({ energy: 5, known: 9 }), alternate: Object.freeze({ energy: 4, known: 8 }), reserve: Object.freeze({ energy: 3, known: 6 }),
  }),
  /** The energy to be at: `from` just after the start or a win, `to` by the next win, a little `early`; and what each step away costs. */
  climb: Object.freeze({ from: 3.2, to: 5, early: 1.15, cost: 1.3 }),
  cost: Object.freeze({
    /** Heard tonight: that hook, or that moment; more the more recent. */
    sameHook: 30, recentHook: 10, sameMoment: 22, recentMoment: 8,
    /** The same kind as the song's last one tonight. */
    likeItsLast: 3,
    /** Each point short of known by everyone. */
    unknown: 0.9,
    /** A breather: worth it now and then, but the ear likes its landings least (6 of 10, a full hook's 7). */
    breather: 5,
    /** Next to a song landing on the same kind. */
    twoChoruses: 3, twoAlike: 4,
    /** More than hearing a moment again: never, while either song has another way. */
    twoBreathers: 200,
  }),
});

/** Rounds whose songs always land on their best hook, in every Phase (the user, D669). */
export const BEST_HOOK_ROUNDS: readonly RoundKind[] = Object.freeze(['desgraciat', 'special']);

/**
 * The quick starts (plan/starts.ts): mid-round with no song leaving, after a failed Check above all. The user: "the
 * transition doesnt need to be 9s long, we can save a bit of time on there".
 */
export const STARTS = Object.freeze({
  /** The Spin, whatever the Pace: the landing comes this long after the press (and the planner's lookahead). Never under 3 s:
   * the drum has a lap to make, and shorter than that it stops dead instead of slowing down. */
  minSec: 3,
  maxSec: 5,
  /** What each aims for. */
  grooveSec: 4.5,
  voiceSec: 4.2,
  /** The groove's roll: under it, and never so fast that it buzzes (a build this short gives every stage half the time). */
  grooveRoll: Object.freeze({ rollScale: 0.8, finest: 0.25 }),
  /** The tape stop before the voice alone: this long, longer before a short line (the Spin's 3 s), shorter before a long one. */
  voiceStopSec: Object.freeze({ usual: 0.95, least: 0.5, most: 1.35 }),
  voiceMaxSec: 5.5,
  /** A start of whole bars wins over one with half a bar unless the half bar lands this much nearer the target. */
  halfBarCost: 0.45,
  /** With nothing playing it starts at once. */
  atOnceSec: 0.06,
  /** A singer loud enough to be alone (the voice's loud part, dBFS), and its breaths (audio/breaths.ts): this far under the voice for this long (less, where a sentence starts); a longer quiet than `holeSec` is a hole,
   * and a breath this near a sentence's start is worth `sentenceSec` of length. */
  breaths: Object.freeze({ loudDb: -18.5, quietDb: -22, sentenceDb: -17, minSec: 0.06, holeSec: 0.4, nearSec: 0.3 }),
  sentenceSec: 3,
  /** The song's own bars before its hook: a little under it. */
  run: 0.8,
  /** The voice's level, and the hall it is alone in (linear). */
  voice: 1.15,
  voiceRoom: 0.5,
  /** The drum's ticks step back under both: at their level their whirr rattled over the voice's first words and the groove. */
  tickLevel: 0.15,
});

/**
 * Rotation memory (plan/variety.ts): a listener hears the whole night, so every choice a transition draws remembers
 * what the last transitions of the round did. An option used k transitions ago weighs `[k − 1]` times as much, once
 * for every time it was used; nothing is forbidden here (the hard rules stay in chooseRecipe). Measured by
 * tests/variety.test.ts over whole simulated nights.
 */
export const VARIETY = Object.freeze({
  /** How many transitions back the planner remembers (the round's; a new round starts afresh). */
  memory: 4,
  /** The recipe itself, and its family (the spiral counts as an echo). */
  recipe: [0.2, 0.5, 0.8] as const,
  family: [0.55, 0.8, 0.9] as const,
  /** A quick start, against the round's last ones. */
  start: [0.15, 0.5] as const,
  /** How A leaves (an S2 exit, or what an S1 or S3 move does to A: an echo, a wash, a brake…). */
  move: [0.15, 0.45, 0.75] as const,
  /** The landing layer and the impact's samples. */
  landing: [0.35, 0.65, 0.85] as const,
  /** The riser's flavour (noise, or noise with a climbing saw) under an S1 or S3 move. */
  riser: [0.4, 0.75] as const,
  impact: [0.25, 0.6] as const,
  /** R7's bridge pattern, against the last S2 builds (D11, D19, D6 and R10 build on the classic roll). */
  bridge: [0.3, 0.6, 0.85] as const,
  /** The gap before the pickup. */
  gap: [0.35, 0.7] as const,
  /** A's move length in its bars (D1, D3, D7, D8, D10, D16), against the last moves'. */
  bars: [0.4, 0.75] as const,
  /** S2: a bridge as long as the last S2 builds costs this much more (seconds of distance from the Pace's target). */
  bridgeBarsCost: [0.9, 0.4] as const,
  /** S2: each bridge length also gets a random cost up to this, drawn per transition, so tempo alone does not decide. */
  bridgeBarsJitter: 0.5,
  /** Builds from silence (the round's first Spin, after Hold music or a Celebration), per Phase: R7 unless B sings
   * at its hook (D11's chops and D19's scratch need its voice); final keeps the power-down. */
  openers: {
    early: { R7: 1, D11: 0.35, D19: 0.25 },
    mid: { R7: 1, D11: 0.5, D19: 0.4 },
    late: { R7: 1, D11: 0.6, D19: 0.5 },
    final: { R10: 1, R7: 0.4, D11: 0.4, D19: 0.4 },
  } as ByPhase<Readonly<Record<string, number>>>,
  /** The quick starts (STARTS): with no song leaving, everywhere but a round's first song. Light early, bigger later. */
  starts: { early: { E2: 1, E3: 1, E4: 1 }, mid: { E2: 1, E3: 1, E4: 1 }, late: { E2: 1, E3: 1, E4: 1 }, final: { E2: 1, E3: 1, E4: 1 } } as ByPhase<Readonly<Record<string, number>>>,
});

/** The show flow (docs/protocol.md › Scenes): the Shuffle, the Check, the Celebration and the Interval. */
export const FLOW = Object.freeze({
  /** The public Shuffle's animation: the scene becomes `play` after it, and no song lands before then. Its picture and
   * its sound play packages/rules/shuffle-motion.ts's seconds. */
  shuffleSec: SHUFFLE_MOTION.totalSec,
  /** The same without its show, in every round but the night's first when «Barreja a cada quina» is off
   * (GameSettings.shuffleEveryRound): the drum is simply there. */
  quickShuffleSec: QUICK_SHUFFLE_SEC,
  /** The tie-free Shuffle reshuffles at most this many times; then it keeps the last Queue and warns. */
  shuffleMaxAttempts: 500,
  /** A volume slider's move is journaled once the sliders have been still this long (a drag is one entry). */
  volumesJournalSec: 1,
  check: Object.freeze({
    /** A press's reveal sounds this far ahead, so the sound and every screen meet (ADR 0002). */
    revealLeadSec: 0.08,
    flashSec: 0.08,
    /** The suspense before some answers (plan/check-suspense.ts, audio/synth/check-suspense.ts). */
    suspense: Object.freeze({
      /** Its length aims for this at the first song of any card, growing to the others at a Line's last song and a full
       * card's; then it fits the music's pulse (so 1.4 to 5 s). The more songs a card has got right, the more it's worth. */
      firstSec: 2,
      lastLineSec: 3.2,
      lastCardSec: 4.2,
      /** The heart's fastest pulse: the music's beat, halved or doubled into this range; with no music, `freePulseSec`. */
      pulseSec: [0.36, 0.72] as const,
      freePulseSec: 0.5,
      /** The song it comes out of goes under water over this long: a low-pass at `sinkHz`, at `sinkDb` or Parlem's level
       * if lower. The round's own music, at a card's first song, goes far down over the same. */
      sinkSec: 0.7,
      sinkDb: -10,
      sinkHz: 420,
      /** Resumed halfway by Pausa's end, it comes in over this long. */
      lateFadeSec: 0.1,
      /** A press this soon after an answer is about its suspense, never about the answer nobody has heard yet: on its way
       * as the suspense ran out, the second tap of a double one (up to 0.3 s apart), or another presenter's. It does
       * nothing. Shorter than anyone takes to hear the answer and press again. */
      latePressSec: 0.35,
    }),
    /** A ✓ reveal's pace (an automatic reveal comes this long, plus `gapSec`, after it; the screens' "playing" mark).
     * Its sound runs on: the landed song from its hook's pickup until the next reveal, a step back or the cue. */
    stepSec: 2.5,
    /** Auto leaves time for the song to bend after the buzzer. Manual play loops until the next press. */
    missSec: 2.5,
    /** A ✗ plays its song like a ✓, at the same level; this long after the reveal the tape breaks (`brokenTape`). */
    missBreakAfterSec: 2,
    /** The ✗'s broken tape (audio/fx/broken-tape.ts): at its onset (`onsetSec`) the tape groans down `groanSemitones`
     * and back to speed (a growing delay: the speed overall never changes), then stays worn out: a slow wow
     * (±`wowDepthSec` of delay at `wowHz`, about ±12 cents) and a little flutter, muffled (low-passed; the high-pass
     * only below the bass, which carries the level), a little saturated, then trimmed by `makeupDb` (the saturation's
     * small-signal gain less the low-pass's loss) so it plays as loud as a ✓: on 12 test songs −0.8 to +1.0 dB, and
     * 8 dB less bright on average. Sad, not harsh: it must bear 10–30 s of looping. */
    brokenTape: Object.freeze({
      onsetSec: 0.6,
      groanSemitones: 2,
      baseDelaySec: 0.005,
      wowHz: 0.55,
      wowDepthSec: 0.002,
      flutterHz: 6,
      flutterDepthSec: 0.00005,
      highpassHz: 60,
      lowpassHz: 1900,
      lowpassQ: 0.9,
      drive: 1.6,
      makeupDb: -3.75,
    }),
    /** A standing Check's ✓ (the Desgraciat round: the song hasn't landed): a short knock. 12 of them take ~11 s. */
    stillSec: 0.55,
    /** Automatic reveal (checkAuto): the pause after a knock before the next reveal (a ✓'s or ✗'s song plays through it). */
    gapSec: 0.35,
    /** After a cue, the next queued card's Check comes on screen by itself this long after (its cue shows meanwhile). */
    nextCardSec: 3,
    /** The last card's pass: its plaque («Línia correcta!» or «Quina correcta!», D383) shows this long, its song playing on, before the Celebration
     * (whats-left 3.4; a guess, to tune by eye). The Celebration's fanfare and impact sound on the cue itself, «Celebrem!» (F9). */
    passPlaqueSec: 2,
    /** The song or Hold music under the Check, far down. */
    duckDb: -32,
    duckFadeSec: 0.4,
    /** A ✓'s song plays at its snippet's loudness-normalised level (data/snippets/index.json `gainDb`) plus this. */
    snippetDb: 0,
    /** The next reveal or a step back cuts the sound playing this fast. */
    cutFadeSec: 0.06,
    /** The Check's end (its cue, Pausa, Panic, the Check leaving the screen) and a step back to none: the revealed
     * song fades out over this, under the fanfare, instead of clicking off. */
    endFadeSec: 0.5,
    /** A ✓ starts on its snippet at once (/snippets/<id>.flac, 3 s from the pickup) and hands over to the full song,
     * sample-aligned, as soon as the song is decoded: a linear crossfade this long (the same samples on both sides). */
    handoverSec: 0.05,
    /** The handover is scheduled this far ahead of the audio clock. */
    handoverLeadSec: 0.05,
    /** At its end the song starts again, a Repeat as a song left playing has anywhere else (Q7, REPEAT: the same seam).
     * The snippet (until the song is decoded, or when it can't be) jumps back to its start instead, with an equal-power
     * crossfade this long. */
    pickupXfadeSec: REPEAT.xfadeSec,
    /** The next pass is scheduled this long before its seam. */
    loopAheadSec: 1,
    /** The snippet's own fade-out (tools/prep/snippets.py, 0.15 s) and a margin: its passes jump back before it. */
    snippetTailSec: 0.2,
    /** A late start (a slow fetch) joins its pass as far in as the reveal is old, unless that leaves less than this. */
    lateMinAheadSec: 0.5,
    // The Check fader now includes the former −2 dB song trim. Keep the synthetic cues balanced.
    stillDb: -10,
  }),
  celebration: Object.freeze({
    /** The Clear fanfare on the Celebration's start, this far ahead of the audio clock. */
    fanfare: 'mkwii-mission-clear' as StingerName,
    fanfareLeadSec: 0.05,
    /** The Celebration's music comes in under the fanfare. */
    musicDelaySec: 1.2,
    musicFadeSec: 1.5,
    /** 'winningSong': the Winning song from the hook it landed on (its pickup), on to its end, then a Repeat (Q7). */
    // The winning song remains 2 dB above the victory bed on their shared fader.
    winningSongDb: 2,
    victoryDb: 0,
  }),
  /** The Failure fanfare on an invalid Claim. */
  failureFanfare: 'mkwii-mission-failure' as StingerName,
  /**
   * A fail song or victory track with its own fanfare at its start (F77: the user's data/media/<folder>/<name>.json says
   * `"fanfare": false`) takes the app's fanfare's place: no Failure fanfare or Clear fanfare and impact, and the track
   * starts on the beat they would have, coming up this fast, while the music under the Check comes back up as fast
   * and what played gives way.
   */
  ownFanfareSec: 0.02,
  /** The Interval's countdown is only a guide. Its music: INTERVAL below. */
  intervalGuideSec: SCHEDULE.intervalSec,
  /** The phones' Heat (`heat.sample`): a random 4–15 s after a landing, never at it; held 15 s at most when no
   * next sample is due yet. */
  heatSample: Object.freeze({ minDelaySec: 4, maxDelaySec: 15, holdSec: 15 }),
});

/**
 * The Interval playlist (tools/prep/interval.py → data/interval/): the break music between rounds, also under a
 * round's intro and Shuffle and in `after`. Tracks hand over with an echo-out of the outgoing track on its
 * downbeat while the next one swells or opens up into that same downbeat (engine/src/interval/plan.ts).
 */
export const INTERVAL = Object.freeze({
  /** Normalized tracks start at unity. The mixer fader carries the playlist level. */
  volumeDb: 0,
  /** Prova de so only: compare settled music at the channel level, without the live DJ effects. */
  auditionSec: 10,
  auditionFadeSec: 0.35,
  /** A volume change glides over this long. */
  volumeGlideSec: 0.3,
  /** From silence (nothing playing before it), the first track fades in over this long. */
  fadeInSec: 2,
  /** A natural handover's echo-out lands on a downbeat in the last `minBeforeEndSec + windowSec` to
   * `minBeforeEndSec` seconds of the track's sound, and no later than `intoFadeSec` into its closing fade. */
  minBeforeEndSec: 8,
  windowSec: 4,
  intoFadeSec: 1,
  /** A track plays at least this long before it hands over. */
  minPlaySec: 20,
  /** Bars count from the first downbeat; a handover prefers the start of a phrase of this many bars. */
  phraseBars: 4,
  /** The runtime commits a natural handover this long before the incoming track enters. */
  armLeadSec: 2.5,
  /** A skip's downbeat is at least this far ahead (time to schedule the next track). */
  skipLeadSec: 0.6,
  /** Tempos this close (after folding ×2, ÷2) overlap their bars into the downbeat; otherwise the next track
   * drops on the one after its pickup, so two grids never clash. */
  matchedTempo: 0.04,
  /** Tempos matched: the next track rises under the outgoing one for this many of the outgoing track's bars
   * (a skip: `skipOverlapBars`, or less if its downbeat is near), within `overlapSec`. */
  overlapBars: 2,
  skipOverlapBars: 1,
  overlapSec: Object.freeze({ min: 3, max: 8 }),
  /** Tempos apart: the next track's pickup before the one, at most this many of its beats. */
  pickupBeats: 1,
  /** Swell: the next track rises from `swellFromDb` and its high-pass falls from `swellHpfHz`. */
  swellFromDb: -30,
  swellHpfHz: 600,
  /** Filter opening: the next track's low-pass opens from `filterFromHz`, fully at the one (tempos matched) or
   * `filterAfterBars` of its bars after it (tempos apart). */
  filterFromHz: 300,
  filterOpenHz: 20000,
  filterAfterBars: 2,
  /** The outgoing track thins out (high-pass) while the next one comes in. */
  outHpfHz: 250,
  /** The echo-out: the outgoing track's last beat into a synced echo (one beat; half a beat when beats are
   * longer than `echoHalfBeatOverSec`), its dry signal cut on the one over `cutSec`. */
  echoFeedback: 0.5,
  echoTailSec: 4,
  echoHpfHz: Object.freeze({ from: 150, to: 2000 }),
  echoHalfBeatOverSec: 0.9,
  cutSec: 0.03,
  /** Music without a beat grid: its echo uses this beat. */
  fallbackBeatSec: 0.5,
});

export const ENGINE = Object.freeze({
  taskIntervalMs: 25,
  /**
   * A landing's new decodes (the song two ahead, its pre-verbs and stem windows, the landed song's stem lanes) start this
   * long after T, not in the landing's tick. Around T the render thread reads B's buffers, its pre-verbs, Signatures and
   * the landing's samples for the first time; under memory pressure those pages come back from the compressor or swap,
   * and a decode's 100–300 MB of allocations in the same second stalled it past the 2.67 ms buffer (the soak of 29 Nov:
   * every underrun between 0.44 s before and 0.12 s after a T). Nothing needs them sooner: the lanes serve the landed
   * song's own exit, at the earliest automatic Next (PACE.minSoloSec after T, a decode of about 0.3 s later); the song
   * two ahead is the Next target only once the next song has landed, a Spin (PACE.spinLimits, at least 3 s) away.
   */
  decodeAfterLandingSec: 1,
  healthIntervalMs: 5000,
  /** A reloaded show page resumes the current Game from its journal if its last entry is this recent. */
  resumeWithinMs: 12 * 3600 * 1000,
  /** A current song this close to its end is not used as the outgoing deck. */
  minOutgoingTailSec: 0.5,
  /**
   * The show process's memory budget (engine.health `memoryOver`, the app's light). Measured in Node (M4b, 29 Nov): about
   * 0.5 GB at the doors once the Hold music's tracks are cut to their loops, the round's few decoded songs at their float32
   * size on top (loader.ts), and peaks of 2.5 GB while decodes and Blend renders leave garbage for V8's next collection.
   */
  rssBudgetMB: 3000,
  /** Load the reveal sounds with the transition effects so the first press stays on time. */
  fxSamples: ['correct', 'buzzer', 'boom', 'orchestra-hit', 'horn', ...MOVES.fake.comedy] as const,
  /** One-shot fanfares (data/media/stingers). */
  stingers: STINGER_NAMES,
  /** Played once per climb (towards the Line, then the Bingo) as the first Spin at or above
   * `finalLapStingerPhase` starts; game.autoSounds.finalLap turns it off. 'late' because late starts a random
   * 3–8 songs before the expected win and has false alarms, so the fanfare never gives the ending away
   * ('final' would: it is 1–3 songs before a likely win). Pending the user's answer (research Q18). */
  finalLapStinger: 'mkwii-final-lap' as StingerName, // widened: a setting, not a fixed literal
  finalLapStingerPhase: 'late' as PhaseName,
  /**
   * The songs that must have landed in the climb (since the round's start, the Line's confirmation, or the Desgraciat's
   * start) before the Spin that plays the "final lap" fanfare: with 6, the earliest is the climb's 7th song, also under a
   * Phase override. The user, after a test run (4 Dec 2026): it played "on the 2nd or 3rd song, it was too early. set a
   * minimum". Late is clamped to the climb's start when the first win is expected early (many cards in play: 16–19% of
   * rounds with the 2026's 399 cards had it at song ≤ 3), and the Desgraciat is late from ≤ 6 cards standing. A Line needs
   * at least 4 songs and 2025's earliest first Line was song 11. The cost: with 6, about 4–8% of the fanfares fall in the
   * last 1–3 songs before a Line, which R2-Q18 avoided by not playing it at final. A climb whose late came earlier plays it
   * at its first Spin past the minimum that is still late (once per climb). The pad plays it by hand at any time.
   */
  finalLapMinSongs: 6,
  /** Sound effects the remotes may fire (files in data/media/fx). */
  sfx: SFX_NAMES,
});

/** True for a stinger (loaded from /stingers/), false for any other sound (/fx/). */
export { isStingerName } from '@quina/protocol';

/** A round's intro track (D129): data/media/intro/, decoded and looped by tools/prep/hold.py (category "intro"). */
export const INTRO = Object.freeze({
  /** The intro fader carries the full level, including its quiet default. */
  levelDb: 0,
  fadeInSec: 2,
  /**
   * From one intro's track to the next (the Welcome's to round 1's): the next one starts from its first sound on a
   * downbeat of the one playing, at least `leadSec` and at most `waitSec` from now (else after `leadSec`: its bars are
   * longer, or it has no grid). The one playing sends its last beat into an echo, stops on that downbeat over `cutSec`,
   * and the echo thins out and fades over `tailSec`.
   */
  handover: Object.freeze({
    leadSec: 0.35, waitSec: 2.2, cutSec: 0.03, tailSec: 1.6, feedback: 0.45, tailHpfHz: Object.freeze({ from: 200, to: 2500 }), fallbackBeatSec: 0.45,
  }),
});

/** A throw song's track: decoded by tools/prep/hold.py (data/media/throw/, category "throw", /holdaudio/<name>.flac). */
export interface ThrowTrack {
  name: string;
  title: string;
  artist: string;
  /** Where its button starts it, in seconds into the decoded track. */
  hookSec: number;
  /** Its loudness trim to the songs' −14 LUFS, so "full volume" is a song's level, not louder. */
  trimDb: number;
  /** Where its drop is, and its length (data/out/hold/index.json): the buttons' time bar (ThrowTrackInfo). */
  dropSec: number;
  durationSec: number;
  /** Its cover (F48), where the relay serves the one tools/prep/hold.py saved from its file (data/out/hold/<name>.json's
   * `cover`), or null when the file has none. */
  cover: string | null;
  /** How long it rises from silence to full volume as its button starts or resumes it, the scene's music fading out
   * under it over the same time (F33). */
  riseSec: number;
}

/**
 * "Flying Free" (Pont Aeri, Marian Dacal; last year's id 24): its drop is data/out/analysis/24.json's best hook. Each throw
 * song's trim is the `gainToTargetDb` of the hook it starts from in that analysis, as a song's is the hook it lands on
 * (plan/planner.ts trimDbFor), so the `throws` slider's 100% is a song's level: the whole song's trim (−2.84 dB) played
 * them 0.9 dB (the throw) and 2.3 dB (the storm) louder than that.
 */
const FLYING_FREE = {
  name: 'flying-free', title: 'Flying Free', artist: 'Pont Aeri, Marian Dacal', dropSec: 208.76, durationSec: 406.4, cover: '/holdcovers/flying-free.jpg',
} as const;

/**
 * The songs played by hand for throws (protocol THROW_SONGS), each a setting: the planned Throws' "Llançament" (D138)
 * and the corn-seed storm after the last round (D151). They play at full volume (the `throws` slider's 100%) over the
 * scene's music, which fades out under them and back after.
 */
export const THROW = Object.freeze({
  songs: Object.freeze({
    /** From the build's phrase start (its analysed hook 24-main-0), 10 bars (~16 s) before the drop at 208.8 s, after
     * the breakdown at 175–181 s, so the presenters can build the hype first (U128). It rises over 4 s (about 2½ bars
     * at its 158 BPM, F33: it came in all at once), so it is at full volume some 12 s before the drop. */
    throw: Object.freeze({ ...FLYING_FREE, hookSec: 193.18, trimDb: -3.71, riseSec: 4 }),
    /** Right at its drop (its analysed best hook): nobody controls when the throwing starts (U132 (a)). It rises over
     * 3 s (2 bars, F33): the drop's first phrase comes up gently, still while the crowd is throwing. */
    storm: Object.freeze({ ...FLYING_FREE, hookSec: 208.76, trimDb: -5.09, riseSec: 3 }),
  }) satisfies Readonly<Record<ThrowSong, ThrowTrack>>,
  /** A tap sounds this far ahead. */
  leadSec: 0.05,
  /** A tap stops it with a short fade; the scene's music, faded out under it as it rose (its song's `riseSec`), comes
   * back over `breakFadeInSec`. */
  fadeSec: 2,
  breakFadeInSec: 3,
  /** Ended by a scene change. */
  endFadeSec: 2,
});

/**
 * The drum roll held on the remote's D-pad (D203): snare hits on the music's beat (DEFAULT_BPM without one), denser and
 * louder with the intensity; let go after `landAfterSec` it lands on the next beat with a hit, sooner it fades out.
 */
export const DRUMROLL = Object.freeze({
  landAfterSec: DRUMROLL_LAND_AFTER_SEC,
  defaultBpm: 120,
  /** Hits a beat from intensity 0 to 1. */
  perBeat: [4, 8] as const,
  /** The roll's level from intensity 0 to 1, and the landing hit's. */
  levelDb: [-18, -6] as const,
  hitDb: -3,
  fadeSec: 0.35,
  /** The landing's sample (data/media/fx). */
  hit: 'orchestra-hit',
});

/**
 * The lock mirror of a two-level button held on a console (D234, `twoLevelHold`). The lock clears by itself this long
 * after the press, so a lost release never locks the other consoles: 10 s past the escalation (the console's
 * `escalateHoldMs` and the Wii's hold, 0.8 s); Aguanta's escalates to Suspens, which is held with the finger down until it
 * releases by itself (SUSPENSE.autoReleaseSec), so its lock waits that long too.
 */
export const TWO_LEVEL = Object.freeze({
  timeoutSec: Object.freeze({ hold: 0.8 + 10, stay: 0.8 + SUSPENSE.autoReleaseSec + 10, reveal: 0.8 + 10 }),
});

/**
 * A console's open pad (Q33, `padOpen`): it clears by itself this long after its console last said it, so a tablet that
 * vanished (its battery, a socket the relay hasn't seen close) never keeps «Següent» refused on the other consoles for
 * long. The console says it again every CONSOLE.padOpen.refreshMs while the pad stays open (apps/console/config.ts).
 */
export const PAD_OPEN = Object.freeze({ timeoutSec: 45 });

/**
 * The mix (D157, D158): the whole show plays lower inside by `headroomDb`, in front of the master limiter, so a slider
 * above 100% (the throws at +6 dB) stays clean. The tech turns the sound system up by as much, once, at the sound check.
 */
export const MIX = Object.freeze({
  /** Room for the Clear and Failure stingers, relative to the music's own fades, sliders and Parlem. */
  fanfareDuckDb: -6,
  fanfareAttackSec: 0.075,
  fanfareReleaseSec: 0.45,
  headroomDb: -6,
  /** Nothing leaves the show above this (the ceiling after the limiter, graph.ts ceilingCurve). */
  ceilingDb: -1,
  /** The ceiling is transparent up to here, then bends towards `ceilingDb`. */
  ceilingKneeDb: -3,
});

/**
 * The chime «Anunci» rings (`announce`, the user, 5 Dec 2026: "an anouncement button, that plays the chime and enters
 * parlem mode"): the user's recording (data/media/voice/chime.wav, 6.0 s: hits 0.4 s apart up to about 2.0 s, then a
 * long decay), prepared by tools/prep/voices.py (its peak at −6 dBFS), on its own slider (`chime`, «Campaneta») over the
 * music Parlem ducks.
 */
export const CHIME = Object.freeze({
  /** It rings this far after the press, so Parlem's duck (HOLD.duckSec) is under way under its first hit. */
  leadSec: 0.25,
  /** A ring the runtime never reports ended (its file missing, the audio stalled) ends by itself after this long. */
  maxSec: 12,
  /** Parlem's tap while it rings lets Parlem go and fades the chime out over this long (the user, 7 Dec 2026: "i should
   * be able to toggle off at any point, even before the chime finihes. it should simply fade the chime"), while the
   * music comes back over HOLD.releaseSec. */
  fadeSec: 0.5,
  /** Silenced at once (Panic, a ring cutting the one before): a ramp this short, so it never clicks. */
  cutSec: 0.03,
  /**
   * Its level (the user, 7 Dec 2026: "the chime is too low, should play way louder"; audio/chime-level.ts): the file
   * raised by `gainDb` with its strikes held under `peakDb`. Keep its original calibration against the wire
   * limit (+7 dB), leaving another dB of margin at the new +6 dB fader limit. The file goes from
   * −20.9 to −11.5 LUFS, its peak from −6.0 to −2.0 dBFS. Over Mamma Mia's chorus (tests/node-audio/chime.test.ts) its
   * hits went from 7.5 dB under the full song to 2.1 dB over it, and from 5.4 to 15.0 dB over the ducked song.
   */
  level: Object.freeze({
    gainDb: 12,
    peakDb: MIX.ceilingDb - MIX.headroomDb - volumeDb(VOLUME_MAX.chime),
    attackSec: 0.002,
    releaseSec: 0.05,
  }),
});

/**
 * The rehearsal test tools (`testJump`, never on the night). A jump stops what plays as Panic does (a 0.3 s fade, and the
 * runtime lets go of every player 30 ms after it: main.ts stopAll), so the moment it jumps to waits until then, or its
 * music would be let go with the rest.
 */
export const TEST_JUMP = Object.freeze({
  settleSec: 0.5,
});

/** Pausa (D128, D135): what plays is saved and resumes exactly where it was. */
export const PAUSA = Object.freeze({
  /** What was playing fades out over this long, and the Pausa set fades in. */
  fadeOutSec: 1.2,
  musicFadeInSec: 1.5,
  /** Ending it: what it saved resumes this far ahead (time to schedule), fading in (D135), while the Pausa set fades out. */
  resumeLeadSec: 0.1,
  fadeInSec: 1.5,
  musicFadeOutSec: 1.5,
});

/** «Calibra» (D349, D355): the PA clicks every `everySec` and the screen being calibrated flashes when each click
 * should be heard (`calibrate.tick`, sent `leadSec` ahead so the page has it in time). Only at the doors and in a Break. */
export const CALIBRATION = Object.freeze({
  everySec: 1.5,
  leadSec: 0.4,
  /** The click: the metronome's accented click (audio/synth/clicks.ts) at this level, into the master (the limiter's). */
  level: 2,
});

/** The audio clock's watchdog (D284, audio/stall.ts): Chrome once kept the context "running" while its clock stood
 * still, which stops the show silently; the consoles and the preflight show it, never the projector. */
export const AUDIO_WATCHDOG = Object.freeze({
  /** A sample a second: often enough to see a stall within a few seconds, cheap enough to run all night. */
  sampleMs: 1000,
  /** Slow for 2 s before it's a stall, and good for 2 s before it's over: a GC pause or a late timer is shorter. */
  windowMs: 2000,
  /** Slow: the clock advanced under half the wall time (the stall seen moved 0.25 %; a healthy one moves ~100 %). */
  stallRatio: 0.5,
  /** Back: at least 90 % of wall time, so a clock limping between the two doesn't clear the alert. */
  recoverRatio: 0.9,
});
