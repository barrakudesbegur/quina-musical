# Quina Musical

**Live music bingo in Begur, Catalonia.** Every December, Barrakudes hosts a game in a tent on the town square. Two presenters run the night in Catalan. One Mac mixes the songs, checks paper cards and times the projector animations to the beat, even when the internet drops.

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/R4.mp4"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/tour/R4-still.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/R4.webp" alt="Plaça Major spins off the drum into the history row and Ritme de mar lands under the pointer. Play the mix with sound." width="100%"></picture></a>

**[Play this mix with sound](https://quina-musical-2026.barrakudes.workers.dev/tour/R4.mp4)** · [Try the player on your phone](https://quina.barrakudesbegur.org/?demo=play) · [Run locally](#run-locally) · [2026 release](https://github.com/barrakudesbegur/quina-musical/releases/tag/2026)

[The event](docs/event.md) · [Projector](#on-the-projector) · [Console](#the-presenters-console) · [Player](#playing-on-a-phone) · [Comandes](#ordering-from-the-bar) · [Mac](#the-show-mac) · [Admin](#organizing-the-night) · [Music and hooks](#from-playlists-to-hooks) · [Printed cards](#printing-the-cards)

## How to play

Each paper card has three rows of four songs. Cover a song with a corn kernel when you hear it. Fill a row and call **«Línia!»**. Fill the whole card and shout **«Quina!»**. The presenters enter your number, you read out the songs and the room watches the check.

In [2026](data/editions/2026.plan.json) the first five games used one side of the normal card. Then came *Quina del Desgraciat* on the special card. Players turned their normal cards over for five more games before the *Quina Especial* closed the night.

**12 rounds · 135 songs · 798 printed cards**

[Meet the organizers and see how the event works](docs/event.md) or [follow the night from setup to prizes](docs/how-the-quina-works.md).

*The captures show separate demos. Schedules and cards vary between scenes. [Barrakudes characters](brand/ninos/) stand in for album covers.*

## On the projector

**Doors open.** The projector shows which cards play each round and a QR code for the public player. The hosts have the opening script and prize list on their console.

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/doors.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/doors.webp" alt="The projector explains the two card types and shows the public player QR code." width="54%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/intro.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/intro.webp" alt="The opening prize list and sound effects on the console." width="44%"></a>

**Shuffle and suspense.** A wall of covers folds into a drum. The [shuffle](apps/show/engine/src/game/shuffle.ts) checks for tied first wins among the cards in play and fixes the order before the first song. When a presenter holds the next transition open, the [Trio](apps/show/engine/src/plan/trio.ts) can jump between three songs before revealing the one that counts.

<a href="https://quina-musical-2026.barrakudes.workers.dev/shuffle.mp4"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/tour/shuffle-still.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/shuffle.webp" alt="Song tiles spiral into the rotating drum." width="49%"></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/trio.webp"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/tour/trio-still.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/trio.webp" alt="The drum opens into three contenders. The gold frame jumps between them and the other two fall away." width="49%"></picture></a>

**Checking a line and celebrating a full card.** Card #123 gets four reveals and a verdict. A full-card win brings confetti, prize sponsors and the countdown to the next round.

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/check.webp"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/tour/check-still.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/check.webp" alt="Four tracks on card 123 turn green before the Línia celebration." width="49%"></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/gold.webp"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/tour/gold-still.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/gold.webp" alt="Quina confetti and sponsor stickers give way to the interval countdown." width="49%"></picture></a>

**Between rounds.** The projector introduces the next round and its sponsors. Before the sixth normal game it shows everyone which side of the card to use.

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/interval.webp"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/tour/interval-still.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/interval.webp" alt="Break timer changes into the next round introduction." width="49%"></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/turn.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/turn.webp" alt="Gireu el cartró reminds everyone to turn the paper over for games six to ten." width="49%"></a>

**Last card standing.** In *Quina del Desgraciat* a match knocks you out. If a song would eliminate every remaining card, everyone still standing survives it. Watch #57 win on stage and a separate four-card game unfold on a phone.

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/finale.webp"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/tour/finale-still.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/finale.webp" alt="Eight numbered finalists fall away until card 57 wins." width="79%"></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/stand.webp"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/tour/stand-still.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/stand.webp" alt="In the phone demo the matching cards sit down one after another." width="18%"></picture></a>

[Stage renderer](apps/stage/README.md) · [Drum physics](packages/rules/drum-motion.ts) · [Animation catalogue](packages/ui/ANIMATIONS.md) · [Shuffle with sound](https://quina-musical-2026.barrakudes.workers.dev/shuffle.mp4)

## The presenters' console

The tablet keeps the next cue under the presenter's thumb. **Parlem** lowers the music for speech. **Aguanta** holds the current song. **Següent** moves on. The Wii remote can trigger the main action while the host holds a microphone.

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/console.webp"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/tour/console-still.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/console.webp" alt="The tablet cycles through card progress, sound effects, song search and the claim keypad." width="100%"></picture></a>

**Running order and timing.** The console puts the prizes beside the sound pads, forecasts the finish and shows how automatic pacing will recover lost time. During a break the same space becomes a music player and a script for the next introduction.

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/time.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/time.webp" alt="The run sheet forecasts a six-minute overrun and shows the automatic adjustment." width="49%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/intermission.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/intermission.webp" alt="Break music controls and reminders for the next round." width="49%"></a>

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/forecast.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/forecast.webp" alt="Presenter-only view of upcoming songs and possible winners." width="49%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/settings.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/settings.webp" alt="Cards sold, sound levels, celebrations and automatic sound settings." width="49%"></a>

**Handling a claim.** Open the keypad to stop another song from counting. Queue every caller for that landing and reveal their cards one track at a time. The hosts can review a disputed result and record who has collected each prize.

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/pad.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/pad.webp" alt="Entering card number 123 on the claim keypad." width="49%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/claim.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/claim.webp" alt="Revealing a claimed line while another caller waits." width="49%"></a>

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/guide.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/guide.webp" alt="The presenters’ guide explains how to handle simultaneous claims." width="49%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/winners.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/winners.webp" alt="Demo winner register with prize collection and private notes fields." width="49%"></a>

The optional *Futur* tab shows the hosts upcoming songs and likely wins. In the reverse round the hosts check the numbers of the people still standing before sending the finalists to the projector.

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/finalists.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/finalists.webp" alt="Finalist selection with standing card numbers and a manual keypad." width="49%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/c-final.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/c-final.webp" alt="The host sees who is left and can add a late finalist." width="49%"></a>

[Console source](apps/console/) · [Claim rules](apps/show/engine/src/game/check.ts) · [Wii controls](apps/mac/supervisor/wii/)

## Playing on a phone

Scan a card or enter its number. Choose a name, colour and symbol to match the sticker on the paper. One phone can follow a whole table's cards without an account or installation.

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/add.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/add.webp" alt="Add a card by number and choose its marker." width="24%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/player.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/player.webp" alt="Three paper cards with different markers." width="24%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/card.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/card.webp" alt="Expanded card 57 with a star on each matching song." width="24%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/live.webp"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/tour/live-still.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/live.webp" alt="The phone drum lands and adds a track to the history." width="24%"></picture></a>

The phone lights up when one of your songs lands. Check the changing schedule, see which prizes are available and follow a break without losing your cards. Song alerts are optional. [Motion settings](apps/player/README.md#smooth-on-any-phone-25-dec-2026) let slower phones cut back on effects.

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/match.webp"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/tour/match-still.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/match.webp" alt="A matching song lights up the player’s cards." width="24%"></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/schedule.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/schedule.webp" alt="Live schedule with the current round highlighted." width="24%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/prizes.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/prizes.webp" alt="Line and full-card prizes for the current game." width="24%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/heat.webp"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/tour/heat-still.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/heat.webp" alt="The lights cool down as the round gives way to the break." width="24%"></picture></a>

[Try the live demo](https://quina.barrakudesbegur.org/?demo=live) · [Player source](apps/player/) · [Public feed](apps/cloud/src/domain/projection.ts)

## Ordering from the bar

**Comandes** opens inside the player app. Choose drinks, snacks or extra cards, pick a product variant and order for collection or table delivery. Customers can pay by phone or at handover when enabled.

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/menu.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/menu.webp" alt="Bar menu and prices." width="24%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/options.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/options.webp" alt="Choosing a soft drink variant." width="24%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/basket.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/basket.webp" alt="Basket with table delivery or pickup." width="24%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/tables.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/tables.webp" alt="Venue map with selectable tables A1 to E5." width="24%"></a>

Here a test customer orders water and popcorn for **table B3**. The phone shows when the bar receives the order, sends it out and hands it over. The customer can check payment status, repeat the order or go back to following the game. These screens use the [local Comandes mock](tools/comandes-mock/).

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/ticket.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/ticket.webp" alt="The bar has received order 2." width="24%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/delivery.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/delivery.webp" alt="The order is on its way to B3, with payment due at handover." width="24%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/paid.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/paid.webp" alt="The paid order has arrived and can be repeated." width="24%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/verdict.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/verdict.webp" alt="Back in the game with a confirmed line." width="24%"></a>

[Player integration](apps/player/ordering/README.md) · [Cloud integration](apps/cloud/src/ordering/) · [Checkout, table map and order tests](tools/e2e/ordering/)

## The show Mac

A [Swift app](apps/mac/Sources/QuinaMusical/) starts and monitors a separate [Node.js show process](apps/show/night/main.ts). The operator can reopen the Mac window without interrupting playback. Before doors open, preflight checks the repertoire and connected devices. During a round the dashboard shows which part of the system needs attention.

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/mac-dashboard.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/mac-dashboard.webp" alt="Mac status window during a round, including audio, cloud and remote health." width="55%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/mac-preflight.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/mac-preflight.webp" alt="Preflight checklist and prepared repertoire checks." width="42%"></a>

**Sound and projection.** A flash and click help calibrate each projector against the PA. The remote panel shows battery level, disconnects and media-key alternatives.

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/mac-calibration.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/mac-calibration.webp" alt="Projector calibration with positive and negative delay adjustments." width="45%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/mac-remote.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/mac-remote.webp" alt="Wii remote connection, battery, vibration test and media keys." width="52%"></a>

### When the internet drops

The Mac plays from disk, keeps a local journal and drives the PA and projector. Bluetooth still works. The tablet can stay connected over the hotspot's local network. When 5G returns, the [cloud link](apps/cloud/laptop/) sends missing entries to the edition's [Durable Object](apps/cloud/src/game-room.ts). [Journal replay](apps/cloud/src/domain/ingest.ts) skips duplicates and stops at gaps or conflicts.

![The Mac runs local controls and output above the dashed line. Below it, Cloudflare syncs the plan and public feed, and Comandes serves orders.](https://quina-musical-2026.barrakudes.workers.dev/tour/venue.png)

[Editable Excalidraw drawing](https://quina-musical-2026.barrakudes.workers.dev/tour/venue.excalidraw) · [Venue wiring](docs/running-an-edition.md#venue-setup) · [Spare laptop takeover](docs/night-runbook.md#swap-to-the-spare-laptop) · [Signed Mac app](https://github.com/barrakudesbegur/quina-musical/releases/tag/mac-v0.1.82)

## Organizing the night

In **Admin**, organizers set the schedule, choose a card type and side for each round, group prizes by sponsor and decide when to reveal them. They can check the cards in play, configure ordering, send a message to players and print the presenters' cheat sheet. Winners' names and notes stay out of the public game feed.

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/setup.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/setup.webp" alt="Admin edition, repertoire, prize visibility and card types." width="49%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/round.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/round.webp" alt="Editing the line and full-card prize bundles for a round." width="49%"></a>

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/night.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/night.webp" alt="Game status and card ranges in play." width="49%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/sheet.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/sheet.webp" alt="Printable cheat sheet with the prizes for each round." width="49%"></a>

[Admin views and validation](apps/admin/README.md) · [2026 plan](data/editions/2026.plan.json) · [Preparing another edition](docs/running-an-edition.md)

## From playlists to hooks

The [playlist fetcher](tools/prep/playlist-fetcher/README.md) reads Spotify playlist metadata with SpotAPI and uses spotDL to download audio keyed by track ID. Reordering the playlist keeps existing downloads usable. Use only material you have permission to download and play. The recordings stay outside Git.

The [Python pipeline](tools/prep/prepare.py) combines overlapping pools, decodes audio to FLAC, checks source quality, estimates beats and downbeats, and separates drums, bass and vocals. Two 70-song pools shared five tracks in 2026. A song keeps the same ID in the mixer, printed cards and player app.

![Excalidraw diagram tracing playlist IDs into the audio pipeline and printed cards. Both paths meet when a song lands and a claim is checked.](https://quina-musical-2026.barrakudes.workers.dev/tour/preparation.png)

[Editable Excalidraw drawing](https://quina-musical-2026.barrakudes.workers.dev/tour/preparation.excalidraw) · [Pool builder](tools/prep/pools.py) · [Analysis](tools/prep/analyze.py) · [Stem separation](tools/prep/stems.py)

### The hook editor

A **hook** is the moment the room should recognize a song. In the upper waveform, mark a best hook, alternatives and reserves, then drag the lead-in to control how early the incoming track becomes audible. The lower timeline shows both decks, the effects and the drum against the same clock.

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/editor.webp"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/tour/editor-still.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/editor.webp" alt="Quina’s hook editor shows a moving playhead and compares two transitions into the marked hook." width="100%"></picture></a>

Press **T** to audition another mix, **R** to replay it after an edit and **X** to block that transition type for this hook. [Editor controls](apps/show/README.md#the-hook-editor) · [Transition renderer](apps/show/engine/src/transitions/lab.ts)

### Hear three transitions

The [planner](apps/show/engine/src/plan/planner.ts) works backwards from the incoming hook. The [Web Audio scheduler](apps/show/engine/src/audio/scheduler.ts) and projector share a landing time. As cards get closer to winning, the [phase model](apps/show/engine/src/game/phase.ts) intensifies the mix without changing the song order.

Three original instrumentals generated with Sound go through Quina’s mixer. Open each video to hear the transition as the drum stops.

| Mix with sound | What to listen for | Landing |
| --- | --- | --- |
| [Loop roll · 15s](https://quina-musical-2026.barrakudes.workers.dev/tour/R4.mp4) | The brass band breaks into rising triplets before a reggaeton beat drops in. | 124 → 98 BPM at 7.7s |
| [Brake · 13s](https://quina-musical-2026.barrakudes.workers.dev/tour/R5.mp4) | A dance-pop track winds down like a turntable, then the brass comes in. | 128 → 124 BPM at 7.5s |
| [Echo and build · 19s](https://quina-musical-2026.barrakudes.workers.dev/tour/R7.mp4) | The old beat echoes away. A drum roll builds on the incoming track's tempo. | 98 → 128 BPM at 13.5s |

## Printing the cards

The [card generator](apps/cards/README.md) makes the PDFs and the JSON used to check claims. Its [seeded draw](apps/cards/src/balance.ts) balances how often songs appear, prevents duplicate rows and limits how many songs cards share. The [duplex layout](apps/cards/src/print/sheets.ts) puts three cards on each A4 sheet so the cut stacks come out in number order.

**450 normal cards.** Both sides carry the same number and QR code. Flip the paper for games six to ten.

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/normal-1.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/normal-1.webp" alt="Front of normal card 1 for games one to five." width="49%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/normal-2.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/normal-2.webp" alt="Reverse of card 1 with the second pool of songs." width="49%"></a>

**348 special cards.** One side for *Desgraciat*, the other for *Especial*. These samples show the printed layout. Their QR codes open the public 2026 player.

<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/especial-1.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/especial-1.webp" alt="Front of special card 500 for the reverse round." width="49%"></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/tour/especial-2.webp"><img src="https://quina-musical-2026.barrakudes.workers.dev/tour/especial-2.webp" alt="Reverse of card 500 for the special round." width="49%"></a>

[Price posters, QR signs and sponsor artwork](tools/print/README.md) · [3D-printable trophies](tools/print/trophy/README.md) · [Rotate a trophy in 3D](https://quina-musical-trofeus.barrakudes.workers.dev/)

## Run locally

Use Node.js 26, npm and Git. Start in the root of a fresh clone. The preview needs a linked worktree to isolate its writes.

```sh
git worktree add --detach ../quina-demo HEAD
cd ../quina-demo
npm run setup:worktree
npm run preview
```

Open the printed `/console/?demo=openingIntro` URL. Try these paths on the same port.

| Path | Scene |
| --- | --- |
| `/console/?demo=estatChart` | Presenter controls and card progress |
| `/projector/?demo=finaleFall` | Three finalists drop out |
| `/player/?demo=desgraciatMany` | Follow multiple cards on a phone |
| `/admin/?demo=openingIntro#preparacio` | Inspect the plan with saving disabled |

Each demo replays its own [sample state](packages/ui/fixtures/states.ts). No login or music is required. A fresh clone lacks the printed catalogue and artwork, so some grids and covers appear empty. For a populated example, [open the hosted player demo](https://quina.barrakudesbegur.org/?demo=play).

Use `npm run dev` for development and `npm test` for the core suites. A full show needs separately prepared media. The [Playwright rehearsal](tools/e2e/show.spec.ts) follows one game across the screens. The [real-time rehearsal](tools/soak/README.md) also exercises outages, schedule drift and simulated phones.

[Event](docs/event.md) · [Night runbook](docs/night-runbook.md) · [Architecture decisions](docs/adr/) · [Development workflow](tools/git/ROLLOUT.md) · [2025 archive](legacy/2025/README.md) · [MIT license](LICENSE)
