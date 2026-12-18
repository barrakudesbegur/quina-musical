// What the always-visible header shows: the connections, the console-wide alert, the round on screen, the
// Heat and the night's Drift. Pure: everything comes in as arguments.
import { roundInPlay, roundOnScreen, type LinkCloud, type OutOfPlayFields, type PlannedRounds, type RelayClients, type NightSchedule, type RoundRef, type ScheduleInfo, type ShowStatus } from '@quina/protocol';
import { formatDrift } from '../../../packages/rules/time.ts';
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

/** How the night's Drift chip looks: on time (plain), late (gold), early (cyan), or late beyond Auto's reach (red). */
export type DriftTone = 'onTime' | 'late' | 'early' | 'outOfReach';

/** The night's Drift chip: its words and tone. */
export interface DriftChip {
  text: string;
  tone: DriftTone;
}

/** Within this of the target, either way, the night is «a l'hora» (the 19 Dec console). */
export const NIGHT_ON_TIME_SEC = 120;
/** Red only past this late, and only when Auto has no room left. */
export const NIGHT_OUT_OF_REACH_SEC = 600;
/**
 * Auto's levers at their limits (the engine's PACE.nudgeLimits[0] and NIGHT.breakLimitsSec[0], checked equal by
 * tests/ui/console/header-and-pace.test.ts): the songs at ×0.8, the next normal Break at a minute.
 */
export const AUTO_LIMITS = Object.freeze({ paceFactor: 0.8, breakSec: 60 });

/** Auto has no room left to catch up: a Pace picked by hand, or both its levers at their limits (or no Break left). */
export function autoOutOfRoom(steer: NightSchedule['steer']): boolean {
  if (steer === null) return true;
  return steer.paceFactor <= AUTO_LIMITS.paceFactor + 0.005 && (steer.breakSec === null || steer.breakSec <= AUTO_LIMITS.breakSec);
}

/**
 * The one Drift the console shows, in the header beside the moon's end and in the menu's «Final previst de la nit»: the
 * night's (`gameDriftSec`, the steered end against the plan's «Final previst»), in every scene with a target, the Break
 * included (the user's approved console, 19 Dec 2026, option A; it replaced the round's Drift chip). Within ±2 min
 * «a l'hora», plain; late gold («+6 min»), early cyan («−3 min»); red only more than 10 min late with Auto out of room
 * (autoOutOfRoom). None without a target.
 */
export function nightDriftChip(schedule: Pick<ScheduleInfo, 'gameDriftSec' | 'night'>): DriftChip | null {
  const sec = schedule.gameDriftSec;
  const night = schedule.night;
  if (!night || sec === null || !Number.isFinite(sec)) return null;
  if (Math.abs(sec) < NIGHT_ON_TIME_SEC) return { text: formatDrift(0), tone: 'onTime' };
  const text = `${sec > 0 ? '+' : '−'}${Math.round(Math.abs(sec) / 60)} min`;
  if (sec < 0) return { text, tone: 'early' };
  return { text, tone: sec > NIGHT_OUT_OF_REACH_SEC && autoOutOfRoom(night.steer) ? 'outOfReach' : 'late' };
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
 * off), while it is in play: its songs, its Checks and Celebrations. Null while no round is in play (F73, F67: the
 * doors, a Break, a round's intro before its Shuffle, after the night): the header names the round to come there, or
 * none. Private: the console's header only.
 */
export function playedCount(state: OutOfPlayFields | null, plan?: PlannedRounds | null): number | null {
  if (!state || !roundInPlay(state, plan)) return null;
  return state.queue.position + 1;
}

/** A round the header names (S.header.round): its number in the plan and its kind. */
export type RoundOnScreen = Pick<RoundRef, 'number' | 'kind'>;

/**
 * The round the header names (protocol out-of-play.ts roundOnScreen): «Quina Musical» (null) at the doors and after
 * the night (D365), the round being introduced at its intro, in a Break the round after (F51, F67), else the round in
 * play. `upcoming`: it is still to come (out of play), so the header names it on its own, larger, with no Heat meter
 * and no played count (the user's F52 and F67, 30 Nov: "in the break: on top left panel, the thermometer and played
 * songs dont make sense, remove them ... for now just the upcoming quina name larger font size").
 */
export function headerRound(state: OutOfPlayFields | null, plan?: PlannedRounds | null): { round: RoundOnScreen | null; upcoming: boolean } {
  if (!state) return { round: null, upcoming: false };
  const round = roundOnScreen(state, plan);
  return { round, upcoming: round !== null && !roundInPlay(state, plan) };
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
