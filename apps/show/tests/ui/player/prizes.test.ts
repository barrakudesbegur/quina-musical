// The Premis drawer (D244): which round it opens on, the selector's steps, a bundle's parts (P2), the sponsors' logos
// on the prizes, and the demo's made-up logos.
import { readFileSync } from 'node:fs';
import { financialSponsors } from '../../../../../packages/ui/edition-thanks.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyPublicState, type PublicState } from '../../../../player/feed/public.ts';
import { DemoFeed } from '../../../../player/feed/demo-feed.ts';
import { prizeContents, prizesStartRound, stepRound } from '../../../../player/logic/prizes.ts';
import { prizeBadge } from '../../../../../packages/ui/components/sticker-zoom.ts';
import { CLUB_SPONSOR_ID, planOf, prizeRounds, viewPlan } from '../../../../player/logic/view.ts';
import { SAMPLE_PLAN } from '../../../../../packages/ui/fixtures/plan.ts';
import { checkGamePlan, publicPlan } from '../../../../../packages/ui/plan.ts';
import { S } from '../../../../player/strings.ts';

test('itemised prize details keep their order and quantities, prose stays intact', () => {
  assert.deepEqual(prizeContents('Torró · 2 ampolles de vi · Samarreta de Barrakudes'), ['Torró', '2 ampolles de vi', 'Samarreta de Barrakudes']);
  for (const text of [null, '', 'Tractament capil·lar', 'Joc, tassa i moneder', 'Val de 10 € · ']) assert.deepEqual(prizeContents(text), []);
});

const playing = (patch: Partial<PublicState> = {}): PublicState => ({
  ...emptyPublicState('26'),
  gameId: 'g',
  scene: 'play',
  link: { online: true, sinceMs: 0 },
  rounds: [{ number: 3, kind: 'normal', startedAtMs: 0, lineConfirmed: false, ended: false, landings: [] }],
  ...patch,
});
const PUBLIC = publicPlan(SAMPLE_PLAN, [1, 2, 3]);
/** The strings the bundle no longer shows. */
const PRIZE_STRINGS = ['prizeCount', 'prizesAlso'];

test('the drawer opens on the round Horari asked for, else the round in focus, else the first', () => {
  const rounds = prizeRounds(PUBLIC, playing());
  assert.equal(prizesStartRound(rounds, 6, 3), 6, 'Horari asked for Quina 6');
  assert.equal(prizesStartRound(rounds, undefined, 3), 3, 'the round being played');
  assert.equal(prizesStartRound(rounds, 42, 3), 3, 'a round the plan lacks falls back');
  assert.equal(prizesStartRound(rounds, undefined, null), 1, 'before the night: the first planned round');
  assert.equal(prizesStartRound([], undefined, 3), null, 'no plan, no round');
});

test('‹ and › step through the planned rounds and stop at the ends', () => {
  const rounds = prizeRounds(PUBLIC, playing());
  assert.equal(stepRound(rounds, 3, 1), 4);
  assert.equal(stepRound(rounds, 3, -1), 2);
  assert.equal(stepRound(rounds, 1, -1), null, 'nothing before the first');
  assert.equal(stepRound(rounds, 8, 1), null, 'nothing after the last');
  assert.equal(stepRound(rounds, 42, 1), null);
});

test("a bundle on the page: every prize in the organizers' order, none set apart, no count (the user, 4 Dec 2026)", () => {
  const quina = prizeRounds(PUBLIC, playing())[2].lines[1];
  const planned = SAMPLE_PLAN.rounds[2].bingo;
  assert.deepEqual(quina.items.map((p) => p.title), planned.map((p) => p.title), "the plan's order, headline included");
  assert.equal(quina.items.length, 6, "Quina 3's hamper: the ham, 4 sponsors' gifts, the club's «Lot de Nadal»");
  assert.equal(quina.items[0].title, 'Pernil');
  assert.equal(PRIZE_STRINGS.some((k) => k in S), false, 'no count, no «I també:» line');
});

test('Barrakudes gives a prize no sponsor gave, or one the plan credits to the club: its logo, not a gift', () => {
  const plan = { ...PUBLIC, sponsors: PUBLIC.sponsors.map((s) => (s.id === 'patrocinador-1' ? { ...s, logo: '/media/0123456789abcdef0123456789abcdef.png' } : s)) };
  const rounds = prizeRounds(plan, playing());
  assert.deepEqual(rounds[2].lines[1].items[0], { title: 'Pernil', detail: null, sponsor: '[Patrocinador 1]', club: false, logo: '/media/0123456789abcdef0123456789abcdef.png' });
  // The club's small things are one prize each (the user, 5 Dec 2026), with no sponsor: the club's.
  const wine = rounds[2].lines[0].items[0];
  assert.deepEqual([wine?.title, wine?.club, wine?.logo, wine?.sponsor], ['Ampolla de vi, fuet i neules', true, null, null], 'no sponsor: the club');
  const lot = rounds[2].lines[1].items.find((p) => p.title === 'Lot de Nadal');
  assert.deepEqual([lot?.club, lot?.sponsor, lot?.detail], [true, null, 'Torrons · Neules · Cava · Xocolata · Fuet · Samarreta de Barrakudes']);
  const credited = { ...plan, rounds: plan.rounds.map((r) => (r.number === 3 && r.bingo ? { ...r, bingo: r.bingo.map((p, i) => (i === 1 ? { ...p, sponsorId: CLUB_SPONSOR_ID } : p)) } : r)) };
  const gift = prizeRounds(credited, playing())[2].lines[1].items[1];
  assert.deepEqual([gift?.club, gift?.sponsor], [true, 'Barrakudes'], `the plan's «${CLUB_SPONSOR_ID}» sponsor is the club`);
  assert.deepEqual([prizeBadge({ club: true, logo: null }), prizeBadge({ club: false, logo: '/media/x.png' }), prizeBadge({ club: false, logo: null })], ['club', 'sticker', 'name']);
  assert.deepEqual(rounds[4].lines.map((l) => l.items.length), [0], 'a locked round: not even how many');
});

test('the prizes demos show their made-up logos on the view\'s plan, after the phone\'s checks', async () => {
  for (const name of ['prizes', 'prizesInterval']) {
    const feed = new DemoFeed(name);
    let state: PublicState | null = null;
    const stop = feed.subscribe((u) => (state = u.state));
    feed.start();
    await new Promise((r) => setTimeout(r, 120));
    feed.stop();
    stop();
    const checked = planOf(state);
    assert.ok(checked, `${name}: the published plan checks on the phone`);
    assert.ok(checked.sponsors.every((s) => s.logo === null), `${name}: no made-up logo goes through the checks`);
    const plan = viewPlan(state, feed);
    assert.equal(plan?.sponsors.length, SAMPLE_PLAN.sponsors.length, `${name}: every sponsor`);
    const logos = plan?.sponsors.filter((s) => s.logo) ?? [];
    assert.ok(logos.length >= 10, `${name}: most sponsors have a logo on the view's plan (${logos.length})`);
    assert.ok(logos.every((s) => s.logo?.startsWith('data:image/svg+xml,')), `${name}: the demo's own wordmarks`);
    assert.ok(plan?.sponsors.some((s) => !s.logo), `${name}: and some none, as on the night`);
  }
});

test('a feed without dressPlan hands the view planOf\'s plan as it is (the cloud and the relay)', () => {
  const state = playing({ plan: PUBLIC } as Partial<PublicState>);
  assert.deepEqual(viewPlan(state, {}), planOf(state));
  assert.equal(viewPlan(playing(), {}), null);
});

test('the 2026 opening names exactly the financial sponsors of the revealed baskets', () => {
  const checked = checkGamePlan(JSON.parse(readFileSync(new URL('../../../../../data/editions/2026.plan.json', import.meta.url), 'utf8')));
  assert.ok(checked.ok);
  const plan = checked.plan;
  const opening = financialSponsors(plan).map((s) => s.id);
  assert.equal(new Set(opening).size, 21);
  assert.ok(!opening.includes('la-palma') && !opening.includes('ajuntament-begur'));
  const all = plan.rounds.flatMap(({ number, bingo }) => {
    assert.equal(bingo.at(-1)?.title, 'Lot de Nadal');
    const pages = prizeRounds(planOf(playing({ plan: publicPlan(plan, [number]) })), null);
    assert.ok(pages.every((p) => p.number === number || !p.financialSponsors.length));
    return pages.flatMap((p) => p.financialSponsors.map((s) => s.id));
  });
  assert.deepEqual(all, opening);
  assert.deepEqual(financialSponsors(plan, 6).map((s) => s.id), ['pintures-vicens-costa', 'eva-oller']);
  assert.deepEqual(financialSponsors(plan, 9).map((s) => s.id), ['domus', 'la-bionda']);
});

test('a later addition stays ahead of the Christmas hamper without mutating the plan', () => {
  const plan = structuredClone(PUBLIC);
  const prizes = plan.rounds[2]!.bingo!;
  prizes.push({ ...prizes[0]!, title: 'Nou premi' });
  assert.deepEqual(prizeRounds(plan, null)[2]!.lines[1]!.items.slice(-2).map((p) => p.title), ['Nou premi', 'Lot de Nadal']);
  assert.equal(prizes.at(-1)?.title, 'Nou premi');
});
