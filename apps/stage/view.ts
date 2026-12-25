// The projector's privacy boundary. The stage runs on the show laptop and receives the full state, which
// holds secrets the audience must never see: the next song (`next`, `transition.to`), the Queue, possible
// winners, the Phase, claims and their warnings, winners' names and notes. Winning card numbers aren't secret
// but are never shown either (the user's review: "people don't care who won unless it's them"), so they don't
// come out: only the Check names the card being checked, and the Desgraciat's finale its finalists, who are on stage
// (D161: their numbers and fates, never their cards). No prize comes out either, revealed or not (D311: none on the
// projector for now; D311 lists where they were). `stageView` picks out only what the projector may
// draw, and the DOM code reads nothing else. Pure; tests/ui/stage/view.test.ts checks that no private field
// ever comes out.
import { DEFAULT_SIDE, drumOrder, publicStep, roundCardType, roundOnScreen, type BeatInfo, type CardPrices, type RoundKind, type ShowState } from '@quina/protocol';
import type { CheckInfo, FlowFields, WinKind } from '../../packages/ui/flow.ts';
import { celebrationSponsors, roundPlan, roundSponsors, roundTitle, type GamePlan, type Sponsor } from '../../packages/ui/plan.ts';
import { catalogFace, type Catalog } from '../../packages/ui/data/catalog.ts';
import { cardTypeLabel, knownCardTypes } from '../../packages/ui/data/card-types.ts';
import { cardTurn, type CardTurn } from '../../packages/ui/data/card-turn.ts';
import { cardPriceOf } from '../../packages/ui/data/card-prices.ts';
import { STAGE } from './config.ts';
import { stageScene } from './model/scene.ts';
import { revealedSongs, type LandedNote, type SongLookup, type StageSong } from './model/songs.ts';
import { motionView, type MotionView, type SpinNote } from './model/motion.ts';
import { finaleView, type FinaleView } from './model/finale.ts';
import { cardTypeBadge, checkCells, checkTypeOk, NO_CHECK_MEMORY, shownCheck, verdictOf, type CheckMemory, type CheckView } from './model/check.ts';
import { nightCardTypes, type NightCardType } from './model/night.ts';
import type { ShuffleTimeline } from './model/shuffle.ts';
import { playerAppLink } from './model/qr.ts';
import { breakTimeline, type BreakTimeline } from './model/break-timeline.ts';
import { STAGE_TEXT } from './strings.ts';

/** A sponsor as the projector shows it (`label`: its public name; a winner's name never gets here). `logo` is its
 * sticker, the prepared file shown as it is (D328), or null while it has none (its name shows). */
export interface SponsorView {
  label: string;
  logo: string | null;
}

export interface RoundView {
  /** Its number in the plan (the engine's), not the one on screen. */
  number: number;
  special: boolean;
  desgraciat: boolean;
  /** Its name, "Quina 4" by its Quina number, "Quina Especial", "Quina del Desgraciat" (plan.ts roundTitle): `label`,
   * as everywhere on the stage (`name` is a winner's, which never comes out). */
  label: string;
}

export interface LinkView {
  href: string;
  label: string;
}

export interface BeforeView {
  scene: 'before';
  startAtMs: number | null;
  /** The night's preview: each card type that plays, its colour, price (comandes's: `cardPriceOf`) and rounds (model/night.ts). */
  cardTypes: NightCardType[];
  sponsors: SponsorView[];
  link: LinkView;
}

/** The Welcome (the night's first intro's first step): the night's name alone (StageView.title), no round and no sponsor. */
export interface WelcomeView {
  scene: 'welcome';
}

/** A round's intro: its name and its sponsors, never its prizes (D311: no prizes on the projector for now; the
 * presenters read them from the console and phones have Premis). */
export interface RoundStartView {
  scene: 'roundStart';
  round: RoundView | null;
  /** The round's sponsors as stickers round its name (the user, 18 Dec 2026; packages/ui/plan.ts roundSponsors): who
   * gives its Quina's and its Line's prizes, then the money-only sponsors spread to it. RoundStartScene shows them until
   * the Shuffle starts. Empty without a plan or with none. */
  sponsors: SponsorView[];
  /** The round everyone turns their card over for (Quina 6, from the plan: card-turn.ts), from its Intro until its Shuffle
   * starts (RoundStartScene hides it then), or null. */
  turn: CardTurn | null;
  /** The Shuffle and its covers: the round's pool (the engine's `shuffle.songIds`; not the whole repertoire: a cover that
   * can't come up never flies in, 3.1) in the drum's public order (D237: `drumOrder` from the round's `drumSeed`), each
   * landing in its own place on the drum. Never the Queue's order: the stage doesn't know it. */
  shuffle: (ShuffleTimeline & { key: string; covers: number[] }) | null;
}

export interface PlayView {
  scene: 'play';
  round: RoundView | null;
  /** The drum's motion: timestamps only, never the incoming song. */
  motion: MotionView | null;
  /** The Desgraciat's finale on stage (D161): the finalists' numbers and fates, public by design; their cards never. */
  finale: FinaleView | null;
}

export interface CheckSceneView {
  scene: 'check';
  check: CheckView;
}

/** The projector's two Celebrations: a Line's and a Quina's. The Desgraciat's end is a Quina's, «QUINA!» with the plate
 * naming its round (D331, no title of its own). */
export type CelebrationLook = 'line' | 'bingo';

/** No winning card numbers and no prize (D311, for now): the shout and the round's name on its gold plate (U175
 * item 7), and on a Quina's the stickers of all its round's sponsors, as at its intro: who gives its Quina's and its
 * Line's prizes, then the money-only sponsors spread to it (D312, D317, the user 18 Dec 2026; packages/ui/plan.ts
 * celebrationSponsors). A Line's has none (the user, 17 Dec 2026). */
export interface CelebrationView {
  scene: 'celebration';
  key: string;
  kind: CelebrationLook;
  round: RoundView;
  /** Always empty for a Line. */
  sponsors: SponsorView[];
}

/** The Interval (the Break, D308, D359): the night's timeline, the countdown guide, the coming round's card price and the
 * sponsors. No round name (the timeline says it), no winning card numbers, no QR, no prizes. */
export interface IntervalView {
  scene: 'interval';
  /** The round about to start (named `nextRound`: `next` is the private next song everywhere else). */
  nextRound: RoundView;
  /** The night so far, the coming round and the rest (model/break-timeline.ts), or null without a plan. */
  timeline: BreakTimeline | null;
  sinceMs: number;
  guideEndMs: number | null;
  sponsors: SponsorView[];
  /** What the coming round's card costs now on comandes (`cardPriceOf`: the cloud sets it there for the coming round,
   * D403), or null when comandes has no price for it (not linked, off sale, not read). */
  price: PriceView | null;
}

/** The coming round's card: its type's name and the price in cents. */
export interface PriceView {
  label: string;
  cents: number;
}


/** Thanks and the sponsors' credits; no winning card numbers. */
export interface AfterView {
  scene: 'after';
  sponsors: SponsorView[];
}

export type SceneView = BeforeView | WelcomeView | RoundStartView | PlayView | CheckSceneView | CelebrationView | IntervalView | AfterView;

/** The scenes the projector draws: the show's, and the Welcome, which the show counts as its round's start. */
export type StageScene = SceneView['scene'];

/** Everything the projector may draw. */
export interface StageView {
  /** A snapshot has been received (until then the stage shows the before scene and fires no moments). */
  synced: boolean;
  title: string;
  /** A technical pause: "Tornem de seguida" over any scene. */
  paused: boolean;
  /** The round's revealed songs, newest first (landed only, each with its landing time). */
  songs: StageSong[];
  /** The beat the room hears (`state.beat`, on the show clock: public, as the phones get it), for `bulb-beat`; null with
   * no song heard (the idle pulse). */
  beat: BeatInfo | null;
  /** The presenters talk over the music (Parlem): nothing dances meanwhile. */
  talking: boolean;
  body: SceneView;
}

/** What the stage learnt from events between snapshots (already stripped of secrets by the source). */
export interface LiveNotes {
  landed: readonly LandedNote[];
  spin: SpinNote | null;
  /** The Check between snapshots: the last one on screen, a review's start, a step back (model/check.ts). */
  check?: CheckMemory;
}

const NO_NOTES: LiveNotes = { landed: [], spin: null, check: NO_CHECK_MEMORY };

/** Round `number` and its kind: the plan's, else `known` (the intro's), else the state's for its current round. */
function roundOf(number: number | null | undefined, plan: GamePlan | null, state: ShowState | null, known: RoundKind | null = null): { number: number; kind: RoundKind } | null {
  if (!number || number < 1) return null;
  return { number, kind: roundPlan(plan, number)?.kind ?? known ?? (state?.round.number === number ? state.round.kind : 'normal') };
}

function roundView(round: { number: number; kind: RoundKind }, plan: GamePlan | null): RoundView {
  return { number: round.number, special: round.kind === 'special', desgraciat: round.kind === 'desgraciat', label: roundTitle(round, plan) };
}

/** A win's Celebration on the projector: the last card standing gets a Quina's (D331). */
export function celebrationLook(kind: WinKind): CelebrationLook {
  return kind === 'line' ? 'line' : 'bingo';
}


const sponsorView = (s: Sponsor): SponsorView => ({ label: s.name, logo: s.logo });
const sponsorsOf = (plan: GamePlan | null): SponsorView[] => (plan?.sponsors ?? []).map(sponsorView);

/** Titles from the snapshot's landed songs first, then the catalog. */
function songLookup(state: ShowState | null, catalog: Catalog | null): SongLookup {
  const fromState = new Map<number, { title: string; artist: string }>();
  for (const l of state?.landings ?? []) if (!l.undone && l.title) fromState.set(l.songId, { title: l.title, artist: l.artist });
  if (state?.current?.title) fromState.set(state.current.songId, { title: state.current.title, artist: state.current.artist });
  return (songId) => fromState.get(songId) ?? catalog?.songs.get(songId) ?? null;
}

/**
 * The Check as the projector may draw it. Nothing private comes out: the result (`verdict`) only from the cue, the type
 * badge's ✗ with it, the grid from the printed card (public) and the revealed songs.
 */
function checkView(shown: { check: CheckInfo; discarded: boolean }, plan: GamePlan | null, catalog: Catalog | null, lookup: SongLookup, memory: CheckMemory): CheckView {
  const c = shown.check;
  const steps = c.revealed.map(publicStep).map(({ songId, landed, atMs, durationMs, suspense }) => ({ songId, landed, atMs, durationMs, ...(suspense && { suspense }) }));
  const row = c.kind === 'line' ? c.row : null;
  // The side checked: the round's (an older engine sends none: side 1).
  const card = catalogFace(catalog, c.cardId, c.side ?? DEFAULT_SIDE);
  const review = memory.review?.claimId === c.claimId ? memory.review.atMs : null;
  const back = memory.unrevealed;
  // A step back replays the song before the one it took off: the new last revealed one. Only one made since this Check
  // came on screen: one from before a review that left the screen (D121) replays nothing when the Check comes back.
  const replayed = back && back.claimId === c.claimId && back.atMs >= c.startAtMs && back.index === steps.length && back.index > 0 ? steps[back.index - 1] : null;
  return {
    key: `${c.cardId}@${c.startAtMs}`,
    cardId: c.cardId,
    kind: c.kind,
    cardType: cardTypeBadge(c.cardType, c.side ?? DEFAULT_SIDE, checkTypeOk(c), knownCardTypes(catalog?.cardTypes), plan),
    verdict: verdictOf(c.outcome, c.cue),
    row,
    total: c.total,
    // A card of the wrong type has nothing to reveal: no grid, only its type (and, at the cue, its big card).
    cells: c.total > 0 ? checkCells(card, steps, row, (id) => lookup(id)?.title ?? null) : [],
    steps,
    startAtMs: c.startAtMs,
    reviewing: c.reviewing,
    reviewSinceMs: c.reviewing ? review : null,
    replay: replayed && back ? { step: back.index - 1, fromMs: back.atMs, toMs: back.atMs + replayed.durationMs } : null,
    discarded: shown.discarded,
  };
}

/** The coming round's card type (its name from card-types.json) at its price on comandes, or null without one. */
function comingPrice(plan: GamePlan | null, number: number, catalog: Catalog | null, prices: CardPrices | null): PriceView | null {
  const round = plan?.rounds.find((r) => r.number === number);
  if (!round) return null;
  const type = roundCardType(round);
  const cents = cardPriceOf(prices, type);
  return cents === null ? null : { label: cardTypeLabel(type, knownCardTypes(catalog?.cardTypes)).name, cents };
}

function sceneView(state: ShowState | null, flow: FlowFields, plan: GamePlan | null, catalog: Catalog | null, lookup: SongLookup, notes: LiveNotes, prices: CardPrices | null): SceneView {
  const memory = notes.check ?? NO_CHECK_MEMORY;
  const roundNumber = state?.round.number ?? 0;
  // The round the screens name (F73, protocol roundOnScreen): an intro's, a Break's round after, else the round in play.
  const onScreen = state ? roundOnScreen(state, plan) : null;
  const current = roundOf(roundNumber, plan, state);
  // The Desgraciat round's Check is the console's only (D383): the finale on stage is the public moment (D166), and a
  // claim checked there (D279's fallback for one card left standing) leaves the projector on the round.
  const shown = current?.kind === 'desgraciat' ? null : shownCheck(flow, state?.hold?.reason ?? null, memory.last);
  const scene = shown ? 'check' : stageScene(flow);
  const link = playerAppLink(plan?.edition, STAGE.playerApp);
  const play = (): PlayView => {
    const motion = motionView(state, notes.spin);
    // A Spin (or a Suspens) since the last landing clears the fallen from the stage (`finale-clear`).
    return { scene: 'play', round: current && roundView(current, plan), motion, finale: state && finaleView(state, catalog, motion !== null) };
  };
  switch (scene) {
    case 'before': {
      // Every card type with its price on comandes now (the user, 4 Dec 2026: "in the start the especial should also show
      // the price"; it was round 1's type only, U5).
      const cardTypes = nightCardTypes(plan, knownCardTypes(catalog?.cardTypes), (type) => cardPriceOf(prices, type));
      return { scene, startAtMs: plan?.schedule.startAtMs ?? null, cardTypes, sponsors: sponsorsOf(plan), link };
    }
    case 'welcome':
      return { scene };
    case 'roundStart': {
      // The round being introduced (`intro`, set before the Shuffle) names it (roundOnScreen); then the Shuffle's; then the state's.
      const intro = flow.intro;
      const number = (intro ? onScreen?.number : null) ?? flow.shuffle?.round ?? roundNumber;
      const s = flow.shuffle;
      const round = roundOf(number, plan, state, intro && onScreen?.number === number ? onScreen.kind : null);
      return {
        scene,
        round: round && roundView(round, plan),
        sponsors: round ? roundSponsors(plan, round.number).map(sponsorView) : [],
        turn: intro || s ? cardTurn(plan?.rounds ?? [], number, knownCardTypes(catalog?.cardTypes)) : null,
        // The drum's order from its seed, or the round's number when an older engine sent none (as the phones).
        shuffle: s ? { startAtMs: s.startAtMs, endAtMs: s.endAtMs, key: `${s.round}@${s.startAtMs}`, covers: drumOrder(s.songIds, state?.round.drumSeed ?? s.round) } : null,
      };
    }
    case 'check':
      // stageScene only returns 'check' with a Check present, and so does shownCheck.
      return shown ? { scene, check: checkView(shown, plan, catalog, lookup, memory) } : play();
    case 'celebration': {
      const c = flow.celebration;
      if (!c) return play();
      const round = roundView(roundOf(c.round, plan, state, c.kind === 'standing' ? 'desgraciat' : null) ?? { number: c.round, kind: 'normal' }, plan);
      const sponsors = celebrationSponsors(plan, c.round, c.kind).map(sponsorView);
      return { scene, key: `${c.round}:${c.kind}@${c.sinceMs}`, kind: celebrationLook(c.kind), round, sponsors };
    }
    case 'interval': {
      // The round after the Break (roundOnScreen: the engine's outOfPlay.next, else its nextRound and the plan).
      const i = flow.interval;
      const number = onScreen?.number ?? i?.nextRound ?? roundNumber + 1;
      const next = roundOf(number, plan, state, onScreen?.number === number ? onScreen.kind : null) ?? { number, kind: 'normal' as const };
      return {
        scene,
        nextRound: roundView(next, plan),
        timeline: breakTimeline(plan, number),
        sinceMs: i?.sinceMs ?? 0,
        guideEndMs: i?.guideEndMs ?? null,
        sponsors: sponsorsOf(plan),
        // The coming round's card at comandes's price now (the cloud sets the coming round's there, D403).
        price: comingPrice(plan, number, catalog, prices),
      };
    }
    case 'after':
      return { scene, sponsors: sponsorsOf(plan) };
    case 'play':
      return play();
  }
}

/**
 * What the projector may draw, from the full state, its show flow (`flowOf(state)`), the Game plan, the
 * catalog (cards.json) and the notes taken from events. Missing plan: no sponsor blocks. Missing
 * catalog: titles from the snapshot, no card grid beyond the played songs.
 */
export function stageView(
  state: ShowState | null,
  flow: FlowFields,
  plan: GamePlan | null,
  catalog: Catalog | null,
  notes: LiveNotes = NO_NOTES,
  prices: CardPrices | null = null,
): StageView {
  const lookup = songLookup(state, catalog);
  return {
    synced: state !== null,
    title: plan?.title || STAGE_TEXT.title,
    paused: flow.pause !== null,
    songs: revealedSongs(state, notes.landed, lookup),
    beat: state?.beat ? { bpm: state.beat.bpm, beatsPerBar: state.beat.beatsPerBar, downbeatAtMs: state.beat.downbeatAtMs, ...(state.beat.phraseBar === undefined ? {} : { phraseBar: state.beat.phraseBar }) } : null,
    talking: state?.scene === 'play' && state.hold != null && state.hold.ducked !== false,
    body: sceneView(state, flow, plan, catalog, lookup, notes, prices),
  };
}
