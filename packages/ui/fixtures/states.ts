// Typed sample snapshots for every scene, for demo mode (`?demo=<name>`), design review and tests.
// The story is "Quina 3": 24 songs in, Boig per tu just landed, card 57 and card 123 are 1 song from a Line.
// The Desgraciat fixtures play Quina 5, the Quina del Desgraciat (see DESGRACIAT_LANDED).
// Song ids and titles are last year's pool (test material only).
import {
  AUTO_SOUNDS_DEFAULT,
  VOLUME_DEFAULTS,
  announceDefault,
  PROTOCOL_VERSION,
  STANDING_LIST_MAX,
  comingRound,
  type CheckInfo,
  type CheckOutcome,
  type CheckStep,
  type ClaimInfo,
  type FinaleInfo,
  type ClaimWarning,
  type IncomingEvent,
  type LandingInfo,
  type RoundRef,
  type ShowState,
  type WinKind,
} from '@quina/protocol';
import type { FlowFields, FlowState } from '../flow.ts';
import { cardFace, type CatalogCard } from '../data/catalog.ts';
import { NIGHT_MOMENTS, nightPlan, nightRounds, nightSchedule, type NightMomentName } from './night.ts';
import { SAMPLE_PLAN } from './plan.ts';
import { SHUFFLE_MOTION } from '../../rules/shuffle-motion.ts';

/** A snapshot with every show-flow field present (what the merged engine will send). */
export type FullState = ShowState & FlowFields;

/** id → [title, artist] for the songs the fixtures use. */
export const FIXTURE_SONGS: Record<number, [string, string]> = {
  1: ['All I Want for Christmas Is You', 'Mariah Carey'],
  2: ['All Night', 'Icona Pop'],
  3: ['Ave María', 'David Bisbal'],
  5: ['Barbie Girl', 'Aqua'],
  7: ['Boig Per Tu', 'Sau'],
  11: ['Breaking Free', 'Troy, Gabriella, Disney'],
  14: ['Como Camarón', 'Estopa'],
  15: ['Cuídate', 'La Oreja de Van Gogh'],
  16: ['Dancing in the Moonlight', 'Toploader'],
  17: ['Dancing Queen', 'ABBA'],
  18: ['Danza Kuduro', 'Don Omar, Lucenzo'],
  20: ['Elefants', 'Oques Grasses'],
  25: ['Gasolina', 'Daddy Yankee'],
  31: ['Just Dance', "Lady Gaga, Colby O'Donis"],
  35: ["L'Amour Toujours", "Gigi D'Agostino"],
  41: ['Limbo', 'Daddy Yankee'],
  45: ['Me Colé en una Fiesta', 'Mecano'],
  60: ['SUPERESTRELLA', 'Aitana'],
  62: ['Aserejé', 'Las Ketchup'],
  68: ['Titanium', 'David Guetta, Sia'],
  69: ['Tots Som Súpers', 'SX3'],
  74: ['Waka Waka', 'Shakira, Freshlyground'],
  75: ['YMCA', 'Village People'],
  // The other songs on the cards the Check fixtures claim (FIXTURE_CARDS).
  4: ['Baby', 'Justin Bieber, Ludacris'],
  12: ['capaz (merengueton)', 'Alleh, Yorghaki'],
  24: ['Flying Free', 'Pont Aeri, Marian Dacal'],
  32: ['La Bomba', 'King Africa'],
  39: ['La Vaca Lola - Remix', 'Toy Cantando'],
  46: ['Mi gran noche', 'Raphael'],
  47: ['MR. MOONDIAL', 'Quevedo, Pitbull'],
  48: ['Nada Fue Un Error', 'Coti, Andrés Calamaro'],
  53: ['On The Floor', 'Jennifer Lopez, Pitbull'],
  54: ['Puedes Contar Conmigo', 'La Oreja de Van Gogh'],
  58: ['Sense Tu', 'Teràpia de Shock'],
  61: ['The Best of Both Worlds', 'Hannah Montana'],
  64: ['Tenía Tanto Que Darte', 'Nena Daconte'],
  66: ['This Is Me', 'Demi Lovato, Joe Jonas'],
  71: ['Un Beso Y Una Flor', 'Nino Bravo'],
  73: ['Vivir Así Es Morir de Amor', 'Camilo Sesto'],
  77: ['Yo Te Esperaré', 'Cali Y El Dandee'],
  // The Desgraciat fixtures' landings (DESGRACIAT_LANDED).
  10: ['Boys Will Be Boys', 'Paulina Rubio'],
  19: ['Devuélveme a mi chica', 'Hombres G'],
  27: ['Give Me Everything', 'Pitbull, AFROJACK, Ne-Yo, Nayer'],
  30: ['Hay Quel Venir al Sur', 'Raffaella Carrà'],
  38: ['Las de la Intuición', 'Shakira'],
  40: ["L'Empordà", 'Sopa De Cabra'],
  43: ['Love Story', 'Taylor Swift'],
  50: ['Ni Una Sola Palabra', 'Paulina Rubio'],
  52: ['No Rompas Mi Corazón', 'Trip Band'],
  55: ['Purpurina', 'Alberto Gambino'],
  56: ['Que la Detengan', 'David Civera'],
  57: ['Samba de Janeiro', 'Bellini'],
  59: ['Shin Chan Dance', 'SX3'],
  65: ["T'Estimo Molt", "Lax'n'Busto"],
  72: ['Viva La Vida', 'Coldplay'],
  // The finale's «Salvats!» (FINALE_LANDED_SAVED).
  36: ['La Playa', 'La Oreja de Van Gogh'],
};

const song = (songId: number) => ({ songId, title: FIXTURE_SONGS[songId]?.[0] ?? `Cançó ${songId}`, artist: FIXTURE_SONGS[songId]?.[1] ?? '' });

/** The throw songs' track (D138, D151): «Flying Free», from its hook 15.6 s before the drop, or from the drop (the storm). */
const FLYING_FREE = { title: 'Flying Free', artist: 'Pont Aeri, Marian Dacal', dropSec: 208.76, durationSec: 406.4, cover: '/holdcovers/flying-free.jpg' };
export const FIXTURE_THROW_SONGS: ShowState['throwSongs'] = {
  throw: { ...FLYING_FREE, startSec: 193.18 },
  storm: { ...FLYING_FREE, startSec: 208.76 },
};

/** The round's landings so far, oldest first (the last is the current song). */
export const FIXTURE_LANDED = [25, 2, 17, 41, 15, 31, 3, 68, 5, 75, 60, 62, 1, 16, 45, 35, 7];

/** The last 10 of `ids` as the state's landings, the newest landed at `lastAtMs`, 14 s apart. */
function landings(now: number, ids: readonly number[] = FIXTURE_LANDED, lastAtMs = now): LandingInfo[] {
  return ids.slice(-10).map((id, i, arr) => ({ ...song(id), position: ids.length - arr.length + i, atMs: lastAtMs - (arr.length - 1 - i) * 14000, undone: false }));
}

/** Rounds 1 to `n` introduced, so their prizes are revealed. */
const revealedUpTo = (n: number): NonNullable<ShowState['prizes']> => ({ revealed: Array.from({ length: n }, (_, i) => ({ round: i + 1, by: 'intro' as const })) });

/** A complete `state` snapshot in play, with the show flow's fields set to their in-play values. */
export function baseState(now: number): FullState {
  const position = FIXTURE_LANDED.length - 1;
  const state: Omit<ShowState, keyof FlowFields> = {
    v: PROTOCOL_VERSION,
    type: 'state',
    seq: 1,
    atMs: now,
    status: 'playing',
    pending: null,
    hold: null,
    holdMusic: false,
    current: { ...song(7), hookId: 'h1', firstPlay: false, posSec: 6, endsAtMs: now + 60000 },
    next: song(74),
    queue: { position, length: 77 },
    round: { number: 3, kind: 'normal', cardType: 'normal', side: 1, pool: '1', startedAtMs: now - 8 * 60000, targetEndMs: now + 18 * 60000, lineConfirmed: false },
    game: {
      pace: 14,
      paceLocked: false,
      autoAdvance: true,
      phoneMotion: 'free',
      nextRecipe: null,
      autoSounds: { ...AUTO_SOUNDS_DEFAULT },
    },
    phase: 'late',
    heat: 0.71,
    cards: { inPlay: '1-210, 400-440', inPlayCount: 251, validCount: 210, phaseSource: 'cards', climbingTo: 'line' },
    possibleWinners: { line: [], bingo: [] },
    // Running 2 min late (roundDriftSec 120), so the engine squeezes the slots to catch up (driftNudge < 1); without
    // the night's target (no `schedule.night`), the console's «Auto» reads the round's own nudge: «↑ 5%».
    pace: { sec: 14, firstPlaySec: 18, auto: true, nudge: 0.95, slotSec: 13.3, spinSec: 7 },
    schedule: { roundEndMs: now + 27 * 60000, gameEndMs: now + 140 * 60000, roundDriftSec: 120, gameDriftSec: 300 },
    autoAtMs: now + 9000,
    // The Spin auto-advance presses then, as the engine has planned it: 7 s (F17).
    comingSpin: { pressAtMs: now + 9000, lands: [{ fromMs: now + 9000, landAtMs: now + 16000 }] },
    transition: null,
    suspense: null,
    landings: landings(now),
    history: [],
    prizes: revealedUpTo(3),
    throwSong: null,
    throwSongs: FIXTURE_THROW_SONGS,
    // «Anunci»'s chime (5 Dec 2026): not ringing; Parlem's chime switch at a round's default, off (withFlow sets another
    // scene's).
    chime: null,
    announce: false,
    lastRound: false,
    finale: null,
    outOfPlay: null,
  };
  const flow: FlowFields = {
    scene: 'play',
    pause: null,
    shuffle: null,
    intro: null,
    claims: [],
    check: null,
    celebrationNext: null,
    celebration: null,
    interval: null,
    winners: [
      { round: 1, kind: 'line', cardId: 12, claimId: 'cl-1', winningSongId: 17, position: 14, atMs: now - 70 * 60000, name: 'Marta', notes: null },
      { round: 1, kind: 'bingo', cardId: 188, claimId: 'cl-2', winningSongId: 60, position: 48, atMs: now - 52 * 60000, name: null, notes: 'Recull el premi a la barra' },
      { round: 2, kind: 'line', cardId: 77, claimId: 'cl-3', winningSongId: 2, position: 17, atMs: now - 35 * 60000, name: null, notes: null },
      { round: 2, kind: 'bingo', cardId: 140, claimId: 'cl-4', winningSongId: 45, position: 51, atMs: now - 16 * 60000, name: 'Joan', notes: null },
    ],
  };
  return { ...state, ...flow };
}

export interface DemoScript {
  state: FlowState;
  /** Console rehearsal: lose the relay after the first snapshot, with or without a Mac-hosted remote. */
  disconnect?: 'wii' | 'mac';
  /** Later events, relative to when the demo connects. */
  events?: { afterMs: number; event: IncomingEvent }[];
}

/** `s` with `patch` over it. A patch that moves to another scene takes that scene's chime switch (the engine's
 *  announceDefault: on outside a round), unless it sets its own. */
const withFlow = (s: FullState, patch: Partial<FullState>): FullState => ({ ...s, ...(patch.scene ? { announce: announceDefault(patch.scene) } : {}), ...patch });

/** The fixtures' cards in play ('1-210, 400-440') valid for a round of each card type: 210 normal, 41 especial. */
const VALID_IN_PLAY: Readonly<Record<string, number>> = { normal: 210, especial: 41 };

/**
 * A state out of play (F73), as the engine sends it: the round before and the round after, no Phase, Heat, Futur,
 * standing, finale or possible winners, and the cards in play counted for the round after.
 */
const outOfPlay = (s: FullState, previous: number | null, next: RoundRef | null): Partial<FullState> => ({
  outOfPlay: { previous, next },
  phase: 'early',
  heat: null,
  future: null,
  standing: null,
  finale: null,
  possibleWinners: { line: [], bingo: [] },
  cards: { ...s.cards, validCount: next ? (VALID_IN_PLAY[next.cardType] ?? 0) : 0, phaseSource: 'none', climbingTo: next?.kind === 'desgraciat' ? 'standing' : 'line' },
});
/** The fixtures' round `number` as the sample plan has it (fixtures/plan.ts: the Desgraciat 5th, the Especial 7th). */
const planned = (number: number): RoundRef | null => comingRound(SAMPLE_PLAN, number);

/** A state at this Heat, with the engine's sample for it already arrived (the projector eases through samples). */
const withHeat = (s: FullState, value: number, now: number): DemoScript => ({
  state: { ...s, heat: value },
  events: [{ afterMs: 100, event: { v: PROTOCOL_VERSION, type: 'heat.sample', value, fromMs: now - 40_000, toMs: now - 20_000 } }],
});

// ---- the presenter-paced Check (D107–D126) -------------------------------------------------------------
// The engine's Check (game/check.ts) worked out by hand for the printed cards the fixtures claim, so the console's
// private card, the projector's reveals and the phones' strip agree.

/** The printed cards the Check fixtures claim (apps/cards/dist/cards.json; tests/ui/fixtures.test.ts checks them): the
 * both sides of every card (D226: the especial's too). The fixtures' rounds play side 1. */
const fixtureCard = (id: number, type: string, ...sides: (readonly (readonly number[])[])[]): CatalogCard => ({ id, type, sides: sides.map((lines, i) => ({ side: i + 1, lines })) });
export const FIXTURE_CARDS: Readonly<Record<number, CatalogCard>> = {
  23: fixtureCard(23, 'normal', [[27, 47, 73, 75], [7, 17, 41, 53], [3, 4, 71, 77]], [[62, 11, 52, 75], [23, 38, 57, 72], [26, 29, 61, 73]]),
  57: fixtureCard(57, 'normal', [[5, 14, 64, 75], [15, 18, 60, 69], [2, 62, 16, 20]], [[1, 6, 27, 38], [9, 21, 59, 75], [2, 39, 67, 77]]),
  123: fixtureCard(123, 'normal', [[2, 17, 41, 69], [11, 15, 31, 64], [3, 55, 66, 68]], [[35, 34, 72, 74], [31, 50, 54, 57], [18, 22, 53, 70]]),
  204: fixtureCard(204, 'normal', [[32, 45, 50, 58], [38, 46, 61, 69], [24, 52, 54, 56]], [[7, 38, 50, 68], [14, 27, 33, 54], [26, 71, 73, 75]]),
  508: fixtureCard(508, 'especial', [[31, 32, 39, 74], [17, 48, 75, 12], [3, 35, 38, 54]], [[17, 16, 68, 69], [18, 21, 24, 56], [62, 44, 60, 59]]),
};

/** The engine's Check timing (engine config FLOW.check): a landed song's snippet, a ✗'s broken record, a standing ✓'s
 * knock; and the time between two presses in these fixtures. */
const PACED = { snippetMs: 2500, missMs: 2500, stillMs: 550, pressGapMs: 900 };

/** What the engine finds on a card (computeCheck): the songs its Check reveals, where the reveals stop, its outcome. */
interface CardFinding {
  outcome: CheckOutcome;
  row: number | null;
  otherRows: number[];
  cardType: string;
  /** The songs the Check reveals, in the card's grid order (a Line: its row). */
  songs: { songId: number; landed: boolean }[];
  /** The last index it reveals (the last, or the first ✗); null when it reveals none (wrongType). */
  revealUntil: number | null;
  markedCard: { songId: number; landed: boolean }[];
}

/**
 * A card's Check from the counted landings, on the round's side: a Line plays its completed row (top first), else the
 * row with most landed songs (top on a tie); a Bingo all 12; a standing claim its 12 in card order up to the first
 * landed one (never a shared win, D180). A card of another type than the round's is `wrongType`, with nothing to reveal.
 */
export function cardFinding(cardId: number, kind: WinKind, landed: ReadonlySet<number>, roundType = 'normal', side = 1): CardFinding {
  const printed = FIXTURE_CARDS[cardId];
  const card = cardFace(printed, side);
  if (printed.type !== roundType || !card) return { outcome: 'wrongType', row: null, otherRows: [], cardType: printed.type, songs: [], revealUntil: null, markedCard: [] };
  const markedCard = card.lines.flat().map((songId) => ({ songId, landed: landed.has(songId) }));
  if (kind === 'standing') {
    const first = markedCard.findIndex((s) => s.landed);
    const outcome: CheckOutcome = first < 0 ? 'complete' : 'fallen';
    return { outcome, row: null, otherRows: [], cardType: card.type, songs: markedCard, revealUntil: first < 0 ? markedCard.length - 1 : first, markedCard };
  }
  let row: number | null = null;
  let otherRows: number[] = [];
  let songs = markedCard;
  if (kind === 'line') {
    const counts = card.lines.map((line) => line.filter((id) => landed.has(id)).length);
    const complete = counts.flatMap((n, r) => (n === 4 ? [r] : []));
    row = complete[0] ?? counts.indexOf(Math.max(...counts));
    otherRows = complete.filter((r) => r !== row);
    songs = card.lines[row].map((songId) => ({ songId, landed: landed.has(songId) }));
  }
  const miss = songs.findIndex((s) => !s.landed);
  return { outcome: miss < 0 ? 'complete' : 'incomplete', row, otherRows, cardType: card.type, songs, revealUntil: miss < 0 ? songs.length - 1 : miss, markedCard };
}

/** A revealed song's sound, as the engine plays it (stepSound): its snippet, the broken record or the knock. */
const revealMs = (song: { landed: boolean }, kind: WinKind): number => (song.landed ? PACED.snippetMs : kind === 'standing' ? PACED.stillMs : PACED.missMs);

/** A suspense over music at 150 beats a minute, as plan/check-suspense.ts times it. */
const SUSPENSE = { durationMs: 2000, heartbeatsMs: [0, 800, 1200, 1600] };

/** One Claim of a Check fixture. */
interface PacedSpec {
  claimId: string;
  cardId: number;
  kind: WinKind;
  atMs: number;
  /** Zero-based presenter hints. An active heartbeat delays the verdict. */
  suspenseIndices?: number[];
  /** The last revealed song's suspense still holds its answer back. */
  heartbeat?: true;
  /** How many of its songs are revealed (on screen), else it isn't on screen. */
  revealed?: number;
  /** When the last revealed song's sound started; the earlier ones a press apart before it. */
  lastAtMs?: number;
  /** When it came on screen (default: a moment before its first reveal). */
  startAtMs?: number;
  auto?: boolean;
  /** Its cue has played: it passed or failed (the Claim is decided). */
  cue?: 'pass' | 'fail';
  reviewing?: boolean;
  /** Waiting for its Check (default when not on screen). */
  queued?: boolean;
  warnings?: ClaimWarning[];
  completeSince?: number | null;
}

/** A Claim and, when it's on screen, its Check, as the engine's state carries them. */
function pacedClaim(spec: PacedSpec, round: number, landed: ReadonlySet<number>, position: number): { claim: ClaimInfo; check: CheckInfo | null } {
  const found = cardFinding(spec.cardId, spec.kind, landed, 'normal', 1);
  const onScreen = spec.revealed !== undefined && !spec.queued;
  const shown = found.songs.slice(0, spec.revealed ?? 0);
  const revealed: CheckStep[] = [];
  let at = spec.lastAtMs ?? spec.atMs;
  for (let i = shown.length - 1; i >= 0; i--) {
    const durationMs = spec.suspenseIndices?.includes(i) ? SUSPENSE.durationMs : revealMs(shown[i], spec.kind);
    const beating = spec.heartbeat && i === shown.length - 1;
    revealed.unshift({ songId: shown[i].songId, landed: shown[i].landed, atMs: at, durationMs, ...(beating && { suspense: { heartbeatsMs: SUSPENSE.heartbeatsMs, answered: false } }) });
    if (i > 0) at -= PACED.pressGapMs + revealMs(shown[i - 1], spec.kind);
  }
  const cue = spec.cue ?? null;
  const reviewing = spec.reviewing ?? false;
  const done = found.revealUntil === null || shown.length > found.revealUntil;
  const status = cue === 'pass' ? 'valid' : cue === 'fail' ? 'invalid' : reviewing ? 'reviewing' : onScreen ? 'checking' : 'queued';
  const claim: ClaimInfo = {
    claimId: spec.claimId,
    round,
    cardId: spec.cardId,
    kind: spec.kind,
    atMs: spec.atMs,
    position,
    status,
    outcome: found.outcome,
    completeSince: spec.completeSince ?? (found.outcome === 'complete' ? position : null),
    warnings: spec.warnings ?? [],
    markedCard: found.markedCard,
    revealUntil: found.revealUntil,
    cueNext: onScreen && cue === null && !reviewing && done,
  };
  const startAtMs = spec.startAtMs ?? (revealed[0]?.atMs ?? spec.atMs + 2000) - 1500;
  const check: CheckInfo | null = onScreen
    ? {
        claimId: spec.claimId,
        cardId: spec.cardId,
        kind: spec.kind,
        outcome: found.outcome,
        row: found.row,
        otherRows: found.otherRows,
        cardType: found.cardType,
        side: 1,
        startAtMs,
        total: found.songs.length,
        ...(spec.suspenseIndices && { suspenseIndices: spec.suspenseIndices }),
        revealed,
        auto: spec.auto ?? false,
        cue,
        reviewing,
      }
    : null;
  return { claim, check };
}

/**
 * A Check on screen over `s`: the round in its Hold (`claim`: the music from before the Check under Parlem), every
 * Claim of the batch, the one on screen (the spec with `revealed`), and `celebrationNext` when it's due.
 */
function pacedCheck(s: FullState, specs: readonly PacedSpec[], landed: readonly number[], celebrationNext: FullState['celebrationNext'] = null): FullState {
  const set = new Set(landed);
  const built = specs.map((spec) => pacedClaim(spec, s.round.number, set, s.queue.position));
  const first = Math.min(...specs.map((c) => c.atMs));
  return withFlow(s, {
    scene: 'check',
    status: 'hold',
    autoAtMs: null,
    hold: { sinceMs: first, reason: 'claim', holdMusic: false, ducked: true },
    claims: built.map((b) => b.claim),
    // The one on screen: the latest Claim with reveals (an earlier one already had its cue).
    check: built.filter((b) => b.check).at(-1)?.check ?? null,
    celebrationNext,
  });
}

/** Quina 3 after «Tots Som Súpers» lands too: card 123's top row is complete (its Line). */
export const FIXTURE_LANDED_LINE = [...FIXTURE_LANDED, 69];

function lineState(now: number): FullState {
  const s = baseState(now);
  return withFlow(s, {
    current: { ...song(69), hookId: 'h1', firstPlay: false, posSec: 20, endsAtMs: now + 40000 },
    queue: { ...s.queue, position: FIXTURE_LANDED_LINE.length - 1 },
    landings: landings(now, FIXTURE_LANDED_LINE, now - 20000),
  });
}


// ---- the Desgraciat round (Quina 5 in SAMPLE_PLAN) ----------------------------------------------------
// Worked out from apps/cards/dist/cards.json, so every screen agrees: the normal cards 1–210 are the round's valid
// cards in play (`baseState`'s "1-210, 400-440"), and these landings leave card #57 the last one standing. The states
// name the normal cards explicitly: SAMPLE_PLAN's Desgraciat plays its kind's default (the special cards since D70), but
// a plan may pick the normal ones (U26), and these demos exercise the round, not the card type.

/** The Desgraciat round's landings, oldest first: the 22nd leaves only #57 standing. */
export const DESGRACIAT_LANDED = [59, 10, 30, 11, 45, 56, 41, 19, 52, 55, 72, 68, 17, 35, 40, 57, 50, 65, 38, 27, 43, 1];
/** Cards standing after each landing of DESGRACIAT_LANDED (index i: after i + 1 landings). */
export const DESGRACIAT_COUNTS = [176, 143, 122, 98, 76, 62, 49, 44, 37, 30, 26, 23, 22, 21, 16, 15, 14, 11, 9, 8, 5, 1];
/** The standing cards after 11 landings (26) and after 12 (23: «Titanium» knocked out #90, #194 and #210). */
export const DESGRACIAT_STANDING_26 = [22, 34, 51, 55, 56, 57, 66, 67, 68, 72, 81, 86, 87, 90, 99, 105, 106, 119, 140, 151, 173, 184, 185, 191, 194, 210];
export const DESGRACIAT_STANDING_23 = DESGRACIAT_STANDING_26.filter((id) => ![90, 194, 210].includes(id));
/** #57, the last card standing: its 12 songs in card order (none of them lands in the round). */
export const DESGRACIAT_LAST_CARD = { cardId: 57, songs: [5, 14, 64, 75, 15, 18, 60, 69, 2, 62, 16, 20] };
/** #23, claimed after 12 landings: its songs in card order up to «Limbo» (row 2, 3rd song), which has landed. */
export const DESGRACIAT_FALLEN_CARD = { cardId: 23, songs: [27, 47, 73, 75, 7, 17, 41], sankBy: 41 };
/** The standing cards after some numbers of DESGRACIAT_LANDED (11 standing and fewer: the finale's are among them). */
export const DESGRACIAT_STANDING_AFTER: Readonly<Record<number, readonly number[]>> = {
  11: DESGRACIAT_STANDING_26,
  12: DESGRACIAT_STANDING_23,
  18: [22, 34, 51, 55, 56, 57, 72, 81, 99, 140, 184],
  19: [34, 55, 56, 57, 72, 81, 99, 140, 184],
  20: [34, 56, 57, 72, 81, 99, 140, 184],
  21: [34, 56, 57, 72, 81],
  22: [DESGRACIAT_LAST_CARD.cardId],
};

/**
 * Quina 5, the Desgraciat round, after `landed` songs of DESGRACIAT_LANDED (the newest at `lastAtMs`): the private
 * `standing` (its card list only from 60 down) and the Futur's `lastStandingAt` and `standingCurve`.
 */
export function desgraciatState(now: number, landed: number, lastAtMs = now): FullState {
  const count = DESGRACIAT_COUNTS[landed - 1] ?? 210;
  return desgraciatAfter(now, DESGRACIAT_LANDED.slice(0, landed), { count, cardIds: DESGRACIAT_STANDING_AFTER[landed] ?? null }, lastAtMs);
}

/** The Desgraciat round after the landings `ids` (the newest at `lastAtMs`), with `standing` cards left (their list
 * when known). The Futur counts down to the last card standing of DESGRACIAT_LANDED. */
function desgraciatAfter(now: number, ids: readonly number[], standing: { count: number; cardIds: readonly number[] | null }, lastAtMs: number): FullState {
  const s = baseState(now);
  const landed = ids.length;
  const { count } = standing;
  const cardIds = standing.cardIds ? [...standing.cardIds] : null;
  const last = ids[ids.length - 1];
  const lastStandingAt = DESGRACIAT_LANDED.length - 1;
  return withFlow(s, {
    current: last ? { ...song(last), hookId: 'h1', firstPlay: false, posSec: Math.max(0, (now - lastAtMs) / 1000), endsAtMs: lastAtMs + 60000 } : null,
    next: count > 1 ? song(DESGRACIAT_LANDED[landed] ?? 74) : song(74),
    queue: { position: landed - 1, length: 77 },
    round: { number: 5, kind: 'desgraciat', cardType: 'normal', side: 1, pool: '1', startedAtMs: now - 6 * 60000, targetEndMs: now + 12 * 60000, lineConfirmed: false },
    phase: count > 100 ? 'early' : count > 30 ? 'mid' : count > 5 ? 'late' : 'final',
    heat: count > 100 ? 0.3 : count > 30 ? 0.52 : count > 5 ? 0.74 : 0.92,
    cards: { ...s.cards, climbingTo: 'standing' },
    possibleWinners: { line: [], bingo: [] },
    future: {
      lineAt: null,
      bingoAt: null,
      toLine: [],
      toBingo: [],
      markCounts: [],
      lastStandingAt: count > 1 ? lastStandingAt : null,
      standingCurve: count > 1 ? DESGRACIAT_COUNTS.slice(landed) : [],
    },
    standing: { count, cardIds: count <= STANDING_LIST_MAX ? cardIds : null },
    // Auto-advance never takes out the last card.
    autoAtMs: count > 1 ? now + 9000 : null,
    landings: landings(now, ids, lastAtMs),
    prizes: revealedUpTo(5),
    winners: [
      ...s.winners,
      { round: 3, kind: 'line', cardId: 123, claimId: 'cl-7', winningSongId: 69, position: 16, atMs: now - 40 * 60000, name: null, notes: null },
      { round: 3, kind: 'bingo', cardId: 57, claimId: 'cl-9', winningSongId: 7, position: 44, atMs: now - 30 * 60000, name: 'Pere', notes: null },
      { round: 4, kind: 'line', cardId: 31, claimId: 'cl-10', winningSongId: 60, position: 15, atMs: now - 20 * 60000, name: null, notes: null },
      { round: 4, kind: 'bingo', cardId: 204, claimId: 'cl-11', winningSongId: 2, position: 47, atMs: now - 10 * 60000, name: null, notes: null },
    ],
  });
}

/** A standing Check: the Desgraciat round after `landed` songs (the newest 30 s ago), its Claims as `specs`. */
function standingCheckState(now: number, landed: number, specs: readonly PacedSpec[]): FullState {
  return pacedCheck(desgraciatState(now, landed, now - 30000), specs, DESGRACIAT_LANDED.slice(0, landed));
}

// ---- the Desgraciat's finale (D161, D166–D168, D180–D187) ---------------------------------------------
// The eight cards standing after 20 landings come up on stage. «Love Story» (the 21st) takes out #99, #140 and #184;
// «All I Want for Christmas Is You» (the 22nd) takes out #34, #56, #72 and #81, so #57 wins. The «Salvats!» story plays
// «SUPERESTRELLA» 22nd instead (#34, #57 and #72 fall), then «La Playa», on the cards of both #56 and #81: it would take
// them both, so it counts for neither (D180, D181). tests/ui/fixtures.test.ts checks every fall against cards.json.

/** The eight standing cards, in the order the presenters bring them on stage. */
export const FINALE_FINALISTS = [99, 34, 140, 56, 57, 184, 72, 81];
/** The «Salvats!» story's landings. */
export const FINALE_LANDED_SAVED = [...DESGRACIAT_LANDED.slice(0, 21), 60, 36];
/** Who falls at which landing (Queue index), in each story. */
export const FINALE_FALLS: Readonly<Record<'win' | 'saved', Readonly<Record<number, readonly number[]>>>> = {
  win: { 20: [99, 140, 184], 21: [34, 56, 72, 81] },
  saved: { 20: [99, 140, 184], 21: [34, 57, 72] },
};

/**
 * The engine's `finale` after the landings `ids` (the newest at `lastAtMs`, 14 s apart): the falls of `story` up to the
 * last landing, the one left standing as the winner.
 */
function finaleAfter(ids: readonly number[], story: 'win' | 'saved', lastAtMs: number, cued = false): FinaleInfo {
  const atOf = (position: number) => lastAtMs - (ids.length - 1 - position) * 14000;
  const fallen = Object.entries(FINALE_FALLS[story])
    .map(([p, cards]) => [Number(p), cards] as const)
    .filter(([p]) => p < ids.length)
    .flatMap(([position, cards]) => cards.map((cardId) => ({ cardId, position, songId: ids[position], atMs: atOf(position) })));
  const standing = FINALE_FINALISTS.filter((id) => !fallen.some((f) => f.cardId === id));
  const lastFall = fallen.at(-1);
  const winner = standing.length === 1 && lastFall ? { cardId: standing[0], position: lastFall.position, songId: lastFall.songId, atMs: lastFall.atMs } : null;
  return { cardIds: [...FINALE_FINALISTS], standing, fallen, winner, cued };
}

/** The Desgraciat round with its finale on, after `landed` songs of DESGRACIAT_LANDED (the newest at `lastAtMs`). Auto-advance stops at a winner. */
function finaleState(now: number, landed: number, lastAtMs = now - 4000): FullState {
  const s = desgraciatState(now, landed, lastAtMs);
  const finale = finaleAfter(DESGRACIAT_LANDED.slice(0, landed), 'win', lastAtMs);
  return withFlow(s, { finale, autoAtMs: finale.winner ? null : s.autoAtMs });
}

/** The «Salvats!» story after `landed` of its songs (22 or 23). */
function savedState(now: number, landed: number, lastAtMs = now - 4000): FullState {
  const ids = FINALE_LANDED_SAVED.slice(0, landed);
  const finale = finaleAfter(ids, 'saved', lastAtMs);
  return withFlow(desgraciatAfter(now, ids, { count: finale.standing.length, cardIds: finale.standing }, lastAtMs), { finale });
}

/** A later snapshot in a live demo: `state` re-stamped at `atMs`. */
const later = (state: FullState, seq: number, atMs: number): IncomingEvent => ({ ...state, seq, atMs });

/** The finale's demos (`?demo=<name>`): the button growing, the stage, a fall, «Salvats!», the winner and the cue. */
const FINALE_FIXTURES: Record<string, (now: number) => DemoScript> = {
  /** 11 standing: «Final a l'escenari» keeps its usual size (F75: it grows only at 10). */
  desgraciatEleven: (now) => ({ state: desgraciatState(now, 18) }),
  /** 10 standing (11 with one taken off by hand: the threshold itself): «Final a l'escenari» has grown, recommended. */
  desgraciatTen: (now) => {
    const s = desgraciatState(now, 18);
    const cardIds = s.standing?.cardIds?.slice(1) ?? null;
    return { state: { ...s, standing: { count: 10, cardIds } } };
  },
  /** 9 standing: «Final a l'escenari» grown, ringed and recommended. */
  desgraciatNine: (now) => ({ state: desgraciatState(now, 19) }),
  /** The finale started: the eight standing after 20 songs are on stage; «+ Finalista» takes the claim slot. */
  finale: (now) => ({ state: finaleState(now, 20) }),
  /** On stage, 1.5 s in «Love Story» lands and #99, #140 and #184 fall, each at their place; at 6 s the next Spin starts
   * and they leave. */
  finaleFall: (now) => {
    const landsAt = now + 1500;
    const landed = finaleState(now, 21, landsAt);
    const spin = withFlow(landed, { status: 'transition', autoAtMs: null, transition: { id: 'tr-22', recipe: 'R7', phase: 'final', to: 1, landAtMs: now + 12000 } });
    return { state: finaleState(now, 20, now - 12500), events: [{ afterMs: 1500, event: later(landed, 2, landsAt) }, { afterMs: 6000, event: later(spin, 3, now + 6000) }] };
  },
  /** Just after that fall: the three fallen ninos faded at their places until the next Spin. */
  finaleFallen: (now) => ({ state: finaleState(now, 21) }),
  /** Two left, #56 and #81; 1.5 s in «La Playa» lands, on both their cards: «Salvats!». */
  finaleSaved: (now) => {
    const landsAt = now + 1500;
    return { state: savedState(now, 22, now - 12500), events: [{ afterMs: 1500, event: later(savedState(now, 23, landsAt), 2, landsAt) }] };
  },
  /** Five on stage; 1.5 s in the 22nd song takes out four of them and #57 is the last one standing: «Celebrem!» waits. */
  finaleWin: (now) => {
    const landsAt = now + 1500;
    return { state: finaleState(now, 21, now - 12500), events: [{ afterMs: 1500, event: later(finaleState(now, 22, landsAt), 2, landsAt) }] };
  },
  /** The finale on stage; 2.5 s in, the presenters' cue: its Celebration starts straight from the round (`round-leave`, F65,
   * under the flash and the shout). */
  finaleCelebrationStart: (now) => {
    const at = now + 2500;
    const celebrating = FINALE_FIXTURES.finaleCelebration!(at).state as FullState;
    const started = withFlow(celebrating, { celebration: { ...celebrating.celebration!, sinceMs: at } });
    return { state: finaleState(now, 22, now - 60000), events: [{ afterMs: 2500, event: later(started, 2, at) }] };
  },
  /** The presenters' cue: the Desgraciat Celebration, a Quina's on the projector (D331). */
  finaleCelebration: (now) => {
    const s = finaleState(now, 22, now - 60000);
    return {
      state: withFlow(s, {
        scene: 'celebration',
        status: 'playing',
        finale: finaleAfter(DESGRACIAT_LANDED, 'win', now - 60000, true),
        round: { ...s.round, ended: true },
        future: null,
        celebration: { kind: 'standing', round: 5, cardIds: [DESGRACIAT_LAST_CARD.cardId], winningSongId: 1, sinceMs: now - 1500, music: 'victory', parlem: false },
        winners: [...s.winners, { round: 5, kind: 'standing', cardId: DESGRACIAT_LAST_CARD.cardId, claimId: 'cl-14', winningSongId: 1, position: s.queue.position, atMs: now - 1500, name: null, notes: null }],
      }),
    };
  },
};

const FALLEN_CLAIM = { claimId: 'cl-12', cardId: DESGRACIAT_FALLEN_CARD.cardId };
const LAST_CLAIM = { claimId: 'cl-13', cardId: DESGRACIAT_LAST_CARD.cardId };

/** The Desgraciat round's demos (`?demo=<name>`). */
const DESGRACIAT_FIXTURES: Record<string, (now: number) => DemoScript> = {
  /** The intro of Quina 5, the Quina del Desgraciat: its name, its one prize, and the hands-up nino. */
  desgraciatIntro: (now) => {
    const s = baseState(now);
    return {
      state: withFlow(s, {
        // Out of play (F73): Quina 4 was the last round played; the intro names the round after.
        ...outOfPlay(s, 4, { number: 5, kind: 'desgraciat', cardType: 'normal', side: 1 }),
        scene: 'roundStart',
        status: 'idle',
        current: null,
        next: null,
        queue: { position: -1, length: 77 },
        landings: [],
        autoAtMs: null,
        round: { ...s.round, number: 4 },
        intro: { round: 5, kind: 'desgraciat', cardType: 'normal', side: 1, sinceMs: now - 20000, afterBreak: true },
        prizes: revealedUpTo(5),
      }),
    };
  },
  /** In play, 2 songs in: 143 cards standing (the count only, above 60). */
  desgraciat: (now) => ({ state: desgraciatState(now, 2) }),
  /** 26 standing; 1.5 s in, «Titanium» lands and knocks out #90, #194 and #210, leaving 23. */
  desgraciatFew: (now) => {
    const landsAt = now + 1500;
    return { state: desgraciatState(now, 11, now - 12500), events: [{ afterMs: 1500, event: { ...desgraciatState(now, 12, landsAt), seq: 2, atMs: landsAt } }] };
  },
  /** One card standing: #57. Auto-advance has stopped; checking #57 is the default action. */
  desgraciatLast: (now) => ({ state: desgraciatState(now, 22) }),
  /** #23 claims to be standing after 12 songs: «Seguides» is revealing its songs in a row, 5 of the 7 up to «Limbo». */
  checkStanding: (now) => ({
    state: standingCheckState(now, 12, [{ ...FALLEN_CLAIM, kind: 'standing', atMs: now - 12000, revealed: 5, lastAtMs: now - 200, auto: true }]),
  }),
  /** The same Check at its cue: «Limbo», the 7th, has sounded, so the big button is «Fallada». */
  checkFallen: (now) => ({
    state: standingCheckState(now, 12, [{ ...FALLEN_CLAIM, kind: 'standing', atMs: now - 16000, revealed: 7, lastAtMs: now - 3000 }]),
  }),
  /** Just after that cue: #23 fell with «Limbo», and #57's Check comes on screen in a moment. */
  checkCueFallen: (now) => ({
    state: standingCheckState(now, 12, [
      { ...FALLEN_CLAIM, kind: 'standing', atMs: now - 18000, revealed: 7, lastAtMs: now - 4500, cue: 'fail' },
      { ...LAST_CLAIM, kind: 'standing', atMs: now - 9000 },
    ]),
  }),
  /** #57, the last one standing: all 12 revealed, none landed; the big button is «Celebrem!». */
  checkStandingValid: (now) => ({
    state: standingCheckState(now, 22, [{ ...LAST_CLAIM, kind: 'standing', atMs: now - 30000, revealed: 12, lastAtMs: now - 2500, completeSince: 21 }]),
  }),
  /** DEMPEUS! #57 wins Quina 5. */
  celebrationStanding: (now) => {
    const s = desgraciatState(now, 22, now - 60000);
    return {
      state: withFlow(s, {
        scene: 'celebration',
        status: 'playing',
        autoAtMs: null,
        round: { ...s.round, ended: true },
        future: null,
        celebration: { kind: 'standing', round: 5, cardIds: [57], winningSongId: 1, sinceMs: now - 1500, music: 'victory', parlem: false },
        winners: [...s.winners, { round: 5, kind: 'standing', cardId: 57, claimId: LAST_CLAIM.claimId, winningSongId: 1, position: s.queue.position, atMs: now - 1500, name: null, notes: null }],
      }),
    };
  },
  /** The Interval before Quina 5: the next round is the Quina del Desgraciat. */
  intervalDesgraciat: (now) => {
    const s = baseState(now);
    return {
      state: withFlow(s, {
        ...outOfPlay(s, 4, planned(5)),
        scene: 'interval',
        status: 'playing',
        autoAtMs: null,
        current: null,
        next: null,
        round: { ...s.round, number: 4 },
        interval: { sinceMs: now - 40000, nextRound: 5, guideEndMs: now + 140000 },
        intervalMusic: { set: 'breaks', track: { title: 'Last Christmas', artist: 'Wham!', index: 5, count: 24, cover: '/intervalcovers/breaks/last-christmas-wham.jpg', sinceMs: now - 25000, previous: true } },
        prizes: revealedUpTo(4),
      }),
    };
  },
};

/** The Quina 3 Check fixtures' Claims (Lines). */
const CARD_57 = { suspenseIndices: [3] as number[], claimId: 'cl-5', cardId: 57, kind: 'line' } as const;
const CARD_123 = { suspenseIndices: [1] as number[], claimId: 'cl-7', cardId: 123, kind: 'line' } as const;
const CARD_204 = { claimId: 'cl-6', cardId: 204, kind: 'line' } as const;

/** Every demo fixture by name. */
export const FIXTURES: Record<string, (now: number) => DemoScript> = {
  liveCards: (now) => {
    const state = FIXTURES.interval(now).state;
    return { state: { ...state, cards: {
      ...state.cards, liveGame: 'demo', inPlay: '1-4, 8, 12, 501-503', inPlayCount: 9, validCount: 6,
      liveCards: { enabled: true, edition: '26', since: 1, seen: [1, 2, 4, 5, 8, 100, 501, 502, 503], inferred: [3], excluded: [5] },
    } } };
  },
  liveCardsRecovery: (now) => {
    const state = desgraciatState(now, 2);
    const code = 'Q5D-0000001-1-S' + state.current!.songId + '-TNORMAL';
    return { state: { ...state,
      cards: { ...state.cards, liveGame: 'demo', liveCards: {
        enabled: true, edition: '26', since: 1, seen: [1, 2, 4, 5, 8, 217, 219], excluded: [220],
      } },
      resume: {
        round: 5, kind: 'desgraciat', cardType: 'normal', shuffleSeed: 1, shuffleAttempts: 0,
        position: 1, lastSongId: state.current!.songId, lineConfirmedFrom: null, text: code,
        recovery: code + '|1-210, 400-439|' + state.cards.inPlay,
      },
    } };
  },
  liveCardsEmpty: (now) => {
    const state = FIXTURES.before(now).state;
    return { state: { ...state, cards: {
      ...state.cards, liveGame: 'demo', inPlay: '', inPlayCount: 0, validCount: 0,
      liveCards: { enabled: true, edition: '26', since: 1, seen: [], excluded: [] },
    } } };
  },
  before: (now) => {
    const s = baseState(now);
    return {
      state: withFlow(s, {
        ...outOfPlay(s, null, planned(1)),
        scene: 'before',
        status: 'idle',
        current: null,
        next: null,
        queue: { position: -1, length: 0 },
        round: { ...s.round, number: 0, startedAtMs: 0, targetEndMs: 0 },
        landings: [],
        winners: [],
        autoAtMs: null,
        // As the engine sends them before the night: no round started, so no target to drift from and nothing to nudge.
        phase: 'early',
        heat: null,
        pace: { ...s.pace, nudge: 1, slotSec: s.pace.sec },
        schedule: { ...s.schedule, roundDriftSec: 0, gameDriftSec: null },
        prizes: { revealed: [] },
      }),
    };
  },
  /** Before, with the plan's start time 25 minutes away (fixtures/plan.ts › demoPlan): the countdown and the clock. */
  beforeStart: (now) => FIXTURES.before(now),
  wiiEffects: (now) => {
    const s = FIXTURES.interval(now).state;
    return { state: { ...s, game: { ...s.game, fxUp: ['tada', 'anime-wow', 'horn'], fxLeft: ['among-us', 'duck-quack'] } } };
  },
  /** At the doors, «Llançament» playing (D138), 42 s in, with no music under it: «Ara sona» names it. */
  beforeThrow: (now) => {
    const s = FIXTURES.before(now).state as FullState;
    const track = FIXTURE_THROW_SONGS.throw;
    return { state: { ...s, throwSong: { ...track, song: 'throw', playing: true, sinceMs: now - 42000, posSec: track.startSec } } };
  },
  /** At the doors with a playlist playing (the breaks' set, U97: the doors' own is still open): one «Ara sona», the
   *  music's (IntervalMusic), never NowPlaying's «No sona cap cançó» beside it. */
  beforeMusic: (now) => {
    const s = FIXTURES.before(now).state as FullState;
    return { state: { ...s, status: 'playing', musicStopped: false, intervalMusic: { set: 'breaks', track: { title: 'All I Want for Christmas Is You', artist: 'Mariah Carey', index: 1, count: 24, cover: '/intervalcovers/breaks/all-i-want-for-christmas-is-you-mariah-carey.jpg', sinceMs: now - 50000, previous: false } } } };
  },
  /** The night's first intro at its Welcome: the presenters introduce themselves and explain the game. */
  openingWelcome: (now) => ({
    state: withFlow(FIXTURES.before(now).state as FullState, {
      scene: 'roundStart',
      intro: { round: 1, kind: 'normal', cardType: 'normal', side: 1, sinceMs: now - 20000, afterDoors: true, welcome: true },
    }),
  }),
  /** The Welcome, then 2.5 s in the presenters go on to round 1's prizes. */
  welcomeToIntro: (now) => ({
    state: FIXTURES.openingWelcome(now).state,
    events: [{ afterMs: 2500, event: later(FIXTURES.openingIntro(now).state as FullState, 2, now + 2500) }],
  }),
  openingIntro: (now) => ({
    state: withFlow(FIXTURES.before(now).state as FullState, {
      scene: 'roundStart',
      intro: { round: 1, kind: 'normal', cardType: 'normal', side: 1, sinceMs: now - 20000, afterDoors: true },
      prizes: revealedUpTo(1),
    }),
  }),
  openingIntroPaused: (now) => ({
    state: withFlow(FIXTURES.openingIntro(now).state as FullState, { pause: { sinceMs: now - 2000, overlay: true } }),
  }),
  roundStart: (now) => {
    const s = baseState(now);
    return {
      // Out of play (F73): Quina 3 was the last round played; the intro names Quina 4.
      state: withFlow(s, { ...outOfPlay(s, 3, planned(4)), scene: 'roundStart', status: 'idle', current: null, next: null, queue: { position: -1, length: 77 }, landings: [], autoAtMs: null, intro: { round: 4, kind: 'normal', cardType: 'normal', side: 1, sinceMs: now - 20000, afterBreak: true }, prizes: revealedUpTo(4) }),
    };
  },
  /** The Break, then 2.5 s in the presenters start Quina 4's intro: its name rises in and its round's sponsors slap on
   *  round it as their stickers (`scene-enter`, the round's intro; the user, 18 Dec 2026). */
  intervalToIntro: (now) => {
    const breakState = FIXTURES.interval(now).state as FullState;
    const intro = withFlow(FIXTURES.roundStart(now).state as FullState, { intro: { round: 4, kind: 'normal', cardType: 'normal', side: 1, sinceMs: now + 2500, afterBreak: true } });
    return { state: breakState, events: [{ afterMs: 2500, event: later(intro, 2, now + 2500) }] };
  },
  /** Quina 6's Intro (plan round 8): the first normal round on the card's other side, so everyone turns the card over. */
  turnCard: (now) => {
    const s = baseState(now);
    return {
      state: withFlow(s, { ...outOfPlay(s, 7, planned(8)), scene: 'roundStart', status: 'idle', current: null, next: null, queue: { position: -1, length: 77 }, landings: [], autoAtMs: null, round: { ...s.round, number: 7 }, intro: { round: 8, kind: 'normal', cardType: 'normal', side: 2, sinceMs: now - 20000, afterBreak: true }, prizes: revealedUpTo(8) }),
    };
  },
  shuffle: (now) => {
    const s = baseState(now);
    return {
      state: withFlow(s, {
        scene: 'roundStart',
        status: 'idle',
        current: null,
        next: null,
        queue: { position: -1, length: 77 },
        landings: [],
        autoAtMs: null,
        round: { ...s.round, number: 4 },
        shuffle: { round: 4, startAtMs: now + 500, endAtMs: now + 500 + 1000 * SHUFFLE_MOTION.totalSec, songIds: Array.from({ length: 77 }, (_, i) => i + 1) },
        prizes: revealedUpTo(4),
      }),
    };
  },
  play: (now) => ({ state: baseState(now) }),
  tabletOfflineWii: (now) => ({ state: baseState(now), disconnect: 'wii' }),
  tabletOffline: (now) => ({ state: baseState(now), disconnect: 'mac' }),
  waitingForTablet: (now) => ({ state: { ...baseState(now), autoAtMs: null, autoFromMs: null, waitingForTablet: 'line' } }),
  // ---- The night's Schedule on the console (the approved round 13, 19 Dec 2026: temp/schedule-forecast-2026-12-18/
  // console/options-13.html). Shot with the clock at 8:31 pm on 27 Dec (the Break at 8:47 pm), so the target end reads
  // 9:52 pm. Auto at its exact Pace (14 s × 0.94 = 13,2 s), by hand on a stop and a sub-step, the Especial, «Avança
  // sol» off, a Check and a Break Auto shortened to 2:25.
  /** Auto on, the night 6 min late: «Auto ↑ 6%», the handle on the car at 13,2 s, the mark in its dent. */
  nightLate: (now) => ({ state: nightState(now, 81, 6, { paceFactor: 0.94, breakSec: 145 }) }),
  /** Auto on, 3 min early: «↓ 5%», the handle at 14,7 s. */
  nightEarly: (now) => ({ state: nightState(now, 81, -3, { paceFactor: 1.05, breakSec: 240 }) }),
  /** By hand on the walker (17 s), 2 min late: a white «Auto» with its gold «↑ 6%», the car ringed under the mark. */
  nightHand: (now) => ({ state: nightHandState(nightState(now, 81, 2, { paceFactor: 0.94, breakSec: 145 }), 17) }),
  /** By hand on the car (14 s): the ring under the handle, the mark just beside the dent. */
  nightHandCar: (now) => ({ state: nightHandState(nightState(now, 81, 7, { paceFactor: 0.94, breakSec: 145 }), 14) }),
  /** By hand on a sub-step (19 s): the handle between the turtle and the walker, showing the turtle. */
  nightHandSub: (now) => ({ state: nightHandState(nightState(now, 81, 3, { paceFactor: 0.94, breakSec: 145 }), 19) }),
  /** The Especial in Auto: the lock, the handle on the walker (its own 17 s), the mark in its dent. */
  nightEspecial: (now) => ({ state: nightEspecialState(now) }),
  /** The Especial by hand on the turtle (21 s): the walker ringed under the mark. */
  nightEspecialHand: (now) => ({ state: nightHandState(nightEspecialState(now), 21) }),
  /** «Avança sol» off: the switch on Següent's corner. */
  nightNoAdvance: (now) => {
    const s = nightState(now, 81, 6, { paceFactor: 0.94, breakSec: 145 });
    return { state: { ...s, game: { ...s.game, autoAdvance: false }, autoAtMs: null, comingSpin: null } };
  },
  /** A Check: «Destapa» in the big place, no switch. */
  nightCheck: (now) => ({
    state: pacedCheck(nightState(now, 81, 6, { paceFactor: 0.94, breakSec: 145 }), [{ ...CARD_57, atMs: now - 9000, revealed: 2, lastAtMs: now - 800 }], FIXTURE_LANDED),
  }),
  /** A Break Auto shortened to 2:25 (the night 5 min late): «Descans de 2:25: anem tard.» */
  nightBreak: (now) => {
    const s = nightState(now, 65, 5, { paceFactor: 0.9, breakSec: 145 });
    return {
      state: withFlow(s, {
        ...outOfPlay(s, 6, planned(7)),
        scene: 'interval',
        status: 'playing',
        autoAtMs: null,
        current: null,
        next: null,
        schedule: { ...s.schedule, roundEndMs: now + 18 * 60000 },
        interval: { sinceMs: now - 40000, nextRound: 7, guideEndMs: now + 105000, steered: { sec: 145, plannedSec: 180 } },
        intervalMusic: { set: 'breaks', track: { title: 'Last Christmas', artist: 'Wham!', index: 3, count: 24, cover: '/intervalcovers/breaks/last-christmas-wham.jpg', sinceMs: now - 25000, previous: true } },
      }),
    };
  },
  /** The night 12 min late with Auto at both limits (songs ×0.7, the next Break at a minute): the red chip. */
  nightOutOfReach: (now) => ({ state: nightState(now, 81, 12, { paceFactor: 0.7, breakSec: 60 }) }),
  // ---- The guide's «Horari» tab: 27 December's 12 rounds at different moments (fixtures/night.ts, its plan too) ----
  ...(Object.fromEntries((Object.keys(NIGHT_MOMENTS) as NightMomentName[]).map((name) => [name, (now: number) => ({ state: hoursState(now, name) })])) as Record<NightMomentName, (now: number) => DemoScript>),
  /** `hoursLate`, then 4 s in the forecast moves 2 minutes, and 8 s in the round is over and its Break begins. */
  hoursMoves: (now) => {
    const s = hoursState(now, 'hoursLate');
    const night = s.schedule.night!;
    const MIN = 60_000;
    const moved = { ...s, schedule: { ...s.schedule, roundEndMs: s.schedule.roundEndMs + 2 * MIN, gameEndMs: s.schedule.gameEndMs + 2 * MIN, gameDriftSec: s.schedule.gameDriftSec! + 120,
      night: { ...night, coming: night.coming!.map((r) => ({ ...r, startMs: r.startMs + 2 * MIN })) } } };
    const next = comingRound(nightPlan('hoursLate', now, SAMPLE_PLAN), s.round.number + 1);
    const toBreak = withFlow(moved, {
      ...outOfPlay(moved, s.round.number, next), scene: 'interval', autoAtMs: null, current: null, next: null,
      interval: { sinceMs: now + 8000, nextRound: s.round.number + 1, guideEndMs: now + 68_000 },
      schedule: { ...moved.schedule, played: moved.schedule.played!.map((r) => (r.endMs === null ? { ...r, endMs: now + 8000 } : r)) },
    });
    return { state: s, events: [{ afterMs: 4000, event: later(moved, 2, now + 4000) }, { afterMs: 8000, event: later(toBreak, 3, now + 8000) }] };
  },
  // The garland at each Heat level (ANIMATIONS.md "The garland's lights"): the engine's Heat, and a sample that has
  // already arrived, so the projector shows it at once.
  playCold: (now) => withHeat(baseState(now), 0.1, now),
  playWarm: (now) => withHeat(baseState(now), 0.4, now),
  playHot: (now) => withHeat(baseState(now), 0.65, now),
  playFire: (now) => withHeat(baseState(now), 0.92, now),
  spin: (now) => {
    const s = baseState(now);
    return {
      state: withFlow(s, {
        status: 'transition',
        autoAtMs: null,
        transition: { id: 'tr-25', recipe: 'R7', phase: 'late', to: 74, landAtMs: now + 6000 },
      }),
    };
  },
  /**
   * A Spin as it happens (29 Nov, F3; ANIMATIONS.md `spin`, `landing`): «Boig per tu» plays; 1.5 s in the Spin starts and
   * its title flies down into the played cards (the others slide on), with no title while it turns; at 8.5 s «Waka Waka»
   * lands and its title slams in, the row as it was. (Fixtures have no drum: the cover's flight from it shows on the
   * projector page.)
   */
  spinFlow: (now) => {
    const s = baseState(now);
    const startAt = now + 1500;
    const landAt = now + 8500;
    const position = FIXTURE_LANDED.length;
    const turning = withFlow(s, { status: 'transition', autoAtMs: null, transition: { id: 'tr-25', recipe: 'R7', phase: 'late', to: 74, landAtMs: landAt } });
    const scheduled: IncomingEvent = {
      v: PROTOCOL_VERSION, type: 'transition.scheduled', id: 'tr-25', reqId: null, from: 7, to: 74, position, phase: 'late', recipe: 'R7', recipeName: '',
      exit: null, shape: 'S1', spinStartAtMs: startAt, exitAtMs: startAt, landAtMs: landAt, durationMs: landAt - startAt, hookId: 'h1', bpm: null,
      drum: { removeId: 7, targetId: 74, minLaps: 1 }, spinSeed: 2026,
    };
    const landed = withFlow(s, {
      status: 'playing',
      transition: null,
      current: { ...song(74), hookId: 'h1', firstPlay: true, posSec: 0, endsAtMs: landAt + 60000 },
      next: song(5),
      queue: { position, length: 77 },
      landings: landings(now, [...FIXTURE_LANDED, 74], landAt),
    });
    return {
      state: s,
      events: [
        { afterMs: 1300, event: scheduled },
        { afterMs: 1300, event: later(turning, 2, now + 1300) },
        { afterMs: 8500, event: { v: PROTOCOL_VERSION, type: 'transition.landed', id: 'tr-25', songId: 74, position, atMs: landAt } },
        { afterMs: 8500, event: later(landed, 3, landAt) },
      ],
    };
  },
  /**
   * The beat through a Spin (the user, 4 Dec 2026: "keep them moving and smothly adjust the speed and timing when a
   * change happens"; ANIMATIONS.md `mark-bob`, `bulb-beat`): `spinFlow` with the engine's beat. «Boig per tu» at 120 bpm;
   * as its exit starts (1.3 s) the beat is «Waka Waka»'s, 96 bpm anchored on the landing (8.5 s), as the engine sends
   * it; at 14 s no song is heard (a Hold's music: no beat) and at 20 s the song is heard again, on a new downbeat. The
   * marks and the bulbs glide through each change, phase-locked on the landing, and pulse slowly with no beat.
   */
  beatSpin: (now) => {
    const flow = FIXTURES.spinFlow(now);
    const landAt = now + 8500;
    const a = { bpm: 120, beatsPerBar: 4, downbeatAtMs: now - 3000 };
    const b = { bpm: 96, beatsPerBar: 4, downbeatAtMs: landAt };
    const withBeat = (event: IncomingEvent, beat: ShowState['beat']): IncomingEvent => (event.type === 'state' ? { ...event, beat } : event);
    const events = (flow.events ?? []).map(({ afterMs, event }) => ({ afterMs, event: withBeat(event, b) }));
    const last = events.at(-1)?.event;
    const hold = last && last.type === 'state' ? last : null;
    return {
      state: { ...flow.state, beat: a },
      events: [
        ...events,
        ...(hold
          ? [
              { afterMs: 14_000, event: { ...hold, seq: 4, atMs: now + 14_000, beat: null } },
              { afterMs: 20_000, event: { ...hold, seq: 5, atMs: now + 20_000, beat: { ...b, downbeatAtMs: now + 20_000 - 300 } } },
            ]
          : []),
      ],
    };
  },
  /** Quina 3's first Spin, right after its Shuffle: nothing has landed yet, and the drum turns to its first song. */
  firstSpin: (now) => {
    const s = baseState(now);
    const first = FIXTURE_LANDED[0];
    return {
      state: withFlow(s, {
        status: 'transition',
        current: null,
        next: song(first),
        queue: { position: -1, length: 77 },
        landings: [],
        history: [],
        possibleWinners: { line: [], bingo: [] },
        autoAtMs: null,
        phase: 'early',
        heat: 0.05,
        round: { ...s.round, startedAtMs: now - 15_000 },
        transition: { id: 'tr-1', recipe: 'R1', phase: 'early', to: first, landAtMs: now + 6000 },
      }),
    };
  },
  /**
   * A console that has seen every landing of Quina 3 (a snapshot carries only the last 10): the first 10, then the round
   * as `play` has it, so Estat's chart counts the cards from them and «Han sonat» lists all 17.
   */
  estatChart: (now) => {
    const s = baseState(now);
    const early = FIXTURE_LANDED.slice(0, 10);
    const earlyAt = now - (FIXTURE_LANDED.length - early.length) * 14000;
    return {
      state: withFlow(s, { queue: { ...s.queue, position: early.length - 1 }, landings: landings(earlyAt, early, earlyAt), current: { ...s.current!, ...song(early[early.length - 1]) } }),
      events: [{ afterMs: 300, event: later(s, 2, now) }],
    };
  },
  /** The show page's audio clock stopped 4 s ago (D284): the consoles show the alert with the runbook's steps. */
  audioStalled: (now) => ({ state: { ...baseState(now), audioStalled: { sinceMs: now - 4000 } } }),
  hold: (now) => {
    const s = baseState(now);
    return { state: withFlow(s, { status: 'hold', autoAtMs: null, hold: { sinceMs: now - 12000, reason: 'hold', holdMusic: false } }) };
  },
  possibleWinners: (now) => {
    const s = baseState(now);
    return {
      state: withFlow(s, {
        possibleWinners: {
          line: [
            { cardId: 57, lines: [2], completedBy: 7 },
            { cardId: 204, lines: [1], completedBy: 7 },
          ],
          bingo: [],
        },
      }),
    };
  },
  // The presenter-paced Check (D107–D126), on Quina 3: #57 fails its third row at «Elefants»; #123's top row is complete
  // once «Tots Som Súpers» lands (lineState); #204 fails at its first song; #508 is a special card.
  /** #57's Check has just come on screen: nothing revealed; the first press reveals «All Night». */
  checkStarted: (now) => ({ state: pacedCheck(baseState(now), [{ ...CARD_57, atMs: now - 3000, revealed: 0, startAtMs: now - 1500 }], FIXTURE_LANDED) }),
  /** A full-card check, with two planned holds. */
  checkPlannedBingo: (now) => ({
    state: pacedCheck(baseState(now), [{ ...CARD_57, kind: 'bingo', suspenseIndices: [0, 7], atMs: now - 3000, revealed: 0, startAtMs: now - 1500 }], FIXTURE_LANDED),
  }),
  /** #57 halfway: «All Night» revealed, «Aserejé»'s snippet playing; #204 (not registered as sold) waits its turn. */
  check: (now) => ({
    state: pacedCheck(baseState(now), [{ ...CARD_57, atMs: now - 9000, revealed: 2, lastAtMs: now - 800 }, { ...CARD_204, atMs: now - 6000, warnings: ['notSold'] }], FIXTURE_LANDED),
  }),
  /** «Seguides» on: #57's songs reveal in a row, the third playing now. */
  checkAuto: (now) => ({ state: pacedCheck(baseState(now), [{ ...CARD_57, atMs: now - 12000, revealed: 3, lastAtMs: now - 600, auto: true }], FIXTURE_LANDED) }),
  /** #123 at its cue: its top row has all sounded, and the next press is «Celebrem!» (the fanfare and the Celebration). */
  checkValid: (now) => ({
    state: pacedCheck(lineState(now), [{ ...CARD_123, atMs: now - 20000, revealed: 4, lastAtMs: now - 3000 }], FIXTURE_LANDED_LINE),
  }),
  /** The same buildup precedes the last answer, right or wrong. */
  checkHeartbeat: (now) => ({
    state: pacedCheck(baseState(now), [{ ...CARD_57, atMs: now - 16000, revealed: 4, lastAtMs: now - 250, heartbeat: true }], FIXTURE_LANDED),
  }),
  checkHeartbeatPass: (now) => ({
    state: pacedCheck(lineState(now), [{ ...CARD_123, suspenseIndices: [3], atMs: now - 16000, revealed: 4, lastAtMs: now - 250, heartbeat: true }], FIXTURE_LANDED_LINE),
  }),
  /** #57 at its cue: «Elefants», the 4th, didn't sound, so the next press is «Fallada» (the fail moment). */
  checkFailed: (now) => ({ state: pacedCheck(baseState(now), [{ ...CARD_57, atMs: now - 16000, revealed: 4, lastAtMs: now - 2100 }], FIXTURE_LANDED) }),
  /** #57 under review («Revisió manual») after 3 reveals; «Elefants» is next. Whatever was playing goes on. */
  checkReview: (now) => ({
    state: pacedCheck(baseState(now), [{ ...CARD_57, atMs: now - 20000, revealed: 3, lastAtMs: now - 8000, reviewing: true }], FIXTURE_LANDED),
  }),
  /**
   * #57's review went on (`reviewEnd continue`) after #204's Check took the screen meanwhile (D121): #57 is back with its
   * 3 earlier reveals, minutes old, already marked (no snippet replays them); «Elefants» waits for a press.
   */
  checkResumed: (now) => ({
    state: pacedCheck(baseState(now), [{ ...CARD_57, atMs: now - 300_000, revealed: 3, lastAtMs: now - 240_000, startAtMs: now - 200 }, { ...CARD_204, atMs: now - 290_000, warnings: ['notSold'] }], FIXTURE_LANDED),
  }),
  /** Two cards claimed: #123 at its cue (it passes, but #204 waits: «Vàlid · següent», no fanfare). */
  checkTwo: (now) => ({
    state: pacedCheck(lineState(now), [{ ...CARD_123, atMs: now - 20000, revealed: 4, lastAtMs: now - 2500 }, { ...CARD_204, atMs: now - 18000, warnings: ['notSold'] }], FIXTURE_LANDED_LINE),
  }),
  /** Just after #123's cue: valid, with its plaque and no fanfare; #204's Check comes on screen in a moment. */
  checkCuePass: (now) => ({
    state: pacedCheck(lineState(now), [{ ...CARD_123, atMs: now - 22000, revealed: 4, lastAtMs: now - 4000, cue: 'pass' }, { ...CARD_204, atMs: now - 18000, warnings: ['notSold'] }], FIXTURE_LANDED_LINE),
  }),
  /** Just after #57's cue: it failed (the fail moment), and #204's Check comes on screen in a moment. */
  checkCueFail: (now) => ({
    state: pacedCheck(baseState(now), [{ ...CARD_57, atMs: now - 20000, revealed: 4, lastAtMs: now - 3500, cue: 'fail' }, { ...CARD_204, atMs: now - 9000, warnings: ['notSold'] }], FIXTURE_LANDED),
  }),
  /** The last card (#204) failed after #123 passed: one more press («Celebrem!») starts #123's Celebration. */
  checkCelebrateNext: (now) => ({
    state: pacedCheck(
      lineState(now),
      [{ ...CARD_123, atMs: now - 30000, revealed: 4, lastAtMs: now - 16000, cue: 'pass' }, { ...CARD_204, atMs: now - 28000, revealed: 1, lastAtMs: now - 2500, cue: 'fail', warnings: ['notSold'] }],
      FIXTURE_LANDED_LINE,
      { claimId: CARD_204.claimId, step: 2 },
    ),
  }),
  /** A special card claimed in a regular round: nothing to reveal, and the first press is the cue, «Fallada». */
  checkWrongType: (now) => ({ state: pacedCheck(baseState(now), [{ claimId: 'cl-8', cardId: 508, kind: 'line', atMs: now - 3000, revealed: 0, warnings: ['notSold'] }], FIXTURE_LANDED) }),
  celebration: (now) => {
    const s = baseState(now);
    return {
      state: withFlow(s, {
        scene: 'celebration',
        status: 'playing',
        autoAtMs: null,
        round: { ...s.round, lineConfirmed: true },
        celebration: { kind: 'line', round: 3, cardIds: [123], winningSongId: 69, sinceMs: now - 1500, music: 'winningSong', parlem: false },
        winners: [...s.winners, { round: 3, kind: 'line', cardId: 123, claimId: 'cl-7', winningSongId: 69, position: s.queue.position, atMs: now - 1500, name: null, notes: null }],
      }),
    };
  },
  /** A Line's Celebration with the Heat very hot: the garland's `win` with flames. */
  celebrationFire: (now) => {
    const script = FIXTURES.celebration(now);
    return withHeat(script.state as FullState, 0.92, now);
  },
  celebrationBingo: (now) => {
    const s = baseState(now);
    return {
      state: withFlow(s, {
        scene: 'celebration',
        status: 'playing',
        autoAtMs: null,
        // Won (F73): the round is still in play through its Celebration, with no song of it to come.
        round: { ...s.round, lineConfirmed: true, ended: true },
        future: null,
        celebration: { kind: 'bingo', round: 3, cardIds: [57, 301], winningSongId: 7, sinceMs: now - 1500, music: 'victory', parlem: false },
        winners: [...s.winners, ...[57, 301].map((cardId) => ({
          round: 3, kind: 'bingo' as const, cardId, claimId: 'bingo-' + cardId, winningSongId: 7,
          position: s.queue.position, atMs: now - 1500, name: null, notes: null,
        }))],
      }),
    };
  },
  /**
   * A Line's Celebration that ends 4 s in: the round comes back (the projector's `celebrate-end`, F9: the drum slides
   * down into its band, the last-3 row up into its place).
   */
  celebrationEnd: (now) => {
    const celebrating = FIXTURES.celebration(now).state as FullState;
    const back = withFlow(celebrating, { scene: 'play', celebration: null, status: 'playing' });
    return { state: celebrating, events: [{ afterMs: 4000, event: later(back, 2, now + 4000) }] };
  },
  /**
   * In play; 2.5 s in, #57 is claimed and its Check comes on screen: the round leaves as it comes back after a Line,
   * backwards (the projector's `round-leave`, F65: the drum slides up out of its band, the last-3 row down off the screen).
   * 6 s in the Line is celebrated, and 10 s in the round comes back (`celebrate-end`: the drum down, the row up).
   */
  checkFromPlay: (now) => {
    const checking = FIXTURES.checkStarted(now + 2500).state as FullState;
    const celebrating = FIXTURES.celebration(now + 6000).state as FullState;
    const back = withFlow(celebrating, { scene: 'play', celebration: null, status: 'playing' });
    return {
      state: baseState(now),
      events: [
        { afterMs: 2500, event: later(checking, 2, now + 2500) },
        { afterMs: 6000, event: later(celebrating, 3, now + 6000) },
        { afterMs: 10_000, event: later(back, 4, now + 10_000) },
      ],
    };
  },
  /**
   * The last card's fail (#57, just after its cue): 1.5 s in the engine is back in the round, in the `checkFailed` Hold
   * that keeps the Check on the projector; 5 s in «Següent» ends the Hold and the round comes back from its edges as
   * after a Line (`celebrate-end`, U258: the drum slides down into its band, the last-3 row up into its place).
   */
  checkFailedEnd: (now) => {
    const failed = pacedCheck(baseState(now), [{ ...CARD_57, atMs: now - 20000, revealed: 4, lastAtMs: now - 3500, cue: 'fail' }], FIXTURE_LANDED);
    const held = withFlow(failed, {
      scene: 'play',
      status: 'playing',
      check: null,
      hold: { sinceMs: now + 1500, reason: 'checkFailed', holdMusic: true, ducked: true },
      claims: failed.claims.map((c) => ({ ...c, status: 'invalid' as const })),
    });
    const back = withFlow(held, { hold: null });
    return { state: failed, events: [{ afterMs: 1500, event: later(held, 2, now + 1500) }, { afterMs: 5000, event: later(back, 3, now + 5000) }] };
  },
  /** A Quina's Celebration that ends 4 s in: the Break comes in from its edges (`celebrate-end`, F9). */
  celebrationBingoEnd: (now) => {
    const celebrating = FIXTURES.celebrationBingo(now).state as FullState;
    const breakState = FIXTURES.interval(now + 4000).state as FullState;
    const toBreak = withFlow(celebrating, { ...outOfPlay(celebrating, 3, planned(4)), scene: 'interval', celebration: null, current: null, next: null, interval: { ...breakState.interval!, sinceMs: now + 4000 }, intervalMusic: breakState.intervalMusic });
    return { state: celebrating, events: [{ afterMs: 4000, event: later(toBreak, 2, now + 4000) }] };
  },
  /** The night's last Quina's Celebration: «Acabar la nit» in Següent's place (D364), «Tempesta» in the top row (D642). */
  celebrationLast: (now) => ({ state: withFlow(FIXTURES.celebrationBingo(now).state as FullState, { lastRound: true }) }),
  /** The night's last Quina's Celebration, ended 4 s in with «Acabar la nit» (D364): the end comes in (`celebrate-end`). */
  celebrationLastEnd: (now) => {
    const celebrating = FIXTURES.celebrationLast(now).state as FullState;
    const end = withFlow(celebrating, { ...outOfPlay(celebrating, 3, null), scene: 'after', status: 'idle', celebration: null, current: null, next: null });
    return { state: celebrating, events: [{ afterMs: 4000, event: later(end, 2, now + 4000) }] };
  },
  interval: (now) => {
    const s = baseState(now);
    return {
      state: withFlow(s, {
        ...outOfPlay(s, 3, planned(4)),
        scene: 'interval',
        status: 'playing',
        autoAtMs: null,
        current: null,
        next: null,
        interval: { sinceMs: now - 40000, nextRound: 4, guideEndMs: now + 140000 },
        intervalMusic: { set: 'breaks', track: { title: 'Last Christmas', artist: 'Wham!', index: 3, count: 24, cover: '/intervalcovers/breaks/last-christmas-wham.jpg', sinceMs: now - 25000, previous: true } },
      }),
    };
  },
  /** The Break's first track (5 Dec 2026): nothing played before it in this Break, so «Ara sona»'s ⏮ is disabled. */
  intervalFirst: (now) => {
    const s = FIXTURES.interval(now).state as FullState;
    return { state: { ...s, intervalMusic: { set: 'breaks', track: { title: 'All I Want for Christmas Is You', artist: 'Mariah Carey', index: 1, count: 24, cover: '/intervalcovers/breaks/all-i-want-for-christmas-is-you-mariah-carey.jpg', sinceMs: now - 8000, previous: false } } } };
  },
  /** A Break's track with long names (R9): each one line, cut with an ellipsis, never pushing the picker or ⏮ ⏭. */
  intervalLong: (now) => {
    const s = FIXTURES.interval(now).state as FullState;
    const title = 'All I Want for Christmas Is You (Extended Holiday Mix, Live at Madison Square Garden)';
    const artist = 'Mariah Carey, Michael Bublé, Ariana Grande & the London Symphony Orchestra';
    return { state: { ...s, intervalMusic: { set: 'breaks', track: { title, artist, index: 7, count: 24, cover: null, sinceMs: now - 30000, previous: true } } } };
  },
  /**
   * The Break's last seconds (F31): its guide end 5 s away, so the ring reads «1», then «Ara» once it's reached; 10 s in
   * the presenters move the end 4 minutes later, and the minutes come back.
   */
  intervalEnd: (now) => {
    const s = FIXTURES.interval(now).state as FullState;
    const ending = withFlow(s, { interval: { ...s.interval!, sinceMs: now - 175_000, guideEndMs: now + 5000 } });
    const moved = withFlow(ending, { interval: { ...ending.interval!, guideEndMs: now + 10_000 + 4 * 60_000 } });
    return { state: ending, events: [{ afterMs: 10_000, event: later(moved, 2, now + 10_000) }] };
  },
  after: (now) => {
    const s = baseState(now);
    // The night ended after Quina 3, early: no round comes after the night, though the sample plan has a round 4 (an
    // `endGame` by mistake is undone by its intro, still allowed here).
    return { state: withFlow(s, { ...outOfPlay(s, 3, null), scene: 'after', status: 'idle', autoAtMs: null, current: null, next: null }) };
  },
  checkStartedPaused: (now) => ({ state: withFlow(FIXTURES.checkStarted(now).state as FullState, { pause: { sinceMs: now - 85000, overlay: true } }) }),
  checkReviewPaused: (now) => ({ state: withFlow(FIXTURES.checkReview(now).state as FullState, { pause: { sinceMs: now - 85000, overlay: true } }) }),
  beforePaused: (now) => ({ state: withFlow(FIXTURES.before(now).state as FullState, { pause: { sinceMs: now - 85000, overlay: true } }) }),
  intervalPaused: (now) => ({ state: withFlow(FIXTURES.interval(now).state as FullState, { pause: { sinceMs: now - 85000, overlay: true } }) }),
  celebrationPaused: (now) => ({ state: withFlow(FIXTURES.celebration(now).state as FullState, { pause: { sinceMs: now - 85000, overlay: true } }) }),
  afterPaused: (now) => ({ state: withFlow(FIXTURES.after(now).state as FullState, { pause: { sinceMs: now - 85000, overlay: true } }) }),
  pause: (now) => {
    const s = baseState(now);
    return { state: withFlow({ ...s, intervalMusic: FIXTURES.intervalPausa(now).state.intervalMusic, musicStopped: false }, { status: 'hold', autoAtMs: null, pause: { sinceMs: now - 30000, overlay: true, music: 'pausa' }, hold: { sinceMs: now - 30000, reason: 'music', holdMusic: true } }) };
  },
  suspense: (now) => {
    const s = baseState(now);
    return { state: withFlow(s, { status: 'transition', autoAtMs: null, suspense: { id: 'tr-25', sinceMs: now - 8000, autoReleaseAtMs: now + 22000 } }) };
  },
  /** Aguanta (B held): the song plays on at full volume, nothing lands, and Següent waits (D133). */
  stay: (now) => {
    const s = baseState(now);
    return { state: withFlow(s, { status: 'hold', autoAtMs: null, hold: { sinceMs: now - 6000, reason: 'hold', holdMusic: false, ducked: false } }) };
  },
  /** Aguanta held on another console (D234's lock mirror): «Mòbil admin» has held it for 2 s, toward Suspens, so this
   *  console shows it locked («la manté Mòbil admin»). */
  stayHeldElsewhere: (now) => {
    const s = FIXTURES.stay(now).state as FullState;
    return { state: { ...s, twoLevelHeld: { button: 'stay', clientId: 'Mobil_admin-x1y2', label: 'Mobil_admin-x1y2', sinceMs: now - 2000 } } };
  },
  /** Parlem held on another console (the «Tauleta»), toward Pausa, while Parlem is on: its chime switch is locked with it. */
  holdHeldElsewhere: (now) => {
    const s = FIXTURES.hold(now).state as FullState;
    return { state: { ...s, twoLevelHeld: { button: 'hold', clientId: 'Tauleta-7k2m', label: 'Tauleta-7k2m', sinceMs: now - 600 } } };
  },
  /** In play with Parlem's chime switch turned on by hand (5 Dec 2026; off by default in a round): Parlem's button is
   *  «Anunci», the bell and the word. */
  playAnnounce: (now) => ({ state: withFlow(baseState(now), { announce: true }) }),
  /** In play with the switch on, Parlem tapped 1.5 s ago: Parlem is on and the chime rings, 6 s long (the user's):
   *  «Anunci» pressed, its bell swinging. */
  announce: (now) => {
    const s = FIXTURES.hold(now).state as FullState;
    return { state: { ...s, announce: true, hold: { sinceMs: now - 1500, reason: 'hold', holdMusic: false, ducked: true }, chime: { sinceMs: now - 1250, durationMs: 6000 } } };
  },
  /** At the doors with the switch turned off by hand (on by default outside a round): Parlem's button is «Parlem». */
  beforeParlem: (now) => ({ state: withFlow(FIXTURES.beforeMusic(now).state as FullState, { announce: false }) }),
  /** At the doors with their music, Parlem tapped 1 s ago with the switch on (its default there): the doors' Parlem on
   *  (`sceneParlem`) and the chime ringing. */
  beforeAnnounce: (now) => {
    const s = FIXTURES.beforeMusic(now).state as FullState;
    return { state: { ...s, sceneParlem: true, chime: { sinceMs: now - 750, durationMs: 6000 } } };
  },
  /** In play, Parlem off; 1.5 s in the chime switch turns on (as if pressed: the demo sends nothing back) and Parlem's
   *  button rolls into «Anunci»; 2.5 s later it turns off and rolls back. The recording of a toggle. */
  announceToggle: (now) => {
    const s = baseState(now);
    return { state: s, events: [{ afterMs: 1500, event: { ...withFlow(s, { announce: true }), seq: 2 } }, { afterMs: 4000, event: { ...s, seq: 3 } }] };
  },
  /** At the doors with their music (the switch on, its default there); 2 s in, Parlem's tap: the doors' Parlem comes on
   *  and the chime rings for its 6 s, then Parlem stays on. The recording of a tap. */
  announceTap: (now) => {
    const s = FIXTURES.beforeMusic(now).state as FullState;
    const ringing = withFlow(s, { sceneParlem: true, chime: { sinceMs: now + 2250, durationMs: 6000 } });
    const rung = withFlow(s, { sceneParlem: true, chime: null });
    return { state: s, events: [{ afterMs: 2000, event: { ...ringing, seq: 2 } }, { afterMs: 8250, event: { ...rung, seq: 3 } }] };
  },
  /** In play; 1.5 s in, Pausa starts (A's badge glides to «Acaba la pausa», D128), and 4 s later it ends. */
  pauseStart: (now) => {
    const s = baseState(now);
    const paused = withFlow(s, { status: 'hold', autoAtMs: null, pause: { sinceMs: now + 1500, overlay: true }, hold: { sinceMs: now + 1500, reason: 'pause', holdMusic: true, ducked: true } });
    const back = withFlow(s, { status: 'hold', autoAtMs: null, hold: { sinceMs: now + 5500, reason: 'pause', holdMusic: false, ducked: true } });
    return { state: s, events: [{ afterMs: 1500, event: { ...paused, seq: 2 } }, { afterMs: 5500, event: { ...back, seq: 3 } }] };
  },
  /** Hold the handover long enough to inspect what presenters see between track reports. */
  intervalLoading: (now) => {
    const state = FIXTURES.interval(now).state as FullState;
    const loading = withFlow(state, { intervalMusic: { set: 'pausa', track: null } });
    const ready = FIXTURES.intervalPausa(now).state as FullState;
    return { state, events: [
      { afterMs: 1000, event: later(loading, 2, now + 1000) },
      { afterMs: 2000, event: later(ready, 3, now + 2000) },
    ] };
  },
  intervalSilent: (now) => {
    const s = FIXTURES.interval(now).state as FullState;
    return { state: { ...s, musicStopped: true, intervalMusic: null } };
  },
  /** Background music during a Break, with no show Pause. */
  intervalPausa: (now) => {
    const s = FIXTURES.interval(now).state as FullState;
    return { state: { ...s, intervalMusic: { set: 'pausa', track: { title: 'Snowman', artist: 'Sia', index: 2, count: 18, cover: null, sinceMs: now - 12000, previous: true } } } };
  },
  /** At the doors, the PA's sound test playing «Cançons amb Parlem» (D229), with the drum's ticks off (D237: «Sons
   *  automàtics»). */
  soundTest: (now) => {
    const s = FIXTURES.before(now).state as FullState;
    return { state: { ...s, soundTest: { kind: 'songsParlem', sinceMs: now - 4000 }, game: { ...s.game, autoSounds: { ...AUTO_SOUNDS_DEFAULT, drumTicks: false } } } };
  },
  /** The sound test on the drum's ticks, which are off in «Sons automàtics»: the test plays them anyway, and the step
   *  says «apagat a Sons automàtics». */
  soundTestOff: (now) => {
    const s = FIXTURES.soundTest(now).state as FullState;
    return { state: { ...s, soundTest: { kind: 'ticks', sinceMs: now - 3000 } } };
  },
  /** A break with «Llançament» playing over the break music (D138), 42 s in: started at its hook 42 s ago. */
  intervalThrow: (now) => {
    const s = FIXTURES.interval(now).state as FullState;
    const track = FIXTURE_THROW_SONGS.throw;
    return { state: { ...s, throwSong: { ...track, song: 'throw', playing: true, sinceMs: now - 42000, posSec: track.startSec } } };
  },
  /** A break with «Llançament» stopped by a tap at 1:05 from its hook: the next tap resumes it; the break music is back up. */
  intervalThrowStopped: (now) => {
    const s = FIXTURES.interval(now).state as FullState;
    const track = FIXTURE_THROW_SONGS.throw;
    return { state: { ...s, throwSong: { ...track, song: 'throw', playing: false, sinceMs: now - 5000, posSec: track.startSec + 65 } } };
  },
  /** The night's last round in play (Quina 8 of 8): «Tempesta» joins the top row (D155). */
  lastRound: (now) => {
    const s = baseState(now);
    return { state: withFlow(s, { lastRound: true, phase: 'final', round: { ...s.round, number: 8 } }) };
  },
  /** The last round's Check: «Tempesta» between «Enrere» and «Revisió manual». */
  checkLastRound: (now) => {
    const s = FIXTURES.check(now).state as FullState;
    return { state: { ...s, lastRound: true, round: { ...s.round, number: 8 } } };
  },
  /** The end screen with the end music: «Tempesta» alone in the big place, no «Enrere» or «Comprovar» (D194, D199). */
  afterMusic: (now) => {
    const s = FIXTURES.after(now).state as FullState;
    return { state: { ...s, musicStopped: false, intervalMusic: { set: 'end', track: { title: 'Feliz Navidad', artist: 'José Feliciano', index: 1, count: 50, cover: '/intervalcovers/breaks/feliz-navidad-jose-feliciano.jpg', sinceMs: now - 20000, previous: false } } } };
  },
  /** The end screen with «Tempesta» playing from its drop (D151, D153). */
  afterStorm: (now) => {
    const s = FIXTURES.afterMusic(now).state as FullState;
    const track = FIXTURE_THROW_SONGS.storm;
    return { state: { ...s, throwSong: { ...track, song: 'storm', playing: true, sinceMs: now - 20000, posSec: track.startSec } } };
  },
  /** The end screen with the storm carried on from the last round's Celebration (D644), 40 s in: no end music until it
   *  ends or is stopped. */
  afterStormCarried: (now) => {
    const s = FIXTURES.after(now).state as FullState;
    const track = FIXTURE_THROW_SONGS.storm;
    return { state: { ...s, intervalMusic: null, throwSong: { ...track, song: 'storm', playing: true, sinceMs: now - 40000, posSec: track.startSec } } };
  },
  /** Some volume sliders moved at the sound check (D139, D157): the menu shows them against their defaults. */
  volumes: (now) => {
    const s = baseState(now);
    return { state: withFlow(s, { game: { ...s.game, volumes: { master: 92, songs: 100, songsParlem: 38, djFx: 110, padFx: 100, ticks: 70, check: 100, holdMusic: 100, win: 125, fail: 100, finalLap: 100, intros: 85, breaks: 100, pausa: 60, throws: VOLUME_DEFAULTS.throws, doors: 100, end: 100 } } }) };
  },
  ...DESGRACIAT_FIXTURES,
  ...FINALE_FIXTURES,
};

export const FIXTURE_NAMES = Object.keys(FIXTURES);

/** A round in play (the plan's 6th, Quina 5) with the night's Schedule (protocol events.ts NightSchedule): the target
 *  `targetInMin` away, the forecast `driftMin` later, Auto's steer. */
function nightState(now: number, targetInMin: number, driftMin: number, steer: { paceFactor: number; breakSec: number | null }): FullState {
  const s = baseState(now);
  const targetEndMs = now + targetInMin * 60000;
  const steeredEndMs = targetEndMs + driftMin * 60000;
  return {
    ...s,
    round: { ...s.round, number: 6 },
    pace: { sec: 14, firstPlaySec: 18, defaultSec: 14, auto: true, nudge: steer.paceFactor, slotSec: 14 * steer.paceFactor, spinSec: 7 },
    schedule: {
      roundEndMs: now + 13 * 60000,
      gameEndMs: steeredEndMs,
      roundDriftSec: 120,
      gameDriftSec: driftMin * 60,
      night: { targetEndMs, steeredEndMs, steer, wouldSteer: null, public: { rounds: [], endMs: steeredEndMs } },
    },
  };
}

/** The same with a Pace picked by hand: Auto's steer becomes what it would do (`wouldSteer`). */
function nightHandState(s: FullState, sec: number): FullState {
  const night = s.schedule.night!;
  return {
    ...s,
    game: { ...s.game, pace: sec, paceLocked: true },
    pace: { ...s.pace, sec, firstPlaySec: Math.round(((sec * 18) / 14) * 100) / 100, auto: false, nudge: 1, slotSec: sec },
    schedule: { ...s.schedule, night: { ...night, steer: null, wouldSteer: night.steer } },
  };
}

/** A moment of 27 December (fixtures/night.ts): at the doors, in a round, in a Break, or after the night. */
function hoursState(now: number, name: NightMomentName): FullState {
  const s = baseState(now);
  const { current, next } = nightRounds(name, now, nightPlan(name, now, SAMPLE_PLAN));
  const schedule = nightSchedule(name, now);
  const { steer, wouldSteer } = schedule.night ?? {};
  const auto = !wouldSteer;
  const pace = { ...s.pace, sec: auto ? 14 : 17, defaultSec: 14, auto, nudge: steer?.paceFactor ?? 1 };
  const night = { ...s, game: { ...s.game, paceLocked: !auto }, pace, schedule, winners: [] };
  if (!current) {
    const doors = FIXTURES.before(now).state as FullState;
    return { ...doors, ...outOfPlay(doors, null, next), schedule, pace };
  }
  const { startedAtMs, ...round } = current;
  const inPlay = { ...night, round: { ...s.round, ...round, startedAtMs } };
  if (schedule.played?.at(-1)?.endMs == null) return { ...inPlay, cards: { ...s.cards, validCount: VALID_IN_PLAY[round.cardType] ?? 0 } };
  if (!next) return withFlow(inPlay, { ...outOfPlay(inPlay, round.number, null), scene: 'after', status: 'idle', autoAtMs: null, current: null, next: null });
  const sinceMs = schedule.played.at(-1)!.endMs!;
  return withFlow(inPlay, {
    ...outOfPlay(inPlay, round.number, next),
    scene: 'interval',
    autoAtMs: null,
    current: null,
    next: null,
    interval: { sinceMs, nextRound: round.number + 1, guideEndMs: sinceMs + (round.kind === 'desgraciat' ? 10 * 60_000 : 1000 * (steer?.breakSec ?? 120)) },
    intervalMusic: { set: 'breaks', track: { title: 'Last Christmas', artist: 'Wham!', index: 3, count: 24, cover: '/intervalcovers/breaks/last-christmas-wham.jpg', sinceMs: now - 25000, previous: true } },
  });
}

/** The Especial (Quina Especial, its own 17 s in Auto), the night 4 min late. */
function nightEspecialState(now: number): FullState {
  const s = nightState(now, 44, 4, { paceFactor: 0.9, breakSec: null });
  return {
    ...s,
    round: { ...s.round, number: 7, kind: 'special', cardType: 'especial' },
    cards: { ...s.cards, validCount: 41 },
    pace: { sec: 17, firstPlaySec: 21.86, defaultSec: 17, auto: true, nudge: 1, slotSec: 17, spinSec: 7 },
    heat: 0.45,
    phase: 'mid',
  };
}
