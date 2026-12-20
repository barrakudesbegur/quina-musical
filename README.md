# Live app for musical bingo

App to use during the musical bingo.

Use it here: <https://quina.barrakudesbegur.org>

Before working on this project, read [The event](docs/event.md) to understand who runs the night, how the game works and what can go wrong at the venue. Then read [How the Quina works](docs/how-the-quina-works.md) for a walkthrough of the software.

## Returning next season

1. Fetch origin and tags. Run `npm run changes` for open work and the changes integrated since the last verified production revision. On the prepared Mac, `npm run production -- inspect` checks the live Worker, Mac feed and any local rollout awaiting verification. Compare against [the deployment log](apps/cloud/docs/deploy-plan.md).
2. Start a [fresh local checkout](AGENTS.md). Confirm Node and the locked dependencies, then run `npm run preview`. Check the opening scene locally at `/console/?demo=openingIntro`. The [night runbook](docs/night-runbook.md) covers the venue and spare laptop.
3. Recover private media, cards and prepared caches from the show laptop or its backup. Keep the live journal and credentials private. Review the previous plan under `data/editions/`, the repertoire under `data/repertoires/`, Worker `EDITION` in [wrangler.jsonc](apps/cloud/wrangler.jsonc), QR paths and repertoire selection in [setup](tools/git/worktree.sh) and [publication](tools/git/production.ts) together. The 2026 season uses `26` for routes and `2026` for media.
4. Validate the plan locally with `npm run edition -- check data/editions/2026.plan.json --repertoire 2026` using the intended season. Rehearse before changing live plans, uploading media or requesting [production](tools/git/ROLLOUT.md#production). Code releases do not replace the live game or its plan.

## Repository layout

This year's app (2026) and last year's (2025) live side by side:

| Folder | What |
|---|---|
| `apps/show/` | The show: the engine, the show page and the relay (`npm run dev` / `npm start` there). Its Vite build also builds the screens below |
| `apps/stage/`, `apps/console/`, `apps/admin/`, `apps/player/` | The projector scenes, the presenters' console, Admin, and the player app |
| `apps/cloud/` | The Cloudflare Worker and the laptop's cloud link |
| `apps/cards/` | The printed bingo cards (`cards.json`, the PDF) |
| `packages/protocol/`, `packages/rules/`, `packages/ui/` | `@quina/protocol`, `@quina/rules` and `@quina/ui`, shared by the apps |
| `tools/prep/` | The Python pipeline that prepares a song pool (analysis, stems, Hold music…), and the playlist fetcher |
| `tools/e2e/` | One whole show, headless (Playwright): the relay, the show page, the console, the stage and a player, plus the phones' production path (the Worker in wrangler dev, the cloud link, a phone on `/feed`), driven through the protocol (`npm run test:e2e`; needs the prepared pool, so it is not in CI) |
| `tools/edition/` | `npm run edition`: check an edition's plan against its repertoire's cards, and upload it to the cloud after saving the cloud's current one (D116) |
| `tools/git/` | `npm run sync-main`: bring the shared checkout's `main` up to `origin/main` without touching anyone's uncommitted work (replays local commits onto origin in git's object store, updates only the files origin changed, refuses if one of them is being edited) |
| `tools/logos/` | The sponsors' logos for an edition (`prepare.py`: the businesses' catalog `data/businesses.json`, logos kept across years, for the sponsors in `data/editions/<year>.plan.json`): each one as its original, a transparent logo and its die-cut sticker, with a comparison sheet |
| `data/` | Repertoire manifests (`data/repertoires/`), audio (`data/media/`, gitignored except `fx/`), and generated files (`data/out/`, `data/cache/`, gitignored) |
| `docs/`, `brand/` | Decisions, research and the runbook; the brand assets |
| `legacy/2025/` | Last year's app (`client/`, `server/`), unchanged and runnable on its own; everything below is about it |

Install once at the root (`npm install`, npm workspaces); every app's scripts run from its own folder.

## How to run the night

![The night's setup: the show laptop drives the projector and the PA, the tablet and the Wii remote control it, and the cloud feeds the players' phones](docs/setup.svg)

The show runs on the **show laptop**. The cloud only feeds the players' phones and the remote consoles, so if the internet fails, the show goes on. The [night runbook](docs/night-runbook.md) has every step, in order, and what to do when something fails. [How the Quina works](docs/how-the-quina-works.md) explains what happens during a night.

| Device | What runs on it | How to start it |
|---|---|---|
| **Show laptop** | The Mac app **Quina Musical**: the show (the engine, which plays all the audio), the cloud link, the projector's windows, the checks | Open the app and press **Engegar el show** |
| **Projector** | A projector screen (`/projector/?screen=1`), opened by the app on its own display (never mirrored) | HDMI from the laptop |
| **Mixing desk and speakers** | The PA | A cable from the laptop, never Bluetooth |
| **Tablet** | The presenters' **console** | On the laptop's hotspot: scan the app's QR (**Adreces** → **Consola a la tauleta**). Elsewhere: the cloud console at `https://quina.barrakudesbegur.org/console/` |
| **Wii remote** (optional) | Next, Back and the effects, paired with the **laptop** | Paired once with MacWiiPair; then the app finds it when a button is pressed |
| **Phone A** (and phone B, the backup) | The laptop's internet and the tablet's network (hotspot) | Before everything else |
| **Players' phones** | The **player app**, following their cards | They scan the QR on their card (`https://quina.barrakudesbegur.org/26/<card>`). Nothing to install |
| **Spare laptop** | Ready to take over | The same app, prepared at home ([runbook](docs/night-runbook.md#prepare-a-spare-laptop)) |

For parallel work use the [GitHub and preview workflow](AGENTS.md). `npm run changes` lists the queue. `npm run preview` serves an isolated local build.

To develop, run `npm run dev` at the root: the relay, with Vite serving the show page and the screens. `npm test` runs the tests, and `npm run test:e2e` plays one whole show headless; `npm run test:e2e:ordering` runs ordering's flows (tools/e2e/ordering: the comandes mock, the player and a local cloud, headless at phone sizes). `npm run check:css` (about 7 minutes, needs Chrome) compares every screen's computed styles on the dev server and in the build, and fails on any difference ([packages/ui/README.md › Cascade layers](packages/ui/README.md#cascade-layers)).

**Before publishing a release, `npm run gate`** runs the full local checks, side by side where they can run together: the parts of the root `npm test` (the show's, the cloud's, the tools', ordering's and the lint), the Mac app's tests (`npm test -w @quina/mac`), the pipeline's pytest and the e2e. Each step writes its own log (in the folder it names first); a line says when each starts and ends, and at the end come the failing tests of any step that failed, then one line per step with its result and time; it exits 1 if anything failed. About 4 min 10 s on the development Mac, an M1 Pro (5 runs in a row on 4 Dec 2026: 246–256 s), against about 9 min 10 s (546–552 s) for the same steps one after the other: the e2e's 4 minutes are the floor, and everything else runs beside it. `npm run gate -- --no-e2e` leaves out the e2e (it needs the prepared pool: `data/out`, `data/cache`, `data/media`), `--only mac,lint` runs just those, `--skip pytest` leaves one out. What waits ([tools/git/gate.ts](tools/git/gate.ts)): the e2e's build empties `apps/show/dist`, which the cloud's tests copy first, so that copy runs before both. The Node test suites fail a test that runs past its limit by its name (`--test-timeout`), and a Mac app test file still running 10 s after its tests ended fails, naming what holds it (apps/mac/supervisor/test-exit.ts): a hang fails in minutes instead of holding a push.

## Admin and production

**Production** is one Cloudflare Worker, `quina-cloud` ([apps/cloud](apps/cloud/README.md)), on one name, `quina.barrakudesbegur.org` (D337): the players' QR codes open it, and the organizers and the show laptop use it too.

Organizers sign in with Google through Cloudflare Access. The show laptop uses its own service token. Each deploy is tested on its commit first, and every deploy and its undo are logged in [deploy-plan.md](apps/cloud/docs/deploy-plan.md).

**Admin** is the organizers' page for setup and fixes. In production it's at `https://quina.barrakudesbegur.org/admin/`. On the laptop it's at `http://localhost:5174/admin/`, which edits the laptop's copy, and the link sends it up when the internet is back.

- **Editing the plan** (**Preparació**): the rounds with their card type and side, the prizes, the sponsors and their logos, the schedule, and the cheat sheet. Changes are checked and saved to the cloud as you type. A plan that fails the check is kept as a draft, with every error listed. **Importar i exportar** replaces the whole plan from JSON. The [plan's JSON](apps/admin/README.md#the-plans-json-for-an-ai-agent) is documented for agents too.
- **Starting the night** (**La nit**): **Començar la Quina Musical** introduces round 1. The show page must be open on the laptop, and the link connected when Admin is used from the cloud. **Acabar la Quina Musical** ends the Game; it can't be undone, so it asks for the word ACABAR. The Winners' names and notes are noted there too. They're private: never in git or on a screen.
- **Resetting a game:** there's no reset button. A new Game starts on the show laptop: **Engegar el show** → **Partida nova** in the Mac app. The old Games stay in the cloud, so a rehearsal never erases the night.
- **Coming: the night's admin on the console** (D234). The presenters' console will add sold cards to the cards in play, and do the other in-game admin, without opening Admin. Every console will stay in sync, so the tech can follow on the laptop.
- **Plan B:** **Recuperar el show (pla B)** resumes a Game on this laptop or a spare one, from the cloud or from a noted resume code. See the runbook's "When something goes wrong".
- **The message banner on every phone** (**Missatge per a tots els mòbils**, at most 200 characters), and the phones' default for interface sounds: Admin sends both to every phone through the cloud.
- **Exporting the night:** **Eines** → **Exportació completa** has the plan, the cards in play and the Winners, as the show has them now. The Winners' names make it private.
- **Uploading the edition file** (D116): one JSON per edition, kept in git. Its plan is `data/editions/2026.plan.json`. `npm run edition -- build 2026` adds the repertoire's songs, with their pools, and its printed cards into `data/editions/2026.json`, checked whole (every card's songs from its side's pool). Whether that file is committed waits on U75. `npm run edition -- upload data/editions/2026.plan.json --repertoire 2026` checks it against the repertoire's cards and shows what would change. With `--yes`, it saves the cloud's current plan to `data/link/backups/` (never committed), then replaces it. `--start "2026-12-27 18:00"` moves the start (Begur's time) and the doors for a test, without changing the file. To undo, upload the saved backup the same way.

## Last year's app (2025)

Everything below is about last year's app in `legacy/2025/`, kept unchanged and runnable on its own.

Features:

- 🎶 Displays the curently playing song, history, and round info.
- 📱 Big screen view and mobile view.
- 🌠 Animations.
- ⚡️ Real-time updates.
- 💰 Free deployment.
- 🎯 Admin to pick the next song, undo, manage rounds, etc.
- ⌨️ Media Session API and keyboard shortcuts (Media keys, Arrow keys, Space).
- ⏱️ Admin stopwatch and per-song playback durations derived from play times.
- 🔍 Admin card checker with played/missing songs and winner indicator.
- 📊 Admin insights with a cards-per-song progress chart.
- 🔀 Optional manual song picking.
- 📄 Saves history in a `json` file.
- 🦖 System down screen.
- 🎮 WiiMote support.
- 🎛️ Timestamp editor for configuring song start points.

### Deployment

#### Frontend

Deployed on **GitHub Pages**.

Build the client and deploy the generated static files (in `legacy/2025/`):

```zsh
cd legacy/2025
npm run build:client
# Deploy the legacy/2025/client/dist folder to GitHub Pages
```

#### Backend

Hosted on a **VPS** (own server).

```zsh
cd legacy/2025/server
npm run build
npm run start
```

Point the `VITE_API_URL` environment variable in the client to your VPS URL.

#### Songs

Audio files are stored in an **S3 bucket**.

### Develop

#### Database

The database are simple `json` files in the folder [`/legacy/2025/server/db/local`](/legacy/2025/server/db/local).

#### Commands

In `legacy/2025/`, you can use `dev`, `build`, and `start`. Used as-is, they run both client and server, but you can also specify with one to run by adding `:client` or `:server`, for example: `npm run build:server`

```zsh
cd legacy/2025
# Always install first
npm i

npm run dev        # Client + Server
npm run dev:client # Client
npm run dev:server # Server

npm run build        # Client + Server
npm run build:client # Client
npm run build:server # Server

npm run start        # Client + Server
npm run start:client # Client
npm run start:server # Server

```

You can rename all songs name to just numbers with:

```sh
for f in *.mp3; do n=$(echo "$f" | grep -o '^[0-9]\+'); mv -- "$f" "$((10#$n)).mp3"; done
```

### Roadmap

#### To do for next version

- [General] Treure reordenar cançons. Un cop es barregen, no es pot alterar l'ordre.
- [Tablet] Intentar que el mando de la wii es conecti a la tablet.
- [General] Per comprovar cartró, ens diuen el número i surt al projector i fan la comprovació. El presentador va apretant la A i va marcant-se per ordre si la canço ha sonat o no. Si s'equivoca i es correcte fa una animació.
- [Presentador] El mando vibra per indicar quantes cançons falten. Així el presentador té una idea de quant 

##### From last year

- [Tablet] Tablet al terra/ma/tripodeLlibres pels presentadors: n cancons, hora fi, nom canco. quan guanya, cartro guanyador
- [Tablet] Que els presentadors puguin canviar de quina facilment. i posar guanyadors linea/quina.
- [Admin] Afegir un botó per netejar la caché de cançons (service worker); no fer-ho automàticament amb startedAt.
- [Admin] Fer que puguis dir quines rondes hi haurà, així només han de fer next. Donar la opció de fer una custom.
- [Presentador] Cooldown al clicar next amb el mando de la Wii de 3s.
- [Presentador] Posar quin cartró guanya línea.
- [Presentador] Canviar automaticament a quina el grafic quan es fa la linea.
- [Presentador] al passar de ronda, emplenat el camp de guanyador amb el número guanyador si només hi ha 1.
- [Presentador] Al canviar de ronda fer servir la info de rondes del admin.
- [Presentador] Fer una pantalla específica de quan no ha començat la roda. Amb el mando de la Wii era raro fer sonar la primera cançó, pk no hi havia play posat. Fer que amb el boto A tb faci play si es la primera canco
- [Projector] Treure el QR i la URL.
- [Projector] UI per quan s'esta entre rondes.
- [Mobile] (BUG) L'animació de moure noms de cançons a l'historial no funciona.
- [Mobile] Millorar la discoverabilitat per posar diversos identificadors de cartró al mateix mòbil. Potser posar un popup diguent que introdueixis els números de cartrons al obrir
- [Mobil] Com que fer una imatge amb els premis es dificil, fer-ho amb text. Utilitzar un csv i fer un excel al drive, aixi ells ho poden emplenar i imprimir, i jo utilitzar. Aixo esta relacionat amb les rondes preconfigurades.
- [Mobil] Fer efectes visuals quan passen coses com, nomes 1 per quina o el presentador fa so, entre altres idees.
- [Descarregador] Posar les IDs en ordre alfabètic, o avisar si la playlist no està ordenada alfabèticament.
- [Cartrons] No cal que siguin de cartolina.
- [Cartrons] Indicar quins son especials i normals, no nomes amb el color.

#### Ideas

- [Mobil] Posar imatges album
- [Projector] Quan un cartró guanya, fer una animacio on apareix el cartro i es van marcant (i sonant?) les cancons que han sonat. Tb posar confeti? Evolucionar el popup de comprovar cartro a aixo.
- [Projector] Potser no cal mostrar tantes cancons, nomes amb les 3 ultimes ja esta be
- [Presentador] Poder posar filtres amb IA a les veus del microfon (voicemod).
- [Presentador] Tenir preparada la musica de ascensor entre quines. per exemple:  <https://www.youtube.com/watch?v=lx0aJYhMdc4>
- [Presentador] Song shuffling: Pseudo-random. This ensures that the shuffling is actually random while making people happy. Modify the algorithm so it counts how many times a song has been played, and the max played song vs the min played song difference is always 1 or 2. Consider that songs that come after the round has finished shouldn't count. So the shuffling can't be known in advance. Well, think this more and ensure that it is fair and everyone has the same chances of winning. Inclus podem selecionar aleatoriament el cartro guanyador i decidir les cancons que sonaran artificialment, per fer la quina mes llarga o mes lenta.
- [Cartrons] Ferlos a doble cara i tenir multiples playlists?
- [Projector] un termometre que mostri el nº de cancons que queden i/o nº de cartrons amb casitotes
- [General] pensar alguna forma de que quedi demostrat que no hi ha tongo
- [General] No cal fer el paripe de llegir els noms de les cançons. podria projectar el cartro guanyador al projector.
- [Admin] Trackejar els cartrons en us en funcio de la gent conectada i el seu Watching card.
- [Admin] Normalitzar millor els volums, podria ser automatic. i tb els dels FX.
- [Admin] imprive admin password security? and endpoints
- [Cartrons] Make a test suit for the generation to ensure no mistakes, as this is very important.
- [Cartrons] Fer que les ids tinguin una llatra devant si son especials aixi no son a partir del 400 i pico
- [General] Fer rondes especials, per exemple una de remixes.
- [General] Generar cançons amb Suno i/o fer efectes.
- [General] Durant la quina, la gent que ha pagat cartro pot anar posant i votant cancons i es fa una quina especial. Com que els cartrons no serveixe, es faria amb la app nomes, i el premi seria una tonteria, per no obligar a fer servir el mobil.
- [General] Per fer publicitat, permetre que 5 cançons siguin escollides popularment al instagram.
- [General] Explorar fer fragments de apps natives (App Clips & Instant Apps)
