# Quina Musical

**Live music bingo in Begur, Catalonia.** Every December, Barrakudes hosts a town-wide game in a tent on the square. One Mac mixes the songs, times the projector animations and checks paper cards. The show keeps running even if the venue loses its internet connection.

[![Eight numbered cards take the stage in the last-card-standing round. Play the silent finale clip.](https://quina-musical-2026.barrakudes.workers.dev/projector.png)](https://quina-musical-2026.barrakudes.workers.dev/finale.mp4)

[Watch the shuffle with sound · 9s](https://quina-musical-2026.barrakudes.workers.dev/shuffle.mp4) · [Watch the finale · 7s, silent](https://quina-musical-2026.barrakudes.workers.dev/finale.mp4) · [Try the phone demo](https://quina.barrakudesbegur.org/?demo=play) · [Run locally](#run-locally)

Players mark songs on a 12-song card with corn kernels. Fill a row to win a *línia*. Fill the card and shout *Quina!* In the round pictured above, *Quina del Desgraciat*, the rules flip. A match knocks you out. The last card standing wins.

**[2026 edition](https://github.com/barrakudesbegur/quina-musical/releases/tag/2026)** · [12 rounds](data/editions/2026.plan.json) · [135 songs](data/repertoires/2026/songs.json) · [798 printed cards](data/repertoires/2026.json)

## Running a round

- **On stage,** two presenters start the shuffle from a tablet or Wii remote. They can lower the music to talk, hold a song, build suspense or let the next mix start automatically.
- **On the projector,** a spinning drum stops as the next song's hook hits. That instant is when the song counts. When someone calls a win, the hosts enter the card number and [check it one song at a time](https://quina.barrakudesbegur.org/projector/?demo=checkAuto).
- **At the tables,** players scan a QR code to follow multiple cards without an account. They can give each card a colour and symbol, browse prizes and order from the bar through [Comandes](apps/player/ordering/README.md).

<a href="https://quina-musical-2026.barrakudes.workers.dev/console.png"><img alt="Presenter console with eight finalists, the next track, countdown and controls for speaking, holding and advancing" src="https://quina-musical-2026.barrakudes.workers.dev/console.png" width="74%"></a>
<a href="https://quina.barrakudesbegur.org/?demo=play"><img alt="Player app highlighting a matching song on one of three cards" src="https://quina-musical-2026.barrakudes.workers.dev/player.png" width="23%"></a>

*Two demo scenes in Catalan. The tablet shows the eight finalists. The phone shows a regular round. [Barrakudes characters](brand/ninos/) stand in for album artwork in the captures.*

## Hear the mixer

The [transition planner](apps/show/engine/src/plan/planner.ts) works backwards from the beat where the next hook must land. It gives the [audio scheduler](apps/show/engine/src/audio/scheduler.ts) and the [drum motion](packages/rules/drum-motion.ts) the same deadline. As more cards approach a win, the [game engine](apps/show/engine/src/game/phase.ts) raises the intensity of the mix. The song order stays fixed.

Compare three runs through the mixer. Bach starts at 120 BPM. Mozart arrives **eight seconds in** at 144 BPM every time.

| Listen · 15s each | What to listen for |
| --- | --- |
| [Echo freeze](https://quina-musical-2026.barrakudes.workers.dev/echo.mp3) | The last beat keeps echoing after the outgoing deck cuts out. |
| [Loop roll](https://quina-musical-2026.barrakudes.workers.dev/roll.mp3) | A short slice repeats faster and climbs in pitch. |
| [Brake](https://quina-musical-2026.barrakudes.workers.dev/brake.mp3) | The outgoing track slows like a turntable winding down. |

These are new synthesized excerpts from public-domain scores of [Bach's Prelude in C, BWV 846](https://imslp.org/wiki/Prelude_and_Fugue_in_C_major,_BWV_846_%28Bach,_Johann_Sebastian%29) (Kroll, 1866) and [Mozart's *Eine kleine Nachtmusik*, K. 525](https://imslp.org/wiki/Eine_kleine_Nachtmusik,_K.525_%28Mozart,_Wolfgang_Amadeus%29) (*Mozarts Werke*, series XIII, no. 9, 1883).

## What if the internet goes down?

The Mac keeps playing from disk. Its [Node.js show process](apps/show/night/main.ts) runs the game, audio and local relay independently of the [Swift app](apps/mac/Sources/QuinaMusical/). The Wii remote connects over Bluetooth. The tablet needs only the local network.

```mermaid
flowchart TD
    Tablet[Presenter tablet] -->|Local network| Mac[Show Mac]
    Wii[Wii remote] -->|Bluetooth| Mac
    Mac --> Stage[Projector and PA]
    Mac <-->|Cloud link| Room[Cloudflare GameRoom]
    Room -->|Public feed| Phones[Player phones]
```

Once 5G returns, the laptop sends missing journal entries to a [Cloudflare Durable Object](apps/cloud/src/game-room.ts) that stores the game in SQLite. [Replay](apps/cloud/src/domain/ingest.ts) skips duplicates and stops at gaps or conflicting entries. The [public feed](apps/cloud/src/domain/projection.ts) leaves out the queue and winners' names. If the laptop fails, a [prepared spare](docs/night-runbook.md#swap-to-the-spare-laptop) can take over.

## Run locally

Use Node.js 26, npm and Git. The preview needs a linked worktree so its writes stay separate. Start in the root of a fresh clone.

```sh
git worktree add --detach ../quina-demo HEAD
cd ../quina-demo
npm run setup:worktree
npm run preview
```

Open the printed **`/console/?demo=openingIntro`** URL. On the same port, try `/console/?demo=finale` and `/projector/?demo=finaleFall`. Each page replays its own [sample state](packages/ui/fixtures/states.ts). Demo buttons log commands in the browser without running a game. No credentials or music are needed. Without the prepared catalogue, some screens show placeholders or empty card grids.

For development, use `npm run dev` and `npm test`. For an event, start with the [edition guide](docs/running-an-edition.md) and [night runbook](docs/night-runbook.md). The show requires separately prepared music, cards and caches.

## Explore the project

| Area | Start here |
| --- | --- |
| Preparing the night | [Python audio analysis](tools/prep/) · [Hook editor](apps/show/README.md#the-hook-editor) · [Printed cards](apps/cards/README.md) · [Admin](apps/admin/README.md) |
| Game logic | [Shuffle and tie handling](apps/show/engine/src/game/shuffle.ts) · [Claim checks](apps/show/engine/src/game/check.ts) · [Rules](packages/rules/) |
| Screens and hardware | [Svelte and TypeScript UI](packages/ui/README.md) · [Projector](apps/stage/README.md) · [Console](apps/console/) · [Player](apps/player/README.md) · [Wii input](apps/mac/supervisor/wii/) |
| Reliability | [Venue diagram](docs/running-an-edition.md#venue-setup) · [Protocol](packages/protocol/) · [Playwright tests](tools/e2e/) · [Real-time rehearsal](tools/soak/README.md) |
| Beyond the screens | [Print materials](tools/print/README.md) · [3D trophies](https://quina-musical-trofeus.barrakudes.workers.dev/) |

[The event](docs/event.md) · [How the Quina works](docs/how-the-quina-works.md) · [Development workflow](tools/git/ROLLOUT.md) · [2025 archive](legacy/2025/README.md) · [MIT license](LICENSE)
