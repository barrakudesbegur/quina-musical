# Quina Musical console menu • design study

20 December 2026 · Inventory based on `8e374a4f` · Three compact proposals for review. The live console, runbook and decisions still apply.

## Recommendation

Start with **A · Graella** on the shared tablet. A presenter can read the script, enter a correction from the bar, lower the music and see the game settings in one place. The cost is covering the board. The sheet repeats the current and next title during the sample round, but the live countdown is out of sight. If the presenters need that countdown to stay visible while the tech works, choose **B · Lateral**. It keeps the actual song panels in view. **C · Mesclador** is strongest for a tech who compares levels while watching the clock. It gives the faders more space at the expense of space for long labels and the game settings.

These replace the earlier navigation proposals. Each prototype has one continuous set of controls. Only **Guanyadors** needs a separate list. **Guió** uses the console’s existing reading dialog. Neither opening the menu nor reading the script should pause play. The controls behind the sheet are visible in B and C but inactive until the sheet closes.

### What changes in use

| While the menu is open | A · Graella | B · Lateral | C · Mesclador |
|---|---|---|---|
| Layout | Three columns on the tablet, four on a wide desktop | One side of the console stays visible. Script, winners and three levels stay at the top. | A bank of 17 vertical faders across the screen beneath the existing round and clock panels |
| Sold cards, code and notice | Stacked with the game controls | Beside the other levels | In a strip above the faders |
| During a scroll | The whole grid scrolls together | The master, current source and Parlem stay put | The actual round, time and connection panels stay put |
| Main compromise | No countdown and a lot of exposed controls | Less room for the rest of the levels and a narrower view of the song | Short labels, more vertical travel to game settings and greater risk of moving a fader when scrolling |
| Show levels visible on a 1024 × 768 tablet | 17 of 17 | 13 of 17 | 17 of 17 |
| Tablet menu height in screens | 1.86 | 2.65 | 2.13 |
| Desktop menu height in screens at 1440 × 900 | 1.33 | 2.17 | 1.62 |

I measured the scrollable content height divided by its visible height in Chrome with the Quina 3 sample, Spotify available, all optional explanations closed and fonts loaded. A level counts if its range is visible in full on opening. The desktop grid also shows both Spotify levels. The original measurements below use the original fixture without Spotify. The counts measure screen use, not human speed or error rates.

**Direct tasks.** From an open menu, adding a range means entering it and pressing Afegeix. Correcting a mistake uses the same field and Treu. Showing the recovery code takes one deliberate reveal in that panel. Changing the master by a point takes one tap. None of these tasks needs a category change or a back step. Closing the menu returns to the board. The two dedicated views each take one additional dismissal. Pànic and Pausa stay in the footer. Acaba la nit stays at the end of the controls with a hold and its consequence spelled out.

**Phone.** Keep one compact drawer based on the earlier C. Presentació puts the script, winners, sold cards and four live levels first. Tècnica moves the sound controls to the top. Four shortcuts scroll to the cards, game, sound or equipment in the same list. Changing the order affects only this device. Both orders keep access to the same controls. The 390 × 844 phone example took 4.95 screens, so those shortcuts matter more here than on desktop.


## Why this order fits the event

[The event](../../event.md) describes volunteers, two presenters facing the audience with microphones and a Wii remote, a shared landscape tablet new this year, and a single tech who also wants to sit with family. The laptop is several metres away. There is no dedicated sound crew. In a long, cold tent with a hotspot, reading a small label or finding a laptop is expensive. The previous edition was quiet at the back. The tech should be able to adjust levels while walking the room.

| Moment in the 2026 plan | What the person needs | Design consequence |
|---|---|---|
| Setup and doors, from 17.00 | Tech walks to the back and the bar to check sound. Presenters make timed announcements and thank sponsors. | Offer sound test before the first round, a stop within reach and direct access to the script. Keep the printed cheat sheet. |
| Each shuffle, starting around 18.00 | Tech collects the latest ranges from the bar, then writes the round’s recovery code on paper. | Put the masked code directly below the ranges. Reveal it only on request. |
| Quines 1–5 and 6–10 | Presenters improvise with the Wii. One may need the wording, a name or the music down quickly. | Keep play, pace, claims, checks and manual effects on the board. Make leaving the menu obvious. The show continues while it is open. |
| A claim | Someone shouts, the card is read and checked, a disputed claim is reviewed, then a confirmed prize can be recorded. | Give the script a claim section. Keep the exceptional manual Line separate from checking and editing a winner. |
| Desgraciat, long break, Especial | The special card has different rules. There is no Line in Desgraciat. People throw corn, turn the normal card, sell and announce the return. | Open the right script section, respect round eligibility, distinguish the two card types and show what is playing during the break. |
| Trouble or closing, around 22.00 | The tech identifies the broken link. The presenters may pause, silence the room or actually finish the game. | Give each action its own wording, placement and consequence. Preserve paper, Wii and Mac fallbacks. |

Times, rounds and ranges here are examples for this edition. The implementation should read the loaded plan, card catalogue and live state. See the [runbook](../../night-runbook.md), [game rules](../../requirements/game-rules.md), [screens](../../requirements/screens.md) and [operating requirements](../../requirements/operations.md).

## What is there now

I measured the built [menu](../../../apps/console/components/Menu.svelte) in Chrome, at normal zoom with fonts loaded and reduced motion, using the play fixture without connected Spotify or Proves. Measurements are CSS pixels inside the scrollable sheet, excluding its fixed title and footer. Offsets are measured from the top of the content at rest.

| Viewport | Visible / total height | Screens of content | Cartrons | Avís | Wii | Recovery | Joc | Auto sounds | Sound test | Volums |
|---|---|---|---|---|---|---|---|---|---|---|
| 1024 × 768 | 592 / 3899 | 6.6 | 226 | 507 | 533 | 342 | 1155 | 2070 | 2313 | 2480 |
| 390 × 844 | 600 / 6062 | 10.1 | 1096 | 1359 | 516 | 2995 | 1989 | 3400 | 3834 | 4018 |
| 1280 × 800 | 624 / 3899 | 6.2 | 226 | 507 | 533 | 342 | 1155 | 2070 | 2313 | 2480 |

On the tablet, the first volume starts more than four visible panels down. On the phone, even entering cards takes a scroll past device controls. The columns accumulate different heights with winners, Spotify, network messages and test tools. Sorting the cards once cannot keep their locations predictable. The existing fixed footer gives emergency silence and ending the whole night equal prominence. Script and Wii replace the menu with dialogs, while the Spotify queue, Plan B and QR use different ways back.

### Menu entry and exits

- **☰ in the console header** opens a right-hand sheet with device and on-screen round. Tanca, Escape and a tap on the exposed backdrop dismiss it. The device field reloads and Plan B collapses. It neither pauses the show nor reserves it for this operator. A second console and the Wii can still act.
- **Cap cartró en joc** opens the same sheet at the highlighted sold-card field. Keep that shortcut and land directly in the editor. The presenters also have direct routes into the script, Wii guide and queue outside the menu.
- **Proposal for all variants** — one scrollable surface, a stable close button, a pinned bottom strip and a short status message for problems. A direct board shortcut should return to the board. Restore focus and position, keep pending edits and announce outcomes. Closing or navigating away should re-hide private codes. Escape backs out of the active layer and must never leak to show shortcuts. Keep special dismissal rules for an unsolicited Wii warning.
- **What updates while open** — round and forecast, actual scene, command availability, current sound, warnings, device connection and other operators’ accepted edits. A disabled button needs a reason and a route to fix it. Only an acknowledged command warrants success feedback. Protect an active edit from remote updates.

## Inventory and proposed destinations

The left columns describe today’s behavior. The final column describes the proposed layout. Labels in the prototypes are Catalan. The [console components](../../../apps/console/components/), [logic](../../../apps/console/logic/), [scene permissions](../../../packages/protocol/scenes.ts) and [show engine](../../../apps/show/engine/src/show/show.ts) are the implementation references.

### The night, the audience and the team

| Current control or popup | Who uses it, how and when | Destination |
|---|---|---|
| La nit, expected end and drift | Both compare the live forecast with the plan. The header already carries the same drift, within two minutes counts as on time. | Compact top line with round, forecast and signed minutes. Keep words or a number alongside colour. |
| [Guió de la nit](../../../apps/console/components/NightScript.svelte) | Presenters open a separate reading dialog from the menu or doors. It opens at the relevant part. The plan supplies card sides, special rules, breaks and sponsor thanks. The words prompt a person to act. Reading them sends no command. | Preserve the existing dialog, direct access at doors and the current section. Keep the paper notes too. |
| [Cartrons venuts](../../../apps/console/components/CardsAdd.svelte) | Tech enters individual numbers or comma-separated ranges before every Barreja. Preview additions and overlaps, Afegeix only new numbers or Treu only included ones. Apply changes to the shared set, keep input if refused. Corrections can happen during play. Sales of the type in play are closed. | Split the total into normals and specials. Use one panel for the ranges, exact change and masked code. Use a valid example such as `206-210, 548`. The current example includes 452, outside this edition’s printed ranges of 1–450 and 500–847. |
| Warning about an unsold claimant | The set helps estimate closeness to a win and rebuild a shuffle. The list can lag the bar. A warning needs a paper check. | Keep the warning with the claim. Editing ranges belongs in Cartrons, with the same delta operations as Admin. Avoid adding checkout to the console. |
| [Guanyadors](../../../apps/console/components/WinnersList.svelte) and edit form | Both find a round, prize type and card. Optional name up to 80 characters and notes up to 500 are team-only. Autosave after about 700 ms or on blur, Enter for the name. Preserve pending, retry and offline states. | Private list, edit in place. Reuse the celebration form, save status and closing list. Share records by winner identity. Editing text cannot change who won. |
| [Avís als mòbils](../../../apps/console/components/PhonesNotice.svelte) | Both can set the same 200-character home banner as Admin. Draft starts from the published value. Publica sends it, Treu clears it and leaves the text available. Show pending, accepted, timeout or unknown. Without cloud state, allow drafting and disable sending. | One field and Publica. Show the live text and Treu only when published. Explicit action to publish or clear. The banner is visible to everyone opening the phone app. |
| Anunciar Línia i Quina als mòbils | Shared game switch, on by default. A completed line or card can display a stamp. Marking continues if off. Players must still call out and have the card checked. | One switch in Joc i celebració. Explicitly describe completion, since the event rules reserve declaring a winner for the presenters. |

**Inside the script** — [the seven parts](../../../apps/console/script-text.ts) are Benvinguda (doors announcements 60, 45, 30, 15, 5 and 3 minutes before the start, opening and thanks), Cada quina (play order and acknowledgements), Algú canta (claim, check and review), Parlar (how to speak over music), Descans (break, throw and turning cards), Desgraciat (special rules) and Final (Especial and closing). Keep the active part in view. For long sections, use readable paragraphs and one instruction per line. The printable rules for claims stay on Admin’s Xuleta.

### Live intervention and game settings

| Current control | Effect and guardrails | Destination |
|---|---|---|
| Pausa tècnica | A reversible switch for a temporary stop. Pause music plays, with «Tornem de seguida» during a round. The main controls and Wii also offer it. Parlem simply lowers the music so the presenters can speak. | Fixed Pausa, changing in place to Acaba la pausa. Keep elapsed time in production as on the board. Leave the existing board gestures intact. |
| Pànic | Hold for 0.9 s to silence the room with a 0.3 s fade. Cancels a spin, hold, test and pause, returns a running Check to the queue and keeps the Game. Silence is intentional. Continue from the main controls. | Same bottom corner everywhere. Label the hold and outcome. Short taps cancel. Give the room a clear silence status. |
| Acabar la nit | A separate hold ends the game and goes to the closing music. The final storm can carry over. The Mac stays running. A claim under review or the instant before a landing can block it. | A separate hold in Intervencions, with the consequence alongside. Keep the final celebration’s dedicated action and the Mac’s confirmation. Keep it away from emergency silence and the Wii A action. |
| Música de celebració | Choose Guanyadora, Última destapada or Victòria separately for Línia and Quina. The selection can affect a running celebration. A standing-card check may have no last reveal. | Two labelled rows in Joc i celebració. Keep the contextual controls in Check and celebration, using the same options and eligibility. |
| Parlem automàtic | Returns music to speaking level after 2.5 seconds between reveals during a manual Check. Distinct from advancing the game automatically. | Joc i celebració and the in-Check setting. Say explicitly when it acts. |
| Xarxa de seguretat | Restarts music after an unintended silence. The alert remains available if automatic recovery is off. Pànic requests silence deliberately. | Joc i celebració. Explain the effect of turning recovery off. |
| Fase | Automàtica or a manual override of Inici, Mig, Tardana or Final. Changes transition behaviour. Heat, pace and the already drawn order have separate meanings. | Joc i celebració. Keep automatic first, show a persistent manual value and an obvious route back. |
| Confirmar línia sense comprovació | Exceptional hold. Records the Line and shifts the phase calculation toward Quina without creating a winner. Only in play or celebration, before confirmation, never in Desgraciat. | Intervencions at the end of the menu with the consequence spelled out. A disputed claim still uses the Check’s manual review. |

### Audio

The [level groups](../../../apps/console/logic/volumes.ts) expose **17 show levels**, plus **two Spotify controls** when available. They are easier to scan in fixed groups. A and C present all show channels together. B pins three levels at the top. The second follows the sound in use, including check, doors, break, pause or closing. Keep a stable label and never change which value a finger is moving mid-gesture.

| Group | Controls and what the operator changes |
|---|---|
| General · 1 | `master` sets the overall show level. Test from the back and the bar as well as near the laptop. |
| Cançons · 3 | `songs` sets full songs. `songsParlem` is the share of the song level under speech. `check` covers revealed snippets and the broken-tape sound. |
| Ambient · 6 | `doors` before play, `intros` presentations, `breaks` intervals, `pausa` technical pause, `end` closing, `chime` the announcement bell. Doors and break can share a playlist while using separate levels. |
| Celebració · 4 | `throws` for throws and storm together, `win` for success fanfare and music including the winning song, `fail` for failure fanfare and music, `finalLap` for the last-lap cue. |
| Efectes · 3 | `djFx` transitions, `padFx` manually fired effects, `ticks` the shuffle drum. The obsolete `holdMusic` field has no active sound. |
| Spotify · 2 conditional | Spotify output up to 100%, initially 75%. Local background while Spotify is paused up to 150%, initially 45%. Keep both with the source controls unless the active level is already pinned. |

**A precise level change** — the current [slider](../../../packages/ui/components/Slider.svelte) supports dragging, 1-point steps and keyboard control. Show levels run from 0 to 150%. The latest value goes out at most once per 100 ms during a drag, then flushes on release or unmount. The engine owns shared values and journals them after settling. Keep the local thumb responsive, avoid a second write path and reconcile with the engine.

**A reference mark worth trusting** — today’s scale marks [protocol defaults](../../../packages/protocol/vocabulary.ts). General defaults to 100%, while the [2026 plan](../../../data/editions/2026.plan.json) starts it at **34%**. The prototypes mark the loaded starting level, including 45% for speech and 141% for throws. Avoid a one-touch reset to 100%. A shared slider should accept a named reference from its caller without changing other apps’ defaults.

| Current control or popup | What it does | Destination |
|---|---|---|
| [Sons automàtics](../../../apps/console/components/AutoSounds.svelte) | Five independent switches for drum ticks, DJ transitions, final lap, win fanfare and failure fanfare. Turning one off retains its volume. For example, switching off a fanfare leaves the music. A last-lap cue can still be manual. | A short switch list alongside the levels. Show the off state on related rows so a tech knows why changing a level may have no effect. |
| [Prova de so](../../../apps/console/components/SoundTest.svelte) | Before the first round, including while doors music plays. Each of the [15 test sounds](../../../apps/console/logic/sound-test.ts) loops in slider order, excluding master and doors. Move with Anterior and Següent, adjust the current level or stop. Disabled automatic sounds still play during the test. Explicit stop restores doors music. Scene changes and Pànic stop the test. | A step counter, description, current slider and master. Keep Atura accessible when scrolling away from the test. Respect the engine’s busy checks. This test is useful on the real PA, distinct from rehearsal mode. |
| [Spotify](../../../apps/console/components/SpotifyMenu.svelte) | Conditional on the Mac integration. Show readiness, problems, preparing, live, paused, interrupted and local states. Start when eligible at doors, break, pause or closing. Allow cancel while switching and return to local. Set whether the pause playlist fills gaps and adjust both levels. | Inline section with source status and both levels. Point to So on the Mac when preparation is needed. Keep the local fallback clear. |
| [Cua de Spotify](../../../apps/console/components/SpotifyQueue.svelte) | Read-only dialog from Spotify or interval controls. Current title, context, covers, upcoming tracks, refresh on open and every eight seconds while open, with empty and stale states. Reorder in Spotify. | Expand the queue in place under Spotify. Keep the existing direct board shortcut. |
| Jam invitation | Optional team link. Explicit reveal of QR and copy where supported. Hide when the link changes. | Private reveal under Spotify. Label the purpose. It must remain distinct from console access and the player app. |

### Equipment, recovery and local preferences

| Current control or popup | Who uses it and what can go wrong | Destination |
|---|---|---|
| Aquest dispositiu | A 24-character device name, Tauleta and Mòbil admin presets, autosave after typing or on blur/Enter. The new name appears on commands after reload. Light or dark affects this device. | Dispositiu. Local preferences are occasional tasks. A device name grants no privileges. |
| Sons dels botons | Local feedback, currently below all three columns. Always off on the show laptop to keep UI sounds out of the PA. | Dispositiu alongside theme. Explain and disable it on that laptop. |
| [Connexions](../../../apps/console/logic/status.ts) | The relay on the laptop, the running show page, the laptop’s cloud connection, the audience feed and Wii. The feed follows the cloud link. A phone count is only known from a reporting local link. An unused remote and a dropped one are different. | Connection status rows and a short banner with the failing link, consequence and next action. Use unknown instead of zero or false certainty. Local play can continue if only the cloud goes down. |
| [Comandament](../../../apps/console/components/WiiDialog.svelte) | Manual guide and automatic connection help. Show host capabilities, connection state, low battery and repeated drops (warning at two in ten minutes). Offer Connectar on a supported host. Pair at the Mac with the red SYNC button and the pairing utility. A phone cannot take over that USB/Bluetooth task. | Show the four assignments directly, with an expandable guide below them. Lead with the fallback to the tablet when the remote drops. Keep explicit dismissal of automatic help and the shake switch. |
| [Obre la consola en un altre mòbil](../../../apps/console/components/LanQr.svelte) | A console on the same local network can invite another trusted device. Its QR grants control. A loopback address cannot be used on another device. Mac Adreces is the fallback. | An explicit private reveal in Connexions. Hide on exit. Keep it off the projector and out of public notices. |
| [Recuperar el show](../../../apps/console/components/ResumePanel.svelte) | The code can reveal the shuffle order. The current help names Engegar el show, which can auto-resume. The explicit options menu is more reliable for finding code entry. After every shuffle the tech writes it down privately. Show the current code only on request, or the last saved one on this device when the laptop is lost. No current code before play, between rounds or after closing. | Codi de recuperació in the sold-card panel. Label a saved copy clearly. Hide it on exit. On the spare Mac open Engegar amb opcions…, try Continua la partida, then Recupera amb el codi. If prompted, re-enter the exact pre-shuffle cards and retry on the Mac. |
| Pla B keyboard disclosure | The existing list describes the web show page. The console and Mac have different bindings. Escape can mean panic on the web engine while it dismisses a console layer. | Tecles del portàtil under Connexions. Separate console → / PageDown and + / −, Mac F9 / F8, and web engine shortcuts. No gameplay shortcuts from a text field or open menu. |
| [Proves](../../../apps/console/components/TestsPanel.svelte) | Only with the local test relay. Hold for a fresh Game. Choose a round, jump to its introduction or after K songs up to its pool size. Rehearse a Line or Quina on the suggested card with a fresh shuffle, paused before checking. Omit those claim presets for Desgraciat. | Visible rehearsal section with the same test-only gating and connection locks. Keep destructive restart apart from shortcuts. Successful jumps return to the board. |

**Inside the Wii guide** — the [shared legend](../../../packages/ui/wii/legend.ts) covers A for the current primary action, B for Aguanta, B + A or optional shaking for Suspens, B in manual advance, tap − or + for Parlem or hold for Pausa, 1 or 2 held for Enrere, HOME for automatic/manual advance and the four D-pad effect assignments. Keep the presenter guide, assignment labels, diagram and printed sheet aligned. Test range from the stage, 6–7 m from the laptop, in the occupied tent.

## Boundaries with Admin, Mac and the board

| Place | Keep there | Useful duplication or move |
|---|---|---|
| [Admin](../../../apps/admin/README.md) | Edition plan, printed card types, prizes, reveals, sponsors and artwork, schedule, cheat sheet, imports, version history, ordering setup and sync, public app defaults, exports and after-show corrections. | Keep the existing sold-range editor and live notice as fallbacks. Use shared validation and the same public preview. Show winners read-only until closing. Feed script facts and acknowledgement order from the plan. |
| [Mac app](../../../apps/mac/supervisor/view.ts) | Start, resume, take over or end a Game, enter a recovery code, prepare equipment and audio output, pair Wii, configure Spotify, repair cloud sync, enable rehearsals, manage projector windows and stop the show. | Expose useful status and exact recovery instructions where the tech sees the failure. Keep the console invite available on the Mac. Sound check and levels must be operable while walking the room. No remote setup wizard. |
| [Console board](../../../apps/console/App.svelte) | Next, hold, suspense, pace, claim pad, manual review, check, prizes, effects, throw, interval transport, celebration and private future information. | Preserve shortcuts to the shared script, cards, Wii, queue, pause, winner form and celebration controls. Use the same command model. Close back to the exact caller. |
| Console menu | Live adjustments and recovery tasks a presenter or tech may need during the night. | Bring team-only links behind deliberate entries. Group device settings. Keep the most urgent controls stable. No access tokens, future order, possible winners or team notes belong on public screens. |

## Patterns worth borrowing

- [QLab Remote](https://qlab.app/docs/v5/networking/qlab-remote/) keeps pause, resume and panic together in a predictable position. [QLab’s Show mode](https://qlab.app/docs/v5/fundamentals/workspace/) restricts editing during operation. For Quina this suggests a constant bottom strip and keeping the setup work in Admin and the Mac.
- [ProPresenter Show Controls](https://support.renewedvision.com/hc/en-us/articles/4412263446035-What-are-Show-Controls) gives direct access to messaging and other show tools. [ProPresenter Remote](https://support.renewedvision.com/hc/en-us/articles/43051104879379-ProPresenter-Remote-App-Interface) shows the current and next item together. B leaves both on the actual board.
- [OBS Studio’s mixer](https://obsproject.com/blog/obs-studio-32-1-release-notes) supports pinned sources and both orientations. B pins the main controls. C uses vertical strips to make many levels visible at once.
- [Allen & Heath’s explanation of SQ-MixPad](https://forums.allen-heath.com/t/mixpad-custom-layer/9786) describes standard channel groups alongside layouts specific to each controller. Quina’s fixed sound groups and two optional shortcut sets give the team the useful part without needing someone to build a mix layout before doors.
- [WCAG 2.2 on dragging](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html) supports a way to adjust each level with taps. Retain the native range, keyboard increments and separate − / + buttons. Aim for at least 44 × 44 CSS pixels on frequent controls, following the [enhanced target-size criterion](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html), an AAA target. Keep text, shape and focus indicators alongside colour.

These products suggest approaches. The local team’s rehearsal is the deciding test.

## Shared design work after selection

1. **One menu container.** Extend the [shared sheet and dialog components](../../../packages/ui/components/) for a heading, body that can scroll independently, stable actions and a separate winners list. Preserve the existing close, light-dismiss and focus rules at their other call sites. Protect the console below from keystrokes while any layer is open. Keep a visible route out on touch devices.
2. **Grouped controls.** Place the current [Slider](../../../packages/ui/components/Slider.svelte) in a labelled row with aligned values, a caller-supplied reference, one help area per group and an explicit off state. Let available panel width decide when labels stack above the range. Use that same row for quick mix, full mixer, sound test and Spotify. Check the plain slider in Proves and the design system too.
3. **Choices, settings and status.** Keep switches for immediate on/off changes. Use single-choice controls for mutually exclusive values, actions for navigation, explicit verbs for changes visible to the audience. Preserve touch feedback and the existing [hold button](../../../packages/ui/components/LongPressButton.svelte). Make short press, interrupted hold, pending, refused and completed states visibly different.
4. **Readability and privacy.** Keep the existing type, icons, strong outlines, illustration, warm surfaces and dark theme. Use display type for short headings, sentence case for instructions, tabular figures for levels. Emphasise the current problem instead of a wall of green indicators. Hide private reveals on departure and backgrounding. Test keyboard, text enlargement, reduced motion and screen-reader output.
5. **Examples in the design system.** Add a dense sound group in narrow and wide containers, a live issue with one repair action, the private reveal, the public notice editor and a compact sheet with the actual script dialog. Exercise both themes, long Catalan labels, stale values, disconnected devices, disabled controls and touch focus. Implement only the selected layout.

## How to decide in rehearsal

The offline design study embeds the console in **12 situations**. Switch A/B/C to keep sample edits. Choose another scenario to start a fresh example. The comparison toolbar is outside the console. The study has no show connection or audio. The QR codes and recovery code are inert. Levels, command results, song titles, device states, winners, timing and rehearsals are illustrated locally. Real permission checks, network conflicts and hardware behaviour still need integration.

I exercised the three layouts and the phone in Chrome and WebKit. The sample card correction, code reveal, notice, script dialog, winner edits, game controls, keyboard level changes, source selection, sound test, emergency hold, closing hold, theme, lost connection states and return to the console worked in the prototypes. With normal animations, a scripted click on Tanca until the sheet’s close event took 179–206 ms across six samples, one per desktop layout and browser at tablet size. These checks cannot establish whether a presenter will notice a cue in time.

| Try this on each layout | What to observe |
|---|---|
| Presenters take turns in Quina 3. Find Algú canta, read the first instruction and return to the game. Repeat in Descans. | Did they know where they were and what comes next? Could the other person take over without a tour? |
| Tech enters `204-209, 548`, removes 208, then tries `449-501`. Find the code, leave and reopen. | Starting from 251, the list should reach 256, then 255. Reject the gap. A previously revealed code must be hidden. |
| Lower Parlem one point. Turn off the automatic victory fanfare and find its level again. | Can they distinguish the trigger, manual level and overall loudness? Watch for accidental master changes while scrolling. |
| In Abans d’obrir, start Prova de so, step through, scroll down and stop it. In Descans open the Spotify queue, then the Jam. | They should find Stop from anywhere and understand which source and which QR they are using. |
| Try Sense núvol, Sense portàtil and Wii perduda. Draft an Avís, find the saved recovery code, then find the remote fallback. | They should be able to say what still works, what needs the Mac and which data is only the last known state. |
| In a fresh example, tap Pànic briefly, pause and resume, hold Pànic, then release Acaba la nit before the hold finishes. | No single tap should silence the room or end the night. The intended recovery action must be clear. |

For a fair comparison, vary the starting design. Ask the two presenters to work separately on the tablet and the tech on a phone. Record first tap, wrong turns, scrolls, accidental changes, time to complete and whether help was needed. Reject a layout that exposes a private code or invites a mistaken finish, even if it is faster. Prefer the one both presenters can use on the first attempt. Before release, repeat the critical paths with the actual tablet and Wii, two simultaneous consoles, real sound in the tent, a lost hotspot and the paper fallback.
