// What a projector page (role `drum`, `/projector/?screen=N`, D348) may hear: the show's events with everything the
// projector doesn't draw taken out, on the relay and in the cloud alike (`projectorMessage`, the plan's M6), since an
// online projector is a public page (U249's default: no login). The stage's own privacy boundary (apps/stage/view.ts `stageView`) still picks what it draws; this
// keeps the rest off the wire: no prizes, no Queue beyond what the drum shows, no possible winners, no Phase, no claims'
// details, no winners' names, no resume seed, no console-only alerts or fields (`musicAlert`, `audioStalled`,
// `checkParlem`, `sceneParlem`, `padOpen`, `chime`, `announce`), no sold cards. Of the Game plan only what the stage draws (`projectorPlan`: no
// prize's words or picture, no cheat sheet, no volumes); of who is connected only whether the show is
// (`projectorClients`). The journal never reaches a projector at all (the relay sends it to the cloud link only).
//
// The state keeps its type, so the stage reads it as it reads the full one: a field the projector may not have is
// emptied, and a required one with no empty value takes a fixed placeholder that says nothing (`phase: 'early'`, a
// transition's `recipe: 'FADE'`, no hook's name). Nothing on a projector page may read those. Pure; the property test
// (apps/show/tests/ui/stage/projector-state.test.ts) checks that the stage draws the very same view from it.
import type { CheckStep, IncomingEvent, RelayClients, ShowEvent, ShowState, TransitionScheduled, SuspenseStarted } from './events.ts';
import type { GamePlan, PrizeBundle } from './plan.ts';

/** A required field's stand-in: never the real Phase or recipe. */
const PHASE_PLACEHOLDER = 'early' as const;
const RECIPE_PLACEHOLDER = 'FADE' as const;
/** The best hook of a song heard before can only mean that somebody is about to complete a card (D689). */
const HOOK_PLACEHOLDER = '';
/** A prize's words on a projector page: a placeholder (checkGamePlan wants a title; the projector shows no prizes, D311). */
const PRIZE_PLACEHOLDER = 'premi';
/** The show page as a projector page hears of it in `relay.clients`. */
const SHOW_CLIENT = Object.freeze({ role: 'show', clientId: 'show' } as const);

/** The show's events a projector page hears (the stage's source.ts reads these, the drum its snapshot, the flash its tick). */
export const PROJECTOR_EVENT_TYPES = Object.freeze([
  'state',
  'transition.scheduled',
  'suspense.started',
  'transition.landed',
  'transition.cancelled',
  'landing.undone',
  'heat.sample',
  'check.reviewing',
  'check.unrevealed',
  'drum',
  'calibrate.tick',
] as const satisfies readonly ShowEvent['type'][]);

export type ProjectorEventType = (typeof PROJECTOR_EVENT_TYPES)[number];

/** A reveal as the room may know it: while a suspense holds its answer back, `landed` says nothing. */
export const publicStep = (step: CheckStep): CheckStep => (step.suspense?.answered === false ? { ...step, landed: true } : step);

/** The state as a projector page may have it (see the file's head). */
export function projectorState(s: ShowState): ShowState {
  // The relay can still be connected to an older Mac during a rolling update.
  const { phaseOverride: _legacy, ...game } = s.game as ShowState['game'] & { phaseOverride?: unknown };
  const check = s.check && {
    ...s.check,
    // PRIVATE until the cue: before it, a placeholder; the stage reads it only once the cue is set (model/check.ts verdictOf).
    outcome: s.check.cue ? s.check.outcome : 'incomplete',
    otherRows: [],
    revealed: s.check.revealed.map(publicStep),
  };
  // A planned pause is a presenter cue. Only the reveal already in progress
  // carries timing to the stage, never the positions of future heartbeats.
  if (check) delete check.suspenseIndices;
  return {
    v: s.v,
    type: 'state',
    seq: s.seq,
    atMs: s.atMs,
    status: s.status,
    pending: null,
    // `ducked`: Parlem or Aguanta, so nothing dances while the presenters talk.
    hold: s.hold && { sinceMs: s.hold.sinceMs, reason: s.hold.reason, holdMusic: s.hold.holdMusic, ...(s.hold.ducked === undefined ? {} : { ducked: s.hold.ducked }) },
    holdMusic: s.holdMusic,
    current: s.current && { ...s.current, hookId: HOOK_PLACEHOLDER },
    beat: s.beat ?? null,
    next: null,
    queue: s.queue,
    round: s.round,
    // The round before and the round after (F73): their numbers, kinds, card types and sides are the plan's, public.
    ...(s.outOfPlay !== undefined ? { outOfPlay: s.outOfPlay } : {}),
    game: { ...game, nextRecipe: null },
    phase: PHASE_PLACEHOLDER,
    heat: null,
    cards: { inPlay: '', inPlayCount: 0, validCount: 0, phaseSource: 'none', climbingTo: s.cards.climbingTo, lastAdd: null, lastRemove: null },
    possibleWinners: { line: [], bingo: [] },
    future: null,
    standing: null,
    pace: { ...s.pace, nudge: 1 },
    schedule: { roundEndMs: 0, gameEndMs: 0, roundDriftSec: 0, gameDriftSec: null },
    autoAtMs: null,
    transition: s.transition && { ...s.transition, phase: PHASE_PLACEHOLDER, recipe: RECIPE_PLACEHOLDER },
    suspense: s.suspense,
    landings: s.landings,
    history: [],
    scene: s.scene,
    pause: s.pause,
    shuffle: s.shuffle,
    intro: s.intro,
    claims: s.claims.map((c) => ({ ...c, outcome: null, completeSince: null, warnings: [], markedCard: [], revealUntil: null, cueNext: false })),
    check,
    celebrationNext: s.celebrationNext,
    celebration: s.celebration,
    interval: s.interval,
    winners: s.winners.map(({ deliveredAtMs: _private, ...w }) => ({ ...w, name: null, notes: null })),
    resume: null,
    intervalMusic: null,
    celebrationChoice: null,
    throwSong: s.throwSong,
    throwSongs: s.throwSongs,
    chime: null,
    announce: false,
    soundTest: null,
    padHold: null,
    twoLevelHeld: null,
    audioStalled: null,
    musicAlert: null,
    checkParlem: false,
    sceneParlem: false,
    padOpen: null,
    lastRound: s.lastRound,
    finale: s.finale,
  };
}

/** One show event as a projector page may hear it, or null when it hears none of it. */
export function projectorEvent(event: ShowEvent): ShowEvent | null {
  if (!(PROJECTOR_EVENT_TYPES as readonly string[]).includes(event.type)) return null;
  switch (event.type) {
    case 'state':
      return projectorState(event);
    case 'transition.scheduled':
      return { ...event, phase: PHASE_PLACEHOLDER, recipe: RECIPE_PLACEHOLDER, recipeName: '', hookId: HOOK_PLACEHOLDER } satisfies TransitionScheduled;
    case 'suspense.started':
      return { ...event, phase: PHASE_PLACEHOLDER } satisfies SuspenseStarted;
    default:
      return event;
  }
}

/**
 * The Game plan as a projector page may have it: what the stage draws from it (the title and edition, each round's number,
 * kind, card type and side, the sponsors and their stickers, the schedule) and nothing else. A prize keeps only its
 * sponsor (a Celebration shows the stickers of those who gave its prize, D312, and the money-only sponsors are the ones
 * no prize names, D317): each bundle becomes one placeholder prize per sponsor, in bundle order, so neither a prize's
 * words, detail or picture nor how many there are reach the page (no prizes on the projector, D311). No cheat sheet, no
 * volumes. It still passes checkGamePlan, so the page's plan store takes it.
 */
export function projectorPlan(plan: GamePlan): GamePlan {
  const bundle = (prizes: PrizeBundle): PrizeBundle =>
    [...new Set(prizes.flatMap((p) => (p.sponsorId ? [p.sponsorId] : [])))].map((sponsorId) => ({ title: PRIZE_PLACEHOLDER, detail: null, sponsorId, image: null, headline: false }));
  return {
    v: plan.v,
    edition: plan.edition,
    title: plan.title,
    prizeReveal: plan.prizeReveal,
    rounds: plan.rounds.map((r) => ({ number: r.number, kind: r.kind, cardType: r.cardType, ...(r.side === undefined ? {} : { side: r.side }), line: bundle(r.line), bingo: bundle(r.bingo) })),
    sponsors: plan.sponsors.map((s) => ({ id: s.id, name: s.name, logo: s.logo })),
    schedule: plan.schedule,
    cheatSheet: { claimRules: [], specialRoundRules: [] },
  };
}

/** Who is connected, as a projector page may know it: only whether the show page is (ShowClient's `showOnline`). */
export function projectorClients(clients: RelayClients['clients']): RelayClients['clients'] {
  return clients.some((c) => c.role === 'show') ? [{ ...SHOW_CLIENT }] : [];
}

/**
 * One message as a projector page may hear it, or null: the show's events (projectorEvent), the plan (projectorPlan),
 * who is connected (projectorClients) and the relay's test mode. The relay and the cloud both send a projector socket only
 * what this returns.
 */
export function projectorMessage(message: IncomingEvent): IncomingEvent | null {
  switch (message.type) {
    case 'relay.clients':
      return { ...message, clients: projectorClients(message.clients) };
    case 'relay.plan':
      return { ...message, plan: message.plan && projectorPlan(message.plan) };
    case 'relay.mode':
      return message;
    default:
      return projectorEvent(message);
  }
}
