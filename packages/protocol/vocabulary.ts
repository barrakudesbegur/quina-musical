// The words and constants every side of the show protocol shares (GLOSSARY.md names). Nothing here may
// import engine code: the player app and a Worker import this package too.

/** Every message carries `v`. Additive commands and events stay v1; only a breaking change bumps it. */
export const PROTOCOL_VERSION = 1;
export type ProtocolVersion = typeof PROTOCOL_VERSION;

// The Game's animation policy. 'free' leaves each player in control.
export const PHONE_MOTION_MODES = ['free', 'auto', 'few', 'none'] as const;
export type PhoneMotionMode = (typeof PHONE_MOTION_MODES)[number];

/** The Phase: how close the round is to a winner. */
export const PHASE_NAMES = ['early', 'mid', 'late', 'final'] as const;
export type PhaseName = (typeof PHASE_NAMES)[number];

export const isPhaseName = (value: unknown): value is PhaseName =>
  typeof value === 'string' && (PHASE_NAMES as readonly string[]).includes(value);

/** The show engine's status. */
export type ShowStatus = 'locked' | 'idle' | 'playing' | 'transition' | 'hold';
/**
 * Why the round holds. `claim`: a Claim is being checked (also through the Celebration); `checkFailed`: every Claim of
 * the last Check failed (error Hold music until Next); `discarded`: a Review was discarded, so the music from before its
 * Check plays under Parlem (D122, D125); `pause`: Pausa ended, and what it saved plays again under Parlem (D128). Like
 * every Hold, it suspends auto-advance without touching its setting; Next ends it, and auto-advance goes on as set.
 */
export type HoldReason = 'hold' | 'back' | 'cancel' | 'end' | 'music' | 'claim' | 'checkFailed' | 'discarded' | 'pause';
/** A normal round, the special round, or the Desgraciat round (played in reverse: the last card standing wins). */
export type RoundKind = 'normal' | 'special' | 'desgraciat';
export const ROUND_KINDS = ['normal', 'special', 'desgraciat'] as const satisfies readonly RoundKind[];
export const isRoundKind = (value: unknown): value is RoundKind => typeof value === 'string' && (ROUND_KINDS as readonly string[]).includes(value);

/**
 * A printed card type's id, as in apps/cards' card-types.json and each card's `type` in cards.json ('normal',
 * 'especial'). Lowercase letters and digits only (no dashes), so a resume token can carry it.
 */
export const CARD_TYPE_ID_RE = /^[a-z][a-z0-9]{0,23}$/;
export const isCardTypeId = (value: unknown): value is string => typeof value === 'string' && CARD_TYPE_ID_RE.test(value);
/** The card type a round plays when nothing says otherwise: normal cards in normal rounds, especial in the special one and the Desgraciat (2025's special card played both, D70). */
export const DEFAULT_CARD_TYPE: Readonly<Record<RoundKind, string>> = Object.freeze({ normal: 'normal', special: 'especial', desgraciat: 'especial' });
/** The card type a round of this kind plays unless the plan picks another (an older journal or plan has none). */
export const defaultCardType = (kind: RoundKind): string => DEFAULT_CARD_TYPE[kind] ?? DEFAULT_CARD_TYPE.normal;
/**
 * A pool's id (D178): each set of songs a round plays and a card's side is printed from ("1", "2"), as songs.json's
 * per-song `pools` (D268: a song may be in several) and card-types.json's sides give it. A song without any is in
 * DEFAULT_POOL.
 */
export const POOL_ID_RE = /^[a-z0-9]{1,8}$/;
export const isPoolId = (value: unknown): value is string => typeof value === 'string' && POOL_ID_RE.test(value);
export const DEFAULT_POOL = '1';
/** A card's printed sides are 1, 2…; a round plays one (D101, D102, D193). */
export const SIDE_MAX = 9;
export const DEFAULT_SIDE = 1;
export const isSide = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= SIDE_MAX;

/**
 * One printed side of a card type (card-types.json's `sides`, D178): its number, the pool its 12 songs come from, and
 * how it's named (`label`, "1-5"; `mark`, the printed sign of its rounds).
 */
export interface CardTypeSide {
  side: number;
  pool: string;
  label?: string;
  mark?: string;
  /** What the Check shows for a card of this type and side (D266): «Normal 1–5», «Normal 6–10», «Desgraciat»,
   * «Especial». Written by apps/cards; the screens show it as it is (D266). */
  checkLabel?: string;
  /** The side's printed heading (apps/cards). Absent in an older card-types.json. */
  heading?: string;
}
/** A card type as card-types.json gives it, as far as sides go (it has more fields: colour, title, price). */
export interface CardTypeSides {
  type: string;
  name?: string;
  sides?: readonly CardTypeSide[];
}
/** A card type's sides: card-types.json's, else one side 1 on DEFAULT_POOL (a type from before sides). */
export const cardTypeSides = (t: CardTypeSides | null | undefined): readonly CardTypeSide[] =>
  t?.sides?.length ? t.sides : [{ side: DEFAULT_SIDE, pool: DEFAULT_POOL }];
/** The pool a round of this card type and side plays; null when the type is unknown or has no such side. */
export function sidePool(types: readonly CardTypeSides[], cardType: string, side: number = DEFAULT_SIDE): string | null {
  const type = types.find((t) => t.type === cardType);
  if (!type) return types.length ? null : side === DEFAULT_SIDE ? DEFAULT_POOL : null;
  return cardTypeSides(type).find((s) => s.side === side)?.pool ?? null;
}
/** What the round's Phase is climbing towards: the Line, then the Bingo; in the Desgraciat round, the last card standing. */
export type ClimbTarget = 'line' | 'bingo' | 'standing';
/** What a Claim is for, and what a Winner won: a Line, the Bingo, or (Desgraciat round) being the last card standing. */
export type WinKind = ClimbTarget;
export const WIN_KINDS = ['line', 'bingo', 'standing'] as const satisfies readonly WinKind[];
/** The kinds a round of this kind can be won by: a Desgraciat round only by the last card standing. */
export const winKindsOf = (round: RoundKind): readonly WinKind[] => (round === 'desgraciat' ? ['standing'] : ['line', 'bingo']);

/**
 * Where the show is in the Game (the show flow), on top of the audio `ShowStatus`. A Hold while talking is
 * `play` with status `hold`, so the projector shows no change. The technical pause is an overlay (`pause`)
 * that keeps the scene underneath.
 */
export const SHOW_SCENES = ['before', 'roundStart', 'play', 'check', 'celebration', 'interval', 'after'] as const;
export type ShowScene = (typeof SHOW_SCENES)[number];
export const isShowScene = (value: unknown): value is ShowScene =>
  typeof value === 'string' && (SHOW_SCENES as readonly string[]).includes(value);

/**
 * Where a Claim is: `queued` (waiting for its Check), `checking` (its Check on screen, paced by the presenters,
 * D107), `reviewing` (the Review, "En revisió": put under review before its cue with `checkReview`; whatever was
 * playing goes on), then `valid` or `invalid` (its cue, or a Review won or lost by hand) or `discarded` (a Review set
 * aside without a verdict or a sound, D124).
 */
export type ClaimStatus = 'queued' | 'checking' | 'reviewing' | 'valid' | 'invalid' | 'discarded';
/** How a Review ends (D121): its Check goes on from where it was; won or lost by hand, skipping the reveals left
 * (the journal marks the verdict `manual`); or discarded, with no fanfare and no failure music. */
export const REVIEW_OUTCOMES = ['continue', 'win', 'lose', 'discard'] as const;
export type ReviewOutcome = (typeof REVIEW_OUTCOMES)[number];
/**
 * What the engine found. The Check's result decides (docs/event.md): presenters may reject a card that passed, never
 * accept one that failed (isPassingOutcome). A 'standing' claim (the Desgraciat round) is `complete` while no counted
 * landing took the card out (a landing that would take out every card left counts for none of them, D180), and
 * `fallen` once one did. `fellLast` (sat down with the latest landing, a shared win) is only in journals from before
 * D180: the engine no longer gives it.
 */
export type CheckOutcome = 'complete' | 'incomplete' | 'fellLast' | 'fallen' | 'unknownCard' | 'wrongType';
export const CHECK_OUTCOMES = ['complete', 'incomplete', 'fellLast', 'fallen', 'unknownCard', 'wrongType'] as const satisfies readonly CheckOutcome[];
/** A heartbeat's second, softer thump comes this long after its first, on every screen and in the sound (`CheckSuspense`). */
export const HEARTBEAT_SECOND_MS = 150;

/** Whether a card with this Check result may be accepted: `complete`, or `fellLast` for a 'standing' claim. */
export const isPassingOutcome = (outcome: CheckOutcome | null | undefined, kind: WinKind): boolean =>
  outcome === 'complete' || (outcome === 'fellLast' && kind === 'standing');
/** Only a warning: the card is not among the cards in play. */
/** PRIVATE notes on a Claim: its card isn't in the cards in play (`notSold`); a Review won by hand on a card that
 * doesn't pass (`notPassing`), or lost by hand on one that does (`wouldPass`) (D121). */
export type ClaimWarning = 'notSold' | 'notPassing' | 'wouldPass';
/** The Celebration's music, which the presenters may change: the Winning song from its hook, Repeated (Q7), the
 * victory track, or Hold music. */
export const CELEBRATION_CHOICES = ['winningSong', 'lastReveal', 'victory'] as const;
export const CELEBRATION_MUSIC = [...CELEBRATION_CHOICES, 'holdMusic'] as const;
export type CelebrationMusic = (typeof CELEBRATION_MUSIC)[number];
/** Where the Phase comes from: the cards in play, the presenters' override, or neither (no valid cards in play for the
 * round: the Phase stays early and the Heat is null, D335). */
export type PhaseSource = 'cards' | 'none';

/**
 * Transition vocabulary, as it appears in `transition.scheduled` and the state's `history`. R*: the first
 * recipes; D*: the DJ techniques of docs/dj-techniques.md (D1 gate, D2 stop-time hits, D3 spiral, D6 fake drop,
 * D7 pitch-up rush, D8 stem peel, D10 drum swap, D11 vocal-chop build, D15 instrumental braker, D16 acapella-in
 * mashup, D19 scratch-in). E*: the quick starts, with no song leaving (plan/starts.ts).
 */
export type StartId = 'E2' | 'E3' | 'E4';
export type RecipeId =
  | 'R1' | 'R2' | 'R4' | 'R5' | 'R6' | 'R7' | 'R8' | 'R10' | 'D1' | 'D2' | 'D3' | 'D6' | 'D7' | 'D8' | 'D10' | 'D11' | 'D15' | 'D16'
  | 'D19' | 'D20' | StartId | 'FADE' | 'SUSPENSE';
/** Rotation never plays one family three times in a row. */
export type RecipeFamily =
  | 'cut' | 'echo' | 'roll' | 'stop' | 'wash' | 'build' | 'blend' | 'powerdown' | 'gate' | 'hits' | 'spiral' | 'strip' | 'swap' | 'chop'
  | 'fake' | 'pitch' | 'scratch' | 'count' | 'voice' | 'run';
/** How the outgoing song leaves. */
export type ExitName = 'echo' | 'roll' | 'brake' | 'spinback' | 'wash' | 'gate' | 'spiral';
/** Timeline shape: S1 rides A and lands on one of its downbeats, S2 exits A then bridges on B's grid,
 * S3 is the layered Blend, S0 the fallback when A has no usable downbeat. */
export type RecipeShape = 'S0' | 'S1' | 'S2' | 'S3';
export const RECIPE_IDS = [
  'R1', 'R2', 'R4', 'R5', 'R6', 'R7', 'R8', 'R10', 'D1', 'D2', 'D3', 'D6', 'D7', 'D8', 'D10', 'D11', 'D15', 'D16', 'D19', 'D20',
  'E2', 'E3', 'E4', 'FADE', 'SUSPENSE',
] as const satisfies readonly RecipeId[];

/** Pace: seconds from one Landing to the next. */
export const PACE_LIMITS_SEC = [8, 60] as const;
/**
 * The Pace's stops: the console's slider draws them (snail 30, turtle 21, walker 17, rabbit 14, rocket 11: the user's pick,
 * 19 Dec 2026), the other remotes' buttons. Last year's medians were about 22 s in the first round and 14 s after.
 */
export const PACE_PRESETS_SEC = [11, 14, 17, 21, 30] as const;
/** The console slider's sub-steps, between the stops and not drawn: ‹ ›, a tap or a drag settle on these too. */
export const PACE_SUBSTEPS_SEC = [15, 19, 25] as const;
/** Every Pace a pick by hand settles on, fastest first: the stops and the sub-steps. */
export const PACE_STEPS_SEC: readonly number[] = [...PACE_PRESETS_SEC, ...PACE_SUBSTEPS_SEC].sort((a, b) => a - b);
/** The next step from `sec`, slower (more seconds: the console's ‹, the laptop's +) or faster; null at that end. */
export function paceStepSec(sec: number, direction: 'slower' | 'faster'): number | null {
  return direction === 'slower' ? (PACE_STEPS_SEC.find((s) => s > sec + 0.05) ?? null) : (PACE_STEPS_SEC.findLast((s) => s < sec - 0.05) ?? null);
}
/** The remotes' −/+ step. */
export const PACE_FINE_STEP_SEC = 1;
/**
 * The Pace is a repeat's slot: a song already played in this Game's earlier rounds. A song's first play in the Game, in
 * any round, gets `firstPlay / repeat` times it (D174; 18 s since D672, 22 s before), and lands on its best hook.
 * `repeat` is «Auto»'s Pace, the one every round starts with unless the presenters picked theirs by hand (Q35).
 */
export const PACE_DEFAULT_SEC = Object.freeze({ firstPlay: 18, repeat: 14 });
/** A first play's slot from the Pace: the Pace × 18/14, so picking a Pace scales both. */
export const firstPlaySec = (pace: number): number => (pace * PACE_DEFAULT_SEC.firstPlay) / PACE_DEFAULT_SEC.repeat;

/** How late a break's end can be set (`intervalEnd`, F31): at most this long after the break started. */
export const INTERVAL_END_MAX_SEC = 3 * 3600;

/** Per Phase, the [low, high] range of the Heat (0..1) the engine draws for it: a Phase starts where its band does. */
export const HEAT_BANDS: Readonly<Record<PhaseName, readonly [number, number]>> = Object.freeze({
  early: Object.freeze([0.05, 0.3] as const),
  mid: Object.freeze([0.3, 0.55] as const),
  late: Object.freeze([0.55, 0.8] as const),
  final: Object.freeze([0.8, 1] as const),
});

/** One-shot fanfares (data/media/stingers). */
export const STINGER_NAMES = ['mkwii-final-lap', 'mkwii-mission-clear', 'mkwii-mission-failure', 'mkwii-low-place-fanfare'] as const;
/** Sound effects (data/media/fx). */
export const SFX_NAMES = [
  'among-us', 'anime-wow', 'boom', 'bum-bum-buaaa', 'buzzer', 'correct', 'duck-quack', 'fear-melody', 'heaven',
  'horn', 'metal-gear-alert', 'orchestra-hit', 'sad-trombone', 'spongebob-boowomp', 'spongebob-fail', 'tada',
] as const;
export type StingerName = (typeof STINGER_NAMES)[number];
export type SfxName = (typeof SFX_NAMES)[number];
/** Older games and fixed keys use a single name. Multiple effects play in selection order. */
export type EffectSelection = SfxName | SfxName[];
export function isEffectSelection(value: unknown): value is EffectSelection {
  const names = Array.isArray(value) ? value : [value];
  return names.length > 0 && names.length <= SFX_NAMES.length &&
    names.every(name => SFX_NAMES.includes(name)) && new Set(names).size === names.length;
}
/** Anything the `sfx` command may play. */
export type SoundName = StingerName | SfxName;
export const SOUND_NAMES: readonly SoundName[] = [...STINGER_NAMES, ...SFX_NAMES];
export const isStingerName = (value: unknown): value is StingerName =>
  typeof value === 'string' && (STINGER_NAMES as readonly string[]).includes(value);
export const isSoundName = (value: unknown): value is SoundName =>
  typeof value === 'string' && (SOUND_NAMES as readonly string[]).includes(value);

/** Reasons a command may be rejected (`command.rejected.reason`). */
export const REJECT_REASONS = [
  'invalid', 'locked', 'busy', 'endOfQueue', 'nothingToUndo', 'notHolding', 'notReady', 'decodeFailed', 'planFailed',
  'unknownSfx', 'unknownCommand', 'noSuspense', 'stalePress', 'wrongScene', 'unknownClaim', 'cannotResume',
  // Plan B: a resume code needs the sold cards first, or the Shuffle it rebuilds ignores them (empty possible winners).
  'noCardsInPlay',
  // A Claim under review keeps the round in its Check until the Review ends (D118–D121).
  'claimOpen',
  // A claim naming a card number that isn't printed (D126): refused privately, so the presenter retypes it.
  'unknownCard',
  // Next while a Suspense is on (D133): it lands when B is let go. (Aguanta no longer blocks it, F41.)
  'nextBlocked',
  // Next once the Desgraciat's finale has its winners: the presenters' cue (`finaleCue`) comes first (D169).
  'finaleDecided',
  // Next while a console's claim pad or finalists' pad is open (Q33): the pad holds the round until it closes.
  'padOpen',
] as const;
export type RejectReason = (typeof REJECT_REASONS)[number];

/** Who is connected to the relay. `cloud` is the laptop's cloud link (a Node sidecar next to the relay, cloud/laptop/):
 * a remote that keeps a copy of the Game journal and uploads it to the cloud. */
export const ROLES = ['show', 'admin', 'tablet', 'drum', 'cloud'] as const;
export type Role = (typeof ROLES)[number];

// ---- music and volumes (D129, D138, D139) ---------------------------------------------------------------
/**
 * The playlists the engine plays between songs (tools/prep/interval.py, one folder each): `breaks` between rounds
 * (the Interval; pop, shuffled), `pausa` during Pausa (lofi and silly-core, shuffled), `end` after the Game (for now
 * the breaks' tracks in their playlist order, U97). The code keeps the word "interval" for a break (D136).
 */
export const MUSIC_SETS = ['breaks', 'pausa', 'end'] as const;
export type MusicSet = (typeof MUSIC_SETS)[number];
/**
 * The sounds the engine plays by itself, each on or off from the console (D237): the drum's border clicks, the DJ
 * moves' risers, impacts and whooshes, the final-lap stinger, the Celebration's fanfare and impact, and a failed Check's
 * fanfare. Music sets stay out, and so does the chime: only «Anunci» rings it, by hand. The automatic voice cues and
 * their switch went on 5 Dec 2026 (the presenters say those lines themselves): a journal's `voices` key is ignored.
 */
export const AUTO_SOUNDS = ['drumTicks', 'djFx', 'finalLap', 'winFanfare', 'failFanfare'] as const;
export type AutoSound = (typeof AUTO_SOUNDS)[number];
export type AutoSounds = Record<AutoSound, boolean>;
export const isAutoSound = (value: unknown): value is AutoSound =>
  typeof value === 'string' && (AUTO_SOUNDS as readonly string[]).includes(value);
/** All on. */
export const AUTO_SOUNDS_DEFAULT: Readonly<AutoSounds> = Object.freeze(Object.fromEntries(AUTO_SOUNDS.map((k) => [k, true])) as AutoSounds);
/**
 * A settings object's sounds as a journal may carry them: `autoSounds` since D237; a journal from before has, instead,
 * the two switches the engine wrote then (it no longer writes or takes them).
 */
export interface SoundSettings {
  autoSounds?: Partial<AutoSounds> | null;
  /** Before D237: the final-lap stinger on or off. */
  finalLapStinger?: boolean;
  /** Before D237: the automatic voice cues on or off (D204), gone since 5 Dec 2026: read and ignored. */
  voicesOn?: boolean;
}
/**
 * A settings object's sounds: its own `autoSounds` (a key no longer known, as the voices' of before 5 Dec 2026, ignored),
 * else (a journal from before them) its `finalLapStinger`. Always a fresh object with every key.
 */
export function autoSoundsOf(settings: SoundSettings): AutoSounds {
  const own = settings.autoSounds ?? { finalLap: settings.finalLapStinger !== false };
  return { ...AUTO_SOUNDS_DEFAULT, ...Object.fromEntries(Object.entries(own).filter(([k, v]) => isAutoSound(k) && typeof v === 'boolean')) };
}

/**
 * The sound test's kinds (D229): one per volume slider that has a sound of its own, played in turn at that slider's
 * level so the tech sets the PA on the day. `master` scales them all and has no sound of its own;
 * `doors` plays Break music through the entrance slider (D366); `holdMusic` has no sound since the chiptune went (D366).
 */
export const SOUND_TEST_KINDS = [
  'songs', 'songsParlem', 'djFx', 'padFx', 'ticks', 'check', 'win', 'fail', 'finalLap', 'doors', 'intros', 'breaks',
  'pausa', 'throws', 'end', 'chime',
] as const satisfies readonly VolumeKey[];
export type SoundTestKind = (typeof SOUND_TEST_KINDS)[number];

/** The sets a break can play (D228: in the Descans the presenters pick the breaks' or Pausa's); each break starts on the first. */
export const BREAK_SETS = ['breaks', 'pausa'] as const satisfies readonly MusicSet[];
export type BreakSet = (typeof BREAK_SETS)[number];

/**
 * The songs played by hand for things thrown to and by the crowd: `throw` for a planned Throw (D138, "Llançament"),
 * `storm` for the corn-seed storm after the last round (D151). Each is the engine's setting (config.ts THROW.songs):
 * a track and the hook it starts from.
 */
export const THROW_SONGS = ['throw', 'storm'] as const;
export type ThrowSong = (typeof THROW_SONGS)[number];

/**
 * The console edits gain in dB. The protocol keeps the original quadratic fader travel, with 100 at unity
 * and the current mixer limited to +6 dB. Saved mixes identify the scale so old scene trims can be applied once. `songsParlem`
 * is the song under Parlem as a share of its full level (its default is the Parlem duck). `master` scales everything. `djFx`: the DJ moves' risers, impacts and
 * whooshes; `padFx`: the presenters' effects pad; `check`: the Check's revealed songs (✓, and ✗ through the broken tape); `win`: the Clear
 * fanfare, the victory track and the Winning song (played on, its Repeat); `fail`: the Failure fanfare and the error Hold music;
 * `finalLap`: the stinger; `intros`, `breaks`, `pausa`, `throws`, `doors`, `end`: those moments' music; `chime`: the
 * chime «Anunci» rings («Campaneta», 5 Dec 2026; the voice cues' «Veus» before, `voices`: RENAMED_VOLUME_KEYS).
 */
export const VOLUME_KEYS = [
  'master', 'songs', 'songsParlem', 'djFx', 'padFx', 'ticks', 'check', 'holdMusic', 'win', 'fail', 'finalLap',
  'intros', 'breaks', 'pausa', 'throws', 'doors', 'end', 'chime',
] as const;
export type VolumeKey = (typeof VOLUME_KEYS)[number];
export type Volumes = Record<VolumeKey, number>;
export const isVolumeKey = (value: unknown): value is VolumeKey =>
  typeof value === 'string' && (VOLUME_KEYS as readonly string[]).includes(value);

/**
 * Sliders that changed their key, old → new, as saved volumes still have them: a journal's settings, the Game plan's
 * `volumes` (the cloud's copy, the laptop's data/link/cloud-plan.json, the edition file). `voices` («Veus», the voice
 * cues and the chime that led them) became `chime` («Campaneta») on 5 Dec 2026, when the voices went and the chime
 * stayed for «Anunci»: the level the presenters set for it carries over.
 */
export const RENAMED_VOLUME_KEYS: Readonly<Record<string, VolumeKey>> = Object.freeze({ voices: 'chime' });

/**
 * Saved volumes in today's keys: a renamed key (RENAMED_VOLUME_KEYS) read as its new one, unless the new one is there
 * too; any other key kept as it is, for the caller's own check. A fresh object.
 */
export function currentVolumeKeys(volumes: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(volumes)) {
    const renamed = Object.hasOwn(RENAMED_VOLUME_KEYS, key) ? RENAMED_VOLUME_KEYS[key] : undefined;
    if (renamed === undefined) out[key] = value;
    else if (!Object.hasOwn(volumes, renamed)) out[renamed] = value;
  }
  return out;
}

/** Saved volumes (a journal's settings) as the sliders take them: today's keys (currentVolumeKeys) with a number each. */
export function knownVolumes(volumes: Readonly<Record<string, unknown>>): Partial<Volumes> {
  const out: Partial<Volumes> = {};
  for (const [key, value] of Object.entries(currentVolumeKeys(volumes))) if (isVolumeKey(key) && typeof value === 'number' && Number.isFinite(value)) out[key] = value;
  return out;
}

// Unmarked plans and journals used per-channel trims. Keep the old defaults for partial records and
// the cloud's historical factory-mix check. Never rewrite a journal just to change scales.
export const LEGACY_VOLUME_DEFAULTS: Readonly<Volumes> = Object.freeze({
  master: 100, songs: 100, songsParlem: 45, djFx: 100, padFx: 100, ticks: 100, check: 100, holdMusic: 100, win: 100,
  fail: 100, finalLap: 100, intros: 100, breaks: 100, pausa: 100, throws: 140, doors: 100, end: 100, chime: 100,
});

/** A held drum roll lands with a hit when let go after this long, else it fades out (D203; tuned by ear, U13). */
export const DRUMROLL_LAND_AFTER_SEC = 2;
/** The effects the presenters hold on the remote's D-pad (`padHold`, D203): the drum roll; U178 may add more. */
export const PAD_HOLD_EFFECTS = ['drumroll'] as const;
export type PadHoldEffect = (typeof PAD_HOLD_EFFECTS)[number];

/** The two-level buttons a console holds (`twoLevelHold`, D234): Parlem's press that escalates to Pausa (`hold`),
 * Aguanta's that escalates to Suspens (`stay`) and the Check's «Destapa», that escalates to «Seguides» (`reveal`, D368). */
export const TWO_LEVEL_BUTTONS = ['hold', 'stay', 'reveal'] as const;
export type TwoLevelButton = (typeof TWO_LEVEL_BUTTONS)[number];

/** The console's pads that hold the round while open (`padOpen`, Q33): the claim pad («Comprovar cartró», F8) and the
 * finalists' pad («Final a l'escenari», F74). */
export const CONSOLE_PADS = ['claim', 'finale'] as const;
export type ConsolePad = (typeof CONSOLE_PADS)[number];

/** Wire limit for old commands, journals and plans. Playback has a separate, lower ceiling. */
export const VOLUME_MAX: Readonly<Volumes> = Object.freeze(
  Object.fromEntries(VOLUME_KEYS.map((key) => [key, 150])) as Volumes,
);

/**
 * A slider's percent as decibels against its 100%: an audio taper, gain = (percent / 100)², so 50% is −12 dB,
 * 25% −24 dB, 10% −40 dB, 119% +3 dB, 140% +5.85 dB, 150% +7 dB; 0% is silence (−Infinity).
 */
export const volumeDb = (percent: number): number => (percent <= 0 ? -Infinity : 40 * Math.log10(percent / 100));

/** Inverse of volumeDb, including a true zero for silence. */
export const volumePercent = (db: number): number => 100 * 10 ** (db / 40);

export const FADER_MAX_DB = 6;
export const FADER_MAX_PERCENT = volumePercent(FADER_MAX_DB);

export type SavedVolumes = Partial<Volumes> & { scale?: 'unity' };

/** Per-channel scaling of pre-unity controls, in the protocol's quadratic travel.
 * Also used by the console when connected to an older Mac. */
export function legacyVolumeRatio(key: VolumeKey, parlem = LEGACY_VOLUME_DEFAULTS.songsParlem): number {
  switch (key) {
    case 'doors':
    case 'breaks':
    case 'end':
    case 'ticks':
    case 'win': return 10 ** (-6 / 40);
    case 'pausa': return 10 ** (-6 / 40) * parlem / 100;
    case 'intros': return 10 ** (-14 / 40);
    case 'check': return 10 ** (-2 / 40);
    default: return 1;
  }
}

function applyLevels(levels: Volumes, legacy: boolean): Volumes {
  // Convert the legacy mix before capping, since its background gain used the original Parlem value.
  const parlem = levels.songsParlem;
  for (const key of VOLUME_KEYS) {
    const ratio = legacy ? legacyVolumeRatio(key, parlem) : 1;
    levels[key] = Math.min(FADER_MAX_PERCENT, levels[key] * ratio);
  }
  return levels;
}

export const VOLUME_DEFAULTS: Readonly<Volumes> = Object.freeze(applyLevels({ ...LEGACY_VOLUME_DEFAULTS }, true));

/** Normalize once on read. New edits keep the original gain without reapplying scene trims. */
export function unityVolumes(saved: SavedVolumes): Volumes {
  const values = knownVolumes(saved);
  const legacy = saved.scale !== 'unity';
  return applyLevels({ ...(legacy ? LEGACY_VOLUME_DEFAULTS : VOLUME_DEFAULTS), ...values }, legacy);
}
