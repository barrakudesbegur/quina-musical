// «Guió de la nit» (NightScript): the facts it takes from the plan, the part it opens on, whom to thank, and its words,
// whose button names are the console's own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkGamePlan, type GamePlan } from '@quina/protocol';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { SAMPLE_PLAN } from '../../../../../packages/ui/fixtures/plan.ts';
import { readPrintedCardTypes } from '../../../../../packages/ui/data/card-types.ts';
import { moneySponsors, roundSponsors } from '../../../../../packages/ui/plan.ts';
import { flowOf } from '../../../../../packages/ui/flow.ts';
import { GUIDE_TABS, SCRIPT_PARTS, announcements, guideTab, lineParts, nightFacts, prizeRound, sayMoment, thanksFor, thanksIn, turnTo } from '../../../../console/logic/night-script.ts';
import { ANNOUNCE, SCRIPT, sayNow, scriptBlocks, turnCard } from '../../../../console/script-text.ts';
import { S } from '../../../../console/strings.ts';

/** This year's real plan, as the organizers have it in git. */
const night = (): GamePlan => {
  const check = checkGamePlan(JSON.parse(readFileSync(new URL('../../../../../data/editions/2026.plan.json', import.meta.url), 'utf8')));
  assert.ok(check.ok);
  return check.plan;
};
/** The printed cards' types, as the laptop serves them. */
const TYPES = readPrintedCardTypes(JSON.parse(readFileSync(new URL('../../../../cards/dist/card-types.json', import.meta.url), 'utf8')));
const textOf = (plan: GamePlan | null): string =>
  SCRIPT_PARTS.flatMap((part) => scriptBlocks(part, nightFacts(plan, TYPES ?? []), plan).flatMap((b) => [b.title, ...b.lines])).join('\n');

test("2026's night from its plan: ten Quines and the two special rounds, the sides and the throw", () => {
  const plan = night();
  const facts = nightFacts(plan, TYPES ?? []);
  assert.ok(facts);
  assert.deepEqual([facts.quines, facts.total], [10, 12]);
  assert.deepEqual(facts.sides, [{ side: 1, name: 'Quines 1–5', from: 1, to: 5 }, { side: 2, name: 'Quines 6–10', from: 6, to: 10 }]);
  assert.deepEqual([facts.desgraciatSide, facts.specialSide], ['Desgraciat', 'Especial']);
  const said = textOf(plan).replaceAll('\u00a0', ' ');
  assert.match(said, /Juguem 10 quines, el Desgraciat i l'Especial: 12 en total\./);
  assert.match(said, /Cartró normal: per un costat, «Quines 1–5»; per l'altre, «Quines 6–10»\./);
  assert.match(said, /Cartró especial: per un costat, «Desgraciat»; per l'altre, «Especial»\./);
  assert.match(said, /Només al descans de després del Desgraciat \(10 minuts\)\./);
});

test("the special round's rules, edited in Admin, are the script's; the claim rules stay on the printed sheet (D461)", () => {
  const plan = night();
  const edited = { ...plan, cheatSheet: { claimRules: ['Norma nova.'], specialRoundRules: ['Norma especial.'] } };
  const lines = (part: 'claim' | 'end') => scriptBlocks(part, nightFacts(edited, TYPES ?? []), edited).flatMap((b) => b.lines);
  assert.ok(!lines('claim').includes('Norma nova.'));
  assert.ok(lines('end').includes('Norma especial.'));
});

test('with no plan, every part still has its steps and nothing is undefined or null', () => {
  for (const part of SCRIPT_PARTS) assert.ok(scriptBlocks(part, null, null).every((b) => b.lines.length > 0), part);
  for (const plan of [null, SAMPLE_PLAN, night()]) assert.doesNotMatch(textOf(plan), /undefined|null|NaN|object/);
});

test("every button it names is one the console has, in the console's words", () => {
  const known = JSON.stringify(S);
  // What isn't a button: what people shout, and the script's own tab.
  const others = ['Línia!', 'Quina!', 'Quines 1–5', 'Quines 6–10', 'Desgraciat', 'Especial', S.numpad.submit([]), S.interval.prizes('Quina 1')];
  for (const [, name] of textOf(night()).matchAll(/«([^»]+)»/g)) assert.ok(known.includes(name) || others.includes(name), `«${name}»`);
});

test('it opens on «Horari», then on the tab it was left on in this session', () => {
  assert.equal(guideTab(null), 'hours', 'a new session');
  for (const id of GUIDE_TABS) assert.equal(guideTab(id), id);
  assert.equal(guideTab('a tab of an older build'), 'hours');
});

test('the private guide uses the live prize round by default and remembers the Premis tab', () => {
  assert.equal(guideTab('prizes'), 'prizes');
  assert.equal(prizeRound(null, null), 1);
  for (const [scene, round] of [['before', 1], ['play', 3], ['interval', 4], ['celebrationStanding', 5]] as const) {
    assert.equal(prizeRound(FIXTURES[scene](1000).state, SAMPLE_PLAN), round, scene);
  }
  const last = FIXTURES.after(1000).state;
  assert.equal(prizeRound(last, SAMPLE_PLAN), last.round.number);
});

test('2026 baskets use the agreed thanks in the script and projector, with Desgraciat sixth', () => {
  const plan = night();
  const expected = [
    'croack villas-begur', 'brava-social-media cales-begur', 'ivan-gastronomic ricard-cuadrado',
    'garatge-mediterra', 'ajuntament-begur', 'pintures-vicens-costa eva-oller', 'do2 finestres-reylo',
    'installacions-poch construccions-bolivar', 'domus la-bionda', 'fusteria-pascual recutrans',
    'la-havana casa-begur', 'p-martin-llamas carles-ponsati',
  ];
  for (const [i, ids] of expected.entries()) {
    const group = ids.split(' ');
    assert.deepEqual(thanksIn(plan, i + 1), group.map((id) => plan.sponsors.find((s) => s.id === id)?.name));
    assert.deepEqual(roundSponsors(plan, i + 1).slice(-group.length).map((s) => s.id), group);
  }
  assert.equal(roundSponsors(plan, 6)[0]?.id, 'begur-green');
});

test('every money-only sponsor is thanked once across the night, each in its round', () => {
  const plan = night();
  const normals = plan.rounds.filter((r) => r.kind === 'normal').map((r) => thanksFor('round', plan, r.number));
  const named = [...normals, thanksFor('desgraciat', plan, null), thanksFor('end', plan, null)].flatMap((t) => t?.names ?? []);
  assert.deepEqual(named.toSorted(), moneySponsors(plan).map((s) => s.name).toSorted());
  assert.equal(thanksFor('round', plan, null)?.round.number, 1, 'at the doors, Quina 1');
  assert.equal(thanksFor('round', plan, 6)?.round.number, 7, 'during the Desgraciat, the Quina after it');
  assert.equal(thanksFor('claim', plan, 1), null);
});

test('the names in «» are cut out to be drawn heavier, and the words stay whole', () => {
  const line = 'Al menú, «Cartrons venuts» i «Afegeix».';
  assert.deepEqual(lineParts(line).filter((p) => p.name).map((p) => p.text), ['«Cartrons venuts»', '«Afegeix»']);
  assert.equal(lineParts(line).map((p) => p.text).join(''), line);
});

/** What the left column says at a fixture's moment, on this plan. */
const saysAt = (name: string, plan: GamePlan) => {
  const { state } = FIXTURES[name]!(Date.now());
  const moment = sayMoment(state, flowOf(state), plan);
  return moment ? sayNow(moment, nightFacts(plan, TYPES ?? []), plan) : null;
};
const introOf = (number: number) => {
  const plan = night();
  return sayNow({ at: 'intro', round: plan.rounds[number - 1]! }, nightFacts(plan, TYPES ?? []), plan);
};
const plain = (lines: readonly string[] | undefined) => (lines ?? []).join('\n').replaceAll('\u00a0', ' ');

test('the left column says what each intro needs: how to play in Quina 1, the specials their rules, the rest nothing', () => {
  assert.match(plain(introOf(1)?.lines), /Juguem 10 quines[^]*Cartró normal[^]*blat de moro/);
  assert.match(plain(saysAt('openingWelcome', night())?.lines), /^Avisos de cançons amb la pantalla apagada · Ajustos → Notificacions$/m);
  assert.match(plain(introOf(6)?.lines), /tothom dret/);
  assert.match(plain(introOf(12)?.lines), /Només compten els cartrons especials\./);
  for (const round of [2, 3, 4, 5, 7, 8, 9, 10, 11]) assert.equal(introOf(round), null, `round ${round}`);
});

test("Quina 6's intro, and no other, says to turn the card over, by the side's printed name", () => {
  const plan = night();
  assert.deepEqual(plan.rounds.map((r) => turnTo(nightFacts(plan, TYPES ?? []), plan, r.number)).map((side) => side && turnCard(side)), [
    null, null, null, null, null, null, 'Que girin el cartró! Ara toca «Quines 6–10».', null, null, null, null, null,
  ]);
});

test('the Breaks: the throw after the Desgraciat, a surprise; the sold cards only before the rounds of the special card', () => {
  const plan = night();
  const after = (number: number) => plain(sayNow({ at: 'break', after: plan.rounds[number - 1]!, next: plan.rounds[number]! }, nightFacts(plan, TYPES ?? []), plan)?.lines);
  assert.match(after(6), /sorpresa[^]*llenceu!/);
  assert.equal(after(3), 'Digueu a quina hora tornem.\nPoseu la tauleta a carregar.');
  for (const round of [3, 5, 6, 11]) assert.match(after(round), /Poseu la tauleta a carregar\.$/, `the charger, last, after round ${round}`);
  assert.match(after(5), /al més exacte possible/);
  assert.match(after(11), /última hora/);
});

test('the throw is a surprise: nothing they explain to the room names it', () => {
  const plan = night();
  for (const round of [1, 6, 12]) assert.doesNotMatch(plain(introOf(round)?.lines), /llançament|llenceu/i);
  for (const part of ['welcome', 'round', 'desgraciat', 'end'] as const) assert.doesNotMatch(scriptBlocks(part, nightFacts(plan, TYPES ?? []), plan).flatMap((b) => b.lines).join(' '), /llançament|llenceu/i, part);
  assert.doesNotMatch(Object.values(ANNOUNCE.text).join(' '), /llançament/i);
});

test('no text the presenters see says «cara»: the cards do not (the user, 17 Dec 2026)', () => {
  const words = /(^|[^\p{L}])cares?([^\p{L}]|$)/iu;
  const plan = night();
  const says = [textOf(plan), textOf(null), ...plan.rounds.map((r) => plain(introOf(r.number)?.lines)), ...Object.values(ANNOUNCE.text), turnCard('Quines 6–10')];
  for (const text of says) assert.doesNotMatch(text, words);
  const source = readFileSync(new URL('../../../../console/strings.ts', import.meta.url), 'utf8').replace(/\/\*[^]*?\*\/|\/\/.*$/gm, '');
  assert.doesNotMatch(source, words);
});

test('the announcements, by the clock: each at its time, the next one marked until two minutes after it, the past ones gone by', () => {
  const start = Date.UTC(2026, 11, 27, 17);
  const at = (minBefore: number) => announcements(start, start - minBefore * 60_000).map((a) => a.state);
  assert.deepEqual(at(90), ['next', 'later', 'later', 'later', 'later', 'later']);
  assert.deepEqual(at(59), ['next', 'later', 'later', 'later', 'later', 'later'], 'a minute late, still the one to make');
  assert.deepEqual(at(40), ['past', 'past', 'next', 'later', 'later', 'later']);
  assert.deepEqual(at(0), ['past', 'past', 'past', 'past', 'past', 'past']);
  assert.equal(announcements(start, start)[0]!.atMs, start - 3_600_000);
  assert.ok(announcements(null, start).every((a) => a.atMs === null && a.state === 'later'));
});

test('it speaks at the intros, the Break, the last Celebration and the end; never in play, a Check or a Line (the doors have their announcements)', () => {
  const spoken = (name: string) => saysAt(name, SAMPLE_PLAN) !== null;
  assert.deepEqual(['before', 'desgraciatIntro', 'interval', 'after'].map(spoken), [false, true, true, true]);
  assert.deepEqual(['play', 'check', 'celebration', 'celebrationBingo', 'shuffle', 'roundStart'].map(spoken), [false, false, false, false, false, false]);
  const { state } = FIXTURES.celebrationBingo!(Date.now());
  const last = { ...state, lastRound: true };
  assert.deepEqual(sayMoment(last, flowOf(last), SAMPLE_PLAN), { at: 'goodbye' });
});

test("the words beside the buttons are the dialog's own", () => {
  const plan = night();
  const dialog = textOf(plan);
  for (const round of [1, 6, 12]) for (const line of introOf(round)!.lines) assert.ok(dialog.includes(line), line);
});

test('a round thanks its money-only sponsors, after its prizes', () => {
  assert.deepEqual(thanksIn(night(), 1), thanksFor('round', night(), 1)?.names);
  assert.deepEqual(thanksIn(null, 1), []);
});
