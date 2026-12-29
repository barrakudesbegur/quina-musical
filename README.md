# Quina Musical

**Live music bingo in Begur, Catalonia.** Every December, Barrakudes hosts a game in a tent on the town square. Two presenters run the night in Catalan. One Mac mixes the songs, checks paper cards and times the projector animations to the beat, even when the internet drops.

<a href="https://quina-musical-2026.barrakudes.workers.dev/showcase/mixes.mp4"><picture><source media="(prefers-reduced-motion: reduce)" type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/R4-still.jxl"><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/png/R4-still.png"><source type="image/avif" srcset="https://quina-musical-2026.barrakudes.workers.dev/animation/R4.avif"><img width="100%" src="https://quina-musical-2026.barrakudes.workers.dev/jxl/R4.jxl" alt="Plaça Major spins off the drum into the history row and Ritme de mar lands under the pointer. Play the mix with sound."></picture></a>

<a href="https://quina-musical-2026.barrakudes.workers.dev/showcase/mixes.mp4"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/play.jxl"><img width="520" src="https://quina-musical-2026.barrakudes.workers.dev/png/play.png" alt="Play all three DJ transitions with sound in one 35-second video"></picture></a>

[Try the player on your phone](https://quina.barrakudesbegur.org/?demo=play) · [Run locally](#run-locally) · [2026 release](https://github.com/barrakudesbegur/quina-musical/releases/tag/2026)

[The event](docs/event.md) · [Projector](#on-the-projector) · [Console](#the-presenters-console) · [Player](#playing-on-a-phone) · [Comandes](#ordering-from-the-bar) · [Mac](#the-show-mac) · [Admin](#organizing-the-night) · [Music and hooks](#from-playlists-to-hooks) · [Printed cards](#printing-the-cards) · [Posters](#posters-and-table-signs) · [Trophies](#twelve-trophies)

## How to play

Each paper card has three rows of four songs. Cover a song with a corn kernel when you hear it. Fill a row and call **«Línia!»**. Fill the whole card and shout **«Quina!»**. The presenters enter your number, you read out the songs and the room watches the check.

In [2026](data/editions/2026.plan.json) the first five games used one side of the normal card. Then came *Quina del Desgraciat* on the special card. Players turned their normal cards over for five more games before the *Quina Especial* closed the night.

**12 rounds · 135 songs · 798 printed cards**

[Meet the organizers and see how the event works](docs/event.md) or [follow the night from setup to prizes](docs/how-the-quina-works.md).

*The captures show separate demos. The song covers were created for this tour. The sample businesses use fictional names and logos. The orange [Barrakudes mark](packages/ui/assets/brand/barrakudes-sticker.svg) belongs to the organizers.*

## On the projector

**Doors open.** The projector shows which cards play each round and a QR code for the public player. The hosts have the opening script and prize list on their console.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/doors.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/doors.jxl"><img width="54%" src="https://quina-musical-2026.barrakudes.workers.dev/png/doors.png" alt="The projector explains the two card types and shows the public player QR code."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/intro.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/intro.jxl"><img width="44%" src="https://quina-musical-2026.barrakudes.workers.dev/png/intro.png" alt="The opening prize list and sound effects on the console."></picture></a>

**Shuffle and suspense.** A wall of covers folds into a drum. The [shuffle](apps/show/engine/src/game/shuffle.ts) checks for tied first wins among the cards in play and fixes the order before the first song. When a presenter holds the next transition open, the [Trio](apps/show/engine/src/plan/trio.ts) can jump between three songs before revealing the one that counts.

<a href="https://quina-musical-2026.barrakudes.workers.dev/art/shuffle.mp4"><picture><source media="(prefers-reduced-motion: reduce)" type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/shuffle-still.jxl"><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/png/shuffle-still.png"><source type="image/avif" srcset="https://quina-musical-2026.barrakudes.workers.dev/animation/shuffle.avif"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/jxl/shuffle.jxl" alt="Song tiles spiral into the rotating drum."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/trio.jxl"><picture><source media="(prefers-reduced-motion: reduce)" type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/trio-still.jxl"><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/png/trio-still.png"><source type="image/avif" srcset="https://quina-musical-2026.barrakudes.workers.dev/animation/trio.avif"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/jxl/trio.jxl" alt="The drum opens into three contenders. The gold frame jumps between them and the other two fall away."></picture></a>

**Checking a claim.** The whole card stays on screen. For a line on #123, the projector dims the other two rows as the hosts check four songs. For a full card on #57, they check all twelve.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/check.jxl"><picture><source media="(prefers-reduced-motion: reduce)" type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/check-still.jxl"><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/png/check-still.png"><source type="image/avif" srcset="https://quina-musical-2026.barrakudes.workers.dev/animation/check.avif"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/jxl/check.jxl" alt="Four tracks on card 123 turn green before the Línia celebration."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/bingo.jxl"><picture><source media="(prefers-reduced-motion: reduce)" type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/bingo-still.jxl"><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/png/bingo-still.png"><source type="image/avif" srcset="https://quina-musical-2026.barrakudes.workers.dev/animation/bingo.avif"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/jxl/bingo.jxl" alt="All twelve covers on card 57 are checked in sequence before the Quina celebration."></picture></a>

**Prizes and sponsors.** The winning round’s sponsors appear with the confetti. Their [die-cut logos](tools/logos/README.md) scroll under the break timer, then the next round’s sponsors take the stage.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/gold.jxl"><picture><source media="(prefers-reduced-motion: reduce)" type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/gold-still.jxl"><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/png/gold-still.png"><source type="image/avif" srcset="https://quina-musical-2026.barrakudes.workers.dev/animation/gold.avif"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/jxl/gold.jxl" alt="Quina confetti and sponsor stickers give way to the interval countdown."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/interval.jxl"><picture><source media="(prefers-reduced-motion: reduce)" type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/interval-still.jxl"><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/png/interval-still.png"><source type="image/avif" srcset="https://quina-musical-2026.barrakudes.workers.dev/animation/interval.avif"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/jxl/interval.jxl" alt="The sponsor wall gives way to the next round’s introduction."></picture></a>

**Turn the card.** Before the sixth normal game, the projector and phones show everyone which side to play.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/turn.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/turn.jxl"><img width="77%" src="https://quina-musical-2026.barrakudes.workers.dev/png/turn.png" alt="Gireu el cartró reminds everyone to turn the paper over for games six to ten."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/flip.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/flip.jxl"><img width="20%" src="https://quina-musical-2026.barrakudes.workers.dev/png/flip.png" alt="The same turn reminder on a phone above the sponsor wall."></picture></a>

**Last card standing.** In *Quina del Desgraciat* a match knocks you out. If a song would eliminate every remaining card, everyone still standing survives it. Each finalist gets a dancing character under the spotlights. Watch eight dance in time, then five, until card 57 wins. [Play the 16-second projector clip with sound](https://quina-musical-2026.barrakudes.workers.dev/film/desgraciat.mp4). The phone shows a separate four-card game.

<a href="https://quina-musical-2026.barrakudes.workers.dev/film/desgraciat.mp4"><picture><source media="(prefers-reduced-motion: reduce)" type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/finale-still.jxl"><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/png/finale-still.png"><source type="image/avif" srcset="https://quina-musical-2026.barrakudes.workers.dev/animation/finale.avif"><img width="79%" src="https://quina-musical-2026.barrakudes.workers.dev/jxl/finale.jxl" alt="Eight numbered characters dance in time. Three drop out, five keep dancing and card 57 wins. Play the full projector clip with sound."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/stand.jxl"><picture><source media="(prefers-reduced-motion: reduce)" type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/stand-still.jxl"><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/png/stand-still.png"><source type="image/avif" srcset="https://quina-musical-2026.barrakudes.workers.dev/animation/stand.avif"><img width="18%" src="https://quina-musical-2026.barrakudes.workers.dev/jxl/stand.jxl" alt="In the phone demo the matching cards sit down one after another."></picture></a>

[Stage renderer](apps/stage/README.md) · [Drum physics](packages/rules/drum-motion.ts) · [Animation catalogue](packages/ui/ANIMATIONS.md) · [Shuffle with sound](https://quina-musical-2026.barrakudes.workers.dev/art/shuffle.mp4)

## The presenters' console

The tablet keeps the next cue under the presenter's thumb. **Parlem** lowers the music for speech. **Aguanta** holds the current song. **Següent** moves on. The Wii remote can trigger the main action while the host holds a microphone.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/console.jxl"><picture><source media="(prefers-reduced-motion: reduce)" type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/console-still.jxl"><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/png/console-still.png"><source type="image/avif" srcset="https://quina-musical-2026.barrakudes.workers.dev/animation/console.avif"><img width="100%" src="https://quina-musical-2026.barrakudes.workers.dev/jxl/console.jxl" alt="The tablet cycles through card progress, sound effects, song search and the claim keypad."></picture></a>

**Guió de la nit.** The [2026 schedule](data/editions/2026.plan.json) starts with card sales at 5:00 pm and a welcome at 6:00 pm. A ten-minute break follows *Desgraciat*. The target finish is 10:00 pm. The console updates the forecast as the hosts play and shows how Auto adjusts the pace. During a break the hosts get music controls and the next introduction.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/time.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/time.jxl"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/png/time.png" alt="Guió de la nit shows all twelve rounds from 6:00 pm, a ten-minute break after Desgraciat and the planned 10:00 pm finish."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/intermission.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/intermission.jxl"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/png/intermission.png" alt="Break music controls and reminders for the next round."></picture></a>

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/forecast.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/forecast.jxl"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/png/forecast.png" alt="Presenter-only view of upcoming songs and possible winners."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/settings.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/settings.jxl"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/png/settings.png" alt="Cards sold, sound levels, celebrations and automatic sound settings."></picture></a>

**Handling a claim.** Open the keypad to stop another song from counting. Queue every caller for that landing and reveal their cards one track at a time. The hosts can review a disputed result and record who has collected each prize.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/pad.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/pad.jxl"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/png/pad.png" alt="Entering card number 123 on the claim keypad."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/claim.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/claim.jxl"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/png/claim.png" alt="Revealing a claimed line while another caller waits."></picture></a>

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/guide.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/guide.jxl"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/png/guide.png" alt="The presenters’ guide explains how to handle simultaneous claims."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/winners.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/winners.jxl"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/png/winners.png" alt="Demo winner register with prize collection and private notes fields."></picture></a>

The optional *Futur* tab shows the hosts upcoming songs and likely wins. In the reverse round the hosts check the numbers of the people still standing before sending the finalists to the projector.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/finalists.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/finalists.jxl"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/png/finalists.png" alt="Finalist selection with standing card numbers and a manual keypad."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/c-final.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/c-final.jxl"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/png/c-final.png" alt="The host sees who is left and can add a late finalist."></picture></a>

[Console source](apps/console/) · [Claim rules](apps/show/engine/src/game/check.ts) · [Wii controls](apps/mac/supervisor/wii/)

## Playing on a phone

One phone can follow a whole table’s cards without an account or installation. On the first visit, hand-drawn arrows show where to scan a QR code or type a card number. Once you add cards, **Toca per veure’l!** points out how to open one.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/first-card.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/first-card.jxl"><img width="32%" src="https://quina-musical-2026.barrakudes.workers.dev/png/first-card.png" alt="The first-run arrows point to Escanejar el QR and Escriure el número."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/open-card.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/open-card.jxl"><img width="32%" src="https://quina-musical-2026.barrakudes.workers.dev/png/open-card.png" alt="Toca per veure’l points to a card the player can open."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/preferences.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/preferences.jxl"><img width="32%" src="https://quina-musical-2026.barrakudes.workers.dev/png/preferences.png" alt="Ajustos lists saved cards, their order, sound and three levels of animation."></picture></a>

In **Ajustos**, drag the cards into seating order, rename them or remove one. Choose a colour and symbol to match each paper sticker. Sound and [motion](apps/player/README.md#smooth-on-any-phone-25-dec-2026) have separate controls, so you can keep the alerts and turn down the animations.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/add.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/add.jxl"><img width="24%" src="https://quina-musical-2026.barrakudes.workers.dev/png/add.png" alt="Add a card by number and choose its marker."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/player.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/player.jxl"><img width="24%" src="https://quina-musical-2026.barrakudes.workers.dev/png/player.png" alt="Two active cards with different markers and a third waiting for its round."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/card.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/card.jxl"><img width="24%" src="https://quina-musical-2026.barrakudes.workers.dev/png/card.png" alt="Expanded card 57 with a star on each matching song."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/live.jxl"><picture><source media="(prefers-reduced-motion: reduce)" type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/live-still.jxl"><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/png/live-still.png"><source type="image/avif" srcset="https://quina-musical-2026.barrakudes.workers.dev/animation/live.avif"><img width="24%" src="https://quina-musical-2026.barrakudes.workers.dev/jxl/live.jxl" alt="The phone drum lands and adds a track to the history."></picture></a>

The phone lights up when one of your songs lands. Open **Info** to see how the schedule has shifted, check the prizes or follow the break countdown.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/match.jxl"><picture><source media="(prefers-reduced-motion: reduce)" type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/match-still.jxl"><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/png/match-still.png"><source type="image/avif" srcset="https://quina-musical-2026.barrakudes.workers.dev/animation/match.avif"><img width="24%" src="https://quina-musical-2026.barrakudes.workers.dev/jxl/match.jxl" alt="A matching song lights up the player’s cards."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/schedule.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/schedule.jxl"><img width="24%" src="https://quina-musical-2026.barrakudes.workers.dev/png/schedule.png" alt="The player timetable starts with card sales at 5:00 pm and the welcome at 6:00 pm."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/prizes.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/prizes.jxl"><img width="24%" src="https://quina-musical-2026.barrakudes.workers.dev/png/prizes.png" alt="Line and full-card prizes for the current game."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/heat.jxl"><picture><source media="(prefers-reduced-motion: reduce)" type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/heat-still.jxl"><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/png/heat-still.png"><source type="image/avif" srcset="https://quina-musical-2026.barrakudes.workers.dev/animation/heat.avif"><img width="24%" src="https://quina-musical-2026.barrakudes.workers.dev/jxl/heat.jxl" alt="The lights cool down as the round gives way to the break."></picture></a>

[Try the live demo](https://quina.barrakudesbegur.org/?demo=live) · [Player source](apps/player/) · [Public feed](apps/cloud/src/domain/projection.ts)

## Ordering from the bar

**At the table.** Tap **Barra** in the player to order through [Comandes](https://github.com/barrakudesbegur/comandes). Choose drinks, snacks or extra cards, then pick collection or delivery. A table QR code fills in the destination. You can also choose it on the map. Customers can pay by phone or at handover when enabled. Follow an order for water and popcorn to **B3**, with **€2.50** due on delivery.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/menu.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/menu.jxl"><img width="24%" src="https://quina-musical-2026.barrakudes.workers.dev/png/menu.png" alt="Bar menu and prices."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/options.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/options.jxl"><img width="24%" src="https://quina-musical-2026.barrakudes.workers.dev/png/options.png" alt="Choosing a soft drink variant."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/basket.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/basket.jxl"><img width="24%" src="https://quina-musical-2026.barrakudes.workers.dev/png/basket.png" alt="Basket with table delivery or pickup."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/tables.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/tables.jxl"><img width="24%" src="https://quina-musical-2026.barrakudes.workers.dev/png/tables.png" alt="Venue map with selectable tables A1 to E5."></picture></a>

**At the bar.** The tablet lists tickets oldest first, with **order 1** for B3 at the front. The right column totals the items to prepare and lists orders ready for pickup or delivery. **Lliurar** sends a delivery straight from the tablet. For the waiter example below, staff open ticket 1 and mark it **Llest** so someone can pick it up.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/staff-bar.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/staff-bar.jxl"><img width="100%" src="https://quina-musical-2026.barrakudes.workers.dev/png/staff-bar.png" alt="Comandes on the bar tablet. Ticket 1 for B3 is first in the queue. The side panel totals the items to prepare and lists ready orders."></picture></a>

**On the way to B3.** The 2026 crew ran service from the bar tablet. The [staff app](https://github.com/barrakudesbegur/comandes/tree/main/apps/member) also lets waiters claim deliveries from their phones. In **Per portar**, their own tables come first. They can select several orders and tap **M’ho emporto** so the rest of the team sees who has them.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/staff-choose.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/staff-choose.jxl"><img width="24%" src="https://quina-musical-2026.barrakudes.workers.dev/png/staff-choose.png" alt="In Per portar the waiter selects order 1 for table B3 and taps M’ho emporto."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/staff-route.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/staff-route.jxl"><img width="24%" src="https://quina-musical-2026.barrakudes.workers.dev/png/staff-route.png" alt="Les que portes highlights B3 on the table map and shows €2.50 still due."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/staff-handover.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/staff-handover.jxl"><img width="24%" src="https://quina-musical-2026.barrakudes.workers.dev/png/staff-handover.png" alt="Cobrar la comanda 1 offers payment methods for the outstanding €2.50."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/staff-change.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/staff-change.jxl"><img width="24%" src="https://quina-musical-2026.barrakudes.workers.dev/png/staff-change.png" alt="The cash calculator shows €2.50 change from €5 and a button to confirm payment."></picture></a>

The map highlights B3. **Cobrar** shows the amount still due. The customer hands over €5, so the waiter gives back €2.50 and confirms the cash payment.

**Back on the player’s phone.** Order 1 moves through **Rebuda**, **Llesta**, **De camí** and **Lliurada**. The receipt shows **Pagada**. The player can order the same again or return to the game.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/ticket.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/ticket.jxl"><img width="24%" src="https://quina-musical-2026.barrakudes.workers.dev/png/ticket.png" alt="The bar has received the order."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/delivery.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/delivery.jxl"><img width="24%" src="https://quina-musical-2026.barrakudes.workers.dev/png/delivery.png" alt="The order is on its way to B3, with payment due at handover."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/paid.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/paid.jxl"><img width="24%" src="https://quina-musical-2026.barrakudes.workers.dev/png/paid.png" alt="The paid order has arrived and can be repeated."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/verdict.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/verdict.jxl"><img width="24%" src="https://quina-musical-2026.barrakudes.workers.dev/png/verdict.png" alt="Back in the game with a confirmed line."></picture></a>

The player screens use the [local Comandes mock](tools/comandes-mock/). The staff screens replay the example in the Comandes app with sample orders.

[Bar queue](https://github.com/barrakudesbegur/comandes/tree/main/apps/member/src/features/bar) · [Waiter view](https://github.com/barrakudesbegur/comandes/blob/main/apps/member/src/features/orders/DeliverScreen.tsx) · [Player integration](apps/player/ordering/README.md) · [Cloud integration](apps/cloud/src/ordering/) · [Checkout, table map and order tests](tools/e2e/ordering/)

## The show Mac

A [Swift app](apps/mac/Sources/QuinaMusical/) starts and monitors a separate [Node.js show process](apps/show/night/main.ts). The operator can reopen the Mac window without interrupting playback. Before doors open, preflight checks the repertoire and connected devices. During a round the dashboard shows which part of the system needs attention.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/mac-dashboard.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/mac-dashboard.jxl"><img width="55%" src="https://quina-musical-2026.barrakudes.workers.dev/png/mac-dashboard.png" alt="Mac status window during a round, including audio, cloud and remote health."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/mac-preflight.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/mac-preflight.jxl"><img width="42%" src="https://quina-musical-2026.barrakudes.workers.dev/png/mac-preflight.png" alt="Preflight checklist and prepared repertoire checks."></picture></a>

**Sound and projection.** A flash and click help calibrate each projector against the PA. The remote panel shows battery level, disconnects and media-key alternatives.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/mac-calibration.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/mac-calibration.jxl"><img width="45%" src="https://quina-musical-2026.barrakudes.workers.dev/png/mac-calibration.png" alt="Projector calibration with positive and negative delay adjustments."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/mac-remote.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/mac-remote.jxl"><img width="52%" src="https://quina-musical-2026.barrakudes.workers.dev/png/mac-remote.png" alt="Wii remote connection, battery, vibration test and media keys."></picture></a>

### When the internet drops

The Mac plays from disk, keeps a local journal and drives the PA and projector. Bluetooth still works. The tablet can stay connected over the hotspot's local network. When 5G returns, the [cloud link](apps/cloud/laptop/) sends missing entries to the edition's [Durable Object](apps/cloud/src/game-room.ts). [Journal replay](apps/cloud/src/domain/ingest.ts) skips duplicates and stops at gaps or conflicts.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/venue.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/venue.jxl"><img width="100%" src="https://quina-musical-2026.barrakudes.workers.dev/tour/venue.png" alt="The Mac runs local controls and output above the dashed line. Below it, Cloudflare syncs the plan and public feed, and Comandes serves orders."></picture></a>

[Editable Excalidraw drawing](https://quina-musical-2026.barrakudes.workers.dev/tour/venue.excalidraw) · [Venue wiring](docs/running-an-edition.md#venue-setup) · [Spare laptop takeover](docs/night-runbook.md#swap-to-the-spare-laptop) · [Signed Mac app](https://github.com/barrakudesbegur/quina-musical/releases/tag/mac-v0.1.82)

## Organizing the night

In **Admin**, organizers set the schedule, choose a card type and side for each round, group prizes by sponsor and decide when to reveal them. They can check the cards in play, configure ordering, send a message to players and print the presenters' cheat sheet. Winners' names and notes stay out of the public game feed.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/setup.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/setup.jxl"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/png/setup.png" alt="Admin edition, repertoire, prize visibility and card types."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/round.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/round.jxl"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/png/round.png" alt="Editing the line and full-card prize bundles for a round."></picture></a>

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/night.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/night.jxl"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/png/night.png" alt="Game status and card ranges in play."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/sheet.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/sheet.jxl"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/png/sheet.png" alt="Printable cheat sheet with the prizes for each round."></picture></a>

[Admin views and validation](apps/admin/README.md) · [2026 plan](data/editions/2026.plan.json) · [Preparing another edition](docs/running-an-edition.md)

## From playlists to hooks

The [playlist fetcher](tools/prep/playlist-fetcher/README.md) reads Spotify playlist metadata with SpotAPI and uses spotDL to download audio keyed by track ID. Reordering the playlist keeps existing downloads usable. Use only material you have permission to download and play. The recordings stay outside Git.

The [Python pipeline](tools/prep/prepare.py) combines overlapping pools, decodes audio to FLAC, checks source quality, estimates beats and downbeats, and separates drums, bass and vocals. Two 70-song pools shared five tracks in 2026. A song keeps the same ID in the mixer, printed cards and player app.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/preparation.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/preparation.jxl"><img width="100%" src="https://quina-musical-2026.barrakudes.workers.dev/tour/preparation.png" alt="Excalidraw diagram tracing playlist IDs into the audio pipeline and printed cards. Both paths meet when a song lands and a claim is checked."></picture></a>

[Editable Excalidraw drawing](https://quina-musical-2026.barrakudes.workers.dev/tour/preparation.excalidraw) · [Pool builder](tools/prep/pools.py) · [Analysis](tools/prep/analyze.py) · [Stem separation](tools/prep/stems.py)

### The hook editor

A **hook** is the moment the room should recognize a song. In the upper waveform, mark a best hook, alternatives and reserves, then drag the lead-in to control how early the incoming track becomes audible. The lower timeline shows both decks, the effects and the drum against the same clock.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/editor.jxl"><picture><source media="(prefers-reduced-motion: reduce)" type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/editor-still.jxl"><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/png/editor-still.png"><source type="image/avif" srcset="https://quina-musical-2026.barrakudes.workers.dev/animation/editor.avif"><img width="100%" src="https://quina-musical-2026.barrakudes.workers.dev/jxl/editor.jxl" alt="Quina’s hook editor shows a moving playhead and compares two transitions into the marked hook."></picture></a>

Press **T** to audition another mix, **R** to replay it after an edit and **X** to block that transition type for this hook. [Editor controls](apps/show/README.md#the-hook-editor) · [Transition renderer](apps/show/engine/src/transitions/lab.ts)

### Hear three transitions

The [planner](apps/show/engine/src/plan/planner.ts) works backwards from the incoming hook. The [Web Audio scheduler](apps/show/engine/src/audio/scheduler.ts) and projector share a landing time. As cards get closer to winning, the [phase model](apps/show/engine/src/game/phase.ts) intensifies the mix without changing the song order.

Three original instrumentals generated with Sound go through Quina’s mixer in one continuous demo. Watch the drum stop on each new hook.

<a href="https://quina-musical-2026.barrakudes.workers.dev/showcase/mixes.mp4"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/play.jxl"><img width="520" src="https://quina-musical-2026.barrakudes.workers.dev/png/play.png" alt="Play all three DJ transitions with sound in one 35-second video"></picture></a>

| Transition | What to listen for | New song lands |
| --- | --- | --- |
| Loop roll | The brass band breaks into rising triplets before the reggaeton beat drops in. | 7.7s · 124 → 98 BPM |
| Echo and build | The beat echoes away. A drum roll builds at the incoming track’s tempo. | 21.3s · 98 → 128 BPM |
| Brake | The dance track slows like a turntable winding down, then the brass comes back. | 28.8s · 128 → 124 BPM |

## Printing the cards

The [card generator](apps/cards/README.md) makes the PDFs and the JSON used to check claims. Its [seeded draw](apps/cards/src/balance.ts) balances how often songs appear, prevents duplicate rows and limits how many songs cards share. The [duplex layout](apps/cards/src/print/sheets.ts) puts three cards on each A4 sheet so the cut stacks come out in number order.

**450 normal cards.** Both sides carry the same number and QR code. Flip the paper for games six to ten.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/normal-1.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/normal-1.jxl"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/png/normal-1.png" alt="Front of normal card 1 for games one to five."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/normal-2.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/normal-2.jxl"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/png/normal-2.png" alt="Reverse of card 1 with the second pool of songs."></picture></a>

**348 special cards.** One side for *Desgraciat*, the other for *Especial*. These samples show the printed layout. Their QR codes open the public 2026 player.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/especial-1.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/especial-1.jxl"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/png/especial-1.png" alt="Front of special card 500 for the reverse round."></picture></a>
<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/especial-2.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/especial-2.jxl"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/png/especial-2.png" alt="Reverse of card 500 for the special round."></picture></a>

## Posters and table signs

At the bar, one [price poster](tools/print/prices/README.md) lists drinks and snacks. The other shows how the normal card gets €1.50 cheaper after each regular round. These are the 2026 designs.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/bar-menu.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/bar-menu.jxl"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/png/bar-menu.png" alt="Bar poster with illustrated drinks, snacks and a demo QR code"></picture></a> <a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/card-prices.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/card-prices.jxl"><img width="49%" src="https://quina-musical-2026.barrakudes.workers.dev/png/card-prices.png" alt="Card poster with the falling price of a normal card and the fixed special price"></picture></a>

The [table signs](tools/print/qr/README.md) read both ways across the table. The QR codes in the bar poster and the B3 sign open player demos. Each [sponsor poster](tools/print/logos/README.md) gives one business a full sheet. The examples below use the same fictional logos as the projector.

<a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/table-b3.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/table-b3.jxl"><img width="19%" src="https://quina-musical-2026.barrakudes.workers.dev/png/table-b3.png" alt="Table B3 card with a demo QR code readable from both sides"></picture></a> <a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/partner-posters.jxl"><picture><source media="(prefers-reduced-motion: reduce)" type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/partner-poster.jxl"><source media="(prefers-reduced-motion: reduce)" srcset="https://quina-musical-2026.barrakudes.workers.dev/png/partner-poster.png"><source type="image/avif" srcset="https://quina-musical-2026.barrakudes.workers.dev/animation/partner-posters.avif"><img width="39%" src="https://quina-musical-2026.barrakudes.workers.dev/jxl/partner-posters.jxl" alt="Five fictional sponsor posters, each printed on a separate sheet"></picture></a> <a href="https://quina-musical-2026.barrakudes.workers.dev/jxl/parking.jxl"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/parking.jxl"><img width="39%" src="https://quina-musical-2026.barrakudes.workers.dev/png/parking.png" alt="Reserved parking sign for the association on 27 December"></picture></a>

[How the print files are generated](tools/print/README.md)

## Twelve trophies

When winners collect their prizes, they return the trophy and show their winning card. The ten numbered globes are for the regular rounds. The sad face is for *Desgraciat* and the star is for *Especial*.

<a href="https://quina-musical-trofeus.barrakudes.workers.dev/"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/trophies-0.jxl"><img width="100%" src="https://quina-musical-2026.barrakudes.workers.dev/png/trophies-0.png" alt="Gold disco-ball trophies for rounds 1, 2, 3 and 4"></picture></a>

<a href="https://quina-musical-trofeus.barrakudes.workers.dev/"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/trophies-1.jxl"><img width="100%" src="https://quina-musical-2026.barrakudes.workers.dev/png/trophies-1.png" alt="Trophies for rounds 5, 6, 7 and 8 with three figures holding up each globe"></picture></a>

<a href="https://quina-musical-trofeus.barrakudes.workers.dev/"><picture><source type="image/jxl" srcset="https://quina-musical-2026.barrakudes.workers.dev/jxl/trophies-2.jxl"><img width="100%" src="https://quina-musical-2026.barrakudes.workers.dev/png/trophies-2.png" alt="Trophies for rounds 9 and 10, the sad face for Desgraciat and the star for Especial"></picture></a>

Each design has three figures supporting a gold disco ball on a black record base. The number or symbol repeats on three sides so people around the table can see it. These renders use the [released 3D models](https://github.com/barrakudesbegur/quina-musical/releases/tag/trophies-v1.1.0).

[Rotate the trophies in 3D](https://quina-musical-trofeus.barrakudes.workers.dev/) · [Print and assembly guide](tools/print/trophy/README.md) · [Model generator](tools/print/trophy/sculpture.py)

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
