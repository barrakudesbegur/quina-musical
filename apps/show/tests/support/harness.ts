// A show state machine on a fake clock with seeded randomness, over the real analysis data. Shared by the
// show and journal tests.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_SIDE, defaultCardType, makeCommand } from '@quina/protocol';
import type { CardTypeSides, CommandArgs, CommandName, GamePlan, GameRecord, GameSettings, JournalEntry, RoundKind } from '@quina/protocol';
import { Show } from '../../engine/src/show/show.ts';
import type { Effect, Env, SongInfo } from '../../engine/src/show/show.ts';
import { FLOW } from '../../engine/src/config.ts';
import { seededRandom } from '../../engine/src/rng.ts';
import type { Analysis } from '../../engine/src/analysis.ts';
import { cardFace, type Card, type PrintedCard } from '../../engine/src/game/cards.ts';
import { OUT, REPO } from '../../relay/repertoire.ts';
import { HAS_DATA } from './data.ts';

/** The analysis files hold more than the engine reads; the tests also pick song pairs by tempo stability. */
export type SongAnalysis = Analysis & { tempo: { isStable: boolean } };
type IndexEntry = { id: number; title: string; artist: string; excluded: boolean };

const DIR = path.join(OUT, 'analysis');
/** Test data from disk, typed by the contract of whatever wrote it (tools/prep/analyze.py, the card generator). */
const readJson = <T>(file: string): T => JSON.parse(fs.readFileSync(file, 'utf8'));
// Without the prepared data (a fresh clone, CI) everything is empty and the tests that need it skip (support/data.ts).
const index = HAS_DATA ? readJson<{ songs: IndexEntry[] }>(path.join(DIR, 'index.json')).songs.filter((s) => !s.excluded) : [];
export const analyses = new Map(index.map((s) => [s.id, readJson<SongAnalysis>(path.join(DIR, `${s.id}.json`))]));
export const songs = index.map((s) => ({ id: s.id, title: s.title, artist: s.artist }));
/** The printed cards' side 1 (D178), as cards from before sides: what these tests' rounds play. */
export const allCards: Card[] = HAS_DATA ? readJson<PrintedCard[]>(path.join(REPO, 'apps/cards/dist/cards.json')).flatMap((c) => cardFace(c, 1) ?? []) : [];

export interface SetupOptions {
  seed?: number;
  decoded?: (songId: number) => boolean;
  settings?: Partial<GameSettings>;
  cards?: PrintedCard[];
  /** card-types.json's sides (D178). */
  cardTypes?: CardTypeSides[];
  /** The repertoire's songs (default: the test songs, all pool 1). */
  songs?: SongInfo[];
  cardsInPlay?: string;
  /** A fixed Queue (it bypasses the tie-free Shuffle). */
  fixedQueue?: number[] | null;
  /** Resume this Game (a restarted show page). */
  restore?: GameRecord | null;
  /** The journal `restore` came from: the night's forecast learns from it again (plan/night.ts). */
  restoreJournal?: JournalEntry[] | null;
  /** Start the fake audio clock here (a restarted page's clock starts again near 0). */
  startSec?: number;
  /** Epoch ms at audio-clock 0. */
  epochMs?: number;
  /** Extra runtime hooks (Signatures, Blend renders, a stub planner). */
  env?: Partial<Env>;
  /**
   * Start the Game with round 1 shuffled, as its public Shuffle leaves it once the animation is over (default): its Queue
   * drawn, the scene `play`, nothing played yet, Next playing its first song. The engine draws no Queue before a Shuffle
   * (R1-Q1), so a test of the doors (`before`) or of the night's start passes false. Not for a resumed Game with a round.
   */
  shuffled?: boolean;
}

/**
 * A later round shuffled from wherever the test is, as `newRound` did before it needed an intro (2.4): the presenters
 * reach a Shuffle only through a round's intro; tests of the music, Phase and first plays skip it. Defaults as the
 * command's. Returns its effects (also in the log).
 */
export function forceNewRound(h: Pick<Harness, 'show' | 'log'>, { number = h.show.round.number + 1, kind = 'normal', cardType, side }: { number?: number; kind?: RoundKind; cardType?: string; side?: number } = {}): Effect[] {
  const type = cardType ?? defaultCardType(kind);
  h.show.newRound(number, kind, type, side ?? h.show.plannedSide(number, kind, type));
  const out = h.show.flush();
  h.log.push(...out);
  return out;
}

/**
 * Round 1's Queue drawn as `newRound` (the Shuffle) draws it, then in play as its animation's end leaves it, without the
 * intro, its music or the animation's wait: what most tests start from. The same journal entries as the presenters'
 * Shuffle (`scene.changed` to `roundStart`, `round.started`, `scene.changed` to `play`).
 */
export function shuffleRound1(show: Show, { keepPace = false } = {}): void {
  const cardType = defaultCardType('normal');
  show.setScene('roundStart', 1, 'normal', cardType, DEFAULT_SIDE);
  show.startRound(1, 'normal', cardType, DEFAULT_SIDE, { keepPace });
  show.startPlaying();
}

export function setup({ seed = 1, decoded = () => true, settings = {}, cards = [], cardTypes = [], songs: catalog = songs, cardsInPlay = '', fixedQueue = null, restore = null, restoreJournal = null, startSec = 10, epochMs = 1_700_000_000_000, env: extra = {}, shuffled = true }: SetupOptions = {}) {
  const clock = { t: startSec };
  const env: Env = {
    now: () => clock.t,
    nowMs: () => epochMs + clock.t * 1000,
    toEpochMs: (ctx) => epochMs + ctx * 1000,
    analysis: (id) => (decoded(id) ? analyses.get(id) ?? null : null),
    isDecoded: (id) => decoded(id),
    random: seededRandom(seed),
    ...extra,
  };
  const show = new Show({ env, songs: catalog, settings, cards, cardTypes, cardsInPlay, fixedQueue, restore, restoreJournal });
  if (shuffled && !restore) shuffleRound1(show, { keepPace: settings.pace != null });
  const log: Effect[] = [...show.flush()];
  // The runtime runs every effect of a relay plan, including initial detection and volume journal entries.
  const setPlan = (plan: GamePlan | null) => {
    const out = show.setPlan(plan);
    log.push(...out);
    return out;
  };
  // Any message, as a remote might send it.
  const dispatch = (message: unknown) => {
    const out = show.command(message);
    log.push(...out);
    return out;
  };
  const send = <C extends CommandName>(cmd: C, ...args: CommandArgs<C>) => dispatch(makeCommand(cmd, ...args));
  // Advance the clock in 25 ms ticks, like the runtime.
  const advance = (seconds: number) => {
    const out: Effect[] = [];
    const end = clock.t + seconds;
    while (clock.t < end - 1e-9) {
      clock.t = Math.min(end, clock.t + 0.025);
      out.push(...show.tick());
    }
    log.push(...out);
    return out;
  };
  const until = (predicate: () => boolean, maxSec = 120) => {
    const out: Effect[] = [];
    for (let n = 0; n < maxSec / 0.025 && !predicate(); n++) {
      clock.t += 0.025;
      out.push(...show.tick());
    }
    log.push(...out);
    assert.ok(predicate(), 'condition never met');
    return out;
  };
  /** The suspense sounding runs out by itself, and the next press is a new one (a step with none: nothing). */
  const answer = () => (show.check?.buildup ? [...until(() => !show.check?.buildup, 10), ...hearAnswer()] : []);
  /** The moment a presenter takes to hear a suspense's answer, before a press that means the next step (none just out: no time). */
  const hearAnswer = () => {
    const left = (show.check?.answeredAt ?? -Infinity) + FLOW.check.suspense.latePressSec - clock.t;
    return left > 0 ? advance(left + 0.05) : [];
  };
  /** The last card's pass shows its plaque («Línia correcta!» or «Quina correcta!») for a moment (FLOW.check.passPlaqueSec): until its
   * Celebration starts. */
  const throughPlaque = () => (show.check?.passAt != null ? until(() => show.check?.passAt == null, 10) : []);
  /** The presenter-paced Check (D107) on screen pressed up to its cue, not past it: a press ends a suspense, and the next
   * one comes once its answer is heard. */
  const pressToCue = (claimId = show.check?.info.claimId) => {
    const out: Effect[] = [];
    for (let n = 0; n < 30; n++) {
      const run = show.check;
      if (!claimId || !run || run.info.claimId !== claimId || run.info.cue != null || run.info.reviewing) break;
      out.push(...hearAnswer(), ...send('checkNext', { claimId, step: run.info.revealed.length }));
    }
    return out;
  };
  /** The same, and a last pass's plaque. */
  const pressCue = (claimId = show.check?.info.claimId) => [...pressToCue(claimId), ...throughPlaque()];
  /** Every Check of the claim pressed through, card after card, and the shared Celebration's press, until the scene
   * leaves `check` (or nothing more can be pressed). */
  const checkAll = () => {
    const out: Effect[] = [];
    for (let n = 0; n < 40 && show.scene === 'check'; n++) {
      const cn = show.celebrationNext;
      if (cn) {
        out.push(...send('checkNext', cn));
        continue;
      }
      const run = show.check;
      if (run && run.info.cue == null && !run.info.reviewing) {
        out.push(...pressCue(run.info.claimId));
        continue;
      }
      if (!show.claims.some((c) => c.status === 'queued')) break;
      out.push(...until(() => show.check != null && show.check.info.cue == null, 20));
    }
    return out;
  };
  return { show, clock, env, setPlan, send, dispatch, advance, until, answer, hearAnswer, log, pressToCue, pressCue, throughPlaque, checkAll };
}
export type Harness = ReturnType<typeof setup>;
