// Line names (comandes ADR 0011): the cases of @comandes/domain's test/line-name.test.ts at 6aebd48, ported to
// node:test, so the mirror in line-name.ts keeps comandes's rule to the letter.
import assert from 'node:assert/strict';
import test from 'node:test';
import { countedLineName, lineNameFor, type NamedEntry, orderLineName, resolveLineName, suggestPlural } from './line-name.ts';

const [pernil, formatge, single] = ['var_pernil', 'var_formatge', 'var_single'];
const [ginebra, rom, tonica, fanta, doble] = ['opt_ginebra', 'opt_rom', 'opt_tonica', 'opt_fanta', 'opt_doble'];
const name = (one: string, other: string) => ({ one, other });

const bikini: NamedEntry = {
  name: 'Bikini',
  lineName: name('Bikini', 'Bikinis'),
  variants: [
    { id: pernil, name: 'Pernil', lineName: name('Bikini de pernil', 'Bikinis de pernil') },
    { id: formatge, name: 'Formatge' },
  ],
  optionGroups: [],
  combinations: [],
};

const combinat: NamedEntry = {
  name: 'Combinat',
  lineName: name('Combinat', 'Combinats'),
  variants: [{ id: single, name: 'Combinat' }],
  optionGroups: [
    {
      options: [
        { id: ginebra, name: 'Ginebra', lineName: name('Combinat de ginebra', 'Combinats de ginebra') },
        { id: rom, name: 'Rom', lineName: name('Combinat de rom', 'Combinats de rom') },
      ],
    },
    { options: [{ id: tonica, name: 'Tònica' }, { id: fanta, name: 'Fanta Taronja' }] },
    { options: [{ id: doble, name: 'Doble' }] },
  ],
  combinations: [{ optionIds: [ginebra, tonica], lineName: name('Gintònic', 'Gintònics') }, { optionIds: [rom] }],
};

test('resolveLineName takes the variant’s name, and the product’s when the variant has none', () => {
  assert.deepEqual(resolveLineName(bikini, { variantId: pernil, optionIds: [] }), {
    lineName: name('Bikini de pernil', 'Bikinis de pernil'),
    otherPicks: [],
    level: 'variant',
  });
  assert.deepEqual(resolveLineName(bikini, { variantId: formatge, optionIds: [] }), {
    lineName: name('Bikini', 'Bikinis'),
    otherPicks: ['Formatge'],
    level: 'product',
  });
});

test('resolveLineName prefers a named combination, then a named option, and lists what the name doesn’t say', () => {
  assert.deepEqual(resolveLineName(combinat, { variantId: single, optionIds: [ginebra, tonica, doble] }), {
    lineName: name('Gintònic', 'Gintònics'),
    otherPicks: ['Doble'],
    level: 'combination',
  });
  assert.deepEqual(resolveLineName(combinat, { variantId: single, optionIds: [rom, fanta] }), {
    lineName: name('Combinat de rom', 'Combinats de rom'),
    otherPicks: ['Fanta Taronja'],
    level: 'option',
  });
});

test('resolveLineName skips combinations without a name and never shows a single variant', () => {
  const result = resolveLineName(combinat, { variantId: single, optionIds: [rom] });
  assert.equal(result.level, 'option');
  assert.deepEqual(result.otherPicks, []);
});

test('resolveLineName falls back to the product’s name, with no plural of its own', () => {
  const plain: NamedEntry = { name: 'Bikini', variants: [{ id: pernil, name: 'Pernil' }], optionGroups: [], combinations: [] };
  assert.deepEqual(resolveLineName(plain, { variantId: pernil, optionIds: [] }), {
    lineName: name('Bikini', 'Bikini'),
    otherPicks: [],
    level: 'product',
  });
});

test('resolveLineName wins a tie by list order and a bigger match by score', () => {
  const entry: NamedEntry = {
    ...combinat,
    combinations: [
      { optionIds: [ginebra], lineName: name('A', 'As') },
      { optionIds: [tonica], lineName: name('B', 'Bs') },
      { variantId: single, optionIds: [ginebra], lineName: name('C', 'Cs') },
    ],
  };
  assert.equal(resolveLineName(entry, { variantId: single, optionIds: [ginebra, tonica] }).lineName.one, 'C');
  assert.equal(resolveLineName(entry, { optionIds: [ginebra, tonica] }).lineName.one, 'A');
});

test('orderLineName reads a line’s snapshot, or makes one for lines placed before line names', () => {
  assert.deepEqual(
    orderLineName({ kind: 'menuEntry', productName: 'Birra', variantName: 'Estrella', options: [], lineName: name('Estrella', 'Estrelles'), otherPicks: [] }),
    { lineName: name('Estrella', 'Estrelles'), otherPicks: [] },
  );
  assert.deepEqual(orderLineName({ kind: 'menuEntry', productName: 'Combinat', options: [{ name: 'Rom' }, { name: 'Tònica' }] }), {
    lineName: name('Combinat', 'Combinat'),
    otherPicks: ['Rom', 'Tònica'],
  });
  assert.deepEqual(orderLineName({ kind: 'customAmount', description: 'Got trencat' }), {
    lineName: name('Got trencat', 'Got trencat'),
    otherPicks: [],
  });
});

test('countedLineName reads «Estrella», «2 Estrelles», and «2 × …» without a plural of its own', () => {
  const estrella = name('Estrella', 'Estrelles');
  assert.equal(countedLineName(1, estrella), 'Estrella');
  assert.equal(countedLineName(2, estrella), '2 Estrelles');
  assert.equal(countedLineName(3, name('Patates xips', 'Patates xips')), '3 × Patates xips');
  assert.equal(lineNameFor(1, estrella), 'Estrella');
  assert.equal(lineNameFor(0, estrella), 'Estrelles');
});

test('suggestPlural follows the regular Catalan rules', () => {
  const cases: readonly (readonly [string, string])[] = [
    ['Estrella', 'Estrelles'],
    ['Aigua', 'Aigües'],
    ['Birra', 'Birres'],
    ['Vaca', 'Vaques'],
    ['Truita', 'Truites'],
    ['Coca-Cola', 'Coca-Coles'],
    ['Coca-Cola Zero', 'Coca-Coles Zero'],
    ['Gintònic', 'Gintònics'],
    ['Combinat', 'Combinats'],
    ['Cartró normal', 'Cartrons normals'],
    ['Bikini de pernil', 'Bikinis de pernil'],
    ['Bikini de pernil i formatge', 'Bikinis de pernil i formatge'],
    ['Barreja de fruits secs', 'Barreges de fruits secs'],
    ['Taça de cava', 'Taces de cava'],
    ['Patates xips', 'Patates xips'],
    ['Aquarius', 'Aquarius'],
    ['Refresc', 'Refrescos'],
    ['Vi blanc', 'Vis blancs'],
    ['Entrepà de fuet', 'Entrepans de fuet'],
    ['Cafè', 'Cafès'],
    ['  Clara ', 'Clares'],
  ];
  for (const [singular, plural] of cases) assert.equal(suggestPlural(singular), plural, singular);
});
