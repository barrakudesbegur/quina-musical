// The public projection: phones learn the landings, scenes, Check results and winning cards, and nothing private.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BREAK_GUIDE_SEC, checkGamePlan, defaultCardType, emptyRecord, extendJournal, PROTOCOL_VERSION, replayJournal, type GameRecord, type JournalEntry, type JournalSettings, type ShowEvent, type ShowState } from '@quina/protocol';
import { breakOfRecord, projectEntry, projectEvent, type ProjectionContext } from '../../src/domain/projection.ts';
import { checkJournalEntry } from '../../src/domain/journal-check.ts';
import { applyPublic, emptyPublicState, PUBLIC_FEED, type PublicChange, type PublicSpin, type PublicState } from '@quina/protocol';
import { JournalBuilder } from '../support/journal-builder.ts';
import { CLOUD, LINK } from '../../src/config.ts';
import { nextClockOffset, toCloudMs } from '../../src/domain/clock.ts';

const OFFSET = 250;
const ctx: ProjectionContext = { toCloudMs: (ms) => ms + OFFSET };
/** When the last intro began, on the cloud's clock: the public intro's `sinceMs` (Horari's real times). */
const introSince = (entries: readonly JournalEntry[]): number => {
  const scene = entries.findLast((e) => e.kind === 'scene.changed' && e.scene === 'roundStart');
  return scene?.kind === 'scene.changed' ? (scene.sinceMs ?? scene.atMs) + OFFSET : Number.NaN;
};

/** Run a journal through the projection, as the GameRoom does. */
function project(entries: readonly JournalEntry[], start = emptyPublicState('26')) {
  let record: GameRecord = emptyRecord(entries[0]?.gameId ?? 'g');
  let state: PublicState = { ...start, gameId: record.gameId };
  const changes: PublicChange[] = [];
  for (const entry of entries) {
    record = extendJournal(record, [entry]);
    const made = projectEntry(state, entry, record, ctx);
    state = applyPublic(state, made);
    changes.push(...made);
  }
  return { record, state, changes };
}

/** Keys that must never appear anywhere in what phones get. A Spin's `targetId` may (D277); `drum`'s other fields never. The paced Check's (D108–D123): the whole marked card,
 * how far its Check will reveal, whether the next press is the cue, a Review (U79) and a decision by hand (D121). */
const FORBIDDEN_KEYS = new Set(['queue', 'next', 'possibleWinners', 'future', 'standing', 'lastStandingAt', 'standingCurve', 'fellLast', 'outcome', 'slip', 'phase', 'phaseSeed', 'shuffleSeed', 'name', 'notes', 'steps', 'completeSince', 'warnings', 'to', 'drum', 'removeId', 'minLaps', 'roundEndMs', 'cardsInPlay', 'claims', 'settings', 'markedCard', 'revealUntil', 'cueNext', 'reviewing', 'manual', 'finale', 'byHand', 'audioStalled']);
function forbiddenKeys(value: unknown, path = ''): string[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => forbiddenKeys(v, `${path}[${i}]`));
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, v]) => [...(FORBIDDEN_KEYS.has(key) ? [`${path}.${key}`] : []), ...forbiddenKeys(v, `${path}.${key}`)]);
}

const sample = JournalBuilder.sampleGame();

test('phones get the counted landings of every round, exactly, and nothing private at any step', () => {
  let record: GameRecord = emptyRecord(sample.gameId);
  let state = emptyPublicState('26');
  for (const entry of sample.entries) {
    record = extendJournal(record, [entry]);
    const made = projectEntry(state, entry, record, ctx);
    assert.deepEqual(forbiddenKeys(made), [], `changes for entry ${entry.seq} (${entry.kind})`);
    state = applyPublic(state, made);
    assert.deepEqual(forbiddenKeys(state), [], `state after entry ${entry.seq}`);
    const round = record.round;
    if (round) {
      const counted = round.landings.filter((l) => !l.undone).map((l) => ({ position: l.position, songId: l.songId, atMs: l.atMs + OFFSET }));
      assert.deepEqual(state.rounds.find((r) => r.number === round.number)?.landings, counted, `landings after entry ${entry.seq}`);
    }
  }
  assert.equal(JSON.stringify(state).includes('Àvia Rosa'), false, "a winner's name never goes public");
  assert.equal(state.heat, null, 'no Heat until the engine emits public samples');
});

test('the sample Game ends with the right rounds, Line, winners and scene', () => {
  const { state } = project(sample.entries);
  assert.deepEqual(
    state.rounds.map((r) => [r.number, r.kind, r.lineConfirmed, r.ended, r.landings.length]),
    [
      [1, 'normal', true, true, 23], // 6 − 1 (Back) + 5 + 4 + 9
      [2, 'special', false, false, 3],
    ],
  );
  assert.deepEqual(state.winners, [
    { round: 1, kind: 'line', cardIds: [33, 77] },
    { round: 1, kind: 'bingo', cardIds: [150] },
  ]);
  assert.equal(state.scene, 'play');
  assert.equal(state.check, null);
  assert.equal(state.intro, null);
});

test('Back takes the song off the phones; it lands again later at the same position', () => {
  const b = new JournalBuilder('g-back');
  b.startRound().land(3).undo();
  const { state } = project(b.entries);
  assert.deepEqual(state.rounds[0]?.landings.map((l) => l.position), [0, 1]);
  b.land(1);
  assert.deepEqual(project(b.entries).state.rounds[0]?.landings.map((l) => l.position), [0, 1, 2]);
});

test('a manual resume brings the round back whole, its counted songs only, straight into play', () => {
  const b = new JournalBuilder('g-resume');
  b.startRound().land(5);
  b.scene('interval', 2);
  b.resume(3, 9, { lineConfirmedFrom: 6 }).land(1);
  const { state, record } = project(b.entries);
  assert.deepEqual(state.rounds.map((r) => [r.number, r.ended, r.lineConfirmed, r.landings.length]), [
    [1, true, false, 5],
    [3, false, true, 11],
  ]);
  assert.deepEqual(state.rounds[1]?.landings.map((l) => l.songId), record.round?.queue.slice(0, 11));
  assert.equal(state.scene, 'play');
  assert.equal(state.interval, null);
  assert.deepEqual(forbiddenKeys(state), []);
});

/** The entry with its settings changed, as an engine that journals these would write it. */
function withSettings(entry: JournalEntry, changes: Partial<JournalSettings>): JournalEntry {
  assert.ok('settings' in entry, `${entry.kind} has settings`);
  return { ...entry, settings: { ...entry.settings, ...changes } } as JournalEntry;
}

test("the phones' LÍNIA!/QUINA! switch goes public from the Game's settings, only when it changes; absent means on", () => {
  const b = new JournalBuilder('g-announce');
  b.settings().settings({ announceWins: false }).settings({ announceWins: false, pace: 20, autoAdvance: false }).settings().settings({ announceWins: true });
  const { state, changes } = project(b.entries);
  assert.deepEqual(changes, [
    { kind: 'announceWins', announceWins: false },
    { kind: 'announceWins', announceWins: true }, // an entry without it: on again
  ]);
  assert.equal(state.announceWins, true);
  assert.deepEqual(forbiddenKeys(changes), []);
  // A feed state stored before announceWins lacks it: absent there means on too.
  const { announceWins: _, ...stored } = emptyPublicState('26');
  assert.deepEqual(project(new JournalBuilder('g-old').settings({ announceWins: true }).entries, stored).changes, []);
  assert.deepEqual(project(new JournalBuilder('g-old').settings({ announceWins: false }).entries, stored).changes, [{ kind: 'announceWins', announceWins: false }]);
});

test("a round started or resumed carries the Game's settings: its announceWins goes public, nothing else of them", () => {
  const started = new JournalBuilder('g-announce-start').startRound();
  const off = started.entries.map((e) => (e.kind === 'round.started' ? withSettings(e, { announceWins: false }) : e));
  const fromStart = project(off);
  assert.deepEqual(fromStart.changes.filter((c) => c.kind === 'announceWins'), [{ kind: 'announceWins', announceWins: false }]);
  assert.equal(fromStart.state.announceWins, false);
  assert.deepEqual(forbiddenKeys(fromStart.state), []);
  assert.deepEqual(project(started.entries).changes.filter((c) => c.kind === 'announceWins'), [], 'absent at the start: on, as it was');

  const resumed = new JournalBuilder('g-announce-resume').resume(2, 3);
  const fromResume = project(resumed.entries.map((e) => (e.kind === 'round.resumed' ? withSettings(e, { announceWins: false }) : e)));
  assert.deepEqual(fromResume.changes.filter((c) => c.kind === 'announceWins'), [{ kind: 'announceWins', announceWins: false }]);
  // Off, then a resume with it on: back on.
  const back = project(resumed.entries.map((e) => (e.kind === 'round.resumed' ? withSettings(e, { announceWins: true }) : e)), fromStart.state);
  assert.deepEqual(back.changes.filter((c) => c.kind === 'announceWins'), [{ kind: 'announceWins', announceWins: true }]);
});

test('the round being introduced is public before its Shuffle, and goes once it starts', () => {
  const b = new JournalBuilder('g-intro');
  b.scene('roundStart', 1, 'special');
  // A journal from before card type per round: the kind's default type.
  assert.deepEqual(project(b.entries).state.intro, { round: 1, kind: 'special', cardType: 'especial', sinceMs: introSince(b.entries) });
  b.startRound('special');
  const { state } = project(b.entries);
  assert.equal(state.intro, null);
  assert.equal(state.scene, 'play');
  assert.equal(state.rounds[0]?.cardType, 'especial');
  assert.equal(state.rounds[0]?.introAtMs, introSince(b.entries), "when its intro began stays on the round (Horari's opening)");
});

test("the night's first intro: at the Welcome its prizes stay locked; then they are public, one intro from the Welcome on", () => {
  const entry = (atMs: number, extra: object): JournalEntry => ({ gameId: 'g-welcome', seq: 0, atMs, kind: 'scene.changed', scene: 'roundStart', round: 1, roundKind: 'normal', cardType: 'normal', ...extra }) as JournalEntry;
  const welcome = { ...entry(1000, { welcome: true }), seq: 1 };
  const prizes = { ...entry(200_000, { sinceMs: 1000 }), seq: 2 };
  for (const e of [welcome, prizes]) assert.equal(checkJournalEntry(e).ok, true);
  assert.equal(checkJournalEntry({ ...welcome, welcome: 'yes' }).ok, false);
  const record = extendJournal(emptyRecord('g-welcome'), [welcome]);
  assert.deepEqual([record.intro?.welcome, record.prizesRevealed], [true, []]);
  const at = (entries: JournalEntry[]) => project(entries).state;
  const intro = { round: 1, kind: 'normal', cardType: 'normal', sinceMs: 1000 + OFFSET };
  assert.deepEqual([at([welcome]).scene, at([welcome]).intro], ['roundStart', intro]);
  assert.deepEqual(at([welcome, prizes]).intro, intro, 'its start is the opening (Horari)');
  assert.equal(extendJournal(record, [prizes]).intro?.welcome, undefined);
});

test('the Desgraciat round: public as its kind; the last card standing wins it and ends it, with no Line', () => {
  const b = new JournalBuilder('g-desgraciat');
  b.startRound('desgraciat').land(30);
  let { state } = project(b.entries);
  assert.equal(state.rounds[0]?.kind, 'desgraciat');
  assert.equal(state.rounds[0]?.cardType, defaultCardType('desgraciat'), "its kind's default card type");
  assert.equal(state.rounds[0]?.landings.length, 30, 'phones work out Dempeus or Assegut from the landings');
  const claimId = b.claim(34, 'standing');
  b.scene('check').decide(claimId, 'valid').scene('celebration');
  ({ state } = project(b.entries));
  assert.deepEqual(state.winners.at(-1), { round: 1, kind: 'standing', cardIds: [34] });
  assert.equal(state.rounds[0]?.ended, true);
  assert.equal(state.rounds[0]?.lineConfirmed, false);
});

test("round 1's intro is public too, though the engine drew round 1 at boot; a round in play is never reintroduced", () => {
  const b = new JournalBuilder('g-boot').boot(); // round 1's Queue, drawn without the public Shuffle
  assert.equal(project(b.entries).state.rounds[0]?.kind, 'normal');
  assert.equal(project(b.entries).state.scene, 'before');
  // The presenters introduce round 1 as the Desgraciat round: phones see the intro.
  b.scene('roundStart', 1, 'desgraciat');
  assert.deepEqual(project(b.entries).state.intro, { round: 1, kind: 'desgraciat', cardType: defaultCardType('desgraciat'), sinceMs: introSince(b.entries) });
  // Its Shuffle starts it again, as introduced: the intro goes.
  b.restartRound('desgraciat');
  let { state } = project(b.entries);
  assert.equal(state.intro, null);
  assert.equal(state.rounds.length, 1);
  assert.equal(state.rounds[0]?.kind, 'desgraciat');
  // A round with landings is never reintroduced (a scene change back to roundStart for it).
  b.land(3).scene('roundStart', 1, 'desgraciat');
  ({ state } = project(b.entries));
  assert.equal(state.intro, null);
});

test("a journal from before D180 replays its Desgraciat shared win: one public winner with every card that stood last; its old slips (D388) and outcome stay out", () => {
  const b = new JournalBuilder('g-shared').startRound('desgraciat').land(25);
  const claims = [b.claim(3, 'standing'), b.claim(7, 'standing')];
  b.scene('check');
  for (const id of claims) b.decide(id, 'valid', 'fellLast');
  b.note(claims[0] as string, null, null, '17').note(claims[1] as string, 'Àvia Rosa', null, '18');
  b.scene('celebration');
  const { state } = project(b.entries);
  assert.deepEqual(state.winners, [{ round: 1, kind: 'standing', cardIds: [3, 7] }]);
  assert.equal(state.rounds[0]?.ended, true);
  const all = JSON.stringify(state);
  assert.ok(!all.includes('Àvia') && !all.includes('"slip"') && !all.includes('fellLast'), 'names, slips and outcomes stay private');
  assert.deepEqual(forbiddenKeys(state), []);
});

test("a round's card side is public from its intro, only when it isn't 1, so phones mark that face (D178)", () => {
  const b = new JournalBuilder('g-sides');
  b.scene('roundStart', 1, 'normal', undefined, 2);
  assert.deepEqual(project(b.entries).state.intro, { round: 1, kind: 'normal', cardType: 'normal', side: 2, sinceMs: introSince(b.entries) });
  b.startRound('normal', undefined, undefined, 2);
  assert.equal(project(b.entries).state.rounds.at(-1)?.side, 2);
  b.startRound('normal');
  assert.equal('side' in (project(b.entries).state.rounds.at(-1) ?? {}), false, 'side 1: absent, as in the journal');
  const r = new JournalBuilder('g-sides-resume').resume(3, 4, { side: 2 });
  assert.equal(project(r.entries).state.rounds.at(-1)?.side, 2, 'a manual resume carries it too');
});

test("a round's drumSeed is public, started or resumed, so phones lay out the projector's drum (D237); an older journal has none", () => {
  const b = new JournalBuilder('g-drum').startRound();
  const started = b.entries.find((e) => e.kind === 'round.started') as JournalEntry & { drumSeed: number };
  assert.equal(typeof started.drumSeed, 'number');
  assert.equal(project(b.entries).state.rounds.at(-1)?.drumSeed, started.drumSeed);
  b.resume(3, 4);
  const resumed = b.entries.at(-1) as JournalEntry & { drumSeed: number };
  assert.notEqual(resumed.drumSeed, started.drumSeed, 'a resumed round draws a new one');
  assert.equal(project(b.entries).state.rounds.at(-1)?.drumSeed, resumed.drumSeed, 'a manual resume carries it too');
  const older = new JournalBuilder('g-drum-older');
  older.drumSeeds = false;
  older.startRound().resume(3, 4);
  const { state, changes } = project(older.entries);
  assert.deepEqual(state.rounds.map((r) => 'drumSeed' in r), [false, false], 'no seed, no field');
  assert.equal(JSON.stringify(changes).includes('drumSeed'), false);
});

test("a round's card type is public from its intro: the one it names, else its kind's default", () => {
  const b = new JournalBuilder('g-types');
  b.scene('roundStart', 1, 'normal', 'groc');
  assert.deepEqual(project(b.entries).state.intro, { round: 1, kind: 'normal', cardType: 'groc', sinceMs: introSince(b.entries) });
  b.startRound('normal', undefined, 'groc');
  assert.equal(project(b.entries).state.rounds.at(-1)?.cardType, 'groc');
  b.startRound('normal');
  assert.equal(project(b.entries).state.rounds.at(-1)?.cardType, 'normal');
  // A manual resume (plan B) carries it too.
  const r = new JournalBuilder('g-types-resume').resume(3, 4, { kind: 'special' });
  assert.equal(project(r.entries).state.rounds.at(-1)?.cardType, 'especial');
});

test('a Check under review stays pending on phones (U76/U79 open); a discard clears it with no mark (D118–D121)', () => {
  const b = new JournalBuilder('g-review');
  b.startRound().land(10);
  const claimId = b.claim(42, 'line');
  b.scene('check');
  let { state, record } = project(b.entries);
  const started = {
    v: PROTOCOL_VERSION,
    type: 'check.started',
    check: { claimId, cardId: 42, kind: 'line', outcome: 'incomplete', row: 0, otherRows: [], startAtMs: 1, total: 4, revealed: [], auto: false, cue: null, reviewing: false },
  } as unknown as ShowEvent;
  state = applyPublic(state, projectEvent(state, started, ctx));
  assert.equal(state.check?.result, 'pending');

  const next = (): JournalEntry => {
    const entry = b.entries.at(-1) as JournalEntry;
    record = extendJournal(record, [entry]);
    return entry;
  };
  b.review(claimId);
  assert.deepEqual(projectEntry(state, next(), record, ctx), [], 'under review: nothing public yet');
  b.continue(claimId);
  assert.deepEqual(projectEntry(state, next(), record, ctx), [], 'the Check goes on');
  b.review(claimId).discard(claimId);
  projectEntry(state, b.entries.at(-2) as JournalEntry, (record = extendJournal(record, [b.entries.at(-2) as JournalEntry])), ctx);
  const discarded = next();
  assert.deepEqual(projectEntry(state, discarded, record, ctx), [{ kind: 'check', check: null }], 'discarded: the Check goes, with no mark');
  state = applyPublic(state, projectEntry(state, discarded, record, ctx));
  assert.deepEqual(state.winners, []);
  assert.deepEqual(project(b.entries).state.winners, [], 'replayed from the start, the same');
});

test("the Desgraciat's finale: its finalists stay off phones (U150); its winners show as the round's winners", () => {
  const b = new JournalBuilder('g-finale').startRound('desgraciat').land(30);
  const before = project(b.entries).state;
  b.finale([7, 12, 40]);
  const { state, changes } = project(b.entries);
  assert.deepEqual(state, before, 'setting the finalists changes nothing public');
  assert.deepEqual(forbiddenKeys(changes), []);
  // A removal left one: it wins by hand; the phones see a standing win like any other.
  b.finale([12], true);
  const won = b.claim(12, 'standing');
  b.decide(won, 'valid', 'complete', true);
  const after = project(b.entries).state;
  assert.deepEqual(after.winners, [{ round: 1, kind: 'standing', cardIds: [12] }]);
  assert.equal(JSON.stringify(after).includes('byHand'), false);
});

test('a win by hand from a Review shows on phones as any win, with nothing saying it was by hand', () => {
  const b = new JournalBuilder('g-by-hand');
  b.startRound().land(10);
  const claimId = b.claim(42, 'bingo');
  b.review(claimId).decide(claimId, 'valid', 'incomplete', true);
  const { state } = project(b.entries);
  assert.deepEqual(state.winners, [{ round: 1, kind: 'bingo', cardIds: [42] }]);
  assert.equal(JSON.stringify(state).includes('"manual"'), false, 'no `manual` key reaches phones');
});

test('a Check is public as "pending" once on screen, without its reveals, and shows its verdict only once decided', () => {
  const b = new JournalBuilder('g-check');
  b.startRound().land(10);
  const claimId = b.claim(42, 'line');
  b.scene('check');
  let { state, record } = project(b.entries);
  assert.equal(state.check, null, 'queued claims are not public');

  const started = {
    v: PROTOCOL_VERSION,
    type: 'check.started',
    check: { claimId, cardId: 42, kind: 'line', outcome: 'incomplete', row: 0, otherRows: [], startAtMs: 1, total: 4, revealed: [], auto: false, cue: null, reviewing: false },
  } as unknown as ShowEvent;
  const made = projectEvent(state, started, ctx);
  assert.deepEqual(made, [{ kind: 'check', check: { round: 1, cardId: 42, kind: 'line', result: 'pending' } }]);
  assert.deepEqual(projectEvent(applyPublic(state, made), started, ctx), [], 'starting it again changes nothing');
  state = applyPublic(state, made);

  b.decide(claimId, 'invalid');
  const decided = b.entries.at(-1) as JournalEntry;
  record = extendJournal(record, [decided]);
  state = applyPublic(state, projectEntry(state, decided, record, ctx));
  assert.equal(state.check?.result, 'invalid');
  assert.deepEqual(state.winners, []);
  b.scene('play');
  const back = b.entries.at(-1) as JournalEntry;
  state = applyPublic(state, projectEntry(state, back, extendJournal(record, [back]), ctx));
  assert.equal(state.check, null, 'leaving the Check clears it');
});

test('Spin timing and its landing song go public on the cloud clock (D277); a landing or a cancel stops it', () => {
  const state = project(new JournalBuilder('g-spin').startRound().land(2).entries).state;
  const scheduled = { v: PROTOCOL_VERSION, type: 'transition.scheduled', id: 't1', to: 33, drum: { removeId: 1, targetId: 33, minLaps: 2 }, spinStartAtMs: 1000, landAtMs: 9000 } as unknown as ShowEvent;
  const spin = projectEvent(state, scheduled, ctx);
  assert.deepEqual(spin, [{ kind: 'spin', spin: { startAtMs: 1000 + OFFSET, landAtMs: 9000 + OFFSET, targetId: 33 } }]);
  const spinning = applyPublic(state, spin);
  const suspense = { v: PROTOCOL_VERSION, type: 'suspense.started', to: 33, spinStartAtMs: 2000 } as unknown as ShowEvent;
  assert.deepEqual(projectEvent(spinning, suspense, ctx), [{ kind: 'spin', spin: { startAtMs: 2000 + OFFSET, landAtMs: null } }]);
  // The running Spin turned into the Suspense (D177): no cancel comes first; phones keep its start and lose the landing.
  const fromSpin = { v: PROTOCOL_VERSION, type: 'suspense.started', id: 't1', fromSpin: true, to: 33, spinStartAtMs: 1000 } as unknown as ShowEvent;
  assert.deepEqual(projectEvent(spinning, fromSpin, ctx), [{ kind: 'spin', spin: { startAtMs: 1000 + OFFSET, landAtMs: null } }]);
  for (const type of ['transition.cancelled', 'transition.landed']) {
    assert.deepEqual(projectEvent(spinning, { v: PROTOCOL_VERSION, type } as unknown as ShowEvent, ctx), [{ kind: 'spin', spin: null }]);
  }
  assert.deepEqual(projectEvent(state, { v: PROTOCOL_VERSION, type: 'transition.cancelled' } as unknown as ShowEvent, ctx), [], 'no Spin, no change');
});

test("a Spin's spinSeed is public (D237), its target too (D277), never the rest of its drum; a new seed on the same times is a change", () => {
  const state = project(new JournalBuilder('g-spin-seed').startRound().land(2).entries).state;
  const drum = { removeId: 1, targetId: 33, minLaps: 1 };
  const scheduled = (spinSeed: unknown) =>
    ({ v: PROTOCOL_VERSION, type: 'transition.scheduled', id: 't1', to: 33, drum, spinStartAtMs: 1000, landAtMs: 9000, spinSeed }) as unknown as ShowEvent;
  const spin = projectEvent(state, scheduled(4_294_967_295), ctx);
  assert.deepEqual(spin, [{ kind: 'spin', spin: { startAtMs: 1000 + OFFSET, landAtMs: 9000 + OFFSET, spinSeed: 4_294_967_295, targetId: 33 } }]);
  const spinning = applyPublic(state, spin);
  assert.equal(spinning.spin?.spinSeed, 4_294_967_295);
  assert.deepEqual(projectEvent(spinning, scheduled(4_294_967_295), ctx), [], 'the same Spin again: no change');
  assert.deepEqual(projectEvent(spinning, scheduled(7), ctx), [{ kind: 'spin', spin: { startAtMs: 1000 + OFFSET, landAtMs: 9000 + OFFSET, spinSeed: 7, targetId: 33 } }], 're-sent with a new seed');
  // A Suspense held open has no seed; its braking landing is a transition.scheduled with one.
  const held = applyPublic(spinning, projectEvent(spinning, { v: PROTOCOL_VERSION, type: 'suspense.started', id: 't1', fromSpin: true, to: 33, drum, spinStartAtMs: 1000 } as unknown as ShowEvent, ctx));
  assert.deepEqual(held.spin, { startAtMs: 1000 + OFFSET, landAtMs: null });
  const braking = projectEvent(held, { ...(scheduled(99) as object), id: 's1', drum: { removeId: null, targetId: 33, minLaps: 0 }, landAtMs: 12_000 } as unknown as ShowEvent, ctx);
  assert.deepEqual(braking, [{ kind: 'spin', spin: { startAtMs: 1000 + OFFSET, landAtMs: 12_000 + OFFSET, spinSeed: 99, targetId: 33 } }]);
  assert.deepEqual(projectEvent(state, scheduled(undefined), ctx), [{ kind: 'spin', spin: { startAtMs: 1000 + OFFSET, landAtMs: 9000 + OFFSET, targetId: 33 } }], 'an older engine: no seed, no field');
  const all = [spin, braking, projectEvent(spinning, scheduled(7), ctx)];
  assert.deepEqual(forbiddenKeys(all), []);
});

test("a Spin carries its fake-out (F61), only when it fakes out, never the Phase; a new fake-out on the same Spin is a change", () => {
  const state = project(new JournalBuilder('g-spin-fake').startRound().land(2).entries).state;
  const scheduled = (fakeOut: unknown) =>
    ({ v: PROTOCOL_VERSION, type: 'transition.scheduled', id: 't1', to: 41, phase: 'final', drum: { removeId: 7, targetId: 41, minLaps: 1 }, spinStartAtMs: 1000, landAtMs: 9000, spinSeed: 5, fakeOut }) as unknown as ShowEvent;
  const spin = projectEvent(state, scheduled(-1), ctx);
  assert.deepEqual(spin, [{ kind: 'spin', spin: { startAtMs: 1000 + OFFSET, landAtMs: 9000 + OFFSET, spinSeed: 5, targetId: 41, fakeOut: -1 } }]);
  const spinning = applyPublic(state, spin);
  assert.deepEqual(projectEvent(spinning, scheduled(-1), ctx), [], 'the same Spin again: no change');
  assert.deepEqual(projectEvent(spinning, scheduled(1), ctx), [{ kind: 'spin', spin: { startAtMs: 1000 + OFFSET, landAtMs: 9000 + OFFSET, spinSeed: 5, targetId: 41, fakeOut: 1 } }], 'the other side');
  // No fake-out (null), an older engine (none) or anything else: no field.
  for (const none of [null, undefined, 0, 2, '1']) {
    assert.ok(!('fakeOut' in (projectEvent(state, scheduled(none), ctx)[0] as { spin: PublicSpin }).spin), String(none));
  }
  assert.deepEqual(projectEvent(spinning, scheduled(null), ctx), [{ kind: 'spin', spin: { startAtMs: 1000 + OFFSET, landAtMs: 9000 + OFFSET, spinSeed: 5, targetId: 41 } }], 'a fake-out taken back is a change');
  const text = JSON.stringify([spin, projectEvent(state, scheduled(1), ctx)]);
  for (const key of ['"phase"', '"final"', '"drum"', '"to"']) assert.equal(text.includes(key), false, key);
});

test("a Spin carries its landing song from its start (D277, U206); a held Suspense doesn't; never drum's other fields", () => {
  const state = project(new JournalBuilder('g-spin-target').startRound().land(2).entries).state;
  const scheduled = (targetId: unknown, extra: object = {}) =>
    ({ v: PROTOCOL_VERSION, type: 'transition.scheduled', id: 't1', to: 41, drum: { removeId: 7, targetId, minLaps: 3 }, spinStartAtMs: 1000, landAtMs: 9000, spinSeed: 5, ...extra }) as unknown as ShowEvent;
  const spin = projectEvent(state, scheduled(41), ctx);
  assert.deepEqual(spin, [{ kind: 'spin', spin: { startAtMs: 1000 + OFFSET, landAtMs: 9000 + OFFSET, spinSeed: 5, targetId: 41 } }]);
  const spinning = applyPublic(state, spin);
  assert.equal(spinning.spin?.targetId, 41);
  assert.deepEqual(projectEvent(spinning, scheduled(41), ctx), [], 'the same Spin again: no change');
  const retargeted = projectEvent(spinning, scheduled(42), ctx);
  assert.deepEqual(retargeted, [{ kind: 'spin', spin: { startAtMs: 1000 + OFFSET, landAtMs: 9000 + OFFSET, spinSeed: 5, targetId: 42 } }], 're-sent with a new target');
  // Only a number goes out: a malformed or missing target leaves the field absent.
  for (const bad of [undefined, null, '41']) {
    assert.equal((projectEvent(state, scheduled(bad), ctx)[0] as { spin: PublicSpin }).spin.targetId, undefined, String(bad));
  }
  // A held Suspense: its landing isn't chosen yet, so no target; the braking transition.scheduled carries it.
  const suspense = { v: PROTOCOL_VERSION, type: 'suspense.started', id: 't1', fromSpin: true, to: 41, drum: { removeId: 7, targetId: 41, minLaps: 3 }, spinStartAtMs: 1000 } as unknown as ShowEvent;
  const holding = projectEvent(spinning, suspense, ctx);
  assert.deepEqual(holding, [{ kind: 'spin', spin: { startAtMs: 1000 + OFFSET, landAtMs: null } }]);
  const held = applyPublic(spinning, holding);
  assert.equal(held.spin?.targetId, undefined);
  const braking = projectEvent(held, scheduled(43, { id: 's1', landAtMs: 12_000 }), ctx);
  assert.deepEqual(braking, [{ kind: 'spin', spin: { startAtMs: 1000 + OFFSET, landAtMs: 12_000 + OFFSET, spinSeed: 5, targetId: 43 } }]);
  const all = [spin, retargeted, holding, braking];
  assert.deepEqual(forbiddenKeys(all), [], 'never drum, removeId, minLaps or to');
  const text = JSON.stringify(all);
  for (const key of ['"drum"', '"removeId"', '"minLaps"', '"to"']) assert.equal(text.includes(key), false, key);
});

test('a late journal upload does not stop a newer Spin; the landing it belongs to does', () => {
  const b = new JournalBuilder('g-late').startRound().land(2);
  const { state } = project(b.entries);
  const lastLanding = (b.entries.at(-1) as JournalEntry).atMs + OFFSET;
  const spinning = applyPublic(state, [{ kind: 'spin', spin: { startAtMs: lastLanding + 60_000, landAtMs: lastLanding + 68_000 } }]);
  b.land(1); // journalled before the Spin started, but uploaded only now
  const stale = b.entries.at(-1) as JournalEntry;
  b.nowMs += 60_000;
  b.land(1); // the Spin's own landing
  const own = b.entries.at(-1) as JournalEntry;
  const record = extendJournal(project(b.entries.slice(0, -2)).record, [stale]);
  const afterStale = applyPublic(spinning, projectEntry(spinning, stale, record, ctx));
  assert.notEqual(afterStale.spin, null, 'the newer Spin keeps turning');
  const afterOwn = projectEntry(afterStale, own, extendJournal(record, [own]), ctx);
  assert.ok(afterOwn.some((c) => c.kind === 'spin' && c.spin === null), 'its own landing stops it');
});

test("from the engine's state only the pause, the Interval and the rounded Game end go public", () => {
  const state = emptyPublicState('26');
  const step = PUBLIC_FEED.gameEndRoundingMs;
  const show = {
    v: PROTOCOL_VERSION,
    type: 'state',
    next: { songId: 7, title: 'Secret', artist: 'X' },
    possibleWinners: { line: [{ cardId: 12, lines: [0], completedBy: 7 }], bingo: [] },
    // The Desgraciat round's standing cards and the Futur's curve are the console's.
    standing: { count: 2, cardIds: [12, 34] },
    future: { lastStandingAt: 40, standingCurve: [10, 5, 2, 1] },
    phase: 'final',
    heat: 0.93,
    // A stalled audio clock (D284) is for the consoles and the preflight only.
    audioStalled: { sinceMs: 4000 },
    pause: { sinceMs: 5000, overlay: true },
    interval: { sinceMs: 0, nextRound: 4, guideEndMs: 600_000 },
    schedule: { roundEndMs: 123_456, gameEndMs: 10 * step + 0.4 * step - OFFSET, roundDriftSec: 3, gameDriftSec: 1 },
  } as unknown as ShowState;
  const made = projectEvent(state, show, ctx);
  assert.deepEqual(made, [
    { kind: 'pause', pause: { sinceMs: 5000 + OFFSET } },
    { kind: 'interval', interval: { nextRound: 4, sinceMs: OFFSET, guideEndMs: 600_000 + OFFSET } },
    { kind: 'gameEnd', gameEndMs: 10 * step },
  ]);
  assert.deepEqual(projectEvent(applyPublic(state, made), show, ctx), [], 'the same state again changes nothing');
  assert.deepEqual(forbiddenKeys(made), []);
});

test("the beat of the song heard goes public on the cloud's clock; the clock offset's small steps don't re-send it", () => {
  const show = (beat: unknown) =>
    ({ v: PROTOCOL_VERSION, type: 'state', pause: null, interval: null, schedule: { gameEndMs: 0 }, transition: null, suspense: null, beat }) as unknown as ShowState;
  const offsetBy = (ms: number): ProjectionContext => ({ toCloudMs: (t) => t + OFFSET + ms });
  const start = applyPublic(emptyPublicState('26'), [{ kind: 'gameEnd', gameEndMs: 0 }]);
  // A beat with fields this cloud doesn't know: only the three named go out.
  const heard = { bpm: 124, beatsPerBar: 4, downbeatAtMs: 10_000, songId: 7, nextDownbeatAtMs: 99 };
  const first = projectEvent(start, show(heard), ctx);
  assert.deepEqual(first, [{ kind: 'beat', beat: { bpm: 124, beatsPerBar: 4, downbeatAtMs: 10_000 + OFFSET } }]);
  const sent = applyPublic(start, first);
  assert.deepEqual(projectEvent(sent, show(heard), ctx), [], 'the same beat again changes nothing');

  // The offset steps down to a new smallest sample: under timeResendMs it stays, from there it goes.
  const step = CLOUD.timeResendMs;
  assert.equal(step, 10);
  assert.deepEqual(projectEvent(sent, show(heard), offsetBy(-(step - 1))), []);
  assert.deepEqual(projectEvent(sent, show(heard), offsetBy(step - 1)), []);
  assert.deepEqual(projectEvent(sent, show(heard), offsetBy(-step)), [{ kind: 'beat', beat: { bpm: 124, beatsPerBar: 4, downbeatAtMs: 10_000 + OFFSET - step } }]);
  // Compared with the last value sent: a slow drift goes once it adds up to the threshold.
  assert.deepEqual(projectEvent(sent, show({ ...heard, downbeatAtMs: 10_000 + 6 }), offsetBy(-2)), [], '4 ms off what phones have');
  assert.equal(projectEvent(sent, show({ ...heard, downbeatAtMs: 10_000 + 6 }), offsetBy(4)).length, 1, '10 ms off what phones have');
  // The engine's own re-anchor (a landing: its downbeat is the landAtMs, ahead) always goes.
  assert.deepEqual(projectEvent(sent, show({ ...heard, downbeatAtMs: 25_000 }), ctx), [{ kind: 'beat', beat: { bpm: 124, beatsPerBar: 4, downbeatAtMs: 25_000 + OFFSET } }]);

  // A new tempo or metre always goes, even on the same downbeat.
  assert.deepEqual(projectEvent(sent, show({ ...heard, bpm: 124.5 }), ctx), [{ kind: 'beat', beat: { bpm: 124.5, beatsPerBar: 4, downbeatAtMs: 10_000 + OFFSET } }]);
  assert.deepEqual(projectEvent(sent, show({ ...heard, beatsPerBar: 3 }), ctx), [{ kind: 'beat', beat: { bpm: 124, beatsPerBar: 3, downbeatAtMs: 10_000 + OFFSET } }]);

  // No song heard: the beat goes; a song again: it comes back.
  assert.deepEqual(projectEvent(sent, show(null), ctx), [{ kind: 'beat', beat: null }]);
  assert.deepEqual(projectEvent(sent, show(undefined), ctx), [{ kind: 'beat', beat: null }], 'an older engine has no beat');
  assert.deepEqual(projectEvent(start, show(null), ctx), []);
  // An older engine's state has no `beat` at all: nothing while phones have none, from a feed state stored before it too.
  const older = { v: PROTOCOL_VERSION, type: 'state', pause: null, interval: null, schedule: { gameEndMs: 0 }, transition: null, suspense: null } as unknown as ShowState;
  assert.deepEqual(projectEvent(start, older, ctx), []);
  const { beat: _, ...stored } = start;
  assert.deepEqual(projectEvent(stored, older, ctx), []);
  assert.deepEqual(projectEvent(stored, show(heard), ctx), first);
  assert.deepEqual(forbiddenKeys(first), []);
});

test("the Pausa's start and the Break's guide end: the clock offset's steps under timeResendMs don't re-send them; a real change goes at once (F31)", () => {
  const show = (pause: unknown, interval: unknown) =>
    ({ v: PROTOCOL_VERSION, type: 'state', pause, interval, schedule: { gameEndMs: 0 }, transition: null, suspense: null, beat: null }) as unknown as ShowState;
  const offsetBy = (ms: number): ProjectionContext => ({ toCloudMs: (t) => t + OFFSET + ms });
  const start = applyPublic(emptyPublicState('26'), [{ kind: 'gameEnd', gameEndMs: 0 }]);
  const step = CLOUD.timeResendMs;
  const under = [-1, -(step - 1), 1, step - 1];

  // A Pausa: the same engine Pausa through the offset's small steps stays as phones have it; from the tolerance on it goes.
  const paused = show({ sinceMs: 5000, overlay: true }, null);
  const pausing = applyPublic(start, projectEvent(start, paused, ctx));
  assert.deepEqual(pausing.pause, { sinceMs: 5000 + OFFSET });
  for (const ms of under) assert.deepEqual(projectEvent(pausing, paused, offsetBy(ms)), [], `the offset ${ms} ms off`);
  assert.deepEqual(projectEvent(pausing, paused, offsetBy(-step)), [{ kind: 'pause', pause: { sinceMs: 5000 + OFFSET - step } }]);
  // Its end and a new Pausa always go, whatever the offset did.
  assert.deepEqual(projectEvent(pausing, show(null, null), offsetBy(-1)), [{ kind: 'pause', pause: null }]);
  assert.deepEqual(projectEvent(pausing, show({ sinceMs: 65_000, overlay: true }, null), offsetBy(-1)), [{ kind: 'pause', pause: { sinceMs: 65_000 + OFFSET - 1 } }]);
  assert.deepEqual(projectEvent(start, paused, offsetBy(-1)), [{ kind: 'pause', pause: { sinceMs: 5000 + OFFSET - 1 } }], 'a Pausa starting');

  // A Break: the same through the offset's small steps.
  const inBreak = (guideEndMs: number, nextRound = 4) => show(null, { sinceMs: 0, nextRound, guideEndMs });
  const breaking = applyPublic(start, projectEvent(start, inBreak(600_000), ctx));
  assert.deepEqual(breaking.interval, { nextRound: 4, sinceMs: OFFSET, guideEndMs: 600_000 + OFFSET });
  for (const ms of under) assert.deepEqual(projectEvent(breaking, inBreak(600_000), offsetBy(ms)), [], `the offset ${ms} ms off`);
  assert.deepEqual(projectEvent(breaking, inBreak(600_000), offsetBy(-step)), [{ kind: 'interval', interval: { nextRound: 4, sinceMs: OFFSET - step, guideEndMs: 600_000 + OFFSET - step } }]);
  // The presenters move its end (F31): a minute later or earlier, or to a clock time, goes at once, the offset's step with it.
  for (const guideEndMs of [660_000, 540_000, 600_000 + 1000]) {
    assert.deepEqual(projectEvent(breaking, inBreak(guideEndMs), offsetBy(-(step - 1))), [{ kind: 'interval', interval: { nextRound: 4, sinceMs: OFFSET - (step - 1), guideEndMs: guideEndMs + OFFSET - (step - 1) } }], String(guideEndMs));
  }
  // A new next round on the same end, and the Break ending, always go.
  assert.deepEqual(projectEvent(breaking, inBreak(600_000, 5), offsetBy(-1)), [{ kind: 'interval', interval: { nextRound: 5, sinceMs: OFFSET - 1, guideEndMs: 600_000 + OFFSET - 1 } }]);
  assert.deepEqual(projectEvent(breaking, show(null, null), ctx), [{ kind: 'interval', interval: null }]);
  assert.deepEqual(projectEvent(start, show(null, null), offsetBy(-1)), [], 'no Pausa, no Break: nothing');
});

test("the Break's start reaches phones (Q38: their ring empties from it); an older engine's state without it still projects, and a later one adds it", () => {
  const show = (interval: unknown) =>
    ({ v: PROTOCOL_VERSION, type: 'state', pause: null, interval, schedule: { gameEndMs: 0 }, transition: null, suspense: null, beat: null }) as unknown as ShowState;
  const start = applyPublic(emptyPublicState('26'), [{ kind: 'gameEnd', gameEndMs: 0 }]);
  const older = applyPublic(start, projectEvent(start, show({ nextRound: 4, guideEndMs: 600_000 }), ctx));
  assert.deepEqual(older.interval, { nextRound: 4, guideEndMs: 600_000 + OFFSET }, 'no start: none invented');
  assert.deepEqual(projectEvent(older, show({ nextRound: 4, guideEndMs: 600_000 }), ctx), [], 'the same again changes nothing');
  const newer = projectEvent(older, show({ sinceMs: 420_000, nextRound: 4, guideEndMs: 600_000 }), ctx);
  assert.deepEqual(newer, [{ kind: 'interval', interval: { nextRound: 4, sinceMs: 420_000 + OFFSET, guideEndMs: 600_000 + OFFSET } }]);
  assert.deepEqual(projectEvent(applyPublic(older, newer), show({ sinceMs: 420_000, nextRound: 4, guideEndMs: 600_000 }), ctx), []);
});

test("an hour of NTP slewing the laptop's clock in a Pausa or a Break sends one change per timeResendMs of drift, not one per ms", () => {
  // The GameRoom's estimate (domain/clock.ts) from a `state` every LINK.stateEveryMs, with the laptop's clock running 500 ppm
  // fast (NTP's slew limit) over a steady 20 ms one-way delay: the offset steps down 1 ms every 2 s, 1,800 ms in the hour.
  const base = Date.UTC(2026, 11, 27, 21, 0, 0);
  const hourMs = 3_600_000;
  const ppm = 500;
  const driftMs = (hourMs * ppm) / 1e6;
  const step = CLOUD.timeResendMs;
  const run = (show: (atMs: number) => ShowState, onState?: (atMs: number, made: PublicChange[], at: ProjectionContext) => void) => {
    let offset: number | null = null;
    let state = applyPublic(emptyPublicState('26'), [{ kind: 'gameEnd', gameEndMs: 0 }]);
    let changes = 0;
    let worstMs = 0;
    for (let atMs = 0; atMs <= hourMs; atMs += LINK.stateEveryMs) {
      offset = nextClockOffset(offset, base + atMs + 20, base + Math.floor((atMs * (1e6 + ppm)) / 1e6));
      const at: ProjectionContext = { toCloudMs: (ms) => toCloudMs(ms, offset) };
      const event = show(atMs);
      const made = projectEvent(state, event, at);
      onState?.(atMs, made, at);
      if (made.length > 0) changes++;
      state = applyPublic(state, made);
      // Phones stay within the tolerance of where the projector is.
      const exact = event.pause ? at.toCloudMs(event.pause.sinceMs) : event.interval ? at.toCloudMs(event.interval.guideEndMs) : null;
      const sent = state.pause?.sinceMs ?? state.interval?.guideEndMs ?? null;
      if (exact !== null && sent !== null) worstMs = Math.max(worstMs, Math.abs(exact - sent));
    }
    return { changes, worstMs };
  };
  const state = (fields: object) =>
    ({ v: PROTOCOL_VERSION, type: 'state', pause: null, interval: null, schedule: { gameEndMs: 0 }, transition: null, suspense: null, beat: null, ...fields }) as unknown as ShowState;
  // One change per step would be 1 + 1,800; within the tolerance it is 1 + 180.
  const most = 1 + Math.ceil(driftMs / step);

  const pausa = run(() => state({ pause: { sinceMs: base - 60_000, overlay: true } }));
  assert.ok(pausa.changes <= most, `a Pausa: ${pausa.changes} changes`);
  assert.ok(pausa.changes >= most - 1, `a Pausa: ${pausa.changes} changes, the drift still reaches phones`);
  assert.ok(pausa.worstMs < step, `phones ${pausa.worstMs} ms off`);

  // A 20-minute Break the presenters move 5 minutes later at half past: that one goes on its own state, at once.
  const moveAtMs = hourMs / 2;
  const endMs = (atMs: number) => base + 20 * 60_000 + (atMs >= moveAtMs ? 5 * 60_000 : 0);
  let moved: { made: PublicChange[]; expected: PublicChange[] } | null = null;
  const inBreak = run(
    (atMs) => state({ interval: { sinceMs: base, nextRound: 3, guideEndMs: endMs(atMs) } }),
    (atMs, made, at) => {
      if (atMs === moveAtMs) moved = { made, expected: [{ kind: 'interval', interval: { nextRound: 3, sinceMs: at.toCloudMs(base), guideEndMs: at.toCloudMs(endMs(atMs)) } }] };
    },
  );
  assert.ok(inBreak.changes <= most + 1, `a Break: ${inBreak.changes} changes`);
  assert.ok(inBreak.worstMs < step, `phones ${inBreak.worstMs} ms off`);
  assert.ok(moved, 'the move was seen');
  const { made, expected } = moved as { made: PublicChange[]; expected: PublicChange[] };
  assert.deepEqual(made, expected, 'the new end goes on the state that carries it, exactly');
});

test("the engine's state never makes the announcements public: they come only from the journal's settings", () => {
  const show = { v: PROTOCOL_VERSION, type: 'state', pause: null, interval: null, schedule: { gameEndMs: 0 }, transition: null, suspense: null, beat: null, game: { announceWins: false, pace: 20 } } as unknown as ShowState;
  const start = applyPublic(emptyPublicState('26'), [{ kind: 'gameEnd', gameEndMs: 0 }]);
  assert.deepEqual(projectEvent(start, show, ctx), []);
});

test("the paced Check's events and its private claim fields never reach phones (D108, D123; U79)", () => {
  const state = applyPublic(emptyPublicState('26'), [{ kind: 'check', check: { round: 1, cardId: 12, kind: 'line', result: 'pending' } }]);
  const check = { claimId: 'cl-1', cardId: 12, kind: 'line', outcome: 'complete', row: 0, otherRows: [], startAtMs: 0, total: 4, revealed: [{ songId: 7, landed: true, atMs: 10, durationMs: 3000 }], auto: false, cue: null, reviewing: true };
  const events = [
    { v: PROTOCOL_VERSION, type: 'check.started', check },
    { v: PROTOCOL_VERSION, type: 'check.revealed', claimId: 'cl-1', index: 0, step: { songId: 7, landed: true, atMs: 10, durationMs: 3000 } },
    { v: PROTOCOL_VERSION, type: 'check.unrevealed', claimId: 'cl-1', index: 0, atMs: 15 },
    { v: PROTOCOL_VERSION, type: 'check.reviewing', claimId: 'cl-1', atMs: 20 },
    { v: PROTOCOL_VERSION, type: 'check.cue', claimId: 'cl-1', cue: 'pass', manual: true, atMs: 30 },
    { v: PROTOCOL_VERSION, type: 'celebration.started', celebration: { kind: 'line', round: 1, check } },
    {
      v: PROTOCOL_VERSION,
      type: 'state',
      pause: null,
      interval: null,
      schedule: { gameEndMs: 0 },
      transition: null,
      suspense: null,
      check,
      claims: [{ claimId: 'cl-1', cardId: 12, markedCard: [{ songId: 7, landed: true }], revealUntil: 3, cueNext: true, warnings: ['notSold'] }],
    },
  ] as unknown as ShowEvent[];
  for (const event of events) {
    // check.started on the Check phones already have: nothing new (the first one is in the test above).
    const made = projectEvent(state, event, ctx);
    assert.deepEqual(forbiddenKeys(made), [], event.type);
    if (event.type !== 'state') assert.deepEqual(made, [], `${event.type} changes nothing public`);
    else assert.equal(made.some((c) => c.kind === 'check'), false, "the state's Check stays the console's");
  }
});

test('phones show Pausa only with its overlay: during a round, a Check or a Celebration, not at the doors, in a break or at the end (D135)', () => {
  const show = (pause: unknown) => ({ v: PROTOCOL_VERSION, type: 'state', pause, interval: null, schedule: { gameEndMs: 0 }, transition: null, suspense: null }) as unknown as ShowState;
  const start = applyPublic(emptyPublicState('26'), [{ kind: 'gameEnd', gameEndMs: 0 }]);
  assert.deepEqual(projectEvent(start, show({ sinceMs: 100, overlay: false }), ctx), [], 'a Pausa in a break: phones stay as they are');
  const paused = projectEvent(start, show({ sinceMs: 100, overlay: true }), ctx);
  assert.deepEqual(paused, [{ kind: 'pause', pause: { sinceMs: 100 + OFFSET } }]);
  // The scene changes under Pausa (a Celebration ends in a break): the overlay goes, and phones with it.
  assert.deepEqual(projectEvent(applyPublic(start, paused), show({ sinceMs: 100, overlay: false }), ctx), [{ kind: 'pause', pause: null }]);
});

test("a state with nothing in flight stops the phones' Spin (Panic, a new round)", () => {
  const spinning = applyPublic(emptyPublicState('26'), [{ kind: 'spin', spin: { startAtMs: 1, landAtMs: 9 } }]);
  const show = (transition: unknown, suspense: unknown) =>
    ({ v: PROTOCOL_VERSION, type: 'state', pause: null, interval: null, schedule: { gameEndMs: 0 }, transition, suspense }) as unknown as ShowState;
  assert.ok(projectEvent(spinning, show(null, null), ctx).some((c) => c.kind === 'spin' && c.spin === null));
  assert.equal(projectEvent(spinning, show({ id: 't' }, null), ctx).some((c) => c.kind === 'spin'), false, 'a Spin in flight keeps turning');
  assert.equal(projectEvent(spinning, show(null, { id: 's' }), ctx).some((c) => c.kind === 'spin'), false, 'a Suspense keeps turning');
});

test('the shuffle goes public with its timing only', () => {
  const state = emptyPublicState('26');
  const shuffle = { v: PROTOCOL_VERSION, type: 'shuffle.scheduled', round: 2, kind: 'normal', startAtMs: 100, endAtMs: 6100, songCount: 77 } as unknown as ShowEvent;
  assert.deepEqual(projectEvent(state, shuffle, ctx), [{ kind: 'shuffle', shuffle: { round: 2, startAtMs: 100 + OFFSET, endAtMs: 6100 + OFFSET } }]);
});

test("the engine's Heat samples go public on the cloud's clock, its value and two times only (7 Dec: the phones' bulbs were always blue)", () => {
  const sample = { v: PROTOCOL_VERSION, type: 'heat.sample', value: 0.62, fromMs: 1000, toMs: 16000 } as unknown as ShowEvent;
  const changes = projectEvent(emptyPublicState('26'), sample, ctx);
  assert.deepEqual(changes, [{ kind: 'heat', heat: { value: 0.62, fromMs: 1000 + OFFSET, toMs: 16000 + OFFSET } }]);
  assert.deepEqual(applyPublic(emptyPublicState('26'), changes).heat, { value: 0.62, fromMs: 1000 + OFFSET, toMs: 16000 + OFFSET });
});

test("a new round drops the last round's Heat, so phones start it calm as the projector does; the same round's resume and a late upload keep it", () => {
  const b = new JournalBuilder('g-heat');
  b.startRound().land(3);
  const first = project(b.entries);
  const heatFromMs = b.nowMs;
  const hot = applyPublic(first.state, [{ kind: 'heat', heat: { value: 0.9, fromMs: heatFromMs, toMs: heatFromMs + 15_000 } }]);
  b.scene('interval', 2);
  b.startRound();
  const started = b.entries.findLast((e) => e.kind === 'round.started');
  assert.ok(started?.kind === 'round.started');
  const { record } = project(b.entries.slice(0, b.entries.indexOf(started) + 1));
  assert.ok(projectEntry(hot, started, record, ctx).some((c) => c.kind === 'heat' && c.heat === null), 'round 2 starts calm');
  // The same round resumed by hand keeps its Heat; an entry older than the Heat (a late upload) leaves it.
  const resumed = new JournalBuilder('g-heat').startRound().resume(1, 2).entries.findLast((e) => e.kind === 'round.resumed');
  assert.ok(resumed?.kind === 'round.resumed');
  assert.equal(projectEntry(hot, resumed, first.record, ctx).some((c) => c.kind === 'heat'), false);
  const late = { ...started, atMs: heatFromMs - 1000 - OFFSET };
  assert.equal(projectEntry(hot, late, record, ctx).some((c) => c.kind === 'heat'), false);
});

test('every other event is private', () => {
  const state = emptyPublicState('26');
  for (const type of ['journal.entry', 'engine.health', 'command.rejected', 'claim.opened', 'claim.decided', 'celebration.started', 'scene.changed', 'landing.undone']) {
    assert.deepEqual(projectEvent(state, { v: PROTOCOL_VERSION, type } as unknown as ShowEvent, ctx), [], type);
  }
});

test("a Game in a Break, rebuilt from its journal (L11, F73): the round after and the countdown's end, the presenters' or the plan's, as the engine works it out", () => {
  const plan = checkGamePlan({
    v: 3, edition: '26', title: 'Q', prizeReveal: 'perRound', sponsors: [],
    rounds: [1, 2, 3].map((number) => ({ number, kind: 'normal', line: [], bingo: [] })),
    schedule: { startAtMs: null, roundMinutes: 25, intervalMinutes: 3, throws: [{ afterRound: 2, minutes: 10 }] }, cheatSheet: { claimRules: [], specialRoundRules: [] },
  });
  assert.ok(plan.ok);
  const toBreak = (b: JournalBuilder) => {
    const bingo = b.claim(150, 'bingo');
    return b.scene('check').decide(bingo, 'valid').scene('celebration').scene('interval');
  };
  const b = toBreak(new JournalBuilder('g-break').cards('1-180').settings().startRound().land(10));
  const sinceMs = b.nowMs;
  assert.deepEqual(breakOfRecord(replayJournal(b.entries), plan.plan, ctx), { nextRound: 2, sinceMs: sinceMs + OFFSET, guideEndMs: sinceMs + 3 * 60_000 + OFFSET }, 'the plan\'s Interval');
  assert.deepEqual(breakOfRecord(replayJournal(b.entries), null, ctx), { nextRound: 2, sinceMs: sinceMs + OFFSET, guideEndMs: sinceMs + BREAK_GUIDE_SEC * 1000 + OFFSET }, 'no plan: the engine\'s guide');
  b.intervalEnd(sinceMs + 7 * 60_000);
  assert.deepEqual(breakOfRecord(replayJournal(b.entries), plan.plan, ctx), { nextRound: 2, sinceMs: sinceMs + OFFSET, guideEndMs: sinceMs + 7 * 60_000 + OFFSET }, "the presenters' end (F31), from the same start");
  // The Break after round 2 has a Throw planned: it is its length.
  const thrown = toBreak(b.startRound().land(10));
  assert.deepEqual(breakOfRecord(replayJournal(thrown.entries), plan.plan, ctx), { nextRound: 3, sinceMs: thrown.nowMs + OFFSET, guideEndMs: thrown.nowMs + 10 * 60_000 + OFFSET });
  // Not in a Break: nothing.
  assert.equal(breakOfRecord(replayJournal(thrown.startRound().entries), plan.plan, ctx), null);
  assert.equal(breakOfRecord(emptyRecord('g-new'), plan.plan, ctx), null);
});

test("Horari's timetable: its rows at once, a moved forecast only from scheduleMoveMs and at most every scheduleEveryMs, nothing from an older engine", () => {
  const MIN = 60_000;
  const night = (rounds: [number, number][], endMs: number, interval: unknown = null) =>
    ({
      v: PROTOCOL_VERSION,
      type: 'state',
      pause: null,
      interval,
      schedule: { gameEndMs: 0, night: { targetEndMs: 1, steeredEndMs: 2, steer: { paceFactor: 0.9, breakSec: 60 }, public: { rounds: rounds.map(([number, startMs]) => ({ number, startMs })), endMs } } },
      transition: null,
      suspense: null,
      beat: null,
    }) as unknown as ShowState;
  const at = (nowMs: number, scheduleSentAtMs: number | null): ProjectionContext => ({ ...ctx, nowMs, scheduleSentAtMs });
  const start = applyPublic(emptyPublicState('26'), [{ kind: 'gameEnd', gameEndMs: 0 }]);
  const schedules = (changes: PublicChange[]) => changes.filter((c) => c.kind === 'schedule');

  // An older engine: no `night`, nothing new for phones (they keep walking their own forecast).
  const older = { v: PROTOCOL_VERSION, type: 'state', pause: null, interval: null, schedule: { gameEndMs: 0 }, transition: null, suspense: null, beat: null } as unknown as ShowState;
  assert.deepEqual(schedules(projectEvent(start, older, at(0, null))), []);
  assert.equal(applyPublic(start, projectEvent(start, older, at(0, null))).schedule, undefined);

  // The first timetable goes at once, on the cloud's clock, without Auto's steer or the target.
  const first = projectEvent(start, night([[5, 10 * MIN], [6, 30 * MIN]], 100 * MIN), at(0, null));
  assert.deepEqual(schedules(first), [{ kind: 'schedule', schedule: { rounds: [{ number: 5, startMs: 10 * MIN + OFFSET }, { number: 6, startMs: 30 * MIN + OFFSET }], endMs: 100 * MIN + OFFSET } }]);
  assert.deepEqual(forbiddenKeys(first), []);
  assert.equal(JSON.stringify(first).includes('steer'), false);
  const sent = applyPublic(start, first);

  // Under a minute's move: nothing, however long since.
  assert.deepEqual(schedules(projectEvent(sent, night([[5, 10 * MIN + 59_000], [6, 30 * MIN]], 100 * MIN - 59_000), at(10 * MIN, 0))), []);
  // A minute or more, but within scheduleEveryMs of the last one sent: held back; from then on, it goes.
  const moved = night([[5, 11 * MIN], [6, 31 * MIN]], 101 * MIN);
  assert.deepEqual(schedules(projectEvent(sent, moved, at(PUBLIC_FEED.scheduleEveryMs - 1, 0))), []);
  assert.equal(schedules(projectEvent(sent, moved, at(PUBLIC_FEED.scheduleEveryMs, 0))).length, 1);
  // A round started (it leaves the list): at once, even right after the last one.
  const started = projectEvent(sent, night([[6, 30 * MIN + 1000]], 100 * MIN), at(1000, 0));
  assert.deepEqual(schedules(started), [{ kind: 'schedule', schedule: { rounds: [{ number: 6, startMs: 30 * MIN + 1000 + OFFSET }], endMs: 100 * MIN + OFFSET } }]);
  // A Break beginning: at once with any change, even a small one.
  const breakOn = projectEvent(sent, night([[5, 10 * MIN + 5000], [6, 30 * MIN]], 100 * MIN, { sinceMs: 0, nextRound: 5, guideEndMs: 10 * MIN }), at(1000, 0));
  assert.equal(schedules(breakOn).length, 1);
  assert.deepEqual(schedules(projectEvent(sent, night([[5, 10 * MIN], [6, 30 * MIN]], 100 * MIN, { sinceMs: 0, nextRound: 5, guideEndMs: 10 * MIN }), at(1000, 0))), [], 'nothing changed: nothing');
  // The night over (no timetable): null, at once.
  const over = { ...older, schedule: { gameEndMs: 0, night: null } } as unknown as ShowState;
  assert.deepEqual(schedules(projectEvent(sent, over, at(1000, 0))), [{ kind: 'schedule', schedule: null }]);
  assert.deepEqual(schedules(projectEvent(start, over, at(1000, 0))), [], 'none before, none now');
  // The clock offset's steps never send it.
  assert.deepEqual(schedules(projectEvent(sent, night([[5, 10 * MIN], [6, 30 * MIN]], 100 * MIN), { ...at(10 * MIN, 0), toCloudMs: (t) => t + OFFSET - 7 })), []);
});

test("a realistic night's timetable changes: a forecast re-steered every state, rows at each round, within the write budget", () => {
  // 12 rounds over about 4 h, a state every LINK.stateEveryMs. The engine's forecast wanders ±3 min around its end each
  // round (a Check, a long intro), its per-second jitter under a few seconds. Count the schedule changes phones get.
  const MIN = 60_000;
  const startMs = Date.UTC(2026, 11, 27, 17, 0);
  let state = applyPublic(emptyPublicState('26'), [{ kind: 'gameEnd', gameEndMs: 0 }]);
  let sentAtMs: number | null = null;
  let count = 0;
  const stepMs = 1000; // one state a second is plenty to count changes (LINK.stateEveryMs is the most)
  for (let t = 0; t < 4 * 60 * MIN; t += stepMs) {
    const nowMs = startMs + t;
    const round = Math.min(12, 1 + Math.floor(t / (20 * MIN)));
    const wander = Math.round(3 * MIN * Math.sin(t / (7 * MIN)) + 4000 * Math.sin(t / 1700));
    const rounds = Array.from({ length: 12 - round }, (_, i) => ({ number: round + 1 + i, startMs: startMs + (round + i) * 20 * MIN + wander }));
    const show = { v: PROTOCOL_VERSION, type: 'state', pause: null, interval: null, schedule: { gameEndMs: 0, night: { targetEndMs: 0, steeredEndMs: 0, steer: null, public: { rounds, endMs: startMs + 232 * MIN + wander } } }, transition: null, suspense: null, beat: null } as unknown as ShowState;
    const changes = projectEvent(state, show, { toCloudMs: (ms) => ms, nowMs, scheduleSentAtMs: sentAtMs }).filter((c) => c.kind === 'schedule');
    if (changes.length) {
      count += 1;
      sentAtMs = nowMs;
      state = applyPublic(state, changes);
    }
  }
  assert.ok(count >= 12, `every round's start at least (${count})`);
  assert.ok(count <= 200, `a few hundred at most: ${count} stored rows and broadcasts in 4 h`);
});
