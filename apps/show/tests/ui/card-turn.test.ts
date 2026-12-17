// The round everyone turns their card over for (packages/ui/data/card-turn.ts): from the plan's sides, with the
// headings printed on the card.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cardTurn } from '../../../../packages/ui/data/card-turn.ts';
import { readPrintedCardTypes } from '../../../../packages/ui/data/card-types.ts';

const read = (path: string): unknown => JSON.parse(readFileSync(new URL(`../../../../${path}`, import.meta.url), 'utf8'));
const TYPES = readPrintedCardTypes(read('apps/cards/dist/card-types.json'));
assert.ok(TYPES);
const types = TYPES;
type Rounds = Parameters<typeof cardTurn>[0];

test("2026's plan and printed cards: Quina 6 alone, after the Desgraciat, by its printed heading", () => {
  const { rounds } = read('data/editions/2026.plan.json') as { rounds: Rounds };
  const turns = rounds.filter((r) => cardTurn(rounds, r.number, types)).map((r) => r.number);
  assert.deepEqual(turns, [7]);
  assert.deepEqual(cardTurn(rounds, 7, types), { color: '#cfe8ff', from: 'Quines 1–5', to: 'Quines 6–10' });
});

test('it follows the plan, not a fixed round; a plan without sides never turns', () => {
  const rounds: Rounds = [{ number: 1, kind: 'normal' }, { number: 2, kind: 'special', side: 2 }, { number: 3, kind: 'normal', side: 2 }, { number: 4, kind: 'normal', side: 2 }];
  assert.deepEqual([1, 2, 3, 4, 5].map((n) => cardTurn(rounds, n, types)?.to ?? null), [null, null, 'Quines 6–10', null, null]);
  assert.equal(cardTurn(rounds.map(({ number, kind }) => ({ number, kind })), 3, types), null);
  assert.equal(cardTurn(rounds, 3, []), null, 'card-types.json not read: no heading to name');
});
