// The cheat sheet's content model: prize bundles (headline prizes first) with sponsors per round, rules, the
// fixed parts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APP_CHECKLIST } from '@quina/protocol';
import { SAMPLE_PLAN } from '../../../../../packages/ui/fixtures/plan.ts';
import { cheatRound, cheatSheetModel, type CheatSheetCopy } from '../../../../admin/logic/cheatsheet.ts';
import { CHEAT_SHEET_COPY } from '../../../../admin/strings.ts';
import { SETUP_CHECKS } from '../../../../../packages/ui/setup-checklist.ts';

const COPY: CheatSheetCopy = { keys: [{ keys: '→', action: 'Següent' }], wiiReminder: 'Wii', checklist: ['Carregador'] };

test('every round with both bundles, their sponsors and the special flag', () => {
  const m = cheatSheetModel(SAMPLE_PLAN, COPY);
  assert.equal(m.title, SAMPLE_PLAN.title);
  assert.equal(m.rounds.length, 8);
  const r1 = m.rounds[0];
  assert.equal(r1.label, 'Quina 1');
  assert.equal(r1.special, false);
  assert.deepEqual(r1.prizes.map((p) => [p.kind, p.label, p.items.length]), [
    ['line', 'Premi de línia', 2],
    ['bingo', 'Premi de quina', 7],
  ]);
  // The club's small things are one prize (as the real plan's; the user, 5 Dec 2026), with no sponsor: the Line's first,
  // so its headline when none is set.
  assert.deepEqual(r1.prizes[0].items[0], { title: 'Ampolla de vi, fuet i neules', detail: null, sponsor: null, headline: true });
  assert.deepEqual(r1.prizes[1].items.map((i) => i.headline), [true, ...Array(6).fill(false)]);
  assert.deepEqual(m.rounds[7].prizes[1].items.slice(0, 3).map((i) => [i.title, i.headline]), [
    ['Pernil', true],
    ['Planxa de cuina', true],
    ['Trencaclosques', false],
  ]);
  assert.deepEqual(m.rounds[6].prizes[1].items[0], { title: 'Televisor', detail: '50 polzades', sponsor: '[Patrocinador 2]', headline: true });
  assert.equal(m.rounds[6].special, true);
  // By name: the special rounds have no number, and the normal rounds after them count only the normal ones.
  assert.deepEqual(m.rounds.map((r) => r.label), ['Quina 1', 'Quina 2', 'Quina 3', 'Quina 4', 'Quina del Desgraciat', 'Quina 5', 'Quina Especial', 'Quina 6']);
  assert.equal(m.hasSpecialRound, true);
  assert.deepEqual(m.claimRules, SAMPLE_PLAN.cheatSheet.claimRules);
  assert.deepEqual(m.specialRoundRules, SAMPLE_PLAN.cheatSheet.specialRoundRules);
  assert.equal(m.keys, COPY.keys);
});

test('every prize of every round is on the sheet, each with its sponsor, and every sponsor is named', () => {
  const m = cheatSheetModel(SAMPLE_PLAN, COPY);
  const listed = m.rounds.flatMap((r) => r.prizes.flatMap((p) => p.items.map((i) => `${r.number}|${p.kind}|${i.title}|${i.detail}|${i.sponsor}`)));
  const name = (id: string | null) => SAMPLE_PLAN.sponsors.find((s) => s.id === id)?.name ?? null;
  const planned = SAMPLE_PLAN.rounds.flatMap((r) =>
    (r.kind === 'desgraciat' ? (['bingo'] as const) : (['line', 'bingo'] as const)).flatMap((kind) => r[kind].map((p) => `${r.number}|${kind === 'bingo' && r.kind === 'desgraciat' ? 'standing' : kind}|${p.title}|${p.detail}|${name(p.sponsorId)}`)),
  );
  assert.equal(listed.length, planned.length);
  assert.deepEqual([...listed].sort(), [...planned].sort(), 'no prize dropped, none added');
  const onSheet = new Set([...m.rounds.flatMap((r) => r.prizes.flatMap((p) => p.items.map((i) => i.sponsor))), ...m.otherSponsors]);
  for (const s of SAMPLE_PLAN.sponsors) assert.ok(onSheet.has(s.name), `${s.name} is thanked`);
  assert.deepEqual(m.otherSponsors, ['[Patrocinador 16]'], 'the money donor, which no prize names');
});

test('without sponsors that give no prize, no such list', () => {
  const plan = structuredClone(SAMPLE_PLAN);
  plan.sponsors = plan.sponsors.filter((s) => s.id !== 'patrocinador-16');
  assert.deepEqual(cheatSheetModel(plan, COPY).otherSponsors, []);
  assert.deepEqual(cheatSheetModel(null, COPY).otherSponsors, []);
});

test('a round without prizes says so with an empty bundle; a prize without a sponsor has none', () => {
  const plan = structuredClone(SAMPLE_PLAN);
  plan.rounds[0].line = [];
  plan.rounds[0].bingo[0].sponsorId = null;
  const r = cheatRound(plan, plan.rounds[0]);
  assert.deepEqual(r.prizes[0].items, []);
  assert.equal(r.prizes[1].items[0].sponsor, null);
});

test('special-round rules only when a special round is planned', () => {
  const plan = structuredClone(SAMPLE_PLAN);
  for (const r of plan.rounds) r.kind = 'normal';
  const m = cheatSheetModel(plan, COPY);
  assert.equal(m.hasSpecialRound, false);
  assert.deepEqual(m.specialRoundRules, []);
});

test('without a plan, only the fixed parts', () => {
  const m = cheatSheetModel(null, COPY);
  assert.equal(m.title, 'Quina Musical');
  assert.deepEqual(m.rounds, []);
  assert.deepEqual(m.checklist, ['Carregador']);
});

test("Admin's copy has the laptop keys, the Wii reminder and the whole setup checklist", () => {
  const keys = CHEAT_SHEET_COPY.keys.map((k) => k.keys).join(' ');
  for (const key of ['→', '←', 'Espai', 'S', 'Esc', '+', 'A', '0–4', '[']) assert.ok(keys.includes(key), `key ${key}`);
  assert.ok(!CHEAT_SHEET_COPY.keys.some((k) => k.keys === 'D' || k.keys === 'H'), "no debug keys on the night's sheet (whats-left 7.2)");
  assert.ok(!CHEAT_SHEET_COPY.keys.some((k) => k.keys === 'L'), 'no L: «Bloquejar el ritme» is gone (Q35)');
  assert.match(CHEAT_SHEET_COPY.keys.find((k) => k.keys === 'A')?.action ?? '', /^Avança sol/, "A is «Avança sol», the toggle's own words (Q35)");
  assert.match(CHEAT_SHEET_COPY.keys.find((k) => k.keys.startsWith('→'))?.action ?? '', /teclat obert/, '→ is refused while a keypad is open (Q33)');
  assert.match(CHEAT_SHEET_COPY.wiiReminder, /portàtil/);
  assert.ok(!CHEAT_SHEET_COPY.keys.some((k) => k.keys === 'M'), "no «Música d'espera» key: the show page has none (D366)");
  assert.ok(CHEAT_SHEET_COPY.checklist.some((line) => /codi de recuperació/.test(line)), 'note the resume code at each Shuffle');
});

test("the printed «Abans de començar» is the Mac app's «Preparació», word for word, plus its blanks (Q26)", () => {
  assert.equal(CHEAT_SHEET_COPY.checklist.length, APP_CHECKLIST.length);
  APP_CHECKLIST.forEach((id, i) => assert.ok(CHEAT_SHEET_COPY.checklist[i]!.startsWith(SETUP_CHECKS[id].text), id));
  assert.match(CHEAT_SHEET_COPY.checklist[APP_CHECKLIST.indexOf('address')]!, /: _+$/, 'a blank for the address');
  assert.match(CHEAT_SHEET_COPY.checklist[APP_CHECKLIST.indexOf('resumeCode')]!, /: Q__ _+$/, 'a blank for the code');
  for (const line of CHEAT_SHEET_COPY.checklist) assert.doesNotMatch(line, /menú ›/, '«menú de la consola ›» (Q1)');
});

test("the Xuleta and the console's «Guió de la nit» share one source (D634, Q20 a): the keys, the special rules, the money-only sponsors", async () => {
  const { S: CONSOLE } = await import('../../../../console/strings.ts');
  const { SHOW_KEYS, specialRoundRules, moneySponsorNames } = await import('../../../../../packages/ui/night-sheet.ts');
  assert.equal(CHEAT_SHEET_COPY.keys, SHOW_KEYS);
  assert.equal(CONSOLE.showKeys, SHOW_KEYS);
  const plan = { rounds: [{ kind: 'normal', line: [], bingo: [] }], sponsors: [{ id: 'a', name: 'Forn', logo: null }], cheatSheet: { claimRules: [], specialRoundRules: ['Només especials.'] } } as never;
  assert.deepEqual(specialRoundRules(plan), [], 'no special round planned: no special rules');
  assert.deepEqual(moneySponsorNames(plan), ['Forn']);
});
