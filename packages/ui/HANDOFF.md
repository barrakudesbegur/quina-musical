# Frontend handoff

Resume the Frontend's work from this file. Keep it current at every milestone, because sessions get cleared.

## Now (7 Dec 2026, evening): the user's picks, and the activity log shipped

**Who:** quina-musical-76, which the user confirmed is the main Orchestrator ("you are the main orchestrator, another
sesion asked you during the night"). quina-musical-1f reported its activity log to it, and it shipped with this batch.

**The user's picks from the morning page** (https://claude.ai/artifact/D39EMS7L6EYs3qp4DaF6Rp):
1. **The pad after a QR:** none of A, B or C ("NO. i do not want this ui. i really dislike it"). Built as they said
   (`15e6d095`): every digit key disabled after a QR, as after the last card number, and only ⌫ works; from the first ⌫
   the keys follow the number as if typed. No other sign (the existing `qr-found` ring still fades out).
2. **The chime:** "2 soudns good". +12 dB kept.
3. **Descans:** "3 a". A song cut short counts as played, as built.
4. **comandes:** "go back to «Ningú» by itself" yes, and "tablet should be able to mark a delivery «De camí», yes. so in
   case a waiter has the phone away, the bar can mark as de cami". comandes-19 builds both: the tablet asks «Qui se
   l'emporta?» and sends the existing take in that waiter's name. No API or stream change, nothing in quina's subset.

**The Android bottom fade, again:** "This is still not fixed. it only happens on android chrome. and the gradient snaps
to correct position on touch up … But the corner buttons stay fixed, simply use the same approach". Last night's
`bar-follow` (JS following `innerHeight`) doesn't work on a real phone: Chrome keeps `innerHeight` until the finger
lifts (read over CDP on the emulator: 811 while `visualViewport.height` went to 867). Done (35c42a52, helper I):
`.player__fade`, a fixed layer anchored by its bottom alone like the corners, carries the bottom fade's mask; the box
keeps the top fade; bar-follow is removed (`url-bar-slide` in ANIMATIONS.md). Proven mid-gesture in Android Chrome 133 on
the emulator, finger down, both directions: the fade's 50 % point sat 301 / 7 device px above the edge before, 154 (as
at rest) after. Frames in the session's scratchpad i-shots/. Only the user's phone can confirm Chrome 135+'s
edge-to-edge drawing. WebKit at rest and mid-scroll is pixel-identical to before.

**The activity log** (1f's branch, rebased on 5f51eeba; design in tools/activity/README.md): the engine, the relay, the
link and the Mac app's supervisor write a separate, never-replayed log of how the app was used. The link uploads it as
`link.activity` to the GameRoom's new `activity` table (created on wake; no migration), and `npm run activity --
export` merges it for DuckDB. The journal is untouched. Not yet seen: real tablet taps, the Wii remote, a real night's
volume, the queries on DuckDB (not installed). The first real check is the 22 Dec rehearsal.

**Deploy (9 Dec):** the bottom fade (35c42a52) is live as cloud `afdbd739` from 311f79ed, with mac-v0.1.21 on the same
sha; row in apps/cloud/docs/deploy-plan.md.

**Deploy (7 Dec):** main a7311122. Cloud `02d226da` from fb9d8d76 (the Worker and UI of 11278b4d) after mac-v0.1.20 on
11278b4d. A first deploy (`8f41eeef`) served 404s for new files and was rolled back within 4 minutes; details and the
carry fix in apps/cloud/docs/deploy-plan.md. quina-musical-be's #90 and #117 overrides went out with it (data only;
R2 done by be). Held for the user's OK on the PDFs: be's cardsJson switch e47276c6 (the real 798 cards; its ship steps
are in be's message: rebase, cloud deploy with data/media/2026/cards cloned, check /cards/cards.json and /26/500, then
`npm run media -- push --repertoire 2026`).

**Overnight (the user away, 76 coordinating):** 1f fixes the ordering mock's flake («a pickup in parts…» under load).
comandes-19 builds Redsys: inert until the user sets the secrets, and a request without `paymentProvider` still gets
Stripe; quina's client reads its shape (no strict objects). Helper J logs every unsent "for the Orchestrator" note in
docs/. Helper I does the Android fade.

## Before (7 Dec 2026, early morning): the 6–7 Dec test's fixes

**Who:** session quina-musical-76 led this batch: eight helpers (A–H), each in its own worktree, integrated in
`wt-int` (the session's scratchpad). comandes-19 did comandes's half in its own repo. The user said "you, and comandes,
can publish the changes when you finish" and "make subagents to work on them". For anything unclear: "dont change,
make a artifact explainign the options … in the moring i will check the artifcat and take a decison".

**The morning page:** https://claude.ai/artifact/D39EMS7L6EYs3qp4DaF6Rp. It has four picks: the pad after a QR (A, B
or C), the chime's level (keep +12 dB or go to +9), Descans's cut songs, and comandes's two picks on its own page
(https://claude.ai/artifact/7hGs9NVqms7jAuCm5PK8u8). Nothing is built for a pick until the user chooses.

**Built (the user's words in the Orchestrator section below):**
- **A, «Anunci»:** a tap on Parlem while the chime rings turns it off from every input; the chime fades over 0.5 s
  (`CHIME.fadeSec`). The chime is +12 dB at load (audio/chime-level.ts, a 2 ms look-ahead limiter whose peak puts
  «Campaneta» 150% at the −1 dBFS ceiling). Its hits were 7.5 dB under a full song and are now 2.1 dB over it. Nobody
  has heard it yet (pick 2). The renders are in the scratchpad's a-measure/.
- **B, Descans:** doors, every Break and closing share one shuffled order for the night. It is journaled as `music.track`
  `{set, place}` (`GameRecord.musicNext`), so a restart or a replacement laptop goes on from it; Pausa works the same.
  The old cursor in local storage is gone. Cause: the doors played the Descans set from the same seed on their own
  counter, so every Break replayed them. In a simulation of the 2026 plan: 20 distinct songs a night (19 twice) before,
  34 (none twice) after.
- **C, the bulbs:** the Heat goes out at once on `confirmLine` and when a claim's Check takes the screen
  (`Show.heatOutNow`). The screens settle any ease on the way back (`heatOnScene`). The cloud forwards `heat.sample` to
  phones; it never did, so phones sat at the idle cyan all night. One tone mapping (`garlandTones`) serves both screens.
  The calm value is `HEAT_CALM` 0.2. The write-budget test went 5,700 → 7,700 rows a night (one snapshot row per Spin);
  Workers Paid is on.
- **D, phone scroll:**
  - Historial snaps to the top or to «open» (CSS scroll snap, `drum-settle`).
  - The home's bottom fade and the order pill stay on the screen's bottom edge while Android's URL bar slides: the
    scroll box is `100lvh`, and the bottom fade is the mask of `.player__fade`, a fixed layer anchored by its bottom
    alone, like the corners (`url-bar-slide`, 35c42a52; last night's `bar-follow` didn't work on a phone).
- **E, the phone drum's frame rate:** the beat glide's custom properties moved from `.ara` to the Cartrons view and the
  garland's groups. At 4× CPU the end of a Spin went from 20 to 60 fps. One heavy frame is left at each landing (the
  54 tiles' transitions plus the main-thread `--drum-pop`); options in E's report, not done.
- **F:**
  - Premis' locked sentence names the round: «Els veuràs quan comenci la Quina 4.»; Manual: «… quan els presentadors
    els revelin.».
  - Round 1's prizes are hidden at the doors until its intro (`revealedRounds` no longer adds round 1; amends D27).
  - The countdowns read in words: «Falten 25 min», «Falten 1 h 20 min».
  - The pad after a QR is pick 1, not built.
- **G, «De camí»:** no quina bug. It shows only after a member's take on their own phone (comandes ADR 0012/0014).
- **H:** Historial gets back exactly the scroll it was left at after a visit to Cartrons. Its new e2e spec
  `tools/e2e/home-scroll.spec.ts` adds about 50 s to the gate.
- **The lead:** the baseline lint read a component with no `<style>` block as a stylesheet (AraHome). Fixed in the lint.
- **comandes (comandes-19, released):**
  - «Estoc › Afegir» picks from the menu;
  - a way out of barra mode (manager PIN);
  - card lines on the bar's shelf («Per donar: 1 Cartró normal»), handed over at «Recollida»;
  - «Ningú» on shared tablets («Qui ets?»).

  The openapi changes are additive and outside quina's subset, so the pin needs no sync.

**Deploy:** live as cloud `012c9897` from `cc737b44` (verify-live ok), then mac-v0.1.19 on the same sha (release run 47731886959; `/mac/appcast.xml` reads 0.1.19). Gate all 8 green plus the ordering e2e (106). Row in apps/cloud/docs/deploy-plan.md. Rollback only before a laptop runs 0.1.19 (an older cloud refuses `music.track`).

**What tests can't see:**
- the chime by ear and in the hall;
- Android's URL bar with the new fade, the snap on a real fling, iPhone Safari 18 (not installed) with the last row;
- the 0.2 calm glow at the doors on a real phone;
- `music.track` uploaded to the live cloud by a real 0.1.19 laptop.

**Watch:**
- quina-musical-1f was working on main the same night (an activity log, scratchpad `wt-activity`). A cloud deploy from
  a base without these commits would refuse 0.1.19's `music.track` entries and stall the journal's upload.
- The node-audio F18 chain tests fail on the base too (A's report).
- The ordering mock's «stripe listen» test timed out once under two gates' load and passed alone.

## For the Orchestrator (7 Dec): logged as D587–D595, 7 Dec

The user's decisions of 7 Dec 2026, from their test of 6–7 Dec. Number them from the log's next free D (D508 when this
was written, if the 4–5 Dec ones below are still unlogged, they come first).

| The user's words | Built | Amends |
|---|---|---|
| "tap anuci, i should be able to toggle off at any point, even before the chime finihes. it should simply fade the chime." | A tap on Parlem while the chime rings turns Parlem off from every input; the chime fades over 0.5 s; Aguanta, Next and Pausa still let it ring | Decision 44 (5 Dec): "a tap while it rings is ignored" |
| "the chime is too low, should play way louder" | +12 dB at load with a look-ahead limiter; hits 2.1 dB over a full song (were 7.5 under) | 5 Dec's chime level; pending the user's listen (pick 2) |
| "sentence when prize is locked is confusing" | «Els veuràs quan comenci la Quina N.» / «Els veuràs quan els presentadors els revelin.» | — |
| "the first round prizes should not show until thepresenters starty the introduction" | Round 1's prizes unlock at its intro (Començar la nit) under perRound | D27 ("Round 1's are visible before the night") |
| "before start: falten xx:xx should say minutes or somethijgn" | Countdowns to a start in words, whole minutes rounded up | — |
| "lights still have the old tempetature after a check on the first song" | The Heat is sent at once on a Line and as a Check takes the screen; screens settle on return | The 4 Dec Heat entry in apps/show/docs/HANDOFF.md (4–15 s after a Line) |
| "on the player app the light bulbs show always blue, they should have same temperature as projector (exept when player has song)" | The cloud forwards the Heat to phones; one tone mapping for both screens | — |
| "the descans shuffle should be kept during intervals, so the same song doesnt play again until all other played, among all breaks" | One order per set for the night (doors + Breaks; Pausa its own), journaled as `music.track` | D366 (the doors share the Descans order, not only the playlist); decision 45 kept |
| "when scrolling doen historial … it should snap to top or open, but not end in the middle" | `drum-settle` | — |
| "scroll up moves the bottom gradient. it should be fixed even when android vh changes" | `url-bar-slide` (35c42a52; `bar-follow` first, which failed on the phone) | — |
| "on mobile the drum has low frametate at the end of the animation" | The beat glide's properties on the smallest box | — (a bug) |

### Lines for docs/
- **docs/requirements/game-rules.md**, Prize secrecy, line 163: replace "Before the night, only round 1's bundle is
  visible." with "Before the night, no bundle is visible: round 1's unlocks at its intro, like every round's
  (7 Dec 2026)."
- **docs/event.md**, line 251: replace "round 1's are visible before the night, and later rounds stay locked;" with
  "round 1's too: nothing shows before the night starts (7 Dec 2026);".
- **docs/requirements/screens.md:**
  - line 143: replace "Before the Game: the night's rounds and the card types, round 1's prizes, and adding cards."
    with "Before the Game: the night's rounds and the card types (every round's prizes locked, round 1's included),
    and adding cards.";
  - Player app: "Countdowns to a start are in words, whole minutes rounded up: «Falten 12 min», «Falten 1 h 20 min»,
    Horari «Comença d'aquí a 3 min»; no seconds."
- **docs/requirements/show-and-music.md:**
  - Music for each moment, a new bullet: "**One order per set for the night (7 Dec 2026):** the Descans set plays one
    shuffled order across the doors and every Break, and Pausa's set its own; no track plays again until every other
    has, a new pass never opens with the track that just ended, and the place is journaled (`music.track`), so a
    restarted or replacement laptop goes on from it. A track counts once it has come in."
  - Line 77 (the Heat): "It never jumps at a landing; it cools with a confirmed Line (sent at once, under the
    Celebration); the round comes back from a Check or a Celebration at its current Heat; each round starts from the
    calm glow; the projector and the phones show the same value and colour at the same moments; and it never reveals
    how many songs are left."
- **docs/show-ui-and-platform-decisions.md:217**: add "Phones ease the engine's own `heat.sample`s, forwarded by the
  cloud since 7 Dec, with the projector's tones (garlandTones)."
- **docs/research/reports/node-engine.md:81** says the "interval cursors" are in the file store: they're in the
  journal now (`music.track`).
- **Real-device checks**, if docs/ lists them:
  - the home's bottom fade, the pill and the corners stay still while Android's URL bar slides, and the bar still
    hides;
  - the Historial snap with a real fling;
  - iPhone Safari 18 (not installed): the last row clears the toolbar;
  - the chime over the PA.

## Before (5 Dec 2026, midday)

**The 5 Dec batch is pushed and live** (`ee609eeb`): cloud `f8b67ec1` first (it validates console commands, so it had to
know `setAnnounce` and `intervalBack`), then Mac app 0.1.15 (tag mac-v0.1.15 on the same sha). The user said "when you
finish, you can publis the changes directly": no review wait; the screenshot page is for the record and for OB's two
alternative order rows. Decisions 44–54 below; the docs/ lines under «Lines for docs/ (5 Dec batch)».
- **Y, Parlem's chime switch** (44): the separate «Anunci» button is gone; a small DS Switch (bell, «Campaneta») on
  Parlem's top-left corner; on → «Anunci» with the bell, a tap brings Parlem on and rings the chime (from off or from
  Aguanta); off → «Parlem». Default on at the doors, the Break and the end, off in a round; reset when the scene crosses
  round↔not and at every round's intro. One engine state (`setAnnounce`, `ShowState.announce`), so every console, the Wii
  −/+ and the Mac's ⏯ follow it. Never chimes on release, Pausa or its end; a tap while it rings is ignored; D234's lock
  covers it. On every Parlem button (cluster, Check board, claim pad, review). Taller buttons (phone row ~160 px, was
  ~105). `announce {}` removed.
- **Z, the Break's music panel** (45): «Descans | Pausa» (SegmentedControl `xs`) on the right, ⏮ ⏭ icon-only under it at
  its width (IconButton `stretch`, `busy`), the cover as tall as the column; `intervalBack` (history per set within its
  run; Descans→Pausa→Descans keeps Descans's). The doors and the end share the panel (no picker). Fixes the phone panel's
  overflow.
- **MB, the Mac app** (46–47): the toolbar button is one glass capsule (`ToolbarButtonStyle`; the shared toolbar glass
  off on macOS 26+); «Preparat» with a green check; So › Nivell «aturat» when stopped; Adreces/Pantalles two symbols per
  address. Finding: local `swift build` records sdk 15.0 (old look); CI's release records 26.5 (Liquid Glass); use
  `swift build --build-system native` to see what the user sees.
- **OB, Barra and Premis** (48–52): tab icons (glass, receipt) and an orange count disc on «Comandes»'s corner; one row
  per order (OrderRow: number, state Chip in the pill's words, a what-to-do line, ≤3 stickers, chevron; «Repeteix» under
  «Abans» rows). Alternatives B (pill-like rows) and C (old card + label) shown to the user as mockups only. Menú's table
  chip gone. Premis: no «La següent»; «Desgraciat»/«Especial» in its pager only; the club's prizes wear
  logo-cercle-taronja as a die-cut sticker the size of a sponsor's round one (67 px).
- **Lead:** Ajustos «Avisos» → «Notificacions» (53). Horari's Benvinguda (54): no change (the plan says 6 pm, Quina 1
  ~6:05 pm, moving when late; the blank was the 4 Dec test game still on the live feed).
- **Round 2 (the user's notes on the page), live as cloud `b62d0895` + mac-v0.1.16 on `ff4d512c`:** the drawers' order
  banner is a DS Notice (number disc, what to do big, «Llest: …» small; the uneven border was a hand-made div); small
  NumberDisc figures in Londrina 400 (`--font-weight-display-small`); `card-pay` icon instead of «!»; Premis without
  «Ja té guanyador» (own win kept); the sample plan's club small things as one prize (production already was); phone
  Parlem/Aguanta centred (padlock in the icon's place, time beside the icon; «Anunci»'s note «toca: sona la
  campaneta»). **Open:** an inventory of every place showing won states, «Següent» tags, «avís» wording and the special
  rounds' full names, for the user to decide each (the user: "when i tell you something i may not know all the places
  and variations it has. show me the places").
- **Round 3 (5 Dec afternoon), live as mac-v0.1.17 then cloud `72acb71f` on `31d78516`:** the phone after the night
  shows only thanks + sponsors (PrizeLines gone); «Avís als mòbils» from the console menu and the laptop's Admin
  (notice.ts); the Break's Anunci/Llançament taller, Introducció smaller; «Tots públics» (allPublic) and «Manual»;
  «En preparació» (comandes matched); the header's short names; the Cistella pencil. Still open from the places page
  (https://claude.ai/artifact/PVHfHaoJjpy7BCm6EPzUwR, shots unusable: fonts not loaded): the user decides the other
  numbers. The Break page's round name now wraps (cloud `bd4c5f46` from `33bc7baf`). Known: Admin is blank on the dev relay
  (its /cloud/ route catches Vite's apps/cloud/src imports). The places page is closed: the user acted on 2, 3, 14, 22, 23 and 24; every
  other place stays as it is (don't ask again). **Next session:** the canvas boards pass for all of 5 Dec.
- **Owed:** the canvas boards pass for all of the above (console Parlem/switch and Break panel, the Mac boards (D369),
  Barra/Comandes/Menú, Premis); not checked on real devices: the switch by finger, the chime in the hall, the ⏮
  transition's sound, iPhone Safari for the badge and rows.

### Earlier on 5 Dec (early morning)

**Where it is.** The whole 4 Dec batch is on origin/main and live: the last deploy is `20bc010a` from `fb5d98da` (the
Order page's smooth entrance), with its row in apps/cloud/docs/deploy-plan.md. The production plan's schedule is back on
27 Dec and the Game is linked to staging «prova» again (4 Dec, late). The lead (session quina-musical-19) works from its
integration worktree and pushes tested shas only.

**Built on 5 Dec, integrated (gate green, all 8):**
- **R: no recorded voices; «Anunci»** (decision 34): the voice cues, their commands (`voicePlay`, `voiceSkip`), state
  and console UI are gone; `announce {}` is Parlem with the chime (`ShowState.chime`, private); the volume key
  `voices` → `chime` («Campaneta»; old plans' `volumes.voices` read as `chime`). R3 (decision 35): the engine already let
  scene Parlem's set play on; now pinned by tests. **Release order: the Mac app first, then the cloud** (an old app
  refuses a plan with `chime`; cloud consoles need the new cloud for `announce`).
  - After the laptops run 0.1.14: `tools/prep/.venv/bin/python tools/prep/voices.py` (deletes the prepared voice flacs
    but the chime), `npm run media -- push --repertoire 2026`, then `npm run media -- prune` / `--yes` (about 8 blobs,
    9 MB); data/editions/2026.plan.json `volumes.voices` → `chime`; data/editions/2026.voices.md superseded.
  - The chime may be quiet over a loud song (5.4 dB over the ducked song): listen; «Campaneta» at 150% is +7 dB.
  - Wii: no key is free; R's idea for the user: − tap Parlem, + tap «Anunci», either held Pausa.
- **T: the fail songs' level** (decision 37): HOLD level −12 → 0 dB; the hold prep trims by the first 30 s as played;
  `gainDb` removed; the throw and storm take their hook's trim. Hold data pushed to R2 (live for any app version).
- **Windows Error Remix removed** (decision 39): moved to data/media/hold-rejected/windows-error-remix-dj-titon.mp3;
  prep rerun (fail songs: Directed by Robert B. Weide, Grand Prix - Low Place); pushed (manifest 2856 files).

**Also live on 5 Dec** (deploy-plan.md has each deploy):
- **Mac app 0.1.14** released (R + T). The voice cleanup in the media waits until the show laptop runs it.
- **S:** the song push (title = the song, the body «Àvia la té» / «#123 la té», the cover as `icon`, `mutable` so iOS
  26.2+ shows labels); the order pill keeps its ✓/✕ disc and drops the word where both can't fit (the user's pick, A, 5 Dec,
  from https://claude.ai/artifact/28M2cN4utJbhprMuzsfN4K); the b2-pill flake fixed at its cause.
- **U: every cloud page moves to a new deploy by itself** (decision 40): `/version.json` + `build` in the phone
  snapshot; checks every 60 s and on visible/online/pageshow/reconnect; the player reloads at once unless typing, paying
  or mid-gesture (drawers restored after); the projector, consoles and Admin have their own holds; covers by content under
  `/assets/covers/`; the GameRoom updates `immediate` (a deploy drops every socket). The hotfix drill is in the gate's e2e.
  Amends D222's reload gate.
- **Boards:** both passes published (canvas version 1796437585-0ef3): the 4 Dec batch (33 boards + Mobil-Comprovacio-D334)
  and the console's «Anunci» (14 redrawn, Consola-Anunci and Consola-Redoble new, Consola-Veus-Redoble archived).

**Next, in order:** real-device checks (the push on Android and iPhone, «Anunci»'s chime in the hall, a hotfix on venue
Wi-Fi); PAYCOMET P6 when the user starts it (the comandes pin is at 9aa17bc, with `menu.category_updated` applied); the layout-cost
audit like Q's NumberDisc fix (`container-type` with `aspect-ratio` in nested grids: card-tile.css, break.css,
apps/stage/render/drum.css, console.css) on a quiet machine; the boards still older than the code (the Break without
Aguanta, F55; the doors' slim line).

### Built in this batch (the user's words are in the Orchestrator section below)
- **The phone's home (B1–B13):**
  - one still «Afegir cartrons» outside the sliding views when there are no cards (no shift at a tab change's end);
  - corner buttons with a 60 px sticker on a 14rem disc, the sticker and word 15 px from the side and the bottom,
    measured to the ink (R7, J's `4d4ed5f3`);
  - a teaching empty Historial (the drum sticker, one line, a big «Afegir cartró», two notes over the corners; it drops
    the drum, then the notes, then the words on short phones, never overlapping);
  - the afro nino in the welcome;
  - the header's countdown before the Game («Falten 24:55», «Comencem de seguida!» at zero);
  - Intros: no prizes on the home, the header says «Parlen els presentadors»; round 1's Intro keeps the welcome;
    later Intros keep the Break page titled with the round being introduced («Quina 4»), with no countdown card
    (J's `08be6021`);
  - the open tab saved after adding a card too;
  - the sky, the your-song layers and the offline veil are fixed to the device (large viewport, bottom edge); the
    bottom fade never hides (`safe-area-max-inset-bottom`);
  - the drum has no «Encara no ha sonat cap cançó»;
  - a card's glow is never clipped (only the waiting view clips).
- **Cards:**
  - «Cartró #n afegit» fits without scroll;
  - the picked icon morphs into the big disc (view transition), and «Desar» fades out before «+ Un altre» and «Fet»
    fade in (J's `f4d82c15`);
  - a tile and its open card morph part by part (frame, header, mark, label, count, the 12 slots), replacing the
    fade-scale.
- **Info (C1–C11):**
  - tabs «Horari | Premis» with a clock and a trophy, Horari by default, the last tab kept in sessionStorage
    (`quina-musical:info-tab`);
  - Horari: «Benvinguda» before Quina 1, real start times on past rows (no «~»), live «~» predictions, «Descans · 10 min»;
  - Premis: one list per bundle in the organizers' order under the new DS TitleRule (B16), no headline card, no count,
    Barrakudes's own prizes with the club's logo;
  - the round selector stays put as part of the header, and the arrows no longer freeze the page.
- **Ajustos › Avisos (C12–C15):** «Cançons dels teus cartrons» (song pushes, off by default, prompted only from its own
  tap); the «Comandes» switch; on an iPhone's Safari tab the switches wait for the install, with «Com s'instal·la»;
  «App instal·lada».
- **Images (C16):** the service worker fetches every cover and the plan's logos at idle, low priority. Every image on
  screen is a `<picture>` with JPEG XL first and JPEG/PNG after; the page decodes a 1-px JXL once only to tell the
  worker which format to precache. Never WebP.
- **The projector (A2, A3, A5):**
  - the start screen shows every logo whole and bigger (stickers 210 px, top padding 32 px, gaps 24 px);
  - both card types' prices on the start screen, and the Break's price, are comandes's, from `/card-prices.json` at the
    page's own origin. No price shows without a link or a comandes answer;
  - the garland's bulbs pulse on the beat.
- **The console (A4):**
  - «Ritme» shows only on the round's screen (play, Spin, Hold, Shuffle), not at the doors, in a Break or at an Intro;
    + / − still step the Pace anywhere;
  - the prize tickets keep their 3D bottom edge where the list now fits its panel (J's `c6507e0b`).
- **The beat (A5, A6):**
  - `bulb-beat` on the projector's round and Celebration garlands and the phone's garland;
  - `beat-glide`: the marks and bulbs never stop; they glide to the next song's grid in 1.6 s and to a 50/min idle
    pulse with no beat;
  - a page opened mid-song takes the beat at once, with no glide (J's `090dd80f`);
  - the pure module is `packages/rules/beat-glide.ts`.
- **The engine (A1):** every voice cue +7 dB, the music ducked −18 dB under it (0.3 s down, 1.5 s up). Sound engine and
  the Mac app's release need to know (apps/show/docs/HANDOFF.md isn't updated by this batch).
- **A DS rule from E5:** a 3D edge is paint, not room. RadioCard, MiniCard, SummaryBar, ChoiceChips, QuantityStepper
  and DestinationLine centred their content above the edge; they now centre it on the whole face, as Button does.
- **New dependency:** `canvas-confetti` 1.9.4 (+ `@types/canvas-confetti` 1.9.0) in @quina/ui, loaded only by a
  dynamic import (`packages/ui/motion/confetti-burst.ts`).

### Waiting on the user
- **Real devices:** the «Anunci» and the chime level on the venue's speakers; the fail songs' new level; the song push
  with its cover on Android and on an iPhone from the Home Screen app; Safari 18's morphs.
- Settled on 4–5 Dec: the pill under drawers (b); the handover drawings R3-S1; JPEG XL as a plain `<picture>`; the
  voices (dropped, decision 34); Google Pay shows on Android; the Android bars stay as they are (decision 38).

### What tests can't see
- Sound: the voices and the duck.
- Real phones: B8's sky as the bars move, B9, haptics, wake lock, push delivery, and the service worker's media cache
  filling on venue Wi-Fi.
- Morphs and `group-fold` on a real Safari 18; iOS 18.0–18.2 and the pill drawn inside a modal sheet.
- Card prices end to end: they need the cloud deploy, the Mac app release and a linked Game.
- Song pushes at night scale, past six phones per drain and the 2,000-subrequest budget.

### Owed by D236 (code, mockups and DS together)
- **The DS page** was updated by the helpers: TitleRule (B16), the corner inset, the Break page in an Intro, AdultsMark,
  the handover icons, ChoiceCards, QuantityStepper's «›», SummaryBar, RadioCard's gold state, Dialog's entry,
  LegalDrawer, OrderPill's moments, and the Sheet from the centre with a floor. I's SectionTitle (B17) and the
  Cistella's one-row line come with I's merge.
- **The canvas boards:** redrawn by agent P on 4–5 Dec (see Now); its report lists every board, the generator changes
  and the leftovers: the phone boards that still show older designs (Mobil-Celebracio, -Teva, -Comprovacio: to the
  Archive), Projector-Final differing between local and published (don't run projector_screens.py on it), and the
  ordering screens, which have no boards (their record is UX.md and the DS page's two DS-Comandes boards).
  Still owed from before the batch (docs/HANDOFF.md, 4 Dec): the console's one-line strip, the Break without tabs, the
  upright header's Drift pill, «Ritme» with «Auto», and the projector's return after a failed Check.

### How the lead works (the user, 4 Dec)
"please dont reuse the same agents because they are almost at max token window capacity", then "in general you can
reuse, but if they did many tasks and their knowladge is not really needed, you can make another".

## For the Orchestrator (4–5 Dec): logged as D516–D541, D559 and D560–D572, 7 Dec

This half covers the phone (outside ordering), the projector, the console, the engine and the beat. The ordering half
is in apps/player/ordering/HANDOFF.md, in a section with the same name. Decisions are the user's, 4 Dec 2026, unless
marked. Number them yourself: next free was **D508**. The commit shas are the integration's and change when the lead
pushes.

### Decisions
| # | The user's words | Built | Amends |
|---|---|---|---|
| 1 | "voices should vave a way higher volume"; "when voices play, the background song is too loud, either make it way les loud" | Every voice cue +7 dB, the music −18 dB under it (0.3 s down, 1.5 s up) | D204 (the duck's depth) |
| 2 | "The farmacia sinia torreslogo looks cutt off at the bottom on the projector starting screen"; "we can make the logos a bit larger if the top pading is made smaller." | Every logo whole; stickers 210 px, top padding 32 px | — (D309, D336 kept) |
| 3 | "Only the normal card shows the price. in the start the especial should also show the price. and make sure they use the prices from comandes." | Every card type's price before the Game; every price on a screen (start, Break, the phone's Break) is comandes's via `/card-prices.json` at the page's origin; none without comandes | U5 (price on round 1's type only); D69/D61's wording on screens |
| 4 | "the ritme panel is not needed when outside a round. remove it, and only show in round screen." | «Ritme» only on the round's screen | D471's placement (Break and Intro) |
| 5 | "the light bulbs can be made animated to the beat? everywhere in projector and player app." | `bulb-beat` | — (new) |
| 6 | "the beat animations (all in general) suddenly stop when a song is transitioning. please keep them moving and smothly adjust the speed and timing when a change happens." | `beat-glide`; a page opened mid-song takes the beat at once | ANIMATIONS.md `mark-bob` ("stand still through the exit") |
| 7 | "when i switch between history and cartrons, the «agegir cartrons» and 2 buttons, make layout shift when the animation ends. Can we make that that content is fixed and changing tab doesnt move it?" | One still «Afegir cartrons» outside the sliding views | D290 |
| 8 | "the corner buttons icons can be made larger" | 60 px sticker on a 14rem disc, 15 px to the ink | D87 / D448 (corner size) |
| 9 | "on the history tab, instead of showing «Encara no ha sonat cap canco», use that space to teach the user what that screen will have … a svg with the drum, a short text under it, and on the bottom, 2 arrows … pointing to the info and barra. and also a big add card button floating in the center." | The teaching empty Historial | D290 (Historial's empty case) |
| 10 | "i dont like the nino siting in top right. use another one. i want the afro." | The afro in the welcome | — |
| 11 | "where usually the round name is here is empty. we can use that sapce to show a countdown remaining to start the game." | «Falten m:ss» in the header before the Game | D21 / D61 (the preview before the Game) |
| 12 | "the «cartro #n afegit» screen has scroll and it shouldnt"; "the selected icon should move and scale from the form to the big check on the center of the screen" | No scroll; the icon morphs into the disc | — |
| 13 | "on android, when the vh changes, the bg is fixed to the top edge … can we make that it is fixed on the device?"; "the gradient on the bottom edge … suddenly hides … we dont need to hide it." | The sky fixed to the device; the fade never hides | — |
| 14 | "on android PWA, can we make that the status bar and gesture bar … is transparent?", then "for the edge-to-edge did the agent search online? tell him to research more." | Researched again: not possible on stable Chrome (`WebAppShortEdgesCutoutMode`, off by default at Chromium's HEAD); the app is ready for it; how to try the flag is in apps/player/README.md | — |
| 15 | "it should remember the open tab and go back to it." | The view shown after adding a card is saved as a tap would be | D19's "remembered per device" and D73 ("for this visit only") |
| 16 | "dont show the prizes. remove that. on the first round you can simply keep showing what was before, with the top part updated. and in the other rounds, same as the break." and "on the top where we ususally have the roud number, we can show something that tells players presenters are speaking/telling the prizes" | No prizes in an Intro; «Parlen els presentadors»; round 1 keeps the welcome; later rounds keep the Break page, titled with the round | D473 (the Break page also covers later Intros); D244 unchanged (Info › Premis still unlocks at the Intro) |
| 17 | "The expand/collapse card animation, uses generic fade scale. i want that the elements actually morph so they are the same: song slots, frame, icon, header, label, number." | Part-by-part morph | D289 (`tile-open` "grows out of its tile") |
| 18 | "on the now playing/drum. there's no need to say «encara no ha sonat cap canco», simply remove that text." | Removed; «Quina sonarà?» only while the first Spin waits | — |
| 19 | "when a card glows on the player app, the glow is cutted of, like overflow hidden." | Only the waiting view clips | — |
| 20 | "the info corner button should show the tabs in this order: Horari and then Premis. Horari should be the default one. and it should remember the one you had open before closing, so opening again goes tot he same (session storage)."; "the info tabs should have icons, a clock and a trophy" | «Horari \| Premis», clock and trophy, sessionStorage | D244; apps/player/ordering/UX.md § 2.2 |
| 21 | "on the schedule, before quina 1, add the opening … pick the best one", then "«Benvinguda» is fien" | Horari's «Benvinguda» row | D150 |
| 22 | "th schedule should update in realtime with predictions. and the past events have the actual time they started, withut the ~. it is always updating, even if the game starts late." | Real start on past rows; live «~» on the rest (H is changing how, below) | D150, D152 |
| 23 | "in schedule rename primer descans to simply descans, and indicate how many minutes" | «Descans · 10 min», numbered only when a night has several | D150, D192 |
| 24 | "the prizes provided by barrakudes use the barrakudes logo, not the gift box." | The club's logo | D343 |
| 25 | "I dont like having a prize highlighted, remove the white card that shows the main prize, and simply put it in the list."; "the prizes should be ordered form most valuable/cool to least. this order will be decided by organizers."; "no need to show the prize count" | Every prize a row, in the plan's order; no count | D244 |
| 26 | "make a component that is full width and is the title linia o quina, so it is a title and also a separator" | DS TitleRule (B16) | — |
| 27 | "when i scroll down the quina stepper also scrolls a bit, but it should be fized as part of the header."; "when i tap the arrows, the page freezes …" | The selector stays put; the logo scale read once per page | — |
| 28 | "If the player wants, When player has a song and is not in the app, would be nice we showed a push notification. this can be configured in setttings. dont prompt the user, simply leave it in settings…" | Song pushes, opt-in in Ajustos › Avisos, never prompted | — (new; next to D401) |
| 29 | "we should also show the notifications settings in the settings menu."; "for ios users, when we have notifications toggles, we should tell them that the app has to be installed, and show him how to do it." | The «Comandes» switch in Avisos; the iPhone install gate | D401 (UX.md § 9) |
| 30 | "\"Ja tens l'app\" i preffer \"App instalada\"" | «App instal·lada» | D221 |
| 31 | "it should download the covers in the background … i preffer jpeg XL.", then "chrome does support jpeg xl, so we're fine https://caniuse.com/jpegxl", then "does he simply use a <picture> element? that's how i expect it" | Covers and logos precached; `<picture>` with JXL first | D222 (the worker cached only the shell) |
| 32 | (on the order pill) "the slight white shade on the bottom of the pill takes space and moves everythig slightly up … that element should not be part of the layout … this mistake may happen in other components." | A 3D edge is paint, never room, in every DS component | — (a DS rule; add to the recurring DS rules) |
| 33 | "i think it is too much time what we have to wait every time we want to push a change" (another session) | `npm run gate`: every push check side by side, about 250 s (was about 550 s) | — |
| 34 | (5 Dec) "I spoke with other organizers and we agreed that we wont use the voice off recordings, and our presenters will do it themselves. so you can remove them and instead make a anouncement button, that plays the chime and enters parlem mode. so basically we have parlem without chime and parlem with chime, think what is the best way to put that in the console, and do it." | Being built (R): no voice cues at all; «Anunci» before Parlem, a tap = Parlem + the chime | D198, D202–D204 (voice cues) and decision 1 above; docs/event.md's doors countdown voice-over and opening voice-over |
| 35 | (5 Dec) "When in parlem during a break (or start and end), the songs dont need to loop. the loop is only meant for the round songs that cannot be disclosed if presenter is not expecting it, but the other music pools they can play normally." | Being built (R3) | D458 (the repeat list in GLOSSARY.md) |
| 36 | (5 Dec) "can we put the album photo in th enotification? and in the notification content i preffer the first thing is the important data, so the title starts with the song name, and the description with the card label (and if no label, card number)" | Being built (S) | decision 28 |
| 37 | (5 Dec) "the windoes error remix song is in too low volume, rise it. the other fail songs may also need it, i dont know if the directors song is also at the right volume" | Being built (T): measured and levelled at the cause | D347's fail music level |
| 38 | (5 Dec) "keep animating, of course" (the garland behind open drawers); "i saw google pay in my android. android bars still the same, but we can't do anything about." | Unchanged: the garland keeps animating; the Android bars as they are | — |
| 39 | (5 Dec) "i decided i dont like how the windows song is, remove it" | Removed: the fail songs are Directed by Robert B. Weide and Grand Prix - Low Place | D458 ("a new Windows Error Remix") |
| 40 | (5 Dec) "i want the cache and service worker to update as soon as theres an update, if they have to reload the site, they must do it. … if we make a hotfix during the event ALL phones must get the update as soon as possible, even if the players dont refresh the screen, updates should come anyways." | Being built (U) | D222 (the worker) |
| 41 | (5 Dec) After a failed Check the round's Parlem doesn't duck the fail song (D347); asked whether to duck it now it's at the songs' level: "i told you i wanted them louder. why do you ask again? of course i want" | Unchanged: the fail song plays at the songs' level under Parlem | — |
| 42 | (5 Dec) The order pill on narrow phones, A or B from real screenshots: "A · live now" | The ✓/✕ disc stays, the word drops where both can't fit | UX.md § 5.2's 4 Dec narrow-slot rule |
| 43 | (5 Dec) "1 yes" (the show laptop runs 0.1.14) | The voice cleanup done: the eight prepared voices out of the media, the chime kept; the plan's `voices` volume is `chime` | — |
| 44 | (5 Dec) "i dont like how the anunci button looks, it feels not like a button from the design system. And makes all other buttons smaller. I think that while not in a round, every time we click parlem, we want the chime. shange the button icon and label to be anunci while not in a round. and remove the current anunci button. In case they dont want the chime, can you add a small switch with an icon (or 1 word label) that enables/disables the chime, on the button corner itself. it changes the icon and label when toggled. if need more vertical room, you can make them taller" | Built and live (Y): Parlem's chime switch, `setAnnounce`; default on outside a round, off in one | decision 34 (the separate «Anunci» button) |
| 45 | (5 Dec) "in breaks there's a next song button, can you also add a prev song button? it would have no lavel, just the icon, and it disables when there's no prev song. … move the song pool selector to the right of the panel, make the selector smaller … put the prev & next buttons under the selector using same width. cover song height should be the same as [selector + next] button height" | Built and live (Z): `intervalBack`, SegmentedControl `xs`, IconButton `stretch`/`busy` | D411 |
| 46 | (5 Dec) "the engega el show button in mac, when i click shows a darker pill inside the button … and the horizontal padding is non-existent. please do that button properly (and also fix others that may have the same issue)" | Built and live in 0.1.15 (MB): one capsule, 16 pt padding, the whole button pressed | D357 |
| 47 | (5 Dec) "add a creen check next to the word preparat"; "the So nivell slider is weird that is empty when i open the page"; "in adreces , in mac, please add an icon (or icons: console/admin and device/online/local) for each option" | Built and live in 0.1.15 (MB) | D369's mockups |
| 48 | (5 Dec) "in barra drawer, also use icons for the tabs. comandes number can be a filled circle with number inside … in comandes … it looks bad … maybe just aa label is fine", then "it may not need to look like a button … because the coomanda itself is already a button" | Built and live (OB): tab icons, count disc, OrderRow (A); B and C as mockups on the review page | UX.md § 4.6 (OrderCard) |
| 49 | (5 Dec) "In barra, there's a small pill with the table location. we can remove it, since it is already in the checkout" | Removed (OB) | Q5 (a) |
| 50 | (5 Dec) "in premis, when it is the next round, remove the pill that says seguent, it is unnecessary"; "aand for desgraciat and especial, they can skip the word quina, so their lables stay similar length as the other roudns" | Built (OB): the Premis pager only; Horari and headers keep the full names | D244 |
| 51 | (5 Dec) "you didnt use the correct barrakudes logo. i want the … logo-cercle-taronja.svg . moreover the sticker you made has the wrong size" | Built (OB): the club's prizes wear that logo as a die-cut sticker, 67 px like a sponsor's round one | the 4 Dec club logo |
| 52 | (5 Dec) "when you finish, you can publis the changes directly" | Pushed, deployed and released without a review wait; the page is for the record | — |
| 53 | (5 Dec) "in settongs dont say "avisos" say notifications" | Ajustos's «Avisos» → «Notificacions» (and the iPhone line) | decision 36's section name |
| 54 | (5 Dec) "i think benbinguda in shcedule doesnt show a time. it should be 6pm, and the first quina start 5 min later (of course if it takes more time, the schedule adjusts to keep the prediction)" | No change needed: checked on the live plan (start 18:00 Begur): Benvinguda ~6:00 pm, Quina 1 ~6:05 pm, both moving when late; the blank was the 4 Dec test game on the live feed (no opening time recorded) | — |

### Lines for docs/ (5 Dec batch, numbers from the next free D)
- **decision-log, «Anunci» is Parlem's mode** (Y; replaces the separate «Anunci» button of 9d307e8d, decision 34): a
  small switch on Parlem's top-left corner (`setAnnounce`, state `announce`), on by default at the doors, the Break and
  the end, off in a round; back to its default when the scene crosses round↔not and at every round's intro. On, Parlem
  reads «Anunci» with the bell and a tap that turns Parlem on (from off or from Aguanta) rings the chime; releasing
  Parlem, Pausa and its end never ring; a tap while it rings does nothing; D234's lock covers the switch. Lives in
  apps/show/docs/protocol.md; ANIMATIONS.md › announce-switch, announce-ring, rolling-swap.
- **GLOSSARY, Announcement:** «Parlem with the chime: the chime rings over the ducked music as Parlem comes on, to get
  the room's attention before something important («Anunci» on the console). It's Parlem's mode, set by the small switch
  on Parlem's button («Campaneta»): on by default outside a round, off in one. _Avoid_: Anunci button, jingle, voice.»
  **Hold:** add «With its chime switch on it is an Announcement.»
- **decision-log, the Break's music panel** (Z; amends D411): ⏮ «Cançó anterior» (`intervalBack`, off when
  `intervalMusic.track.previous` isn't true) and ⏭ «Cançó següent», icons only, under «Descans | Pausa»
  (SegmentedControl xs), together its width, on the panel's right; the cover as tall as the two; ⏮ covers the set's run
  in its scene (a set picked again in its Break keeps its history); the doors and the end get the same buttons with no
  picker. Close U289 as (a). whats-left: F49's row superseded. screens.md line 68, after "(D395)": "In the Break,
  «Descans | Pausa» sits on its right with ⏮ ⏭ under it (icons only; ⏮ off on a set's first track), the cover as tall as
  the two."
- **decision-log, the Mac app** (MB; amends D357, D369): the toolbar's button is one glass capsule of its own
  (`ToolbarButtonStyle`, 37 pt, words 16 pt from each end, the whole capsule pressed); the Estat header's buttons all
  large at one width; «Preparat» with a green check (subtitle and header; not under a FALLA; none on «Preparant» or «No
  preparat»); So › Nivell says «aturat» while the show doesn't run; Adreces and Pantalles: two symbols per address, what
  it opens (Console slider.vertical.3, Admin gearshape, screen display) and where (tablet ipad.landscape, this laptop
  laptopcomputer, online globe). operations.md line 46: after «a window with six panes (…)» add «, the state in its
  subtitle (a green check on «Preparat»)».
- **decision-log, the Barra drawer** (OB): the tabs have icons (glass, receipt) and the open-order count as an orange
  disc on «Comandes»'s corner (replaces «Comandes (n)»); Comandes lists each order as one row (number, state label in
  the pill's words, a what-to-do line, stickers; the products only on the Order page; «Repeteix» under «Abans» rows);
  Menú's table chip removed (amends Q5 (a)); Premis: no «La següent», «Desgraciat»/«Especial» in its pager only
  (amends D244); the club's prizes wear logo-cercle-taronja as a die-cut sticker the size of a round sponsor sticker.
- **decision-log, Ajustos:** «Avisos» is «Notificacions».

### Lines for docs/
- **requirements/screens.md, line 38 (Before the Game):** replace "the price of a card for round 1 (D69: 15 €)" with
  "each card type's price as comandes sells it now, the normal and the special card alike (the user, 4 Dec 2026; no
  price while comandes isn't linked or reachable)".
- **requirements/screens.md, line 50 (Card prices):** replace the bullet with "**Card prices:** comandes's, never
  card-types.json's (the user, 4 Dec 2026: "make sure they use the prices from comandes"). Every screen asks
  `/card-prices.json` at its own origin: the cloud's public route, or on the laptop the relay, which forwards to the
  cloud its link is connected to. Before the Game, every card type's price; in the Break (projector and phone), the
  coming round's card at its comandes price. No price shows while comandes isn't linked or reachable, or while that
  card is off sale («Durant la quina»). card-types.json's price rules only set comandes's prices (D403)."
- **requirements/screens.md, line 132 (the corner buttons):** «Premis | Horari» → «Horari | Premis», Horari by default,
  the last tab kept for the visit.
- **requirements/screens.md, line 142 (the phone in a Break, D473):** after "the card price and type", add "(comandes's
  price, as the projector's; none without one)". Add: "Every round's Intro after the first keeps this page, titled with
  the round being introduced, with no countdown card."
- **requirements/screens.md, line 143 (Before the Game):** add "The header shows «Falten m:ss» (h:mm:ss past an hour;
  «Comencem de seguida!» at zero) in the round name's place; the welcome's plate shows «Comencem cap a les …» alone."
- **requirements/screens.md, line 144 (Collapsed cards):** replace "The song marks swing on the beat like a nodding head."
  with "The song marks swing on the beat like a nodding head, and keep swinging through a Spin, gliding to the next
  song's beat (a slow idle pulse with no beat)." Add: "A tile and its open card morph part by part (frame, header, mark,
  label, count, slots)."
- **requirements/screens.md, the garland / Heat lines (projector and phone):** add "The bulbs' halos pulse on the beat of
  the song playing (`bulb-beat`; a slow idle pulse with no song), on top of the Heat's pattern."
- **requirements/screens.md › Player app, new lines:**
  - A round's Intro: "The header says «Parlen els presentadors». The home shows no prizes. The night's first round keeps
    the welcome with Historial | Cartrons; every later round keeps the Break page until its Shuffle."
  - Historial before its first song, with cards: "the drum sticker, «Aquí veuràs les cançons a mesura que sonin», a big
    «Afegir cartró», and two notes over the corners: «Horari i premis» to Info (H's wording; B built «Premis i horari»)
    and «Demana a la barra» to Barra while it shows. On short phones the drum goes first, then the notes, then the
    words; nothing overlaps."
  - With no cards and nothing sounded: "one «Afegir cartrons» for both views, still while they slide."
  - The open view: "a tap, a swipe, or the cards shown after adding a card are saved on the device."
  - The drum: "no words before the round's first landing, except «Quina sonarà?» while the first Spin waits."
  - Info: "Horari rows: the doors, «Benvinguda», the rounds, «Descans · N min», «Fi». Past rows show their real start;
    the rest show a live «~». Premis: a TitleRule per bundle, every prize in the plan's order, none highlighted, no
    count; a prize with no sponsor (or the `barrakudes` sponsor) shows the club's logo."
  - Ajustos › Avisos: "«Cançons dels teus cartrons» (off by default, never prompted) and «Comandes». In an iPhone's
    Safari tab both wait for the installed app, with «Com s'instal·la»."
- **requirements/show-and-music.md, line 96 («Ritme»):** replace "Shown in play, and in the Break and at the next round's
  intro at the foot of the left column; the console's + / − keys step it" with "Shown only on the round's screen (play
  and its Shuffle), never at the doors, in the Break or at an Intro (the user, 4 Dec 2026); a Pace picked stays (Q35),
  and the console's + / − keys step it in any scene".
- **requirements/show-and-music.md, line 172 (D204, voices):** after "the music dips under the voice and comes back", add
  "(the voice +7 dB over its recording, the music −18 dB under it: 0.3 s down, 1.5 s back; the user, 4 Dec 2026)".
- **requirements/operations.md › Ordering through comandes:** add "`GET /card-prices.json` (public, same origin): each
  card entry's price to players now, from comandes's menu, cached at the edge for 30 s, 502 when comandes or D1 fails.
  On the laptop the relay serves the same path by forwarding to the linked cloud (`cloudOrigin` in the link's
  status.json), with a 3 s timeout; with no link running it answers 502." Add the deploy step: D1 migration 0005
  (`song_links`) before the cloud deploy.
- **event.md (the 2026 night, D192's line):** add "Horari shows it as «Descans · 10 min»."
- **apps/show/docs/protocol.md › Public feed › What `PublicState` holds:** `intro.sinceMs?` (when the intro began; round
  1's is the night's opening); `rounds[].introAtMs?` and `breakAtMs?` (kept by `applyPublic`; absent from an older
  cloud, so Horari shows no time for that past row). A new bullet: "**Song pushes** (`packages/protocol/song-push.ts`):
  `GET /push/songs` → `{ vapidPublicKey }`; `POST { edition, cards, subscription }` (card numbers only, ≤ 30; an empty
  list stops); `DELETE { endpoint }`. Declarative Web Push, `data: { v: 1, kind: 'song', songId, cardIds, url }`, tag
  `quina-song`, «Ha sonat «…»» / «És al teu cartró #n»."
- **decision-log.md:** one entry per row above, "By: the user, after the 4 Dec test game", with "built (sha)" once
  pushed. Also these, which aren't the user's:
  - "The empty Historial never overlaps its notes or the corners" (the lead's review);
  - "Song pushes: each matching phone gets each push once, in landing order. The GameRoom queues each landing and drains
    six phones at a time with a saved cursor, at most 2,000 of Workers Paid's 10,000 subrequests per drain (D442).
    Retried only after a 429 or 5xx; dropped 5 min after the landing."
- **docs/HANDOFF.md, Now:** "The 4 Dec test-game batch is built in quina-musical-19's integration (not pushed at
  `f4d82c15`). Deploy order: D1 0005, the cloud, then a Mac app release. The canvas still owes this batch's boards (D236)."

- **5 Dec, no recorded voices and «Anunci» (decisions 34, 35):**
  - **docs/event.md:140:** "the presenters announce the time to the start themselves; «Anunci» on the console rings the
    chime and turns Parlem on first (the user, 5 Dec 2026: no recorded voices)."
  - **docs/event.md:142:** "It opens with round 1's intro music («Començar la nit»), and the presenters come on and
    introduce themselves live (no recorded voice-over: 5 Dec 2026)."
  - **requirements/show-and-music.md:165–172:** "Automatic cues and voices" becomes "«Anunci» (5 Dec 2026; supersedes
    D198, D202, D204)": no voice-over at any moment; «Anunci» = Parlem with the chime (6.0 s, slider «Campaneta»); in
    Pausa the chime alone; momentary, locked with Parlem; the «Veus» switch is gone. D203 (the drum roll) stays.
  - **requirements/show-and-music.md:89 (Parlem):** add "«Anunci», narrow before Parlem, is Parlem with the chime" and
    "Outside a round (doors, Break, end) Parlem only lowers the set, which plays on from track to track: no Repeat
    (5 Dec 2026)"; volumes: «Veus» → «Campaneta» (`chime`).
  - **requirements/screens.md:72:** "«Anunci» sits narrow before Parlem (a sixth of its row) wherever Parlem shows; in
    the Break before Parlem along the top, at a phone's width under «Llançament»'s slim line; not at a round's intro,
    the Check, the claim pad or the review." **:90:** "over «Anunci», Parlem and Aguanta".
  - **requirements/operations.md:133:** "voice and effect sounds" → "the chime and effect sounds".
  - **GLOSSARY:** new **Announcement** — "Parlem with the chime: one tap turns Parlem on and rings the chime over the
    ducked music (labelled «Anunci» on the console), for an important message. _Avoid_: voice-over, jingle." **Repeat:**
    "in Aguanta, Parlem (a round's song; at the doors, in the Break and on the end screen Parlem only lowers the set,
    which plays on)".
  - **decision log:** "No recorded voices; «Anunci» is Parlem with the chime" (supersedes D198, D202, D204); "Outside a
    round Parlem holds no track".
- **5 Dec, the fail songs (decisions 37, 39):**
  - **requirements/show-and-music.md › A failed Check:** "The fail songs play as loud as the songs: each one's first
    half-minute, as it plays, at the songs' loudness (the user, 5 Dec 2026). They played 12 dB under." Throws: "Each
    throw song plays at the trim of the hook it starts from, as a song does."
  - **decision log:** "The fail songs play as loud as the songs" (amends D158's reference level); D458's Windows Error
    Remix removed (the fail songs: Directed by Robert B. Weide, Grand Prix - Low Place).
  - **apps/show/docs/HANDOFF.md (the show session's):** lines 24 and 249's sidecar loses `gainDb`; its "Voices (4 Dec)"
    section (line 111) is superseded; apps/cloud/docs/HANDOFF.md:191: the voice-cache roots now carry the chime only.

### Defaults nobody confirmed (built; tell the user only if it matters)
- Voices +7 dB for every recording (they differ by ±1.7 dB); the duck −18 dB; the chime unchanged.
- «Ritme» also gone at a round's Intro.
- Prices asked every 15 s while shown; an answer older than 60 s shows none.
- `bulb-beat`: halo ×1.45, +0.35 brightness, at most 140 pulses a minute; the idle pulse 50 a minute; glides 1.6 s
  (new grid) and 2.5 s (to and from idle). With the link lost the phone's marks swing to the idle pulse (they used to
  stop).
- The header's «Falten 24:55» (alternative «Comencem d'aquí a 24:55», too wide at 360 px) and «Parlen els presentadors»
  with a mic.
- A later Intro's Break page titled with the round, no countdown card (the lead's call after the verify; B had kept
  «Descans»).
- Round 1's Intro shows the welcome without the «Comencem cap a les…» plate.
- B3's big «Afegir cartró» in the middle of the empty Historial, and its texts.
- B12's morph 380 ms on a gentle `linear()` spring; B7's 420 ms on `--ease-bounce`.
- Who counts as Barrakudes: a prize with no sponsor, or the sponsor id `barrakudes` (alternative: a «del club» flag in
  Admin).
- Horari's predictions:
  - C built them fitted to the cloud's `gameEndMs` (0.5×–2×);
  - H's `2d9d9246` replaces that with one pace for every round still to play (8–40 min, the Desgraciat half), a 5-min
    opening before Quina 1's Shuffle, and «Fi» as the walk's end;
  - the doors row keeps the plan's time.
- The orders' switch in Avisos shown disabled before the phone has ordered («Es pot activar quan hagis fet una
  comanda»).
- Song pushes:
  - a tap opens the first matching card;
  - a landing heard over 1 min late pushes nothing;
  - a stop mid-group can resend to at most 6 phones.
- Covers: one 256 px file each; logos not resized; logos precached with the covers (+2.1 MB JXL once a night).

## What's left (28 Nov, after the realistic test)

**The user, after the realistic test:** "it went HORIBLY WRONG. yes, the songs played and the player app mostly works. but the console logic is very bad, the transitions need a lot of improvement, the setup and startup is confusing, the show page (projected screen) has absolutely nothing to do with the design from the mockups ... i thought that the frontend implemented all of it and aparently he didnt."

**How this was checked.** Four read-only audits on 28 Nov evening, against the code and the running app, not against reports:
- the code: origin/main d3634e28 / 49a962b7 in clean worktrees;
- the projector: `/stage/` on every fixture and a real `/show/` night at 1440×1080 and 1920×1080;
- the console: a real local Game with the 2026 plan, walked as presenters would;
- the phone: 147 snapshots re-shot, plus a real Game on a 390 px phone;
- Admin, the cheat sheet, setup and the DS page.

**Where the detail is:**
- **Full reports, committed:** `packages/ui/audit-28nov/` (projector.md, console.md, phone.md, phone-reqs.md, admin.md, ds-notes.md).
- **Screenshots** (git-ignored, on this laptop): `temp/audit-28nov/`.
- **Not judged:** sound (the runs were headless and silent), the Wii remote, real phones on the venue network, and a real Safari 18.

### 0. The root cause, mine
- **Boards stopped being a check.** Most Projector and Console boards were drawn by Python generators (`temp/design-canvas/look/gen/projector_*.py`, `console_*.py`), not captured from the app. 28 of the 30 phone boards are DOM snapshots of the app, so they always "match".
- **The redraw replaced the agreed boards.** In the 28 Nov "X" redraw I regenerated most Projector boards "as built", with «NOT BUILT YET» tags. That replaced the versions the user had agreed, which now sit in the Archive as `Abans-28nov-Projector-*`, `Abans-28nov-Mobil-*` and so on.
  - The canvas then looked close to the app while the app had never reached the agreed design. I treated "board matches code" as progress.
  - The same redraw quietly dropped agreed phone designs: the countdown rings before the start and in the Descans, «El teu premi d'aquesta nit», and the readable three-level QR stack.
- **Tests can't catch any of this.** The 1042 UI tests never mount a component or open a browser, so they stayed green throughout.
- **Answered (the user, 28 Nov):** "«Before the redraw (28 Nov) · Projector · in play» is the correct one".
  - The agreed main play screen is `Abans-28nov-Projector-Joc.dc.html`. It's back on the canvas's Projector page (v131), titled "THE AGREED LOOK".
  - The redrawn as-built `Projector-Joc` is in the Archive, titled "As built (28 Nov), NOT the agreed look".
  - The user named only the in-play board. For the other scenes with a pre-redraw version, ask before swapping, because some later agreed changes (U225's thick Check marks) live only in the redrawn boards:
    - `Abans-28nov-Projector-{Abans, Comprovacio, Comprovacio-Fallida, Comprovacio-Revisio, Desgraciat-Dempeus, Desgraciat-Final, Linia, MitjaPart}`.
  - Projector-Desgraciat-Joc should follow the agreed in-play look.

### 1. The projector (apps/stage, `/show/`), board by board (projector.md)
| Board | Status | What differs (short) |
|---|---|---|
| **Projector-Joc** (main play screen) + the drum | **partly** | Three giant flat covers in a 640 px band, a thin reticle, a gradient flapper and a small plain «QUINA N» that **overlaps the covers** at 4:3 and 16:9. Missing: the gold round plate, the ink-stroked title, the gold artist, ink-outlined covers, the thick gold window, the ink pointer, the starfield |
| Projector-Barreja-Gir-Suspens (Shuffle, Spin, Suspense) | partly | The Shuffle covers have no ink outline. The «?» has no ink stroke. During a Spin the artist line overlaps the tiles. With the real repertoire the grid is ~130 small covers, two of them missing art. The Shuffle's item-box sound and whoosh bed aren't played |
| Projector-Presentacio (a round's Intro) | partly | Prize cards run off the bottom with real two-line titles (Especial «Televisor i Casc de moto», Desgraciat). Never shown on the night as runbooked (§2.1) |
| Projector-Abans (before the start) | partly | The Desgraciat pill's sad face still has a circle (D23). No starfield. «7:00 PM» on /show/ vs «7:00 pm» on /stage/. Without a plan, it's only a title and a QR. Skipped on the night by `?autostart=1` |
| Projector-Comprovacio (Check while it plays) | built (current board) | The type badge loses its ✓ from the second Check on (`render/check.ts` `setTypeMark()`, stale `dataset.mark`) |
| Projector-Comprovacio-Correcte | **built, never seen live** | The engine goes straight to the Celebration at the cue for the last (usually only) card (`show.ts` `cue()` → `finishBatch`) |
| Projector-Comprovacio-Fallida | built (current board) | Same badge bug |
| Projector-Comprovacio-Revisio | built (fixtures) | — |
| Projector-Comprovacio-TipusErroni-Abans / -TipusErroni | built | The second has no fixture |
| Projector-Comprovacio-Desgraciat (fallback) | built | — |
| Projector-Linia | built (current board) | — |
| Projector-Quina | partly | The spec's "fireworks sticker" isn't built |
| Projector-Quina-Focs | proposal, not to build | Fireworks C, waiting for a go |
| Projector-Pausa | built (current board) | — |
| Projector-Descans / -Descans-Desgraciat | built (current board) | — |
| Projector-Desgraciat-Joc | partly | The play-screen gaps |
| Projector-Desgraciat-Final | partly | The finale's pop, bloop and ta-da sounds aren't played |
| Projector-Desgraciat-Potra | superseded by D331 (the Desgraciat's end is a Quina's Celebration) | — |
| Projector-Final (end of the night) | partly | A ragged rolling list that starts empty, not the board's static grid of white logo tiles under a big title; a sponsor with no logo is bare text |
| Projector-Sense-Connexio | built (no fixture) | — |

- **"Built" means built as the current redrawn board.** Against the agreed pre-redraw boards, every scene also lacks the starfield ground and consistent ink-stroked Londrina titles.
- **Not wired anywhere:** D285/D287's sponsor sticker collage (the module and gallery are on main; the stage and phones still show the old PrizeCard), and fireworks C.

### 2. The console (apps/console) (console.md)
**Blocks the night:**
1. **The start is wrong end to end.**
   - **autostart:** the runbook's `/show/?autostart=1` (Backend: `apps/cloud/laptop/chrome-profiles.ts:37`) makes the show page's «Start show» unlock send `next` (`apps/show/engine/src/main.ts:1237`). Round 1's first song lands with no doors, no Intro and no public Shuffle. A show-page reload mid-night does the same.
   - **The click:** the kiosk show page needs a physical click that no console can send.
   - **No refusal:** the engine accepts every play command at the doors.
2. **Songs keep landing while the claim pad is open, and Parlem can't be reached from it.** Two landings were measured while typing two numbers (App.svelte:129-136). A fairness problem.
3. **The engine counts 5 rounds; the plan has 12** (`apps/show/engine/src/config.ts:194` `roundsTotal: 5`, never taken from the plan).
   - From round 5 on, every Bingo Celebration says «Era l'última quina: acabeu la nit des del menú» (CelebrationPanel.svelte:21).
   - The Interval says «QUINA 6 DE 5».
   - The menu's «Quines en total» stepper does nothing.
4. **Auto-advance stops at every final Phase while «Auto» stays green** (PacePanel.svelte:68). It feels like the show froze, several times per round.

**Wrong or confusing:**
5. **The doors break D195.** The big button is «Llançament» (it blasts the throw song). Starting the night is a mini button in the menu. There's no doors music (the engine has no doors set).
6. **Status the presenters can't trust:**
   - Parlem is striped with «prem per reprendre» at the intro, the Interval and the end, where a tap does nothing.
   - «Últim gir: automàtic» shows for the presenters' own presses.
   - «No sona cap cançó» shows while intro or Celebration music plays.
   - «Següent» names a song before the Shuffle that then never plays.
   - Every claim shows a late-claim warning, and the claims strip mixes in old claims.
7. **D196 is broken in several places:**
   - the intro has no «Ara sona»;
   - Pausa stacks two;
   - the review puts one in the action column;
   - «Barreja» and «Passa al descans» sit in the left column while the cluster shows a dead «Següent».
8. **At 1194×834** the doors, Celebration and Pausa pages overflow, so the header and the cluster scroll away. On a phone the Check's buttons are off-screen.
9. **The menu's «Xuleta del pla B» can't collapse:** `hidden` is overridden by `display:flex`.
10. **Smaller:**
    - generic «ara no es pot fer» refusals;
    - «Llançament» offered after every round;
    - the header keeps the finished round's name and Heat;
    - no Schedule in the menu;
    - D291 (Enrere on the first song) isn't built;
    - Pace and drift messages start before the night.

**Boards:**
- **4 built as drawn:** Desgraciat-Final (minor gaps), Pestanyes-Noves, Efectes-Icones, Alerta-Audio.
- **11 partly built.**
- **Not as agreed:** Consola-Comandament (the D93 remote drawing with leader lines isn't built) and Consola-Veus-Redoble (D198 mostly not built: the «Veu» chip, «Salta la veu», «Propera veu», the «Fanfara i veu» strip, the drum roll on Tatxan!, the remote's redoble row).
- **Consola-Menu-Sons:** the Volums layout isn't the board's three groups.

**What works:**
- Next, Back, Parlem, Pausa and its resume, Aguanta and Suspens;
- the D234 two-console lock;
- the paced Check (reveals, cue, wrong type, review, discard, late claim);
- the Desgraciat finale;
- the Interval's «Comença la quina»;
- the end screen;
- «Cartrons venuts»;
- the Futur, Cerca, Estat and Premis tabs.

### 3. The phone (apps/player) (phone.md, phone-reqs.md)
1. **Offline is never shown in a real Game.** With the browser offline for 25 s: no strip, no veil. The feed has no heartbeat or silence timeout. Mobil-SenseConnexio is built only in the demo.
2. **Wrong round on the cards during Intros and the Descans.** At round 2's intro the cards still show round 1's marks (logic/view.ts:115-128), exactly when players turn their paper cards over.
3. **«Sons» off doesn't survive a reload** (read in the code; not tested live).
4. **The relay feed has no plan for phones** (LocalPlanStore), so laptop-only rehearsals show «0 premis / Per anunciar». Phones have no LAN fallback without internet.
5. **Not built:**
   - card types and prices before the Game (Mobil-Abans ③);
   - the price in the Descans;
   - the QR camera switch;
   - before the Game, the home lacks the rounds and round 1's prizes (they're only in drawers).
6. **Drift from decisions:**
   - the pad's leave question uses «Continuar» / «Descartar» (rejected in D188);
   - Horari says «Primer descans» (D192);
   - a count pill shows before the first landing;
   - the end header reads «QUINA QUINA! 3».
7. **Collapsed cards (D289):** a one-card phone never announces «LÍNIA!»/«QUINA!», because big cards need 2+ playing cards (`collapsed.ts:22-24`). Nobody decided that.
8. **UX:**
   - the last-year card drawer is a dead end (no button);
   - the floating «+ Cartró» covers the Historial/Cartrons switch;
   - the link opens scrolled.
9. **iOS 18:**
   - nothing hides content any more (D293, the lint);
   - but iOS 18 phones get an untested home: no strip-fade, the drum collapse snaps;
   - the your-song layer sits under drawers on 18.0–18.2;
   - wake lock in an installed app may fail before 18.4.
   - Test on a real iOS 18 iPhone on the venue network.
10. **Boards:** several snapped frames show impossible states («La teva línia!» with no complete row; Afegir-Estats ① empty; B-J2 ⑤ «#6»; B-J2 shows two Descans against D192). Fix the fixtures and the snapshotter's taps.

### 4. Admin, the cheat sheet, setup, the DS page (admin.md, ds-notes.md)
1. **Setup is not usable by a non-developer.**
   - A cold start is 4 terminals, 2 Chrome commands of about 300 characters and an English «START SHOW» click on the projector. The click stays even with the autoplay flag.
   - The relay's start-up output gives no next steps.
   - D282 (`npm run night`, the Mac app, a control page) has no code and no board.
2. **The runbook's repertoire doesn't match.** Following it, the preflight FAILs and says to restart with last year's songs: the relay runs `--repertoire 2026`, but `npm run preflight` and `setup:laptop` default to `default`. The README's relay command has no `--repertoire`, so it serves the 77 songs of 2025 (Backend).
3. **Opening Admin can overwrite the saved plan with a blank one** (Admin is mine).
   - When neither the GET nor the socket push arrives within 0.6 s, the autosave sends 1 round, 0 sponsors (`apps/admin/state/plan-session.svelte.ts`). Reproduced.
   - No save history exists.
4. **The cheat sheet** (`/admin/#xuleta`, printed):
   - it drops the claim rules and the special round's rules (a blank band in print);
   - pages hold 4–5 rounds, not 3;
   - there's no presenters' running-order checklist and no "+6 dB" note;
   - Admin's and the console's laptop-key lists contradict each other;
   - the keys can't start a round, Shuffle, check a card or end a round, and only work with the projector window focused. A presenter couldn't run the night from it.
5. **Admin at this plan's size:**
   - Preparació is 58,325 px tall on a laptop (134 dropdowns, 58-sponsor selects repeated) and 84,607 px on a phone, scrolling sideways;
   - three places edit the plan with no merge: the git file, the cloud Admin and the laptop Admin;
   - stubs: cards opened on phones and the Shuffle seeds;
   - the audition link is dead on the cloud.
6. **The DS page** covers every generic component on the boards. It lacks the projector's scenes (the Check grid and verdicts, the drum, the finale), the your-song effect, the console's real SoundIcon pad and an Admin density.

### 5. Reported as done that isn't fully done (my reports, 24–28 Nov)
- **The 28 Nov canvas redraw ("X done")** made the boards match the app instead of the app match the agreed boards (§0). Every "as built" board since then hides a gap.
- **Projector scenes:** I reported boards and stage fixes (the D276 ratios, the stage bugs, U225 thick marks) as done. The main play screen and the drum were never built to the agreed design, and the round label overlaps the covers at both ratios.
- **The phone's offline strip and veil:** built and snapped from the demo, but never shown in a real Game.
- **The console's D195 doors and D196 «Ara sona»** (843bb85b, 80fe9250): reported as built, broken in the live walk (§2).
- **Comandament's remote drawing (D93) and Veus-Redoble (D198):** not built.
- **The menu's Plan B disclosure** doesn't close.
- **Collapsed cards (D289):** built, but one card never announces «LÍNIA!», and the user's "zig zag" reading is unconfirmed.
- **strip-fade (449ccb2e)** shipped blank on iOS 18 (fixed in 20c8423e/e6d95db1). The iOS 18 home is still untested on a real phone.
- **mark-bob, announceWins and the empty state:** built and tested only in headless Chrome and demos, never on real phones or with sound.
- **The sticker collage (D287) and fireworks C:** board and module only, not wired. I said so at the time; listed so nobody counts them.
- **«Green tests» in my reports** meant node and type tests only. No component or browser test exists.

### Cross-team items found (route them)
- **Backend:**
  - the runbook's `?autostart=1`;
  - the preflight / setup / README repertoire defaults;
  - the relay crashes on an unhandled python spawn error when `tools/prep/.venv` is missing and a Blend calls `/api/stretch` (server.ts `stretchRender`);
  - phones on the relay feed have no plan.
- **Sound engine:**
  - `unlock()` sends `next` with autostart;
  - `roundsTotal` isn't taken from the plan;
  - the engine accepts play commands at the doors;
  - no doors music;
  - the Shuffle's and the finale's missing sound cues;
  - «Cartró correcte!» skipped for the last card.

## Earlier: Now (2026-11-26, late)

## Earlier: Now (2026-11-27, night)

- **The running list of everything the user asked** is `temp/design-canvas/ds/comments-27nov.md` (git-ignored, main checkout only): §1 rules R1–R11, §2 delegated decisions, §6 the first phone test, §7 PWA, §8 the second production test (Y1–Y4, X), §9 the Orchestrator's queue, §10 the drum sync, **§11 the screen comments S1–S7 (done), §12 Sound engine's console protocol, §13 the drum sync's open points, §14 what was published and the canvas lessons, §15 the card design session's D251–D253**. Helpers read `temp/design-canvas/ds/helper-brief.md` first (it now covers boards, cascade layers and "docs/ is the Orchestrator's"). D236: every change lands in code **and** the mockups **and** the design system.
- **Agents (D240):** subagents do the work; I plan, brief, review, merge, push and talk to peers. The user lifted the parallel limit (27 Nov). **docs/ is the Orchestrator's:** send them the lines, never edit docs/.
- **Pushed and live tonight (all after `npm run sync-main` + `npm test` on the exact sha):** the phone drum = the projector's (3a0d00bf; solver moved to `packages/rules`, Sound engine agreed), the relay feed's drumSeed (c5e8ced8), drum-back spec (db48f54a/df2bb4e0), the prizes drawer D244 + no Line prize D242 on phones + wake lock only while live (df2bb4e0), the console lock mirror + «Cartrons venuts» on addCardsInPlay + the sound test's «apagat» note (480088da), the projector's Before/Break/Line/End work D242/D243 + its wake lock (480088da), the Wii lock (4e9dfa9d), the DS fixes S1 ✗ / D245 icons / the real zigzag (e4c0a3ca), the engine-enforced lock's console side + `cloud:` ids (7d689982), **cascade layers** (66f09686: `@layer reset, tokens, resources, defaults, components, recipes, app`, `npm run check:css` compares dev vs build on 45 screens, the hold buttons' touch-action fixed in production), D251 «Quina del Desgraciat» (b72b5d7a, 51c0d224), the drum's performance (ee4f86a2: the solve in a Web Worker, solver golden test). Deploys asked for each; Backend confirmed through 66f09686 (837b4f33) and 7d689982 (e3de22c4).
- **Canvas:** v113 (all §14 boards; the collapsed-cards and Celebration-prize proposals on Propostes; archive moves) and v114 (D251 on 30 boards). Threads S1–S7, S2b, 2b853e91 answered + resolved. Open: U157/U158, U169. **Before any publish, diff the published copies against local** (the canvas can hold edits the generators lack: Mobil-B-J2's paragraph, Mobil-Afegir-QR's stacked sheet; 13 boards were name-patched because their generators no longer reproduce them, listed in §14).
- **28 Nov (night):** X done: the canvas redrawn from the code, v117 (DS page rendered from the gallery by `ds/gen/build.mjs` + `snap/`; Mòbil from DOM snapshots of the real player, `look/gen/phone_snap.mjs` + `mobil_boards.py`; Consola and Projector through realigned generators); the pre-redraw boards backed up on Arxiu (v116) and in `look/backup-pre-redraw-28nov/`. App fixes pushed: 855935c0 (redraw-plan §9), 1936dc79 (gallery sections), d266 30f7e61b, jank aa4c4d68. Running: the Celebrations' ninos + plate and small fixes (wt-celeb, high). **Agents: always pass `effort` explicitly (omitted = the session's, xhigh); helpers report every subagent; check the real value with grep on its output file.**
- **28 Nov (evening):** pushed 449ccb2e (the user's phone test: edge to edge with safe-area insets, `strip-fade` = content fades before the stuck strip by a scroll-driven mask, `&mask=under` in demos shows the 27 Nov look for the user to compare, each home view scrolls only its own content). Canvas v122–v123: Projector-Celebracio-Logos (D285: a Celebration shows only its sponsors' logos, projector + phones + «QUINA POTRA!», sticker examples), Projector-Quina-Focs (fireworks C, animated; draft ANIMATIONS `celebrate` ⑧ row in the scratchpad `focs/animations-row.md`), Mobil-Inici-Vores, Mobil-Plegats-A-Estats / -A-Toc / -Estats (collapsed cards: every state; tap affordances T1–T4). **Waiting on the user:** the count rule on collapsed cards (a keep Line-then-Quina / b every song left), T1–T4, a sponsorless prize (nothing / gift sticker), go to build the logos and fireworks C, the strip-fade A/B on a phone. Running list: `temp/design-canvas/ds/comments-27nov.md` §17. App nit queued: the orange «playing» pill on the orange card's band.
- **28 Nov (night): built and live (b57a3eb6).** Collapsed cards A (D289: tiles, the opened card as a modal dialog, «LÍNIA!»/«QUINA!» while the winning song plays, `PublicState.announceWins` + the console's «Anunciar Línia i Quina als mòbils» switch, the scribble hint with Caveat Brush, the peek's countdown pill; board Mobil-Plegats + DS-Cartrons-3); `mark-bob` (marks swing on the beat from `PublicState.beat`); the empty state (D290); the «Proves» console card (test-only, relay `--test`); the sticker module (D287, **not wired**: wiring plan in comments-27nov.md §17); baafcdc7's CheckStrip, round/bare icon pills, one-line card header. **iOS 18 lesson:** Safari 18 has no `animation-timeline`; an unguarded scroll-driven `animation … both` parks at its end value (strip-fade hid Historial in the live test). Guarded in 20c8423e/e6d95db1; a floor lint is being added (wt-baseline). **Waiting on the user:** D289's "zig zag" reading and full cards in the Desgraciat round; U230 (install button; Orchestrator's chat); a sponsorless prize (nothing / gift); go to wire the stickers and build fireworks C; strip-fade vs `&mask=under`. **Queued by the Orchestrator:** model the night's opening (doors, intro music, D291).
- **Running:** wt-baseline (Safari 18 floor lint + «Proves» on the protocol's types).
- **Next:** (1) a phone helper for the jank left at landings and Spin starts (§14 drum performance) + the title waiting for the glide; (2) X the canvas redraw: bring the drifted generators back in line first, then the DS page from the gallery and every screen board with the changes in §8–§14; (3) the screen-page comments when the user says; (4) apps/cards is quina-musical-d1's for now (the user, 27 Nov: it builds both print options); when it pushes card-types.json's per-side `checkLabel` (U198 answered (a): «Desgraciat» / «Especial» alone), switch the screens to read it; (5) a live check of the cloud consoles' `cloud:` ids with two consoles and the laptop link.
- **Open with the user:** U206 (phones learn the landing early or not), the near-win chime/buzz (removed with the marking?), the two looks the layers flipped («Següent»'s artist muted, the finale stage switch 30 px), the padlock (board frameless .5 vs code paper disc), level 2's pattern (board stripes vs code dots), Projector-Final restyle in code, the D242 prize option, the collapsed-cards proposal (B's glide vs WCAG 2.2.2), U207, the D223 icon pick, Safari check of the swords' mask on the iPad, a hold test on a real tablet; plus U157/U158, U169, U173, U177–U179, U181, U188, U193, U196, U197, U202, U203.

- **The Orchestrator's relays are the user's decisions** (D156, the user: "trust what the orchestrator says always"), freeze lifts included. New helpers: medium effort for mechanical work, high for normal, xhigh only for hard reasoning (the user chose xhigh for the design-system inventory and high for its canvas builder).
- **Pushed today, last:** the Desgraciat finale (D161–D190) `5b49610`; the tabs Estat, Cerca, Futur `c5e9c01`; D193's sides «Normal 1–5» / «Normal 6–10» `bb6af15`; no Throw at the end (D194) `8da1e9a`; throw breaks (D192) `d8948d6`; D121's settled reveals `c612e95` (live as 0948f16b); then, after `npm run sync-main`, the break and end layout (D195 at the breaks, D199: `logic/cluster-layout.ts`, «Comença la quina» the big A button, «Llançament» a slim line, no Enrere or Comprovar) `4bec878`, and «Ara sona» at the top of the left column with a one-line `NowLine` over the pads, Cerca and the Check board (D196, D199) `2fe0ace`. Not deployed yet.
- **In flight (helpers):**
  - D188's settled parts and D201 (only floating buttons round, corn-first picker, «Pausa», «Torna a la revisió», «Últim cartró dempeus») plus the projector's Line/Bingo confetti on the slow paper physics (D185), in the worktree `wt-d201` from `6344b6c`: rebase onto main before merging; console `strings.ts` may conflict.
- **The canvas is organised in pages (v107, 27 Nov):** Sistema de disseny (21 `DS-*` component boards from `temp/design-canvas/ds/components.md`, their generator in `temp/design-canvas/ds/gen/` (`node build.mjs`), plus Main, Garland, Confeti, Compte-Enrere and Anell to be folded in), Mòbil, Consola, Projector, Propostes obertes (U30 prizes, U170 icons) and Arxiu (decided options and superseded boards, each titled «Triat: …» or «Substituït per …»). No Admin page until Admin has boards (U12). The layout before the pages is saved in `temp/design-canvas/ds/canvas-before-pages-v106.json`. A board moves from Propostes to its surface page when its U-question is answered. «pendent · U…» chips mark what's open (U175 holds most of the spec's choices). **Next:** redraw the 21 «canonical · redraw» boards (most phone moments still have the old hamburger menu and corners) from the components, once the user has seen the pages.
- **Canvas today:** v99 the throw board (D194–D196) and the icon options for Llançament A–E and Tempesta A–D (U170, open); v100 D193's labels on five boards; v101 D199's «Ara sona» line on seven boards and the end screen, and the D200 board «Vols afegir un altre cartró?» (U174 open).
- **Waiting:** U173 (the doors: «Començar la nit» as the big button, A or not; leave the doors as they are), U174 (when D200's banner shows), U169 (Tempesta vs «+ Candidat» on the last Check), U170 (icons), U175 (the spec's choices), D198 (automatic cues and voice-overs: not to build yet). D200 code waits for U174 and design review.
- **Next to draw (board first):** D198 and D202–D204's console parts: a «Veus» volume slider, a switch for the night's automatic voices, skipping a voice while it plays, «Comença la quina»'s feedback while its fanfare and voice play, and the drum roll (D203) on a D-pad direction (held plays it, shakes intensify and never count as Suspens there, past a threshold letting go lands it; the tablet's plan B: hold the Efectes icon, slide up for the shake). U177 (vibration) and U178 (the other D-pad effects) are open: wait. Sound engine's protocol: `setGame { voicesOn }`, `voiceSkip {}`, `padHold { effect: 'drumroll', on, intensity }` (throttle `intensity` to one send per 250 ms and only when it moved ≥ 0.05), state `voice`, `voiceNext`, `padHold`, `game.voicesOn`, volume key `voices`; type the cue labels against the protocol's `VOICE_CUES` / `VoiceCue`. Board: v104 «Consola · veus automàtiques i redoble» (a tap on «Redoble» still plays «Tatxan!», holding starts the roll; the switch's reach is U181). Sound on the press (U178 item 1): the press starts the roll's first snare flick at once; released before a new 300 ms split (its own constant, tuned at the listening pass, U13; not the 800 ms `escalateHoldMs`) the flick leads into «Tatxan!», held past it the roll carries on. Three release windows (D203): before the split «Tatxan!», from the split to the 2 s threshold a smooth fade, past it the landing; the 800 ms stays for the two-level buttons only. Agree the quick-release tada with Sound engine. Sound engine's next range adds `voice.durationMs` (null until the runtime knows it) and exports `DRUMROLL_LAND_AFTER_SEC`; `roundIntro` switches the scene to `roundStart` at once, so the console keeps the Descans view while `voice.cue` is a round cue, then shows the round's start.
- **The user's rules of 27 Nov:** never act on canvas comments as they arrive; read them all, in creation order, only when the user says (docs/team.md). Load the `modern-web-guidance` skill before any HTML/CSS/JS work or motion spec. Design-system props describe what they produce (D205: a colour, not `tone='talk'`); each concept's look comes from a separate layer (registry or presets). The props rework is being written as `temp/design-canvas/ds/components-v2.md` with `props-research.md`; the DS boards are regenerated only after the user's comments on them are read.
- **UI sounds (D206, D207):** spec in `temp/design-canvas/ds/ui-sounds.md` (Josh Comeau's MIT recordings, trimmed and self-hosted, played by our own Web Audio player in the existing `Sounds` class; phones on by default with Admin's default and the player's choice winning; gain 0.3 tuned at U13; the show laptop always silent). Waiting: U182 (the tablet: silent or a switch), U183 (Admin), U184 (one switch or two), U185 (the refusal thud), U186 (which sounds). Spec only until then.
- **In flight (27 Nov, night): the design system goes into code (D211).** The user read the whole DS page, said it "is correct", and told us to code it now and to work autonomously with agents; they're commenting on the screen pages until 28 Nov (those comments wait for their next "read the comments"). All 94 open threads were read in creation order; the plan, with a decision per thread, is `temp/design-canvas/ds/comments-27nov.md` (it wins over `components-v2.md` where they differ). Helpers, each in its own worktree from `b832405`:
  - **Merged and pushed:** E effects `9a168b6` (garland light patterns per Heat level, party colours for your song, the projector's 34-bulb garland and its win pattern, the comet and beams); I icons `a843dff` (one stroke system: ink = .155em of the text beside it, `packages/ui/icons/` registry, `alone` prop, never a stroke width per context); F foundation `81ba3e0` (palette by colour name + `packages/ui/ds/palette.css` slots, `ds/resources.css` R1–R11, `packages/ui/components/Button.svelte` as the reference, `concepts.ts` + both `actions.ts` + the registry test, the `:focus` lint, haptics `buzz()` on phones, the dev-only gallery at `/ds/`, D219's fallbacks gone). About 30 threads answered + resolved.
  - **Merged and pushed since:** player quick fixes `cca19f4` (no tap highlight, no pull-to-refresh, no text selection, `100lvh` veil, typing sounds), the reload fix `8912640` (sessionStorage boot state ≤ 5 min, empty sky until the first snapshot, no fades at load, offline when it never connected; «només juga…» removed), S status/finale/stickers + K cards and songs `13e7c19` (27 ninos with pools, sponsors redone, QR panel, Toast, Plate, Ring; CardCell looks, PlayerCard counts, MiniCard, SongTile, the Drum cylinder and its 4° tug, concentric covers, the seated card's tilt), P panels `de04d5e` (native `<dialog>` Sheet/Dialog with drag from the content, the stack glitch fixed, the QR camera as a stacked drawer, mask ticket holes, the prize card's layout), B buttons `c7e9058` (LongPress/TwoLevel on one hold gesture, MiniButton, IconButton, CornerButton, TextLink, the SoundPad grid, the pressed look in the resource, the quiet floating «+ Cartró» preset). About 75 threads answered + resolved.
  - **Running:** C controls (`scratchpad/wt-ds-c`: Switch, Segmented, Tabs collapsing to icons, Chip `glow`, WiiKey, NumberPad, IconPicker, TextField, the Cerca search field, Slider ±, the edit drawer «Editar» with number field + QR + green «Desar», number-only unnamed cards, the rest of the press sweep), S leftovers (Notice, Verdict, PriceTag, Confetti, the stage's CountdownRing, the phone's sponsors placed per M31/M32), K leftovers (✗ marks back to #E8363D per U175 item 4, long card names in PlayerCard's header, the stage's CoverArt/SongTile, the console's NowPlaying/NextSong), **H the phone home** (`scratchpad/wt-ds-h`, D218 + D220: corners, floating «+ Cartró», the tab swipe with axis lock and per-tab scroll, the sticky collapsing drum, Historial's scroll-driven rows). Then **W the PWA** (D221–D224, plan §7; Backend's serving is live) and **X** the canvas's DS page redrawn from the gallery.
  - Merge discipline as always: rebase each onto main, review, `cd apps/show && npm test`, ff-merge, `npm run sync-main`, test again, push the tested sha, tell the Orchestrator for deploy.
- **Pushed and deployed 27 Nov:** `5fda630` (modern-web audit batch 2 + D209's reduced-motion rework: moving/looping animations opt-in, fades kept) and `6aff25e` (D212 the player as a 32rem column on tablets and desktops; the UI sounds D206–D208: `packages/ui/sounds/` sprites from button-sounds (MIT), our Web Audio player, the phone's «Sons», the tablet's «Sons de la tauleta» and its sound-check line, the refused-tap thud and shake; `tools/prep/ui_sounds.py` rebuilds the sprites from `picks.json`). To check on a real iPhone: Safari's 'ambient' audio session and `pointerdown` on disabled buttons.
- **Decided 27 Nov:** D219 (U187): latest browsers only, no backwards compatibility (nesting, `@container`, `@starting-style`, `popover`, `linear()` freely; the old fallbacks go). D218 (U180): build the phone's home as drawn, from the DS components (they win over outdated board details): work stream H after B. D217 (U167): the special card stays one-sided, pool 1. D213–D216 (the comment set). D210 (props v2 as recommended), D211 (DS into code now; U175 answered through the comments: items 5 and 14 changed), D212 (player max width). The delegated calls (FloatingButton → `floating`, no `hidden`/`state` props, Chip `glow`, tabs collapse to icons, `xs` size, OR = «/», SoundPad grid, Slider ±, native `<dialog>` sheets, mask ticket holes) are in the plan file and were sent to the Orchestrator.
- **Open with the user:** U169, U170, U173, U174, U177, U178, U179, U181, U188, U157/U158 (the Celebration music picker). U189 is answered in practice (text-wrap always).
- **D188 leave dialog words** wait for U175 (board «Seguir editant» / «Descartar el cartró» vs the log's «Segueix editant» / «Descarta els canvis»).

### Earlier (25–26 Nov)

- **D114, D115 done on the canvas (v63):** both Londrina exceptions kept; picker A chosen; the QR icon softened (rounded finders and dots). Threads #3 and #4 resolved.
- **The double-sided normal card (D102):** side 1 plays Quines 1–4 and the special rounds (pool 1), side 2 Quines 5–10 (pool 2; D171, provisional), the same number and QR on both, plus a new rounds mark on each side. The content spec went to the Orchestrator on 25 Nov: both sides carry the number, QR, logo, edition stamp, 12 songs and the mark; long-edge duplex, 5 mm safe zone, cut lines on the front only, a proof sheet first. Side 2's design and the mark are to be designed **with the user** when they come to it: no boards before then. U50 (the phone, console and projector pointing to the side) is designs only, later. The Orchestrator checked the spec against the model. Corrected: a round names its card type + side, and each card type lists its sides and each side's song set (normal: side 1 → set 1, side 2 → set 2; especial: one side → set 3); cards.json gets `sides` under one id. Sound engine's proposal (songs' `pool`, card-types' `sides: [{side, pool}]`; D178: each set of 70 songs is a pool, never a "Part", cards `{id, type, sides: [{side, lines}]}`, `RoundPlan.side`) got my OK with four changes: each side carries `label` + `mark` (the printed rounds mark, shown on screens as on paper); Admin defaults Quines 5–10 to side 2 (D171) and the checks warn when side 2 is never played; the cards.json conversion lands with the player's reader and the UI tests in one commit; my parts wait for the user's go. Agreed plan: step A (Sound engine: optional `side` in the protocol, card-type sides `{side, pool, label?, mark?}`, the pure `sideWarnings(plan, cardTypes)` that Admin and the preflight both call), step B (Backend's cloud; then ours after the user's go: generator, player, Admin with Quines 5–10 defaulting to side 2, console, stage, cheat sheet), step C (the engine journals `side`). The conversion commit is ours: 2026 and test cards in `sides`, our reader and UI tests, Backend's two readers (preflight CardLike, show.spec.ts; they send the diff), and Sound engine's readers if they're not already in. Test it in a clean worktree and share the hash before pushing. Test pool: every song is in pool "1", and both types map to side 1. cards.json's two-sided format is ours, to agree with Sound engine and Backend (about 50 KB) before any code. The price is unchanged (D69). The special card's back is U49 (default blank). Paper and duplex are U52 (default today's paper, long-edge, one proof sheet). Side 2's title, the mark's look and side 2's design are the user's: report their decisions to the Orchestrator the same day.
- **On hold:** the Premis drawer's content (the prizes model is being checked with the user first; then a content spec, then boards from real 2025 data); the theme pass (U12).
- **On the canvas for the user to agree** (version 53, 25 Nov, published with their OK): the section "Triat (D87, D90)": `Mobil-B-J2` (home with the B corners; Horari, Ajustos and the pad over Ajustos in J2) and `Mobil-D90` (the your-song flash and particles over drawers; a Celebration closing them, but not a typing pad); plus the U30 option boards `Component-Cantonades-Estils` and `Mobil-Calaixos-Jerarquia`. The rejected prizes boards stay local. Generator: `gen/u30_final.py`. Version 54 (25 Nov, the user's comments): the add-card drawer drawn with its agreed content (the board "App · calaix per afegir un cartró": number with the QR button, an optional name, the icon picker, the smart keypad, Desar); the completed line marked on "La teva línia!". Version 55 (the user's console comments): the Wii badges look like the real remote (A a big circle, B a rectangular trigger, HOME round with a house, − + 1 2 each its own round key), no "mantén" on the play buttons (a hold shows as a pressed-in key or strip), Enrere's badge inside the button; script `gen/wii_badges.py`; the remote board's legend no longer runs into its footer. Version 56: a remote hint on every control a remote button triggers whenever it's on screen (the user: "mark always what a button would do"): A on the Check's Rebutjar (a failed card; and no Confirmar for it, D49), the D-pad arm on the four effects (↑ Tatxan!, → Cop d'orquestra, ↓ Trombó trist, ← Among Us), the new A on Dempeus' "Comprovar #57", a shaking remote on Suspens; the menu's rare holds (Pànic, Acabar la nit, Confirmar la línia) keep "Mantén premut" as a tag beside the label (the user's answer). Version 57: the remote board redrawn (each explanation beside its button with a leader line and the button's own key; squarer corners, a softer cross; B pokes out of the main drawing; generator `gen/wii.py`), Version 60: the shake icon is picked: C's motion trail with «×3», no frame, small corners (`gen/shake_icons.py` `shake_icon()`); «×3» as tall as the remote was too big and heavy, so it is now smaller and Nunito 700 (size/weight options 1–4 on `Component-Sacsejar-Opcions`, 2 in use, `PICK`); on the console's Pausa and Suspens strips the label is centred and the remote hint sits at the strip's right edge. **When building the console:** its Wii badges and hold captions follow these boards, not today's code. **When building:** the app's add-card pad lacks the name field, the QR button and the smart keypad of that agreed board; follow the board. Version 61 (the user's 15 comments on B-J2; D95, D96, open U46, U47): Londrina always in capitals on every board (unit symbols like «9 s», «10:14 pm» stay lowercase; Nunito inside Londrina buttons keeps its case); real covers on every drum tile again (pending songs, no order; blurred in the spin); card marks tilted at random again (`home.tilt`) and every corn with the design system's dark bottom shade (`icons.json` too; CardMark.svelte needs it when code reopens); add-card: plain QR code (no frame), placeholder «Nom», one full-width square «Desar» with a tick (no «Desar i afegir-ne un altre»), the icon picker on light buttons in full colour with owner tags; options A/B/C on `Component-Icona-Opcions` (gen/picker_options.py), B-J2 uses A (`drawers.PICK_STYLE`) until the user picks (U47; threads #3 and #4 stay open until the Orchestrator relays the answers); corners style `B2` (the same paper disc, 80%, backdrop blur, no tinted ring); a plain cog on a rounded square; Horari's dark upcoming dots outlined white, the Especial star without outline, the Fi flag without pole; history markers bigger and at the right edge; on gold (your song) the drum's artist line turns ink. `gen/common.py` honours `DC_OUT` to regenerate into a scratch folder and diff before publishing.
- **Next, when allowed:** the cards before 4 Dec (D83; the generator and PDF are ready: see the queue), and the default-pool move with Sound engine on 1 Dec (tests and docs only).

**What this covers:** every screen and its motion, which is the UI/UX and animation role in `docs/team.md`:
- the projector stage (`apps/stage`, plain TypeScript);
- the presenters' console (`apps/console`, Svelte 5);
- the player app (`apps/player`, Svelte 5);
- Admin (`apps/admin`, Svelte 5, at `/admin/`);
- the printed cards and their QR (`apps/cards`);
- the shared foundation (`packages/ui`: tokens, flow, client, i18n, fixtures, `ANIMATIONS.md`) and the pure rules (`packages/rules`: marks, Heat, time, resume).

**Where else to look:**
- Decisions: `GLOSSARY.md`, `docs/show-ui-and-platform-decisions.md` (its "Changes" section overrides the rest) and `docs/adr/`.
- The protocol: `packages/protocol`, owned by Sound engine. Its docs are in `apps/show/docs/protocol.md`.
- The motion spec: [`ANIMATIONS.md`](ANIMATIONS.md). Every animation is specced there before it's coded (the user's rule).
- The look: the design canvas, "Quina Musical look", at https://claude.ai/code/artifact/c959a819-18bf-486f-9443-2ecf508c1f3f (see "The design canvas" below).
- Questions for the user go in `docs/open-questions.md`, with the default taken.
- Sound engine's handoff (`apps/show/docs/HANDOFF.md`) covers the engine, the protocol batch and its queue.

## Done so far

Everything here is on `main`, with `npm run test:ui` green (558 tests on 2026-11-25).

**Before the repo move (old paths, `experiments/mixer-poc/ui/…`):**

| What | Commits |
|---|---|
| The player app | `fc4c249` |
| The console and the projector stage | `2563fb6` |
| Admin, the printable cheat sheet and the year-tagged card QR codes; Admin saving to the cloud | `73b9556`, `69d7fe6` |
| The show-flow protocol and the GamePlan, merged into `@quina/protocol` (`packages/ui/flow.ts` and `plan.ts` are now re-exports) | `ab23722` |

**After the move (2026-11-24):**

| What | Commits |
|---|---|
| No grace rule (every landed song is marked); the near-win cell highlight instead of a banner; Christmas card icons and their picker; Historial shows the current round only; am/pm times | `01a4da7` |
| ANIMATIONS.md: near-win, `reveal`, `tab-switch`, `next-to-now` | `1abceec` |
| Admin: reorder and edit upcoming rounds live, with played rounds fixed | `639a22f` |
| Admin: import sponsors from the organisers' sheet (its private columns are never read) | `f2dfc42` |
| Card icons after the user's second look | `e847221` |
| Screens follow the relay's plan push (`relay.plan`) | `e92e91b` |
| Projector Check after the review; the failed Check screen | `659244c` |
| Images are JPEG XL with a JPEG/PNG fallback, never WebP | `c4bc94c` |
| Admin on the show laptop saves through the relay (plan B, `/api/plan`) | `fab72cb` |
| Console redesign after the user's review | `d99d16b` |
| Console `next-to-now`: the next song flies into Ara sona when it lands | `3f905e1` |
| Admin: logos as PNG plus JXL (lazy WASM encoder); a logo library picker and folder upload | `9b0e9d7`, `99b04fa` |
| Console: Aguanta, Futur and the shared rules from the engine; logos on a plate | `f87784b` |
| Self-hosted fonts (Londrina Solid, Nunito) | `d56cc2a` |
| The player app gets the approved game look | `cd9fa6d` |
| Plan v2 on every screen: prize bundles, the prize reveal, card types | `07ed72f` |
| Stable test hooks (`data-testid`) on every screen; no winning card numbers on the projector | `a5c81f8`, `4881ce2` |
| Ten card icons (heart, grapes, top hat, the Tió join the set); top hat tweak | `22a5104`, `2404037` |
| Card types come from the printed cards (`apps/cards/dist/card-types.json`); Admin shows them read-only | `c424649` |
| Projector to the latest boards: the night's card types before the Game, the compact Check plate, the card-type step (`check-type`), the red ✗ with beams | `cc58d92` |
| Console to the latest boards: two-level buttons (Parlem → Pausa, Aguanta → Suspens), the ring's states, the new menu and tabs | `2133faf` |
| Wii Remote: report parsing, the deliberate shake and the user's mapping; − or + tapped is Parlem, held is Pausa; A follows the console's default action, with badges on the controls; the Comandament dialog; the remote's status shared between consoles (`remote.status`) | `357cba4`, `b9825f1`, `c4632f8`, `35573a0` |
| **2026-11-25:** card type per round on every screen: steps B and C, and the protocol's card ranges | `5579442`, `b717bc6`, `360523f` |
| **2026-11-25:** the Desgraciat round's spec, canvas boards (v50) and the keys that make the screens compile with its protocol | `4f350ab`, `3690a53`, `b47a633` |
| **2026-11-25, the docs audit:** the motion spec; the player app (3 tabs plus the ☰ menu, no winning card numbers, offline keeps the screen, Pausa in the drum's place, the add-card leave guard; "Com es juga" removed, cards written "#123"); the console's Efectes pads with icons; "Quina Especial" and "Comprovar cartró" | `974f95f`, `c1dbb5c`, `66faf9d`, `b47a633` |
| **2026-11-25:** the Wii Remote's status message comes from `@quina/protocol` | `71e618e` |
| **2026-11-25, evening:** the Desgraciat's shared win (`fellLast`) and the winner's numbered slip; no title in the Desgraciat Celebration (U6); planned breaks in Admin's Schedule; the Final Lap switch (R2-Q18); card prices by round (U5: `priceRule` in card-types.json, `comingRoundPrice`, the projector's price tag before the Game and in the Interval); the pool-size report (R1-Q31, `npm run report` in apps/cards; the build no longer deletes `dist/`); real-sized prize bundles in SAMPLE_PLAN and every prize view fitting them (the cheat sheet lists every prize and sponsor); the projector's sponsor strip paging (`sponsor-pages`); the Wii range (`remote.status.drops`) | `5152a81`, `6857f31`, `1f0bfef`, `2e37fc1`, `e75d5b3`, `8cc02af`, `527a02c`, `df7e321`, `3436cf8`, `150f213` |
| **2026-11-25: the Desgraciat round on every screen**. Projector: the name, the intro nino, the standing Check, `check-fallen`, DEMPEUS!, the night preview's sad face. Console: the Dempeus tab (count, chips, the fall, the last card's "Comprovar #57" as the default action), the standing claim pad, "no ha sonat" Check rows, Futur's songs to the last card and its curve, the ring with one card standing. Admin: the Desgraciada kind, one per night, one bundle, Line prizes moved over, never lost. Phones: DEMPEUS/ASSEGUT, the fall and its bloop, "Dempeus fins al final!", the name and sad face. Fixtures: `desgraciatIntro`, `desgraciat`, `desgraciatFew`, `desgraciatLast`, `checkStanding`, `checkFallen`, `checkStandingValid`, `celebrationStanding`, `intervalDesgraciat`; player demos `desgraciatFall` (live), `desgraciatSeated`, `desgraciatMine`, `desgraciatOther` | `f91f80d`, `553b304`, `6b14e76`, `a618730`, `3940353`, `7fc4162` |
| **2026-11-25, night (the user's answers D66–D78):** D70, the Desgraciat plays the special cards by default (Sound engine flipped the protocol's default; phones name the card type a round plays; the UI tests follow the default) | `4bf8d55`, `dafdbcd` |
| The card generator's provisional values (D67–D69: "QUINA QUINA! 3", 399 normal and 300 especial, 1.50 € a regular round and 5 €); the JSON is written before the PDF step, so a missing `canvas` module no longer loses it | `828a6bd` |
| Phones: the your-song look (D74: the flash, the gold, the spotlights, option A's particles; gone at the next Spin; demo `yourSong`); ANIMATIONS.md: its spec, the card stack discarded (D75), the Desgraciat's open points closed (D72) | `65a0ac1` |

## In progress

### The player drawers (D73, D84, D87): built (`71caa9c`), then rebuilt to the agreed boards (`3e8f8dd`, D132; see Now)

- **Home** (`AraHome`): always there. The drum, Historial | Cartrons, the cards; the corner buttons sit over a fade at the bottom.
- **Corner buttons** (`CornerButtons`, `CornerIcon`): style B. Paper discs with a gold or ice ring, and sticker icons (option C's gift with the taller lid; an alarm clock).
- **Drawers** (`Drawer.svelte`, which was `Sheet`; `DrawerFrame`; `logic/drawers.ts`):
  - they're native modal `<dialog>`s that stack;
  - Premis grows out of the bottom-left corner and Horari the bottom-right; the rest slide up;
  - drag the handle or title bar down: past 30 % or on a flick it closes, otherwise it springs back;
  - "‹" and the back gesture close the top one, ✕ closes them all;
  - the one underneath steps back (scale 0.94).
- **Ajustos** (it was "Menú"): grip reorder (`moveCard`; drag or ↑/↓), a settings group, and "Esborrar dades" as a link.
- **Horari:** J2. Tapping a round stacks its prizes.
- **The motion spec:** ANIMATIONS.md `corner-press`, `drawer-*`, `card-reorder`.
- **Review links:** `?open=premis|horari|ajustos|pad`.
- **The U30 boards:** in `temp/design-canvas/look` (generators `gen/u30_*.py`; the real-data prizes board `project/Mobil-Premis-Reals.dc.html` holds real sponsor names, temp/ only). They aren't published to the canvas: that needs the user's OK in this session.

## The next queue, in priority order

The user's dates: the playlist Tue 1 Dec; the pool prepared and checked by Thu 3 Dec; the cards made on Fri 4 – Sat 5 Dec (D83); the night Sun 27 Dec 2026. Any other date in older notes was invented, and was dropped on 25 Nov.

1. **From `docs/event.md`** (approved by the user; the Orchestrator's brief of 2026-11-25), in this order:
   - ~~The Check decides~~ and ~~no prices on the projector~~: done (`ff13a81`). Sound engine adds the `failedCheck` reject reason, plus its console string.
   - ~~Fallbacks are requirements~~: done (`45bc5e1`).
     - The laptop's own console needs no pairing token.
     - → or PageDown (a keyboard or a USB presenter clicker) presses the default action, as the Wii's A.
     - The console holds a screen wake lock where allowed.
     - **Safari and iPad gaps:**
       - the console targets the latest iPadOS only (D219; it uses `:has`, `dvh`, `<dialog>`, container queries);
       - no WebHID on any tablet, so the Wii remote pairs only with the laptop's Chrome;
       - Wake Lock needs a secure context, so over the hotspot's http the tablet must be set to Auto-Lock › Never (in Backend's night runbook);
       - Admin's copy to clipboard falls back on http.
   - **Throw breaks ("parón", about 5 min between some rounds):** Admin's Schedule plans them, and Horari and the console's expected end include them. Agree the shape with Sound engine (the schedule maths in `packages/rules`).
   - **Winners:** an optional numbered-slip field in the console's winner form, once Sound engine adds it to the protocol.
   - **Mention every sponsor:** every sponsor in the plan appears somewhere on the projector during the night (before the start, the intros, the Interval's thanks), and the cheat sheet lists every prize with its sponsor.
   - **The Desgraciat's shared win:** when the last cards standing all fall on the same song, they share it. Sound engine designs the claim; agree the console and Check shape.
   - **Wording:** "el tècnic" is the person and "Admin" only the page. The console opens on the tech's phone.
   - "DEMPEUS!" is NOT approved (the user asked what it means). It's in `docs/open-questions.md`; keep the string until they choose.
2. **The card generator.** The user's provisional values are in (`828a6bd`; D67–D69; they may change at print time):
   - it draws from a song pool (`--pool <name>`, the same `data/pools/<name>.json` as the prep and the relay);
   - `--check` validates without writing;
   - the amounts and the seed are in `src/config.ts`;
   - the default pool still gives exactly the committed `cards.json`.

   Prices aren't printed (docs/event.md); the screens read them from card-types.json. The PDF's native `canvas` module is approved and built in the main checkout (U17); a fresh checkout needs `npm install-scripts approve canvas` in `apps/cards` once (the user's call).

   Then: the playlist on Tue 1 Dec, the pool prepared and checked by Thu 3 Dec, and the user makes the cards on 4–5 Dec (D83): generate and proof the PDFs with them, never before the playlist is final. Cards are sold only on the night (D71). The README has the steps.
3. **Small, when next in the player:** the router should also follow `hashchange`. A `#/26/23` link on an already-open page doesn't add the card today. Real QR codes are path links (`/26/23`) and fully load, so only dev and e2e links are affected (Backend, 2026-11-25).
4. When the user picks (U30): the drawers. The theme pass is on hold (U12).
5. When the user says "address the comments": every canvas comment sent to Claude (see the workflow below).

## Waiting on the user

- **U30, the drawers and the corner buttons:** three boards to pick from (see "In progress"). Answered on 25 Nov: D73 (drawers, no fallback), D74 (the your-song look: built), D75 (no card stack), D72 (the Desgraciat's board points: as built), D77 (card text size: as it is).
- **The theme pass (U12):** on hold, "not ready yet".
- **Naming the "Ara" tab** ("I would call this songs"): moot once the tabs go (D73).
- **Canvas comments:** the your-song thread and the menu's drag-handle thread were sent to Claude and are addressed but still open; reply and resolve when the user says "address the comments". About 100 plain comments were addressed (versions 40–46) but remain open, because they weren't sent to Claude.
- **U34** (the pool size) in `docs/open-questions.md`, and U19 (the checks on real phones, the projector and the tablet). Answered on 25 Nov: D81 (one special card plays both the Desgraciat and the Especial: phones and the projector checked, a test pins it), D83 (the card dates), D84 (no fallback versions in code; the operational plan Bs stay), D85 (a new title each edition; the paper colour may stay).

## Agreements with the other sessions

- **Show flow:** screens read it only through `packages/ui/flow.ts` `flowOf()`.
- **Phones:**
  - their year tag is `edition` ('26'), never `gameId` (which changes per run and rehearsal);
  - they wipe cards only when `edition` changes;
  - they never announce a win, and celebrate only a confirmed winner that is one of their own cards.
- **Public feed** (Backend writes `protocol/public.ts`):
  - a seq'd snapshot plus deltas;
  - Heat as samples that never move at a landing;
  - no `roundEndMs`, only `gameEndMs` rounded to 5 minutes;
  - never the Queue, the next song, the possible winners or the standing list.
- **Private console data from the engine:** `state.future` (Futur), `hold.ducked` (Aguanta), and soon `standing`. These never go on the stage or phones.
- **Engine hooks:** ask Sound engine for hooks rather than editing engine files. The stage mounts in `show.html` through `mountStage(el, { bus })`.
- **The plan's path to screens:** a `relay.plan` push. Admin on the laptop saves through the relay's `/api/plan` (plan B).
- **Images:**
  - covers: `/covers/<id>.jxl` + `.jpg`;
  - logos: `/media/<key>.png|.jpg` + `.jxl`;
  - Admin encodes JXL lazily with @jsquash/jxl. Never WebP.
- **The Desgraciat protocol** (with Sound engine, 2026-11-25): `RoundKind 'desgraciat'` (one per plan, an empty `line` bundle; `bingo` is the last-standing prize; resume head `D`), `WinKind 'standing'`, `CheckOutcome 'fallen'`, private `ShowState.standing { count, cardIds | null }` (null above 60), `FutureInfo.lastStandingAt` and `standingCurve`; its default card type is the special one (D70). Phones get nothing new on the feed.
- **Wii status:** `remote.status` goes between paired consoles only (the relay, `35573a0`), never to the show page, the cloud link or phones. The message type lives in `@quina/protocol` (events.ts); `packages/ui/client/remote-status.ts` re-exports it and keeps `RemoteHosts` (`71e618e`).

## How to run, test and demo

From the repo root, once: `npm install`. Then from `apps/show`:
- **Run:** `PORT=5190 npm run dev` (relay plus Vite). If another session's Vite holds port 24678, use `npm run build && npm start` instead. Pages:
  - `/stage/` (projector);
  - `/console/`;
  - `/admin/`;
  - `/26/123` (player, card 123);
  - `/show/` (the engine with the stage mounted).
- **Demo with no show running:** every page takes `?demo=<fixture>`.
  - The shared fixtures are in `packages/ui/fixtures/states.ts`: `before`, `roundStart`, `shuffle`, `play`, `spin`, `hold`, `possibleWinners`, `check`, `checkValid`, `checkFailed`, `checkWrongType`, `celebration`, `celebrationBingo`, `interval`, `after`, `pause`, `suspense`.
  - The player adds its own demos (`apps/player/feed/demo-feed.ts` `PLAYER_DEMOS`): `beforeCards`, `live`, `lineDone`, `nearBingo`, `cardFull`, `special`, `checkInvalid`, `offline`, `reconnect`, `notice`, and more.
  - `?demo=list` logs the names. The stage's `?debug` logs every animation moment. Demo mode never saves or sends anything (commands are logged to `window.__quinaDemoLog`).
- **Test:** `npm run test:ui` (tsc, svelte-check, `node --test "tests/ui/**/*.test.ts"`). `npm test` runs it with the engine tests; run that before pushing.
- **Test the committed state, not the shared tree,** which holds other sessions' uncommitted work. Use a clean worktree:
  - `git worktree add --detach <dir> HEAD`;
  - in `<dir>/node_modules`, symlink each entry of the main `node_modules` one by one, but point `@quina/*` at the worktree's own packages (`../../packages/…`, `../../apps/…`). A plain symlink of the whole `node_modules` resolves `@quina/protocol` to the main checkout's working copy, uncommitted edits included;
  - symlink `apps/show/node_modules`, then run `npm test` in `<dir>/apps/show`;
  - remove the worktree with `git worktree remove --force <dir> # cleanup-guard: <reason>` (a hook refuses it otherwise).
- **End to end:** Backend's headless smoke test is in `tools/e2e/` and reads the `data-testid` hooks. Keep them stable: one element per hook.

## The design canvas

- **URL:** https://claude.ai/code/artifact/c959a819-18bf-486f-9443-2ecf508c1f3f, the same canvas as the user's link https://claude.ai/artifact/Rs66YhT4XyRe8zQ84YUPSv. It has no pages: sections are title notes. **The user reviews and agrees every design there**, never in local HTML or the running app. It's a multi-file artifact: `project/canvas.json` holds the board positions and the notes, and each board is a `project/<Name>.dc.html` file.
- **Generators:** the boards are generated by Python scripts. A durable copy lives in `temp/design-canvas/look/gen/` (gitignored, never commit it: `logos.json` names sponsors). They write into `temp/design-canvas/look/project/`.
  - `common.py` has the shared pieces and the cover blobs.
  - The card icons are in `temp/design-canvas/icons/icons.json`.
  - `preview/serve.mjs` serves the boards locally (`/_blob/<id>` comes from `preview/blobs`).
- **To publish:**
  1. Read the artifact first (`action: read`). It may be newer than the local copy, so fetch changed files with `read_file`.
  2. Publish with `url` set, `root: temp/design-canvas/look`, `file_path: project/canvas.json`, and a `files` map listing only the boards that changed.
- **Comments:**
  - The canvas is unwatched, with auto-replies off.
  - The user marks comments "Send to Claude" while reviewing, and doesn't want to be interrupted.
  - Only when they say "address the comments": read them all, apply everything, then reply on each thread with what changed and resolve it.
  - Plain (not-sent) comments can't be replied to or resolved.

## Known issues and risks

- **Never seen live:** the `next-to-now` morph and the Wii Remote on real hardware.
- **Real devices:** iPhone and Android, the projector at 4:3 and 16:9, and the tablet over the hotspot need the user (see `docs/open-questions.md`).
- **`cards.json` is public** (D78: anything may be public unless there's a reason; the code stays simple).
