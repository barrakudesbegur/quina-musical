// The projector stage's tunables: the one place for the numbers the stage uses. Geometry is in the
// reference box (1440×1080, the 4:3 projector), which is scaled to just fit the screen and then grows to fill it (F7). Look
// values (colours, type, durations of CSS motion) are not here: they are CSS custom properties in
// ui/tokens.css and stage/stage.css. Timings here are the ones the pure timing logic needs.
import type { NinoMoment } from '../../packages/ui/concepts.ts';
import type { NinoPose } from '../../packages/ui/ninos.ts';
import { CARD_PRICES_PATH } from '@quina/protocol';

/** The cloud: the player app's origin (the QR's link). */
const CLOUD_ORIGIN = 'https://quina.barrakudesbegur.org';

export const STAGE = Object.freeze({
  /** How many of the engine's Heat samples the stage keeps. */
  heatSamplesKept: 8,
  /** The reference box every scene is laid out in (px). */
  box: Object.freeze({ width: 1440, height: 1080 }),
  /**
   * The drum's band: the full width of the screen, 560 px from 72 px down the box, where the agreed board draws the drum
   * (D294, Abans-28nov-Projector-Joc: its floor shadow, window and pointer included). In the show page the real drum
   * shows through it, and on the projector page (/projector/) the page draws it in the band, sized from its height
   * (render/drum.css); with a demo fixture (?demo=), a labelled placeholder fills it.
   */
  drumBand: Object.freeze({ top: 72, height: 560 }),
  /** How many songs the row under the play scene's title shows: the ones before the current song (D294's board). */
  recentSongs: 3,
  /**
   * The Heat garland across the top (the S2 board on Projector-Joc: 1440 × 120, 4 swags, 34 bulbs), centred on the
   * screen and hung from its top edge, the hooks on the edge (`top`: the wire's height at the hooks in its own box,
   * which stage.css's `--stage-garland-top` puts 20 px down), so every bulb shows whole (F5, 29 Nov). Its lights play
   * the patterns of packages/ui/motion/garland.ts, with a flame behind every `flameEvery`-th bulb when very hot (17).
   * `wingSwags` more swags hang past each side of the boards' 1440 px, shown on screens wider than 4:3 (16:10, 16:9 and
   * wider: D276, F7), so the garland reaches the screen's edges; a wing must hold a whole number of bulbs (2 swags: 17),
   * and reaches 720 px out (up to 2880 box px, a 2.67:1 screen).
   */
  garland: Object.freeze({ width: 1440, height: 120, swags: 4, bulbs: 34, top: -14, sag: 62, flameEvery: 2, wingSwags: 2 }),
  /** How far a name's letters jump off their line on the beat (ANIMATIONS.md › On the beat): `up` in its own ems, `tilt`
   * in degrees. */
  letters: Object.freeze({
    title: Object.freeze({ up: 0.3, tilt: 5 }),
    welcome: Object.freeze({ up: 0.3, tilt: 6 }),
    shout: Object.freeze({ up: 0.21, tilt: 0 }),
  }),
  /** The Heat the Welcome's garland shows: no round is on yet. */
  welcomeHeat: 0.35,
  /** How often the garland repaints. Heat eases over ~20 s, so 4 Hz is plenty. */
  heatRepaintMs: 250,
  /** No optional DOM writes this close before a landing (ANIMATIONS.md budget). */
  quietBeforeLandingMs: 300,
  /** Rough countdowns: a clock time above this many minutes, rounded minutes below. */
  countdown: Object.freeze({ clockAboveMin: 90, fineBelowMin: 10, coarseStepMin: 5 }),
  /** `suspense`: the "?" breathes once per this period, speeding up towards the auto-release. */
  suspenseBreath: Object.freeze({ slowMs: 1600, fastMs: 800 }),
  /** `link-lost`: the relay must be gone this long before the dot turns red. */
  linkLostAfterMs: 3000,
  /** The Check marks a step when its snippet ends (ANIMATIONS.md `check-step`), or when it starts. */
  checkMarkAt: 'end' as 'end' | 'start',
  /**
   * `check-type`: the card-type badge gets its ✓ this long after the Check starts, once the plate and badge
   * have dropped in (never after the first snippet starts; the engine leaves 1.5 s before it).
   */
  checkTypeLeadMs: 900,
  /** `check-unreveal`: how long a step back's lifted mark stays (its lift-off is `--stage-dur-unreveal`, 240 ms). */
  checkUnrevealMs: 300,
  /**
   * Ninos stickers, by where they show: the moment whose pool they come from (packages/ui/concepts.ts › NINO_FOR; the
   * stickers are packages/ui/assets/ninos). Each scene picks with ninoFor(moment, seed), the seed changing from one
   * occurrence to the next (the card number, the round number), so the same figure doesn't come back every time
   * (the user's canvas comment #86). A null moment leaves the sticker out (its plaque centres its text instead).
   * - `checkFailed`: the squashed ninos beside a failed Check's big ✗ (`check-result`), by card number.
   * - `before`: the sitting nino on the QR's top-right corner before the Game.
   * - The Desgraciat round: `standUp`, a hands-up nino beside the round's name at its intro ("everyone stand up"; its
   *   Celebration is a Quina's, D331).
   * - `pause`: the meditating nino over «Tornem de seguida» while the presenters' Pausa is on; it breathes
   *   (ANIMATIONS.md › pause).
   * A Celebration has no ninos (F9, 29 Nov): only a Quina's sponsors' stickers.
   */
  stickers: Object.freeze({
    checkFailed: 'failedCheck' as NinoMoment | null,
    standUp: 'standUp' as NinoMoment | null,
    before: 'before' as NinoMoment | null,
    pause: 'pause' as NinoMoment | null,
  }),
  /**
   * The Celebration's layout in the box (px; boards Projector-Linia-D302, D330): «LÍNIA!» or «QUINA!» and the round's
   * gold plate sit together in the middle of the screen, on the plain night sky (F9: no drum behind them). `titleTop`
   * and `plateTop` are their tops; `lightAt` is where the rays turn, behind the title's middle (its 272 px type at line
   * height 0.9: its top + 122), so the light comes from behind the shout (D330). A Line's has no stickers round it (the
   * user, 17 Dec 2026), so the same three sit 70 px lower: as much sky under the plate as between the garland and the
   * title.
   */
  celebration: Object.freeze({
    line: Object.freeze({ titleTop: 370, plateTop: 680, lightAt: 492 }),
    bingo: Object.freeze({ titleTop: 300, plateTop: 610, lightAt: 422 }),
  }),
  /**
   * A Quina's Celebration's sticker collage, all its round's sponsors (D312, D317, 18 Dec 2026; packages/ui sticker-collage.ts): spread over the
   * whole screen (F9) below the garland (`top`, px: its lowest bulbs and their halos) and `inset` in from the other
   * edges, round the title's words and its plate (each grown by `margin` for their ink outline and drop). More than fit
   * at the floor turn pages every `pageMs`.
   */
  celebrationCollage: Object.freeze({
    top: 124,
    inset: 24,
    margin: 16,
    pageMs: 6000,
    /** The Quina's party (ANIMATIONS.md `quina-party`): the shout's letters start this long after it comes on, slammed in;
     * the stickers this long after their page is drawn, all of them on; `lean` degrees to each side, `up` px off. */
    partyMs: 1000,
    settleMs: Object.freeze({ first: 1900, next: 1000 }),
    dance: Object.freeze({ lean: 5.5, up: 20 }),
  }),
  /**
   * A round's intro's sticker collage, the round's sponsors (the user, 18 Dec 2026; packages/ui/plan.ts roundSponsors):
   * the Celebration's stickers and spread (sticker-collage.ts, COLLAGE_LOOKS.projector: the same floor, gap and tilts)
   * over the whole screen round the round's name, which sits in the screen's middle while they show (stage.css
   * `data-sponsors`). The name is the hero, and it is 120 px type, not the Celebration's 272 px shout, so the stickers
   * aim smaller: `fill` of the free space, and at most `ceiling` (a lone sponsor 360 × 225, not 480 × 300); never under
   * the floor (240 × 150, read from the back of the tent). No garland hangs at an intro (D612), so `top` is the same
   * inset as the other edges; `margin` grows the name, the nino and the turning card for their outlines and drops. More
   * than fit at the floor turn pages every `pageMs`.
   * `few`: up to `upTo` sponsors don't spread over the screen (one alone in a corner reads as a mistake): the name rises
   * by half of `band` and they sit in a band that tall under it, `widthEach` px wide for each, centred: one under the
   * name, two side by side; there they aim for `fill` of the band, so they reach the ceiling.
   */
  introCollage: Object.freeze({
    top: 24,
    inset: 24,
    margin: 16,
    pageMs: 6000,
    fill: 0.18,
    ceiling: Object.freeze({ unit: 225, side: 440 }),
    /** How much the name swells as it answers the stickers, on the beat (ANIMATIONS.md `sticker-beats`). */
    answer: 0.09,
    few: Object.freeze({ upTo: 2, band: 330, widthEach: 520, fill: 0.5 }),
  }),
  /**
   * `celebrate-end` (F9; the round after a Check too, U258): how long the next screen's entrance from the edges runs,
   * all its pieces in place (the drum
   * 120 + 700 ms, the last-3 row 240 + 600 ms; the Break's wall 100 + 700 ms), with a frame or two to spare. Its times
   * are stage.css's.
   */
  celebrateEndMs: 1000,
  /**
   * `round-leave` (F65): `celebrate-end`'s return to the round, backwards (the row 600 ms, the drum 700 ms, the rest
   * fading over 480 ms, all from the swap: gone by 700 ms), with a frame or two to spare; then the round's screen hides
   * and the band's cover comes back. Its times are stage.css's.
   */
  roundLeaveMs: 760,
  /**
   * The sponsors' stickers before the night (D309; packages/ui sticker-wall-dom.ts): one row, the tallest sticker
   * `height` px (the logo strip's tile was 150; 160 until the user's 4 Dec test: "we can make the logos a bit larger if
   * the top pading is made smaller", which gave it the scene's top), `gap` px apart, panning at `sponsorStrip.pxPerSec`
   * (its pages under reduced motion every `sponsorStrip.pageMs`). Every sticker at one zoom (D336), whatever its shape.
   */
  beforeStickers: Object.freeze({ rows: 1 as const, height: 210, gap: 32 }),
  /**
   * The Desgraciat's finale on stage (board Projector-Desgraciat-Final; ANIMATIONS.md › The finale on stage):
   * - `band`: the drum's band while it's on, smaller and higher so the stage fits under the title (the show page's drum
   *   follows `--stage-band-*`);
   * - each finalist's nino is their pose (packages/rules/finale.ts `FINALE_POSES`), tinted by its hue; the winner wears
   *   `winner`, the party nino;
   * - `dance`: the finalists' dance while the song plays;
   * - `confetti`: «Salvats!»'s slow paper confetti (D185), from the ribbon, in the look of `STAGE.paper`.
   */
  finale: Object.freeze({
    band: Object.freeze({ top: 70, height: 330 }),
    winner: 'confeti' as NinoPose,
    /** The finalists' dance (ANIMATIONS.md `line-dance`): `lean` degrees and `sway` px to each side, `up` px on the bar's
     * jump, and wider and shorter as they land; from `afterMs` after the landing, in and out over `easeMs`. */
    dance: Object.freeze({ lean: 7, sway: 7, up: 58, squash: Object.freeze({ wide: 0.09, short: 0.12, tall: 0.05 }), afterMs: 4000, easeMs: 400 }),
    confetti: Object.freeze({ count: 180, durationMs: 9000, origin: Object.freeze({ x: 0.5, y: 0.56 }), spread: 0.5 }),
  }),
  /**
   * The sponsor strip before the Game and in the Break (G4; the user's canvas comments #88 and S4, which has a follow-up
   * coming: ANIMATIONS.md `sponsor-pan`). Its knobs: `pxPerSec`, the pan's speed; `rows`, how many rows the list is split
   * into (each pans on its own). The tile's size is stage.css's `--stage-sponsor-w` / `-h`; `tileStepPx` is one tile and
   * its gap at that size, used only until the row is measured. Under reduced motion it pages instead (`sponsor-pages`):
   * `perPage` tiles a row (as many as fit the 1440 px box) and `pageMs` a page.
   */
  sponsorStrip: Object.freeze({ rows: 1, pxPerSec: 60, tileStepPx: 264, perPage: 5, pageMs: 8000 }),
  /**
   * The Break (board Projector-Descans-D342, approved by D359), in the box (px):
   * - `timeline`: the night's timeline at the top, its row `top` and `height` (the pill 100 px high, 8 px round the
   *   balls); 84 px balls `gap` apart, the long Descans's gap `longGap` (model/break-timeline.ts).
   * - `wall`: the two-row sticker wall (D339, D342; packages/ui sticker-wall-dom.ts), `top` and `height` (both rows and
   *   the gap between them: the tallest sticker fills a row, 221 px as on the board, the top row's bottom at 846 px and
   *   the bottom row 28 px under it, so a very tall sticker in the bottom row is cut by the screen's edge, as drawn),
   *   `gap` between stickers and between the rows, at `sponsorStrip.pxPerSec`.
   * The countdown and the price sit centred in the room between the two (stage.css).
   */
  break: Object.freeze({
    timeline: Object.freeze({ top: 36, height: 110, ball: 84, gap: 22, longGap: 120, pillPad: 8 }),
    wall: Object.freeze({ top: 625, height: 470, gap: 28 }),
  }),
  /** The Shuffle's wall of covers (model/vortex.ts has the rest of its look, packages/rules/shuffle-motion.ts its times). */
  shuffle: Object.freeze({
    /** The wall fills the screen, this far in from its edges (px; 1360 × 1000 at 4:3). */
    margin: 40,
    /** With reduced motion, the area's bottom left to the «Barrejant…» caption, so it never sits on the last row. */
    captionRoom: 80,
    /** A Shuffle without its show (the console's «Barreja a cada quina» off): the drum fades in this fast, turning. */
    quickFadeMs: 180,
  }),
  /**
   * The projector's paper confetti (D185: the phones' particles, packages/ui/motion/paper-confetti.ts), on one canvas:
   * a slow fall of about 55 px/s on the 1080 px box, bigger pieces than the phones', the finale's colours with an ink
   * outline. «Salvats!» (`finale.confetti`) and every Celebration's rain (`confetti`) share it.
   */
  paper: Object.freeze({
    fallShare: 0.05,
    size: Object.freeze({ min: 12, max: 22 }),
    // The palette's fills (G3: one palette, tokens.css): gold, live, pink, cyan, snow, orange. Were the near-misses
    // #FF6FB5, #4FC3FF and #FF8A1F (27 Nov).
    colors: Object.freeze(['#FFC531', '#3EE07F', '#FF4FA3', '#5CC8FF', '#FFF6E5', '#FF8200']),
    outline: '#17132B',
  }),
  /** Each Celebration's paper rain (ANIMATIONS.md `celebrate`): from a little above the middle, across the whole width. */
  confetti: Object.freeze({
    line: Object.freeze({ count: 120, durationMs: 14000, origin: Object.freeze({ x: 0.5, y: 0.3 }), spread: 1 }),
    bingo: Object.freeze({ count: 200, durationMs: 14000, origin: Object.freeze({ x: 0.5, y: 0.3 }), spread: 1 }),
  }),
  /** `credits`: the after-the-Game roll's speed. */
  creditsPxPerSec: 40,
  /** The credits' stickers (D309): every one at one zoom, the tallest this many px high (D336). */
  creditsStickerPx: 150,
  /** The player app, for the QR before the Game (never in play, nor in the Interval: the user's review). */
  playerApp: Object.freeze({ origin: CLOUD_ORIGIN, label: 'quina.barrakudesbegur.org' }),
  catalogUrl: '/cards/cards.json',
  /**
   * The cards' prices, from comandes (packages/ui/data/card-prices.ts; protocol card-prices.ts), asked at the page's own
   * origin: the cloud's Worker route online, the relay on the laptop, which forwards to the cloud it is linked to
   * (relay/card-prices.ts), so a laptop never shows another cloud's prices. Asked every `refreshMs` and dropped `maxAgeMs`
   * after the last answer, so a cloud that can't be reached shows no price rather than an old one.
   */
  cardPrices: Object.freeze({ url: CARD_PRICES_PATH, refreshMs: 15_000, maxAgeMs: 60_000 }),
} as const);

/** The projector page's own tunables (projector.ts, D348, D349). */
export const PROJECTOR = Object.freeze({
  /** The round trips to the relay (packages/rules/time.ts RoundTripClock): the best of the last `keep`; `burst` of them
   * `burstEveryMs` apart at the start, then one every `everyMs`. `burst` pings in a row with no pong (the cloud with the
   * laptop's link away) slow it to one every `unansweredEveryMs` until a pong comes, which brings the usual cadence
   * back at once. */
  clock: Object.freeze({ keep: 16, burst: 8, burstEveryMs: 120, everyMs: 2000, unansweredEveryMs: 10_000 }),
  /** The calibration flash's length: about six frames, one flash per click (1.5 s apart, far under three a second). */
  flashMs: 100,
});
