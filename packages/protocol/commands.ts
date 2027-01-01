// Commands a remote sends to the show engine: `{ v, type: 'cmd', cmd, reqId, ...fields }`.
// COMMANDS is the single source of truth: the engine checks every arriving command against it, and the
// TypeScript types below are derived from it, so a field can never be documented in one place and
// checked differently in another. docs/protocol.md explains each command.
import { COMMAND_VIAS, type CommandVia } from './activity.ts';
import {
  PROTOCOL_VERSION,
  PACE_LIMITS_SEC,
  PHONE_MOTION_MODES,
  SOUND_NAMES,
  CELEBRATION_MUSIC,
  CELEBRATION_CHOICES,
  isEffectSelection,
  type EffectSelection,
  AUTO_SOUNDS,
  BREAK_SETS,
  SOUND_TEST_KINDS,
  CARD_TYPE_ID_RE,
  PAD_HOLD_EFFECTS,
  TWO_LEVEL_BUTTONS,
  CONSOLE_PADS,
  SIDE_MAX,
  ROUND_KINDS,
  WIN_KINDS,
  REVIEW_OUTCOMES,
  VOLUME_KEYS,
  VOLUME_MAX,
  type ProtocolVersion,
  type VolumeKey,
} from './vocabulary.ts';

/** `integers`: a list of integers, each within `min`–`max`, 1 to `maxItems` long, no repeats. */
export type FieldType = 'string' | 'number' | 'boolean' | 'integer' | 'integers' | 'effects';
export interface FieldSpec {
  readonly type: FieldType;
  readonly optional?: boolean;
  readonly nullable?: boolean;
  readonly allowEmpty?: boolean;
  readonly min?: number;
  readonly max?: number;
  readonly maxLength?: number;
  readonly oneOf?: readonly string[];
  /** A string must match it. */
  readonly pattern?: RegExp;
  /** The longest list an `integers` field takes. */
  readonly maxItems?: number;
}

export const COMMANDS = Object.freeze({
  /** The show page's first click (browsers need a gesture to start audio). */
  unlock: {},
  /**
   * Ask for the next song. Rejected `busy` while a transition is running, and `nextBlocked` while a Suspense is on
   * (D133). Ends Parlem (D142), Aguanta (F41: it stops only the auto-advance) and the other Holds. During Pausa it ends
   * Pausa with that song's transition (D128).
   */
  next: {},
  /** Undo the last landing, or cancel the running Spin. Always ends in Hold. */
  back: {},
  /**
   * Enter (`on: true`), leave (`on: false`) or toggle (no `on`) the Hold. `duck` (default true) is Parlem: the
   * song ducks under the presenters' voices. `duck: false` is Aguanta (Stay): the song keeps playing at full volume.
   * In both nothing lands or advances by itself, and at its end the song starts again (a Repeat, Q7); Parlem never hands
   * over to Hold music by itself (U205). Sent while holding, `duck` switches between the two in place; `on: false` releases, and so does `next`
   * from Parlem or Aguanta (F41: Aguanta stops only the auto-advance). With no song (Hold music, the fail music, a bed), `on: false` only
   * ends Parlem (D347): the music plays on and the show is `idle` until `next` (the console's «Reprèn» sends `next` there). In a Celebration, Parlem ducks its music (D117). In a Check
   * under review (D118) it switches Parlem on or off in place: the round stays in the Check's Hold, nothing lands.
   * «Anunci» (5 Dec 2026): with Parlem's chime switch on (the state's `announce`, `setAnnounce`), a `hold` that turns
   * Parlem on (from off, or from Aguanta) also rings the chime over the ducked music, on its own slider (`chime`). While
   * the chime rings (the state's `chime`) Parlem's tap off still lets Parlem go, and fades the chime out (the user, 7 Dec
   * 2026: "i should be able to toggle off at any point, even before the chime finihes"); Aguanta's switches the Hold and
   * lets it ring on.
   */
  hold: {
    silent: { type: 'boolean', optional: true }, on: { type: 'boolean', optional: true }, duck: { type: 'boolean', optional: true },
    /** A keypad closing can only undo its own successful Hold request. */
    ifPadHold: { type: 'string', optional: true, maxLength: 256 },
  },
  /**
   * Parlem's chime switch, «Anunci» (the user, 5 Dec 2026: "while not in a round, every time we click parlem, we want the
   * chime ... In case they dont want the chime, can you add a small switch ... that enables/disables the chime"): on,
   * Parlem's button reads «Anunci» and turning Parlem on rings the chime (`hold`). One switch for every console and the
   * remote (the state's `announce`). It comes back to its default whenever the scene crosses between a round (its intro,
   * play, a Check, a Celebration) and not (the doors, the Break, the end), and at every round's intro: on outside a
   * round, off in one (`announceDefault`). D234's lock on Parlem's button holds it too. Not journaled, as Parlem isn't:
   * a restarted show starts from its scene's default.
   */
  setAnnounce: { on: { type: 'boolean' } },
  /**
   * Suspense: start the next song's transition and hold it open (`on: true`, or no `on` when none is open):
   * the playing song repeats its phrase while the build intensifies over it, and the drum hovers over a few
   * pending songs as each is teased. Release it (`on: false`, or no `on`) and the song lands on the next bar; it
   * releases by itself after about 30 s. Never started automatically. Next doesn't release it (D133).
   * `cancel: true` with `on: false` lands nothing: the build backs out and fades, and the song is back where the
   * Suspense started, in Aguanta (B still held, A let go: D144) or playing (manual advance, B let go early: D145).
   */
  suspense: { on: { type: 'boolean', optional: true }, cancel: { type: 'boolean', optional: true } },
  /**
   * The Pace («Ritme», Q35). `pace` (seconds, clamped to PACE_LIMITS_SEC) and/or `delta` pick it by hand: it stays until
   * the presenters change it, across rounds and Breaks, with no Drift nudge. `auto: true` is «Auto»: the engine's Pace,
   * the default (PACE.defaultSec) at every round, nudged to recover the Drift in the early and mid Phases; it takes no
   * `pace` or `delta`. `auto: false` alone keeps the Pace Auto was using, by hand.
   */
  setPace: {
    pace: { type: 'number', optional: true, min: 1, max: 600 },
    delta: { type: 'number', optional: true, min: -PACE_LIMITS_SEC[1], max: PACE_LIMITS_SEC[1] },
    auto: { type: 'boolean', optional: true },
  },
  setGame: {
    autoAdvance: { type: 'boolean', optional: true },
    /** The remote's shake gesture on or off (D148), the same on every console. The engine only keeps it. */
    remoteShake: { type: 'boolean', optional: true },
    checkTalkAuto: { type: 'boolean', optional: true },
    lineMusic: { type: 'string', oneOf: CELEBRATION_CHOICES, optional: true },
    bingoMusic: { type: 'string', oneOf: CELEBRATION_CHOICES, optional: true },
    fxUp: { type: 'effects', optional: true },
    fxRight: { type: 'effects', optional: true },
    fxDown: { type: 'effects', optional: true },
    fxLeft: { type: 'effects', optional: true },
    /** The phones' «LÍNIA!»/«QUINA!» over a card that completes one (GameSettings.announceWins, default true). The engine
     * only keeps and journals it. */
    announceWins: { type: 'boolean', optional: true },
    phoneMotion: { type: 'string', oneOf: PHONE_MOTION_MODES, optional: true },
    /** The safety net on or off (GameSettings.safetyNet, D366, default true): music back after an unasked silence. */
    safetyNet: { type: 'boolean', optional: true },
    /** Every round's Shuffle with its show, or only the night's first (GameSettings.shuffleEveryRound, default true). */
    shuffleEveryRound: { type: 'boolean', optional: true },
  },
  /** The sound test (D229): plays `kind` on a loop at its slider's level (`setVolume` moves it live); null ends it.
   * Only before the first round's intro (scene `before`), with nothing playing; any scene change ends it. Not journaled. */
  soundTest: { kind: { type: 'string', oneOf: SOUND_TEST_KINDS, nullable: true } },
  /** One of the sounds the engine plays by itself on or off (D237, AUTO_SOUNDS); journaled with the settings. */
  setAutoSound: { key: { type: 'string', oneOf: AUTO_SOUNDS }, on: { type: 'boolean' } },
  /**
   * A two-level button held on a console (D234): `on: true` on its press, `on: false` on its release (a Wii's held B or
   * −/+ counts as its console's). The engine keeps one holder in the state (`twoLevelHeld`), so the other consoles show
   * that button locked until it's let go; another console's press meanwhile is refused `busy`, and its release ignored.
   * The holder is the relay's `from`. It also clears when the holder disconnects, and after TWO_LEVEL.timeoutSec. Not
   * journaled.
   */
  twoLevelHold: { button: { type: 'string', oneOf: TWO_LEVEL_BUTTONS }, on: { type: 'boolean' } },
  /**
   * A console's claim pad or finalists' pad is open (`pad`), or closed (`pad: null`), Q33: the pad holds the round (its
   * Aguanta, F8, F74), so `next` and opening a Suspens (`suspense` on, whose let-go lands) are refused (`padOpen`) from
   * every console until it closes, and the consoles grey «Següent»; in play, letting the round's Hold go (`hold` off) is
   * refused (`padOpen`) from every other console, whose button of that Hold shows locked («la manté Tauleta»), while
   * switching it between Parlem and Aguanta still works. `ready`: its big button can send now («Comprovar el #57» with a
   * number typed; «Començar final» with enough finalists); default true. The engine keeps one open pad in the state
   * (`padOpen`), its holder the relay's `from`; another console's while one is open is refused `busy` (it asks again once
   * the state shows none). It clears when that console closes it or disconnects, and after PAD_OPEN.timeoutSec unless the
   * console says it again (it does, every CONSOLE.padOpen.refreshMs). Not journaled.
   */
  padOpen: { pad: { type: 'string', oneOf: CONSOLE_PADS, nullable: true }, ready: { type: 'boolean', optional: true } },
  /**
   * Press the open pad's big button on the console that holds it (Q34): the Wii remote on the Mac app (or on another
   * console) has no pad of its own, so its A asks the pad's console to run the press its own A would (`padOpen.presses`
   * counts them). Refused `invalid` with no pad open, `notReady` while its big button can't send. Not journaled.
   */
  padPress: {},
  /** Wii HOME asks one console to open or dismiss Comprovar. No card numbers or automatic submission. */
  toggleClaimPad: {},
  /**
   * An effect held on the remote's D-pad (D203), or the tablet's plan B: `on: true` starts it (or updates its
   * `intensity`, 0–1, from the shakes while held), `on: false` lets go. The drum roll plays on the music's beat while
   * held; let go after DRUMROLL.landAfterSec it lands with a hit on the next beat, sooner it stops smoothly.
   */
  padHold: {
    effect: { type: 'string', oneOf: PAD_HOLD_EFFECTS },
    on: { type: 'boolean' },
    intensity: { type: 'number', optional: true, min: 0, max: 1 },
  },
  /**
   * One volume slider (D139), applied at once and kept in the Game's settings (`game.volumes`). The engine journals
   * the volumes in `settings.changed` once the sliders have been still for a second, so a drag is one entry.
   */
  setVolume: { key: { type: 'string', oneOf: VOLUME_KEYS }, percent: { type: 'number', min: 0, max: Math.max(...Object.values(VOLUME_MAX)) } },
  /** A claimed Line passed its Check: the Phase starts climbing towards the Bingo. A manual override for when
   * no Check was run (a valid Line's cue confirms it by itself); allowed in play and in the Celebration. */
  confirmLine: {},
  /** Opt this Game into following anonymous phone card numbers. Pausing keeps the current list. */
  setLiveCards: { targetGame: { type: 'string', maxLength: 100 }, on: { type: 'boolean' } },
  /** Cards in play for the whole game, as ranges ("1-180, 200-215, 400-460"); empty clears them. */
  setCardsInPlay: { ranges: { type: 'string', allowEmpty: true, maxLength: 2000 } },
  /**
   * Add cards to the cards in play (D234's «Cartrons venuts»), as ranges like `setCardsInPlay`'s: the engine merges
   * them, so two consoles adding at once keep both. A number that isn't printed refuses the whole add as `invalid`
   * (`detail`: those numbers, as ranges); numbers already in play are fine, and the state's `cards.lastAdd` says which
   * they were. Journaled as `cards.set` with the merged list.
   */
  addCardsInPlay: { ranges: { type: 'string', maxLength: 2000 } },
  /**
   * Take cards out of the cards in play («Cartrons venuts»' «Treu»: a card entered by mistake), as ranges like
   * `addCardsInPlay`'s: the engine takes out only the typed ones, so two consoles at once keep each other's changes. A
   * number that isn't printed refuses the whole command as `invalid` (`detail`: those numbers, as ranges); numbers not in
   * play are fine, and the state's `cards.lastRemove` says which were taken out and which weren't in. Journaled as
   * `cards.set` with what is left ("" once none are), only when something was taken out.
   */
  removeCardsInPlay: { ranges: { type: 'string', maxLength: 2000 } },
  /** Run the round's public, tie-free Shuffle (scene `roundStart`, `shuffle.scheduled`); the scene becomes
   * `play` when it ends, and the first Next waits for it. Without `number`/`kind`: the introduced round's
   * (`roundIntro`), else the next one. */
  newRound: {
    number: { type: 'integer', optional: true, min: 1, max: 20 },
    kind: { type: 'string', optional: true, oneOf: ROUND_KINDS },
    /** The printed card type the round plays (the plan round's `cardType`). Default: the introduced round's, else
     * defaultCardType(kind). */
    cardType: { type: 'string', optional: true, maxLength: 24, pattern: CARD_TYPE_ID_RE },
    /** The card's side the round plays (the plan round's `side`, D178): its pool is the Queue's songs, its lines count.
     * Default: the introduced round's, else 1. */
    side: { type: 'integer', optional: true, min: 1, max: SIDE_MAX },
  },
  /** Silence everything at once. Position is kept and the state becomes `idle`. */
  panic: {},
  /** Play a sound effect or a stinger. */
  sfx: { name: { type: 'string', oneOf: SOUND_NAMES } },
  /** Force the next transition's recipe (testing). */
  overrideNextRecipe: { recipe: { type: 'string', optional: true, nullable: true } },
  /** Ask for a fresh `state` event. */
  getState: {},
  /** Ask for the current Game's journal from entry `fromSeq` on (all of it without `fromSeq`); answered by a
   * `journal.entries` event. The cloud link uses it to fill in entries it missed. */
  getJournal: { fromSeq: { type: 'integer', optional: true, min: 1 } },
  /** PRIVATE: the round's songs still to come, in the Queue's order, for the tablet's "Futur" tab behind "Mirar el
   * futur" (D162, D170). Answered by an `upcoming` event; never in the state, so the order travels only when asked. */
  getUpcoming: {},
  /**
   * Plan B: resume a round by hand on a show page with no journal (a replacement laptop, offline). The seeded
   * Shuffle rebuilds the round's Queue from its seed; the fields are the state's `resume` token. With
   * `shuffleAttempts` or `lastSongId`, a Queue that doesn't match (other cards in play, a mistyped seed or
   * position) is refused as `cannotResume` instead of resumed wrongly.
   */
  resumeAt: {
    recovery: { type: 'string', optional: true, maxLength: 14200 },
    round: { type: 'integer', min: 1, max: 20 },
    kind: { type: 'string', oneOf: ROUND_KINDS },
    shuffleSeed: { type: 'integer', min: 0, max: 4294967295 },
    position: { type: 'integer', min: -1, max: 999 },
    lineConfirmedFrom: { type: 'integer', optional: true, nullable: true, min: 0, max: 999 },
    lastSongId: { type: 'integer', optional: true, nullable: true, min: 1 },
    shuffleAttempts: { type: 'integer', optional: true, nullable: true, min: 0 },
    /** The round's card type (the token's; default defaultCardType(kind)): the Queue depends on it. */
    cardType: { type: 'string', optional: true, maxLength: 24, pattern: CARD_TYPE_ID_RE },
    /** The round's side (the token's `-C<n>`; default 1): the Queue is a Shuffle of its pool. */
    side: { type: 'integer', optional: true, min: 1, max: SIDE_MAX },
  },

  // ---- the show flow (docs/protocol.md › Scenes) ----
  /** Introduce the next round (scene `roundStart`): its name on screen (its prizes on phones; none on the projector for
   * now, D311), its intro music on. No Queue yet: `newRound` runs the Shuffle. `welcome` (only at the doors): open the
   * night with its Welcome, the first step of that round's intro; the same command without it goes on to the prizes
   * (`number` and the rest default to that round's). */
  roundIntro: {
    number: { type: 'integer', optional: true, min: 1, max: 20 },
    kind: { type: 'string', optional: true, oneOf: ROUND_KINDS },
    /** The printed card type the round plays (the plan round's `cardType`; default defaultCardType(kind)). */
    cardType: { type: 'string', optional: true, maxLength: 24, pattern: CARD_TYPE_ID_RE },
    /** The card's side the round plays (the plan round's `side`; default 1). */
    side: { type: 'integer', optional: true, min: 1, max: SIDE_MAX },
    /** The night's first intro opens with the Welcome: no round named and no prizes yet. */
    welcome: { type: 'boolean', optional: true },
  },
  /**
   * The presenters reveal a round's prizes (GamePlan.prizeReveal): phones may show its bundles from now on. With
   * `perRound` a round is also revealed as it is introduced (`roundIntro`); with `allSecret` only by this.
   */
  revealPrizes: { round: { type: 'integer', min: 1, max: 20 } },
  /** A player claims a Line or the Bingo for a card, or in the Desgraciat round to be the last card standing
   * (`kind` defaults to what the Phase is climbing towards; a kind the round can't be won by is `invalid`).
   * Enters the Hold (cancelling a Spin like Hold does), queues the Claim and puts its Check on screen when none is,
   * nothing revealed (the first reveal waits for a press). A card number that isn't printed refuses the whole claim
   * as `unknownCard` (D126), privately: nothing is journaled; the rejection's `detail` lists the unknown numbers,
   * comma-separated ("999,1204"). */
  claim: {
    /** One card. Exactly one of `cardId` and `cardIds`. */
    cardId: { type: 'integer', optional: true, min: 1, max: 9999 },
    /** Several cards from the claim pad (D110): one Claim each, checked in turn in this order. */
    cardIds: { type: 'integers', optional: true, min: 1, max: 9999, maxItems: 10 },
    kind: { type: 'string', optional: true, oneOf: WIN_KINDS },
  },
  /** (Re)start a queued Claim's Check from the start, nothing revealed: a re-check after Back, or another order. A
   * Claim under review goes on with `reviewEnd { outcome: 'continue' }` instead, from where it was (D121). */
  checkStart: { claimId: { type: 'string', maxLength: 40 } },
  /**
   * The presenter-paced Check (D107): the tap, or the Wii's A. `step` is the index the press expects, so two consoles
   * and the Wii pressing at once reveal once: `step` = the next song's index reveals it (in the card's grid order,
   * its song from the hook on, broken after ~2 s for a ✗); once the reveals stop (the last song, or the first ✗), `step` = the revealed
   * count is the cue (a pass: valid; a fail: the fail moment); with `celebrationNext`, its own `{ claimId, step }`
   * starts the shared Celebration. Any other press is ignored, silently.
   */
  checkNext: { claimId: { type: 'string', maxLength: 40 }, step: { type: 'integer', min: 0, max: 20 } },
  /**
   * "Enrere" inside a Check (D127, D134): a single press steps back one revealed song. `step` is the index of the last
   * revealed song, the mark it removes (any other value is ignored, silently, as with `checkNext`). The previous
   * song's snippet replays (at none, the music from before the Check comes back up), and that Check's automatic
   * reveal turns off, for that Check only. Only while revealing: not under review, not after the cue. Step -1 explicitly discards a card with no marks,
   * so a delayed duplicate undo of mark zero can never discard it.
   */
  checkBack: { claimId: { type: 'string', maxLength: 40 }, step: { type: 'integer', min: -1, max: 20 } },
  /** Reveal in a row while on (the Wii's A held, or the tablet's toggle), through the cue (its fanfare or fail
   * moment) and no further (D117). It never makes a card's first reveal once the card entered by itself (after an
   * earlier card's cue): that one waits for a press. With it off, each press reveals one song, then the cue. */
  checkAuto: { on: { type: 'boolean' } },
  /** "Revisió manual": put a queued or running Check under review any time before its cue (D118–D120). No fanfare
   * or effect, and whatever was playing goes on (its level is U78); the Claim is `reviewing`, and the round waits in
   * its Check until `reviewEnd`. A Pausa comes only by hand, as usual. */
  checkReview: { claimId: { type: 'string', maxLength: 40 } },
  /**
   * End a Review (D121): `continue` its Check from where it was; `win` or `lose` it by hand, skipping the reveals
   * left, straight to that cue (the fanfare and Celebration, or the fail moment), even against the card (a PRIVATE
   * warning says so; the one exception to "the Check decides", and only from a Review); or `discard` it, with no
   * fanfare and no failure music: the next Claim's Check, else the round in Parlem (Hold reason `discarded`).
   */
  reviewEnd: { claimId: { type: 'string', maxLength: 40 }, outcome: { type: 'string', oneOf: REVIEW_OUTCOMES } },
  /** Set or edit a Winner's name and notes (PRIVATE), at any time. An empty string clears one. */
  winnerAdd: {
    targetGame: { type: 'string', maxLength: 100 },
    version: { type: 'integer', min: 0 },
    round: { type: 'integer', min: 1, max: 99 },
    cardId: { type: 'integer', min: 1, max: 99999 },
    kind: { type: 'string', oneOf: WIN_KINDS },
    name: { type: 'string', optional: true, allowEmpty: true, maxLength: 80 },
  },
  winnerArchive: {
    targetGame: { type: 'string', maxLength: 100 },
    version: { type: 'integer', min: 0 },
    claimId: { type: 'string', maxLength: 40 },
    remove: { type: 'boolean' },
  },
  winnerInfo: {
    targetGame: { type: 'string', maxLength: 100, optional: true },
    delivered: { type: 'boolean', optional: true },
    claimId: { type: 'string', maxLength: 40 },
    name: { type: 'string', optional: true, allowEmpty: true, maxLength: 80 },
    notes: { type: 'string', optional: true, allowEmpty: true, maxLength: 500 },
  },
  /** Change the Celebration's music without blocking anything. */
  celebrationMusic: { choice: { type: 'string', oneOf: CELEBRATION_MUSIC } },
  /** After a Bingo's Celebration: the Interval (it also starts by itself after a while). */
  interval: {},
  /** The playing music set (breaks, Pausa, end) moves on to its next track, with its usual transition on the
   * playing track's next downbeat. Only while one plays (state `intervalMusic`). */
  intervalSkip: {},
  /** The playing music set goes back to the track that played before this one since the set started in this scene (a
   * Break, the doors, the end; a set picked again in the same Break goes on from its own), with the same transition as
   * `intervalSkip`. Only when the state's `intervalMusic.track.previous` is true, else `invalid`. */
  intervalBack: {},
  /** Switch between Background music (pausa) and the regular playlist (breaks) at the doors, in a Break or at the end.
   * During a show Pause the selection affects its player only. Silence leaves saved playback intact. */
  intervalSet: { set: { type: 'string', oneOf: [...BREAK_SETS, 'silent'] as const } },
  /** In a break, when it ends (the user's F31): its guide countdown's end (`interval.guideEndMs`), epoch ms, which the
   * consoles move by minutes or set to a clock time. After the break's start and within INTERVAL_END_MAX_SEC of it, else
   * `invalid`. Journaled (`interval.end`); a later Plan change keeps it. Rounds still start by hand. */
  intervalEnd: { endMs: { type: 'number', min: 0 } },
  /**
   * "Llançament", the throw song (D138), at full volume while the break music fades out. A tap (no `restart`)
   * starts it from its throw hook, stops it while it plays, and resumes it where it stopped; `restart: true` (a long
   * press) plays it again from the hook. The break music fades back when it ends or stops. Between rounds only.
   */
  throw: { restart: { type: 'boolean', optional: true } },
  /**
   * The corn-seed storm (D151): its song by hand, right from its drop, louder than the songs, over the scene's music,
   * which fades under it and back after. The same taps as `throw` (it replaces a throw song playing). In the night's
   * last round (its play, where it also puts the round in a Hold so nothing lands unheard, and its Check) and after
   * the Game (D155).
   */
  storm: { restart: { type: 'boolean', optional: true } },
  /**
   * The Desgraciat's finale (D161, D166–D172), in place of its public Check: the finalists the presenters entered, in
   * order, as the whole set (2–20 to start it; then a removal or a card brought back sends the set again). A number
   * that isn't printed is `unknownCard`; a card of another type, or one not in the set yet that has already fallen,
   * is `invalid` (D168: the console shows it privately first). Without `cardIds` the finale is called off. A removal
   * that leaves one standing makes that one the winner. Only in a Desgraciat round's `play`.
   */
  finale: { cardIds: { type: 'integers', optional: true, min: 1, max: 9999, maxItems: 20 } },
  /** The presenters' cue once the finale has its winners (D169: the fanfare waits for it): the Celebration starts. */
  finaleCue: {},
  /** The end of the Game (scene `after`). */
  endGame: {},
  /**
   * Pausa: on, off, or toggle (no `on`). Available at any time (D128). It saves the playback in progress and plays
   * the Pausa music; "Tornem de seguida" shows on the projector and phones only during a round, a Check or a
   * Celebration (D135, `pause.overlay`). Off: what was playing resumes exactly where it was, fading in, under Parlem
   * where the scene has Parlem (Hold reason `pause`). Next during Pausa ends it with a transition instead.
   */
  pause: { on: { type: 'boolean', optional: true } },

  // ---- rehearsal test runs only (TEST_COMMANDS): never on the night ----
  /**
   * The show page reloads itself with `fresh=1`, its other URL params kept (`autostart=1`…): a new Game, whose start
   * overlay asks for the click as usual. The old Game's journal stays. Also on a page still waiting for its click.
   */
  testReset: {},
  /** Prepare a rehearsal shuffle without entering the round. */
  testPreview: { round: { type: 'integer', min: 1, max: 20 } },
  /**
   * Jump to a moment of the night, in the same Game (the cards in play, the settings and the volumes stay). From any
   * scene, whatever plays first stops silently, as with Panic, and the show flow is cleared (Check, Claims, Celebration,
   * Interval, intro, Shuffle, finale); every other command waits as `busy` until the jump lands, once the audio has let
   * go (TEST_JUMP.settleSec). Round `round` is the Game plan's (its kind, card type and side), else a normal round on the
   * default card type. Without `songs`: its intro, as `roundIntro` does. With `songs`: that round in play on a fresh
   * Shuffle with its first `songs` songs counted, as `resumeAt` at position `songs − 1` does (0: none yet), in Hold music
   * until Next; more songs than its Queue has is `invalid`.
   */
  testJump: {
    preview: { type: 'string', optional: true, maxLength: 180 },
    round: { type: 'integer', min: 1, max: 20 },
    songs: { type: 'integer', optional: true, min: 0, max: 999 },
    /** Rehearse a real claim on the landing that completes this card, in place of a fixed song count. */
    check: { type: 'string', optional: true, oneOf: ['line', 'bingo'] },
    cardId: { type: 'integer', optional: true, min: 1, max: 9999 },
  },
} as const satisfies Record<string, Record<string, FieldSpec>>);

type Specs = typeof COMMANDS;
export type CommandName = keyof Specs;
export const COMMAND_NAMES = Object.keys(COMMANDS) as CommandName[];

/**
 * The rehearsal test tools: never on the night. The relay forwards them only when it runs with `--test`, and never from
 * the cloud link's socket (the cloud's consoles); the show page acts on them only after its relay said
 * `relay.mode { test: true }`. docs/protocol.md › Commands › Test runs.
 */
export const TEST_COMMANDS = ['testReset', 'testJump', 'testPreview'] as const satisfies readonly CommandName[];
export type TestCommandName = (typeof TEST_COMMANDS)[number];
/** Whether `cmd` (untrusted) names one of the test tools (TEST_COMMANDS). */
export const isTestCommand = (cmd: unknown): cmd is TestCommandName => (TEST_COMMANDS as readonly unknown[]).includes(cmd);

// ---- types derived from the specs ------------------------------------------------------------------
type ValueOf<F extends FieldSpec> = F extends { oneOf: readonly (infer O)[] }
  ? O
  : F['type'] extends 'effects'
    ? EffectSelection
  : F['type'] extends 'integers'
    ? number[]
  : F['type'] extends 'boolean'
    ? boolean
    : F['type'] extends 'number' | 'integer'
      ? number
      : string;
type FieldValue<F extends FieldSpec> = F extends { nullable: true } ? ValueOf<F> | null : ValueOf<F>;
type OptionalKeys<S> = { [K in keyof S]: S[K] extends { optional: true } ? K : never }[keyof S];
type RequiredKeys<S> = Exclude<keyof S, OptionalKeys<S>>;
type Flatten<T> = { [K in keyof T]: T[K] } & {};
type FieldsOf<S extends Record<string, FieldSpec>> = Flatten<
  { [K in RequiredKeys<S>]: FieldValue<S[K]> } & { [K in OptionalKeys<S>]?: FieldValue<S[K]> }
>;

/** The fields each command carries besides the envelope, for example `CommandFields['setPace']`. */
export type CommandFields = { [C in CommandName]: FieldsOf<Specs[C]> };

/** The envelope every command carries. */
export interface CommandEnvelope<C extends CommandName = CommandName> {
  v: ProtocolVersion;
  type: 'cmd';
  cmd: C;
  /** A time-sensitive tablet action, stamped in the show's clock from its last synchronized snapshot. */
  press?: { revision: number; atMs: number };
  /** Any unique string; a rejection quotes it back. */
  reqId: string;
  /** The sender's clientId, stamped by the relay on every command it forwards (it overwrites one a console sets, so a
   * console can't speak for another); absent on the show page's own commands. */
  from?: string;
}

/** A checked command, as a discriminated union on `cmd`: `switch (command.cmd)` narrows its fields. */
export type Command = { [C in CommandName]: Flatten<CommandEnvelope<C> & CommandFields[C]> }[CommandName];
/** One command by name, for example `CommandOf<'setPace'>`. */
export type CommandOf<C extends CommandName> = Extract<Command, { cmd: C }>;

export type CommandCheck =
  | { ok: true; command: Command }
  | { ok: false; error: string; reqId: string | null; cmd: string | null };

const ENVELOPE_KEYS = new Set(['v', 'type', 'cmd', 'reqId', 'from', 'press']);
/** The longest `from` (a clientId) a command may carry. */
export const COMMAND_FROM_MAX_LENGTH = 200;
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object';

/** Check a command as it arrives: right version, known command, known fields of the right type. Never throws. */
export function checkCommand(message: unknown): CommandCheck {
  if (!isRecord(message)) return { ok: false, error: 'not an object', reqId: null, cmd: null };
  const reqId = typeof message.reqId === 'string' ? message.reqId : null;
  const cmd = typeof message.cmd === 'string' ? message.cmd : null;
  const fail = (error: string): CommandCheck => ({ ok: false, error, reqId, cmd });
  if (message.v !== PROTOCOL_VERSION) return fail(`protocol version ${String(message.v)} (expected ${PROTOCOL_VERSION})`);
  if (message.type !== 'cmd') return fail('type must be "cmd"');
  if (!reqId) return fail('missing reqId');
  const press = message.press;
  if (press !== undefined && (!isRecord(press) || Object.keys(press).length !== 2 ||
      !Number.isSafeInteger(press.revision) || !Number.isFinite(press.atMs))) return fail('invalid press');
  if (message.from !== undefined && (typeof message.from !== 'string' || !message.from || message.from.length > COMMAND_FROM_MAX_LENGTH)) return fail('from must be a clientId');
  if (!cmd || !Object.hasOwn(COMMANDS, cmd)) return fail(`unknown command ${String(cmd)}`);
  const spec: Readonly<Record<string, FieldSpec>> = COMMANDS[cmd as CommandName];
  for (const key of Object.keys(message)) {
    if (!ENVELOPE_KEYS.has(key) && !Object.hasOwn(spec, key)) return fail(`unexpected field ${key}`);
  }
  for (const [key, field] of Object.entries(spec)) {
    const value = message[key];
    if (value === undefined) {
      if (field.optional) continue;
      return fail(`missing ${key}`);
    }
    if (value === null) {
      if (field.nullable) continue;
      return fail(`${key} may not be null`);
    }
    const error = fieldError(key, field, value);
    if (error) return fail(error);
  }
  const error = REFINE[cmd as CommandName]?.(message);
  if (error) return fail(error);
  return { ok: true, command: message as Command };
}

/** The prefix of a console's id through the cloud: the cloud stamps `cloud:<that console's hello clientId>`. */
export const CLOUD_FROM_PREFIX = 'cloud:';
const PLAIN_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** Whether `value` is a cloud console's id: `cloud:` and a plain id (1–64 of `[A-Za-z0-9_-]`). */
export function isCloudConsoleId(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(CLOUD_FROM_PREFIX) && PLAIN_ID_RE.test(value.slice(CLOUD_FROM_PREFIX.length));
}

/**
 * The relay's stamp on a command it forwards to the show (D234): `from` becomes the sender's clientId, replacing one the
 * sender set, so a console can't speak for another; a sender without a usable clientId leaves none. The one exception
 * (`viaCloud`: the command came on the cloud link's socket): a `from` the cloud stamped, `cloud:` and a plain id
 * (`isCloudConsoleId`), is kept, so each console through the cloud is its own sender. Any other `from` there is replaced by
 * the link's clientId, and on every other socket even a `cloud:` one is replaced, so no LAN console can pose as a cloud one.
 */
export function stampCommandFrom(message: Record<string, unknown>, clientId: string, options: { viaCloud?: boolean } = {}): void {
  if (options.viaCloud && isCloudConsoleId(message.from)) return;
  delete message.from;
  if (clientId && clientId.length <= COMMAND_FROM_MAX_LENGTH) message.from = clientId;
}

/** Rules across a command's fields, which the per-field specs can't say. */
const REFINE: Partial<Record<CommandName, (message: Record<string, unknown>) => string | null>> = {
  testJump: (m) => m.preview !== undefined && m.songs === undefined ? 'only a song jump uses a preview'
    : (m.check === undefined) !== (m.cardId === undefined) || (m.check !== undefined && m.songs !== undefined)
    ? 'testJump needs both check and cardId instead of songs' : null,
  claim: (m) => ((m.cardId === undefined) === (m.cardIds === undefined) ? 'claim needs exactly one of cardId and cardIds' : null),
  setPace: (m) => (m.auto === true && (m.pace !== undefined || m.delta !== undefined) ? 'setPace: auto takes no pace or delta' : null),
  // Each slider's own highest percent (D157).
  setVolume: (m) => {
    const max = VOLUME_MAX[m.key as VolumeKey];
    return typeof m.percent === 'number' && m.percent > max ? `percent must be ≤ ${max} for ${String(m.key)}` : null;
  },
};

function fieldError(key: string, field: FieldSpec, value: unknown): string | null {
  switch (field.type) {
    case 'boolean':
      return typeof value === 'boolean' ? null : `${key} must be a boolean`;
    case 'string':
      if (typeof value !== 'string' || (!value && !field.allowEmpty)) return `${key} must be a non-empty string`;
      if (field.maxLength != null && value.length > field.maxLength) return `${key} is too long`;
      if (field.pattern && !field.pattern.test(value)) return `${key} has the wrong format`;
      return field.oneOf && !field.oneOf.includes(value) ? `${key} must be one of ${field.oneOf.join(', ')}` : null;
    case 'effects':
      return isEffectSelection(value) ? null : `${key} must be an effect name or a non-empty list of distinct effects`;
    case 'integers': {
      if (!Array.isArray(value) || !value.length) return `${key} must be a non-empty list of integers`;
      if (field.maxItems != null && value.length > field.maxItems) return `${key} has more than ${field.maxItems} items`;
      for (const item of value) {
        const error = fieldError(`${key} item`, { ...field, type: 'integer' }, item);
        if (error) return error;
      }
      return new Set(value).size === value.length ? null : `${key} repeats an item`;
    }
    case 'number':
    case 'integer': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return `${key} must be a number`;
      if (field.type === 'integer' && !Number.isInteger(value)) return `${key} must be an integer`;
      if (field.min != null && value < field.min) return `${key} must be ≥ ${field.min}`;
      if (field.max != null && value > field.max) return `${key} must be ≤ ${field.max}`;
      return null;
    }
  }
}

/**
 * The arguments after `cmd` for `makeCommand` and for any wrapper around it: the fields, which may be left
 * out when the command has no required field. `send<C extends CommandName>(cmd: C, ...args: CommandArgs<C>)`.
 */
export type CommandArgs<C extends CommandName> = {} extends CommandFields[C] ? [fields?: CommandFields[C]] : [fields: CommandFields[C]];

/**
 * Build a command with a fresh `reqId`. Remotes use this so they always send a valid, versioned message;
 * the fields are typed per command (`makeCommand('setPace', { pace: 14 })`).
 */
export function makeCommand<C extends CommandName>(cmd: C, ...[fields]: CommandArgs<C>): CommandOf<C> {
  return { v: PROTOCOL_VERSION, type: 'cmd', cmd, reqId: newReqId(), ...fields } as unknown as CommandOf<C>;
}

let counter = 0;
/**
 * A unique request id: `<prefix>-<time>-<counter>`, and `-<via>` after it when the sender knows how the person gave
 * the command (a tap, a key, the Wii remote, a media key, the Mac app's own button: the activity log's `via`, read
 * back with reqIdVia). The via rides in the id rather than in a field of its own so no command check changes: an
 * engine or cloud of any age takes it. Consoles read a sender's label from the part before the first dash, which
 * the via never touches.
 */
export function newReqId(prefix = 'r', via?: CommandVia): string {
  counter = (counter + 1) % 1e6;
  const id = `${prefix}-${Date.now().toString(36)}-${counter}`;
  return via ? `${id}-${via}` : id;
}

const VIA_SET: ReadonlySet<string> = new Set(COMMAND_VIAS);
/** How the command with this reqId was given (newReqId's `via`), or null when its sender didn't say. */
export function reqIdVia(reqId: string | null | undefined): CommandVia | null {
  if (typeof reqId !== 'string') return null;
  const last = reqId.slice(reqId.lastIndexOf('-') + 1);
  return reqId.includes('-') && VIA_SET.has(last) ? (last as CommandVia) : null;
}
