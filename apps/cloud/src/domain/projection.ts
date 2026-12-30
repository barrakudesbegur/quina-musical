// The public projection: which public changes a journal entry or a live show event makes. Pure. This is the
// one place that decides what phones may learn, so it is a whitelist by construction:
// - journal entries: an exhaustive switch, so tsc makes every new kind decide whether anything of it is public;
// - live events: only the cases below, and only the fields named there; every other event is private.
// Phones never get the Queue, the next song before a Spin, possible winners, the Phase, the raw Heat (only the engine's
// public samples, `heat.sample`), `roundEndMs`, a Check's steps before its verdict, a claim's details, or winners' names.
// A Spin does carry its landing song from its start (`targetId`, D277 for U206): phones reveal it only at `landAtMs`.
// Of the Game's settings, only the phones’ announcements and animation policy; of the engine's state, besides the pause,
// Interval, Game end and Horari's timetable (`schedule.night.public`: never Auto's steer or the target), only the beat of the song heard (`beat`, never the incoming song's before its Spin's
// transition.scheduled).
// Times arrive on the laptop's clock and leave on the cloud's (`toCloudMs`).
import type { GamePlan, GameRecord, JournalEntry, JournalSettings, ShowEvent, ShowState } from '@quina/protocol';
import { BREAK_GUIDE_SEC, DEFAULT_SIDE, PUBLIC_FEED, breakSecAfter, defaultCardType, roundGameEnd, scheduleToSend, type PublicBeat, type PublicChange, type PublicInterval, type PublicRound, type PublicSchedule, type PublicSpin, type PublicState } from '@quina/protocol';
import { CLOUD } from '../config.ts';

export interface ProjectionContext {
  /** A laptop-clock epoch ms on the cloud's clock. */
  toCloudMs(laptopMs: number): number;
  /**
   * For Horari's timetable (`schedule`, scheduleToSend): the cloud's clock now and when phones last got a `schedule`
   * change (null: not since the GameRoom woke). Without them (a Game rebuilt from its journal, which has no timetable),
   * a moved forecast isn't held back.
   */
  nowMs?: number;
  scheduleSentAtMs?: number | null;
}

/**
 * The public changes a new journal entry makes. `state` is the public state before it, `record` the Game's
 * record right after it (for what the entry itself doesn't say, such as a decided claim's card).
 */
export function projectEntry(state: PublicState, entry: JournalEntry, record: GameRecord, ctx: ProjectionContext): PublicChange[] {
  switch (entry.kind) {
    case 'round.started': {
      const changes: PublicChange[] = [];
      const previous = state.rounds.at(-1);
      if (previous && !previous.ended && previous.number !== entry.round) changes.push({ kind: 'roundEnded', round: previous.number });
      const round: PublicRound = {
        number: entry.round,
        kind: entry.roundKind,
        cardType: entry.cardType ?? defaultCardType(entry.roundKind),
        ...sideOf(entry),
        ...drumSeedOf(entry),
        startedAtMs: ctx.toCloudMs(entry.startedAtMs),
        lineConfirmed: false,
        ended: false,
        landings: [],
      };
      changes.push({ kind: 'round', round });
      changes.push(...newRoundHeat(state, entry.round, ctx.toCloudMs(entry.atMs)));
      if (state.intro) changes.push({ kind: 'intro', intro: null });
      if (state.spin && ctx.toCloudMs(entry.atMs) >= state.spin.startAtMs) changes.push({ kind: 'spin', spin: null }); // not a late upload's
      if (state.check) changes.push({ kind: 'check', check: null });
      changes.push(...phoneSettingsChanges(state, entry.settings));
      return changes;
    }
    case 'round.resumed': {
      // A manual resume (plan B): the round comes back whole, with songs 0..position counted (their real landing
      // times are unknown, so they carry the resume's), straight into play. Never its Queue beyond `position`.
      const changes: PublicChange[] = [];
      const previous = state.rounds.at(-1);
      if (previous && !previous.ended && previous.number !== entry.round) changes.push({ kind: 'roundEnded', round: previous.number });
      const atMs = ctx.toCloudMs(entry.atMs);
      const round: PublicRound = {
        number: entry.round,
        kind: entry.roundKind,
        cardType: entry.cardType ?? defaultCardType(entry.roundKind),
        ...sideOf(entry),
        ...drumSeedOf(entry),
        startedAtMs: ctx.toCloudMs(entry.startedAtMs),
        lineConfirmed: entry.lineConfirmedFrom !== null,
        ended: false,
        landings: entry.queue.slice(0, entry.position + 1).map((songId, position) => ({ position, songId, atMs })),
      };
      changes.push({ kind: 'round', round });
      changes.push(...newRoundHeat(state, entry.round, atMs));
      if (state.intro) changes.push({ kind: 'intro', intro: null });
      if (state.shuffle) changes.push({ kind: 'shuffle', shuffle: null });
      if (state.spin && atMs >= state.spin.startAtMs) changes.push({ kind: 'spin', spin: null });
      if (state.check) changes.push({ kind: 'check', check: null });
      if (state.interval) changes.push({ kind: 'interval', interval: null });
      if (state.scene !== 'play') changes.push({ kind: 'scene', scene: 'play' });
      changes.push(...phoneSettingsChanges(state, entry.settings));
      return changes;
    }
    case 'song.landed': {
      const atMs = ctx.toCloudMs(entry.atMs);
      const changes: PublicChange[] = [{ kind: 'landed', round: entry.round, landing: { position: entry.position, songId: entry.songId, atMs } }];
      // This landing ends the Spin only if it came after the Spin started: a journal catching up after an
      // offline stretch must not stop a newer Spin that the live events already showed.
      if (state.spin && atMs >= state.spin.startAtMs) changes.push({ kind: 'spin', spin: null });
      // A song only lands in play; this covers a journal whose `scene.changed` to play is still on its way.
      if (state.scene === 'roundStart' || state.scene === 'before') changes.push({ kind: 'scene', scene: 'play' });
      if (state.shuffle) changes.push({ kind: 'shuffle', shuffle: null });
      return changes;
    }
    case 'landing.undone':
      return [{ kind: 'undone', round: entry.round, position: entry.position }];
    case 'line.confirmed':
      return state.rounds.find((r) => r.number === entry.round)?.lineConfirmed ? [] : [{ kind: 'line', round: entry.round }];
    case 'scene.changed': {
      const changes: PublicChange[] = [];
      if (entry.scene !== state.scene) changes.push({ kind: 'scene', scene: entry.scene });
      // The round being introduced, unless it's already in play. (An older engine drew round 1's Queue at boot, so its
      // round.started came before round 1's intro.)
      const inPlay = state.rounds.some((r) => r.number === entry.round && (r.landings.length > 0 || r.ended));
      if (entry.scene === 'roundStart' && !inPlay) {
        const sinceMs = ctx.toCloudMs(entry.sinceMs ?? entry.atMs);
        changes.push({ kind: 'intro', intro: { round: entry.round, kind: entry.roundKind, cardType: entry.cardType ?? defaultCardType(entry.roundKind), ...sideOf(entry), sinceMs } });
      } else if (state.intro) {
        changes.push({ kind: 'intro', intro: null });
      }
      if (entry.scene !== 'check' && state.check) changes.push({ kind: 'check', check: null });
      if (entry.scene !== 'roundStart' && state.shuffle) changes.push({ kind: 'shuffle', shuffle: null });
      if (entry.scene !== 'interval' && state.interval) changes.push({ kind: 'interval', interval: null });
      return changes;
    }
    case 'claim.opened':
      // The Check is public once it's on screen (check.started), not when the claim is queued.
      return [];
    case 'claim.decided': {
      const claim = record.claims.find((c) => c.claimId === entry.claimId);
      if (!claim) return [];
      const changes: PublicChange[] = [];
      if (state.check && state.check.cardId === claim.cardId && state.check.result === 'pending') {
        changes.push({ kind: 'check', check: { ...state.check, result: entry.verdict } });
      }
      if (entry.verdict === 'valid') {
        changes.push({ kind: 'winner', winner: { round: entry.round, kind: claim.kind, cardIds: [claim.cardId] } });
        const round = state.rounds.find((r) => r.number === entry.round);
        if (claim.kind === 'line' && round && !round.lineConfirmed) changes.push({ kind: 'line', round: entry.round });
        // The Bingo, or the last card standing (the Desgraciat round), ends the round; neither confirms a Line.
        if ((claim.kind === 'bingo' || claim.kind === 'standing') && round && !round.ended) changes.push({ kind: 'roundEnded', round: entry.round });
      }
      return changes;
    }
    // A Review (D118–D121): what phones see of it is open (U76, U79), so for now the Check stays as it was, pending.
    case 'claim.reviewing':
    case 'claim.continued':
      return [];
    // The reveals reach phones live; the journal's count is for a reloaded show page (1.6).
    case 'claim.revealed':
      return [];
    case 'claim.discarded': {
      // Discarded from a Review: the pending Check goes, with no mark and no winner.
      const claim = record.claims.find((c) => c.claimId === entry.claimId);
      const shown = claim && state.check && state.check.cardId === claim.cardId && state.check.result === 'pending';
      return shown ? [{ kind: 'check', check: null }] : [];
    }
    case 'settings.changed':
      // Only the phone settings. Pace, auto-advance and the Phase placeholder would hint at the Phase.
      return phoneSettingsChanges(state, entry.settings);
    case 'prizes.revealed': // the GameRoom publishes the plan again, with this round's prizes (it holds the full plan)
    case 'line.issue': // a private handover, independent of the public song history
    case 'winner.added':
    case 'winner.archived':
    case 'winner.noted': // names and notes are private
    case 'cards.set': // the cards in play are the organizers' business
    case 'finale.set': // the Desgraciat's finalists: whether phones see the finale is U150; its wins come as claims
    case 'interval.end': // the break's new end reaches phones with the state's `interval` (projectState)
    case 'music.track': // where the music sets' orders have got: the engine's own, for a resume
      return [];
    default:
      entry satisfies never;
      return [];
  }
}

/**
 * A round other than the last one's starts (`atMs`, cloud clock): the last round's Heat goes, so the phones start it
 * from the calm glow as the projector does (apps/stage heatSamplesForRound), never on the last round's Bingo fire. Not
 * for a late upload's entry older than the Heat the phones have.
 */
function newRoundHeat(state: PublicState, round: number, atMs: number): PublicChange[] {
  if (!state.heat || state.rounds.at(-1)?.number === round || atMs < state.heat.fromMs) return [];
  return [{ kind: 'heat', heat: null }];
}

/** The public changes a live show event makes. */
export function projectEvent(state: PublicState, event: ShowEvent, ctx: ProjectionContext): PublicChange[] {
  switch (event.type) {
    case 'transition.scheduled':
      // Its timing, its public spinSeed (D237), its landing song, `drum.targetId`, from its start (D277, U206:
      // phones reveal it at landAtMs) and its fake-out (F61: the outcome the projector shows, never the Phase). Never the
      // rest of `drum` (removeId, minLaps) or `to`.
      return spinChange(state, {
        startAtMs: ctx.toCloudMs(event.spinStartAtMs),
        landAtMs: ctx.toCloudMs(event.landAtMs),
        ...(event.spinSeed != null ? { spinSeed: event.spinSeed } : {}),
        ...(typeof event.drum?.targetId === 'number' ? { targetId: event.drum.targetId } : {}),
        ...(event.fakeOut === -1 || event.fakeOut === 1 ? { fakeOut: event.fakeOut } : {}),
      });
    // A held Suspense's landing isn't chosen yet: no targetId. Its braking landing comes as a transition.scheduled.
    case 'suspense.started':
      return spinChange(state, { startAtMs: ctx.toCloudMs(event.spinStartAtMs), landAtMs: null });
    case 'transition.cancelled':
    case 'transition.landed': // the song itself comes from the journal's song.landed
      return spinChange(state, null);
    // The engine's public Heat (packages/rules/heat.ts): the same samples the projector eases through, so the phones'
    // bulbs show its Heat at the same moments (7 Dec 2026, the user: "on the player app the light bulbs show always
    // blue, they should have same temperature as projector"). Only the value and its two times.
    case 'heat.sample':
      return [{ kind: 'heat', heat: { value: event.value, fromMs: ctx.toCloudMs(event.fromMs), toMs: ctx.toCloudMs(event.toMs) } }];
    case 'shuffle.scheduled':
      return [{ kind: 'shuffle', shuffle: { round: event.round, startAtMs: ctx.toCloudMs(event.startAtMs), endAtMs: ctx.toCloudMs(event.endAtMs) } }];
    case 'check.started': {
      // Only which card and what for: its reveals and its outcome stay off phones (D107), so nothing public says
      // ahead of the cue whether the card passes; the result comes from the journal's claim.decided.
      const round = state.rounds.at(-1)?.number ?? 0;
      const { cardId, kind } = event.check;
      if (state.check && state.check.cardId === cardId && state.check.kind === kind && state.check.result === 'pending') return [];
      return [{ kind: 'check', check: { round, cardId, kind, result: 'pending' } }];
    }
    case 'state':
      return projectState(state, event, ctx);
    default:
      return [];
  }
}

/**
 * From the engine's full state, only the pause, the Interval, the Game's end, rounded, Horari's timetable, and the beat; and the Spin
 * stops when the engine has nothing in flight (Panic and a new round end a Spin without `transition.cancelled`).
 * Their times are compared within CLOUD.timeResendMs (`sameTime`), so the clock offset's steps don't re-send them.
 */
function projectState(state: PublicState, show: ShowState, ctx: ProjectionContext): PublicChange[] {
  const changes: PublicChange[] = [];
  if (state.spin && show.transition === null && show.suspense === null) changes.push({ kind: 'spin', spin: null });
  // "Tornem de seguida" only where the projector shows it too: in a round, a Check or a Celebration (D135).
  const pause = show.pause?.overlay ? { sinceMs: ctx.toCloudMs(show.pause.sinceMs) } : null;
  if (!sameTime(pause?.sinceMs, state.pause?.sinceMs)) changes.push({ kind: 'pause', pause });
  // The presenters' new end (F31, by minutes or to a clock time) is far beyond the tolerance: it goes at once. Its start
  // (Q38: the phones' ring empties from it) comes from an engine that sends it (link-protocol.ts: an older one doesn't).
  const i = show.interval;
  const interval: PublicInterval | null = i
    ? { nextRound: i.nextRound, ...(typeof i.sinceMs === 'number' ? { sinceMs: ctx.toCloudMs(i.sinceMs) } : {}), guideEndMs: ctx.toCloudMs(i.guideEndMs) }
    : null;
  if (
    interval?.nextRound !== state.interval?.nextRound ||
    !sameTime(interval?.sinceMs, state.interval?.sinceMs) ||
    !sameTime(interval?.guideEndMs, state.interval?.guideEndMs)
  ) {
    changes.push({ kind: 'interval', interval });
  }
  const gameEndMs = roundGameEnd(ctx.toCloudMs(show.schedule.gameEndMs));
  if (gameEndMs !== state.gameEndMs) changes.push({ kind: 'gameEnd', gameEndMs });
  // A Break beginning or ending, or the presenters moving its end (F31), sends Horari's new timetable with it.
  const breakMoved =
    (interval?.nextRound ?? null) !== (state.interval?.nextRound ?? null) ||
    (interval !== null && state.interval != null && Math.abs(interval.guideEndMs - state.interval.guideEndMs) >= PUBLIC_FEED.scheduleMoveMs);
  changes.push(...scheduleChange(state, show, ctx, breakMoved));
  changes.push(...beatChange(state, show, ctx));
  return changes;
}

/**
 * Horari's timetable (the engine's `schedule.night.public`: its forecast with Auto's steer, the user, 18 Dec 2026) on the cloud's
 * clock, when scheduleToSend says phones need it: its rows' changes at once, a moved forecast at most every
 * PUBLIC_FEED.scheduleEveryMs. Each change is a stored snapshot row and a message to every phone. An older engine
 * (no `night`) sends nothing: phones keep walking their own forecast.
 */
function scheduleChange(state: PublicState, show: ShowState, ctx: ProjectionContext, urgent: boolean): PublicChange[] {
  const night = show.schedule.night;
  if (night === undefined) return [];
  const schedule: PublicSchedule | null = night && {
    rounds: night.public.rounds.map((r) => ({ number: r.number, startMs: ctx.toCloudMs(r.startMs) })),
    endMs: ctx.toCloudMs(night.public.endMs),
  };
  const send = scheduleToSend(schedule, state.schedule, { nowMs: ctx.nowMs ?? 0, sentAtMs: ctx.nowMs === undefined ? null : (ctx.scheduleSentAtMs ?? null), urgent });
  return send ? [{ kind: 'schedule', schedule }] : [];
}

/**
 * A Game in a Break, rebuilt from its journal alone (L11, F73: a Game switched to, or resumed in Admin): the live state's
 * countdown isn't journaled, so the Break's round after, its start and its end come from the record, as the engine works them out:
 * the presenters' end (F31, `interval.end`), else its start plus the Break after that round (a Throw planned there, else
 * the plan's Interval, else the engine's guide). Null outside a Break. The laptop's next live state replaces it.
 */
export function breakOfRecord(record: GameRecord, plan: Pick<GamePlan, 'schedule'> | null, ctx: ProjectionContext): PublicInterval | null {
  if (record.scene !== 'interval' || !record.round) return null;
  const after = record.round.number;
  const endMs = record.intervalEndMs ?? record.sceneSinceMs + 1000 * breakSecAfter(plan, after, BREAK_GUIDE_SEC);
  return { nextRound: after + 1, sinceMs: ctx.toCloudMs(record.sceneSinceMs), guideEndMs: ctx.toCloudMs(endMs) };
}

/** Whitelist the two public settings. An older journal restores the original defaults. */
function phoneSettingsChanges(state: PublicState, settings: JournalSettings): PublicChange[] {
  const announceWins = settings.announceWins ?? true;
  const phoneMotion = settings.phoneMotion ?? 'free';
  const changes: PublicChange[] = [];
  if (announceWins !== (state.announceWins ?? true)) changes.push({ kind: 'announceWins', announceWins });
  if (phoneMotion !== (state.phoneMotion ?? 'free')) changes.push({ kind: 'phoneMotion', phoneMotion });
  return changes;
}

/**
 * The beat of the song heard, on the cloud's clock (an older engine sends none: no beat). Sent when it starts or
 * stops, on a new bpm or metre, or when its downbeat moved CLOUD.timeResendMs or more from the one last sent: the
 * clock offset's small steps don't reach every phone, the engine's re-anchors do.
 */
function beatChange(state: PublicState, show: ShowState, ctx: ProjectionContext): PublicChange[] {
  const heard = show.beat ?? null;
  const beat: PublicBeat | null = heard && { bpm: heard.bpm, beatsPerBar: heard.beatsPerBar, downbeatAtMs: ctx.toCloudMs(heard.downbeatAtMs) };
  const sent = state.beat ?? null;
  const same =
    beat === null || sent === null ? beat === sent : beat.bpm === sent.bpm && beat.beatsPerBar === sent.beatsPerBar && sameTime(beat.downbeatAtMs, sent.downbeatAtMs);
  return same ? [] : [{ kind: 'beat', beat }];
}

/**
 * A time from the engine's state on the cloud's clock against the one phones have (absent: none): the same while both
 * are absent or they are under CLOUD.timeResendMs apart, so a step of the clock offset alone sends nothing.
 */
function sameTime(made: number | undefined, sent: number | undefined): boolean {
  return made === undefined || sent === undefined ? made === sent : Math.abs(made - sent) < CLOUD.timeResendMs;
}

/** The card's side a round plays (D178), for phones to mark that face: only when it isn't 1, as the journal has it. */
function sideOf(entry: { side?: number }): { side?: number } {
  return entry.side && entry.side !== DEFAULT_SIDE ? { side: entry.side } : {};
}

/** The drum's public order seed (D237), only when the journal has it (an older engine's doesn't). */
function drumSeedOf(entry: { drumSeed?: number }): { drumSeed?: number } {
  return entry.drumSeed != null ? { drumSeed: entry.drumSeed } : {};
}

function spinChange(state: PublicState, spin: PublicSpin | null): PublicChange[] {
  const same =
    spin === null
      ? state.spin === null
      : state.spin !== null &&
        state.spin.startAtMs === spin.startAtMs &&
        state.spin.landAtMs === spin.landAtMs &&
        state.spin.spinSeed === spin.spinSeed &&
        state.spin.targetId === spin.targetId &&
        state.spin.fakeOut === spin.fakeOut;
  return same ? [] : [{ kind: 'spin', spin }];
}

/**
 * The live show events the laptop forwards to the cloud. The link drops every other type before sending, and
 * the cloud refuses any other type it receives. `state` goes at most every LINK.stateEveryMs.
 */
export const FORWARDED_EVENT_TYPES = [
  'state',
  'transition.scheduled',
  'suspense.started',
  'transition.cancelled',
  'transition.landed',
  'shuffle.scheduled',
  'check.started',
] as const satisfies readonly ShowEvent['type'][];
export type ForwardedEventType = (typeof FORWARDED_EVENT_TYPES)[number];
export const isForwardedEventType = (type: unknown): type is ForwardedEventType =>
  typeof type === 'string' && (FORWARDED_EVENT_TYPES as readonly string[]).includes(type);
