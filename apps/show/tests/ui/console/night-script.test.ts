// «Guió de la nit» (NightScript): the facts it takes from the plan, the part it opens on, whom to thank, and its words,
// whose button names are the console's own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkGamePlan, type GamePlan } from '@quina/protocol';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { SAMPLE_PLAN } from '../../../../../packages/ui/fixtures/plan.ts';
import { moneySponsors } from '../../../../../packages/ui/plan.ts';
import { flowOf } from '../../../../../packages/ui/flow.ts';
import { SCRIPT_PARTS, lineParts, nightFacts, partNow, thanksFor } from '../../../../console/logic/night-script.ts';
import { SCRIPT, scriptBlocks } from '../../../../console/script-text.ts';
import { S } from '../../../../console/strings.ts';

/** This year's real plan, as the organizers have it in git. */
const night = (): GamePlan => {
  const check = checkGamePlan(JSON.parse(readFileSync(new URL('../../../../../data/editions/2026.plan.json', import.meta.url), 'utf8')));
  assert.ok(check.ok);
  return check.plan;
};
const textOf = (plan: GamePlan | null): string =>
  SCRIPT_PARTS.flatMap((part) => scriptBlocks(part, nightFacts(plan), plan).flatMap((b) => [b.title, ...b.lines])).join('\n');

test("2026's night from its plan: ten Quines and the two special rounds, the sides and the throw", () => {
  const plan = night();
  const facts = nightFacts(plan);
  assert.ok(facts);
  assert.deepEqual([facts.quines, facts.total], [10, 12]);
  assert.deepEqual(facts.sides, [{ side: 1, from: 1, to: 5 }, { side: 2, from: 6, to: 10 }]);
  assert.deepEqual([facts.desgraciatSide, facts.specialSide], [1, 2]);
  const said = textOf(plan).replaceAll('\u00a0', ' ');
  assert.match(said, /Juguem 10 quines, el Desgraciat i l'Especial: 12 en total\./);
  assert.match(said, /Cartró normal: cara 1, Quines 1–5; cara 2, Quines 6–10\./);
  assert.match(said, /Cartró especial: cara 1, el Desgraciat; cara 2, l'Especial\./);
  assert.match(said, /A la Quina 6, que girin el cartró: cara 2\./);
  assert.match(said, /Només al descans de després del Desgraciat \(10 minuts\)\./);
});

test("the plan's rules, edited in Admin, are the script's: the claim rules where someone claims, the special round's at the end", () => {
  const plan = night();
  const edited = { ...plan, cheatSheet: { claimRules: ['Norma nova.'], specialRoundRules: ['Norma especial.'] } };
  const lines = (part: 'claim' | 'end') => scriptBlocks(part, nightFacts(edited), edited).flatMap((b) => b.lines);
  assert.ok(lines('claim').includes('Norma nova.'));
  assert.ok(lines('end').includes('Norma especial.'));
});

test('with no plan, every part still has its steps and nothing is undefined or null', () => {
  for (const part of SCRIPT_PARTS) assert.ok(scriptBlocks(part, null, null).every((b) => b.lines.length > 0), part);
  for (const plan of [null, SAMPLE_PLAN, night()]) assert.doesNotMatch(textOf(plan), /undefined|null|NaN|object/);
});

test("every button it names is one the console has, in the console's words", () => {
  const known = JSON.stringify(S);
  // What isn't a button: what people shout, and the script's own tab.
  const others = ['Línia!', 'Quina!', SCRIPT.tabs.round, S.numpad.submit([])];
  for (const [, name] of textOf(night()).matchAll(/«([^»]+)»/g)) assert.ok(known.includes(name) || others.includes(name), `«${name}»`);
});

test('it opens on the moment the show is in', () => {
  const at = (name: string) => {
    const { state } = FIXTURES[name]!(Date.now());
    return partNow(state, flowOf(state), SAMPLE_PLAN);
  };
  assert.deepEqual(
    ['before', 'play', 'check', 'interval', 'desgraciat', 'after'].map((name) => [name, at(name)]),
    [['before', 'welcome'], ['play', 'round'], ['check', 'claim'], ['interval', 'break'], ['desgraciat', 'desgraciat'], ['after', 'end']],
  );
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
