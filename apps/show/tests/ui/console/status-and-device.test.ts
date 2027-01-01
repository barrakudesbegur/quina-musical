// The header (connections, alerts, Heat, round on screen), the toasts, and this device's settings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { looksUnpaired, consoleAlert, heatPercent, linksOf, headerRound, playedCount, wiiLink } from '../../../../console/logic/status.ts';
import { SentLog, dismissToast, holdToasts, isOwnRejection, liveToasts, pushToast, releaseToasts, shownToasts, type Toast } from '../../../../console/logic/toasts.ts';
import { consoleLinkFor, normalizeLabel, resolveLabel, resolveTheme } from '../../../../console/logic/device.ts';
import { claimKind, prizeRevealOf, roundPrizes, winnersByRound, celebrationWinners, songTitleOf } from '../../../../console/logic/show-data.ts';
import { SAMPLE_PLAN } from '../../../../../packages/ui/fixtures/plan.ts';
import { PROTOCOL_VERSION, roundOnScreen, type OutOfPlayFields } from '@quina/protocol';

/** The same state from an engine that sends no `outOfPlay` (worked out from its scene, its intro and its Break). */
const older = <T extends OutOfPlayFields>(s: T): Omit<T, 'outOfPlay'> => {
  const { outOfPlay: _sent, ...rest } = s;
  return rest;
};
import { S } from '../../../../console/strings.ts';

test('age of the last state in a disconnected console, including early clock corrections and long gaps', () => {
  for (const [ms, age] of [[-50, '0 s'], [59999, '59 s'], [60000, '1 min'], [3599999, '59 min'], [3600000, '1 h']] as const) {
    assert.equal(S.offline.age(ms).replaceAll('\u00a0', ' '), 'Dades de fa ' + age);
  }
});

const NOW = 1_800_000_000_000;

test('links: relay and show are real, the rest unknown for now', () => {
  assert.deepEqual(linksOf(true, true), { relay: 'up', show: 'up', cloud: 'unknown', feed: 'unknown', wii: 'unknown' });
  assert.equal(linksOf(true, false).show, 'down');
  assert.equal(linksOf(false, false).show, 'unknown', 'without the relay the show page cannot be known');
});

test('the Wii link: up when connected, down only when a connected remote went away, otherwise unknown', () => {
  assert.equal(linksOf(true, true, 'connected').wii, 'up');
  assert.equal(linksOf(true, true, 'lost').wii, 'down');
  assert.equal(linksOf(true, true, 'disconnected').wii, 'unknown', 'optional: none yet is no alarm');
  assert.equal(linksOf(true, true, 'connecting').wii, 'unknown');
  assert.equal(linksOf(true, true, 'unsupported').wii, 'unknown', 'a tablet: the remote pairs with the laptop');
  assert.equal(wiiLink('connected'), 'up');
});

test('the alert names the most serious failure first', () => {
  assert.equal(consoleAlert({ connected: false, showOnline: false, hasState: true, status: 'playing' }), 'disconnected');
  assert.equal(consoleAlert({ connected: true, showOnline: false, hasState: true, status: 'playing' }), 'showOffline');
  assert.equal(consoleAlert({ connected: true, showOnline: true, hasState: false, status: null }), 'waiting');
  assert.equal(consoleAlert({ connected: true, showOnline: true, hasState: true, status: 'locked' }), 'locked');
  assert.equal(consoleAlert({ connected: true, showOnline: true, hasState: true, status: 'hold' }), null);
  assert.equal(consoleAlert({ connected: true, showOnline: false, hasState: false, status: null, unpaired: true }), 'unpaired');
});

test("a stopped audio clock (D284) is the alert while the show page is on, and gives way to the link's failures", () => {
  const on = { connected: true, showOnline: true, hasState: true, status: 'playing', audioStalled: true } as const;
  assert.equal(consoleAlert(on), 'audioStalled');
  assert.equal(consoleAlert({ ...on, status: 'locked' }), 'audioStalled', 'the show is stuck either way');
  assert.equal(consoleAlert({ ...on, audioStalled: false }), null);
  assert.equal(consoleAlert({ ...on, showOnline: false }), 'showOffline', 'a closed show page: its last report is stale');
  assert.equal(consoleAlert({ ...on, connected: false }), 'disconnected');
  const stalled = FIXTURES.audioStalled(NOW).state;
  assert.ok(stalled.audioStalled && stalled.audioStalled.sinceMs < NOW, 'the fixture: stalled since before now');
  assert.ok(!/Chrome|coreaudiod|Terminal/.test(S.alerts.audioStalled), "the Mac app's show, not Chrome's (D348)");
  assert.ok(/tota sola.*partida continua on era.*Si torna a passar.*reinicieu-lo/s.test(S.alerts.audioStalled), 'what the app does by itself, then what a person does if it comes back');
});

test('Heat as a whole percentage', () => {
  assert.equal(heatPercent(0.71), 71);
  assert.equal(heatPercent(1.4), 100);
  assert.equal(heatPercent(-1), 0);
  assert.equal(heatPercent(null), null);
  assert.equal(heatPercent(Number.NaN), null);
});

test('round on screen (protocol roundOnScreen): none before the night, the introduced one at its intro, the round in play', () => {
  const before = FIXTURES.before(NOW).state;
  const play = FIXTURES.play(NOW).state;
  const intro = FIXTURES.desgraciatIntro(NOW).state;
  const desgraciat = FIXTURES.desgraciat(NOW).state;
  for (const shape of [(s: typeof play) => s, older]) {
    assert.equal(roundOnScreen(shape(before), SAMPLE_PLAN), null);
    assert.deepEqual(roundOnScreen(shape(play), SAMPLE_PLAN), { number: 3, kind: 'normal' });
    // The Desgraciat round, at its intro and in play: the header reads "Desgraciat", its short name (D251).
    assert.deepEqual(roundOnScreen(shape(intro), SAMPLE_PLAN), { number: 5, kind: 'desgraciat' });
  }
  // An older engine's intro: the intro's round, whatever the engine's round still is.
  const start = { ...older(FIXTURES.roundStart(NOW).state), intro: { round: 7, kind: 'special' as const, sinceMs: NOW } };
  assert.deepEqual(roundOnScreen(start, SAMPLE_PLAN), { number: 7, kind: 'special' });
  // The header names them with no number ("Quina Especial", not "Quina 7 · especial").
  assert.equal(S.round({ number: 7, kind: 'special' }, SAMPLE_PLAN), 'Quina Especial');
  const round = roundOnScreen(desgraciat, SAMPLE_PLAN);
  assert.ok(round);
  assert.equal(S.roundShort(round, SAMPLE_PLAN), 'Desgraciat');
  assert.equal(S.round(round, SAMPLE_PLAN), 'Quina del Desgraciat');
  assert.equal(S.roundShort({ number: 7, kind: 'special' }, SAMPLE_PLAN), 'Quina Especial', 'the other rounds keep their names');
  assert.equal(S.round({ number: 3, kind: 'normal' }, SAMPLE_PLAN), 'Quina 3');
  // After the Desgraciat round 5, round 6 is Quina 5; without a plan, its plan number.
  assert.equal(S.round({ number: 6, kind: 'normal' }, SAMPLE_PLAN), 'Quina 5');
  assert.equal(S.round({ number: 6, kind: 'normal' }, null), 'Quina 6');
  assert.equal(S.menu.subtitle('Tauleta', S.round({ number: 6, kind: 'normal' }, SAMPLE_PLAN)), 'Tauleta · Quina 5', 'no total (D305)');
  assert.equal(S.menu.subtitle(null, null), '');
  assert.deepEqual(headerRound(null, SAMPLE_PLAN), { round: null, upcoming: false });
});

test("the header's round: «Quina Musical» before the night and after it (D365), the round on screen otherwise", () => {
  for (const name of ['afterMusic', 'before'] as const) {
    const s = FIXTURES[name](NOW).state;
    for (const state of [s, older(s)]) assert.deepEqual(headerRound(state, SAMPLE_PLAN), { round: null, upcoming: false }, name);
  }
  const play = FIXTURES.play(NOW).state;
  assert.deepEqual(headerRound(play, SAMPLE_PLAN), { round: { number: 3, kind: 'normal' }, upcoming: false });
  assert.equal(S.header.noRound, 'Quina Musical');
});

test("out of play (F73) the header names only the round to come: in the Break the round after, at the next round's intro that round (F51, F52, F67)", () => {
  const brk = FIXTURES.interval(NOW).state;
  assert.equal(brk.scene, 'interval');
  for (const state of [brk, older(brk)]) {
    assert.deepEqual(headerRound(state, SAMPLE_PLAN), { round: { number: brk.interval!.nextRound, kind: 'normal' }, upcoming: true });
  }
  assert.notEqual(headerRound(brk, SAMPLE_PLAN).round?.number, brk.round.number, 'not the round that just ended');
  const next = FIXTURES.intervalDesgraciat(NOW).state;
  for (const state of [next, older(next)]) assert.deepEqual(headerRound(state, SAMPLE_PLAN), { round: { number: 5, kind: 'desgraciat' }, upcoming: true }, 'its kind from the plan');
  const intro = FIXTURES.desgraciatIntro(NOW).state;
  for (const state of [intro, older(intro)]) assert.deepEqual(headerRound(state, SAMPLE_PLAN), { round: { number: 5, kind: 'desgraciat' }, upcoming: true });
  // In play the header names the round in play, with its meter and count: its Shuffle, its songs, its Celebrations.
  for (const name of ['play', 'shuffle', 'celebration', 'celebrationBingo', 'check'] as const) {
    const s = FIXTURES[name](NOW).state;
    for (const state of [s, older(s)]) assert.deepEqual(headerRound(state, SAMPLE_PLAN), { round: { number: s.round.number, kind: s.round.kind }, upcoming: false }, name);
  }
});

test('toasts: bounded, expire, dismiss', () => {
  const t = (id: number, untilMs: number): Toast => ({ id, tone: 'error', text: String(id), detail: null, untilMs });
  let list = pushToast([], t(1, 10), 2);
  list = pushToast(list, t(2, 20), 2);
  list = pushToast(list, t(3, 30), 2);
  assert.deepEqual(list.map((x) => x.id), [2, 3]);
  assert.deepEqual(liveToasts(list, 25).map((x) => x.id), [3]);
  assert.equal(liveToasts(list, 5), list, 'unchanged list when nothing expired');
  assert.deepEqual(dismissToast(list, 3).map((x) => x.id), [2]);
});

test('toasts wait behind an open dialog and show, for their full time, when it closes', () => {
  const t = (id: number, untilMs: number | null): Toast => ({ id, tone: 'error', text: String(id), detail: null, untilMs });
  const list = [t(1, 10), t(2, null)];
  assert.deepEqual(shownToasts(list).map((x) => x.id), [1], 'a waiting toast is not on screen');
  assert.deepEqual(liveToasts(list, 50).map((x) => x.id), [2], 'a waiting toast never expires');
  const held = holdToasts(list);
  assert.ok(held.every((x) => x.untilMs === null), 'a dialog opening holds the ones already showing too');
  assert.equal(holdToasts(held), held, 'unchanged when all already wait');
  const back = releaseToasts(held, 4000);
  assert.deepEqual(back.map((x) => x.untilMs), [4000, 4000]);
  assert.equal(shownToasts(back), back);
  assert.equal(releaseToasts(back, 9000), back, 'unchanged when none waits');
});

test('only this console’s rejections are toasted', () => {
  const sent = new SentLog(2);
  sent.remember('a');
  sent.remember('b');
  sent.remember('c');
  const rej = (reqId: string | null) => ({ v: PROTOCOL_VERSION, type: 'command.rejected' as const, reqId, cmd: 'next', reason: 'busy' as const });
  assert.equal(isOwnRejection(rej('a'), sent), false, 'forgotten after the bound');
  assert.equal(isOwnRejection(rej('c'), sent), true);
  assert.equal(isOwnRejection(rej('someone-else'), sent), false);
  assert.equal(isOwnRejection(rej(null), sent), true);
});

test('device label: cleaned, ?label= wins and is stored once', () => {
  assert.equal(normalizeLabel('  Mòbil   admin ', 24), 'Mòbil admin');
  assert.equal(normalizeLabel('   ', 24), null);
  assert.equal(normalizeLabel('x'.repeat(40), 24), 'x'.repeat(24));
  assert.deepEqual(resolveLabel('Tauleta', null, 24), { label: 'Tauleta', store: true });
  assert.deepEqual(resolveLabel('Tauleta', 'Tauleta', 24), { label: 'Tauleta', store: false });
  assert.deepEqual(resolveLabel(null, 'Mòbil admin', 24), { label: 'Mòbil admin', store: false });
  assert.deepEqual(resolveLabel('', null, 24), { label: null, store: false });
});

test('theme from storage', () => {
  assert.equal(resolveTheme('dark', 'light'), 'dark');
  assert.equal(resolveTheme('neon', 'light'), 'light');
  assert.equal(resolveTheme(null, 'light'), 'light');
  assert.equal(resolveTheme('light', 'light', 'dark'), 'dark', "a demo URL's ?theme= wins");
  assert.equal(resolveTheme('dark', 'light', 'neon'), 'dark');
});

test('the LAN link for another device is this origin’s /console/ with the label, never localhost', () => {
  assert.equal(consoleLinkFor('http://192.168.43.10:5174', 'Mòbil admin'), 'http://192.168.43.10:5174/console/?label=M%C3%B2bil+admin');
  assert.equal(consoleLinkFor('http://localhost:5174', 'Mòbil admin'), null);
  assert.equal(consoleLinkFor('http://127.0.0.1:5174', 'x'), null);
  assert.equal(consoleLinkFor('http://[::1]:5174', 'x'), null);
  assert.equal(consoleLinkFor('not a url', 'x'), null);
});

test('no line names who started the last Spin (the user, F15: «Últim gir» was useless, and lied)', () => {
  assert.equal('lastSpinBy' in S.nowPlaying, false);
});

test("round prize bundles from the plan, in the organizers' order with none highlighted (D536), or why not", () => {
  assert.deepEqual(roundPrizes(null, 1), { status: 'noPlan' });
  assert.deepEqual(roundPrizes(SAMPLE_PLAN, 99), { status: 'noRound', number: 99 });
  const r = roundPrizes(SAMPLE_PLAN, 7);
  assert.equal(r.status, 'ok');
  if (r.status === 'ok') {
    assert.equal(r.prizes.kind, 'special');
    assert.equal(r.prizes.line[0].sponsor, null, "the club's own: «Ampolla de vi, fuet i neules», one prize");
    assert.equal(r.prizes.line[1].sponsor, 'Forn del poble');
    assert.deepEqual(r.prizes.bingo.map((p) => p.title).slice(0, 2), ['Televisor', 'Jersei']);
    assert.equal(r.prizes.bingo.length, SAMPLE_PLAN.rounds[6].bingo.length);
  }
  const plan = structuredClone(SAMPLE_PLAN);
  plan.rounds[0].bingo = [{ ...plan.rounds[0].bingo[1], title: 'Tassa' }, { ...plan.rounds[0].bingo[0], title: 'Pernil' }];
  const unsorted = roundPrizes(plan, 1);
  assert.deepEqual(unsorted.status === 'ok' && unsorted.prizes.bingo.map((p) => p.title), ['Tassa', 'Pernil'], "the plan's order, whatever is marked headline");
});

test('whether phones may see a round\'s prizes: the plan\'s reveal setting over the engine\'s reveals', () => {
  const state = { prizes: { revealed: [{ round: 3, by: 'intro' as const }, { round: 5, by: 'presenters' as const }] } };
  assert.equal(prizeRevealOf(SAMPLE_PLAN, { prizes: { revealed: [] } }, 1), 'secret');
  assert.equal(prizeRevealOf(SAMPLE_PLAN, state, 1), 'revealed');
  assert.equal(prizeRevealOf(SAMPLE_PLAN, state, 2), 'revealed');
  assert.equal(prizeRevealOf(SAMPLE_PLAN, { prizes: { revealed: [{ round: 1, by: 'intro' }] } }, 1), 'revealed');
  assert.equal(prizeRevealOf(SAMPLE_PLAN, state, 3), 'revealed');
  assert.equal(prizeRevealOf(SAMPLE_PLAN, state, 4), 'secret');
  const secret = { ...SAMPLE_PLAN, prizeReveal: 'allSecret' as const };
  assert.equal(prizeRevealOf(secret, state, 1), 'secret');
  assert.equal(prizeRevealOf(secret, state, 3), 'secret', 'allSecret ignores intro reveals');
  assert.equal(prizeRevealOf(secret, state, 5), 'revealed');
  // «Tots públics»: every round revealed, so the tab never offers «Revelar premis».
  const open = { ...SAMPLE_PLAN, prizeReveal: 'allPublic' as const };
  assert.deepEqual(SAMPLE_PLAN.rounds.map((r) => prizeRevealOf(open, { prizes: { revealed: [] } }, r.number)), SAMPLE_PLAN.rounds.map(() => 'revealed'));
  assert.equal(prizeRevealOf(null, state, 1), 'unknown');
  assert.equal(prizeRevealOf(SAMPLE_PLAN, {}, 1), 'unknown', 'an engine that does not report reveals');
});

test('winners: grouped by round, latest first; a Celebration’s own', () => {
  const s = FIXTURES.celebration(NOW).state;
  const groups = winnersByRound(s.winners ?? []);
  assert.deepEqual(groups.map((g) => g.round), [3, 2, 1]);
  assert.deepEqual(groups[1].winners.map((w) => w.kind), ['line', 'bingo']);
  assert.deepEqual(celebrationWinners(s.winners ?? [], s.celebration ?? null).map((w) => w.cardId), [123]);
  assert.deepEqual(celebrationWinners(s.winners ?? [], null), []);
});

test('song titles come from the snapshot first', () => {
  const s = FIXTURES.play(NOW).state;
  assert.equal(songTitleOf(7, s, null), 'Boig Per Tu');
  assert.equal(songTitleOf(74, s, null), 'Waka Waka');
  assert.equal(songTitleOf(999, s, null), null);
  assert.equal(songTitleOf(null, s, null), null);
});

test('a Claim is what the show is at, so the claim pad never asks «Línia o Quina» (F13)', () => {
  const s = FIXTURES.play(NOW).state;
  assert.equal(claimKind(s), 'line', 'before the round\'s Line is won');
  assert.equal(claimKind({ ...s, round: { ...s.round, lineConfirmed: true } }), 'bingo', 'after it');
  assert.equal(claimKind({ ...s, cards: { ...s.cards, climbingTo: 'bingo' } }), 'bingo');
  assert.equal(claimKind(null), 'line');
  // In a Line's Celebration, a late Line on the same landing shares the prize (game-rules › Ties).
  assert.equal(claimKind(FIXTURES.celebration(NOW).state), 'line');
  assert.equal(claimKind(FIXTURES.celebrationBingo(NOW).state), 'bingo');
  // In a Check, «+ Candidat» adds a card for the prize on screen (D110), whatever the round is at.
  const check = FIXTURES.check(NOW).state;
  assert.equal(claimKind({ ...check, round: { ...check.round, lineConfirmed: true } }), 'line', 'a Check of a Line (one from the Line\'s Celebration)');
  assert.equal(claimKind({ ...check, check: check.check && { ...check.check, kind: 'bingo' } }), 'bingo');
  assert.equal(S.numpad.title('line'), 'Han cantat línia');
  assert.equal(S.numpad.title('bingo'), 'Han cantat quina');
  assert.equal(S.numpad.title('standing'), 'Últim cartró dempeus');
  assert.equal('kinds' in S.numpad, false, 'no Línia / Quina choice');
});

test('an unpaired device is told so: connected, silent relay, after the grace, not on the laptop itself', () => {
  const base = { connected: true, heardClients: false, hasState: false, hostname: '192.168.43.20', connectedForMs: 4000, graceMs: 3000 };
  assert.equal(looksUnpaired(base), true);
  assert.equal(looksUnpaired({ ...base, connectedForMs: 1000 }), false, 'within the grace');
  assert.equal(looksUnpaired({ ...base, heardClients: true }), false, 'the relay talks: paired');
  assert.equal(looksUnpaired({ ...base, hostname: 'localhost' }), false, 'the laptop needs no token');
  assert.equal(looksUnpaired({ ...base, hostname: '127.0.0.1' }), false);
});

test("the round's played songs under its name in the header (the user's F29): its counted landings while it is in play, none out of play (F73, F67)", () => {
  const play = FIXTURES.play(NOW).state;
  assert.equal(playedCount(play, SAMPLE_PLAN), play.queue.position + 1);
  const back = { ...play, queue: { ...play.queue, position: play.queue.position - 1 } };
  assert.equal(playedCount(back, SAMPLE_PLAN), play.queue.position, 'Back takes one off');
  const won = FIXTURES.celebrationBingo(NOW).state;
  assert.equal(playedCount(won, SAMPLE_PLAN), won.queue.position + 1, 'its Celebration: still in play');
  for (const name of ['before', 'roundStart', 'interval', 'intervalDesgraciat', 'afterMusic']) {
    const s = FIXTURES[name](NOW).state;
    for (const state of [s, older(s)]) assert.equal(playedCount(state, SAMPLE_PLAN), null, name);
  }
  assert.equal(playedCount(null, SAMPLE_PLAN), null);
  assert.deepEqual([S.header.played(1), S.header.played(12)], ['1 cançó', '12 cançons']);
});
