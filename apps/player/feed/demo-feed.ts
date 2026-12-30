// DemoFeed: `?demo=<name>` runs the player app on the shared fixtures (ui/fixtures/states.ts), projected through
// the same whitelist and the same `followFeed` path as the real feeds, so every screen can be reviewed without
// the show page, the relay or the cloud. A player demo picks a fixture and may add landings, patch the engine
// state, cut the laptop link, drop the feed, post Admin's notice, keep landing songs (`live`) or publish another plan.
// Fixture names that aren't player demos run as they are; unknown names fall back to `play`.
import { PROTOCOL_VERSION, breakSecAfter, plannedRoundMinutes, type EventOf, type LandingInfo, type ShowState } from '@quina/protocol';
import { DESGRACIAT_LANDED, FIXTURES, FIXTURE_LANDED, FIXTURE_SONGS } from '../../../packages/ui/fixtures/states.ts';
import { SAMPLE_PLAN, demoPlan } from '../../../packages/ui/fixtures/plan.ts';
// The night's own plan (the one Admin saved; public, as phones get it): its 92 sponsors and their uploaded logos, for the
// demos of the end of the night, where a sample's few placeholders never fill the screen (`logo-drift`).
import NIGHT_PLAN from '../../../data/editions/2026.plan.json' with { type: 'json' };
import type { FlowFields } from '../../../packages/ui/flow.ts';
import type { GamePlan, PublicPlan } from '../../../packages/ui/plan.ts';
import type { FeedUpdate, PlayerFeed } from './feed.ts';
import { ProjectedFeedCore } from './projected-feed.ts';
import type { PublicLink } from './public.ts';
import { desgraciatManyDemo } from './stand-demo.ts';

export interface PlayerDemo {
  /** The shared fixture it starts from. */
  fixture: string;
  /** Which cards the demo phone holds ('none' shows the empty, first-open screens), or these card numbers. */
  cards: 'none' | 'default' | readonly number[];
  /** Landings after the fixture's, oldest first. */
  extraLanded?: readonly number[];
  /** Engine-side changes before the projection (a claim's verdict, the round kind…). */
  patch?: (state: ShowState, nowMs: number) => ShowState;
  /** The laptop's link to the cloud, `agoMs` since its last change. */
  link?: { online: boolean; agoMs: number };
  notice?: string;
  /** Keep spinning and landing songs (and land a fixture's running transition), each with its beat as the engine sends
   *  it (`demoBeat`: the incoming song's from the Spin's start, anchored on its landing), so the marks and the bulbs
   *  glide through every Spin. */
  live?: boolean;
  /** The songs a live demo lands first (else LIVE_FIRST). */
  liveFirst?: readonly number[];
  /** Drop the feed after `afterMs`, for `forMs` (the reconnect pill). */
  dropFeed?: { afterMs: number; forMs: number };
  /** Names for the demo's cards (else DEMO_CARDS' own). */
  names?: Readonly<Record<number, string>>;
  /** A live demo's songs that aren't the fixtures' (FIXTURE_SONGS): their title and artist. */
  songs?: Readonly<Record<number, readonly [string, string]>>;
  /** A live demo's pace: a Spin's length, and the wait after a landing (else SPIN_MS, BETWEEN_MS). */
  pace?: { spinMs: number; betweenMs: number };
  /** «Enrere» after `afterMs`: the latest landing is undone, as the console's Back does. */
  undo?: { afterMs: number };
  /** The fixture that takes over after `afterMs`: a round that ends, into the Break or the end (`heat-cool`). */
  next?: { afterMs: number; fixture: string };
  /** The Game plan the demo publishes (else SAMPLE_PLAN). */
  plan?: GamePlan;
  /**
   * Made-up sponsors' logos, by sponsor id, put on the plan the view gets after the phone's own checks (`dressPlan`).
   * They never enter the published plan: a real logo is an upload's path (LOGO_PATH_RE), and these are data URLs.
   */
  logos?: Readonly<Record<string, string>>;
}

/** The demo phone's cards: card 123 (named) and 57 are each 1 song from a Line in the fixture story; 412 is a special card. */
export const DEMO_CARDS: readonly { id: number; name: string | null }[] = [
  { id: 123, name: 'Àvia' },
  { id: 57, name: null },
  { id: 412, name: null },
];

/** The presenters' setting off: the phones' tiles announce no Line or Quina (D289, `announceWins`). */
const quiet = (s: ShowState): ShowState => ({ ...s, game: { ...s.game, announceWins: false } });

/** The round's Heat very hot, as it is at a Quina. */
const veryHot = (s: ShowState): ShowState => ({ ...s, heat: 0.92 });

/** The presenters' verdict on the Check's claim. */
const decided = (status: 'valid' | 'invalid') => (s: ShowState): ShowState => {
  const flow = s as ShowState & Partial<FlowFields>;
  const claimId = flow.check?.claimId;
  const claims = (flow.claims ?? []).map((c) => (c.claimId === claimId ? { ...c, status } : c));
  return { ...flow, claims };
};

/**
 * A made-up wordmark for the prizes demos (the Premis drawer, D244): an SVG data URL. The plan's checks turn any logo
 * that isn't an upload's path into null, so the demo puts these on after them (`PlayerDemo.logos`). Real sponsors'
 * names and logos never live in this repo.
 */
const demoLogo = (w: number, h: number, fill: string, text: string): string =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" rx="${h / 5}" fill="${fill}"/><text x="50%" y="64%" text-anchor="middle" font-family="Arial Black,sans-serif" font-size="${Math.round(Math.min(h / 2.6, (w * 1.4) / text.length))}" fill="#fff">${text}</text></svg>`)}`;

/** Logos of every shape (wide, square, tall) for most of the sample plan's sponsors; a few keep none, as some will. */
const DEMO_LOGOS: Readonly<Record<string, string>> = {
  'patrocinador-1': demoLogo(300, 110, '#C45A00', 'P1'),
  'patrocinador-2': demoLogo(120, 120, '#2D8FC4', 'P2'),
  'patrocinador-3': demoLogo(100, 140, '#157140', 'P3'),
  'patrocinador-4': demoLogo(260, 110, '#C42F7A', 'P4'),
  'patrocinador-5': demoLogo(140, 140, '#7D4BC4', 'P5'),
  'patrocinador-6': demoLogo(320, 90, '#17132B', 'P6'),
  'patrocinador-8': demoLogo(200, 120, '#B8401A', 'P8'),
  'patrocinador-9': demoLogo(120, 120, '#0B5C5E', 'P9'),
  'patrocinador-10': demoLogo(280, 100, '#5A1A10', 'P10'),
  'patrocinador-11': demoLogo(130, 130, '#3B1E6E', 'P11'),
  'patrocinador-12': demoLogo(240, 110, '#1C8A6A', 'P12'),
  'forn-del-poble': demoLogo(300, 100, '#A86A00', 'FORN'),
  'botiga-esports': demoLogo(140, 140, '#2D5FC4', 'ESPORTS'),
  'restaurant-port': demoLogo(100, 140, '#0F6E8C', 'PORT'),
};

/** The Break's end moved to `ms` from now (the console's «Acaba a les»), for the Break page's demos. */
const breakEndsIn = (ms: number) => (s: ShowState, nowMs: number): ShowState => {
  const flow = s as ShowState & Partial<FlowFields>;
  return flow.interval ? ({ ...flow, interval: { ...flow.interval, guideEndMs: nowMs + ms } } as ShowState) : s;
};

/** The Break before round `next` (the fixture's is before Quina 4). */
const breakBefore = (next: number) => (s: ShowState): ShowState => {
  const flow = s as ShowState & Partial<FlowFields>;
  return flow.interval ? ({ ...flow, interval: { ...flow.interval, nextRound: next } } as ShowState) : s;
};

/**
 * The 2026 night's plan (12 rounds of 17.5 minutes on average, 2-minute Intervals, the 10-minute Descans after the
 * Desgraciat: its «Final previst» 4 h after the start) starting at `startAtMs`, the doors an hour before.
 */
const nightFrom = (startAtMs: number): GamePlan => ({
  ...(NIGHT_PLAN as GamePlan),
  schedule: { doorsAtMs: startAtMs - 60 * 60_000, startAtMs, roundMinutes: 17.5, intervalMinutes: 2, throws: [{ afterRound: 6, minutes: 10 }] },
});

/**
 * The engine's timetable (`schedule.night`, its public part what phones get) for rounds `from`..12, the first at
 * `firstMs`: each round its planned length (plannedRoundMinutes), then its Interval or the Descans after the Desgraciat.
 * Off the minute on purpose: Horari shows it to the minute.
 */
const nightTimetable = (from: number, firstMs: number) => (s: ShowState): ShowState => {
  const plan = nightFrom(0);
  const minutes = plannedRoundMinutes(plan);
  const rounds: { number: number; startMs: number }[] = [];
  let at = firstMs;
  let endMs = firstMs;
  for (let n = from; n <= 12; n++) {
    rounds.push({ number: n, startMs: Math.round(at) });
    endMs = Math.round(at + minutes[n - 1]! * 60_000);
    at = endMs + 1000 * breakSecAfter(plan, n, 0);
  }
  return { ...s, schedule: { ...s.schedule, night: { targetEndMs: endMs, steeredEndMs: endMs, steer: { paceFactor: 1, breakSec: 120 }, public: { rounds, endMs } } } };
};

/** The next whole hour at least 30 minutes away: the night's start in `scheduleBefore`. */
const nextHour = (): number => Math.ceil((Date.now() + 30 * 60_000) / 3_600_000) * 3_600_000;

/** Every player state, by demo name. The README lists the URLs. */
export const PLAYER_DEMOS: Record<string, PlayerDemo> = {
  before: { fixture: 'before', cards: 'none' },
  beforeCards: { fixture: 'before', cards: 'default' },
  /** Quina 4's Intro after a Break (the presenters present it): the Break page for Quina 4, «Parlen els presentadors» on
   *  top, no prizes (the user, 4 Dec). */
  roundStart: { fixture: 'roundStart', cards: 'default' },
  /** Quina 6's Intro, the round that plays the normal card's other side: «Gireu el cartró!»; and the Break before it. */
  turnCard: { fixture: 'turnCard', cards: 'default' },
  turnCardBreak: { fixture: 'interval', cards: 'default', patch: breakBefore(8) },
  /** The night's first Intro at its Welcome: round 1's prizes still locked in Premis. */
  introWelcome: { fixture: 'openingWelcome', cards: 'default' },
  /** The night's first round's Intro: the doors' welcome stays, the header says the presenters are speaking. */
  introFirst: { fixture: 'roundStart', cards: 'default', patch: (s) => ({ ...s, intro: s.intro && { ...s.intro, round: 1, afterBreak: false } }) },
  shuffle: { fixture: 'shuffle', cards: 'default' },
  play: { fixture: 'play', cards: 'default' },
  live: { fixture: 'play', cards: 'default', live: true },
  spin: { fixture: 'spin', cards: 'default', live: true },
  /** The home's spins (§8 Y2): «Waka Waka» lands (one line), then «Vivir Así Es Morir de Amor» (two lines: the full drum
   *  grows, the views slide), then «Dancing in the Moonlight» (shorter again); the words stay, faded, while it turns. */
  spinLong: { fixture: 'spin', cards: 'default', live: true, liveFirst: [73, 16, 69] },
  suspense: { fixture: 'suspense', cards: 'default' },
  hold: { fixture: 'hold', cards: 'default' },
  /** Card 123's top Line is complete: plain marks, nothing announced. */
  lineDone: { fixture: 'play', cards: 'default', extraLanded: [69] },
  /** Card 123 is 1 song from Quina (a Line was confirmed earlier). */
  nearBingo: { fixture: 'play', cards: 'default', extraLanded: [69, 11, 64, 55], patch: (s) => ({ ...s, round: { ...s.round, lineConfirmed: true } }) },
  /** Card 123's last song just landed: every song marked, nothing announced (players claim it themselves). */
  cardFull: { fixture: 'play', cards: 'default', extraLanded: [69, 11, 64, 55, 66], patch: (s) => ({ ...s, round: { ...s.round, lineConfirmed: true } }) },
  /** Live, the your-song look (D74): 69 and 64 are on #123 and #57 (two in a row), 74 only on #412, which doesn't play
   * a regular round, then 20 is on #57 again. `lineDone` opens on one of your songs already playing (no flash). */
  yourSong: { fixture: 'play', cards: 'default', live: true, liveFirst: [69, 64, 74, 20] },
  special: { fixture: 'play', cards: 'default', patch: (s) => ({ ...s, round: { ...s.round, kind: 'special' } }) },
  // The collapsed cards (D289; boards Mobil-Plegats): the default cards collapse (#123 and #57 play, #412 rests). `lineDone`
  // and `cardFull` above show «LÍNIA!» and «QUINA!» on Àvia's tile; these the rest of A's states.
  /** «Waka Waka» (64) is on both playing tiles: each marks it with the running dashes, in step; no Line. */
  tilesBoth: { fixture: 'play', cards: 'default', extraLanded: [64] },
  /** As `lineDone` with the presenters' setting off (`announceWins`): the Line is marked as usual, nothing announced. */
  lineQuiet: { fixture: 'play', cards: 'default', extraLanded: [69], patch: quiet },
  /** A song after Àvia's Line, unclaimed: «LÍNIA!» has gone (the winning song passed). */
  linePassed: { fixture: 'play', cards: 'default', extraLanded: [69, 50] },
  /** As `cardFull` with the setting off: twelve marks and the rosette, nothing more. */
  cardFullQuiet: { fixture: 'play', cards: 'default', extraLanded: [69, 11, 64, 55, 66], patch: (s) => quiet({ ...s, round: { ...s.round, lineConfirmed: true } }) },
  /** A song after Àvia's Quina, unclaimed: «QUINA!» has gone, her header keeps its stripes until it is validated. */
  quinaPassed: { fixture: 'play', cards: 'default', extraLanded: [69, 11, 64, 55, 66, 50], patch: (s) => ({ ...s, round: { ...s.round, lineConfirmed: true } }) },
  /** The Quina Especial with two especial cards (#412, #405) as tiles; the normal ones rest as headers. */
  specialTiles: { fixture: 'play', cards: [412, 405, 123, 57], patch: (s) => ({ ...s, round: { ...s.round, kind: 'special', cardType: 'especial', side: 2 } }) },
  // The garland at each Heat level (ANIMATIONS.md "The garland's lights"): cool, warm, hot, very hot (flames).
  heatCold: { fixture: 'playCold', cards: 'default' },
  heatWarm: { fixture: 'playWarm', cards: 'default' },
  heatHot: { fixture: 'playHot', cards: 'default' },
  heatFire: { fixture: 'playFire', cards: 'default' },
  /** Your song (the `party` lights) with the Heat very hot: the party colours and the flames. */
  yourSongFire: { fixture: 'playFire', cards: 'default', live: true, liveFirst: [69, 64, 74, 20] },
  check: { fixture: 'check', cards: 'default' },
  checkValid: { fixture: 'checkValid', cards: 'default', patch: decided('valid') },
  checkInvalid: { fixture: 'check', cards: 'default', patch: decided('invalid') },
  celebration: { fixture: 'celebration', cards: 'default' },
  celebrationBingo: { fixture: 'celebrationBingo', cards: 'default' },
  interval: { fixture: 'interval', cards: 'default' },
  // The Break's page (Q38), with the sponsors' logos (made up): before Quina 4 with 2:20 left (#123 and #57 play it,
  // #412 doesn't); with under a minute left; once its time is up («Ara»); before the Quina Especial (the especial cards
  // play, at their fixed price); on a phone with no cards (the empty state in the cards' place).
  break: { fixture: 'interval', cards: 'default', logos: DEMO_LOGOS },
  breakAfterPlay: { fixture: 'play', cards: 'default', logos: DEMO_LOGOS, next: { afterMs: 4000, fixture: 'interval' } },
  breakEnding: { fixture: 'interval', cards: 'default', logos: DEMO_LOGOS, patch: breakEndsIn(50_000) },
  breakOver: { fixture: 'interval', cards: 'default', logos: DEMO_LOGOS, patch: breakEndsIn(-5_000) },
  breakSpecial: { fixture: 'interval', cards: [123, 57, 412, 405], logos: DEMO_LOGOS, patch: breakBefore(7) },
  breakDesgraciat: { fixture: 'interval', cards: [123, 57, 412, 405], logos: DEMO_LOGOS, patch: breakBefore(5) },
  breakNoCards: { fixture: 'interval', cards: 'none', logos: DEMO_LOGOS },
  after: { fixture: 'after', cards: 'default', plan: NIGHT_PLAN as GamePlan },
  // A round ends very hot and the garland cools down (`heat-cool`): its Quina's Celebration, then the Break, or the end
  // after the night's last; and ended by hand from the round, with the flames burning.
  roundOver: { fixture: 'celebrationBingo', cards: 'default', patch: veryHot, next: { afterMs: 3000, fixture: 'interval' } },
  nightOver: { fixture: 'celebrationBingo', cards: 'default', plan: NIGHT_PLAN as GamePlan, patch: veryHot, next: { afterMs: 3000, fixture: 'after' } },
  roundDropped: { fixture: 'playFire', cards: 'default', next: { afterMs: 3000, fixture: 'interval' } },
  pause: { fixture: 'pause', cards: 'default' },
  /** Before the start with the plan's start time 25 minutes away: «Comencem cap a les …» and its countdown. */
  beforeStart: { fixture: 'beforeStart', cards: 'default', plan: demoPlan('beforeStart') },
  offline: { fixture: 'play', cards: 'default', link: { online: false, agoMs: 25_000 } },
  reconnect: { fixture: 'play', cards: 'default', dropFeed: { afterMs: 1500, forMs: 6000 } },
  notice: { fixture: 'play', cards: 'default', notice: 'El bar tanca a les 00:30. Gràcies per venir!' },
  // The Desgraciat round (Quina 5 in the shared fixtures, played on the normal cards; ANIMATIONS.md › The
  // Desgraciat round › Player app). Of the demo cards, «Breaking Free» (11) sinks #123 and «SUPERESTRELLA» (60)
  // sinks #57; #412 is an especial card, so it doesn't play. In the fixtures' story #57 is the last one standing.
  /** Two landings in: both playing cards stand (DEMPEUS). */
  desgraciat: { fixture: 'desgraciat', cards: 'default' },
  /** Live: «Breaking Free» lands and sinks #123 (`card-fall`); later landings on it only stamp their ✗. */
  desgraciatFall: { fixture: 'desgraciat', cards: 'default', live: true, liveFirst: [11, ...DESGRACIAT_LANDED.slice(2).filter((id) => id !== 11)] },
  /** Both playing cards seated (ASSEGUT), each with the ✗s of its landed songs. */
  desgraciatSeated: { fixture: 'desgraciat', cards: 'default', extraLanded: [30, 11, 45, 60, 56, 41] },
  /** #57, one of the phone's cards, is the last standing and confirmed: its card glowing, the nino, no title. */
  desgraciatMine: { fixture: 'celebrationStanding', cards: 'default' },
  /** Someone else's card (#57) is the last standing: the prize and confetti, no title, no card number. */
  desgraciatOther: { fixture: 'celebrationStanding', cards: [123, 412] },
  /**
   * The Premis drawer (D244) with sponsors' logos (made up): Quina 3 is on, 1 and 2 done (Quina 2's Line won by #57, one
   * of the phone's cards), 4 to 8 locked («Premis sorpresa» and the sponsors). Open it with `&open=premis`.
   */
  prizes: {
    fixture: 'play',
    cards: 'default',
    logos: DEMO_LOGOS,
    patch: (s) => ({ ...s, winners: (s as ShowState & Partial<FlowFields>).winners?.map((w) => (w.round === 2 && w.kind === 'line' ? { ...w, cardId: 57 } : w)) }) as ShowState,
  },
  /** The same in the Interval before Quina 4 (its prizes still locked): no tag on the selector (5 Dec: the user removed «La següent»). */
  prizesInterval: { fixture: 'interval', cards: 'default', logos: DEMO_LOGOS },
  /** Every prize kept secret until the presenters reveal it (GamePlan.prizeReveal 'allSecret'): Premis shows the
   * "Secrets" lock on every round not revealed yet. */
  prizesSecret: { fixture: 'play', cards: 'default', plan: { ...SAMPLE_PLAN, prizeReveal: 'allSecret' } },
  /** «Tots públics» (GamePlan.prizeReveal 'allPublic', the user, 5 Dec): every round's prizes from the start, no lock. */
  prizesPublic: { fixture: 'play', cards: 'default', logos: DEMO_LOGOS, plan: { ...SAMPLE_PLAN, prizeReveal: 'allPublic' } },
  /**
   * A plan with the doors' time, a start time and Throws after Quina 2 and Quina 6, set so Quina 3 starts on time:
   * Horari shows every row, "Venda de cartrons" and the "Primer descans" done, "~" times for what's next, the
   * "Segon descans" among them, then "Fi".
   */
  schedule: {
    fixture: 'play',
    cards: 'default',
    plan: (() => {
      const startAtMs = (Math.floor(Date.now() / 60_000) - 66) * 60_000;
      const throws = [{ afterRound: 2, minutes: 6 }, { afterRound: 6, minutes: 6 }];
      return { ...SAMPLE_PLAN, schedule: { doorsAtMs: startAtMs - 30 * 60_000, startAtMs, roundMinutes: 22, intervalMinutes: 4, throws } };
    })(),
  },
  /**
   * Horari before the night with the engine's timetable (the user, 18 Dec 2026): the 2026 plan starting at the next
   * whole hour, «~» rows from the engine, «En directe», and «Fi» the plan's «Final previst» rounded up to the
   * quarter hour (start + 4 h). Open it with `&open=horari`.
   */
  scheduleBefore: {
    fixture: 'before',
    cards: 'default',
    plan: nightFrom(nextHour()),
    patch: (s) => nightTimetable(1, nextHour() + 20_000)(s),
  },
  /**
   * Horari during Quina 3 with the engine's timetable: Quines 1 and 2 at their real times (no «~»), Quina 4 onwards
   * and «Fi» from the engine, to the minute (a «Fi» before the planned end shows as it is). `&open=horari`.
   */
  scheduleLive: {
    fixture: 'play',
    cards: 'default',
    plan: nightFrom(Math.floor(Date.now() / 60_000) * 60_000 - 92 * 60_000),
    patch: (s, nowMs) => nightTimetable(4, nowMs + 9 * 60_000 + 20_000)(s),
  },
};

/** The demo for a name: a player demo, else a shared fixture as it is, else `play`. */
export function demoFor(name: string): PlayerDemo {
  return desgraciatManyDemo(name) ?? PLAYER_DEMOS[name] ?? (FIXTURES[name] ? { fixture: name, cards: 'default' } : PLAYER_DEMOS.play);
}

const LIVE_FIRST = [74, 69, 20, 11, 64, 55, 66];

/** A live demo song's beat (`state.beat`), made up from its id (84–143 bpm, 4/4), a bar starting at `downbeatAtMs`. */
export const demoBeat = (songId: number, downbeatAtMs: number): ShowState['beat'] => ({ bpm: 84 + ((songId * 37) % 60), beatsPerBar: 4, downbeatAtMs });
const SPIN_MS = 6000;
const BETWEEN_MS = 4000;
const SLOT_MS = 14_000;
/** A landing's Heat sample, as the engine sends one: some seconds after it (never at it), eased over 15 s. */
const HEAT_AFTER_LANDING_MS = 6000;
const HEAT_EASE_MS = 15_000;

/** The engine's `heat.sample`, for the demo's own engine. */
const heatSample = (value: number, fromMs: number, toMs: number): EventOf<'heat.sample'> => ({ v: PROTOCOL_VERSION, type: 'heat.sample', value, fromMs, toMs });

/** A demo round's public drum seed (D237), as the engine would journal it: fixed per round, so a demo replays. */
const demoDrumSeed = (round: number): number => Math.imul(0x9e3779b9, round + 1) >>> 0;

/** A Spin as the engine schedules it, for its public timing and seed (the projection keeps only those). */
function scheduled(id: string, to: number, position: number, spinStartAtMs: number, landAtMs: number, phase: ShowState['phase']): EventOf<'transition.scheduled'> {
  return {
    v: PROTOCOL_VERSION, type: 'transition.scheduled', id, reqId: null, from: null, to, position, phase, recipe: 'R1', recipeName: 'demo',
    exit: null, shape: 'S1', spinStartAtMs, exitAtMs: landAtMs, landAtMs, durationMs: landAtMs - spinStartAtMs, hookId: 'h1', bpm: null,
    drum: { removeId: null, targetId: to, minLaps: 1 }, spinSeed: Math.imul(0x85ebca6b, position + 7) >>> 0,
  };
}

/** A song as the engine names it: a demo's own songs first, else the fixtures'. */
const songRef = (songId: number, songs: PlayerDemo['songs'] = FIXTURE_SONGS) => ({ songId, title: songs[songId]?.[0] ?? `Cançó ${songId}`, artist: songs[songId]?.[1] ?? '' });

/** The fixtures' stories: Quina 3's, and the Desgraciat round's (Quina 5). */
const STORIES: readonly (readonly number[])[] = [FIXTURE_LANDED, DESGRACIAT_LANDED];

/**
 * A fixture story's whole round so far (the fixture snapshot carries only its last 10, so a card could look
 * sunk by the wrong song), plus `extra`.
 */
export function storyLandings(state: ShowState, extra: readonly number[], nowMs: number): LandingInfo[] | null {
  const tail = state.landings;
  const last = tail[tail.length - 1]?.position ?? -1;
  const story = tail.length > 0 ? STORIES.find((ids) => tail.every((l) => ids[l.position] === l.songId)) : undefined;
  if (!story && !extra.length) return null;
  const ids = [...(story ? story.slice(0, last + 1) : tail.map((l) => l.songId)), ...extra];
  return ids.map((songId, position) => ({ ...songRef(songId), position, atMs: nowMs - (ids.length - 1 - position) * SLOT_MS, undone: false }));
}

/** A deterministic history for an earlier round (positions 0..count-1). */
function pastRound(round: number, count: number, endMs: number): { position: number; songId: number; atMs: number }[] {
  const ids = Array.from({ length: 77 }, (_, i) => i + 1);
  let seed = round * 7919;
  for (let i = ids.length - 1; i > 0; i--) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const j = seed % (i + 1);
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids.slice(0, count).map((songId, position) => ({ position, songId, atMs: endMs - (count - 1 - position) * SLOT_MS }));
}

export class DemoFeed implements PlayerFeed {
  readonly kind = 'demo' as const;
  readonly name: string;
  readonly demo: PlayerDemo;
  private readonly core: ProjectedFeedCore;
  private engine: ShowState | null = null;
  private link: PublicLink = { online: true, sinceMs: 0 };
  private upcoming: number[] = [];
  private timers: ReturnType<typeof setTimeout>[] = [];
  private online = false;

  constructor(name: string) {
    this.name = name;
    this.demo = demoFor(name);
    this.core = new ProjectedFeedCore();
  }

  start(): void {
    if (this.engine) return;
    const now = Date.now();
    let state = FIXTURES[this.demo.fixture](now).state as ShowState;
    const full = storyLandings(state, this.demo.extraLanded ?? [], now);
    if (full) {
      const latest = full[full.length - 1].songId;
      state = { ...state, landings: full, queue: { ...state.queue, position: full.length - 1 }, current: { ...songRef(latest, this.demo.songs), hookId: 'h1', firstPlay: false, posSec: 6, endsAtMs: now + 60_000 } };
    }
    if (this.demo.patch) state = this.demo.patch(state, now);
    // A live demo's song is heard with its beat (the incoming one's while a fixture's Spin runs), as the engine sends it.
    if (this.demo.live && !state.beat) {
      const t = state.transition;
      if (t) state = { ...state, beat: demoBeat(t.to, t.landAtMs) };
      else if (state.current) state = { ...state, beat: demoBeat(state.current.songId, now - 1000) };
    }
    this.engine = state;
    this.link = this.demo.link ? { online: this.demo.link.online, sinceMs: now - this.demo.link.agoMs } : { online: true, sinceMs: now - 60 * 60_000 };
    // Earlier rounds, so Historial and Premis have something to show.
    const n = state.round.number;
    for (let r = 1; r < n; r++) {
      const count = 49 + ((r * 3) % 7);
      const startedAtMs = now - (n - r + 1) * 30 * 60_000;
      const endedAtMs = now - (n - r) * 30 * 60_000;
      this.core.projector.seedRound(r, 'normal', startedAtMs, true, pastRound(r, count, endedAtMs), undefined, undefined, demoDrumSeed(r));
      // Its intro two minutes before its Shuffle (round 1's is the night's opening), its Break right after it.
      this.core.projector.seedMoments(r, { introAtMs: startedAtMs - 2 * 60_000, breakAtMs: endedAtMs });
    }
    const landed = new Set([...state.landings.map((l) => l.songId), ...(state.transition ? [state.transition.to] : [])]);
    this.upcoming = [...(this.demo.liveFirst ?? LIVE_FIRST), ...Array.from({ length: 77 }, (_, i) => i + 1)].filter((id, i, all) => !landed.has(id) && all.indexOf(id) === i);
    this.later(50, () => {
      this.online = true;
      this.core.setOnline(true);
      // The fixture's running Spin, scheduled as it is first seen (its public seed).
      const t = this.engine?.transition;
      if (t && this.engine) this.core.projector.ingest(scheduled(t.id, t.to, this.engine.queue.position + 1, Date.now(), t.landAtMs, this.engine.phase), Date.now());
      // The fixture's Heat, its sample already arrived (as the fixtures give the projector, fixtures/states.ts withHeat).
      const heat = this.engine?.heat;
      if (heat != null) this.core.projector.ingest(heatSample(heat, Date.now() - 40_000, Date.now() - 20_000), Date.now());
      this.ingestState();
      if (this.engine) this.core.projector.setDrumSeed(this.engine.round.number, demoDrumSeed(this.engine.round.number));
      this.publish();
      if (this.demo.live) this.continueLive();
    });
    const next = this.demo.next;
    if (next) {
      this.later(next.afterMs, () => {
        this.engine = FIXTURES[next.fixture](Date.now()).state as ShowState;
        this.ingestState();
      });
    }
    const undo = this.demo.undo;
    if (undo) this.later(undo.afterMs, () => this.undoLatest());
    const drop = this.demo.dropFeed;
    if (drop) {
      this.later(drop.afterMs, () => this.setOnline(false));
      this.later(drop.afterMs + drop.forMs, () => this.setOnline(true));
    }
  }

  stop(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  now(): number {
    return this.core.now();
  }

  setCards(): void {
    // Demo only.
  }

  subscribe(listener: (update: FeedUpdate) => void): () => void {
    return this.core.subscribe(listener);
  }

  /** The demo's made-up logos on the checked plan, by sponsor id (PlayerDemo.logos); other sponsors as they are. */
  dressPlan(plan: PublicPlan): PublicPlan {
    const logos = this.demo.logos;
    if (!logos) return plan;
    return { ...plan, sponsors: plan.sponsors.map((s) => (logos[s.id] ? { ...s, logo: logos[s.id] } : s)) };
  }

  private later(ms: number, fn: () => void): void {
    this.timers.push(setTimeout(fn, ms));
  }

  private setOnline(online: boolean): void {
    this.online = online;
    this.core.setOnline(online);
    if (online) this.publish();
  }

  private ingestState(): void {
    if (!this.engine) return;
    this.core.projector.ingest({ ...this.engine, atMs: Date.now() }, Date.now());
    this.publish();
  }

  private publish(): void {
    if (!this.online) return;
    this.core.publish({
      nowMs: Date.now(),
      edition: SAMPLE_PLAN.edition,
      gameId: `demo-${this.name}`,
      link: this.link,
      plan: this.demo.plan ?? SAMPLE_PLAN,
      notice: this.demo.notice ?? null,
      soundsDefault: true,
    });
  }

  /** Land a running transition when due, then keep spinning and landing (live demos). */
  private continueLive(): void {
    const t = this.engine?.transition;
    if (t) this.later(Math.max(0, t.landAtMs - Date.now()), () => this.land(t.to, t.id));
    else this.later(this.demo.pace?.betweenMs ?? BETWEEN_MS, () => this.spin());
  }

  private spin(): void {
    const songId = this.upcoming.shift();
    if (!this.engine || songId === undefined) return;
    const id = `demo-${this.engine.queue.position + 1}`;
    const landAtMs = Date.now() + (this.demo.pace?.spinMs ?? SPIN_MS);
    // The target sits in the engine's private field, as in a real show; the projection never reads it.
    // The incoming song's beat from the Spin's start, anchored on its landing (the engine's `state.beat` from the exit on).
    this.engine = { ...this.engine, status: 'transition', autoAtMs: null, transition: { id, recipe: 'R1', phase: this.engine.phase, to: songId, landAtMs }, beat: demoBeat(songId, landAtMs) };
    this.core.projector.ingest(scheduled(id, songId, this.engine.queue.position + 1, Date.now(), landAtMs, this.engine.phase), Date.now());
    this.ingestState();
    this.later(this.demo.pace?.spinMs ?? SPIN_MS, () => this.land(songId, id));
  }

  /** The console's «Enrere»: the latest landing is undone, the song before it is the current one again. */
  private undoLatest(): void {
    const latest = this.engine?.landings.at(-1);
    if (!this.engine || !latest) return;
    const landings = this.engine.landings.slice(0, -1);
    const before = landings.at(-1);
    this.engine = {
      ...this.engine,
      landings,
      queue: { ...this.engine.queue, position: latest.position - 1 },
      current: before ? { ...songRef(before.songId, this.demo.songs), hookId: 'h1', firstPlay: false, posSec: 6, endsAtMs: Date.now() + 60_000 } : null,
    };
    this.core.projector.ingest({ v: PROTOCOL_VERSION, type: 'landing.undone', songId: latest.songId, position: latest.position, atMs: Date.now() }, Date.now());
    this.ingestState();
  }

  private land(songId: number, id: string): void {
    if (!this.engine) return;
    const atMs = Date.now();
    const position = this.engine.queue.position + 1;
    this.engine = {
      ...this.engine,
      status: 'playing',
      transition: null,
      queue: { ...this.engine.queue, position },
      current: { ...songRef(songId, this.demo.songs), hookId: 'h1', firstPlay: true, posSec: 0, endsAtMs: atMs + 60_000 },
      landings: [...this.engine.landings, { ...songRef(songId, this.demo.songs), position, atMs, undone: false }],
      heat: Math.min(1, (this.engine.heat ?? 0.5) + 0.04),
    };
    this.core.projector.ingest({ v: PROTOCOL_VERSION, type: 'transition.landed', id, songId, position, atMs }, atMs);
    const heat = this.engine.heat;
    if (heat != null) this.core.projector.ingest(heatSample(heat, atMs + HEAT_AFTER_LANDING_MS, atMs + HEAT_AFTER_LANDING_MS + HEAT_EASE_MS), atMs);
    this.ingestState();
    this.later(this.demo.pace?.betweenMs ?? BETWEEN_MS, () => this.spin());
  }
}
