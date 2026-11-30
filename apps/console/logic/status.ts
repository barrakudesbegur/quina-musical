// What the always-visible header shows: the connections, the console-wide alert, the round on screen, the
// Heat and the Drift. Pure: everything comes in as arguments.
import type { LinkCloud, RelayClients, RoundKind, ScheduleInfo, ShowScene, ShowState, ShowStatus } from '@quina/protocol';
import { formatDrift } from '../../../packages/rules/time.ts';
import type { FlowFields } from '../../../packages/ui/flow.ts';
import { roundAt, type GamePlan } from '../../../packages/ui/plan.ts';
import type { WiiStatus } from '../wii/session.ts';

export const LINK_NAMES = ['relay', 'show', 'cloud', 'feed', 'wii'] as const;
/** relay: this console ↔ the laptop's relay; show: the show page on the relay; cloud: the show reaches the cloud (the
 *  laptop's cloud link is online); feed: the phones' feed, live while it does; wii: a remote on this device. */
export type LinkName = (typeof LINK_NAMES)[number];
export type LinkState = 'up' | 'down' | 'unknown';
export type Links = Record<LinkName, LinkState>;

/**
 * The Wii remote's link: up when connected, down when a connected remote went away, unknown otherwise (none
 * connected yet, or no WebHID here: a tablet or phone; the remote pairs with the laptop).
 */
export function wiiLink(status: WiiStatus): LinkState {
  if (status === 'connected') return 'up';
  // The remote is optional: only one that was connected and went away is worth a red chip.
  return status === 'lost' ? 'down' : 'unknown';
}

/** What this console knows of the laptop's cloud link: the Núvol and Mòbils chips. */
export interface CloudView {
  /** This console reaches the show through the cloud (its page isn't on the laptop's network: endpoints.ts isLocalHost). */
  viaCloud: boolean;
  /** The relay's word on the link (`link.cloud`: online, the phones on the feed), null until it says. */
  link: LinkCloud | null;
  /** The client list names the laptop's cloud link (role `cloud`). Through the cloud, the laptop's list comes only while
   * the link is online (the cloud's mergedClients). */
  linkListed: boolean;
}

/** Nothing known of the cloud (a test, the demo). */
export const NO_CLOUD: CloudView = Object.freeze({ viaCloud: false, link: null, linkListed: false });

/** This console's CloudView from what it hears: its page's place, the relay's `link.cloud` and the client list. */
export const cloudView = (viaCloud: boolean, link: LinkCloud | null, clients: RelayClients['clients']): CloudView => ({
  viaCloud,
  link,
  linkListed: clients.some((c) => c.role === 'cloud'),
});

/**
 * The cloud's chip: up while the show reaches the cloud. On the laptop's network the relay says (`link.cloud`); through
 * the cloud, the laptop's link is listed only while it is online. Unknown without the relay, or before it says.
 */
function cloudLink(connected: boolean, cloud: CloudView): LinkState {
  if (!connected) return 'unknown';
  if (cloud.viaCloud) return cloud.linkListed ? 'up' : 'down';
  return cloud.link ? (cloud.link.online ? 'up' : 'down') : 'unknown';
}

/** The connection chips. The phones' feed is live exactly while the show reaches the cloud (the phones follow the cloud). */
export function linksOf(connected: boolean, showOnline: boolean, wii: WiiStatus = 'unsupported', cloud: CloudView = NO_CLOUD): Links {
  const toCloud = cloudLink(connected, cloud);
  return {
    relay: connected ? 'up' : 'down',
    // Without the relay we can't know whether the show page is open.
    show: !connected ? 'unknown' : showOnline ? 'up' : 'down',
    cloud: toCloud,
    feed: toCloud,
    wii: wiiLink(wii),
  };
}

/** The Mòbils chip's count: the phones following the feed, as the laptop's link read it from the cloud; null ("—") when
 * not known (no relay, the cloud down, not read yet, or a console through the cloud, which the relay doesn't tell). */
export function phonesCount(connected: boolean, cloud: CloudView): number | null {
  return connected && !cloud.viaCloud && cloud.link?.online ? cloud.link.phones : null;
}

/** The header's chips (the menu lists every link): the cloud, the LAN link to the laptop, the phones, the Wii. */
export const HEADER_CHIPS = ['cloud', 'lan', 'feed', 'wii'] as const;
export type HeaderChip = (typeof HEADER_CHIPS)[number];

/**
 * The header's chips from the links. LAN is the way to the show laptop: up only when both its relay and the
 * show page on it answer (commands get through), down otherwise.
 */
export function headerChips(links: Links): Record<HeaderChip, LinkState> {
  const lan: LinkState = links.relay === 'up' && links.show === 'up' ? 'up' : links.relay === 'unknown' ? 'unknown' : 'down';
  return { cloud: links.cloud, lan, feed: links.feed, wii: links.wii };
}

/** How the Drift chip looks: on time, running late, or ahead. */
export type DriftTone = 'onTime' | 'late' | 'early';

/** "On time" is whatever the shared `formatDrift` calls on time, so the chip's colour and its words agree. */
export function driftTone(sec: number | null | undefined): DriftTone {
  if (sec === null || sec === undefined || !Number.isFinite(sec) || formatDrift(sec) === formatDrift(0)) return 'onTime';
  return sec > 0 ? 'late' : 'early';
}

/** The Drift chip: its words and tone. */
export interface DriftChip {
  text: string;
  tone: DriftTone;
}

/**
 * The one Drift the console shows, in the header and in the menu's «Final previst de la nit», so the two always agree.
 * It is the engine's `roundDriftSec`, the only Drift it measures (against the round's target end, which it fixes at
 * the round's start; the night's expected end carries it on): its `gameDriftSec` has no target to measure against and
 * is always null, which read as «a l'hora» in the menu while the header said «−13 min». None before the night and
 * none after it (D365): there is no round to be late in.
 */
export function driftChip(schedule: Pick<ScheduleInfo, 'roundDriftSec'>, scene: ShowScene): DriftChip | null {
  if (scene === 'before' || scene === 'after') return null;
  return { text: formatDrift(schedule.roundDriftSec), tone: driftTone(schedule.roundDriftSec) };
}

/** The one alert the console shows above everything, most serious first. */
export type ConsoleAlert = 'disconnected' | 'unpaired' | 'showOffline' | 'waiting' | 'audioStalled' | 'musicStopped' | 'loadFailed' | 'locked' | 'noCards';

export interface AlertInput {
  connected: boolean;
  showOnline: boolean;
  hasState: boolean;
  status: ShowStatus | null;
  /** Connected for a while but the relay has sent nothing (it ignores unpaired devices on the hotspot). */
  unpaired?: boolean;
  /** The show page's audio clock stopped (D284, `ShowState.audioStalled`): nothing advances until it's fixed. */
  audioStalled?: boolean;
  /** The safety net's alert (D366, `ShowState.musicAlert`): the music stopped by itself, or the next song didn't load. */
  musicAlert?: 'silence' | 'loadFailed' | null;
  /** No valid cards in play for the round in play or about to be shuffled (D335, logic/no-cards.ts noCardsWarning). */
  noCards?: boolean;
}

export function consoleAlert({ connected, showOnline, hasState, status, unpaired = false, audioStalled = false, musicAlert = null, noCards = false }: AlertInput): ConsoleAlert | null {
  if (!connected) return 'disconnected';
  if (unpaired) return 'unpaired';
  if (!showOnline) return 'showOffline';
  if (!hasState) return 'waiting';
  if (audioStalled) return 'audioStalled';
  if (musicAlert === 'silence') return 'musicStopped';
  if (musicAlert === 'loadFailed') return 'loadFailed';
  if (status === 'locked') return 'locked';
  if (noCards) return 'noCards';
  return null;
}

/** Commands can reach the engine: the relay is up and the show page is on it. */
export const isOnline = (connected: boolean, showOnline: boolean): boolean => connected && showOnline;

/** The real Heat as a whole percentage, or null without one. */
export function heatPercent(heat: number | null | undefined): number | null {
  if (heat === null || heat === undefined || !Number.isFinite(heat)) return null;
  return Math.round(Math.min(1, Math.max(0, heat)) * 100);
}

/**
 * How many songs have landed in the round the header names (the user's F29): its counted landings (Back takes one
 * off), in play, its Checks and Celebrations, and in the Break after it (that round's total). Null where the header
 * names no round in play: before the night, a round's intro before its Shuffle (the header names the new round while
 * the engine's is still the last one) and after the night. Private: the console's header only.
 */
export function playedCount(state: Pick<ShowState, 'round' | 'queue'> | null, flow: Pick<FlowFields, 'scene' | 'intro'>): number | null {
  if (!state || state.round.number < 1) return null;
  if (flow.scene === 'before' || flow.scene === 'after' || (flow.scene === 'roundStart' && flow.intro)) return null;
  return state.queue.position + 1;
}

/** A round the header names (S.header.round): its number in the plan and its kind. */
export interface RoundOnScreen {
  number: number;
  kind: RoundKind;
}

/**
 * The round the header names: the one being introduced in `roundStart` (what the projector shows), else the
 * engine's current round (in the Interval, the one that just ended; the Interval panel names the next).
 * Null before the first round (the header then says "Quina Musical").
 */
export function roundOnScreen(state: ShowState | null, flow: FlowFields): RoundOnScreen | null {
  if (!state) return null;
  const intro = flow.intro;
  if (flow.scene === 'roundStart' && intro) return { number: intro.round, kind: intro.kind };
  const of = (number: number) => ({ number, kind: state.round.kind });
  if (flow.scene === 'roundStart' && flow.shuffle) return of(flow.shuffle.round);
  if (flow.scene === 'before' || state.round.number < 1) return null;
  return of(state.round.number);
}

/**
 * The round the header names: none before the first round and none after the night (D365: «Quina Musical», as at
 * the doors), else roundOnScreen's.
 */
export function headerRound(state: ShowState | null, flow: FlowFields): RoundOnScreen | null {
  return flow.scene === 'after' ? null : roundOnScreen(state, flow);
}

/**
 * The round still to come that the header names on its own, its name larger, with no Heat meter and no played count
 * (the user's F52 and F67, 30 Nov: "in the break: on top left panel, the thermometer and played songs dont make sense,
 * remove them ... for now just the upcoming quina name larger font size"): in the Break the next round (its kind from
 * the plan), and at a round's intro before its Shuffle that round (the user's "In the break, while in the next quina
 * intro"). Null elsewhere: the header's usual round, meter and count.
 */
export function upcomingRound(state: ShowState | null, flow: FlowFields, plan: Pick<GamePlan, 'rounds'> | null): RoundOnScreen | null {
  if (!state) return null;
  if (flow.scene === 'interval' && flow.interval) return roundAt(plan, flow.interval.nextRound);
  if (flow.scene === 'roundStart' && flow.intro) return { number: flow.intro.round, kind: flow.intro.kind };
  return null;
}

/** This machine (the laptop itself), where the relay needs no token. */
export function isLoopback(hostname: string): boolean {
  const h = hostname.replace(/^\[|\]$/g, '');
  return h === 'localhost' || h === '::1' || /^127\./.test(h);
}

/**
 * The relay sends an unpaired device nothing at all, not even who is connected. So: connected, no client
 * list and no state after `graceMs`, on an address other than the laptop's own.
 */
export function looksUnpaired(input: { connected: boolean; heardClients: boolean; hasState: boolean; hostname: string; connectedForMs: number; graceMs: number }): boolean {
  return input.connected && !input.heardClients && !input.hasState && !isLoopback(input.hostname) && input.connectedForMs >= input.graceMs;
}
