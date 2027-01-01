// The console's state, one per page: the engine's view (ShowStore, through ui/client), the Game plan, the
// printed cards, this device's label and theme, its helpers' tab and Futur reveal, the round's
// counted songs gathered from the snapshots (Estat, Futur) and the songs to come when a tab needs them (Cerca,
// Futur), the Cerca tab's search, the claim pad, the finalists' pad and the Dempeus tab's finale switches, the winner
// forms' text, and the toasts. It derives what the components need from the pure logic in logic/, and `act` is the one way commands leave
// the console.
import { soundsSetMessage, noticeSetMessage, outOfPlayOf, roundCardType, roundSide, type CommandFields, type CommandRejected, type ShowState, type TwoLevelButton, type WinnerInfo } from '@quina/protocol';
import { createShow, type ShowStore } from '../../packages/ui/client/show.svelte.ts';
import { financialSponsors } from '../../packages/ui/edition-thanks.ts';
import { nightFacts } from './logic/night-script.ts';
import { loadCatalog, type Catalog } from '../../packages/ui/data/catalog.ts';
import { padCatalog } from '../../packages/ui/components/number-pad.ts';
import { followPlanPushes, loadPlanForPage, planStoreForPage } from '../../packages/ui/data/plan-store.ts';
import { tick } from 'svelte';
import { capture, play, type Captured } from './morph.ts';
import { captureA } from './a-glide.ts';
import { shownNextId } from './logic/next-song.ts';
import { shouldMorph } from './logic/next-to-now.ts';

const prefersReducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
import type { AnyCommandArgs, AnyCommandName } from '../../packages/ui/flow.ts';
import type { GamePlan } from '../../packages/ui/plan.ts';
import { CONSOLE, DEFAULT_THEME, type Theme } from './config.ts';
import { resolveLabel, resolveTheme, normalizeLabel } from './logic/device.ts';
import { EMPTY_LANDING_LOG, countedSongs, recordLandings, roundCards, roundKey, type LandingLog } from './logic/future.ts';
import { cardsInPlay } from './logic/possible-winners.ts';
import { addAnswer, refusalError, removeAnswer, type CardsAddOutcome } from './logic/cards-add.ts';
import { LOCK_BUTTON, LockPresses, NO_PRESSES, consoleIds, heldByOther, holderName, isLockRefusal, isOwnId, lockedBy, type LockSource, type OwnPresses } from './logic/two-level-lock.ts';
import { padLockedMode, type HoldMode } from './logic/hold-modes.ts';
import type { ConsoleMoment } from './logic/update-holds.ts';
import { NO_PAD_OPEN, NO_PAD_PRESSES, ownPad, padElsewhere, padOpenStep, padPressStep, type OwnPad, type PadOpenMemory, type PadPressesSeen } from './logic/pad-open.ts';
import {
  addTyped,
  NO_PAD_HOLD,
  openPad,
  PAD_HOLD,
  padAfterUnknown,
  padClaim,
  padHoldAfter,
  padKey,
  padReleaseCommand,
  removeChip,
  type AddOutcome,
  type ClaimPadRules,
  type ClaimPadState,
  type PadHold,
} from './logic/claim-pad.ts';
import { DefaultSettle, defaultAction, defaultStep, keyDefault, sendDefault, type DefaultAction } from './logic/default-action.ts';
import {
  checkFinalist,
  finalePadAfterRefusal,
  finalePadCommand,
  finalePadEnter,
  finalePadKey,
  finalePadPick,
  finalePadRemove,
  finaleRefusal,
  openFinalePad,
  withoutFinalist,
  type FinaleEnterOutcome,
  type FinalePadState,
} from './logic/finale.ts';
import type { PadKey } from './logic/numpad.ts';
import { claimKind, songIndex } from './logic/show-data.ts';
import { acceptUpcoming, forecastWins, freshUpcoming, roundSongs, shouldAskUpcoming, upcomingMoment, wantsUpcoming, type UpcomingSongs } from './logic/upcoming.ts';
import { canSend, controlsModel, sceneContext } from './logic/scene.ts';
import { EMPTY_TAB_MEMORY, fallenBetween, helperTabAfter, type HelperTab, type TabMemory } from './logic/standing.ts';
import { nextSavedCode } from '../../packages/rules/resume.ts';
import { cloudView, consoleAlert, isOnline, looksUnpaired } from './logic/status.ts';
import { isLocalHost } from '../../packages/ui/client/endpoints.ts';
import { allPrizeRecords } from '@quina/protocol';
import { noCardsWarning } from './logic/no-cards.ts';
import { testModeAfter } from './logic/tests-mode.ts';
import { noticeLanded, noticeStatus, type NoticeSent } from './logic/notice.ts';
import { draftOf, followWinners, saveArgs, saveStatus, shouldResend, typed, unsaved, type SaveStatus, type WinnerDraft, type WinnerField } from './logic/winner-drafts.ts';
import { SentLog, dismissToast, holdToasts, isOwnRejection, pushToast, releaseToasts, shownToasts, type Toast, type ToastTone } from './logic/toasts.ts';
import { S, commandText, reasonText } from './strings.ts';
import { readStored, writeStored } from './storage.ts';
import { storedSoundsOn, storedSoundsValue } from '../../packages/ui/sounds/logic.ts';

/** This device's label: `?label=` (then stored) or the stored one. */
function startingLabel(): string | null {
  const param = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('label');
  const choice = resolveLabel(param, readStored(CONSOLE.storage.label), CONSOLE.labelMaxLength);
  if (choice.store) writeStored(CONSOLE.storage.label, choice.label);
  return choice.label;
}

/** The helpers' tabs (HelperTabs.svelte; logic/standing.ts: Dempeus first in the Desgraciat round). */
export type { HelperTab } from './logic/standing.ts';

/** The Cerca tab on this device (kept here so it survives a tab switch or a Check). */
export interface SearchState {
  /** «Cançons / Cartró». */
  mode: 'songs' | 'card';
  query: string;
  /** The card number being typed on the tab's keypad. */
  digits: string;
  /** The card shown, once ↵ is pressed. */
  cardId: number | null;
  /** «Mostra el futur» on the card shown (apart from the Futur tab's reveal). */
  cardFuture: boolean;
  /** The search box has the focus: the tab grows over the column while the tablet's keyboard is up. */
  typing: boolean;
}

/** The last step back inside a Check (`check.unrevealed`, D134), for «Enrere: torna a sonar…». */
export interface StepBack {
  claimId: string;
  /** The mark that came off: the Check is back to this many revealed. */
  index: number;
  /** «Seguides» was on, and the step back turned it off for this card. */
  autoWasOn: boolean;
  /** When it happened (logic/check.ts stepBackOnScreen: only one made since the Check came on screen counts). */
  atMs: number;
}

/** The last landing that knocked cards out of the Desgraciat round (`standing-fall`), for the Dempeus tab. */
export interface StandingFall {
  /** Bumps with every fall, so the tab replays it. */
  seq: number;
  /** The cards that fell, in card order. */
  cardIds: number[];
  /** The song that sank them (the snapshot's current song), or null. */
  songId: number | null;
  /** The count left after it: the tab's "−3 amb «…»" shows while the count still is this. */
  countAfter: number;
  /** When this device saw it (Date.now()). */
  atMs: number;
}

import { SpotifyConsole } from './spotify.svelte.ts';
import { ConsoleAddress } from './address.svelte.ts';
export class ConsoleModel {
  /** The laptop's http and https addresses, and which one this console is on (D684). */
  readonly address = new ConsoleAddress();
  readonly spotify = new SpotifyConsole(() => this.can('setGame'));
  /** When this page started (the pairing check waits a moment after it). */
  private readonly startedAt = Date.now();
  /** This device's label, set in the menu. It starts this console's clientId and reqIds, so it names who pressed what. */
  label = $state<string | null>(startingLabel());
  /** The engine's view (relay, or the demo transport with `?demo=`). */
  readonly show: ShowStore = createShow('tablet', { label: this.label ?? undefined });
  plan = $state.raw<GamePlan | null>(null);
  catalog = $state.raw<Catalog | null>(null);
  /** What the presenters' script takes from the plan, the cards' sides by the names printed on them. */
  readonly openingThanks = $derived(financialSponsors(this.plan).map((s) => s.name));
  readonly nightFacts = $derived(nightFacts(this.plan, this.catalog?.cardTypes ?? []));
  theme = $state<Theme>(DEFAULT_THEME);
  toasts = $state.raw<readonly Toast[]>([]);
  /** The toasts on screen (the others wait for an open dialog to close). */
  readonly visibleToasts = $derived(shownToasts(this.toasts));
  /** A modal dialog is open (the menu, «Comandament», a review's warning): new toasts wait behind it. */
  private dialogOpen = false;
  /** Each showing toast's timer, by id: a dialog that opens stops them. */
  private readonly toastTimers = new Map<number, ReturnType<typeof setTimeout>>();
  /** The latest resume code seen on this device (plan B), kept across reloads. */
  savedRecovery = $state<string | null>(readStored(CONSOLE.storage.resume));
  readonly savedResume = $derived(this.savedRecovery?.split('|', 1)[0] ?? null);
  /** The round's counted songs seen so far (each snapshot carries only the last 10), for the Futur tab. */
  landingLog = $state.raw<LandingLog>(EMPTY_LANDING_LOG);
  /** The round (`roundKey`) whose future this device chose to see; it hides again for a new round. */
  futureRevealedFor = $state<string | null>(null);
  /** The helpers' tab on this device. */
  helperTab = $state<HelperTab>('state');
  /** The engine's last `upcoming` answer (PRIVATE: the songs to come), kept while it matches the round on screen. */
  upcoming = $state.raw<UpcomingSongs | null>(null);
  search = $state<SearchState>({ mode: 'songs', query: '', digits: '', cardId: null, cardFuture: false, typing: false });
  /** Where each long list was scrolled (by its name), so a list keeps its place across tab switches. Not reactive. */
  readonly scrolls = new Map<string, number>();
  /** The Desgraciat round's last fall seen on this device (null: none yet this round). */
  standingFall = $state.raw<StandingFall | null>(null);
  /** The claim pad (logic/claim-pad.ts), while it's open. */
  pad = $state.raw<ClaimPadState | null>(null);
  /** The finalists' pad (logic/finale.ts), while it's open. */
  finalePad = $state.raw<FinalePadState | null>(null);
  /** The Dempeus tab's «Al revés» during the finale: this tablet faces the room (kept on this device). */
  finaleReversed = $state(readStored(CONSOLE.storage.finaleReversed) === '1');
  /** The next song is folded away: these presenters don't want to know it (kept on this device; shown by default). */
  nextHidden = $state(readStored(CONSOLE.storage.nextHidden) === '1');
  /** The menu's «Sons de la tauleta» (U182): this device's touch sounds (ui-sounds.ts), on by default. */
  uiSounds = $state(storedSoundsOn(readStored(CONSOLE.storage.uiSounds)));
  /** «Editar» in the finale: an × on each standing finalist (off by default, D183; off again when the finale ends). */
  finaleEditing = $state(false);
  /** The last step back inside a Check. */
  stepBack = $state.raw<StepBack | null>(null);
  /** The engine's answer to this console's last «Cartrons venuts» add or remove (CardsAdd.svelte shows it until the
   *  field is typed in again): what joined and what was in already, what was taken out and what wasn't in, or why it
   *  was refused. */
  cardsAddOutcome = $state.raw<CardsAddOutcome | null>(null);
  /** The add or remove this console sent last (its reqId), until the engine answers: `cards.lastAdd` or
   *  `cards.lastRemove`, or a refusal. A new one takes the place of one still unanswered. Not reactive. */
  private cardsSent: { reqId: string; cmd: 'addCardsInPlay' | 'removeCardsInPlay' } | null = null;
  /** The winner forms' text typed here, by claim (logic/winner-drafts.ts; F11): kept across snapshots and the forms'
   *  re-renders until the engine has it. Only the forms typed in have one. */
  winnerDrafts = $state.raw<ReadonlyMap<string, WinnerDraft>>(new Map());
  /** Each winner form's save, waiting for the typing to pause (F12, CONSOLE.autosave). Not reactive. */
  private readonly winnerSaveTimers = new Map<string, ReturnType<typeof setTimeout>>();
  /** When each winner form's save last left this console (one with no answer goes again). Not reactive. */
  private readonly winnerSentAt = new Map<string, number>();
  /** This console's presses of Parlem and Aguanta, from the touch screen and the Wii (the lock mirror, D234). */
  private readonly lockPresses = new LockPresses();
  /** The same, for the lock (`lockedBy`). */
  ownPresses = $state.raw<OwnPresses>(NO_PRESSES);
  /** The consoles the relay lists one by one (the lock's own-vs-other rule). */
  private readonly consoles = $derived(consoleIds(this.show.clients));
  /** The mirror's own presses sent (reqId → button), so a `busy` refusal of one tells this console it isn't the holder. */
  private readonly twoLevelSent = new Map<string, TwoLevelButton>();
  /** Who hears a refusal the lock explains (the Wii controller rumbles its «no» for the remote's). */
  private readonly lockRefusalListeners = new Set<(reqId: string) => void>();
  /** The claim the pad sent last: the engine's `unknownCard` rejection brings it back, its chips marked (D126). */
  private padSent: { reqId: string; claim: CommandFields['claim']; draft: ClaimPadState; revision?: number; expired?: boolean } | null = null;
  /** What the claim pad did about the round's Hold (F8: no song lands while it's open; logic/claim-pad.ts). Not reactive. */
  private padHold: PadHold = NO_PAD_HOLD;
  private padTalk: 'release' | 'stay' | null = null;
  /** Only a refusal of this pad's own Hold can undo its provisional ownership. */
  private padHoldRequest: { reqId: string; revision: number; talk: boolean; retry: boolean; expired?: boolean } | null = null;
  /** What this console last told the engine about its open pad (Q33, logic/pad-open.ts). Not reactive. */
  private padOpenSent: PadOpenMemory = NO_PAD_OPEN;
  /** The remote's presses of this console's pad seen so far (Q34). Not reactive. */
  private padPressesSeen: PadPressesSeen = NO_PAD_PRESSES;
  /** The finalists' pad as it was sent: a refusal of the set brings it back, the refused numbers in red. */
  private finaleSent: { reqId: string; pad: FinalePadState } | null = null;
  /** The finale was on in the last snapshot (the Dempeus tab is selected as it starts). Not reactive. */
  private finaleSeen = false;
  /** The moment (`upcomingMoment`) the songs to come were last asked for. Not reactive. */
  private upcomingAsked: string | null = null;
  /** What the tab picker last saw (logic/standing.ts helperTabAfter). Not reactive. */
  private tabMemory: TabMemory = EMPTY_TAB_MEMORY;
  /** The standing cards in the previous snapshot, and its round, for `standing-fall`. Not reactive. */
  private standingSeen: { key: string; ids: readonly number[] | null } = { key: '', ids: null };
  private fallSeq = 0;
  /** Pausa was on in the last snapshot (for `a-glide`). Not reactive. */
  private pausedSeen = false;
  /** The relay runs in test mode (`relay.mode { test: true }` on hello, logic/tests-mode.ts): the menu's «Proves» card
   *  shows. False until the relay says so, and again whenever the connection drops (the next hello says it again). */
  testMode = $state(false);

  /** Commands can reach the engine (relay connected, show page on it). */
  readonly online = $derived(isOnline(this.show.connected, this.show.showOnline));
  /** After losing the show the last snapshot stays on screen. No snapshot yet is just startup. */
  readonly stale = $derived(this.show.state !== null && !this.online);
  /** Opening a socket tells us nothing yet. Only a client list can say the show is absent. */
  readonly showAbsent = $derived(this.show.connected && this.show.clients.length > 0 && !this.show.clients.some(client => client.role === 'show'));
  /** A Check cannot reveal a result from a disconnected tablet's local clock. */
  readonly checkNow = $derived(this.stale && this.show.state ? this.show.state.atMs : this.show.now);
  /** The laptop's cloud link as this console knows it (the Núvol and Mòbils chips; logic/status.ts cloudView). */
  readonly cloud = $derived(cloudView(!this.show.demo && typeof location !== 'undefined' && !isLocalHost(location.hostname), this.show.linkCloud, this.show.clients));
  // The cloud can publish a phone message even with no show laptop. On the LAN
  // the relay must also have a working link. Do not treat cached state as connectivity.
  readonly canPublish = $derived(this.show.connected && (this.cloud.viaCloud || !!this.cloud.link?.online) && !!this.show.notice);
  readonly notice = $derived(this.show.notice);
  /** This console's last «Publica» or «Treu» from the menu's «Avís als mòbils» (logic/notice.ts), until the next. */
  noticeSent = $state.raw<NoticeSent | null>(null);
  readonly noticeStatus = $derived(noticeStatus(this.noticeSent, this.show.now, CONSOLE.notice.answerMs));
  readonly scene = $derived(sceneContext(this.show.flow, this.show.state));
  readonly controls = $derived(controlsModel({ state: this.show.state, flow: this.show.flow, online: this.online }));
  /** The printed cards' numbers for the keypads (F43: a key that can't lead to one is disabled), once cards.json loads. */
  readonly padCatalog = $derived(this.catalog ? padCatalog(this.catalog.cards.keys()) : null);
  /** The pads' rules: card numbers, and the printed ones when the catalogue is loaded (else the engine checks). */
  readonly padRules = $derived.by((): ClaimPadRules => {
    const cards = this.catalog?.cards ?? null;
    return { maxDigits: CONSOLE.cardDigits, max: CONSOLE.cardMax, catalog: this.padCatalog, maxCards: CONSOLE.claimMaxCards, known: (id) => (cards ? cards.has(id) : null) };
  });
  /** What a Claim is now (F13: the pad never asks; show-data.ts claimKind). */
  readonly claimKind = $derived(claimKind(this.show.state));
  /** What the pad's «Comprovar» would claim now, or null. */
  readonly padClaim = $derived(this.pad ? padClaim(this.pad, this.padRules, this.claimKind) : null);
  /** What the finalists' pad's big button would send now, or null. */
  readonly finaleCommand = $derived(this.finalePad ? finalePadCommand(this.finalePad, CONSOLE.finale.minFinalists) : null);
  /** "Go ahead" here: the control drawn as primary, and what the Wii's A sends (logic/default-action.ts); with a pad open
   *  on another console, that pad's big button, pressed there (Q34), and no control here is primary. */
  readonly defaultAction = $derived(this.resolveDefault(padElsewhere(this.show.state, (id) => isOwnId(id, this.clientId))));
  /** What the → key and the clicker send: the control this screen draws as primary; never another console's pad (Q34:
   *  the remote's A presses it there, the laptop's keys don't). */
  readonly keyDefaultAction = $derived(keyDefault(this.defaultAction));
  /** The step a press of the default action takes now (logic/default-action.ts defaultStep). */
  readonly defaultStep = $derived(defaultStep(this.defaultAction, this.show.state ? this.show.flow.scene : null));
  /** One press is one step (logic/default-action.ts DefaultSettle): when the default action last changed to another
   *  step, as App's effect notes it. Not reactive. */
  private readonly defaultSettle = new DefaultSettle(CONSOLE.defaultSettleMs);
  /** The same moment, for `defaultSettling`. */
  private defaultChangedMs = $state(Number.NEGATIVE_INFINITY);
  /** A press of the default action would be ignored now: it changed to another step under CONSOLE.defaultSettleMs ago
   *  (the root's `data-settling`, which the end-to-end tests wait on before pressing the big button). */
  readonly defaultSettling = $derived(this.show.now - this.defaultChangedMs < CONSOLE.defaultSettleMs);
  /** This console's open pad, as the engine hears of it (Q33): which, and whether its big button can send now. */
  readonly padHere: OwnPad | null = $derived(ownPad(this.pad ? { claimable: this.padClaim !== null } : null, this.finalePad ? { sendable: this.finaleCommand !== null } : null));
  /** Q33: the console with a pad open, by its name, while «Següent» is greyed here for it; null otherwise. */
  readonly padOpenBy = $derived.by(() => {
    const open = this.show.state?.padOpen;
    if (!open || isOwnId(open.clientId, this.clientId)) return null;
    return holderName(open.label, CONSOLE.labelPresets) ?? S.cluster.anotherConsole;
  });
  readonly inPlay = $derived(cardsInPlay(this.show.state?.cards.inPlay));
  readonly counted = $derived(this.show.state ? countedSongs(this.landingLog, this.show.state) : { ids: [], complete: false });
  readonly futureRevealed = $derived(this.show.state !== null && this.futureRevealedFor === roundKey(this.show.state.round));
  /** The songs to come, while the engine's answer is about the moment on screen. */
  readonly upcomingSongs = $derived(freshUpcoming(this.upcoming, this.show.state));
  /** Where the round's songs stand (logic/upcoming.ts). */
  readonly roundSongs = $derived(this.show.state ? roundSongs(this.landingLog, this.show.state, this.upcomingSongs) : null);
  /** Every song's title and artist this console knows. */
  readonly songInfo = $derived(songIndex(this.catalog, this.show.state, this.upcomingSongs));
  /** The round's printed cards (its card type, on its side), sold or not; empty until cards.json loads. */
  readonly roundCards = $derived.by(() => {
    const state = this.show.state;
    const printed = this.catalog?.cards;
    return state && printed ? roundCards(printed, roundCardType(state.round), roundSide(state.round)) : [];
  });
  /** The round's first Line and Quina, and who gets them, once the cards and the songs to come are known (Futur,
   * Cerca's card). */
  readonly forecast = $derived(
    this.show.state && this.roundSongs && this.roundCards.length ? forecastWins(this.roundCards, this.inPlay, this.roundSongs, this.show.state.round.lineConfirmed) : null,
  );
  /** No valid cards in play for the round in play or about to be shuffled (D335): the alert banner opens the menu's
   * «Cartrons venuts». */
  readonly noCards = $derived(
    this.show.state
      ? noCardsWarning({
          scene: this.show.flow.scene,
          intro: this.show.flow.intro,
          validCount: this.show.state.cards.validCount,
          inPlay: this.inPlay.ids,
          printed: this.catalog?.cards ?? null,
        })
      : false,
  );
  readonly alert = $derived(
    consoleAlert({
      connected: this.show.connected,
      showOnline: this.show.showOnline,
      hasState: this.show.state !== null,
      status: this.show.state?.status ?? null,
      audioStalled: Boolean(this.show.state?.audioStalled),
      musicAlert: this.show.state?.musicAlert?.kind ?? null,
      noCards: this.noCards,
      unpaired: looksUnpaired({
        connected: this.show.connected,
        heardClients: this.show.clients.length > 0,
        hasState: this.show.state !== null,
        hostname: typeof location === 'undefined' ? 'localhost' : location.hostname,
        connectedForMs: this.show.now - this.startedAt,
        graceMs: CONSOLE.pairingGraceMs,
      }),
    }),
  );

  /** The next-to-now morph captured at a landing, played once Ara sona shows that song. Not reactive. */
  private morph: Captured | null = null;
  private winnerGame: string | undefined;
  private readonly sent = new SentLog(CONSOLE.sentLogSize);
  private toastSeq = 0;

  constructor() {
    const planStore = planStoreForPage();
    this.plan = loadPlanForPage(planStore);
    planStore.subscribe(() => (this.plan = loadPlanForPage(planStore)));
    // Admin's saves reach this console at once: the relay (or the cloud) pushes the plan on every change.
    followPlanPushes(this.show.client, planStore);

    // The printed cards: song titles for the Check steps, and the cards for the Futur tab. Without cards.json the
    // snapshot's titles and "Cançó N" remain, and the Futur chart shows "—".
    loadCatalog()
      .then((catalog) => (this.catalog = catalog))
      .catch(() => undefined);

    // «Avís als mòbils»: this console's send has landed once the Avís heard is the one it asked for.
    this.show.client.onChange(() => (this.noticeSent = noticeLanded(this.noticeSent, this.show.client.notice)));

    this.show.client.on((event) => {
      if (event.type === 'claimPad.toggle' && isOwnId(event.owner, this.clientId)) {
        const state = this.show.state;
        if (state?.scene !== 'play' || state.round.number !== event.round || state.round.kind === 'desgraciat' ||
            state.suspense || this.dialogOpen || this.finalePad || this.padOpenBy !== null || !this.controls.claim.enabled) return;
        // The same actions as the tablet, including restoring the previous hold when dismissed.
        this.show.client.withVia('wii', () => this.pad ? this.closePad() : this.openPad());
      }
      if (event.type === 'upcoming') {
        const kept = acceptUpcoming(event, this.show.state);
        if (kept) this.upcoming = kept;
      }
      if (event.type === 'command.rejected' && event.reason === 'stalePress') {
        if (this.padSent?.reqId === event.reqId) this.padSent.expired = true;
        if (this.padHoldRequest?.reqId === event.reqId) {
          this.padHoldRequest.expired = true;
          this.padHold = NO_PAD_HOLD;
          this.padTalk = null;
        }
      }
      if (event.type === 'state') {
        // The pad's Hold can still be active after a delayed claim. On the same target, let the
        // presenter retry or cancel. Never replay a claim or release a different song's Hold.
        if (this.padSent?.expired) {
          const { draft, revision } = this.padSent;
          this.padSent = null;
          if (!this.pad && !this.finalePad && revision !== undefined && event.controls?.revision === revision &&
              (!event.padOpen || isOwnId(event.padOpen.clientId, this.clientId))) {
            this.pad = draft;
            this.padPressesSeen = NO_PAD_PRESSES;
          }
        }
        // «Cartrons venuts»: the engine merged this console's add (`cards.lastAdd` names its reqId), or took out its
        // remove's (`cards.lastRemove`).
        const sent = this.cardsSent;
        const answer = sent && (sent.cmd === 'addCardsInPlay' ? addAnswer(event.cards.lastAdd, sent.reqId) : removeAnswer(event.cards.lastRemove, sent.reqId));
        if (answer) {
          this.cardsAddOutcome = answer;
          this.cardsSent = null;
        }
        this.landingLog = recordLandings(this.landingLog, event);
        this.followStanding(event);
        // The winner forms keep what's typed here; a field nobody typed in follows the engine (F11).
        if (this.winnerGame && this.winnerGame !== event.winnerBook?.gameId) {
          this.winnerDrafts = new Map();
          this.winnerSentAt.clear();
          for (const timer of this.winnerSaveTimers.values()) clearTimeout(timer);
          this.winnerSaveTimers.clear();
        }
        this.winnerGame = event.winnerBook?.gameId;
        const drafts = followWinners(this.winnerDrafts, allPrizeRecords(event).map(w => {
          // A delayed save still carries the manual ID. Follow its official replacement's echo.
          const id = event.winnerBook?.promoted?.[w.claimId];
          const target = id && event.winners.find(row => row.claimId === id);
          return target ? { ...w, name: target.name, notes: target.notes } : w;
        }));
        if (drafts !== this.winnerDrafts) this.winnerDrafts = drafts;
        this.resendWinners();
        this.keepPadHold(event);
        this.followPadPresses(event);
        // a-glide: Pausa turns on or off, so A's badge moves: note where it is before the screen changes (D128).
        const paused = event.pause != null;
        if (paused !== this.pausedSeen) captureA();
        this.pausedSeen = paused;
      }
      // A step back inside a Check: the snapshot before it still says whether «Seguides» was on.
      if (event.type === 'check.unrevealed') {
        const check = this.show.state?.check;
        this.stepBack = { claimId: event.claimId, index: event.index, autoWasOn: check?.claimId === event.claimId && check.auto, atMs: event.atMs };
      }
      // next-to-now: at the landing the panels still show the old songs; once Ara sona shows it, fly it in.
      if (event.type === 'transition.landed' && shouldMorph(event.songId, shownNextId(this.show.state, this.nextHidden), prefersReducedMotion())) {
        this.morph = capture(event.songId);
      }
      if (event.type === 'state' && this.morph) {
        const morph = this.morph;
        this.morph = null;
        if (event.current?.songId === morph.songId) void tick().then(() => play(morph));
      }
      // Plan B: keep the engine's latest resume code on this device (never on the demo transport); none kept between
      // rounds, when the round it named is over (Q36).
      if (event.type === 'state' && !this.show.demo) {
        const next = nextSavedCode(this.savedRecovery, event.resume, (outOfPlayOf(event, this.plan)?.previous ?? null) !== null);
        if (next !== this.savedRecovery) {
          this.savedRecovery = next;
          writeStored(CONSOLE.storage.resume, next);
        }
      }
    });

    // «Proves» (test runs only): the relay's raw messages, since `relay.mode` isn't an engine event (yet).
    this.show.client.bus.on((message, { local }) => {
      if (!local) this.testMode = testModeAfter(this.testMode, message);
    });
    this.show.client.onChange(() => {
      if (!this.show.client.connected) this.testMode = false;
    });

    this.theme = resolveTheme(readStored(CONSOLE.storage.theme), DEFAULT_THEME, this.show.demo ? new URLSearchParams(location.search).get('theme') : null);
  }

  /**
   * The Desgraciat round on this device: Dempeus is selected as the round starts and when one card is left
   * (helperTabAfter), and the cards that fell since the last snapshot become `standingFall`.
   */
  private followStanding(state: ShowState): void {
    const picked = helperTabAfter(this.helperTab, this.tabMemory, state);
    this.tabMemory = picked.memory;
    if (picked.tab !== this.helperTab) this.helperTab = picked.tab;
    // The finale lives in the Dempeus tab (D187): selected as it starts; «Editar» goes off when it ends.
    const finale = state.finale != null;
    if (finale && !this.finaleSeen) this.helperTab = 'standing';
    if (!finale && this.finaleSeen) this.finaleEditing = false;
    this.finaleSeen = finale;
    const key = roundKey(state.round);
    const ids = state.standing?.cardIds ?? null;
    const sameRound = this.standingSeen.key === key;
    const fallen = fallenBetween(this.standingSeen.ids, ids, sameRound);
    if (!sameRound) this.standingFall = null;
    if (fallen.length && state.standing) {
      this.standingFall = { seq: ++this.fallSeq, cardIds: fallen, songId: state.current?.songId ?? null, countAfter: state.standing.count, atMs: Date.now() };
    }
    this.standingSeen = { key, ids };
  }

  /** Send a command. When it can't leave this device, a toast says so. Returns its reqId, or null. */
  act = <C extends AnyCommandName>(cmd: C, ...args: AnyCommandArgs<C>): string | null => {
    // A held control or a debounced edit can outlive the connection that enabled it.
    const reqId = this.can(cmd) ? this.show.send(cmd, ...args) : null;
    if (reqId === null) this.toast('error', S.toast.notSent(commandText(cmd)));
    else this.sent.remember(reqId);
    // A claim sent from the pad (its «Comprovar», or A) closes it; a refused number brings it back.
    if (cmd === 'claim' && reqId !== null && this.pad) {
      this.padSent = { reqId, claim: args[0] as CommandFields['claim'], draft: this.pad, revision: this.show.state?.controls?.revision };
      this.pad = null;
    }
    // The finalists sent from their pad («Començar final» or «Afegir a la final», A, the laptop's key) close it, and its
    // Aguanta goes: the songs go on as the presenters set them (D387, D180). A refused set brings the pad back (D168).
    if (cmd === 'finale' && reqId !== null && this.finalePad) {
      this.finaleSent = { reqId, pad: this.finalePad };
      this.finalePad = null;
      this.releasePadHold();
    }
    return reqId;
  };

  /** Open the claim pad: from now until it closes, no song lands (F8). */
  openPad(): void {
    this.pad = openPad();
    this.padHoldRequest = null;
    this.padHold = NO_PAD_HOLD;
    this.padTalk = null;
    const state = this.show.state;
    if (state && !state.pause && this.claimKind !== 'standing' && this.controls.hold.enabled) {
      const wasStay = state.scene === 'play' && state.hold?.ducked === false;
      const playing = state.status === 'playing' || state.status === 'transition';
      if (this.requestPadHold(state, true)) {
        this.padTalk = wasStay ? 'stay' : playing ? 'release' : null;
        if (playing) this.padHold = { held: true, asked: true };
        return;
      }
    }
    this.keepPadHold(state);
  }

  /** «Torna a la quina»: the pad closes, and the round plays on as it did before it opened (F8). */
  closePad(): void {
    this.pad = null;
    this.releasePadHold();
  }

  private requestPadHold(state: ShowState, talk: boolean, retry = false): boolean {
    const reqId = this.show.send('hold', talk ? { on: true, duck: true, silent: true } : PAD_HOLD);
    if (reqId === null) return false;
    this.padHoldRequest = state.controls ? { reqId, revision: state.controls.revision, talk, retry } : null;
    return true;
  }

  /**
   * F8: while the claim pad is open, the round is kept in Aguanta (logic/claim-pad.ts padHoldAfter), as it opens and
   * after any let-go; F74: the finalists' pad too. Quietly, as the lock's mirror: a command that can't leave, or a
   * refusal, toasts nothing.
   */
  private keepPadHold(state: ShowState | null): void {
    if (!state) return;
    if (state.scene !== 'play') this.padTalk = null;
    // TabletSync waits for a new snapshot after stalePress. Reconcile the still-open pad
    // once on that target, without releasing a Hold someone else has taken meanwhile.
    const expired = this.padHoldRequest?.expired ? this.padHoldRequest : null;
    if (expired) {
      this.padHoldRequest = null;
      this.padPressesSeen = NO_PAD_PRESSES;
      if (expired.retry || state.controls?.revision !== expired.revision ||
          (state.padOpen && !isOwnId(state.padOpen.clientId, this.clientId))) {
        this.pad = null;
        this.finalePad = null;
        return;
      }
    }
    const step = padHoldAfter(state, this.padHold, this.pad !== null || this.finalePad !== null);
    if (step.ask) {
      const talk = !!this.pad && !!expired?.talk;
      if (!this.requestPadHold(state, talk, !!expired)) return;
      if (talk) this.padTalk = 'release';
    }
    this.padHold = step.memory;
  }

  /**
   * Q33: tell the engine about this console's open pad (or that it closed), and say it again while it stays open, so
   * every console greys «Següent» (logic/pad-open.ts). Quietly, as the lock's mirror: a command that can't leave, or a
   * refusal (another console's pad is open), toasts nothing; a later call sends it again.
   */
  syncPadOpen(own: OwnPad | null, shown: ShowState['padOpen'], nowMs: number): void {
    if (!this.show.state) return;
    const step = padOpenStep(own, shown, (id) => isOwnId(id, this.clientId), this.padOpenSent, nowMs, CONSOLE.padOpen);
    if (step.send && this.show.send('padOpen', step.send) === null) return;
    this.padOpenSent = step.memory;
  }

  /** Q34: the Wii remote on another console (the Mac app's) pressed this console's pad's big button: the press its own
   *  A would send, once per press. */
  private followPadPresses(state: ShowState): void {
    const step = padPressStep(state.padOpen, this.padHere, (id) => isOwnId(id, this.clientId), this.padPressesSeen);
    this.padPressesSeen = step.seen;
    if (step.run) sendDefault(this.act, this.defaultAction);
  }

  /** The pad's Aguanta goes (the pad closed without a claim, its claim was refused, or the finalists were sent). */
  private releasePadHold(): void {
    const request = this.padHoldRequest;
    this.padHoldRequest = null;
    const state = this.show.state;
    const restore = this.padTalk;
    this.padTalk = null;
    const release = restore && state?.scene === 'play' && !state.pause && (state.hold?.ducked || this.padHold.asked)
      ? restore === 'stay' ? PAD_HOLD : { on: false }
      : padReleaseCommand(state, this.padHold);
    // Both messages may still be in flight. The opening can expire while this release is fresh.
    if (release) this.show.send('hold', request && state?.controls ? { ...release, ifPadHold: request.reqId } : release);
    this.padHold = NO_PAD_HOLD;
  }

  padPress(key: PadKey): void {
    if (this.pad) this.pad = padKey(this.pad, key, this.padRules);
  }

  /** «+ Un altre»: the typed number becomes a chip, or is refused (the pad shows why). */
  padAdd(): AddOutcome | null {
    if (!this.pad) return null;
    const { pad, outcome } = addTyped(this.pad, this.padRules);
    this.pad = pad;
    return outcome;
  }

  padRemove(cardId: number): void {
    if (this.pad) this.pad = removeChip(this.pad, cardId);
  }

  /** «Comprovar»: claim the pad's numbers. A number no printed card has stays on the pad, marked. */
  padSubmit(): string | null {
    if (!this.pad) return null;
    const claim = this.padClaim;
    if (!claim) {
      this.padAdd();
      return null;
    }
    return this.act('claim', claim);
  }

  /** The default action's step as it stands now (App's effect, as each change reaches this console). */
  noteDefault(step: string | null): void {
    this.defaultSettle.see(step, this.show.client.now());
    this.defaultChangedMs = this.defaultSettle.changedAtMs;
  }

  /** Whether a press of the default action goes through now (the big button, → and the clicker, the remote's A): not
   *  within CONSOLE.defaultSettleMs of it changing to another step (DefaultSettle). */
  defaultSettled(): boolean {
    return this.defaultSettle.settled(this.defaultStep, this.show.client.now());
  }

  /** A press of the big button, in Següent's place: it runs once the default action has settled (one press is one step:
   *  a press that lands on the button that has just taken its place is ignored). */
  pressBig(run: () => unknown): void {
    if (this.defaultSettled()) run();
  }

  /** The default action, with the pad open on another console (Q34), if any. */
  private resolveDefault(elsewhere: { ready: boolean } | null): DefaultAction | null {
    return defaultAction({
      state: this.show.state,
      flow: this.show.flow,
      nowMs: this.show.now,
      plan: this.plan,
      nextEnabled: this.controls.next.byDefault,
      can: (cmd) => this.can(cmd),
      pad: this.pad ? { claim: this.padClaim } : null,
      finalePad: this.finalePad ? { command: this.finaleCommand } : null,
      padElsewhere: elsewhere,
    });
  }

  // ---- the Desgraciat's finale (logic/finale.ts) --------------------------------------------------------------
  /**
   * Open the finalists' pad: to start the finale, or («+ Finalista») to add to it. From now until it closes, no song
   * lands (F74, as the claim pad's F8; the pads share what they did about the Hold, so a claim pad it replaces hands its
   * Aguanta over).
   */
  openFinalePad(): void {
    const finale = this.show.state?.finale;
    this.pad = null;
    this.finalePad = finale ? openFinalePad('add', finale.cardIds) : openFinalePad('start');
    this.keepPadHold(this.show.state);
  }

  /** «Torna a la quina» (or Escape): the pad closes, and the round plays on as it did before it opened (F74). */
  closeFinalePad(): void {
    this.finalePad = null;
    this.releasePadHold();
  }

  finalePadPress(key: PadKey): void {
    if (this.finalePad) this.finalePad = finalePadKey(this.finalePad, key, this.padRules);
  }

  /** ↵: the typed number's card shows privately; it's added while it stands (D168). */
  finalePadEnter(): FinaleEnterOutcome | null {
    const pad = this.finalePad;
    const state = this.show.state;
    if (!pad || !state) return null;
    const ctx = {
      cards: this.catalog?.cards ?? null,
      round: state.round,
      complete: this.counted.complete,
      active: pad.mode === 'add',
      landed: new Set(this.counted.ids),
    };
    const { pad: next, outcome } = finalePadEnter(pad, { ...this.padRules, maxFinalists: CONSOLE.finale.maxFinalists }, (id, set) => checkFinalist(id, set, ctx));
    this.finalePad = next;
    return outcome;
  }

  finalePadRemove(cardId: number): void {
    if (this.finalePad) this.finalePad = finalePadRemove(this.finalePad, cardId);
  }

  /** A tap on a standing card above the keys: its number is typed in, for ↵ to check and add (F76). */
  finalePadPick(cardId: number): void {
    if (this.finalePad) this.finalePad = finalePadPick(this.finalePad, cardId);
  }

  /** «Començar final» (or «Afegir a la final»): the set goes to the engine, and the pad closes (in `act`). */
  finalePadSubmit(): string | null {
    const command = this.finaleCommand;
    return this.finalePad && command ? this.act('finale', command) : null;
  }

  /** «Editar»'s ×: that finalist leaves the finale at once, with no confirmation (D183). */
  removeFinalist(cardId: number): string | null {
    const finale = this.show.state?.finale;
    return finale ? this.act('finale', { cardIds: withoutFinalist(finale, cardId) }) : null;
  }

  setFinaleReversed(on: boolean): void {
    this.finaleReversed = on;
    writeStored(CONSOLE.storage.finaleReversed, on ? '1' : '0');
  }

  setNextHidden(on: boolean): void {
    this.nextHidden = on;
    writeStored(CONSOLE.storage.nextHidden, on ? '1' : '0');
  }

  /** This console's clientId: the relay stamps it on its commands (`from`), so the engine's `twoLevelHeld` names it. */
  get clientId(): string {
    return this.show.client.bus.clientId;
  }

  /**
   * Parlem (`hold`) or Aguanta (`stay`) pressed here, on the touch screen or a Wii key: the engine hears the first press
   * (`twoLevelHold { on: true }`), so the other consoles show it locked (D234). Quietly: it's only a mirror, so neither
   * a command that can't leave nor a refusal toasts (`busy`: another console holds it, and its lock says so).
   */
  twoLevelPress(button: TwoLevelButton, source: LockSource): void {
    const command = this.lockPresses.press(button, source, this.show.client.now());
    this.ownPresses = this.lockPresses.presses;
    if (!command) return;
    const reqId = this.show.send('twoLevelHold', command);
    if (reqId === null) return;
    this.twoLevelSent.set(reqId, button);
    // Only the latest few can still be answered.
    for (const old of this.twoLevelSent.keys()) {
      if (this.twoLevelSent.size <= 8) break;
      this.twoLevelSent.delete(old);
    }
  }

  /** Hear the refusals the lock explains (a reqId of this console's); returns a function that stops. */
  onLockRefusal(listener: (reqId: string) => void): () => void {
    this.lockRefusalListeners.add(listener);
    return () => void this.lockRefusalListeners.delete(listener);
  }

  /** Let go of a two-level button here: the engine hears it when the last source lets go (Pausa's release included). */
  twoLevelRelease(button: TwoLevelButton, source: LockSource): void {
    const command = this.lockPresses.release(button, source, this.show.client.now());
    this.ownPresses = this.lockPresses.presses;
    if (command) this.show.send('twoLevelHold', command);
  }

  /** Every two-level button a source still holds, let go (the Wii remote went away). */
  twoLevelReleaseAll(source: LockSource): void {
    const commands = this.lockPresses.releaseAll(source, this.show.client.now());
    this.ownPresses = this.lockPresses.presses;
    for (const command of commands) this.show.send('twoLevelHold', command);
  }

  /** Whether another console holds `button` right now (the remote's lock, decided at a key's press). Not reactive. */
  heldElsewhereNow(button: TwoLevelButton): boolean {
    const own = { clientId: this.clientId, presses: this.lockPresses.presses, consoles: consoleIds(this.show.client.clients) };
    return heldByOther(this.show.client.state?.twoLevelHeld, button, own, this.show.client.now(), CONSOLE.lock) !== null;
  }

  /** Who holds `button` on another console (its label), while it's locked here; else null. Reactive. */
  heldElsewhere(button: TwoLevelButton): string | null {
    return lockedBy(this.show.state?.twoLevelHeld, button, { clientId: this.clientId, presses: this.ownPresses, consoles: this.consoles }, this.show.now, CONSOLE.lock);
  }

  /**
   * Parlem's (`talk`) or Aguanta's (`stay`) button locked here, by this console's name for the holder, else null: held on
   * another console (D234, `held`), or, in play, kept on by another console's open pad (Q33, `pad`). Parlem's chime
   * switch («Anunci») takes Parlem's. Reactive.
   */
  holdLock(mode: HoldMode): { by: string; why: 'held' | 'pad' } | null {
    const label = this.heldElsewhere(LOCK_BUTTON[mode]);
    if (label !== null) return { by: holderName(label, CONSOLE.labelPresets) ?? S.cluster.anotherConsole, why: 'held' };
    const pad = this.padOpenBy;
    return pad !== null && padLockedMode(this.show.state, true) === mode ? { by: pad, why: 'pad' } : null;
  }

  /** «Cartrons venuts»' «Afegeix»: the typed cards go to the engine, which merges them (D234). False when not sent. */
  addCards(ranges: string): boolean {
    return this.sendCards('addCardsInPlay', ranges);
  }

  /** «Cartrons venuts»' «Treu»: the typed cards go to the engine, which takes them out. False when not sent. */
  removeCards(ranges: string): boolean {
    return this.sendCards('removeCardsInPlay', ranges);
  }

  private sendCards(cmd: 'addCardsInPlay' | 'removeCardsInPlay', ranges: string): boolean {
    const reqId = this.act(cmd, { ranges });
    if (reqId === null) return false;
    this.cardsSent = { reqId, cmd };
    this.cardsAddOutcome = null;
    return true;
  }

  /** A Winner's form as this console shows it: what's typed here, else the engine's values. */
  winnerDraft(winner: WinnerInfo): WinnerDraft {
    return this.winnerDrafts.get(winner.claimId) ?? draftOf(winner);
  }

  /** A winner form's field typed in: it saves once the typing pauses (F12: no «Desa»). */
  typeWinner(winner: WinnerInfo, field: WinnerField, text: string): void {
    const claimId = winner.claimId;
    this.winnerDrafts = new Map(this.winnerDrafts).set(claimId, typed(this.winnerDraft(winner), field, text));
    clearTimeout(this.winnerSaveTimers.get(claimId));
    this.winnerSaveTimers.set(claimId, setTimeout(() => this.saveWinner(claimId), CONSOLE.autosave.textMs));
  }

  /**
   * Save a winner form now (the typing paused, or a field was left): its name and notes go to the engine (PRIVATE).
   * Quietly while offline: the form says it waits, and a later snapshot sends it (resendWinners).
   */
  saveWinner(claimId: string): void {
    clearTimeout(this.winnerSaveTimers.get(claimId));
    this.winnerSaveTimers.delete(claimId);
    const draft = this.winnerDrafts.get(claimId);
    if (!draft || !unsaved(draft) || !this.can('winnerInfo')) return;
    const patch = saveArgs(claimId, draft);
    if (this.winnerGame) patch.targetGame = this.winnerGame;
    if (this.act('winnerInfo', patch) !== null) this.winnerSentAt.set(claimId, Date.now());
  }

  /** What a winner form says where its «Desa» was. */
  winnerSaveStatus(winner: WinnerInfo): SaveStatus {
    return saveStatus(this.winnerDraft(winner), this.can('winnerInfo'));
  }

  /** A snapshot came: a winner form's save that couldn't leave (offline) or got no answer goes again. */
  private resendWinners(): void {
    for (const claimId of this.winnerSentAt.keys()) if (!this.winnerDrafts.has(claimId)) this.winnerSentAt.delete(claimId);
    const nowMs = Date.now();
    for (const [claimId, draft] of this.winnerDrafts) {
      const due = shouldResend(draft, { waiting: this.winnerSaveTimers.has(claimId), sentAtMs: this.winnerSentAt.get(claimId) ?? null, nowMs, retryMs: CONSOLE.autosave.retryMs });
      if (due) this.saveWinner(claimId);
    }
  }

  /** Whether `cmd` would be accepted now, as far as the console can tell (the engine has the last word). */
  can(cmd: AnyCommandName): boolean {
    return canSend(cmd, { state: this.show.state, flow: this.show.flow, online: this.online });
  }

  /** A rejection arrived: toast it when it answers one of this console's commands. */
  rejected(rejection: CommandRejected): void {
    // D234: this console's press of a two-level button lost to another console's (the mirror's `twoLevelHold`, sent
    // quietly): the hold isn't ours, so the lock shows here.
    const lost = rejection.reqId !== null && rejection.cmd === 'twoLevelHold' ? this.twoLevelSent.get(rejection.reqId) : undefined;
    if (lost && isLockRefusal(rejection)) {
      this.lockPresses.lose(lost);
      this.ownPresses = this.lockPresses.presses;
      return;
    }
    if (!isOwnRejection(rejection, this.sent)) return;
    // D234's lock, enforced by the engine: Parlem, Pausa, Aguanta or Suspens refused because another console holds the
    // button (a race within the network latency). No toast: the lock explains it; the remote rumbles its «no».
    if (isLockRefusal(rejection)) {
      if (rejection.reqId !== null) for (const listener of this.lockRefusalListeners) listener(rejection.reqId);
      return;
    }
    // «Cartrons venuts»: numbers that aren't printed (`invalid`, named in its detail) go back to the field, in red,
    // privately; any other refusal is the usual toast.
    if (rejection.reqId !== null && rejection.reqId === this.cardsSent?.reqId && rejection.cmd === this.cardsSent.cmd) {
      this.cardsSent = null;
      if (rejection.reason === 'invalid') {
        this.cardsAddOutcome = { kind: 'refused', error: refusalError(rejection.detail) };
        return;
      }
    }
    // A number that isn't a printed card (D126): privately, on the pad, never as a toast. The pad's Aguanta stays on.
    const sent = this.padSent;
    if (rejection.reason === 'unknownCard' && sent?.reqId === rejection.reqId) {
      this.padSent = null;
      this.pad = padAfterUnknown(sent.claim, rejection.detail);
      return;
    }
    // The pad's claim refused for any other reason (the toast says why): the round plays on, as when the pad closes.
    if (sent?.reqId === rejection.reqId && !sent.expired) {
      this.padSent = null;
      this.releasePadHold();
    }
    // The finalists the pad sent, refused (D168): back on the pad, privately, the refused number in red; no song lands
    // again while it's open (F74: its Aguanta is asked for once the release sent with the set shows).
    const finale = rejection.cmd === 'finale' ? finaleRefusal(rejection.reason, rejection.detail) : null;
    if (finale && this.finaleSent?.reqId === rejection.reqId) {
      this.finalePad = finalePadAfterRefusal(this.finaleSent.pad, finale);
      this.finaleSent = null;
      this.keepPadHold(this.show.state);
      return;
    }
    const text = finale ? S.finale.refusal[finale.refusal] : reasonText(rejection.reason);
    this.toast('error', S.toast.rejected(commandText(rejection.cmd), text), rejection.detail ?? null);
  }

  toast(tone: ToastTone, text: string, detail: string | null = null): void {
    const id = ++this.toastSeq;
    this.toasts = pushToast(this.toasts, { id, tone, text, detail, untilMs: this.dialogOpen ? null : Date.now() + CONSOLE.toastMs }, CONSOLE.toastMax);
    if (!this.dialogOpen) this.toastTimers.set(id, setTimeout(() => this.dismiss(id), CONSOLE.toastMs));
  }

  /** What holds a reload into a newer build (logic/update-holds.ts): the scene, this console's pad, a dialog. */
  updateMoment(): ConsoleMoment {
    return { scene: this.show.state?.scene ?? null, padOpen: this.padHere !== null, dialogOpen: this.dialogOpen };
  }

  /** A modal dialog opened or closed. Opening holds every toast; closing shows them again, each for its full time. */
  setDialogOpen(open: boolean): void {
    if (open === this.dialogOpen) return;
    this.dialogOpen = open;
    for (const timer of this.toastTimers.values()) clearTimeout(timer);
    this.toastTimers.clear();
    if (open) {
      this.toasts = holdToasts(this.toasts);
      return;
    }
    this.toasts = releaseToasts(this.toasts, Date.now() + CONSOLE.toastMs);
    for (const t of this.toasts) this.toastTimers.set(t.id, setTimeout(() => this.dismiss(t.id), CONSOLE.toastMs));
  }

  dismiss(id: number): void {
    clearTimeout(this.toastTimers.get(id));
    this.toastTimers.delete(id);
    this.toasts = dismissToast(this.toasts, id);
  }

  /** «Avís als mòbils»' «Publica» (a text) or «Treu» (null): to the cloud, straight from a console through the cloud,
   *  through the relay and the laptop's link from one on its network. False when it couldn't leave this device. */
  setPlayerSounds(on:boolean):boolean {
    return this.canPublish && typeof this.notice?.soundsDefault === 'boolean' && this.show.client.bus.sendRemote(soundsSetMessage(on));
  }

  sendNotice(text: string | null): boolean {
    if (!this.canPublish) return false;
    const message = noticeSetMessage(text);
    if (!this.show.client.bus.sendRemote(message)) return false;
    this.noticeSent = { text: message.notice, atMs: this.show.client.now(), landed: false };
    return true;
  }

  /** Refresh presence on the open connection so other consoles see this name in the picker. */
  setLabel(raw: string): void {
    const label = normalizeLabel(raw, CONSOLE.labelMaxLength);
    if (label === this.label) return;
    this.label = label;
    this.show.client.setConsoleLabel(label);
    writeStored(CONSOLE.storage.label, this.label);
  }

  setUiSounds(on: boolean): void {
    this.uiSounds = on;
    writeStored(CONSOLE.storage.uiSounds, storedSoundsValue(on));
  }

  /** To the laptop's https address, where the browser keeps the screen on (D684). */
  async toSecure(): Promise<void> {
    if (!(await this.address.toSecure())) this.toast('error', S.address.noAnswer);
  }

  setTheme(theme: Theme): void {
    this.theme = theme;
    writeStored(CONSOLE.storage.theme, theme);
  }

  /**
   * Ask the engine for the songs to come when the open tab needs them and the last answer is out of date (a landing,
   * Back, a new round). Called from an effect, so it runs again as those change. Quietly: no toast when offline.
   */
  askUpcoming(): void {
    const state = this.show.state;
    if (!state || !shouldAskUpcoming(wantsUpcoming(this.helperTab, this.futureRevealed), state, this.upcoming, this.upcomingAsked)) return;
    if (this.show.send('getUpcoming') !== null) this.upcomingAsked = upcomingMoment(state);
  }

  /** Show or hide the Futur tab's contents (this device only, for the current round). */
  revealFuture(on: boolean): void {
    const state = this.show.state;
    this.futureRevealedFor = on && state ? roundKey(state.round) : null;
  }
}
