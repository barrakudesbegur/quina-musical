// What a projector page (role `drum`, `/projector/?screen=N`, D348) may hear: the show's events with everything the
// projector doesn't draw taken out, on the relay and later in the cloud alike (the plan's M6), since an online projector
// is a public page. The stage's own privacy boundary (apps/stage/view.ts `stageView`) still picks what it draws; this
// keeps the rest off the wire: no prizes, no Queue beyond what the drum shows, no possible winners, no Phase, no claims'
// details, no winners' names, no resume seed, no console-only alerts (`musicAlert`, `audioStalled`, `checkParlem`), no
// sold cards. The journal never reaches a projector at all (the relay sends it to the cloud link only).
//
// The state keeps its type, so the stage reads it as it reads the full one: a field the projector may not have is
// emptied, and a required one with no empty value takes a fixed placeholder that says nothing (`phase: 'early'`, a
// transition's `recipe: 'FADE'`). Nothing on a projector page may read those. Pure; the property test
// (apps/show/tests/ui/stage/projector-state.test.ts) checks that the stage draws the very same view from it.
import type { ShowEvent, ShowState, TransitionScheduled, SuspenseStarted } from './events.ts';

/** A required field's stand-in: never the real Phase or recipe. */
const PHASE_PLACEHOLDER = 'early' as const;
const RECIPE_PLACEHOLDER = 'FADE' as const;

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

/** The state as a projector page may have it (see the file's head). */
export function projectorState(s: ShowState): ShowState {
  const check = s.check && {
    ...s.check,
    // PRIVATE until the cue: before it, a placeholder; the stage reads it only once the cue is set (model/check.ts verdictOf).
    outcome: s.check.cue ? s.check.outcome : 'incomplete',
    otherRows: [],
  };
  return {
    v: s.v,
    type: 'state',
    seq: s.seq,
    atMs: s.atMs,
    status: s.status,
    pending: null,
    hold: s.hold && { sinceMs: s.hold.sinceMs, reason: s.hold.reason, holdMusic: s.hold.holdMusic },
    holdMusic: s.holdMusic,
    current: s.current,
    beat: s.beat ?? null,
    next: null,
    queue: s.queue,
    round: s.round,
    game: { ...s.game, phaseOverride: null, nextRecipe: null },
    phase: PHASE_PLACEHOLDER,
    heat: null,
    cards: { inPlay: '', inPlayCount: 0, validCount: 0, phaseSource: 'none', climbingTo: s.cards.climbingTo, lastAdd: null },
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
    winners: s.winners.map((w) => ({ ...w, name: null, notes: null, slip: null })),
    resume: null,
    intervalMusic: null,
    celebrationChoice: null,
    throwSong: s.throwSong,
    throwSongs: s.throwSongs,
    voice: null,
    soundTest: null,
    voiceNext: null,
    padHold: null,
    twoLevelHeld: null,
    audioStalled: null,
    musicAlert: null,
    checkParlem: false,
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
      return { ...event, phase: PHASE_PLACEHOLDER, recipe: RECIPE_PLACEHOLDER, recipeName: '' } satisfies TransitionScheduled;
    case 'suspense.started':
      return { ...event, phase: PHASE_PLACEHOLDER } satisfies SuspenseStarted;
    default:
      return event;
  }
}
