// Builds Game journals for tests, as the show engine writes them: numbered entries for rounds, landings, undos,
// Lines, scenes, claims and winners. The protocol's own replayJournal checks that what it builds is consistent.
// Shared by the Node tests, the workerd tests and the load test, so it uses no Node or Workers API.
import { AUTO_SOUNDS_DEFAULT, type CheckOutcome, type JournalEntry, type JournalEntryBody, type JournalSettings, type RoundKind, type ShowScene, type WinKind } from '@quina/protocol';

const COMMON = {
  pace: 14,
  paceLocked: false,
  autoAdvance: true,
  phaseOverride: null,
};

/**
 * The settings as the engine writes them since D237: every automatic sound in `autoSounds`, without the old
 * `finalLapStinger` and `voicesOn` (the engine drops those mirrors once the cloud takes them missing). The cast goes
 * when the protocol's JournalSettings makes `finalLapStinger` optional.
 */
export const SETTINGS = { ...COMMON, autoSounds: { ...AUTO_SOUNDS_DEFAULT } } as JournalSettings;

/** An older engine's settings (before D237): the two switches, no `autoSounds`, and (before D387) `autoAdvanceFinal`. */
export const LEGACY_SETTINGS: JournalSettings = { ...COMMON, autoAdvanceFinal: false, finalLapStinger: true, voicesOn: true };

/** A deterministic shuffle of songs 1..count (mulberry32). */
export function shuffledQueue(seed: number, count = 77): number[] {
  let a = seed >>> 0;
  const random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const queue = Array.from({ length: count }, (_, i) => i + 1);
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [queue[i], queue[j]] = [queue[j] as number, queue[i] as number];
  }
  return queue;
}

export class JournalBuilder {
  readonly gameId: string;
  readonly entries: JournalEntry[] = [];
  nowMs: number;
  round = 0;
  roundKind: RoundKind = 'normal';
  queue: number[] = [];
  /** Queue index of the last counted landing. */
  position = -1;
  /** The engine journals a public drumSeed with each round (D237); false builds an older engine's journal, without. */
  drumSeeds = true;
  private claims = 0;
  /** A live clock: entries are stamped with it instead of stepping `nowMs` (the load test plays a show live). */
  private readonly clock: (() => number) | null;

  constructor(gameId = 'game-test', nowMs = 1_800_000_000_000, clock: (() => number) | null = null) {
    this.gameId = gameId;
    this.nowMs = nowMs;
    this.clock = clock;
  }

  private push(body: JournalEntryBody, stepMs: number): JournalEntry {
    this.nowMs = this.clock ? this.clock() : this.nowMs + stepMs;
    const entry = { ...body, gameId: this.gameId, seq: this.entries.length + 1, atMs: this.nowMs } as JournalEntry;
    this.entries.push(entry);
    return entry;
  }

  /** A round's prizes revealed: by the presenters (revealPrizes) or as the round is introduced. */
  reveal(round: number, by: 'presenters' | 'intro' = 'intro'): this {
    this.push({ kind: 'prizes.revealed', round, by }, 1_000);
    return this;
  }

  /** The Break's end as the presenters set it (`intervalEnd`, F31), in a Break. */
  intervalEnd(endMs: number): this {
    this.push({ kind: 'interval.end', round: this.round, endMs }, 1_000);
    return this;
  }

  cards(ranges: string): this {
    this.push({ kind: 'cards.set', ranges }, 1_000);
    return this;
  }

  settings(changes: Partial<JournalSettings> = {}): this {
    this.push({ kind: 'settings.changed', settings: { ...SETTINGS, ...changes } }, 1_000);
    return this;
  }

  /** `cardType` and `side` as the engine journals them with a round's intro (absent: the kind's default, side 1). */
  scene(scene: ShowScene, round = Math.max(this.round, 1), roundKind: RoundKind = this.roundKind, cardType?: string, side?: number): this {
    this.push({ kind: 'scene.changed', scene, round, roundKind, ...(cardType ? { cardType } : {}), ...(side ? { side } : {}) }, 2_000);
    return this;
  }

  /** Introduce the next round, Shuffle it and start it, then go to play. `cardType`: absent, the kind's default; `side`: absent, 1. */
  startRound(kind: RoundKind = 'normal', queue = shuffledQueue(this.round + 1), cardType?: string, side?: number): this {
    this.scene('roundStart', this.round + 1, kind, cardType, side);
    this.drawRound(kind, queue, cardType, side);
    return this.scene('play');
  }

  /** What the engine journals at boot: round 1's Queue, drawn without the public Shuffle; the scene stays 'before'. */
  boot(): this {
    return this.drawRound('normal', shuffledQueue(1));
  }

  /** The presenters' Shuffle of the round already introduced (scene roundStart): it's drawn again, then play. */
  restartRound(kind: RoundKind = this.roundKind, cardType?: string): this {
    this.round -= 1;
    this.drawRound(kind, shuffledQueue(this.round + 1), cardType);
    return this.scene('play');
  }

  /** The next round's round.started (its Queue), as the engine journals it. */
  private drawRound(kind: RoundKind, queue: number[], cardType?: string, side?: number): this {
    this.round += 1;
    this.roundKind = kind;
    this.queue = queue;
    this.position = -1;
    this.push(
      {
        kind: 'round.started',
        round: this.round,
        roundKind: kind,
        ...(cardType ? { cardType } : {}),
        ...(side ? { side } : {}),
        queue,
        phaseSeed: 1234 + this.round,
        startedAtMs: this.clock ? this.clock() : this.nowMs + 5_000,
        targetEndMs: this.nowMs + 25 * 60_000,
        settings: SETTINGS,
        shuffleSeed: 99 + this.round,
        shuffleAttempts: 0,
        ...this.drumSeedFor(this.round),
      },
      5_000,
    );
    return this;
  }

  /** A manual resume (plan B): round `round` again from `queue`, with songs 0..position counted. */
  resume(round: number, position: number, { kind = 'normal' as RoundKind, queue = shuffledQueue(round), lineConfirmedFrom = null as number | null, side = undefined as number | undefined } = {}): this {
    this.round = round;
    this.roundKind = kind;
    this.queue = queue;
    this.position = position;
    this.push(
      {
        kind: 'round.resumed',
        round,
        roundKind: kind,
        queue,
        phaseSeed: 1234 + round,
        startedAtMs: this.clock ? this.clock() : this.nowMs,
        targetEndMs: this.nowMs + 25 * 60_000,
        settings: SETTINGS,
        shuffleSeed: 99 + round,
        shuffleAttempts: 0,
        position,
        lineConfirmedFrom,
        ...(side ? { side } : {}),
        ...this.drumSeedFor(round),
      },
      5_000,
    );
    return this;
  }

  /** A round's drumSeed: a uint32 as the engine draws it (freshDrumSeed), each draw its own. */
  private drumSeedFor(round: number): { drumSeed?: number } {
    return this.drumSeeds ? { drumSeed: Math.imul(0x9e3779b9, round + this.entries.length) >>> 0 } : {};
  }

  /** Land the next `count` songs of the Queue. */
  land(count = 1): this {
    for (let i = 0; i < count; i++) {
      this.position += 1;
      this.push({ kind: 'song.landed', round: this.round, position: this.position, songId: this.queue[this.position] as number }, 14_000);
    }
    return this;
  }

  /** Back: undo the last landing. */
  undo(): this {
    this.push({ kind: 'landing.undone', round: this.round, position: this.position, songId: this.queue[this.position] as number }, 3_000);
    this.position -= 1;
    return this;
  }

  confirmLine(): this {
    this.push({ kind: 'line.confirmed', round: this.round, fromPosition: this.position }, 2_000);
    return this;
  }

  /** A claim; returns its id. */
  claim(cardId: number, winKind: WinKind): string {
    this.claims += 1;
    const claimId = `cl-${this.claims}`;
    this.push({ kind: 'claim.opened', round: this.round, claimId, cardId, winKind, position: this.position }, 2_000);
    return claimId;
  }

  /** `outcome`: the Check's result, as today's engine journals it (absent, as an older journal). */
  /** `manual`: decided by hand from a Review (D121), whatever the card shows. */
  decide(claimId: string, verdict: 'valid' | 'invalid', outcome?: CheckOutcome, manual = false): this {
    const winningSongId = verdict === 'valid' ? (this.queue[this.position] ?? null) : null;
    this.push({ kind: 'claim.decided', round: this.round, claimId, verdict, winningSongId, position: this.position, ...(outcome ? { outcome } : {}), ...(manual ? { manual: true as const } : {}) }, 20_000);
    return this;
  }

  /** The Check put under review before its cue (D118–D120): the claim stays undecided until the Review ends. */
  review(claimId: string): this {
    this.push({ kind: 'claim.reviewing', round: this.round, claimId }, 2_000);
    return this;
  }

  /** The Review ends with "continue" (D121): the Check goes on. */
  continue(claimId: string): this {
    this.push({ kind: 'claim.continued', round: this.round, claimId }, 1_000);
    return this;
  }

  /** The Review ends with "discard" (D121): no verdict, no sound. */
  discard(claimId: string): this {
    this.push({ kind: 'claim.discarded', round: this.round, claimId }, 1_000);
    return this;
  }

  /** The Desgraciat's finalists, the whole set (D161, D168): empty calls the finale off; `byHand` when a removal left one. */
  finale(cardIds: number[], byHand = false): this {
    this.push({ kind: 'finale.set', round: this.round, cardIds, ...(byHand ? { byHand: true as const } : {}) }, 2_000);
    return this;
  }

  /** `slip`: as a journal from before D388 noted it (the numbered slip, gone since), so its replay is checked. */
  note(claimId: string, name: string | null, notes: string | null, slip?: string | null): this {
    this.push({ kind: 'winner.noted', claimId, name, notes, ...(slip !== undefined ? { slip } : {}) }, 1_000);
    return this;
  }

  /** A whole Game: two rounds with a Back, a failed and a shared Line, a Bingo, and the Interval between. */
  static sampleGame(gameId = 'game-sample', nowMs?: number): JournalBuilder {
    const b = new JournalBuilder(gameId, nowMs);
    b.cards('1-180, 200-215').settings();
    b.startRound().land(6).undo().land(5);
    const wrong = b.claim(12, 'line');
    b.scene('check').decide(wrong, 'invalid').scene('play').land(4);
    const first = b.claim(33, 'line');
    const second = b.claim(77, 'line');
    b.scene('check').decide(first, 'valid').decide(second, 'valid').note(first, 'Àvia Rosa', 'table 4').confirmLine();
    b.scene('celebration').scene('play').land(9);
    const bingo = b.claim(150, 'bingo');
    b.scene('check').decide(bingo, 'valid').scene('celebration').scene('interval');
    b.startRound('special').land(3);
    return b;
  }
}
