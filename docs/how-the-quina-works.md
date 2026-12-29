# How the Quina works

This walkthrough follows the [2026 plan](../data/editions/2026.plan.json) for the night of 27 December in Begur. See [the event](event.md) for the rules and venue, [the project tour](../README.md) for videos and demos, or [the runbook](night-runbook.md) for setup and recovery.

## The game

A printed card has three rows of four songs. Players cover each song with a corn kernel when it counts. A full row wins a *línia*. A full card wins the round. The shout is «Quina!».

The two presenters share a tablet and a Wii remote. A volunteer at the Mac looks after sound and projection. Phones are optional. Scanning the card's QR code lets a player follow several cards without signing in.

## From doors to prizes

1. **Prepare the room.** Start a new game on the show Mac, check the wired PA, calibrate the projector and pair the tablet. Confirm that the spare laptop has the same media.
2. **Open the doors.** Interval music plays. Volunteers sell cards at the bar and enter the numbers in «Cartrons venuts» on the console. The engine uses the cards in play to estimate how close the room is to a win.
3. **Welcome everyone.** «Començar la nit» opens the welcome. The presenters explain the rules and advance to «Premis de la Quina 1» to introduce the prizes and sponsors.
4. **Shuffle.** «Barreja» sends the covers spinning into the drum. For ordinary rounds the engine [checks candidate orders for tied first wins](../apps/show/engine/src/game/shuffle.ts) among the registered cards, with a limit on retries. Once play starts, the order is fixed. Keep the resume code private.
5. **Play.** The next song counts when the drum stops on its hook. The presenters can let the mix advance automatically, lower the music with «Parlem», hold the song with «Aguanta» or step back with «Enrere».
6. **Check a claim.** When someone shouts, the presenter opens the number pad. No new song can count while it is open. Enter every claim for that song, then use «Comprovar» and reveal the results to the room. The [check](../apps/show/engine/src/game/check.ts) uses the songs that counted.
7. **Celebrate.** Record the winning card. After a line, play continues for the full card. After a full card, take a break before introducing the next round. Winners' names and notes stay private.

## Two sides and two special rounds

The five normal rounds on side one come first. Then comes the **Quina del Desgraciat**, played on special cards. Everyone starts standing. A song on your card takes you out. If a song would eliminate every remaining card, they all stay in. The last card standing wins.

Players turn the normal cards over for five more rounds. The **Quina Especial** closes the game on the second side of the special cards. The presenters thank the sponsors and explain how to collect the prizes.

If connectivity drops, keep running the show locally. If the Mac fails, follow the [takeover procedure](night-runbook.md#swap-to-the-spare-laptop).

## Where to read more

| Read | For |
|---|---|
| [event.md](event.md) | Who runs the night and what they need |
| [requirements/game-rules.md](requirements/game-rules.md) | Rounds, cards in play, Claims and the Check, ties, winners, prizes and sponsors |
| [requirements/songs-and-cards.md](requirements/songs-and-cards.md) | The Pool and its size, Hooks, song preparation and quality, card types, printing, prices and the QR |
| [requirements/show-and-music.md](requirements/show-and-music.md) | The Shuffle and the drum, transitions, Phase and Heat, the presenters' actions, the Interval, the night's running order |
| [requirements/screens.md](requirements/screens.md) | The projector, the console, the player app, Admin, the cheat sheet and the Wii remote |
| [requirements/operations.md](requirements/operations.md) | Where things run, the public feed's privacy, Plan B and fallbacks, the free tier, storage, rehearsals |
| [GLOSSARY.md](../GLOSSARY.md) | The words to use |
| [decision-log.md](decision-log.md) | Why each rule is the way it is, and what it replaced |
| [status.md](status.md) | Where each area stands |
| [open-questions.md](open-questions.md) | Open decisions and current defaults |
| [adr/](adr) | [The Queue decides](adr/0001-queue-decides-drum-reveals.md), [audio and drum may split](adr/0002-audio-and-drum-may-run-on-different-devices.md), [the cloud owns the Game](adr/0003-cloud-owns-the-game-laptop-owns-playback.md) |
| [timeline.md](timeline.md), [night-runbook.md](night-runbook.md) | The dates, and the steps on the night |
