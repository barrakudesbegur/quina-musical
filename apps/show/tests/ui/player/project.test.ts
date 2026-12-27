// The dev projection's STRICT WHITELIST: engine state full of private values goes in, and none of them may come
// out in the public state. Also: landings, Back, the Check verdict, winners without names, the Spin's timing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROTOCOL_VERSION, type IncomingEvent, type ShowState } from '@quina/protocol';
import { baseState, FIXTURE_LANDED, FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { SAMPLE_PLAN } from '../../../../../packages/ui/fixtures/plan.ts';
import { PublicProjector, type ProjectionContext } from '../../../../player/feed/project.ts';
import { ProjectedFeedCore } from '../../../../player/feed/projected-feed.ts';
import { followFeed } from '../../../../player/feed/public.ts';

const NOW = 1_700_000_000_000;

/** Private sentinels: none of these may appear anywhere in the output. */
const SECRET = {
  nextSong: 987_001,
  target: 987_002,
  possibleLine: 987_004,
  possibleBingo: 987_005,
  completeSince: 987_006,
  completedBy: 987_007,
  checkStepSong: 987_008,
  queueLength: 987_009,
  historySong: 987_011,
  journalSong: 987_012,
  roundEnd: 987_013,
  name: 'SECRET-WINNER-NAME',
  notes: 'SECRET-WINNER-NOTES',
  nextTitle: 'SECRET-NEXT-TITLE',
  inPlay: 'SECRET-CARDS-IN-PLAY',
  hook: 'SECRET-HOOK',
};
const SECRET_VALUES = new Set<unknown>(Object.values(SECRET));
/** The Spin's landing song: public from its start since D277 (U206), as PublicSpin.targetId only. */
const PUBLIC_TARGET = 33;
const FORBIDDEN_KEYS = ['next', 'to', 'drum', 'queue', 'possibleWinners', 'phase', 'warnings', 'completeSince', 'outcome', 'steps', 'revealed', 'markedCard', 'revealUntil', 'cueNext', 'total', 'name', 'notes', 'claims', 'history', 'game', 'cards', 'pace', 'hold', 'current'];

/** The play fixture with every private field filled with sentinels. */
function secretState(): ShowState {
  const s = baseState(NOW);
  const position = s.queue.position;
  const state = {
    ...s,
    next: { songId: SECRET.nextSong, title: SECRET.nextTitle, artist: 'x' },
    queue: { position, length: SECRET.queueLength },
    phase: 'final',
    status: 'transition',
    transition: { id: 'tr-secret', recipe: 'R7', phase: 'final', to: SECRET.target, landAtMs: NOW + 5000 },
    possibleWinners: {
      line: [{ cardId: SECRET.possibleLine, lines: [0], completedBy: SECRET.completedBy }],
      bingo: [{ cardId: SECRET.possibleBingo, lines: [0, 1, 2], completedBy: SECRET.completedBy }],
    },
    game: { ...s.game, nextRecipe: SECRET.hook },
    cards: { ...s.cards, inPlay: SECRET.inPlay },
    schedule: { ...s.schedule, roundEndMs: SECRET.roundEnd },
    history: [{ recipe: 'R7', family: 'cut', exit: null, songId: SECRET.historySong, hookId: SECRET.hook, phase: 'final' }],
    current: { ...s.current!, hookId: SECRET.hook },
    claims: [
      {
        claimId: 'cl-9',
        round: 3,
        cardId: 57,
        kind: 'line',
        atMs: NOW,
        position,
        status: 'checking',
        outcome: 'complete',
        completeSince: SECRET.completeSince,
        warnings: ['notSold'],
        markedCard: [{ songId: SECRET.checkStepSong, landed: true }],
        revealUntil: 3,
        cueNext: true,
      },
    ],
    check: {
      claimId: 'cl-9',
      cardId: 57,
      kind: 'line',
      outcome: 'complete',
      row: 2,
      otherRows: [],
      cardType: 'normal',
      startAtMs: NOW,
      total: 4,
      revealed: [{ songId: SECRET.checkStepSong, landed: true, atMs: NOW, durationMs: 2500 }],
      auto: true,
      cue: null,
      reviewing: false,
    },
    scene: 'check',
    winners: s.winners.map((w) => ({ ...w, name: SECRET.name, notes: SECRET.notes })),
  };
  return state as unknown as ShowState;
}

const ctx: ProjectionContext = {
  nowMs: NOW,
  edition: '26',
  gameId: 'g1',
  link: { online: true, sinceMs: NOW - 1000 },
  plan: null,
  notice: null,
  soundsDefault: true,
};

/** Every key and every primitive value anywhere in `value`. */
function walk(value: unknown, keys = new Set<string>(), values = new Set<unknown>()): { keys: Set<string>; values: Set<unknown> } {
  if (Array.isArray(value)) for (const v of value) walk(v, keys, values);
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      keys.add(k);
      walk(v, keys, values);
    }
  } else values.add(value);
  return { keys, values };
}

function projected(events: IncomingEvent[] = []) {
  const p = new PublicProjector();
  p.ingest(secretState(), NOW);
  for (const e of events) p.ingest(e, NOW);
  return p.project(ctx);
}

test('no private value or key ever comes out', () => {
  const scheduled = {
    v: PROTOCOL_VERSION,
    type: 'transition.scheduled',
    id: 'tr-secret',
    reqId: null,
    from: 7,
    to: SECRET.target,
    position: 17,
    phase: 'final',
    recipe: 'R7',
    recipeName: SECRET.hook,
    exit: null,
    shape: 'S1',
    spinStartAtMs: NOW - 2000,
    exitAtMs: NOW,
    landAtMs: NOW + 5000,
    durationMs: 7000,
    hookId: SECRET.hook,
    bpm: 120,
    drum: { removeId: SECRET.historySong, targetId: PUBLIC_TARGET, minLaps: 3 },
  } as unknown as IncomingEvent;
  const journal = { v: PROTOCOL_VERSION, type: 'journal.entry', entry: { kind: 'round.started', queue: [SECRET.journalSong] } } as unknown as IncomingEvent;
  const out = projected([scheduled, journal]);
  const { keys, values } = walk(out);
  for (const v of SECRET_VALUES) assert.ok(!values.has(v), `leaked ${String(v)}`);
  for (const k of FORBIDDEN_KEYS) assert.ok(!keys.has(k), `leaked key "${k}"`);
  assert.ok(!values.has('notSold') && !values.has('complete') && !values.has('final'), 'no warning, engine outcome or Phase');
  assert.ok(!JSON.stringify(out).includes('SECRET'));
  // The landing song is public since D277 (U206), only as the Spin's targetId.
  assert.equal(out.spin?.targetId, PUBLIC_TARGET);
  assert.deepEqual(Object.keys(out.spin ?? {}).sort(), ['landAtMs', 'startAtMs', 'targetId']);
});

test('the public state has exactly the contract keys', () => {
  const out = projected();
  assert.deepEqual(Object.keys(out).sort(), [
    'announceWins', 'beat', 'check', 'edition', 'gameEndMs', 'gameId', 'heat', 'interval', 'intro', 'link', 'notice', 'pause', 'phoneMotion', 'plan', 'rounds', 'scene', 'shuffle', 'soundsDefault', 'spin', 'winners',
  ].sort());
  for (const r of out.rounds) {
    assert.deepEqual(Object.keys(r).sort(), ['cardType', 'ended', 'kind', 'landings', 'lineConfirmed', 'number', 'side', 'startedAtMs']);
    for (const l of r.landings) assert.deepEqual(Object.keys(l).sort(), ['atMs', 'position', 'songId']);
  }
  for (const w of out.winners) assert.deepEqual(Object.keys(w).sort(), ['cardIds', 'kind', 'round']);
  assert.deepEqual(Object.keys(out.check ?? {}).sort(), ['cardId', 'kind', 'result', 'round']);
  assert.deepEqual(Object.keys(out.spin ?? {}).sort(), ['landAtMs', 'startAtMs']);
});

test("the beat (mark-bob): the engine's three numbers, built one by one; null when it sends none or a bad one", () => {
  assert.equal(projected().beat, null, 'an engine with no beat');
  const withBeat = (beat: unknown) => {
    const p = new PublicProjector();
    p.ingest({ ...secretState(), beat } as unknown as IncomingEvent, NOW);
    return p.project(ctx).beat;
  };
  assert.deepEqual(withBeat({ bpm: 171.2, beatsPerBar: 4, downbeatAtMs: NOW - 300, hookId: 'SECRET', songId: 9 }), { bpm: 171.2, beatsPerBar: 4, downbeatAtMs: NOW - 300 });
  assert.equal(withBeat(null), null);
  assert.equal(withBeat({ bpm: 0, beatsPerBar: 4, downbeatAtMs: NOW }), null);
  assert.equal(withBeat({ bpm: 120, beatsPerBar: 2.5, downbeatAtMs: NOW }), null);
  assert.equal(withBeat({ bpm: 120, beatsPerBar: 4 }), null);
});

test('the relay projects the room motion limit and defaults to free choice', () => {
  const projector = new PublicProjector();
  const s = secretState();
  assert.equal(projected().phoneMotion, 'free');
  projector.ingest({ ...s, game: { ...s.game, phoneMotion: 'few' } }, NOW);
  assert.equal(projector.project(ctx).phoneMotion, 'few');
});

test('the presenters’ announceWins (D289) reaches the phones; absent in the engine means on', () => {
  assert.equal(projected().announceWins, true);
  const off = new PublicProjector();
  const s = secretState();
  off.ingest({ ...s, game: { ...s.game, announceWins: false } }, NOW);
  assert.equal(off.project(ctx).announceWins, false);
});

test('the Spin carries only its timing; the exact start comes from the Spin event', () => {
  const out = projected();
  assert.deepEqual(out.spin, { startAtMs: NOW, landAtMs: NOW + 5000 });
  const withEvent = projected([{ v: PROTOCOL_VERSION, type: 'suspense.started', id: 'tr-secret', reqId: null, from: 7, to: SECRET.target, position: 17, phase: 'final', spinStartAtMs: NOW - 3000, exitAtMs: NOW, autoReleaseAtMs: NOW + 9000, drum: { removeId: null, targetId: PUBLIC_TARGET } } as unknown as IncomingEvent]);
  assert.equal(withEvent.spin?.startAtMs, NOW - 3000);
});

test("the drum's public seeds (D237), as the cloud projects them: a Spin's spinSeed from its scheduling, a round's drumSeed", () => {
  const scheduled = (spinSeed: number | undefined) => ({
    v: PROTOCOL_VERSION, type: 'transition.scheduled', id: 'tr-secret', reqId: null, from: 7, to: SECRET.target, position: 17, phase: 'final',
    recipe: 'R7', recipeName: 'x', exit: null, shape: 'S1', spinStartAtMs: NOW - 2000, exitAtMs: NOW, landAtMs: NOW + 5000, durationMs: 7000,
    hookId: 'h', bpm: 120, drum: { removeId: null, targetId: PUBLIC_TARGET, minLaps: 1 }, ...(spinSeed !== undefined ? { spinSeed } : {}),
  }) as unknown as IncomingEvent;
  assert.deepEqual(projected([scheduled(4_294_967_295)]).spin, { startAtMs: NOW - 2000, landAtMs: NOW + 5000, spinSeed: 4_294_967_295, targetId: PUBLIC_TARGET });
  assert.deepEqual(projected([scheduled(0)]).spin?.spinSeed, 0);
  assert.ok(!('spinSeed' in (projected([scheduled(undefined)]).spin ?? {})), 'an older engine: none');
  // The Spin's fake-out (F61), as the cloud's: only when it fakes out, never the Phase it was drawn by.
  const faking = (fakeOut: unknown) => ({ ...(scheduled(5) as object), fakeOut }) as unknown as IncomingEvent;
  assert.deepEqual(projected([faking(1)]).spin, { startAtMs: NOW - 2000, landAtMs: NOW + 5000, spinSeed: 5, targetId: PUBLIC_TARGET, fakeOut: 1 });
  assert.equal(projected([faking(-1)]).spin?.fakeOut, -1);
  for (const none of [null, undefined, 0, '1']) assert.ok(!('fakeOut' in (projected([faking(none)]).spin ?? {})), String(none));
  assert.ok(!JSON.stringify(projected([faking(1)])).includes('"phase"'), 'never the Phase');
  // A held Suspense has no landing, so no seed and no target.
  const p = new PublicProjector();
  p.ingest(scheduled(9), NOW);
  p.ingest({ ...secretState(), transition: null, suspense: { id: 'tr-secret' } } as unknown as ShowState, NOW);
  assert.ok(!('spinSeed' in (p.project(ctx).spin ?? {})));
  assert.ok(!('targetId' in (p.project(ctx).spin ?? {})));
  // The engine's state alone (the Spin's event not seen): its timing, nothing of its target.
  assert.ok(!('targetId' in (projected().spin ?? {})), 'transition.to is never read');
  // drumSeed: where the projector is given it (the demos), or from the engine's state.
  const q = new PublicProjector();
  q.seedRound(1, 'normal', NOW - 60_000, false, [], 'normal', 1, 77);
  q.ingest(secretState(), NOW);
  const n = secretState().round.number;
  assert.equal(q.project(ctx).rounds.find((r) => r.number === 1)?.drumSeed, 77);
  assert.ok(!('drumSeed' in (q.project(ctx).rounds.find((r) => r.number === n) ?? {})));
  q.setDrumSeed(n, 5);
  assert.equal(q.project(ctx).rounds.find((r) => r.number === n)?.drumSeed, 5);
  // The engine's state carries it (aa865883): the relay's feed projects it too.
  const r = new PublicProjector();
  const st = secretState();
  r.ingest({ ...st, round: { ...st.round, drumSeed: 4_294_967_295 } } as ShowState, NOW);
  assert.equal(r.project(ctx).rounds.find((x) => x.number === n)?.drumSeed, 4_294_967_295);
});

test("the phones see a Check's result only from its cue: pending while revealing, under review and at the cue", () => {
  const resultOf = (name: string) => {
    const p = new PublicProjector();
    p.ingest(FIXTURES[name](NOW).state, NOW);
    return p.project(ctx).check;
  };
  for (const name of ['checkStarted', 'check', 'checkAuto', 'checkValid', 'checkFailed', 'checkReview', 'checkResumed', 'checkTwo', 'checkWrongType', 'checkStanding', 'checkFallen']) {
    assert.equal(resultOf(name)?.result, 'pending', name);
  }
  assert.deepEqual(resultOf('check'), { round: 3, cardId: 57, kind: 'line', result: 'pending' });
  assert.deepEqual(resultOf('checkCuePass'), { round: 3, cardId: 123, kind: 'line', result: 'valid' });
  assert.deepEqual(resultOf('checkCueFail'), { round: 3, cardId: 57, kind: 'line', result: 'invalid' });
  assert.equal(resultOf('checkCueFallen')?.result, 'invalid');
  assert.equal(resultOf('checkCelebrateNext')?.result, 'invalid', "the last card's fail, while one more press starts the Celebration");
});

test("D121: a review back on screen after another card's Check projects as that card's Check again, with no reveals to replay", () => {
  const p = new PublicProjector();
  const resumed = FIXTURES.checkResumed(NOW).state;
  assert.ok(resumed.check);
  // #204's Check had the screen meanwhile; then #57 comes back with its 3 earlier reveals.
  p.ingest({ ...resumed, check: { ...resumed.check, claimId: 'cl-6', cardId: 204, revealed: [] } } as ShowState, NOW - 1000);
  assert.equal(p.project(ctx).check?.cardId, 204);
  p.ingest(resumed, NOW);
  const out = p.project(ctx);
  assert.deepEqual(out.check, { round: 3, cardId: 57, kind: 'line', result: 'pending' }, 'phones get no reveals: nothing to animate');
  const { keys } = walk(out);
  assert.ok(!keys.has('revealed') && !keys.has('steps'));
  // A reveal after it came back changes nothing on phones either.
  p.ingest({ ...resumed, check: { ...resumed.check, revealed: [...resumed.check.revealed, { songId: 20, landed: false, atMs: NOW + 100, durationMs: 1200 }] } }, NOW + 200);
  assert.deepEqual(p.project(ctx).check, out.check);
});

test('a Check stays pending until a presenter decides, whatever the engine found', () => {
  assert.deepEqual(projected().check, { round: 3, cardId: 57, kind: 'line', result: 'pending' });
  const p = new PublicProjector();
  const s = secretState() as ShowState & { claims: { status: string }[] };
  p.ingest({ ...s, claims: s.claims.map((c) => ({ ...c, status: 'invalid' })) } as unknown as ShowState, NOW);
  assert.equal(p.project(ctx).check?.result, 'invalid');
});

test('winners are card numbers per prize, never names', () => {
  const out = projected();
  assert.deepEqual(out.winners, [
    { round: 1, kind: 'line', cardIds: [12] },
    { round: 1, kind: 'bingo', cardIds: [188] },
    { round: 2, kind: 'line', cardIds: [77] },
    { round: 2, kind: 'bingo', cardIds: [140] },
  ]);
});

test('landings come from the snapshot and the landing events; undone ones and Back are dropped', () => {
  const p = new PublicProjector();
  const s = secretState();
  const last = s.queue.position;
  // An undone landing in the list, and one beyond the queue position, must not count.
  const landings = [...s.landings.slice(0, -1), { ...s.landings[s.landings.length - 1], undone: true }, { songId: 3, title: '', artist: '', position: last + 1, atMs: NOW, undone: false }];
  p.ingest({ ...s, landings }, NOW);
  let round = p.project(ctx).rounds.at(-1)!;
  assert.equal(round.number, 3);
  assert.deepEqual(round.landings.map((l) => l.position), s.landings.slice(0, -1).map((l) => l.position));
  p.ingest({ v: PROTOCOL_VERSION, type: 'transition.landed', id: 'tr-x', songId: 74, position: last, atMs: NOW }, NOW);
  round = p.project(ctx).rounds.at(-1)!;
  assert.equal(round.landings.at(-1)?.songId, 74);
  p.ingest({ v: PROTOCOL_VERSION, type: 'landing.undone', songId: 74, position: last, atMs: NOW }, NOW);
  round = p.project(ctx).rounds.at(-1)!;
  assert.notEqual(round.landings.at(-1)?.songId, 74);
});

test('the fixture story projects as a playable round', () => {
  const p = new PublicProjector();
  const s = baseState(NOW) as unknown as ShowState;
  p.ingest(s, NOW);
  const out = p.project(ctx);
  assert.equal(out.scene, 'play');
  assert.equal(out.rounds.length, 1);
  assert.deepEqual(out.rounds[0].landings.map((l) => l.songId), FIXTURE_LANDED.slice(-10));
  assert.equal(out.gameEndMs! % (5 * 60_000), 0, 'the end time is rounded to 5 minutes');
});

test('snapshots go through followFeed like the cloud messages', () => {
  const p = new PublicProjector();
  p.ingest(secretState(), NOW);
  const first = followFeed(null, p.snapshot(ctx));
  assert.equal(first.kind, 'ok');
  const second = followFeed(first.kind === 'ok' ? first.view : null, p.snapshot(ctx));
  assert.equal(second.kind === 'ok' && second.view.seq, 2);
});

test("the Heat leaves only as the engine's sample, never the raw value; a new round starts without the last one's", () => {
  assert.equal(projected().heat, null, 'the raw Heat alone never goes out');
  const sample: IncomingEvent = { v: PROTOCOL_VERSION, type: 'heat.sample', value: 0.7, fromMs: NOW + 5000, toMs: NOW + 20_000 };
  assert.deepEqual(projected([sample]).heat, { value: 0.7, fromMs: NOW + 5000, toMs: NOW + 20_000 });
  const p = new PublicProjector();
  const state = secretState();
  p.ingest(state, NOW);
  p.ingest(sample, NOW);
  p.ingest({ ...state, round: { ...state.round } }, NOW + 1000);
  assert.ok(p.project(ctx).heat, 'the same round keeps it');
  p.ingest({ ...state, round: { ...state.round, number: state.round.number + 1 } }, NOW + 2000);
  assert.equal(p.project(ctx).heat, null, 'a new round starts calm, as on the projector');
});

test('the plan goes out as the public plan: locked rounds without prizes, never the cheat sheet', () => {
  const p = new PublicProjector();
  p.ingest(baseState(NOW) as unknown as ShowState, NOW); // rounds 1 to 3 introduced
  const out = p.project({ ...ctx, plan: SAMPLE_PLAN });
  assert.ok(out.plan);
  assert.deepEqual(out.plan.rounds.map((r) => r.revealed), [true, true, true, false, false, false, false, false]);
  assert.equal(out.plan.rounds[2].bingo?.[0].title, 'Pernil');
  assert.equal(out.plan.rounds[2].bingo?.length, SAMPLE_PLAN.rounds[2].bingo.length, 'the whole hamper');
  assert.deepEqual(Object.keys(out.plan.rounds[3]).sort(), ['cardType', 'kind', 'number', 'revealed', 'side'], 'a locked round: only its skeleton (its card type and side are printed, never secret)');
  const json = JSON.stringify(out);
  assert.ok(!json.includes('cheatSheet') && !json.includes(SAMPLE_PLAN.cheatSheet.claimRules[0]));
  assert.ok(!json.includes("Fregidora d'aire") && !json.includes('Trencaclosques'), "a locked round's prizes never leave (round 4's headline and a gift only it has)");
  // All secret: the intro reveals count for nothing, the presenters' do.
  const secret = p.project({ ...ctx, plan: { ...SAMPLE_PLAN, prizeReveal: 'allSecret' } });
  assert.deepEqual(secret.plan?.rounds.filter((r) => r.revealed).map((r) => r.number), []);
  const revealed = new PublicProjector();
  revealed.ingest({ ...baseState(NOW), prizes: { revealed: [{ round: 5, by: 'presenters' }] } } as unknown as ShowState, NOW);
  assert.deepEqual(revealed.project({ ...ctx, plan: { ...SAMPLE_PLAN, prizeReveal: 'allSecret' } }).plan?.rounds.filter((r) => r.revealed).map((r) => r.number), [5]);
  // «Tots públics»: every round's bundles leave from the start.
  const open = p.project({ ...ctx, plan: { ...SAMPLE_PLAN, prizeReveal: 'allPublic' } });
  assert.deepEqual(open.plan?.rounds.filter((r) => r.revealed).map((r) => r.number), SAMPLE_PLAN.rounds.map((r) => r.number));
  assert.ok(JSON.stringify(open.plan).includes("Fregidora d'aire"));
});

test("the projection carries each round's card type and side, and its intro's (public: printed on the cards)", () => {
  const projector = new PublicProjector();
  const base = FIXTURES.play(NOW).state as unknown as ShowState;
  projector.ingest({ ...base, round: { ...base.round, cardType: 'desgraciat', side: 2 } } as ShowState, NOW);
  assert.equal(projector.project(ctx).rounds.at(-1)?.cardType, 'desgraciat');
  assert.equal(projector.project(ctx).rounds.at(-1)?.side, 2);
  const introducing = { ...base, seq: 9, scene: 'roundStart', intro: { round: 4, kind: 'special', cardType: 'daurat', side: 2, sinceMs: NOW } } as unknown as ShowState;
  projector.ingest(introducing, NOW);
  assert.deepEqual(projector.project(ctx).intro, { round: 4, kind: 'special', cardType: 'daurat', side: 2, sinceMs: NOW }, 'and since when (Horari)');
  const older = { ...base, seq: 10, round: { ...base.round, cardType: undefined, side: undefined } } as unknown as ShowState;
  projector.ingest(older, NOW);
  assert.equal(projector.project(ctx).rounds.at(-1)?.cardType, 'normal', "an older engine: the kind's default");
  assert.equal(projector.project(ctx).rounds.at(-1)?.side, 1, 'and side 1');
});

test('the dev feed follows the engine through every scene: before → roundStart → play after a landing', () => {
  const core = new ProjectedFeedCore(() => NOW);
  const publish = () => core.publish({ ...ctx, plan: SAMPLE_PLAN });
  const before = FIXTURES.before(NOW).state as unknown as ShowState;
  core.projector.ingest(before, NOW);
  publish();
  assert.equal(core.follower.state?.scene, 'before');
  assert.deepEqual(core.follower.state?.plan?.rounds.filter((r) => r.revealed).map((r) => r.number), [], 'before the night: none, round 1 included (the user, 7 Dec 2026)');

  const intro = { ...before, seq: 2, scene: 'roundStart', round: { ...before.round, number: 1 }, intro: { round: 1, kind: 'normal', sinceMs: NOW }, prizes: { revealed: [{ round: 1, by: 'intro' }] } } as unknown as ShowState;
  core.projector.ingest(intro, NOW);
  publish();
  assert.equal(core.follower.state?.scene, 'roundStart');
  assert.deepEqual(core.follower.state?.intro, { round: 1, kind: 'normal', cardType: 'normal', side: 1, sinceMs: NOW }, "an engine without card types or sides: the kind's default, side 1");
  assert.deepEqual(core.follower.state?.plan?.rounds.filter((r) => r.revealed).map((r) => r.number), [1], "round 1's intro reveals its prizes");

  const playing = { ...intro, seq: 3, scene: 'play', intro: null, round: { ...intro.round, startedAtMs: NOW }, queue: { position: 0, length: 77 }, landings: [{ songId: 25, title: 'Gasolina', artist: 'Daddy Yankee', position: 0, atMs: NOW, undone: false }] } as unknown as ShowState;
  core.projector.ingest(playing, NOW);
  core.projector.ingest({ v: PROTOCOL_VERSION, type: 'transition.landed', id: 'tr-1', songId: 25, position: 0, atMs: NOW }, NOW);
  publish();
  assert.equal(core.follower.state?.scene, 'play');
  assert.deepEqual(core.follower.state?.rounds.at(-1)?.landings.map((l) => l.songId), [25]);
  assert.equal(core.follower.view?.seq, 3, 'every snapshot was taken');
});

test('DevRelayFeed over a relay socket: the engine\'s states reach the player as before → roundStart → play', async () => {
  const { DevRelayFeed } = await import('../../../../player/feed/relay-feed.ts');
  const { ShowClient } = await import('../../../../../packages/ui/client/show-client.ts');
  let handlers: { open(): void; message(text: string): void; close(): void } | null = null;
  const sent: string[] = [];
  const transport = { connected: false, connect(h: typeof handlers) { handlers = h; }, send(text: string) { sent.push(text); return true; } };
  const client = new ShowClient({ role: 'drum', transport });
  const planStore = { load: () => SAMPLE_PLAN, save: () => {}, subscribe: () => () => {} };
  const feed = new DevRelayFeed({ client, planStore });
  const scenes: (string | null)[] = [];
  feed.subscribe((u) => scenes.push(u.state?.scene ?? null));
  feed.start();
  transport.connected = true;
  handlers!.open();
  const deliver = (event: unknown) => handlers!.message(JSON.stringify(event));
  deliver({ v: PROTOCOL_VERSION, type: 'relay.clients', clients: [{ role: 'show', clientId: 'show' }] });
  const before = FIXTURES.before(NOW).state;
  deliver(before);
  deliver({ v: PROTOCOL_VERSION, type: 'relay.plan', plan: SAMPLE_PLAN });
  deliver({ ...before, seq: 2, scene: 'roundStart', round: { ...before.round, number: 1 }, intro: { round: 1, kind: 'normal', sinceMs: NOW }, prizes: { revealed: [{ round: 1, by: 'intro' }] } });
  assert.equal(scenes.at(-1), 'roundStart');
  deliver({ ...before, seq: 3, scene: 'play', intro: null, round: { ...before.round, number: 1, startedAtMs: NOW }, queue: { position: 0, length: 77 }, landings: [{ songId: 25, title: 'x', artist: 'y', position: 0, atMs: NOW, undone: false }] });
  deliver({ v: PROTOCOL_VERSION, type: 'transition.landed', id: 'tr-1', songId: 25, position: 0, atMs: NOW });
  assert.equal(scenes.at(-1), 'play');
  assert.ok(scenes.includes('before'));
  feed.stop();
});

test("Horari's timetable as the cloud sends it: only its public part, its rows at once, a moved forecast at most every 30 s", () => {
  const MIN = 60_000;
  const withNight = (night: unknown, interval: unknown = null) => {
    const s = secretState();
    return { ...s, interval, schedule: { ...s.schedule, night } } as unknown as ShowState;
  };
  const night = (starts: [number, number][], endMs: number) => ({
    targetEndMs: SECRET.roundEnd,
    steeredEndMs: SECRET.completeSince,
    steer: { paceFactor: 0.85, breakSec: 120 },
    public: { rounds: starts.map(([number, startMs]) => ({ number, startMs, hint: SECRET.hook })), endMs },
  });
  // An older engine (the fixtures'): no timetable at all, and the key stays out.
  assert.equal('schedule' in projected(), false);
  const p = new PublicProjector();
  p.ingest(withNight(night([[5, NOW + 10 * MIN], [6, NOW + 30 * MIN]], NOW + 100 * MIN)), NOW);
  const first = p.project(ctx);
  assert.deepEqual(first.schedule, { rounds: [{ number: 5, startMs: NOW + 10 * MIN }, { number: 6, startMs: NOW + 30 * MIN }], endMs: NOW + 100 * MIN });
  const { values } = walk(first);
  for (const v of SECRET_VALUES) assert.ok(!values.has(v), `leaked ${String(v)}`);
  assert.equal(JSON.stringify(first).includes('steer'), false, "never Auto's steer");
  // Two minutes later in the forecast, 10 s after: held back; 30 s after: it goes.
  const moved = withNight(night([[5, NOW + 12 * MIN], [6, NOW + 32 * MIN]], NOW + 102 * MIN));
  p.ingest(moved, NOW + 10_000);
  assert.equal(p.project(ctx).schedule?.endMs, NOW + 100 * MIN);
  p.ingest(moved, NOW + 30_000);
  assert.equal(p.project(ctx).schedule?.endMs, NOW + 102 * MIN);
  // Round 5 started: at once.
  p.ingest(withNight(night([[6, NOW + 32 * MIN + 5000]], NOW + 102 * MIN)), NOW + 31_000);
  assert.deepEqual(p.project(ctx).schedule?.rounds, [{ number: 6, startMs: NOW + 32 * MIN + 5000 }]);
  // A Break beginning: at once, even a few seconds' change.
  p.ingest(withNight(night([[6, NOW + 32 * MIN + 9000]], NOW + 102 * MIN), { sinceMs: NOW, nextRound: 6, guideEndMs: NOW + 3 * MIN }), NOW + 32_000);
  assert.equal(p.project(ctx).schedule?.rounds[0].startMs, NOW + 32 * MIN + 9000);
  // The night over: none.
  p.ingest(withNight(null), NOW + 33_000);
  assert.equal(p.project(ctx).schedule, null);
});
