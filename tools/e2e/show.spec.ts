// One whole show, headless: the relay, the show page (with its stage), the console and a player on the relay, plus
// the phones' production path (the cloud link, the Worker in wrangler dev, a phone on /feed and the player app as
// the cloud serves it), driven through the protocol like the presenters' tablet, and the night's start and each
// round's intro and Shuffle from the console's own buttons. Each step waits for the engine's state, then checks every
// screen through its stable hooks (data-scene, data-testid; agreed with the UI session) and what the phones follow; at
// the end, that the phones never got anything private:
//   the show page unlocks by itself (no «Start show») → the doors, with the break playlist → «Començar la nit» (round 1's
//   intro) → the sold cards → «Barreja» → three landings → Parlem → Aguanta → Suspense → a claim put under review
//   and discarded → a Line claimed, checked press by press, «Línia correcta!», celebrated → back to the round → a
//   Bingo claimed for two cards, checked with automatic reveal (the first passes, the second fails), celebrated → the
//   Interval → «Introducció» (round 2's intro) → «Barreja» → its first landing.
// The claims are real wins: the Check decides (a card that fails it can't be accepted), so the show runs a fixed
// Queue (?queue=) that completes a Line of the first card, then all of the second card. The Check is the
// presenter-paced one (D107–D124): each press reveals a song, then the cue.
// It needs the default repertoire prepared on this machine; without it the test is skipped.
// With QUINA_E2E_ENGINE=node the show process plays it (support/relay.ts): no show page opens, the projector's checks
// look at the projector page (/projector/?screen=1, M5), and the one about the show page itself («Start show» never
// showing) is left out.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type BrowserContext, type Page, type Request } from '@playwright/test';
import type { JournalEntry, PublicMessage, ShowState } from '@quina/protocol';
import { PLAN, SECRET_PRIZE, savePlan } from '../../apps/cloud/test/support/plan.ts';
import { startCloud, type Cloud } from './support/cloud.ts';
import { Phone } from './support/phone.ts';
import { REPO, hasPreparedRepertoire, startRelay, type Relay } from './support/relay.ts';
import { Remote } from './support/remote.ts';
import { bounded } from './support/teardown.ts';

/** The player follows these cards (the first two are the ones claimed). */
const CARDS = [12, 34];

type PrintedLines = { id: number }[][];
/** The default repertoire's printed cards (apps/cards): one side's songs line by line, the side the rounds play (D178). */
function printedCard(id: number, side = 1): number[][] {
  if (!hasPreparedRepertoire()) return [[]];
  const cards = JSON.parse(fs.readFileSync(path.join(REPO, 'apps/cards/dist/cards.json'), 'utf8')) as { id: number; sides?: { side: number; lines: PrintedLines }[]; lines?: PrintedLines }[];
  const card = cards.find((c) => c.id === id);
  // A card from before sides has its side 1 as `lines`, as the engine reads it (cardFace).
  const lines = card?.sides?.length ? card.sides.find((s) => s.side === side)?.lines : side === 1 ? card?.lines : undefined;
  if (!lines) throw new Error(`card ${id} has no side ${side} in cards.json`);
  return lines.map((line) => line.map((song) => song.id));
}
/** The first card's first Line, the second card's twelve songs (its Bingo), then the rest of a few other cards. */
const LINE_SONGS = printedCard(CARDS[0] as number)[0] as number[];
const BINGO_SONGS = printedCard(CARDS[1] as number).flat();
const QUEUE = [...new Set([...LINE_SONGS, ...BINGO_SONGS, ...[1, 2, 3, 4, 5].flatMap((id) => printedCard(id).flat())])];
const LANDING_MS = 90_000;
/** The screens' checks: soft, so one run lists them all. */
const soft = expect.configure({ soft: true });

test.skip(!hasPreparedRepertoire(), 'the default repertoire is not prepared here (npm run prep in apps/show)');

let relay: Relay;
let remote: Remote;
let cloud: Cloud;
let phone: Phone;
/** What the screens logged as errors and warnings. */
const logs: string[] = [];
/** The test's browser contexts, closed first in the teardown, so no page is left talking to the relay or the cloud. */
const contexts: BrowserContext[] = [];

async function newContext(browser: Browser): Promise<BrowserContext> {
  const context = await browser.newContext();
  contexts.push(context);
  return context;
}

test.beforeAll(async () => {
  relay = await startRelay({ queue: QUEUE });
  remote = await Remote.connect(relay.ws);
  cloud = await startCloud(relay.ws, relay.linkDir);
  // Admin's plan in the cloud: round 2's prizes stay secret until its intro (perRound). Both rounds are normal,
  // like the show this test plays (cards 1-300 in play).
  const plan = { ...PLAN, rounds: PLAN.rounds.map((r) => ({ ...r, kind: 'normal' as const, cardType: 'normal' })) };
  const saved = await savePlan(cloud.server.http, plan);
  if (!saved.ok) throw new Error(`the cloud refused the test plan: ${saved.status} ${await saved.text()}`);
  phone = new Phone(`${cloud.server.ws}/feed?cards=${CARDS.join(',')}`);
});

// On failure: the screens' logs and the protocol's last events, attached to the report.
test.afterEach(async ({}, testInfo) => {
  if (testInfo.status === testInfo.expectedStatus) return;
  await testInfo.attach('screens-console.txt', { body: logs.join('\n') || '(nothing)', contentType: 'text/plain' });
  const tail = remote.events.slice(-80).map((e) => JSON.stringify(e).slice(0, 400));
  await testInfo.attach('last-events.txt', { body: tail.join('\n'), contentType: 'text/plain' });
  await testInfo.attach('relay.txt', { body: relay.log().slice(-20_000) || '(nothing)', contentType: 'text/plain' });
  // The phone on /feed: whether its feed had a gap or was closed, and its last messages; and what the Worker printed.
  await testInfo.attach('phone.txt', { body: phone.report(), contentType: 'text/plain' });
  await testInfo.attach('cloud.txt', { body: cloud.server.output().slice(-20_000) || '(nothing)', contentType: 'text/plain' });
});

// Every step bounded (support/teardown.ts): after a failure, a relay that crashed mid-show included, the run ends now.
test.afterAll(async () => {
  for (const [i, context] of contexts.entries()) await bounded(`closing browser context ${i}`, () => context.close());
  await bounded('the phone', () => phone?.close());
  await bounded('the remote', () => remote?.close());
  await bounded('the cloud', () => cloud?.stop());
  await bounded('the relay', () => relay?.stop());
});

/** Each screen's scene, as its root says it. */
async function sceneOf(page: Page, root: string): Promise<string | null> {
  return page.locator(root).first().getAttribute('data-scene');
}

// The screens' checks are soft: one run lists every screen that didn't follow, while the protocol's (the engine's
// state and events) stop the test at once.
async function expectScenes(screens: { show: Page; console: Page; player: Page; phonePage: Page }, scene: string): Promise<void> {
  await soft.poll(() => sceneOf(screens.console, '.console'), { message: `console in ${scene}` }).toBe(scene);
  await soft.poll(() => sceneOf(screens.player, '[data-scene]'), { message: `player in ${scene}` }).toBe(scene);
  await soft(screens.show.locator(`#stage [data-scene="${scene}"]`).first(), `stage in ${scene}`).toBeVisible();
  // The phones' production path: the public feed through the link and the cloud, and the player as served there.
  await soft.poll(() => phone.view?.state.scene, { message: `phone (feed) in ${scene}` }).toBe(scene);
  // It never reconnects (support/phone.ts): after a gap or a close its view stays behind, and this says which.
  soft(phone.breaks, `the phone's feed unbroken in ${scene}`).toEqual([]);
  await soft.poll(() => sceneOf(screens.phonePage, '[data-scene]'), { message: `phone (player on the cloud) in ${scene}` }).toBe(scene);
}

/** One press is one step: the console ignores a press of its big button for a moment after the default action changed to
 * another step (apps/console/logic/default-action.ts DefaultSettle); its root says so (`data-settling`) until then. */
async function settled(page: Page): Promise<void> {
  await expect(page.locator('.console')).toHaveAttribute('data-settling', 'false');
}

/** The Game's journal as the cloud link has it (the relay gives the journal to the link only). */
function journaled(): JournalEntry[] {
  const copy = cloud.link.journal;
  const gameId = copy.currentGameId;
  return gameId ? copy.slice(gameId, 1, copy.contiguous(gameId)) : [];
}

/** Every song landed so far in round 1 (the claims wait for their card's songs). */
const landed = new Set<number>();

/** Ask for the next song and wait until it has landed and plays. */
async function land(previous: number | null): Promise<ShowState> {
  await remote.command('next');
  const state = await remote.until('a landing', (s) => s.status === 'playing' && s.current !== null && s.current.songId !== previous && s.transition === null, LANDING_MS);
  if (state.current) landed.add(state.current.songId);
  return state;
}

test('one whole show, every screen following', async ({ browser }) => {
  const context = await newContext(browser);
  const show = await context.newPage();
  const consolePage = await context.newPage();
  await consolePage.setViewportSize({ width: 1180, height: 820 });
  const player = await (await newContext(browser)).newPage(); // its own storage, like a phone
  const phonePage = await (await newContext(browser)).newPage(); // a phone on the cloud, as the player app runs there
  const errors: string[] = [];
  for (const [name, page] of [['show', show], ['console', consolePage], ['player', player], ['phone', phonePage]] as const) {
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') logs.push(`${name} ${m.type()}: ${m.text()}`);
      // Svelte's runtime warnings (https://svelte.dev/e/…: derived_inert, state_unsafe_mutation…) are bugs: they fail it.
      if (m.type() === 'warning' && m.text().includes('svelte.dev/e/')) errors.push(`${name}: ${m.text()}`);
    });
  }

  // ---- the show page starts by itself, the screens connect: the doors ---------------------------------------
  // Silent (mute), fresh (no local journal), no auto-advance, the shortest Pace (Spins of about 4 s). Launched with the
  // night's flag (--autoplay-policy=no-user-gesture-required, playwright.config.ts) the page unlocks its audio by itself
  // and «Start show» never shows (whats-left 1.1, D299, D313): no click here. The doors play the break playlist (D366).
  // The node engine started with the relay, as this page would (support/relay.ts); the projector is its own page.
  await show.goto(relay.engine === 'chrome' ? `${relay.url}/show/show.html?fresh=1&auto=0&mute=1&pace=8&queue=${QUEUE.join(',')}` : `${relay.url}/projector/?screen=1`);
  const doors = await remote.until('the show unlocked by itself', (s) => s.status !== 'locked');
  expect(doors.scene, 'the unlock starts nothing: the doors').toBe('before');
  expect(doors.current, 'no song at the doors').toBe(null);
  expect(doors.intervalMusic?.set, 'the doors play the break playlist (D366)').toBe('breaks');
  if (relay.engine === 'chrome') await expect(show.locator('#start-overlay'), '«Start show» never shows with the night\'s flag').toBeHidden();
  await consolePage.goto(`${relay.url}/console/`);
  await player.goto(`${relay.url}/player/?feed=relay#/26/${CARDS[0]}`);
  await phonePage.goto(`${cloud.server.http}/#/26/${CARDS[0]}`);
  const screens = { show, console: consolePage, player, phonePage };
  await expectScenes(screens, 'before');
  // Nothing plays before the night (whats-left 1.1): the engine refuses a Next at the doors.
  await expect(remote.command('next'), 'Next at the doors').rejects.toThrow(/wrongScene/);

  // ---- the night starts: «Començar la nit», the sold cards, then the Shuffle -----------------------------------
  // The doors' big button on the console (D304): the Welcome, then round 1's prizes.
  await consolePage.getByTestId('night-start').click();
  await remote.until('the Welcome', (s) => s.scene === 'roundStart' && s.intro?.welcome === true && s.prizes?.revealed.length === 0);
  await soft(show.locator('#stage [data-scene="welcome"]').first(), 'stage at the Welcome').toBeVisible();
  // Shown by this console first: before that it is still settled on the doors' step.
  await expect(consolePage.getByTestId('to-prizes')).toBeVisible();
  await settled(consolePage);
  await consolePage.getByTestId('to-prizes').click();
  await remote.until('round 1 introduced', (s) => s.scene === 'roundStart' && s.intro?.round === 1 && !s.intro.welcome);
  await expectScenes(screens, 'roundStart');
  await soft.poll(() => phone.view?.state.intro?.round, { message: "the phone sees round 1's intro" }).toBe(1);
  // No Queue before the round's public Shuffle (R1-Q1): nothing named as the next song (whats-left 2.5).
  expect(remote.state?.next ?? null, 'no next song before the Shuffle').toBe(null);
  // Exercise the real drawer and engine echo before the public shuffle.
  await consolePage.locator('.header__menu').click();
  const settings = consolePage.locator('#show-settings');
  // The same switch reaches a local player and a phone on the cloud, without reloading either one.
  const motion = settings.getByTestId('phone-motion');
  await motion.getByRole('radio', { name: 'Poques' }).click();
  for (const page of [player, phonePage]) {
    await expect(page.locator('.player')).toHaveAttribute('data-atmosphere', 'off');
    await expect(page.locator('.player')).toHaveAttribute('data-motion', 'full');
  }
  await motion.getByRole('radio', { name: 'Cap' }).click();
  await expect(phonePage.locator('.player')).toHaveAttribute('data-motion', 'reduced');
  await motion.getByRole('radio', { name: 'Lliure' }).click();
  for (const page of [player, phonePage]) {
    await expect(page.locator('.player')).not.toHaveAttribute('data-atmosphere', 'off');
    await expect(page.locator('.player')).toHaveAttribute('data-motion', 'full');
  }
  await settings.locator('input[name="cards"]').fill('1-300');
  await settings.getByRole('button', { name: /Afegeix 300/ }).click();
  await remote.until('sold through settings', s => s.cards.inPlay === '1-300');
  await settings.locator('.sheet-grip').click();
  await expect(settings).toBeHidden();
  // «Treu» (removeCardsInPlay) takes one out, as for a card entered by mistake; «Afegeix» puts it back.
  await remote.command('removeCardsInPlay', { ranges: '300' });
  await remote.until('card 300 taken out', (s) => s.cards.inPlay === '1-299' && s.cards.lastRemove?.removed === '300');
  await remote.command('addCardsInPlay', { ranges: '300' });
  await remote.until('card 300 back', (s) => s.cards.inPlay === '1-300');
  // «Barreja» on the console, the cluster's big button (F2): the Queue is drawn there, in public.
  await settled(consolePage);
  await consolePage.getByTestId('shuffle').click();
  const shuffled = await remote.until('the Shuffle drawn', (s) => s.shuffle !== null && s.shuffle.round === 1);
  await remote.waitFor(() => Date.now() > (shuffled.shuffle?.endAtMs ?? 0) + 200, 60_000);

  // ---- three landings --------------------------------------------------------------------------------------
  let state = await land(null);
  await expectScenes(screens, 'play');
  // The drum keeps its covers (apps/stage/render/drum.ts): each Spin's start takes the last landing off the drum, and
  // no card is drawn again and no cover asked for again (29 Nov: every cover vanished and loaded again as it spun).
  const coverRequests: string[] = [];
  const onRequest = (request: Request) => {
    if (new URL(request.url()).pathname.startsWith('/covers/')) coverRequests.push(request.url());
  };
  show.on('request', onRequest);
  await show.evaluate(() => {
    const seen = { added: 0, removed: 0 };
    new MutationObserver((records) => {
      for (const r of records) {
        seen.added += r.addedNodes.length;
        seen.removed += r.removedNodes.length;
      }
    }).observe(document.getElementById('drum') as HTMLElement, { childList: true });
    Object.assign(window, { e2eDrumCards: seen });
  });
  for (let i = 0; i < 2; i++) state = await land(state.current?.songId ?? null);
  show.off('request', onRequest);
  soft(await show.evaluate(() => (window as unknown as { e2eDrumCards: unknown }).e2eDrumCards), 'two Spins draw no drum card again').toEqual({ added: 0, removed: 0 });
  soft(coverRequests, 'two Spins ask for no cover again').toEqual([]);
  const playing = state.current?.songId;
  await soft(consolePage.getByTestId('now-playing')).toHaveAttribute('data-song-id', String(playing));
  await soft(player.getByTestId('now')).toHaveAttribute('data-song-id', String(playing));
  await soft(show.getByTestId('drum')).toHaveAttribute('data-landed-id', String(playing));
  await soft(phonePage.getByTestId('now')).toHaveAttribute('data-song-id', String(playing));
  await soft.poll(() => phone.view?.state.rounds.find((r) => r.number === 1)?.landings.length, { message: 'the phone counted three landings' }).toBe(3);
  // The phone's drum matches the projector's (D237): the round's public drumSeed, and each Spin's spinSeed.
  soft(typeof phone.view?.state.rounds.find((r) => r.number === 1)?.drumSeed, "round 1's drumSeed reached the phone").toBe('number');
  const spins = phone.raw.flatMap((text) => {
    const message = JSON.parse(text) as PublicMessage;
    return message.type === 'public.delta' ? message.changes.flatMap((c) => (c.kind === 'spin' && c.spin ? [c.spin] : [])) : [];
  });
  soft(spins.length, 'the phone saw the Spins').toBeGreaterThan(0);
  soft(spins.filter((spin) => typeof spin.spinSeed !== 'number'), 'every Spin came with its spinSeed').toEqual([]);
  // And its landing song from its start (D277, U206): every Spin with a landAtMs names one, and the next song
  // that landed is that one. Each landing pairs with the last landing Spin before it in the feed.
  soft(spins.filter((spin) => spin.landAtMs !== null && typeof spin.targetId !== 'number'), 'every landing Spin came with its targetId').toEqual([]);
  const aimed: { targetId: number | undefined; songId: number }[] = [];
  let target: number | undefined;
  for (const text of phone.raw) {
    const message = JSON.parse(text) as PublicMessage;
    if (message.type !== 'public.delta') continue;
    for (const change of message.changes) {
      if (change.kind === 'spin' && change.spin?.landAtMs != null) target = change.spin.targetId;
      if (change.kind === 'landed') aimed.push({ targetId: target, songId: change.landing.songId });
    }
  }
  soft(aimed.length, 'the phone saw the landings').toBeGreaterThan(0);
  soft(aimed.filter((a) => a.targetId !== a.songId), "each song landed on its Spin's targetId").toEqual([]);

  // Parlem changes in place while held. Lifting the finger cannot also trigger resume.
  const talkButton = consolePage.locator('.thumb-cluster button[data-mode="talk"]');
  const heldButton = await talkButton.elementHandle();
  await talkButton.hover();
  await consolePage.mouse.down();
  const resume = consolePage.getByRole('button', { name: 'Acaba la pausa' });
  try {
    await expect(resume).toBeVisible();
    expect(await resume.evaluate((button, held) => button === held, heldButton)).toBe(true);
  } finally {
    await consolePage.mouse.up();
  }
  await remote.until('paused after letting go', (s) => !!s.pause);
  await expect(resume.locator('.elapsed-pill')).toBeVisible();
  await resume.click();
  await remote.until('resumed', (s) => !s.pause && !s.twoLevelHeld);
  await expect(talkButton).toBeVisible();

  // ---- Parlem (the song ducks), then Aguanta (it stays up) -------------------------------------------------
  await remote.command('hold', { on: true });
  await remote.until('Parlem', (s) => s.status === 'hold' && s.hold?.ducked !== false);
  await soft(consolePage.getByTestId('hold')).toHaveAttribute('data-mode', 'talk');
  await remote.command('hold', { duck: false });
  await remote.until('Aguanta', (s) => s.status === 'hold' && s.hold?.ducked === false);
  await soft(consolePage.getByTestId('hold')).toHaveAttribute('data-mode', 'stay');
  await remote.command('hold', { on: false });
  await remote.until('released', (s) => s.status === 'playing');
  await soft(consolePage.getByTestId('hold')).toHaveAttribute('data-mode', 'none');

  // ---- Suspense, released into its landing (Next can't: D133) ---------------------------------------------
  await remote.command('suspense', { on: true });
  await remote.until('Suspense', (s) => s.suspense !== null);
  await remote.command('suspense', { on: false });
  state = await remote.until('the Suspense landed', (s) => s.status === 'playing' && s.current !== null && s.current.songId !== playing && s.transition === null && s.suspense === null, LANDING_MS);
  if (state.current) landed.add(state.current.songId);

  // ---- a claim put under review, then discarded: no verdict, no winner, back in Parlem (D118–D125) -----------
  await remote.command('claim', { cardId: CARDS[1], kind: 'line' });
  const reviewed = await remote.until('the claim to review on screen', (s) => s.scene === 'check' && s.check?.cardId === CARDS[1]);
  const reviewedId = reviewed.check?.claimId as string;
  await soft.poll(() => phone.view?.state.check, { message: 'the phone sees the Check pending' }).toMatchObject({ cardId: CARDS[1], result: 'pending' });
  await remote.command('checkReview', { claimId: reviewedId });
  await remote.until('under review', (s) => s.claims.find((c) => c.claimId === reviewedId)?.status === 'reviewing' && s.check?.reviewing === true);
  await soft(show.getByTestId('check'), 'the projector says "Revisió manual" (D123)').toHaveAttribute('data-reviewing', 'true');
  await soft(consolePage.getByTestId('review-panel'), "the console's review choices (D121)").toBeVisible();
  await soft.poll(() => phone.view?.state.check?.result, { message: 'a review stays pending on phones (U79)' }).toBe('pending');
  await remote.command('reviewEnd', { claimId: reviewedId, outcome: 'discard' });
  await remote.until('discarded, back in Parlem', (s) => s.claims.find((c) => c.claimId === reviewedId)?.status === 'discarded' && s.hold?.reason === 'discarded');
  await soft.poll(() => phone.view?.state.check, { message: 'the discarded Check leaves the phones' }).toBe(null);
  await soft.poll(() => phone.view?.state.winners.length, { message: 'a discard wins nothing' }).toBe(0);

  // ---- a Line: claimed, checked, celebrated, back to the round ---------------------------------------------
  expect(LINE_SONGS.every((id) => landed.has(id)), `card ${CARDS[0]}'s first Line has landed`).toBe(true);
  await remote.command('claim', { cardId: CARDS[0], kind: 'line' });
  const checking = await remote.until('the Line on screen', (s) => s.scene === 'check' && s.check?.cardId === CARDS[0]);
  expect(checking.check?.revealed, 'nothing revealed before the first press').toEqual([]);
  await expectScenes(screens, 'check');
  await soft(show.locator('.stage__drum-wave').first(), "the window's wave never stays on through a Check").toBeHidden();
  // One card claimed: the console shows its board (the claimed-cards strip only from two cards on, D110).
  await soft(consolePage.getByTestId('check-board')).toHaveAttribute('data-card-id', String(CARDS[0]));
  await soft(show.getByTestId('check'), 'the projector, nothing revealed yet').toHaveAttribute('data-revealed', '0');
  const board = consolePage.getByTestId('check-board');
  const grid = board.locator('.check-grid');
  await soft(board.getByTestId('check-result')).toHaveCount(0);
  await soft(board.locator('[data-mark]')).toHaveCount(0);
  await soft.poll(() => grid.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await board.locator('.check-card__show').click();
  await soft(board.getByTestId('check-result')).toBeVisible();
  const lineId = checking.check?.claimId as string;
  // The Check's own Parlem (D363, D368): on through the Check, shown pressed on the console's board; «Destapa» ends it.
  expect(checking.checkParlem).toBe(true);
  await remote.until("the Check's Parlem", (s) => s.checkParlem === true && s.scene === 'check');
  await soft(consolePage.getByTestId('check-board').locator('.check-board__talk button[data-mode="talk"]'), 'Parlem pressed in the Check').toHaveAttribute('aria-pressed', 'true');
  // The first reveal from the console's «Destapa», as a presenter taps it: the button keeps the focus until the Check
  // ends and the board replaces it, whose blur once read the board's inert props (Svelte's derived_inert, failing above).
  // The big button became «Destapa» as the claim started the Check: a tap waits until it has settled.
  await settled(consolePage);
  await consolePage.getByTestId('check-board').locator('.check-board__go').click();
  await remote.until('«Destapa» ended Parlem', (s) => s.checkParlem === false && (s.check?.revealed.length ?? 0) === 1);
  await remote.until('Parlem returns for the second song', (s) => s.checkParlem === true && s.check?.revealed.length === 1);
  const lineDone = await remote.checkByPresses(lineId);
  expect(lineDone.claims.find((c) => c.claimId === lineId)?.status, 'the Line passed its Check').toBe('valid');
  // The last card's «Línia correcta!» stays on screen before its Celebration (whats-left 3.4, 4c0de6a9:
  // FLOW.check.passPlaqueSec, 2 s): the Check's cue `pass` on the projector, then the Celebration by itself.
  await soft(show.getByTestId('check'), "the projector's «Línia correcta!»").toHaveAttribute('data-cue', 'pass');
  await remote.until('the Line celebrated', (s) => s.scene === 'celebration' && s.celebration?.kind === 'line');
  // The Check's reveals were journaled as they came, so a reload comes back at them (whats-left 1.6, 5ac741bf): the
  // journal goes to the cloud link only, so they are read from the link's copy.
  await soft.poll(() => journaled().flatMap((e) => (e.kind === 'claim.revealed' && e.claimId === lineId ? [e.revealed] : [])).at(-1), { message: "the Line's reveals journaled (claim.revealed)" }).toBe(checking.check?.total);
  await expectScenes(screens, 'celebration');
  await soft(show.getByTestId('celebration')).toHaveAttribute('data-kind', 'line');
  await soft(consolePage.locator('.win-music:visible button')).toHaveCount(3);
  await soft(consolePage.locator('.interval-music__song')).not.toContainText('No sona cap cançó');
  state = await land(state.current?.songId ?? null);
  await expectScenes(screens, 'play');

  // ---- the Bingo, then the Interval -----------------------------------------------------------------------
  // Until all twelve of the second card's songs have landed (the fixed Queue brings them next).
  for (let i = 0; i < BINGO_SONGS.length && !BINGO_SONGS.every((id) => landed.has(id)); i++) state = await land(state.current?.songId ?? null);
  expect(BINGO_SONGS.every((id) => landed.has(id)), `all of card ${CARDS[1]} has landed`).toBe(true);
  // Two numbers from the claim pad (D110), checked in turn: the second card hasn't its Bingo, so it fails after the
  // first passed, and one more press starts the shared Celebration. Automatic reveal (only in the Check's scene) does
  // the presses between.
  await remote.command('claim', { cardIds: [CARDS[1], CARDS[0]], kind: 'bingo' });
  const bingo = await remote.until('the Bingo on screen', (s) => s.scene === 'check' && s.check?.kind === 'bingo' && s.check.cardId === CARDS[1]);
  await soft(board.getByTestId('check-result')).toHaveCount(0);
  await remote.command('checkAuto', { on: true });
  const [passId, failId] = [CARDS[1], CARDS[0]].map((card) => bingo.claims.find((c) => c.cardId === card && c.status !== 'discarded' && c.status !== 'valid')?.claimId as string);
  expect((await remote.checkByPresses(passId as string)).claims.find((c) => c.claimId === passId)?.status, 'the full card passes').toBe('valid');
  const failed = await remote.checkByPresses(failId as string);
  expect(failed.claims.find((c) => c.claimId === failId)?.status, 'the other card fails').toBe('invalid');
  // The press the shared Celebration waits for: the engine says which claim and step (D110).
  const next = await remote.until('the Celebration waits for a press', (s) => s.celebrationNext !== null || s.scene === 'celebration');
  if (next.scene === 'check') await remote.command('checkAuto', { on: false });
  if (next.celebrationNext) await remote.command('checkNext', next.celebrationNext);
  await remote.until('the Bingo celebrated', (s) => s.scene === 'celebration' && s.celebration?.kind === 'bingo');
  await soft.poll(() => phone.view?.state.winners.at(-1), { message: 'only the card that passed wins' }).toEqual({ round: 1, kind: 'bingo', cardIds: [CARDS[1]] });
  await soft(show.getByTestId('celebration')).toHaveAttribute('data-kind', 'bingo');
  await consolePage.locator('.open-prizes').click();
  const register = consolePage.locator('#show-winners');
  await register.locator('.record').filter({ hasText: 'Quina' }).first().getByRole('button').click();
  await register.locator('input[name="winner"]').fill('Joana');
  await register.getByText('Premi lliurat', { exact: true }).click();
  await remote.until('the show recorded the name and the handoff', s =>
    s.winners.some(w => w.kind === 'bingo' && w.name === 'Joana' && typeof w.deliveredAtMs === 'number'));
  await expect(register.locator('.winner-editor time')).toHaveText('ara');
  await consolePage.keyboard.press('Escape');
  await expect(register).toBeHidden();
  await remote.command('interval');
  await remote.until('the Interval', (s) => s.scene === 'interval');
  await expectScenes(screens, 'interval');
  await soft(show.getByTestId('interval')).toBeVisible();

  // The small music control leaves the show running. The big Pause remains a separate decision.
  const breakState = await remote.until('first Break track', s => s.intervalMusic?.set === 'breaks' && !!s.intervalMusic.track);
  const transport = consolePage.getByTestId('music-toggle');
  await expect(transport).toHaveAccessibleName('Posa música de fons');
  await transport.click();
  const quiet = await remote.until('Background music', s => s.intervalMusic?.set === 'pausa' && !!s.intervalMusic.track);
  expect(quiet.pause).toBeNull();
  expect(quiet.interval?.guideEndMs).toBe(breakState.interval?.guideEndMs);
  await expect(consolePage.locator('.thumb-cluster__intro')).toBeEnabled();
  await expect(transport).toHaveAccessibleName('Reprèn la música del descans');
  await transport.press('Enter');
  await remote.until('interrupted track', s => s.intervalMusic?.track?.title === breakState.intervalMusic?.track?.title);
  await expect(consolePage.getByTestId('interval-skip')).toBeEnabled();
  await transport.hover();
  await consolePage.mouse.down();
  await expect(consolePage.getByRole('progressbar', { name: 'Silenci absolut' })).toBeVisible();
  await consolePage.mouse.move(2, 2);
  await consolePage.mouse.up();
  await expect(transport).toHaveAccessibleName('Posa música de fons');
  await transport.focus();
  await consolePage.keyboard.down('Space');
  await remote.until('intentional silence', s => s.musicStopped === true);
  await consolePage.keyboard.up('Space');
  await expect(transport).toHaveAccessibleName('Posa música local');
  await expect(consolePage.getByTestId('interval-skip')).toBeDisabled();
  await transport.click();
  await remote.until('restarted Break music', s => s.intervalMusic?.set === 'breaks' && !!s.intervalMusic.track);

  // ---- round 2 -------------------------------------------------------------------------------------------
  // Prize secrecy: until round 2's intro, nothing of its prizes has reached a phone.
  expect(phone.everything(), "round 2's prize before its intro").not.toContain(SECRET_PRIZE);
  // The break's big button on the console, «Introducció» (D195, F47): round 2's intro.
  await settled(consolePage);
  await consolePage.locator('.thumb-cluster__intro').click();
  // The intro names the round to come; the state's round changes when its Shuffle starts it.
  await remote.until('round 2 introduced', (s) => s.scene === 'roundStart' && s.intro?.round === 2);
  await expect.poll(() => phone.view?.state.plan?.rounds.find((r) => r.number === 2)?.revealed, { message: "round 2's prizes revealed at its intro", timeout: 20_000 }).toBe(true);
  expect(phone.everything()).toContain(SECRET_PRIZE);
  await settled(consolePage);
  await consolePage.getByTestId('shuffle').click();
  const shuffled2 = await remote.until('round 2 Shuffle', (s) => s.shuffle !== null && s.shuffle.round === 2);
  await remote.waitFor(() => Date.now() > (shuffled2.shuffle?.endAtMs ?? 0) + 200, 60_000);
  state = await land(null);
  expect(state.round.number).toBe(2);
  // The night's rounds are the plan's (whats-left 1.2): Admin's plan has two, so round 2 is the last.
  soft(state.lastRound, "round 2 is the plan's last").toBe(true);
  await expectScenes(screens, 'play');

  // The protocol all along: every step's event came (the engine's own markers), nothing else was rejected, and no
  // page threw.
  const seen = new Set(remote.events.map((e) => e.type));
  for (const type of ['shuffle.scheduled', 'scene.changed', 'transition.scheduled', 'transition.landed', 'suspense.started', 'claim.opened', 'check.started', 'check.revealed', 'check.reviewing', 'check.cue', 'claim.decided', 'celebration.started']) {
    expect(seen.has(type as never), `an event ${type}`).toBe(true);
  }
  // Nothing was rejected but the doors' Next, refused on purpose.
  const rejected = remote.events.filter((e) => e.type === 'command.rejected');
  expect(rejected.map((e) => e.type === 'command.rejected' && `${e.cmd}: ${e.reason}`)).toEqual(['next: wrongScene']);
  soft(errors).toEqual([]);

  // What the phones got, all show long: a gap-free feed with nothing private in it. Not the Queue or the next
  // song, not possible winners or the Futur (nor the Desgraciat round's standing cards and curve), no Check
  // outcome before the verdict, no private seeds (the drum's are public, D237) or resume codes, no Spin's drum
  // (its landing song is public from its start, D277, U206: the targetId), no cheat sheet, no Wii status, no
  // stalled audio clock (D284).
  expect(phone.breaks, 'the feed never had a gap or a close').toEqual([]);
  const all = phone.everything();
  for (const secret of ['"queue"', '"next":', '"possibleWinners"', '"future"', '"standing":', '"lastStandingAt"', '"standingCurve"', '"fellLast"', '"outcome"', '"slip"', '"shuffleSeed"', '"phaseSeed"', '"resume"', '"drum":', '"removeId"', 'cheatSheet', 'remote.status', '"claims"', '"markedCard"', '"revealUntil"', '"cueNext"', '"reviewing"', '"manual":', '"finale":', '"byHand"', '"audioStalled"']) {
    expect(all, `phones never get ${secret}`).not.toContain(secret);
  }
});
