// What a whole night costs, from what the load test measured and a few stated assumptions about the night. Pure
// arithmetic, so an assumption is easy to change. The account is on Workers Paid until after the night (D442); the Free
// plan's day is there because going back to it before the night would matter.
import { CLOUD, LINK } from '../src/config.ts';

/** Cloudflare's Workers Paid (what 5 USD a month include) and Free (a day, resetting 00:00 UTC), read 17 Dec 2026. */
export const PLANS = Object.freeze({
  paidMonth: { workerRequests: 10_000_000, doRequests: 1_000_000, durationGBs: 400_000, rowsWritten: 50_000_000 },
  freeDay: { workerRequests: 100_000, doRequests: 100_000, durationGBs: 13_000, rowsWritten: 100_000 },
});

export const NIGHT = Object.freeze({
  phones: 400,
  hours: 4,
  rounds: 12,
  songsPerRound: 45,
  /** Each phone looked at again (its socket made anew) this often; one in four loads the page again. */
  glancesPerPhonePerHour: 12,
  reloadShare: 0.25,
  /** The Breaks: eleven of 3 minutes but the Descans's 10 (the plan's schedule), the phones asking the prices every 15 s. */
  breakMinutes: 40,
  pricesEveryS: 15,
  /** The Mac app and the link read /api/ping and /api/stats this often. */
  laptopReadsPerMinute: 14,
  /** GameRoom time per event, ms, taken high. */
  activeMsPerEvent: 20,
});

export interface Measured {
  /** Rows written and messages from the laptop, per live song. */
  rowsPerSong: number;
  linkMessagesPerSong: number;
  /** The sponsors' logos a phone gets (each a Worker request, once a phone). */
  logos: number;
  /** The share of /media/ requests the edge didn't have (each a GameRoom call). */
  logoMissShare: number;
}

export interface Usage {
  workerRequests: number;
  doRequests: number;
  durationGBs: number;
  rowsWritten: number;
}

export function nightUsage(m: Measured, n: typeof NIGHT = NIGHT): Usage {
  const songs = n.rounds * n.songsPerRound;
  const connections = n.phones * (1 + n.glancesPerPhonePerHour * n.hours);
  const pages = n.phones * (1 + n.glancesPerPhonePerHour * n.hours * n.reloadShare);
  const prices = n.phones * (n.rounds + (n.breakMinutes * 60) / n.pricesEveryS);
  const logos = n.phones * m.logos;
  const reads = n.laptopReadsPerMinute * 60 * n.hours;
  const messages = songs * m.linkMessagesPerSong + (n.hours * 3_600_000) / LINK.keepaliveMs;
  const alarms = (n.hours * 3_600_000) / CLOUD.showSilenceMs;
  const events = connections + logos * m.logoMissShare + reads + messages + alarms;
  return {
    // The config is asked with the page and at most once a minute as the phone is looked at again.
    workerRequests: connections * 2 + pages + prices + logos + reads,
    doRequests: connections + logos * m.logoMissShare + reads + messages / 20 + alarms,
    durationGBs: (events * n.activeMsPerEvent * 0.128) / 1_000,
    rowsWritten: songs * m.rowsPerSong + alarms + n.hours * 60 * 2,
  };
}
