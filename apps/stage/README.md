# stage/: the projector

The audience screen's scenes, in plain TypeScript and the DOM. It follows the show, never commands it. The brief is `docs/show-ui-and-platform-decisions.md` › Projector, and the motion is `packages/ui/ANIMATIONS.md` › Projector.

- **In the show page:** it mounts over the drum with `mountStage(el, { bus })` (see Integration).
- **The projector page** (`/projector/?screen=N`, D348; the relay serves this folder's page there, `/stage/` too, and the cloud at the same address for the online screens, D300: its socket there is `/ws/projector`): display only, client id `screen-N`, role `drum`. It mounts the stage with `{ projector: { client, now } }` and draws the drum itself in the band's rail (`handle.drumSlot`; `projector.ts`, below). With a fixture, `?demo=<fixture>`, it mounts `{ client }` instead and the band holds a placeholder (fixtures have no drum). Add `?debug` to log every animation moment, and `?measure=1` to log each landing's and calibration flash's frame against when it was due (`window.quinaProjector.landings`, `.flashes`).

## The projector page (D348, D349, D355)

- **The drum** (`render/drum.ts`, `render/drum.css`, `render/drum-cards.ts`, `model/drum-look.ts`): the agreed drum (D294), drawn from a `DrumMotion` (packages/rules/drum-motion.ts). The show page draws its engine's own; the projector page keeps a copy built from the engine's `drum` snapshots (`DrumMotion.load`: each motion solved again from its call, so it lands on the same tile at the same time). A snapshot is taken when the page's picture reaches the moment it was sent. A Spin starts from the covers on screen (29 Nov, F24, ANIMATIONS.md `drum-depart`): the last landing leaves the motion's cards as the Spin is pressed, but the drum draws the cards as they were (`DrumMotion.shown`, `departedView`) until its place has turned out of view, the landing's card marked `data-leaving` (and hidden once the Spin is under way: the stage flies its cover into the played cards from there). Some Spins fake out (F4, `fake-out`): the call's seed decides it (`spinMotion`), so every screen draws the same one.
- **Its clock:** round trips to the relay (`clock.ping`/`clock.pong`, packages/rules/time.ts `RoundTripClock`, the best of the last 16), mapping the show's sound-out epoch ms to this page's clock. A burst 120 ms apart until it has 8, then one every 2 s (config.ts `PROJECTOR.clock`); 8 pings in a row with no pong (the cloud answers none while the laptop's link is away) slow it to one every 10 s, since every message to the cloud is billed and nothing comes back until the link does; the first pong brings the usual cadence back at once, the burst while the clock has few round trips (tests/ui/stage/projector-ping.test.ts). The relay on the LAN answers every ping, so there it never slows.
- **Its delay** (`relay.screens` from the Mac app): the page draws at the show clock minus its delay (positive = the picture later, D372), the stage's scenes too. A new delay is taken while the drum stands still or as a new motion starts, never mid-Spin.
- **«Identifica»** (`relay.identify`): its name, large, until `untilMs`. **Calibra** (`calibrate.tick`): a white flash at the click's `atMs` plus its delay (the latest delay at once), 100 ms.
- **Privacy:** the relay and the cloud send a projector page only the events the stage draws, the state and the plan redacted (packages/protocol/projector.ts `projectorMessage`, `projectorState`, `projectorPlan`; tests/ui/stage/projector-state.test.ts: the stage draws the very same view from them, in every fixture). Online, the plan comes only as that push (the page's cloud plan store keeps it by its `savedAtMs`); `/api/plan` is behind the organizers' login.

## Layout

The projector is 4:3 and far from the audience, but the stage must also work at 16:10, 16:9 and whatever the second display is (D276), and the projected picture is the whole screen (the user's F7, 29 Nov): nothing is letterboxed or pillarboxed, and nothing fades at the screen's edges.
- **The box is the screen.** Every scene is laid out in box px: the boards' **1440×1080 reference box**, scaled so it just fits, and then as big as the screen at that scale: 1080 high and as wide as the screen (1440 at 4:3, 1728 at 16:10, 1920 at 16:9, 2560 at 2560×1080), or 1440 wide and taller on a screen taller than 4:3 (`model/layout.ts` `fitBox`; `--box-w`, `--box-h`, `--box-scale` on the root; `SceneEnv.box()` for the renderers). Sizes come from `--stage-text-*` and stay the boards' px, so 4:3 looks as it did. What the boards put against an edge stays against it (the round's plate, the garland, the last-3 row, the link dot), what they centre stays centred at its size (titles, the before-the-night row with its QR, the Check's card, the Celebration's shout, the Break's timeline, countdown and price, the finale's finalists), and what spans the board spans the screen (the drum's band, the garland's wings, the sticker walls, the last-3 row's tiles, the Shuffle's wall of covers, the credits' rows, the flash, the paper, the Pausa, the scrims, the finale's floor and light). ANIMATIONS.md › Projector, "Every screen shape".
- **The drum's band** is 560 px from 72 px down the box, where the agreed board draws the drum (D294, `Abans-28nov-Projector-Joc`), across the whole screen. It has no frame; the page draws the drum, its floor shadow, window and pointer in it, sized from its height.
- **The ground** is every board's starry night (`--sky-stars-large`, tokens.css), fixed to the screen; the show page paints the same under the band, so it reads as one sky.
- **The garland** hangs from the screen's top edge, its hooks on it, so every bulb shows whole (the user's F5, 29 Nov); the boards' 1440 px of it centred, and on a screen wider than 4:3 (`data-wide` on the root) its wings past them, out to 2880 px (`STAGE.garland.wingSwags`).
- **The Celebration** (the user's F9, 29 Nov) cuts in under its flash on the plain night sky: the drum's band and the scene before it go at once (no drum behind it, no ninos), and on a Quina's only the stickers of all its round's sponsors (who gives its Quina's and its Line's prizes, then the money-only sponsors spread to it: `packages/ui/plan.ts` `roundSponsors`, the user, 18 Dec 2026) spread over the screen (`packages/ui/components/sticker-collage.ts`). A Line's shows no sponsors, whatever its prize in the plan (the user, 17 Dec 2026: they take part only in the Quines), so its title and plate sit 70 px lower, in the middle of the free sky. When it ends, the next screen comes in from its edges (`celebrate-end`): after a Line the drum slides down into its band (the band's rail, `StageHandle.drumSlot`, where the projector page draws the drum) and the last-3 row slides up; after a Quina the Break's timeline drops in, its countdown and price grow in and its wall rises; at the night's end «Gràcies…» drops in and the credits rise. The show page's own drum (overlay) can't slide: its band's cover fades. The round comes back from a Check the same way (U258): the drum slides down and the row up as the Check fades, on the same «Següent» that starts the next Spin after a failed Check.
- In play (the agreed board, D294; the Desgraciat's play screen follows it):
  - the round's name on its gold plate in the top-left corner, over the Heat garland;
  - the current song's ink-stroked title and gold artist under the band (from 640 px); a long one shrinks to fit one line, down to a floor (title 72 px, artist 40 px), then wraps to two balanced lines at the floor; never «…» (D344: model/text-fit.ts's rule, render/text-fit.ts measures on the real fonts, the CSS's `--text-fit-*` give the range);
  - the 3 songs before it in one row 36 px off the bottom, fading along the row.
  - from a Spin's (or a Suspense's) start until its landing there is no title: the current song has become the row's newest card, its words and its cover (from the drum's window) flying there (29 Nov, F3: ANIMATIONS.md `spin`, `model/songs.ts` `playLayout`); the landed song's title slams in at the landing.
- **A round's intro** shows its name and the same stickers as its Quina's Celebration, the round's sponsors (the user, 18 Dec 2026), spread the same way round the name, which sits in the screen's middle while they show (`render/round-start.ts`, `STAGE.introCollage`). They slap on as the name has risen (`scene-enter`) and go as the Shuffle starts; the name is back under the band as its ring locks. No prizes (D311).
- **The Shuffle** (`render/vortex.ts`, `model/vortex.ts`; ANIMATIONS.md `shuffle`) draws the round's covers as the drum's own cards, in the drum's space but over the whole screen (its own layer, between the band and the scenes), from the show's clock and `packages/rules/shuffle-motion.ts`. It ends as the drum at rest, so the band is uncovered in the frame its layer goes. Until then the band stays covered: the drum under it holds the last round, then the new one. Try it at `/projector/?demo=shuffle` (reload to replay; the one fixture whose page draws a drum).

## Structure

| Layer | Files | Rule |
|---|---|---|
| Privacy boundary | `view.ts` | `stageView(state, flow, plan, catalog, notes)` returns only what the projector may draw. The DOM code reads nothing else |
| Pure rules | `model/*.ts` | No DOM, no clock, no randomness unless injected. Tested in `apps/show/tests/ui/stage/` |
| Feed | `source.ts` | Turns the show page's Bus (local emissions only) or a `ShowClient` into one read-only feed. Strips `to` and `drum.targetId` from Spin events |
| Controller | `stage.ts` | `mountStage`. Keeps the snapshot, draws the view, runs one frame loop and fires the moments |
| Renderers | `render/*.ts` | One small class per scene that updates its own nodes. Text goes in only through `textContent` |
| Look | `stage.css` | Everything is scoped under `.stage-root`, and values come from `packages/ui/tokens.css` plus the stage's component tokens at its top |
| Words | `strings.ts` | Catalan, building on `packages/ui/i18n/ca.ts` |
| Tunables | `config.ts` | Geometry, rotation periods, Shuffle split, confetti counts, the player app URL |

### Privacy

The stage holds the full state, but these never reach the view:
- the next song (`next`, `transition.to`, `drum.targetId`);
- the Queue;
- possible winners;
- the Phase;
- claims (`completeSince` and `warnings` included);
- winners' names and notes;
- winning card numbers: not secret, but never shown (the user's review), so no list of winners or `cardIds` comes out. Only the Check names the card being checked, and the Desgraciat's finale its finalists (below);
- the cards' contents: the finale's «Salvats!» is worked out from the printed cards inside `model/finale.ts`, and only its moment comes out.

Songs are named only from landings (the `transition.landed` event, or the snapshot's `landings` and `current`), and only from their landing time. `apps/show/tests/ui/stage/view.test.ts` fills every private field with a secret and checks that none comes out, in every fixture.

### Failure behaviour

- **Relay lost:** the scene stays. After 3 s a small dot turns red (`link-lost`).
- **`cards.json` or covers missing:** titles still show, from the snapshot. A Check grid shows only the revealed songs.
- **An odd Check in a snapshot** (no `revealed`, an older engine): it draws as a Check with nothing revealed, never a crash (the stage runs inside the show page).
- **The last card's fail:** the engine goes straight back to the round (scene `play`, Hold `checkFailed`) as the cue plays, so the stage keeps that Check on screen, with its fail moment, while that Hold lasts (`model/check.ts` › `shownCheck`); then the round comes back from its edges (`celebrate-end`, U258). A projector reloaded meanwhile shows the round.
- **The Desgraciat round's Check** (D383): the console's only. The projector stays on the round (`view.ts` › `sceneView`), so it draws no standing Check and plays no Check moment there; the finale on stage is the public moment (D166).
- **No plan:** the night's preview and the sponsor blocks hide (no prize shows on the projector for now, plan or not: D311). A normal round is named by its plan number ("Quina N"; no screen shows a round total, D305). The Check's type badge still names the type (below).
- **The cards' prices** (before the night: every type's; the Break: the coming round's) are comandes's, read from `/card-prices.json` at the page's own origin (the cloud's Worker route online; on the laptop the relay's, which forwards to the cloud its link is connected to: `apps/show/relay/card-prices.ts`) (`packages/ui/data/card-prices.ts`, shared with the phone's Break page; protocol `card-prices.ts`) every 15 s and as those scenes come on. With no answer for a minute (no internet, no cloud link running, comandes down) or the Game not linked to a comandes event, no price shows: never card-types.json's, never an old one. A demo (`?demo=`) asks no cloud: `&prices=<url>` names a /card-prices.json to show.
- **`card-types.json` missing or broken:** card type names and colours fall back to the plan's old copy (`plan.cardTypes`, deprecated) while plans carry one, then to "Cartró <id>" in a neutral colour.
- **QR can't be drawn:** the short link shows in its place.
- **Ninos stickers:** the game-style versions (flat colour, white sticker border) of `brand/ninos/` live in `packages/ui/assets/ninos` (made by `tools/ninos/stickers.ts`) and are drawn by `packages/ui/components/nino-dom.ts`. `STAGE.stickers` names each spot's moment, and the scene picks from that moment's pool (`packages/ui/concepts.ts` › `NINO_FOR`) by a seed that changes each time (the card number, the round), so the same nino doesn't always come back: the sitting nino on the QR before the Game, two different ninos either side of each Interval's countdown, the dizzy squashed nino beside a failed Check's ✗ (D332). A Celebration has none (the user's F9, 29 Nov: only a Quina's sponsors' stickers). A null moment is left out.

### The Desgraciat's finale

When the presenters start the finale (`state.finale`, D161, D166–D168, D180–D187), the play scene becomes a stage (`model/finale.ts`, `render/finale.ts`; board `Projector-Desgraciat-Final`, ANIMATIONS.md › The finale on stage):
- the drum's band shrinks to `STAGE.finale.band` (top 70, height 330 in the box), so the show page's drum, which follows `--stage-band-*`, gets smaller too;
- the last-3 row gives way to a floor with one nino per finalist (their pose and tint from `packages/rules/finale.ts`), their number on a plate, in ascending order; fewer stand bigger (D184);
- the finalists' numbers and fates are public by design (D161: they're on stage); `view.ts` gives only number, fate, look and timing;
- a fall shows from its landing time and leaves at the next Spin; «Salvats!» (D181) plays the ribbon, the light, the phones' two spotlights and the slow paper confetti (`packages/ui/motion/paper-confetti.ts`, D185); one left gets the party nino, gold.

The Celebration of that round is a Quina's: «QUINA!», with the plate naming the round («QUINA DEL DESGRACIAT», D331).

## Theming

A theme targets these hooks without touching any logic:
- `data-scene` on each scene's `<section>`, plus `data-scene` on the root for the current scene;
- `data-anim` with the ANIMATIONS.md hook names;
- `data-state` on Check cells (`pending`, `playing`, `landed`, `missed`, `idle`), `data-replay` on the cell whose snippet a step back replays, and covers (`loading`, `loaded`, `missing`, `empty`);
- on the Check's `.check` (`data-testid="check"`): `data-revealed` (how many songs are revealed), `data-cue` (`pass` or `fail`, once the cue has played), `data-reviewing` (under review, «Revisió manual»), `data-discarded` (discarded from its review: it fades out), `data-result` (`pending`, then the verdict), `data-verdict` (`complete`, `incomplete`, `notValid`) once the result shows, `data-wrong-type` for a card of the wrong type, `data-plaque` (`rows`, `row`, `card`) and `--plaque-at` for where the result (plaque or ✗) sits (`model/check.ts` › `plaqueSpot`); `data-state` (`pending`, `ok`, `wrong`) on the type badge `.check__type`; `data-sticker` on the result when its nino shows;
- the BEM classes;
- `data-drum="shown|hidden"`, `data-link`, `data-paused` and `data-enter` (`celebrate-end` while that entrance runs) on the root.

On each hook, the basic theme plays a short CSS transition: the element is held in `.is-entering` for one frame, then transitions in. The root also dispatches `quina:anim` events with `detail.name`, one of:
- `scene-enter`, `spin`, `landing`, `suspense`, `heat`;
- `shuffle`, `check-enter`, `check-type`, `check-step`, `check-unreveal`, `check-review`, `check-result`;
- `celebrate`, `celebrate-end` (`detail.scene`: what comes after the Celebration, or the round after a Check; it stands in for that scene's `scene-enter`), `interval-rotate`, `idle`, `credits`, `pause`, `link-lost`;
- `finale-enter`, `finale-fall`, `finale-clear`, `finale-back`, `finale-safe`, `finale-win`.

Each event fires at the show-clock time from its timestamp, never when the message arrives. A late join enters the scene without replaying past moments. `prefers-reduced-motion` switches to the still fallbacks.

## Integration with the show page (for the engine session)

1. **`apps/show/engine/show.html`:** add the stage element as the last child of `<body>`, before the script:

   ```html
   <div id="stage"></div>
   ```

   `stage.css` gives it `position: fixed; inset: 0; z-index: 4; pointer-events: none` (`--stage-z`).
   - It sits above the drum and the page, and below `.hud` (5), `.flash` (6) and `.start-overlay` (10), so "Start show" stays visible.
   - Clicks and keys pass through to the page.

2. **`apps/show/engine/src/hosts/browser.ts`:** mount it right after the Bus is created and before `boot()`. That way it sees the first `state` from `created.flush()`, since `bus.emit` delivers locally even before `bus.connect()`.

   ```ts
   import { mountStage } from '../../stage/stage.ts';
   const bus = new Bus<ShowEvent>({ role: 'show' });
   const stageEl = document.getElementById('stage');
   if (stageEl) mountStage(stageEl, { bus });
   ```

   - It only calls `bus.on` and reads local emissions. It never emits.
   - `Bus<ShowEvent>` is assignable to `Bus<unknown>`.
   - It imports `stage.css` and `packages/ui/tokens.css` itself. These only add `--color-*`, `--stage-*` and the like to `:root`, with no global element styles.

3. **Put the drum in the band.** The stage paints its background everywhere except the drum's band, which spans the full width.
   - **Where the band is:**
     - `--stage-band-top` and `--stage-band-height` on `:root`, in screen px (kept up to date on resize);
     - `handle.drumSlot.getBoundingClientRect()`;
     - a `quina:layout` event on the stage element (`detail.band`).
   - **Placing the drum:**

     ```css
     .stage { position: fixed; inset-inline: 0; top: var(--stage-band-top); height: var(--stage-band-height); }
     ```

     Size the drum from the band height (render/drum.css: `--drum-unit`, one board px, is the band's height / 560; engine/css/show.css sets it from `--stage-band-height`).
   - **The page's own lines:** `.header` and `#result` would show through the band. Hide them (`visibility: hidden`) while the stage is mounted. The stage shows the round, the Heat and the current song itself.

4. **Events the stage uses:**
   - `state`, with the show flow;
   - `transition.scheduled` (only `spinStartAtMs` and `landAtMs` are read);
   - `suspense.started`;
   - `transition.landed`;
   - `transition.cancelled`;
   - `landing.undone`;
   - `check.reviewing` (when a review began, so the marks stay as they were) and `check.unrevealed` (a step back: the snippet before it replays).

   They are all emitted already. The Check itself (its reveals, the cue, a review) comes with the state.

## Checks

```sh
npx tsc -p tsconfig.ui.json
node --test "tests/ui/**/*.test.ts"
node relay/server.ts --port 5192   # then open /projector/?screen=1 (following the show page), or /projector/?demo=play (or before, roundStart, turnCard, shuffle, spin, hold,
                                   # suspense, checkStarted, check, checkAuto, checkValid, checkFailed, checkReview, checkTwo,
                                   # checkCuePass, checkCueFail, checkCelebrateNext, checkWrongType, celebration, celebrationBingo,
                                   # celebrationEnd, celebrationBingoEnd, celebrationLastEnd (each ends 4 s in: celebrate-end),
                                   # checkFailedEnd (a failed Check's Hold ends 5 s in: the round back, celebrate-end),
                                   # interval, after, pause)
```
