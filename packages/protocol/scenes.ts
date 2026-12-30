// The show flow's scene rules: which command each scene accepts (docs/protocol.md › Scenes). Pure, and shared:
// the show engine rejects any other command as `wrongScene`, and remotes (the console) grey out the same ones. The table is the agreed one, plus three rules that keep
// today's commands working, and one the user asked for:
//   - `before` (the doors) plays no song: no Queue exists before a round's public Shuffle (R1-Q1), so Next, Enrere,
//     Aguanta and Suspens are refused there (Parlem only ducks the doors' music, Q13). The night starts only with
//     `roundIntro` (D304), then its Shuffle.
//   - `newRound` (Barreja, the public Shuffle) only once a round is introduced (2.4): in play or a Line's Celebration one
//     mis-press threw the round away, and elsewhere it skipped the intro. Its Queue is drawn there, in public (R1-Q1).
//   - `roundIntro` is allowed in `after`, so an `endGame` by mistake can be undone (then its Shuffle).
//   - `back` (Enrere) at a round's intro out of a Break, before its Shuffle, goes back to that Break (F56); at the night's
//     first intro it goes back a step, from its prizes to the Welcome and from the Welcome to the doors.
//   - the Welcome (the night's first intro's first step) takes `roundIntro`, which goes on to the round's prizes, and no
//     `newRound`: the prizes are announced before the Shuffle.
// During Pausa only the commands allowed in every scene go through, plus Next (it ends Pausa with that song's
// transition, D128), intervalSkip and intervalBack (the Pausa music's next or previous track), each where its own rule
// allows it, and, in play, claim (the claim ends Pausa and its Check comes on) and finale (Pausa stays). Also here: which scenes are a round's (`isRoundScene`), where Parlem's chime switch is off by default
// (`announceDefault`).
import type { CommandName } from './commands.ts';
import type { ShowScene, WinKind } from './vocabulary.ts';

/** What the rules look at. */
export interface SceneContext {
  scene: ShowScene;
  /** The Celebration's kind, in `celebration`. */
  celebrating: WinKind | null;
  /** In `roundStart`, a round is introduced and its Shuffle has not run yet. */
  introduced: boolean;
  /** An intro may return to its own Break or to the doors before the first Shuffle. */
  introAfterBreak?: boolean;
  introAfterDoors?: boolean;
  /** That intro is the night's first and still at its Welcome (`intro.welcome`). */
  introWelcome?: boolean;
  paused: boolean;
  soundTest?: boolean;
  /**
   * A music set is playing (the state's `intervalMusic` is not null: the breaks', Pausa's or the end's). Optional:
   * without it the rules assume one plays in `interval` and `after`, the scenes that start one, and during Pausa.
   */
  intervalMusic?: boolean;
  /** The night's last round is the one in play (the state's `lastRound`): the corn-seed storm's button shows in it
   * (D155, D642). Optional: without it the storm is only allowed after the Game. */
  lastRound?: boolean;
}

type Rule = 'any' | readonly ShowScene[] | ((ctx: SceneContext) => boolean);

const PLAY: readonly ShowScene[] = ['play'];
/** The scenes that start a music set (a round's intro plays its intro track instead, D129). */
const INTERVAL_MUSIC: readonly ShowScene[] = ['interval', 'after'];
/** What goes through during Pausa besides the 'any' commands, where its own rule allows it. */
const PAUSED_OK: readonly CommandName[] = ['next', 'intervalSkip', 'intervalBack', 'intervalSet'];
/**
 * What goes through in a Pausa over a round in play too: the two pads' commands. A pad's Aguanta cancels a Spin that
 * builds out of Pausa, which brings Pausa back, so without this nothing could be sent from the pad during a resumed
 * round's first Spin. In a Check or a Celebration the presenters end Pausa first.
 */
const PAUSED_PLAY_OK: readonly CommandName[] = ['claim', 'setLineIssue', 'finale', 'toggleClaimPad'];
/** Where Parlem acts (`hold`). */
const PARLEM: readonly ShowScene[] = ['play', 'check', 'celebration', 'interval', 'before', 'after'];
const celebratingLine = (c: SceneContext) => c.scene === 'celebration' && c.celebrating === 'line';
/** The round's end is celebrated: its Bingo, or the Desgraciat round's last card standing. */
const celebratingBingo = (c: SceneContext) => c.scene === 'celebration' && (c.celebrating === 'bingo' || c.celebrating === 'standing');

const RULES = {
  unlock: 'any',
  getState: 'any',
  getJournal: 'any',
  getUpcoming: 'any',
  // Plan B on a show page with nothing going on (a fresh page is in `before`; also after an Interval or an end).
  resumeAt: ['before', 'interval', 'after'],
  setPace: 'any',
  setGame: 'any',
  setAutoSound: 'any',
  setVolume: 'any',
  setCardsInPlay: 'any',
  addCardsInPlay: 'any',
  removeCardsInPlay: 'any',
  sfx: 'any',
  overrideNextRecipe: 'any',
  panic: 'any',
  pause: 'any',
  endGame: 'any',
  winnerInfo: 'any',
  winnerAdd: 'any',
  winnerArchive: 'any',
  revealPrizes: 'any',
  // In roundStart, once the Shuffle has been drawn (it waits for the animation to end); in a Line's
  // Celebration, back to the round.
  next: (c) => PLAY.includes(c.scene) || (c.scene === 'roundStart' && !c.introduced) || celebratingLine(c),
  // Before the Shuffle, return to the opening screen or the previous Break.
  back: (c) => c.scene === 'play' || c.scene === 'check' || (c.scene === 'roundStart' && c.introduced && (c.introAfterBreak === true || c.introAfterDoors === true)),
  // In any Celebration Parlem ducks its music (D117). Through the whole Check its own Parlem ducks the revealed song
  // (D363, D368: `checkParlem`); it never leaves the Check's Hold or lands a song. At the doors, in the Break and on the
  // end screen it ducks the scene's music (F32, Q13: `sceneParlem`); nothing lands there anyway.
  hold: PARLEM,
  // Parlem's chime switch («Anunci», 5 Dec 2026): it only says what Parlem's next tap does, so in any scene, Pausa too.
  setAnnounce: 'any',
  suspense: PLAY,
  confirmLine: ['play', 'celebration'],
  newRound: (c) => c.scene === 'roundStart' && c.introduced && c.introWelcome !== true,
  // Not from the night's last round's Celebration: after it comes only the end of the night (whats-left 1.2).
  // From the Welcome, on to round 1's prizes.
  roundIntro: (c) => c.scene === 'before' || (c.scene === 'roundStart' && c.introWelcome === true) || c.scene === 'interval' || c.scene === 'after' || (celebratingBingo(c) && c.lastRound !== true),
  claim: ['play', 'check', 'celebration'],
  setLineIssue: (c) => c.scene === 'play' || c.scene === 'check' || celebratingLine(c),
  checkStart: ['check'],
  // The presenter-paced Check (D107–D110). A Claim under review waits in its Check scene with whatever was playing
  // (D118–D121), until reviewEnd; a Pausa there is only by hand, as anywhere.
  checkNext: ['check'],
  checkBack: ['check'],
  checkAuto: ['check'],
  checkReview: ['check'],
  reviewEnd: ['check'],
  // In a Check it picks the music the Celebration will start with (`state.celebrationChoice`).
  celebrationMusic: ['celebration', 'check'],
  // Not after the night's last round (whats-left 1.2): its Celebration plays on until the end of the night.
  interval: (c) => celebratingBingo(c) && c.lastRound !== true,
  // Whenever a music set plays: the Interval, `after`, Pausa.
  intervalSkip: (c) => c.intervalMusic ?? (c.paused || INTERVAL_MUSIC.includes(c.scene)),
  // Its mirror (5 Dec 2026), where the skip goes; the engine also wants a track before the one playing.
  intervalBack: (c) => c.intervalMusic ?? (c.paused || INTERVAL_MUSIC.includes(c.scene)),
  intervalSet: (c) => c.paused || c.scene === 'before' || INTERVAL_MUSIC.includes(c.scene),
  intervalEnd: ['interval'],
  soundTest: ['before'],
  // Between rounds (D138): at the doors, in a break; not on the end screen (D194), where the storm is.
  throw: ['before', 'interval'],
  // Held effects (D203): in any scene, never during Pausa (not 'any', so the paused rule applies).
  padHold: () => true,
  // The lock mirror (D234): a press's release may come in any scene, Pausa included (Parlem's press escalates to it).
  twoLevelHold: 'any',
  // A pad open on a console (Q33) may open, change or close in any scene, Pausa included; its press (Q34) likewise.
  padOpen: 'any',
  padPress: 'any',
  toggleClaimPad: PLAY,
  // The Desgraciat's finale, in its round (D167); the engine refuses it in another kind of round.
  finale: ['play'],
  finaleCue: ['play'],
  // The night's last round, its normal screen, its Check (D155) and its Celebration (D642: the storm usually starts right
  // after the last Bingo), and after it, on the end screen.
  storm: (c) => c.scene === 'after' || (c.lastRound === true && (c.scene === 'play' || c.scene === 'check' || c.scene === 'celebration')),
  // The rehearsal test tools (TEST_COMMANDS), never on the night: from any moment, Pausa included.
  testReset: 'any',
  testPreview: 'any',
  testJump: 'any',
} satisfies Record<CommandName, Rule>;

export const SCENE_RULES: Readonly<Record<CommandName, Rule>> = Object.freeze(RULES);

/** A round's scenes: its intro and Shuffle, play, a Check, a Celebration. The doors, the Break and the end aren't. */
const ROUND: readonly ShowScene[] = ['roundStart', 'play', 'check', 'celebration'];

/** Whether `scene` is a round's (`ROUND`). */
export const isRoundScene = (scene: ShowScene): boolean => ROUND.includes(scene);

/**
 * Parlem's chime switch's default in `scene` (the state's `announce`; the user, 5 Dec 2026: "while not in a round, every
 * time we click parlem, we want the chime"): on outside a round, off in one. The engine sets it whenever the scene
 * crosses between the two, and at every round's intro.
 */
export const announceDefault = (scene: ShowScene): boolean => !isRoundScene(scene);

/** Whether `cmd` may run now. */
export function sceneAllows(cmd: CommandName, ctx: SceneContext): boolean {
  // The technician needs one isolated source, including remote commands from a different console.
  if (ctx.soundTest && (cmd === 'hold' || cmd === 'sfx' || cmd === 'padHold' || cmd === 'throw')) return false;
  const rule = SCENE_RULES[cmd];
  if (rule === 'any') return true;
  if (ctx.paused && !PAUSED_OK.includes(cmd) && !(ctx.scene === 'play' && PAUSED_PLAY_OK.includes(cmd))) return false;
  return typeof rule === 'function' ? rule(ctx) : rule.includes(ctx.scene);
}
