# What's left (verified 28 Nov 2026)

The one list of what's missing for the night, after the user's realistic test of 28 Nov. Sessions work from this list, in priority order. It replaces [status.md](status.md)'s "done" claims, which said what was deployed, not what works.

## How it was checked

- **The sessions' own lists** (28 Nov evening): Frontend's packages/ui/HANDOFF.md with packages/ui/audit-28nov/, Sound engine's apps/show/docs/HANDOFF.md, Backend's apps/cloud/docs/HANDOFF.md, each «What's left (28 Nov)».
- **Then checked again by the orchestrator's agents, without seeing those lists:** one frozen build of main 943b651f, each agent on its own relay and port, with the real 2026 plan (12 rounds, 58 sponsors) in a scratch link folder.
  - the projector: every scene on the real `/show/`, at 16:9 and 4:3, against the pre-redraw and the current boards;
  - the console: a whole night clicked as a presenter, on a 1194×834 tablet and a 390 px phone;
  - the phone: a whole night on the production path (relay → link → a local Worker), 390 px;
  - the setup: docs/night-runbook.md followed literally, the night from the doors to the end, the Plan B rows, Admin;
  - the cards: generated in both layouts, QRs decoded and added on a phone;
  - the playlists: fetched from Spotify and compared (D296: unchanged).
- **Evidence** (git-ignored, on the laptop): temp/verify-28nov/ (projector.md, console.md, phone.md, setup.md, cards.md, playlists.md and their screenshots).
- **Sources in the list:** **V** = seen in the orchestrator's run; **F**, **S**, **B** = the Frontend, Sound engine, Backend lists (F's audits also ran the app; S reproduced in the engine harness). Where V contradicts a session, it says so.
- **Nobody could check:** any sound (the runs were silent), the Wii remote, a real tablet on a real hotspot, real iPhones on iOS 18, the venue's 5G, 400 phones at once.

## Priorities against the dates

- **P0, before the cards (4–5 Dec):** what the cards need, and what breaks the night's start or its fairness. Small fixes, and every rehearsal needs them.
- **P1, before the tech rehearsal** (no date yet; D82: "when everything feels ready"): what the user saw go wrong, the agreed designs, the sound by ear, the prep only the user can do.
- **P2, before the night (27 Dec):** polish.

After the tech rehearsal comes the code freeze (timeline.md), so P1 must be done before it.

## 1. The night's start and flow

| # | P | What's wrong | Source | Owner |
|---|---|---|---|---|
| 1.1 | P0 | **The runbook's show page `?autostart=1` lands round 1's first song at the «Start show» click:** no doors, no intro, no public Shuffle; round 1 plays the Queue drawn secretly at boot. The user's "jumped straight into a round". `next` and `newRound` are also accepted before the night. Fix: no autostart on the night; the engine refuses play commands before the night starts; a round's Queue is drawn at its Shuffle (main.ts:1237, show.ts:864-866, scenes.ts:65,73, night-runbook.md:14, chrome-profiles.ts:37) **28 Nov night:** the launch command has no autostart (7dc3ec0a, verify running); the engine side is being built. **Engine built (6f00e935):** play commands refused before the night (the show page's keys, consoles, the Wii); the unlock sends nothing and, with the night's Chrome flag, the page unlocks by itself and «Start show» never shows; the Queue drawn at the Shuffle. | V (all), F, S, B | Sound engine; Backend for the runbook and the command |
| 1.2 | P0 | **The engine counts 5 rounds; the plan has 12** (config.ts:194): the console's «Quina 6 de 5» (no total at all, D305), «Era l'última quina» from round 5, a dead «Quines en total» stepper; after the last round the projector says «SEGÜENT: QUINA 13 DE 12» and offers round 13 **Built (1db48b1b):** the rounds are the plan's; after the last round only the end; the stepper gone. Where «Acabar la nit» goes: U246. | V, F, S | Sound engine; Frontend's panels |
| 1.3 | P0 | **Starting the night is hidden in the menu** (☰ → «Començar la nit»); the doors' big button is «Llançament», the throw song. The user couldn't find it **Built (409e8c38, D304):** the doors' big button is «Començar la nit»; the Wii's A does nothing there; the menu item gone; «Llançament» at the doors is the slim top line, as in a break. | V, F, B | Frontend (D304: the doors' big button, a tap only) |
| 1.4 | P1 | **The doors are silent:** no doors music set; `before`, a resumed Game and a reloaded show page are silent until Next. Against "the music never stops" (show-and-music.md) | V, S | Sound engine; the music, U97 |
| 1.5 | P1 | **The night's opening isn't modelled:** the doors and card selling, a welcome moment (today «Començar la nit» *is* round 1's intro, so a welcome runs over its music), the intro music's span (U99), the presenters' entrance audio, D291's Enrere on the first song | S, the user | Orchestrator with the user, then Sound engine and Frontend |
| 1.6 | P0 | **A show-page reload lands a song by itself** at the Start click; reloaded during a Check, the Check restarts at 0 reveals **Built (5ac741bf):** a reload lands nothing; a Check resumes at its reveals (`claim.revealed`). **29 Nov:** the night verify found a valid card checked across a reload ending as a failed Check (the restore filtered Claims by time): fixed, a resumed Check's Claims come from the journal's order; a late Claim's Check returns to its Celebration across a reload too; the sold cards belong to the Game (D341). | V | Sound engine |
| 1.7 | P1 | **A stale second show page** gets every command, the console flips to its old Game, and the preflight passes it **Relay built (124b5956):** each show page's state kept by its socket; closing the stale page gives the consoles the real one's at once. | V, B, S | Sound engine (one show page); Backend (preflight) |

## 2. The console

| # | P | What's wrong | Source | Owner |
|---|---|---|---|---|
| 2.1 | P0 | **The claim pad hides Parlem, Aguanta and Següent, and songs keep landing while numbers are typed** (fairness; game-rules: the presenters stop new songs on a claim) **28 Nov night:** the agreed pad board covers the cluster; asked the user (U245). **29 Nov evening (§14, D391):** no song lands while the pad is open (it holds the round in Aguanta). | V, F | Frontend |
| 2.2 | P0 | **False winners after a discarded Bingo:** the button read «CELEBREM! el #76 i el #261 han guanyat», #76 being the Line's winner; the projector showed an empty screen (logic/check.ts:230-232) **Built (1b5b803a):** the console named every valid Claim once no Check was on screen; the projector kept a faded card on an empty Check scene (now the round shows while an earlier pass waits for «Celebrem!»). The engine was right. Verify pending. | V (new) | Frontend |
| 2.3 | P0 | **Parlem shows as on (striped) at every intro, Interval and Celebration**, and a tap there ends a Line's Celebration straight into the next song (D117: Parlem only ducks) **Built (00d3fe00):** Parlem shows on only when on; in a Celebration it only ducks; Aguanta disabled there. | V, F, S | Frontend and Sound engine |
| 2.4 | P0 | **Engine presenter actions reproduced wrong by Sound engine:** Back after a Check's cue leaves the round stuck; Pausa from Aguanta blocks Next; the two-level lock refuses every other console's hold; `newRound` kills the intro track; Aguanta in a Spin's last 0.15 s becomes Parlem; Parlem off over Hold music lands a song; `newRound` mid-play throws the round away. V found the plain cases of Parlem, Pausa and Aguanta right **Built (a3edb1c1):** Enrere after a cue refused, Pausa from Aguanta, the lock per button; Aguanta in a Spin's last 0.15 s was already right. Parlem off over Hold music stays «Reprèn» (with f5's Hold-music questions); newRound's two bugs are in the night-start work. | S | Sound engine |
| 2.5 | P1 | «Següent» names the pre-drawn Queue's song at the doors, intros and breaks, then another after the Shuffle **Built (51df6301):** no next song named before the Shuffle. | V, F | Sound engine (1.1) and Frontend |
| 2.6 | P1 | A console that joins late or reloads has no song history («Aquesta consola no ha vist…») | V (new) | Frontend, Sound engine |
| 2.7 | P1 | «Ara sona» wrong (D196): «No sona cap cançó» under the Celebration's and victory music, two cards stacked in Pausa, none at the intro; the doors show Enrere and Comprovar greyed (D195) **29 Nov evening (§14):** a Celebration's «Ara sona» names its music. | V, F | Frontend |
| 2.8 | P1 | Auto-advance stops at every final Phase while «Auto» stays green **The cause removed (c63dcb76):** the 20-song guess that sent every round to its final Phase is gone (D335). **29 Nov evening (D387):** the final Phase no longer turns auto-advance off at all. | F | Sound engine, Frontend |
| 2.9 | P1 | Sizes: at 1194×834 the doors, Celebration and Pausa pages overflow (header and cluster scroll away); on a 390 px phone the cluster takes a third of the screen and the Check's buttons fall off it | V, F | Frontend |
| 2.10 | P1 | Not built: the remote's drawing (Comandament, D93), the voices and drum roll (Veus-Redoble, D198), Horari in the menu, D291 | V, F | Frontend, Sound engine |
| 2.11 | P2 | The menu's «Xuleta del pla B» can't close; generic «ara no es pot fer»; the header keeps the finished round; tablet-portrait header clipping; «Llançament» after every round; Pace messages before the night **29 Nov (25703741):** «Llançament» slim on the phone's doors; the schedule chip and the menu agree; Futur says it fills after the Barreja; the test tools' text. Ritme and Auto at the doors stay (the agreed Consola-Portes ② draws them). The end-of-night header: U247. | V, F | Frontend |
| 2.12 | P1 | **The Heat meter (the thermometer) didn't work** in the user's realistic test: to reproduce first **Cause found (28 Nov):** no sold cards were entered, which the runbook never said (now it does); without them the Phase is a 20-song guess from the night's start that never resets, which also explains 2.8. U244 asks what the Phase does without cards; the console's warning is on the boards page. **Built (c63dcb76, D335):** no guess without cards; the switched-off meter; the banner as one button to «Cartrons venuts». | the user | Frontend, Sound engine |

## 3. The projector

| # | P | What's wrong | Source | Owner |
|---|---|---|---|---|
| 3.1 | P0 | **The public Shuffle shows all 135 covers of the repertoire, not the round's 70:** half the covers flying into the drum can never come up (fairness: event.md › Fairness) **Built (3cc36d66):** the Shuffle shows the round's pool (70). | V, F | Sound engine and Frontend |
| 3.2 | P1 | **In play, and the Desgraciat's play: not the agreed look (D294, `Abans-28nov-Projector-Joc`).** Live: three huge flat covers, a thin window, a small «QUINA 1» over the left cover, a plain title and lilac artist, the current song plus two earlier. Agreed: about 9 covers on a curved drum with a floor shadow, a thick glowing gold window and ink pointer, the gold «QUINA N» plate, an ink-stroked title with a gold artist, the oval-lamp garland, the starfield, the three earlier songs **Being built (28 Nov night).** The Celebrations show this drum dimmed behind them (D330), so they show the live drum until it lands. **Built (a9ea68b3):** the agreed drum (about 9 covers on the curve, the gold window, the ink pointer, the floor shadow), the gold «QUINA N» plate, the ink-stroked title and gold artist, the three earlier songs, the starfield on every scene; no titles on the drum's covers; the Celebrations show it dimmed. Long titles: D344. Verify pending. | V, F | Frontend |
| 3.3 | P1 | **The other scenes: built to the board the user picks** (before the night D297, the Check D303, the Line D302, the finale D301, the Break D308, «QUINA POTRA!» D310; every sponsor a sticker, D309), with the agreed look's starfield and ink-stroked titles **28 Nov night:** built the Line's and the Quina's Celebration to the approved board (D330: centred, the light from behind the title), the Desgraciat's end as a Quina's (D331, no «QUINA POTRA!» on the projector) and the failed Check's nino (D332) (b2b5189f); the drum behind them is still the live one until 3.2. The Break (D333) and the phones' ribbon (D334) are with the user for a second look. | V, F | Frontend, after the answers |
| 3.4 | P1 | Wrong whatever the board: the Check's «CARTRÓ #N» grey from the first reveal (orange until a fail on both boards); the type badge's ✓ an empty disc from the second Check; the failed ✗ half size and low; «Cartró correcte!» never shown for the last card (the engine goes straight to the Celebration); a round total «de 12» shown (D305: none on any screen); the intro's drum shows the last round's song; an empty lower half between the Shuffle and the first Spin; a «?» and a blank cover in the grid; no rough countdown before the night **Built:** «Cartró correcte!» for the last card, 2 s before the Celebration (4c0de6a9; `FLOW.check.passPlaqueSec`, to set by eye); no round total (6f0b31f9). **The intro's drum (a9ea68b3):** covered (starry sky) until the Shuffle's covers are in. **29 Nov evening (D394):** the fanfare and impact sound on «Celebrem!», before the plaque. **0.1.5 (b2755c18):** the type badge keeps its ✓ on every Check. | V, F | Frontend; Sound engine for «Cartró correcte!» |
| 3.6 | P1 | **No prizes on the projector for now (D311):** take them out of a round's intro (the Especial's and the Desgraciat's too), the Quina's Celebration and «QUINA POTRA!»; D311 lists every place, as the starting point for later **Built (56d45198):** every prize off the projector; the places are listed in D311. Seen at 16:9 and 4:3 by the build agent; verify pending. | the user | Frontend |
| 3.7 | P1 | The projector's "playing" mark per reveal still lasts 2.5 s, while the revealed song now plays on (D314) **0.1.5 (D396):** the next press ends it at once, so quick presses no longer queue the marks. | f5 | Frontend |
| 3.5 | P2 | At 16:9 the sponsor strips and end credits stay in a centred 4:3 box; the end roll has small logos, text-only sponsors and 10–15 s of empty screen between loops (Projector-Final draws a big static grid); 9 finalists' plates touch; the Shuffle's and the finale's sound cues aren't played **29 Nov evening (D393):** every scene fills the screen; the sponsor strips and the credits span it, with no fade at its edges. | V, F | Frontend, Sound engine |
| — | — | Not a go to build: the sponsor sticker collage (D287), fireworks C (D285) | F | — |

## 4. The phone

What works, seen live on the production path: the QR link, the pad, the scan, the empty state (D290), blurred Spins, the your-song gold, marking, your own Celebrations, the Desgraciat's falls, Pausa, Premis (D244), reloads with no welcome flash, «Sons» across a reload, and privacy across 286 feed messages.

| # | P | What's wrong | Source | Owner |
|---|---|---|---|---|
| 4.1 | P1 | **During an intro and the Descans the phone shows the last round's cards as playing and the coming round's as «No juguen…»:** the moment people turn their paper cards over (D102) | V, F | Frontend |
| 4.2 | P1 | **A feed that goes quiet without closing (a half-open 5G socket) leaves the phone frozen on «Connectat»:** no heartbeat from the cloud. **Built 24 Dec** (packages/protocol/line-watch.ts; the consoles too): the phone asks after 30–40 s of silence, and reconnects 8 s later without an answer | V, F | Backend and Frontend |
| 4.3 | P1 | **No Celebration screen on the phones (D315):** the Check ribbon shows the result («Comprovant #332»; red «… incorrecta!» until the next Spin; green «Línia correcta!» until the next Spin; green «Quina correcta!» until the Break); today's Celebration screens and their prize panel go **Built (the ribbon, D315, D316, D334, D340):** no Celebration screen on any phone; one plain ribbon with the result and the card number; the face aligned with the boxes, the tails ending at the screen's edge; «Quina potra!» gone from the phones. Defaults: a failed Desgraciat claim reads «Quina incorrecta!»; drawers stay open; a ribbon goes when the screen changes. | the user | Frontend |
| 4.5 | P1 | Horari: «Quina 1 · ARA» at the show page's boot, before the night; the plan's times kept while «Fi» uses the engine's end (so «Fi» comes before the Especial); «Primer descans» (D192); «ARA» on the Especial after the end | V, F | Frontend |
| 4.6 | P1 | Before the night the home shows no rounds and no card types; round 1's prizes only in Premis. The agreed countdown ring and the card-types panel went in the redraw, with no decision | V, F | Frontend |
| 4.7 | P1 | The pad's leave question says «Continuar / Descartar», rejected in D188 («Descarta els canvis / Segueix editant») | V, F | Frontend |
| 4.8 | P1 | The «Toca per veure'l!» hint never shows at 390×844 with 4 cards; it flips place 549 times a second (battery) | V | Frontend |
| 4.9 | P1 | The iPhone install steps describe iOS 26 Safari, not the Safari 18 floor (D293) (read, not seen on a device) | V | Frontend |
| 4.10 | P1 | The relay's own feed has no plan: laptop-only rehearsals show «0 premis»; phones have no LAN fallback | F, B | Backend |
| 4.12 | P1 | **The phone during a Break isn't designed** (the user, 28 Nov); a hand-drawn board existed before the redraw (Abans-28nov-Mobil-MitjaPart, a countdown ring) and the build shows text. Boards side by side, with D315's ribbon states | the user | Frontend |
| 4.13 | P1 | Every sponsor as a sticker on the phones too (D309): the Premis drawer, the end of the night. **Built** by the logos session (D343) and sized right after the 0.6 upload (28165cbd: round stickers about 67 px, name plates 0.85× a round sticker; seen on the live plan in headless Chrome, not yet on an iPhone) | the user | Frontend, with the logos session |
| 4.11 | P2 | The Check ribbon truncates at 390 and 320 px; the end pill wraps; «Encara no ha sonat cap cançó» twice; at 320×640 the last tiles sit behind the corner buttons; a one-card phone never gets «LÍNIA!»/«QUINA!» (D289); the last-year drawer is a dead end; the floating «+ Cartró» covers the tab switch; the link opens scrolled; agreed phone designs dropped in the redraw (the Shuffle's «Ara comença la», «El teu premi d'aquesta nit», the three-level QR stack) | V, F | Frontend |

## 5. Transitions and music (the user's ears; no agent can check these)

**Waiting (D298):** "i will take care of transitions latter, when the app works better". Nothing in this section starts until the night's start, the console and the projector work; then the listening reel and the user's session.

| # | P | What's wrong | Source | Owner |
|---|---|---|---|---|
| 5.1 | P1 | **Nothing has been tuned by ear on the 2026 songs** (U13 never happened on this sound). First a listening reel (the night's transitions rendered and labelled by recipe and Phase), then the user's listening session, then the tuning | S | Sound engine, then the user |
| 5.2 | P1 | Every late or final Suspense release plays the orchestra hit, with no cooldown, and a cymbal swell, bypassing the Phase's gating; the release waits up to about 5 bars (10–14 s) | S | Sound engine |
| 5.3 | P1 | Every effect except the boom, orchestra hit, horn and comedy sounds is a synth (risers, rolls, impacts, claps): a likely cause of a cheap sound | S | Sound engine |
| 5.4 | P1 | Signatures: 111 of 135 files empty, so 0.8% of transitions against about 5%; re-cut with `--force`, then the user vets them | S | Sound engine, the user |
| 5.5 | P1 | ~~Hold music has 3 tracks, so a long Parlem plays a chiptune placeholder; Back plays the error music~~ **Built 6b0e62d5 (D366, D367, quina-musical-f5):** no chiptune; the fail songs only after a failed Check; Pausa comes on by itself only after a show page restarted mid-round or mid-Check (and `resumeRound`), or when Back restores a landing built out of Pausa; Back puts back what played (`restoreMusic`); Parlem with nothing playing turns only Parlem on; a song with fewer than 5 downbeats loops to its hook's pickup; the safety net (`setGame {safetyNet}`, default on; the consoles' «La música s'ha aturat» / «No s'ha pogut carregar la cançó: «…»»; the menu's «Xarxa de seguretat: torna a posar música si s'atura»); the doors play the break playlist from the unlock. Not seen live: Back's Celebration and Suspense cases, the console's alert and switch on screen. Left: one victory track (U20); after a restart the pause playlist is silent about 1.5 s while its first track loads, and at the doors about 2.6 s after the unlock; `CELEBRATION_MUSIC` still lists 'holdMusic' (remove once no journal carries it) | S | Sound engine, the user |
| 5.6 | P1 | All 23 voices are placeholders; the welcome's `start` cue never plays | S | Sound engine, the user |
| 5.7 | P1 | Phrase landings count bars from provisional hooks; FADE (the plain fade the user rejected) is still the last fallback; "call and response" is only a weighting; one hook per song | S | Sound engine |
| 5.8 | P1 | The Blend renders live, one pair at a time; never checked on the show laptop under load; the relay crashes if tools/prep/.venv is missing **0.1.5 (c61343d1):** a Python that can't start no longer crashes the relay; that Blend goes without the render. | S, F | Sound engine |

**Built since (28 Nov, quina-musical-f5):** no silence in a Check, Aguanta always loops, songs hand over before their silent tails (D314). Not heard by ear yet. The ✗ case: the song plays on "broken" until the cue (D319), being built by f5; Parlem's ducked song loops, no Hold music (D318).

## 6. Setup, startup and Plan B

| # | P | What's wrong | Source | Owner |
|---|---|---|---|---|
| 6.1 | P0 | **The preflight, `setup:laptop`, the README's relay command and `media pull` default to last year's repertoire:** following the runbook, the preflight FAILs and says to restart on last year's songs; a spare laptop pulls the wrong media **Built (d43c4177, in 7dc3ec0a):** `NIGHT_REPERTOIRE` in apps/show/relay/repertoire.ts is the one place; `default` only when named. Verify running. | V, F, B | Backend |
| 6.2 | P0 | **The runbook:** never says how to start the night or when to enter the sold cards; its "press Next" after a relaunch is wrong (the click lands a song); its "laptop lost its Game" row is a dead end (autostart disables «Recuperar al portàtil», and the resume is refused until the sold cards are entered again, with a half-English message); Admin wants only the code, not "the code and the song" **Rewritten (7dc3ec0a):** the start commands, «During the night» (starting the night, the sold cards before each Barreja), the restart rows. Verify running. | V | Backend; Frontend for Admin's message |
| 6.3 | P0 | The preflight says "no Game on this laptop yet" with round 1 playing, and passes a stale second show page **Built (26a2e2df):** the Game line reads the show page's Game; «Show page» FAILs with two. Verify running. | V, B | Backend |
| 6.4 | P1 | **A cold start is 4 terminals, about 10 commands, about 770 characters typed on the laptop and 53 on the tablet, about 11 clicks,** and a «START SHOW» click on the projector's own screen that no console can do. D282 (a Mac app, one start button) is on hold until the user resumes it | V, F, B | Backend, Frontend (D282) |
| 6.4b | P0 | **The projector's «Start show» click** (D299): nothing on the projector starts the event; the click goes unless the audio can't start without it | V, the user | The user's setup session |
| 6.4c | P1 | **The projector screen from a website** (D300), for a second projector on another computer and network | the user | The user's setup session |
| 6.5 | P1 | Port 5174 is hard-coded in about 15 places; the first tablet pairing is always typed (the console's QR shows only on a console already on a LAN address) | V, B | Backend, Frontend |
| 6.6 | P1 | Never done for real: a spare-laptop takeover, the laptop-only rehearsal, Admin's manual resume by a person, `setup:laptop` end to end since D248 | B | Backend, with the user at a rehearsal |

## 7. Admin and the cheat sheet

| # | P | What's wrong | Source | Owner |
|---|---|---|---|---|
| 7.1 | P0 | **Opening Admin can overwrite the cloud's plan with a blank one** when neither the plan nor the socket push arrive within 0.6 s; no save history (F reproduced it; V, with only the plan request delayed, lost nothing) **Built (068e0ceb, 52341dd7):** Admin loads before it edits or saves; saves carry `x-quina-plan-base`, a stale one gets 409; the cloud keeps the last 20 replaced plans (`npm run edition -- history`). Not deployed yet; verify and e2e running. Open: a laptop with no cloud copy can still push a newer local plan through `link.plan` (7.3). | F | Frontend |
| 7.2 | P1 | The cheat sheet lacks the presenters' running order, the Desgraciat's and the special round's rules and the "+6 dB" note; it lists the debug keys D and H, calls Space «Espera», and its keys disagree with the console's; a presenter couldn't run the night from it | V, F | Frontend |
| 7.3 | P1 | Preparació at this plan's size is about 58,000 px tall; three places edit the plan with no merge (the git file, the cloud's Admin, the laptop's Admin) | F | Frontend, Backend |
| 7.4 | P1 | The cloud's plan holds the example prizes, not the organizers' (U18); two sponsors have no logo (U16); no organizer has used Admin's login yet | B | The user, the organizers |
| 7.5 | P2 | Admin's message limit is 140 characters, the README and the cloud say 200; «Desat» before anything was saved **Built (801839e5)** with the verify's Admin follow-ups (390 px overflow, Catalan load errors, «Connectant amb el núvol», «(sense desar)», 200 characters). Left: the plan check's English errors («plan.title: must not be empty»). | V | Frontend |

## 8. The cards (4–5 Dec)

The generator works today: the final cards in both layouts from repertoire 2026, every decoded QR adds the right card with its printed songs, no repeated card or line, 50 card tests pass.

| # | P | What's left | Source | Owner |
|---|---|---|---|---|
| 8.1 | P0 | D295's A4 card (`3x1-h-bw`) as the generator's default; the A3 layout kept for the test sheets **Done, verified (d97d1f3e):** the A4 card is the default; `--layout a3-6` keeps the A3 card. | the user | Frontend |
| 8.2 | P0 | data/repertoires/2026.json's `cardsJson` points at the «TEMPORARY not for print» folder and calls pool 2 provisional; apps/cards' README says to commit dist/ (last year's) and counts 136 songs; the card-mockup README and handoff are stale **Done (d97d1f3e):** apps/cards' README with the 4–5 Dec checklist, the repertoire's description, the card-mockup notes; `cardsJson` switches on 4–5 Dec; the generator now needs `--repertoire` (1156ba15). | V | Sound engine (the repertoire), Frontend (apps/cards) |
| 8.3 | P0 | The four quality flags: #90, #117 (low bitrate), #18, #83 (remix titles). The user is listening (U238, (b), 28 Nov). A swap needs a download, prep, an R2 push and new cards before printing | V, S | The user |
| 8.4 | P0 | The A3 test sheets repeat the last numbers of each run; those A4 cards stay off sale with the user (D306) **Done, verified (d97d1f3e, D327):** `--test-sheets`, normal #394–399 and special #694–699. | the user | Frontend (generate both), the user |
| 8.5 | P0 | The proof sheet (D267), before 4 Dec: #100's nearly white cover, a QR scanned from paper, the duplex alignment on the shop's machine **Proof made (1156ba15):** temp/cards-proof-2026/proof-{normal,especial}-{a4,a3}.pdf, one job per paper; the user prints it at the shop. The faint stamp sits 4.2 mm from the right cut edge (last year's place). | V | The user, Frontend |
| 8.6 | P2 | The QR could be a size bigger at the same 16 mm (upper-case URL, version 2), once checked on real phones; a few artists keep Spotify's capitals | V | Frontend |

## 9. Songs and prep, before the tech rehearsal

| # | P | What's left | Source | Owner |
|---|---|---|---|---|
| 9.1 | P1 | **0 approved hooks** (U14): about 4.5 h of the user's time, less with U56's quick review; then stems re-cut where a hook moves, and an R2 push | S | The user, Sound engine, Backend |
| 9.2 | P1 | Real voices and real Hold and victory tracks (U20); the Pausa, break and Hold music into the repertoire (D268's part C, designed with Backend) | S | Sound engine, Backend, the user |

## 10. The cloud and the night's scale

| # | P | What's left | Source | Owner |
|---|---|---|---|---|
| 10.1 | P1 | **Done 17 Dec, on a deployed copy:** 400 phones all ended with the right songs; opening the page passed in two runs of three, and phones lost their connection at random when the game was quiet and made it again (apps/cloud/reports/loadtest-2026-12-17-deployed.md; whether to look into those drops is open). Before: never load-tested against the deployed Worker. The only test (24 Nov) was 400 phones on `wrangler dev`, 3 rounds, before the 12-round plan, the logos (about 22,000 Worker requests for 400 phones), the beat and the drum seeds | B | Backend |
| 10.2 | P1 | «Daily usage» counts only the GameRoom's requests, not the Worker's | B | Backend |
| 10.3 | P1 | Real devices (U19): the iOS 18 fixes only seen on a simulator; the tablet never on a real hotspot; the cloud console never with a login on the night's network | B, F | The user, with Backend |
| 10.4 | P2 | R2's payment method (U64); the QR domain's Access destinations | B | The user, Backend |

## 11. Tests, and how "done" is decided from now on

- **Why everything was green:** the 1042 UI tests never mount a component or open a browser. The e2e plays last year's 77 songs over 2 rounds, sends the commands itself instead of tapping the console, runs with the audio off, compares no screenshot, and never runs the runbook. Green meant "the plumbing agrees".
- **Needed (P1):** an end-to-end night on the 2026 repertoire and the 12-round plan, started with the runbook's commands and driven by tapping the console (Backend); screenshots of every projector scene and console page compared with the agreed boards, at 4:3 and 16:9 (Frontend); a phone following it on the production path.
- **Done means seen:** a session reports an item done with screenshots of the running app, never a generated board. The orchestrator's agent then checks the pushed build against the agreed board or requirement, as on 28 Nov. Only then does status.md say done. Agreed boards are never regenerated "as built"; as-built snapshots go beside them.

## 12. Later, by the user's choice

- **The transitions** (D298): after the night's start, the console and the projector work.
- **How to show prizes** (D311): on the projector and wherever else it makes sense; D311 lists where they were. The orchestrator suggests before the tech rehearsal, since a round's intro is where the room learns what it plays for.

## 13. The engine in the Mac app (D348, 29 Nov)

The user decided to move the engine and its audio out of the Chrome show page into the Mac app's Node process; every projector becomes a display page (D348), each with its own delay set in the app (D349); the app lives in the menu bar (D350) and its screens are designed first (D351).
- **Done:** the one-day check (docs/research/reports/node-engine.md): the graph plays the same in Node, with two must-fixes (the master limiter, the echo's feedback); the drum lands on a display page within a frame; the output device unknowns (no getOutputTimestamp, a per-device latency constant). The mockups are drawn (D369, https://claude.ai/code/artifact/b28f8858-a230-42e6-8ac5-78194b50258c).
- **f5's D366/D367 landed (6b0e62d5):** the engine is free for the port (after D368's engine part).
- **Built:** M3a, the Blend's stretch in WebAssembly (a143aa37: the stretch.py maths in TypeScript, `BlendStore` takes a `BlendRenderer`; the Chrome page keeps the relay's until M4a; new dependency @echogarden/rubberband-wasm, GPL-2.0-only, so `npm install` after pulling).
- **Built:** M1, the Mac app's socket contract and supervisor core (e89e178e; apps/mac, packages/protocol/app.ts; D372's defaults); M4a, the engine's core split (a1876b79, 6d965ccd, 951e3ac2: runtime/ with `createEngine`, hosts/browser.ts is today's Chrome page, packages/rules/drum-motion.ts, the `drum` snapshot event, LAN-only until M6). The drum's DOM stays in wheel/drum.ts until M5 moves it to apps/stage.
- **Built:** M2, the Swift app and `npm run mac` (ae8d18dd, 7aa58885, ec32705e, 42dbf58c): the six panes, alerts, sheets, Settings, the template menu-bar icon, reattach and respawn, notifications, media keys claimed while running, the bundled Node v26.13.1; seen against every mockup offscreen (not yet on screen: Screen Recording is refused to agents). Open for M8: WebWindows, the login item (D374), the show surviving a supervisor crash (D374); for M7: the media-key resolver, the Input Monitoring alert; the preflight's details still in English and «Música del descans» missing from Comprovacions.
- **Built:** M5, the display-only projector page (b5c3a562…7f80a9e7): `/projector/?screen=N` draws the drum only from `drum` snapshots, a ping/pong clock, each screen's delay from the next motion, «Identifica», the calibration flash, `projectorState`/`projectorEvent` (a projector page hears only what it draws; private fields blanked); the drum's DOM moved to apps/stage; the supervisor sends the screens. Pixel-identical to today's /show/ page but for the garland, confetti and the sponsor strip; two screens 0 and 120 ms apart landed 118–128 ms apart. Open: the engine's `calibrate.tick` sender and the app's «Identifica»/«Calibra» with D355's rule (M4b/M8); the drum's 3D look in WKWebView (Playwright's WebKit draws no perspective: M8's check); today's /show/ page lacks base.css, so it shows «PM» where the projector page rightly shows «pm» (D114).
- **Built:** M4b, the engine in Node (6d6af9c0…facf4dd0): `node apps/show/night/main.ts` (`npm run night`) runs the relay (`startRelay`) and the engine in one process with node-web-audio-api; the must-fixes (songs read by window, the −1 dBFS ceiling after the limiter in both hosts, the 8 ms look-ahead, exact echo repeats, the clock without getOutputTimestamp, device loss to sink none and back, memory in health); `npm run test:node-audio` (108); the e2e with `QUINA_E2E_ENGINE=node`. 16 landings within ±0.07 ms in a short night. Open: the 3-hour soak (underruns: 1 in about 2 min on the real output, muted, with the Mac loaded by other agents; many on sink none), the real output latency (no acoustic loopback), a real device unplugged; the new dependency node-web-audio-api 2.3.0 (`npm install` after pulling).
- **Built:** M6, the online projector (b5aec21a, 6f1114c0, 0a255e6c, f73cfcac; D376): `/projector/` and `/ws/projector` on the cloud, public, `projectorMessage`/`projectorPlan` on the relay and the cloud, the link forwarding the drum, screens, identify and calibration. Open: real internet latency off this Mac; the relay crashes on a Blend when tools/prep/.venv is missing (the Chrome path's stretch.py spawn, gone at the switch); the online page's covers are the phones' 256 px.
- **Built:** M8b, the app's WebKit windows (d6f945a5, 54028714, db1e64f7): a borderless window per projector screen on its display (never on the laptop's own), the Console window («Sense tauleta»), reload after a web-process crash, the login item in the person's build only, Comandament without «Connectar», the Input Monitoring alert's Swift side. D377: timing passed; the drum's 3D look needs the user's one look; the doors' QR card is 62 px taller in WebKit (to fix in apps/stage).
- **Built:** M8a, the app runs the real show (29389083…c20c4a75; D378): the show process on its own socket, reattach both ways, E1/E2/E7/E8, «Sortida», the meter, Pantalles with identify, calibrate clicks and presets, Continua / Partida nova, testReset, «Prepara aquest portàtil» running its steps, the preflight in Catalan with the pause and break playlists, the link following a new Game. The runbook draft is in temp/mac-app/runbook-draft.md (replaces docs/night-runbook.md once the from-scratch test passes).
- **Built:** M7, the Wii remote and the media keys in the supervisor (29bc6849…431cde1b): node-hid 3.4.0, the console's WiiSession shared, ⏭ the default action, ⏯ the − / + tap, the Input Monitoring alert; tested with a fake remote only (the real one arrives 22 Dec). Any console in Chrome with WebHID can host the remote too (D380).
- **The first verify (M9, 29 Nov morning)** ran the user's test from scratch on the built app: not ready. A blocker (a fresh clone can't start the supervisor before its packages are installed); «Seguides» stalls with Parlem off; online projectors shown as not connected; phones keep the last Check's result; the console's Núvol and Mòbils chips grey; minors. Report: the orchestrator's scratchpad m9/report.md. Fixes in two batches (night flow; supervisor and cloud), then a re-verify, then the 3-hour soak.
- **Fixed after the first verify (29 Nov, late morning), deployed 9d150023 from 38f71b3f:** the covers no longer fade at a Spin's start (df7f0729); batch A (038473cc…2d423132): «Seguides», D383 both parts, the phones' ribbon shows the winner, «Comprovar» goes with the round, the remote dialog (D380), Europe/Madrid times, the console's Núvol and Mòbils chips (`link.cloud`); batch B (4c60f3c6…38f71b3f): online projectors counted as connected (`cloud.screens`), the supervisor's unknown command, «En marxa fa» kept after a respawn, `npm run mac` runs npm ci on a fresh clone. Seen on screen only by the build agents; the re-verify with the 3-hour soak is running (…/scratchpad/briefs/m9b-reverify-soak.md).
- **Built:** R1, one data root (d2fade76): `QUINA_ROOT` names the folder holding data/ (media, out, cache, link, overrides, the laptop's presets); the code, the manifests and the songs lists stay with the code; unset it is the repo. The self-contained app (R2) reads its media from the media pull only (fx and overrides too: one source, nothing extra in the bundle).
- **Built:** R2, the self-contained app (bc8d3a4e, 8ebec334, bd8340d3): Contents/MacOS/node and Contents/Resources/app (a slice of the checkout), the data root in the app's home, «Prepara» without the packages, pages and engine steps, `smoke.ts`; seen from a copy outside any checkout (a trace: nothing read from a checkout). Next: R4 (the signed, notarized .dmg from GitHub Actions), R6 (Admin's download), R3 (the cloud key by sign-in; the user's OK for the Worker secrets), R5 (Sparkle), R7 (the icon, the user's pick).
- **The re-verify with the 3-hour soak (M9b, 29 Nov afternoon, the R2 app from a fresh clone, bd8340d3):** all 12 fixed items passed; 172 + 170 landings on the local and online projectors, all on their card, mean 8.8 / 8.5 ms, max 16.6 ms; no crash; 38 underruns, fixed after it (acb768f2: 1024-frame output, decodes 1 s after the landing, the Memòria check; 0 underruns in 10 min under an 11 GB memory hog, 141 before). Report: the orchestrator's scratchpad m9b/. Not seen: sound by ear, a real second display, the app's own projector window, a real tablet, iPhones, the real remote.
- **Built and deployed:** R3, the cloud key by one organizers' sign-in (4799a1c9, 9fb2fabb; deployed with the Worker secrets, e2d0f268): «Vincula amb el núvol», the Keychain, «Desvincula aquest portàtil…»; seen in a verify build with a scratch key (S1 → linked → S2 → unlink). Not seen: the real Google sign-in in the app (the user's first «Vincula amb el núvol»). The phone app's new icon (D386) is live.
- **Built:** R4 (the release workflow, hardened-runtime signing, the dmg; aae4af99), R6 (Admin › Eines «Descarrega l'app per a Mac», pushed, deployed after the first release), R7 (the icon, D386), R5 (Sparkle 2.10.1, gated on the show stopped; d21fc639; 0.1.0 → 0.1.1 seen on a local feed). Seen ad hoc on this Mac; the Developer ID signing, notarization and Gatekeeper run first on the `mac-v0.1.0` tag. Before it: the real Sparkle key pair and its secret (the committed public key is a throwaway test key), with the user's OK. CI is green again for the first time since 27 Nov once 7153c357's run passes (the drum solver's golden hashes are darwin-arm64's; Linux skips them).
- **Released (29 Nov):** Quina Musical 0.1.1 for Mac, signed with the Developer ID and notarized, at https://quina.barrakudesbegur.org/mac/QuinaMusical.dmg (Admin › Eines). Gatekeeper accepts the downloaded dmg and app. The user's from-scratch test is next: download, drag to Aplicacions, open, «Prepara aquest portàtil» (the 7 GB download), «Vincula amb el núvol» (the first real Google sign-in in the app), a night. Not yet seen: a real update from 0.1.1 to a later version through the cloud's redirect.
- **Ready (D370)** only when a verify agent has run the user's test from scratch on the built app, screen by screen against the boards and the requirements.
- **Now (D370, the user: the new Mac app ready for a test from scratch), one at a time on the engine, by the orchestrator's agents** (was: after the cards): (a) the engine's core in Node behind the same interface, with a Node harness for its tests and the e2e; (b) the display-only projector page with per-screen delays; (c) the Mac app shell (its form proposed per D350, its screens from D351's mockups); (d) the switch: the full e2e and a rehearsal, then the Chrome engine page removed (D84).
- **After the move:** the drum's spinning ticks on the beat's subdivisions (D352), as one self-contained commit the user can revert after hearing it.
- Items above that assume the engine in the show page (1.7's single show page, 6.4's cold start, D299/D313's unlock) are settled by the move; their Chrome-side fixes stay until the switch.

## 14. 29–30 Nov: the user's Mac app test notes (F1–F77)

### 29 Nov evening: F1–F32, testing 0.1.3

The user tested the Mac app 0.1.3 from scratch and sent 24 notes, F1–F24 (the table below). Six agents built every one in one batch: **pushed** as d6468fa1…273ca5d4 (29 Nov, ~9:15 pm; tests and the e2e green at 273ca5d4). The agents saw each on the Node show in headless Chrome; nobody has listened to any of it. Later that evening, still on 0.1.3, the user sent F25–F32 (the rows after F24).

**Released:** 0.1.4 = 4b414a38, F1–F24 as tested at 273ca5d4 (release run 46313982975, cloud 14906a27); 0.1.5 = 6429122f (release run 46317457201, cloud 66f31489), with F25, F29, F31, F32, D400's «+N s», the victory track named in a Celebration's «Ara sona», and the combined verify's fixes (the title's flight at a Line Celebration's end, the Check's ✓ badge from the second Check on, the console's six Svelte `derived_inert` warnings, the relay surviving a Python that can't start).

| F | What | State |
|---|---|---|
| F1 | The setup checklist moves from the console to the Mac app's Comprovacions | Built (D389; answered: D453, D465; the reset kept, D476) |
| F2, F22 | «Barreja» and «Passa al descans» as the big button and the default action | Built (D390) |
| F3 | The title becomes the newest of the last 3 at a Spin's start | Built (D392) |
| F4 | Some Spins fake out at the last second | Built (D392) |
| F5 | The garland comes down, every bulb whole | Built (D393) |
| F6 | The final Phase no longer turns auto-advance off | Built (D387) |
| F7 | The projector fills every screen, no fade at its edges | Built (D393) |
| F8 | No song lands while the claim pad is open | Built (D391) |
| F9 | The Celebration on the plain stage, its stickers spread, the next screen sliding in, the fanfare on «Celebrem!» | Built (D394; the slide after a failed Check D455, being built; U259 kept, D476) |
| F10 | No slip number on the winner form | Built (D388) |
| F11 | A form keeps what's typed when the state changes | Built (D391) |
| F12 | Text fields save as they're typed | Built (D391) |
| F13 | The claim pad knows what is claimed | Built (D391) |
| F14, F15, F16, F21 | No «Girant…» chip, no «Últim gir», no labels on the song panels, «Destapant» without «…» | Built (D390; the compact strip D454, being built) |
| F17 | «+7 s» at the ring's corner, the Spin's countdown in its centre | Built (D390) |
| F18 | A filter left on the next song after a transition | Fixed (below) |
| F19 | Besos doesn't loop well when left playing | Fixed (below); a Repeat replaces the end loop (D456, being built) |
| F20 | ↵ under the 9 instead of «+ Candidat» | Built (D391; Enter kept, D476) |
| F23 | Every music track keeps its cover | Built (D395); shows once the prep has run (below) |
| F24 | A Spin starts from the covers on screen | Built (D392) |
| F25 | The Check's marks keep up with quick «Destapa» presses, on the projector and the console | Built in 0.1.5 (D396) |
| F26 | A Celebration's «Ara sona» said «No sona cap cançó» | Fixed in 0.1.4 (below); 0.1.5 also names the victory track, with its cover |
| F27 | A song left playing should play to its end and start again, not loop a phrase | Being built (3 Dec): a Repeat with a trimmed seam (D456), no phrase loop under Suspense (D457), the game tracks' loops (D458) |
| F28 | The console's temperature sometimes goes down | Kept as specified (D476; not a bug) |
| F29 | The played songs' count in the console | Built in 0.1.5 (D397) |
| F30 | A delay after «Celebrem!» | Kept (D476; the fanfare already sounds on the press since 0.1.4, D394) |
| F31 | The Break's countdown «1», not «<1»; something at its end; its end moved from the console | Built in 0.1.5 (D398; «ARA» kept, D476) |
| F32 | Parlem does nothing in the Break | Built in 0.1.5 (D399; the doors and the end too, D459, being built) |

**Bugs fixed:**
- **F18:** a transition's reset was timed before the end of the sweep it undoes, and Web Audio orders a parameter's events by time, so wherever no gap came before the next song's pickup (about half the early R7 builds, and every landing on Besos) the music bus stayed high-passed at 300–500 Hz until the next build, or a low-passed Tease left the landed song low-passed (Besos lost about 21 dB of its bass). Each sweep now ends by its reset. Tested on the whole engine offline on the Node host; the Chrome engine path wasn't run.
- **F19:** Besos left playing looped from the start of its quieter ending back into the chorus: the stay loop skipped the phrase the song was in. It now counts it, and songs with a 4-bar end loop drop from 26 to 3. U257, about the 23 songs whose loop still reached a quieter ending, is moot: D456 replaces the end loop with a Repeat.
- **A Celebration's «Ara sona»** said «No sona cap cançó» while its music played (the engine has no current song then): it now names the Winning song with its cover, or «Música de celebració» (2.7's first case).

**Follow-ups the agents named:**
- ~~`GameSettings.autoAdvanceFinal` is still in the protocol and the journal~~ **Done in 0.1.9 (e7b339cc, D387):** the cloud's journal check takes it as optional, so stored journals still replay; the cloud was deployed with it (46155dc4) before the Mac app release (D65).
- **Deploy together (D388):** a console page from before the batch sends `slip` with every winner save and the new engine refuses it, so the cloud's console and the Mac app go out together and open console tabs are reloaded.
- ~~The canvas boards aren't redrawn yet~~ **Done 30 Nov (canvas version 136):** «as built, 30 Nov» boards beside the agreed ones (the console's play, claim pad and Check, the Celebrations and the projector in play among them; the 30 Nov follow-ups below have the list); the agreed boards stay the spec (D236).
- The real sponsor images on the projector are plain logos on boxes, not the prepared stickers (D328); a few dark ones (LEBAGÚ, CANKAI) are hard to see on the night sky.
- ~~The «+N s» can be off by about a second~~ **Fixed in 0.1.5 (D400):** it was the Pace's target (once «+11 s» before a 4.3 s Spin); it is now the Spin the press then plays. Left: during the Spin the ring's fill still spans the Pace's target.
- F23's covers reach the screens only after a prep run (interval.py, then hold.py) into data/, a media push and each laptop's pull. **Done for R2 (29 Nov):** the Break, Pausa and hold covers and the hold titles are pushed (163 + 7 blobs); each laptop pulls.
- The claim pad shows no sign that the round is held in Aguanta while it's open, so the presenters may not notice it (D391).
- Not seen: a real click on a «Preparació» checkbox in the running app (only the command and the supervisor are tested); the ring's flight and reduced motion on a real iPad; the Wii's A and B on real hardware; the projector's motion in the app's WebKit window and on the real projector; any of it by ear.

### 30 Nov: F33–F77, testing 0.1.5

The user tested 0.1.5 through the night of 29–30 Nov and sent F33–F77 in three messages ("You can make as many agents you need, no limitation"). Six build agents built F33–F71 and F75, a combined verify on the merged build found 15 more fixes, and **0.1.6 = 551a812e** went out (release run 46354514394, cloud 4e559116; gates at 551a812e: show 566 + 1247, cloud 179 + 68, tools 30, Mac 150, the e2e; CI green). F72, F74, F76 and F77 went out in **0.1.7 = 04fdbce5** (tagged with the docs at 88883abb; release run 46362218224; cloud 7ddf4d79), and F73, the Break's model, in **0.1.8 = 0b5144d4** (release run 46415150558; cloud e056e864 from c9b50aed, by the ordering session). 0.1.8's combined verify's findings went out in **0.1.9 = ec690e0c** (below). The decisions are D407–D439 and D443–D445, the questions U268–U293 (answered on 3 Dec: D453–D476). Nobody has listened to any of it, or seen it on the real tablet, projector or phones.

| F | What | State |
|---|---|---|
| F33 | «Llançament» and the storm rise slowly | 0.1.6 (0fb99028; D407; kept, D476) |
| F34 | No «Normes per cantar» on the Premis tab | 0.1.6 (3d489e9d; D414; kept on paper, D461) |
| F35 | No orange ring on the big buttons | 0.1.6 (d5556c1f; D410) |
| F36 | Every button's words balanced | 0.1.6 (9ab261e6, 8990de3a; D410) |
| F37 | Futur's switch alone, no hidden-Futur note | 0.1.6 (81444a4d; D414) |
| F38 | Cerca's «Cançons / Cartró» at the search box's right | 0.1.6 (58d12789, 9635ee50; D414) |
| F39, F39b | No «En espera» panel; the Hold's time in its button | 0.1.6 (c41af5ab; D409; no state chip D467, the time from the return D468, being built) |
| F40 | The tab bar doesn't jitter; 16 px insets | 0.1.6 (7b39379f, 93d048aa; D414) |
| F41 | «Següent» ends Aguanta; the Wii's A+B unchanged | 0.1.6 (9230c8e8, 27dbc521, ec20cf04, 1a9452d1; D408; kept, D476) |
| F42 | «Torna a la quina» at the top row's size | 0.1.6 (af974de1; D415) |
| F43 | Every console keypad greys out the digits that lead to no card | 0.1.6 (5d0ba97d, 92c7f106; D415) |
| F44 | Futur's boxes: a ✓ and bare numbers | 0.1.6 (55741209; D414) |
| F45 | Estat as a column chart, 0–4 and 0–12 | 0.1.6 (989cb4ab; D414) |
| F46 | The throw buttons show no player | 0.1.6 (0726e314; D411) |
| F47 | «Introducció» / «següent quina» | 0.1.6 (3aaa0c1b; D411; «Barreja»'s note goes too, D466) |
| F48 | The throw song's cover in «Ara sona» | 0.1.6 (0739fe8f, 0b3cdccc, 8e407f40, d2f3e1b7; D411) |
| F49 | «Ara sona» between rounds: one line each, «Salta la cançó» beside the picker and busy, the cover crossfading | 0.1.6 (0b3cdccc, 1a45ca84, 16184c67, b66230b3, ebc6076e; D411); superseded by D568 (5 Dec: ⏮ ⏭ under a smaller «Descans | Pausa»; U289 (a)) |
| F50, F51, F53, F57 | The Break's time panel (−5 −1 [time] +1 +5 and a ring) and its prizes alone; no «Quina 4 / Premis per anunciar» at the intro | 0.1.6 (f642a09a, c522a4b4, d9d5747e, cb194ae9; D411, D412) |
| F52, F67 | The header names only the coming round between rounds | 0.1.6 (1b28743b; D413) |
| F54, F55, F58, F59 | The Break's and the intro's cluster and tabs | 0.1.6 (e959bce1; D411, D412; no tab bar in the Break D464, being built; U281 kept, D476) |
| F56 | Enrere at the intro goes back to the Break | 0.1.6 (4f179ae6, e959bce1; D412) |
| F60 | The Shuffle looks like play | 0.1.6 (6797b7e3; D412) |
| F61 | The fake-out by Phase: 10 / 20 / 35 / 50 % | 0.1.6 (69916122, 65bade5a; D418; kept, D476) |
| F62, F71 | The played cards: bigger words, the oldest pushed off to the right | 0.1.6 (20fa188b, 6f40d0cf; D419) |
| F63 | A starry sky with no grid | 0.1.6 (00fe55e6; D421) |
| F64 | «Cartrons cantats» per Check kind | 0.1.6 (e102e94f; D415) |
| F65 | The round leaves the projector backwards | 0.1.6 (ef0bec24; D420; kept, D476) |
| F66 | No flames with the rainbow | 0.1.6 (4c0b4d04; D421; kept, D476) |
| F68 | The header's links panel hugs its chips; Pretext not adopted | 0.1.6 (96ce2741, f87f9c36; D416; the upright Drift pill D460, being built) |
| F69 | The Break's ring larger (× 1.31: × 1.5 doesn't fit) | 0.1.6 (93f93e09; D421) |
| F70 | The Android icon's ball at Material's 52 dp keyline | 0.1.6 (12834438; D422; kept, D476) |
| F72 | «Música d'error»: a random fail song after the fanfare, never the one heard last | 0.1.7 (2dbbdb0d, b362e697, ced7e04f; D432) |
| F73 | The Break's model | 0.1.8 (7d38d43f, 14921b54, 20cfa510, 5bfd2228, 12b9631f, 88797e75, 6c112f17, 07601df1; D426, the orchestrator's on the user's delegation, built as D437; D471, D472, D473, D475 being built; U287 kept, D476); no round after the night in 0.1.9 (10221dfc; D445) |
| F74 | No song lands while the finalists' pad is open | 0.1.7 (097999d5; D434; D469, D470 being built) |
| F75 | «Final a l'escenari» in two sizes | 0.1.6 (5bfffe79; D417) |
| F76 | The standing cards above the finalists' keypad; «Torna a la quina»'s size | 0.1.7 (dce2098e; D434); «Torna a la quina» at 30 px in the compact layout and the picks' focus ring in 0.1.8 (69ed1638, 73db31fa); the ring whole in 0.1.9 (6a1ed217) |
| F77 | A fail song or victory track with its own fanfare plays without the app's | 0.1.7 (0d888d33, f60eaf4e; D433); at its release the Mario Kart victory track was marked, the new hold prep run and the media pushed (7 blobs). The console names the track in 0.1.8 (1723809f, 17aebe94, e2e73689; D439). In 0.1.9 a victory track's own fanfare never plays twice, and the track is named after a cancelled Spin (d7f7963e, 37d4e40b, 89586549; D444). The low-place fail song marked too (D474, being built) |

**Fixed in 0.1.6 besides the notes:**
- F33's check found two duck faults: the doors' music didn't duck under a throw at the doors, and a throw song that ended in Pausa left the music at −80 dB.
- A Break playing Pausa's set (D228) never named its track, so «Salta la cançó» stayed disabled (8f04731e); after a Pausa over it, the set stayed low (be8e4122).
- The Check board's verdict fell below the card with three claims, on the tablet either way up (8d7e7975, d169d6c8).
- A played tile with a missing cover wrapped its title into the empty cover column (20fa188b).
- The list fade broke in the production build's minified CSS (d9d5747e).

**In 0.1.7** (04fdbce5; gate at the tip: show 590 + 1271, cloud 182 + 68, tools 30, Mac 167, the e2e; the combined verify passed all its checks on fff7287c): F72, F74, F76, F77; the cloud review's client fixes (D435) (a projector whose pings get no answer slows to one every 10 s; pages and phones back off with jitter and start again only after a stable connection; a flood close (4429) waits longest; the Mac supervisor's cloud poll and the link's restarts back off; a dragged volume slider sends at most every 100 ms); the Mac app's own warning when the cloud's write breaker trips, and notifications of their own for E1b and E2b (D436); the release smoke test's fix (0.1.6's first release run failed on it); a phone with no state showing its cards from the static card data (D427).

**In 0.1.8** (0b5144d4, on the ordering session's e1159d33; gate at the tip: show 608 + 1302, cloud 275 + workerd, tools 30, ordering 76, Mac 173, the e2e; CI green): the Break's model (D437); the Mac app restarting a hung show by itself (54053c9b, D438); the console naming the Hold music the room hears (D439); «Torna a la quina» at 30 px in the compact layouts (69ed1638) and room for the finalists' picks' focus ring (73db31fa); the build stamp leaving out tests kept beside their code, so the Mac app's slice carries none (32373f35: CI's Mac job had failed on e1159d33). Its combined verify passed its four checks.

**In 0.1.9** (ec690e0c: 14 commits on 486df4bd and the version bump; gate at ec690e0c: show 620 + 1305, cloud 284, tools 34, ordering 76, Mac 179, the e2e, lint clean; CI green (run 46428022742); tagged mac-v0.1.9, release run 46431941108; cloud 46155dc4, deployed before the release. Its combined verify, on 37d4e40b, found no blocker; its should-fix and one nit went in before the tag):
- **A stalled audio clock** (the render thread stalled while the show's main thread lived on): the Mac app restarts the sound after 15 s, then the show if still stalled 10 s later, and a restart counts as working only once its clock runs (7b90b483); E8's banner and the consoles' alert in the Mac app's words, without Chrome's steps (bdabf62e). D443.
- **A restart after a Check's last cue** comes back to «Celebrem!» waiting, or to the Check ending after the restart's Pausa, never an empty Check (13bdc8d9). D444.
- **A victory track's own fanfare never plays twice:** past its intro after a cancelled Spin, Suspense or Back, and named there through `celebrationMusicPlaying` (d7f7963e); after a restart in a Celebration or in a late Claim's Check over one (37d4e40b); when «Victòria» is chosen in a Celebration that has opened (d268f9ea, widened by 89586549). No «baixa» in Pausa inside a Check (4da90814). D444.
- **The nits:** the finalists' picks' focus ring whole (6a1ed217); the header's times fit the upright tablet's clock panel, and no round after the night (10221dfc; D445).
- **The leftovers:** apps/show/docs/protocol.md catches up with the Break and out of play (4ea39309); ANIMATIONS.md's ring-spin-ahead reads `comingSpin` (7b7e4018); `autoAdvanceFinal` removed (e7b339cc; D387); the e2e's teardown bounded after a relay crash, its traces off (eb8eaf5e).

**Follow-ups the agents named:**
- ~~The canvas boards aren't redrawn for F33–F77~~ **Done 30 Nov:** the canvas («Quina Musical look», version 136) has 26 «as built, 30 Nov» boards beside the agreed ones, with 0.1.8's screenshots and a red box where the build differs without a decision; the agreed drawings of D368 (the claim pad, the Check) and D342 (the Break) copied from the side-by-side page; the 28 Nov update's 6 boards (D330's and D331's titles marked amended by D394); Consola-Comprovacio-Ritme and -Casos archived as replaced by D368; D344's note on the intro boards. The D386 icon page (version 3) has D422's as-built Android icon. **Left on the canvas:** AsBuilt-30nov-Consola-Comprovacio-Casos still says its agreed board stays the spec (now archived); the D311 intro board's drawn frames still show the drum's covers (its text now says starry night); the archived Consola-Comprovacio's title still names Ritme and Casos as its replacements; Projector-Descans-Desgraciat still has the look from before D342; the finalists' pad's right half (an empty panel with a hint) isn't compared with its agreed board; the boards' sponsors are flat logos, so the stickers on the projector are unchecked there.
- ~~The phone check in production (0.1.6's and 0.1.7's deploys) waits for the GameRoom's quota reset at 00:00 UTC on 1 Dec.~~ **Done 30 Nov:** a few minutes after the user's switch to Workers Paid (D442) the GameRoom answered, and a phone on /26/123 showed the live Game with card #123; 0.1.9's deploy checked it again.
- The engine's automatic Check queue and the cue's «more» don't look at the claim's kind (F64): harmless while only the current kind's claims are undecided.
- Two error tracks have no cover in their files (Directed by Robert B. Weide, Windows Error Remix; the second is no longer a fail song, D564).
- On a phone console, the Break's and the intro's cluster with the pads takes most of the screen, and the column above scrolls.
- Futur's pill squeezes long titles (the verify's nit).
- The design system page's dark theme: B4's custom-colour chips can't be read (from before).
- Vite's dev server in a worktree with linked node_modules refuses the fonts (403), so dev-server screenshots may show fallback fonts; built pages served by the relay are fine.
- From the 0.1.7 builds (the compact «Torna a la quina» and the picks' focus ring fixed in 0.1.8): the phone's checked-card panel is clipped; a pad's hold refused because another sender holds Aguanta says nothing; a tablet that starts a finale replaces another console's silently; switching the fail fanfare off while it plays leaves one 3.5 s silence.
- From the Break's model (D437): an ADR («out of play»: the record's and the wire's round is the last one started) is offered; the phones' «Fi» through the real cloud is unchecked until 0.1.8's cloud deploy; the fallback for an older engine's state goes after 27 Dec.
- From the hang watchdog (D438): the real show's restart time is unmeasured (the fake show restarts in under 1 s); a real lid-close sleep is covered only by unit tests; node-web-audio-api stays 2.3.0 until upstream's fix (web-audio-api-rs PR #635, or a 2.4.0).
- From F77 (D433): switching to the victory track during the 2 s plaque, after the app's fanfare played, brings the track's own fanfare 1.2 s into the Celebration; the track's own fanfare plays at the victory level (−6 dB). data/media/README.md (the user's folder) still needs its line on the flag file.
- From the clients' limits (D435): on release a volume slider may show its value jump back for up to 100 ms (unseen); E2 notifies on each of the link's restarts before E2b (left); the E4c and E2b banners haven't been seen rendered in the Swift app; the phones' new waits are untried against the real cloud.
- From D427: a first snapshot slower than 3 s (slow 4G at the venue) shows the greyed cards with «Sense connexió» for a moment; the cards from the static data show side 1 only.
- **From 0.1.9 (its combined verify's nits, left):** after a restart mid-Check over a Celebration, the last landed song plays under the Check, not the Celebration's music that played there before (D371); on the upright tablet the Drift chip in play still runs past the time panel and is cut (U270, the questions page's Q17); the stall detector clears a stall on one good interval when its samples are far apart, so a starved show's stall flickers and the supervisor's count starts again (D284, from before); the cloud preflight's «Audio clock» check still gives Chrome's steps, in English (apps/cloud/laptop/preflight/checks.ts); one 404 on the console's first load, not looked into.
- **From the stall restart (D443):** a stall said for 15 s that clears within 10 s of the restart of the sound is covered by the fake show's tests only (on the loaded Mac the 8 s silence watchdog fired first); the new E8 text isn't seen in the Swift app; whether 15 s and 10 s feel right is for the night.
- **From the e2e's teardown (eb8eaf5e):** a failed e2e keeps screenshots, no trace; `{ mode: 'retain-on-failure', snapshots: false }` should keep a trace without the response bodies, unmeasured.
- Not seen: the iPad's own time picker (12- or 24-hour), the crossfade and the busy dots on real hardware, the Wii on real hardware, the sky tiles' memory on a 3× phone, an online phone faking out through the deployed cloud, the real show hanging by itself and coming back (0.1.9's verify restarted a real show starved by signals), and any of it by ear (F72's and F77's fanfares and fail songs included).

## The plan

Sessions keep their lanes (team.md) and their limits on parallel agents (Frontend: at most two). Each works through its items in the order below.

**Phase A, now to 3 Dec: P0.**
- **Sound engine:** 1.1 (refuse play commands before the night, the Queue drawn at its Shuffle, no `next` on unlock), 1.2 (the plan's round count; nothing after the last round but the end), 1.6, 2.3 and 2.4 (the engine's presenter actions), 3.1 (the Shuffle shows the round's 70, with Frontend), 8.2 (the repertoire's `cardsJson`). No transition work (D298).
- **Frontend (at most two agents):** 8.1 and 8.2 (the A4 card by default, the A3 kept; apps/cards' README) and the proof sheet before 4 Dec; 7.1 (Admin's blank plan); 2.1, 2.2, 2.3 (the console side); D304 (the doors' «Començar la nit»); D305 (no round totals); 2.12 (reproduce the Heat meter). Then the boards side by side for the user: D302 (the drum behind the Line's Celebration), D303 (the squashed nino), D308 (the Break with the timeline), D315 and D316 (the phone's ribbon states); then the in-play projector (3.2, D294) and 3.6 (no prizes on the projector, D311).
- **Backend:** 6.1 (the night's repertoire as the default for the preflight, setup, the README and `media pull`), 6.3 (the preflight), the launch command without `autostart` (chrome-profiles.ts; the runbook's lines go to the orchestrator), 4.10 (the relay's plan for phones); then the end-to-end night (§11).
- **The setup session (quina-musical-79), with the user:** D282 (the Mac app), D299 and D313 (the audio unlock), D300 (the projector from a website), the backup remote, Rubber Band in WebAssembly, each device's place.
- **The Check's song session (quina-musical-f5), with the user:** the ✗ case (D314) and U205.
- **The orchestrator:** checks every pushed item with a verify agent on a frozen build, as on 28 Nov, before it counts as done; logs the decisions the sessions send.

**Phase B, 4–5 Dec: the cards.** Frontend generates them in D295's layout; the user checks the proof and prints.

**Phase C, from 6 Dec to the tech rehearsal: P1.**
- **Frontend:** the projector's scenes (3.2–3.4, 3.7, as the user picked: D297, D301–D303, D308–D311), every sponsor a sticker (D309, D312, D317), the phone's Break (4.12), the console's P1 (2.5–2.10), the phone's P1 (4.1–4.9), the cheat sheet (7.2), the screenshot comparisons (11).
- **Sound engine:** once the app works better (D298), the user's listening session and the tuning (5.1–5.3, 5.7); the doors music and the night's opening (1.4, 1.5), Hold music and voices (5.5, 5.6), the quick hook review (U56) before the user's approval pass (9.1).
- **Backend:** the feed's heartbeat (4.2), the relay's plan for phones (4.10), the load test and the usage counter (10.1, 10.2), the Plan B drills (6.6), D282 when the user resumes it.

**Phase D:** the tech rehearsal when the user says; then the code freeze; P2 only if there's time.

**What needs the user, by phase:**
- A: U238's conclusion (the user is listening) (answered: D297, D301–D306, D308–D311).
- B: the proof sheet and the print.
- C: the listening session (a couple of hours), the hook approval (about 4.5 h, U14), vetting the Signatures, the voices and Hold music (U20), D282's conversation, the real-device checks (U19), the organizers' plan in Admin (U18).
