// The 2026 night on the harness: this year's repertoire (its two pools and their analysis), its printed cards, sides and
// card types, and the edition's own plan. For the whole nights whose length matters (tests/night.test.ts) and the
// Schedule's calibration (tools/calibrate-schedule.ts): the other tests keep the 77 test songs, all in one pool.
// The songs and cards are gitignored, so without them its tests are skipped (test2026).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import nodeTest from 'node:test';
import { checkGamePlan, type CardTypeSides, type GamePlan, type SchedulePlan } from '@quina/protocol';
import { indexPools, playableSongs, type Analysis } from '../../engine/src/analysis.ts';
import type { PrintedCard } from '../../engine/src/game/cards.ts';
import { planTransition } from '../../engine/src/plan/planner.ts';
import type { Lines } from '../../engine/src/plan/lines.ts';
import { REPO, loadRepertoire } from '../../relay/repertoire.ts';
import { withAcceptedHooks } from './accepted-hooks.ts';
import { setup, type SetupOptions } from './harness.ts';

const repertoire = loadRepertoire('2026');
const indexFile = path.join(repertoire.dataDir, 'analysis', 'index.json');
export const HAS_2026 = fs.existsSync(indexFile) && repertoire.cardsJson !== null && fs.existsSync(repertoire.cardsJson);

/** node:test's `test` for a test on this year's repertoire: skipped, with the reason, without its prepared data. */
export const test2026 = ((name: string, body: () => void) =>
  HAS_2026 ? nodeTest(name, body) : nodeTest(name, { skip: "no prepared 2026 repertoire (data/out/repertoires/2026): run npm run prep" }, () => {}));

/** About the cards 2025 sold (190 normal, 151 especial). */
export const CARDS_2026 = '1-200, 500-649';

function load() {
  const read = <T>(file: string): T => JSON.parse(fs.readFileSync(file, 'utf8'));
  const index = playableSongs(read(indexFile));
  const lines = read<Record<string, Lines>>(path.join(REPO, 'data/repertoires/2026/lines.json'));
  const cardsJson = repertoire.cardsJson!;
  return {
    songs: index.map((s) => ({ id: s.id, title: s.title, artist: s.artist, pools: indexPools(s), hooks: s.hooks, durationSec: s.durationSec, audibleEndSec: s.audibleEndSec })),
    analyses: new Map(index.map((s) => [s.id, read<Analysis>(path.join(repertoire.dataDir, 'analysis', `${s.id}.json`))])),
    lines: new Map(Object.entries(lines).map(([id, l]) => [Number(id), l])),
    cards: read<PrintedCard[]>(cardsJson),
    cardTypes: read<CardTypeSides[]>(path.join(path.dirname(cardsJson), 'card-types.json')),
  };
}
let loaded: ReturnType<typeof load> | null = null;

let accepted: Pick<ReturnType<typeof load>, 'songs' | 'analyses'> | null = null;
/** The same with every song on all its drafted hooks (accepted-hooks.ts). */
function withAll(data: ReturnType<typeof load>): ReturnType<typeof load> {
  if (!accepted) {
    const songs = new Map([...data.analyses].map(([id, a]) => [id, withAcceptedHooks(a)]));
    accepted = {
      analyses: new Map([...songs].map(([id, s]) => [id, s.analysis])),
      songs: data.songs.map((s) => ({ ...s, hooks: songs.get(s.id)!.hooks })),
    };
  }
  return { ...data, ...accepted };
}

/** The harness's `setup` on this year's songs, cards and card types, from the doors. `allHooks`: with every hook accepted,
 * whatever the prepared data has. */
export function setup2026({ env = {}, allHooks = false, ...options }: SetupOptions & { allHooks?: boolean } = {}) {
  const prepared = (loaded ??= load());
  const data = allHooks ? withAll(prepared) : prepared;
  return setup({
    songs: data.songs, cards: data.cards, cardTypes: data.cardTypes, cardsInPlay: CARDS_2026, shuffled: false,
    env: {
      analysis: (id) => data.analyses.get(id) ?? null,
      plan: (request) => planTransition({ ...request, A: request.A && { ...request.A, lines: request.A.lines ?? data.lines.get(request.A.songId) ?? null } }),
      ...env,
    },
    ...options,
  });
}

/** The edition's plan (data/editions/2026.plan.json) from `startAtMs`, with other `schedule` values if given. */
export function plan2026(startAtMs: number | null, schedule: Partial<SchedulePlan> = {}): GamePlan {
  const json = JSON.parse(fs.readFileSync(path.join(REPO, 'data/editions/2026.plan.json'), 'utf8')) as GamePlan;
  const { doorsAtMs: _doors, ...times } = json.schedule;
  const checked = checkGamePlan({ ...json, schedule: { ...times, ...schedule, startAtMs } });
  assert.ok(checked.ok, checked.ok ? '' : checked.errors.join('; '));
  return checked.plan;
}
