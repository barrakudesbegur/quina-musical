// The console's ring looks table (components-v2.md E1 and § 11; D210): each show state of logic/now-ring.ts as the
// generic Ring's props, and its spoken label. The ring says what the show is doing about the next song; the concepts'
// colours come from packages/ui/concepts.ts (the Hold cyan, the Stay purple, the Suspense gold, Següent orange, a Check
// green). The one-line «Ara sona» (NowLine) draws the same looks, small, and one of its own: the music from before a
// Check far down under it (`low`, the questions page's Q3). Pure.
import { CONCEPTS } from '../../packages/ui/concepts.ts';
import type { RingBadgeLook, RingColor, RingLook } from '../../packages/ui/components/types.ts';
import type { LineStatus } from './logic/now-line.ts';
import type { RingBadge, RingState, RingView } from './logic/now-ring.ts';
import { S } from './strings.ts';

const next = CONCEPTS.next.color as RingColor;

export const RING_LOOKS = {
  auto: { arc: 'progress', color: next, face: 'number' },
  autoLast: { arc: 'progress', color: 'red', face: 'number', halo: true, tick: true },
  // F17 (29 Nov): the seconds to the landing in the centre, the dashes turning round them.
  spinning: { arc: 'segments', color: next, face: 'number' },
  suspense: { arc: 'progress', color: CONCEPTS.suspense.color as RingColor, face: 'icon', icon: 'drum', bold: true },
  manual: { arc: 'none', color: next, face: 'disc', icon: 'skip', pulse: true },
  lastStanding: { arc: 'none', color: next, face: 'disc', icon: 'rosette', pulse: true },
  finaleWinner: { arc: 'none', color: next, face: 'disc', icon: 'star', pulse: true },
  talk: { arc: 'full', color: CONCEPTS.hold.color as RingColor, face: 'bars' },
  stay: { arc: 'full', color: CONCEPTS.stay.color as RingColor, face: 'bars' },
  checking: { arc: 'none', color: CONCEPTS.claim.color as RingColor, face: 'disc', icon: 'rosette', iconLarge: true },
  checkFailed: { arc: 'none', color: 'red', face: 'disc', icon: 'close' },
  paused: { arc: 'full', color: 'gold', face: 'bars', pattern: 'hazard' },
  waiting: { arc: 'none', color: next, face: 'number' },
} as const satisfies Record<RingState, RingLook>;

/** NowLine's indicator: the ring's looks, and in a Check the music from before it far down (D118, D191): the Hold's
 *  cyan, whole, round a speaker with one wave (the user's Q3: an indicator instead of «baixa, d'abans de la
 *  comprovació»). */
export const LINE_LOOKS = {
  ...RING_LOOKS,
  low: { arc: 'full', color: CONCEPTS.hold.color as RingColor, face: 'icon', icon: 'speaker' },
} as const satisfies Record<LineStatus, RingLook>;

/** The corner badge: the auto-advance mode, or the kind of wait. */
export const RING_BADGES = {
  auto: { icon: 'cycle', color: 'green', label: S.nowPlaying.ring.badge.auto },
  autoOff: { icon: 'cycle-off', color: 'periwinkle', label: S.nowPlaying.ring.badge.autoOff },
  final: { icon: 'flag', color: 'red', label: S.nowPlaying.ring.badge.final },
  talk: { icon: 'mic', color: 'cyan', label: S.nowPlaying.ring.badge.talk },
  stay: { icon: 'hand', color: 'purple', label: S.nowPlaying.ring.badge.stay },
  held: { icon: 'pause', color: 'ink', label: S.nowPlaying.ring.badge.held },
} as const satisfies Record<NonNullable<RingBadge>, RingBadgeLook>;

/** The seconds in the ring's centre: a countdown's, while it runs (auto-advance, a Spin, a Suspense). */
export function ringSeconds(view: Pick<RingView, 'countdown'>): number | null {
  return view.countdown && !view.countdown.done ? view.countdown.secondsLeft : null;
}

/** What the ring says, spoken (its role timer's name): the state in words, with its seconds. */
export function ringLabel(view: Pick<RingView, 'state' | 'countdown'>): string {
  const L = S.nowPlaying.ring.label;
  const seconds = ringSeconds(view);
  switch (view.state) {
    case 'auto':
    case 'autoLast':
      return seconds === null ? L.waiting : L.auto(seconds);
    case 'spinning':
      return L.spinning(seconds);
    case 'suspense':
      return L.suspense(seconds);
    case 'talk':
    case 'stay':
      return L.held;
    case 'finaleWinner':
      return S.finale.ringLabel;
    default:
      return L[view.state];
  }
}
