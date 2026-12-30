# Operations

Where things run and what must never fail: the cloud, the laptop, the tablet and the phones, the public feed's privacy, Plan B and the fallbacks, the free tier, storage, ordering through comandes, rehearsals and the day itself.

- Every rule here comes from [event.md](../event.md). Why a rule is the way it is, and what it replaced, is in [decision-log.md](../decision-log.md).
- "(pending U19)" points to [open-questions.md](../open-questions.md); the rule states the default in force meanwhile.
- "**Not built yet.**" marks a rule the handoffs list as still to do.
- The steps for the night are in the [night runbook](../night-runbook.md). Terms follow [GLOSSARY.md](../../GLOSSARY.md).

## The venue

_From event.md › When and where, What must never fail._

- A large pop-up tent on a town square. It's cold, the lights can fail, and the sound can be too quiet at the back.
- The 2026 venue had no Wi-Fi or router. A phone supplied a hotspot.
- The 2026 PA had two speakers at the front and one by the bar entrance. Size the next system for the actual room and [check coverage with the technician](../ideas.md#a-room-with-more-space). One projector in 2026.

## Where things run

_From event.md › What must never fail; [ADR 0003](../adr/0003-cloud-owns-the-game-laptop-owns-playback.md), [ADR 0002](../adr/0002-audio-and-drum-may-run-on-different-devices.md) (R2-Q26)._

- **The cloud owns the Game:** the rounds, Queues, every landing, the cards in play, claims, winners, prizes, sponsors and the Schedule. It's one Cloudflare Durable Object, exportable as JSON. Songs and media are in a private R2 bucket.
- **The show laptop owns playback.**
  - It plays the music and drives the projector from one clock.
  - It journals everything, reports every landing to the cloud, and carries on alone when the internet drops. **The music never depends on the internet.**
  - It's installed: one setup command pulls the Pool and media from R2, so any prepared laptop can take over. A laptop with nothing installed is not for this year (R2-Q26).
  - It connects to the PA by cable (never Bluetooth or AirPlay) and to the projector by HDMI. The 2026 crew placed the Mac beside the stage and ran a long HDMI cable to the projector.
  - The Mac and the tablet share a local network. For a phone hotspot, both join it over Wi-Fi. Leave the phone powered next to the Mac and keep a second phone on another carrier as a backup.
- **The tablet** talks directly to the Mac on that network. If the internet drops, the local link can still work. If the hotspot leaves the room, local control can fail even while the Mac keeps playing. A remote console requires the cloud link.
- **The tech's phone** opens the console the same way.
- **Players' phones** use only the cloud, on their own mobile data.
- The laptop plays both the audio and the drum. The audio on a separate device near the mixer, kept in sync by landing times announced in advance, would be nice but isn't required: the mixer can be placed almost anywhere (D274). No stick at the projector; a wireless HDMI kit if the laptop must be far from it (D274). A second projector, if one is found, goes inside the tent about 12–14 m from the stage, on the long wall away from the open area, angled to the back tables, fed the same image by a 1-in, 2-out HDMI splitter (D276).
- **Test runs (D292):** a relay started with `--test` adds a «Proves» section to the local consoles (a new Game, round N's intro, round N after K songs); never on the cloud console, and never on the night.
- **The presenters' remote:** the genuine Wii remote, paired with the Mac by MacWiiPair, as built (D275). The user buys a backup, a presenter remote or a mini gamepad, and the Console supports whichever (D281).
- **A Mac app starts the night.** A control page with buttons and status lights runs the launch command (D282). The projector screen can also open from the cloud's address, for a second projector on another computer (D300).
- **A 5G drop isn't a design concern** (D273): new designs may rely on the internet. What's built for a drop stays, because congestion (the whole tent on one cell) is unlikely but possible, and a design that relies on the internet must say what congestion does to it.
- **Online projector screens (D300, D376):** the cloud also serves the projector page, public at `/projector/?screen=N`, hearing only what a local projector hears (no prizes, names or upcoming songs). Each one's delay comes from the Mac app through the relay, the link and the cloud; calibrate it with its flash, since its clock trails the laptop's by the link's one-way delay.
- **The engine enforces the rules, never the cloud.** The cloud accepts what the engine journals and only flags oddities for an admin (for example an accepted card whose Check didn't pass). Refusing would freeze phones over a judgement the engine already made.
- **One deploy serves both addresses:** the test address and the QR address are the same Worker, so every deploy changes what the printed QR codes open. After the code freeze, deploys are only fixes. From this year's cards on, every deploy names its pool, and the preflight checks that the cloud's cards match it: a deploy that fell back to the default pool would put last year's test cards on the QR address. **Every open page moves to a new deploy by itself** (D565): the phones, the projector, the consoles and Admin read `/version.json` and reload at a safe moment, so a hotfix on the night reaches every phone without anyone refreshing; every deploy also drops every socket (the GameRoom updates `immediate`), which reconnect with their jitter.
- **The deployed cloud learns a new value before any laptop journals it.** A journal entry the cloud refuses stops the laptop's uploads, and with them every phone update for the rest of the night. So a new round kind, win kind or similar reaches the deployed cloud first: the protocol change, then the cloud's acceptance and a redeploy, then the engine journaling it (as for `music.track`, D593).
- **The activity log (D598):** apart from the journal, the engine, the relay, the link and the Mac app's supervisor write a never-replayed NDJSON record of how the app was used (each command and how it was given: a tap, a key, the Wii remote, a media key, the app), for the organizers' analysis after the night. The link uploads it to the GameRoom's `activity` table as `link.activity`, only while no journal upload waits; the cloud skips it while its write breaker is tripped or the day's usage nears its limit, and the link sends it again later; `npm run activity -- export` merges it. Anonymous only: no names, notes, emails, addresses, phone ids or coming songs. Design: tools/activity/README.md. It also keeps the night's forecasts as they stood (`schedule.sampled`) and what Auto changed (`schedule.steered`), to read beside the presenters' holds and skips (D641; building).

## Setting up

_The Mac app (D282, D348–D362, D369–D374), being built now (D370; plan in temp/mac-app/plan.md)._

- **The Mac app runs the night laptop:** a plain macOS app (D357, D369's defaults) in the menu bar (D350): a window with seven panes (Estat, Pantalles, Adreces, Comandament, So, Comprovacions and Configuració, the last row, with the app's updates; D615), the state in its subtitle (a green check on «Preparat»), each address in Adreces and Pantalles with two symbols, what it opens and where (D569), standard alerts, a template menu-bar icon, notifications for each new FALLA with the window closed (D354; E1b and E2b, which wait for a person's «Torna a engegar», raise their own even right after E1's or E2's, D436). It keeps running with its window closed.
- **Its parts (D360):** the Swift app is a dumb view; one long-lived Node supervisor holds every rule and Catalan word (apps/mac/supervisor) and runs the show (the relay and, from M4b, the engine in Node, D348), the cloud link, keep-awake, the preflight and the Wii remote (D361). The app reattaches to a running supervisor after a crash, and a respawned supervisor reattaches to the running show (D374), so the music never stops for the app.
- **Install (D381; built bd8340d3):** the app carries everything it runs: `Contents/MacOS/node` (the pinned official Node, no npm) and `Contents/Resources/app`, its own slice of the checkout (`apps/mac/tools/slice.ts`: the code, the pages, the manifests and songs lists, `data/projectors.json`, a production node_modules with darwin-arm64 natives only; about 170 MB). Open the .app and nothing else: no clone, no npm, no env vars. `npm run mac` builds this same bundle for developers (on a checkout whose packages are missing or out of date it runs `npm ci` first, and `npm run build`) and installs `~/Applications/Quina Musical Dev.app` with a DEV icon, its own bundle id and a separate Quina-dev home. Only `--release` builds Quina Musical.app. «Prepara aquest portàtil»: disk, MacWiiPair, the media, the plan; by hand, «Vincula amb el núvol» (R3, D382: one sign-in with the Barrakudes account, the same as Admin, once per laptop; the key goes to the Mac's Keychain; Configuració › Núvol shows «Vinculat per {email}» and «Desvincula aquest portàtil…»; if the cloud stops accepting it: «El núvol ja no accepta la clau d'aquest portàtil. Torna a iniciar la sessió.»), and SYNC on the remote (optional, D372). `.env.link` stays only for developers and the e2e (apps/cloud/.env.link, else `<root>/.env.link`, put there by hand). A damaged app says «Torneu a instal·lar l'app».
- **The show process runs on its own (D374, D378):** `<home>/show.sock` and `<home>/show.pid`; keep-awake lives as long as the show; the app and its supervisor can come and go while the music plays. **A hung show is restarted by the app (D438):** the show says `heartbeat` every second, and one that says nothing on its socket for 8 s (a hung main thread: on 30 Nov node-web-audio-api's render thread died silently and its full control channel blocked the main thread) is stopped by the app itself (SIGTERM, SIGKILL after 2 s) and restarted from its journal (E1; E1b after two restarts that end within 30 s). «Torna a engegar el so» that the show doesn't answer in 5 s does the same. **A stalled audio clock too (D443):** a show whose audio clock stays stalled (it says `audioStall` on its socket, D284) gets «Torna a engegar el so» from the supervisor after 15 s, and is restarted as hung if still stalled 10 s later; a restart counts as working for the cap only once it has run 30 s with its clock advancing. «En marxa fa …» counts from the show's start, kept across its restarts and a supervisor's respawn. «Prepara aquest portàtil» runs its steps (MacWiiPair 0.2.3 pinned by SHA-256). Projector presets: the app offers the tracked `data/projectors.json` merged by id with this laptop's own `data/projectors.json` in its data root (the laptop's win); «Afegeix un projector» saves to the laptop's. For a preset every laptop should have, add it to the tracked file and commit it.
- **Preparació (D389):** the night's setup checklist is the first section of Comprovacions, above the checks the app runs itself, checkboxes ticked by hand: the hotspot's auto-off disabled, the hotspot phone on its charger, the tablet's Auto-Lock never, laptop and tablet tried on the real hotspot, the resume code noted at each Shuffle (console menu › «Cartrons venuts»), the tablet's clicks not heard on open microphones (menú de la consola › Sons de la tauleta) (D453); and, as on the paper, the backup phone («Segon mòbil, d'una altra companyia…») and the console's address («Adreça de la consola… o el QR del portàtil a mà»), with one wording for the resume-code item (D465; built 4 Dec). The ticks are kept in the laptop's settings.json until the show is stopped, which unticks them all (kept, D476). Informational: an unticked item never blocks «Engegar el show», lights nothing and marks no pane. It left the console; Admin's printed cheat sheet's «Abans de començar» has the same items in the same words, with blanks to write on (D465).
- **Logos i imatges (D506; built 4 Dec):** Comprovacions › Repertori checks that every /media/ image of the served plan is in data/link/media, which the relay serves to the projector: FALLA for a missing PNG or JPEG, AVÍS for a JPEG XL not fetched (the projector gets the PNG). The link fetches failed images again every minute; «Prepara aquest portàtil» fetches the missing ones; a missing logo never blocks «Engegar el show».
- **Memory (29 Nov's soak):** under memory pressure macOS pages the show's decoded audio out and the sound can cut at a landing; Comprovacions › Memòria warns under 2 GB available or with 1 GB of swap in use: close the other apps or restart the laptop before the show.
- **Releases (D379; built aae4af99, d21fc639):** a `mac-vX.Y.Z` tag (apps/mac/package.json's version) runs .github/workflows/mac-release.yml in the `mac-release` environment on macos-26: build.ts `--release` signs with the Developer ID certificate inside-out with the hardened runtime (the natives, Sparkle, then Node with allow-jit and disable-library-validation, then the app with disable-library-validation), smoke.ts checks it, the app is notarized and stapled, dmgbuild wraps it in QuinaMusical.dmg (the app, an arrow, Applications; the mounted disk shows macOS's disk icon with ours, D386), signed, notarized and stapled too; then the spctl checks, the signed appcast, and both QuinaMusical.dmg and appcast.xml on the prerelease `mac-vX.Y.Z` (never "latest"), in one `gh release create`: the repository's releases are immutable, so no file is ever added to a published release (mac-v0.1.0's run failed on that, 29 Nov). The stable links are the cloud's: `https://quina.barrakudesbegur.org/mac/QuinaMusical.dmg` (Admin › Eines, «Descarrega l'app per a Mac») and `/mac/appcast.xml` (the apps' feed), public, redirecting (302, cached 5 min) to the release of apps/mac/package.json's version as the Worker was built (apps/cloud/src/domain/mac-release.ts). The team, the certificate, the notary key and the Sparkle key are only the environment's secrets: next year's NGO team is a change of secrets. To release: (1) bump apps/mac/package.json's version; (2) commit and push; (3) tag `mac-vX.Y.Z` on that commit and push the tag; (4) wait for the workflow to succeed; (5) then deploy the cloud, so /mac/ redirects to the new release (deploying before the release exists would 404 for the length of the run). 0.1.1 is the first version people get (0.1.0's feed pointed at the never-filled mac-latest). CI's `mac` job builds and smoke-tests the same build ad hoc on every push. build.ts never runs `npm ci` through linked node_modules.
- **Updates (D379, Sparkle 2.10.1):** the released app checks `https://quina.barrakudesbegur.org/mac/appcast.xml` (the cloud's redirect to the newest `mac-vX.Y.Z` release's appcast; its enclosure is that release's dmg, which never changes) every 6 h and on «Cerca actualitzacions…» (app menu and menu-bar menu), which opens Configuració › Actualitzacions. No Sparkle window (D615): the section shows the version, the state (checking, a new version with its notes, the download's progress, ready, installing, failures in plain words with «Torna-ho a provar») and its button, «Baixa l'actualització» then «Instal·la i reinicia». A version found by the 6 h check marks Configuració in the sidebar, and the menu item says «Hi ha una versió nova: X». Only while the show is stopped: while it runs the buttons are dimmed, a check or download under way is cancelled, and an update ready to install is dropped. «Instal·la i reinicia» quits the supervisor first. Never an automatic install; a verify build never checks by itself. The appcast is signed with the secret SPARKLE_EDDSA_PRIVATE_KEY; its public half is apps/mac/Resources/sparkle-public-key.txt, and the workflow refuses a key that isn't its pair.
- **The icon (D386):** apps/mac/Resources/AppIcon.icns (source AppIcon-1024.svg), for releases. Local and verify builds render DevIcon.icns from the blue, badged DevIcon-1024.svg at build time. Local builds skip Sparkle. Verify builds retain manual checks for testing. A downloaded .dmg file keeps Finder's standard disk-image icon (a download drops a file's custom icon).
- **The data root (R1):** `QUINA_ROOT` names the folder that holds data/ (media, out, cache, link, the overrides, the laptop's presets); the code, the manifests and the songs lists stay with the code. Unset, it is the repo (developers, tests, the e2e, tools/prep). The app sets `QUINA_ROOT` to its home: `~/Library/Application Support/Quina/data` for releases, `~/Library/Application Support/Quina-dev/data` for local builds and `<--home>/data` for a verify run; the supervisor makes data/ when it's missing. A signed-in key in the Keychain wins over `.env.link`.
- **Each screen's delay (D349, D372):** each projector screen is `/projector/?screen=N`, display only (D348); it takes a changed delay at the next motion start, and the calibration flash at once. The delay applied is the sound's travel from the speakers minus the projector's own lag; «Calibra» and «Identifica» only before the start and in a Break (D355). An online screen (the cloud's `/projector/?screen=N`, D300) counts as connected in Pantalles, its light and «Identifica» like a local one: the GameRoom tells the link (`cloud.screens`), the link the relay (`link.cloud`).
- **Verify runs never touch the person's app:** `npm run mac -- --variant verify --dest ~/Library/Caches/Quina-verify/<x>` (its own bundle id and home), then `…/Quina Musical Dev Verify.app/Contents/MacOS/QuinaMusical --home <scratch> --port <n> --no-notification-request [--test-socket]`; the supervisor alone: `node apps/mac/supervisor/main.ts --home <dir> --port <n>`, driven by `node apps/mac/tools/appctl.ts --home <dir> view|cmd|wait-for-state|send|watch`. `node apps/mac/tools/smoke.ts --app <…/Quina Musical.app> [--port n]` checks a built app with no checkout around it (S1, data/ made, the show on sink none, nothing held open outside the app).

## The public feed's privacy

_From event.md › Fairness and trust (The ending stays secret), Prizes and sponsors (The reveal)._

The feed to phones must never carry:
- the Queue or the songs after the current Spin: a phone shows a song only at its landing. The current Spin's target may reach it from the Spin's start, so its drum runs the projector's exact trajectory (D277);
- the possible winners, Futur, or the standing cards and their count;
- a locked prize: only revealed rounds' bundles reach it;
- a Check's outcome or a winner's name;
- the round's exact end time (only the Game's end, rounded to 5 minutes).

It never polls. A phone on screen that has heard nothing for 30–40 s asks the cloud once and reconnects without an answer: a line can die without a goodbye, and an iPhone page that had waited through the doors stayed on «Comencem de seguida!» with round 1 playing (the whole-night run of 24 Dec 2026). In play the songs come sooner, so nothing is asked. Phones reconnect with backoff and jitter, and catch up from a snapshot (the limits: The free tier, D435).

## Plan B and resume codes

_From event.md › What must never fail (Equipment can fail); the decisions doc › Changes._

- **If 5G drops,** the show goes on: driven from the tablet on the hotspot, the laptop's keys or the Wii remote. Phones show they're offline and catch up when it's back.
- **If the laptop restarts,** the show page resumes the same Game at the last song.
- **If the laptop dies,** a spare laptop resumes the night from the cloud, at the same round and song.
- **If a laptop is restarted offline** and lost its Game, it's resumed from Admin with the round's **resume code** and the song.
- At each Shuffle, keep a private record of the code and the card set used for that draw. The [console](../../apps/console/components/CardsAdd.svelte) shows «Codi de recuperació» or «Últim codi desat» under «Cartrons venuts». The [browser copy](../../apps/console/storage.ts) depends on storage being available at that console address and the tablet receiving updates. See the [spare laptop drill](../night-runbook.md#swap-to-the-spare-laptop).
- **Between rounds there is no resume code.** At a Break, an intro after a completed round or the end of the night, [the saved code clears](../../packages/rules/resume.ts). Use the cloud take-over from «Engegar el show» › «Continua la partida» in the Mac app or «Fes-la servir al portàtil» in Admin. A fresh laptop offline can only start from round 1 between rounds (D472).
- **Panic** silences everything and keeps the Game.

## Fallbacks

_From event.md › The presenters (Their equipment), What must never fail (People may not adopt the new tools)._

Fallbacks are requirements: new tools are hard to introduce, so every new way of working falls back to the old one.

- **If the presenters reject the tablet,** the tech drives the whole show from the laptop, and the presenters advance by hand.
  - The console runs on the laptop's own screen, with the projector as a separate display (never mirrored). A USB presenter clicker (→ or PageDown) runs the console's default action. The night runbook's "Without the tablet" has the setup; the Mac app's «Sense tauleta: la consola en aquest portàtil» opens that console at the start, and its checks then ask for it.
  - The Mac's media keys work too, with any window in front (D356): ⏭ the default action, ⏯ "Parlem" and back. The other Plan B keys (Space, S, Esc, ←) were the Chrome show page's, which the Mac app doesn't open.
- **The Wii remote comes first;** the tablet is its plan B and can do everything the remote does.
- **The Wii remote's Bluetooth range** from the stage to the laptop was at the limit in 2025. The runbook has a walk test from both ends of the stage, on the morning of the night in the venue (D605; pending U19), and the console and the Mac app count the remote's drops.
- **iPad and Android tablets** must both work (pending U19). The tablet's auto-lock is set to never, since the console on the hotspot can keep the screen on only from its https address, which needs the internet to be found (D684). The local HTTP address needs the same working network as the Mac. It can be used without internet.
- **A tablet that can't reach the laptop** on the hotspot uses the cloud console on its own data, or the other phone's hotspot.

## The spare laptop

_From event.md › What must never fail; the night runbook._

- A spare laptop is prepared at home before the night, with good internet: about 7 GB to download.
- Its setup is the Mac app's «Prepara aquest portàtil» and one sign-in, safe to rerun. It never connects as the show laptop until someone presses «Engegar el show» there, so it's safe while the main laptop plays.
- After any change to the prepared Pool (new songs, approved hooks), the main laptop pushes the media again, so the spare pulls the same files.
- On the night, its link takes over from the main laptop's when it connects. The swap has never been done for real: it's tried on the morning of the night (D605).

## The free tier

_From [ADR 0003](../adr/0003-cloud-owns-the-game-laptop-owns-playback.md); the decisions doc › Hosting; D424, D425, D442._

- **Workers Paid until after the night (D442):** the user moved the account to Workers Paid (5 USD a month) on 30 Nov. It renews every 30 days; cancel it only after the night (27 Dec), for example on 28 Dec. Until then a day's rows written can't run out (a runaway is billed instead), and the protections below keep a loop from running up the bill. The Free plan's limits below apply again once it's cancelled.
- **A spent day takes the whole room down** (seen on 30 Nov): once the day's rows written are spent, Cloudflare refuses the GameRoom's reads too, so the phones, the remote consoles and the laptop's link stay down until 00:00 UTC (01:00 in Catalonia in winter), and nothing on the Free plan brings them back sooner. The show itself goes on (ADR 0003). The free day runs from 01:00 to 01:00 local, and a rehearsal the same day shares it.
- **So the protection is in the code (D425):** a write breaker where every GameRoom write goes (it trips at 1,000 rows a minute, skips optional writes, spaces out feed-only snapshots, always keeps the journal, and shows in /api/stats and the preflight); a write-budget test that plays a whole night across 00:00 UTC and fails above its budget; and the clients' retry and polling limits (0.1.7). No outside watchdog.
- **When the breaker trips,** the Mac app's Núvol light says AVÍS «Escrivia massa: s'ha frenat» (E4c, D436): the game record is safe and phones keep working; nothing to do on the night but tell the developer. It's not the quota's warning (E4b, «passeu a Workers Paid»), which is the wrong advice for a write loop.
- **The clients' retry and polling limits (D435, since 0.1.7),** so that no client spends the day's quota by itself while the cloud is down or drops it:
  - pages toward the cloud (a console, Admin, a projector on the cloud): 0.5 s doubling to 30 s with equal jitter, starting again only after a minute up; toward the laptop's relay, 0.5 s to 5 s, again on every open;
  - phones: full jitter up to 30 s, up to 3 min after 10 failed tries in a row; a connection that ends within a minute of its snapshot counts as a failure; back in the foreground, a try within 0–2 s;
  - a flood close (4429, the cloud's per-socket message caps: console 2,000, show 3,000, projector 600, phone 30 per 10 s): pages wait 15–30 s, phones up to 30 s, the laptop's link at least its fifth attempt's wait;
  - an online projector with no pong: its burst stops after 8 pings, then one every 10 s;
  - the Mac app's supervisor: /api/stats only while the show runs, at most every 60 s; while the cloud fails, 20 s doubling to 2 min; the cloud link's restarts after 1, 2, 4 and 8 s, then E2b («Torna a engegar») after five runs in a row that never worked for 30 s;
  - the console's volume slider: at most one setVolume every 100 ms;
  - the cloud's projection: a Pausa's or a Break's times go to phones again only when they moved 10 ms or more.
- **The budget, measured (30 Nov):** a whole night played through the real GameRoom writes 4,548 rows by its own count, 26 in its busiest minute. The cloud review puts a normal night at about 52 % of the Free plan's daily Worker requests and about 9 % of its rows written; the load test of 24 Nov had the rows 3–4 times too low (it left out the usage row, the drum's rows and each alarm set).
- A load test with 400 simulated phones runs before the night, and usage is checked at each rehearsal and in the preflight.
- If a limit is hit on the night anyway, upgrading takes minutes. Meanwhile only the phones and remote consoles pause, never the show.

## Storage

_From the Sound engine and Backend handoffs; timeline.md › Risks._

- R2's free storage is 10 GB; a little beyond it costs cents a month and is fine (D113).
- **2026:** 135 songs (D269), about 47 MB each, plus the shared Hold, break, chime and effect sounds (the recorded voices left the media on 5 Dec, D560): 2,772 blobs, 8.04 GB, under the free tier (28 Nov, after D269's renumber). Last year's files and the old folder layout are deleted (D246–D248), and nothing expires by date.
- **Each file is stored once, by its content (D248):** R2 keys a file by its SHA-256, and each repertoire's private manifest maps its readable paths to those fingerprints. A push uploads only what's missing, a pull rebuilds the laptop's readable folders and checks every hash, and prune deletes only fingerprints no manifest names, after a dry run.

## Ordering through comandes

_From D401–D406, D428–D431, D440 and D448; the plan is in comandes's spec (`docs/spec/README.md` › quina-musical, in github.com/barrakudesbegur/comandes). The cloud's side and Admin's «Comandes» tab are built and live (e1159d33, version da84c065); the player's corners «Info» and «Barra» are live since version 6e33cdef (D448), «Barra» only while a comandes link is saved; the ordering screens are being built._

- **comandes is a separate app** with its own server. quina's player app and cloud are its clients, through its REST API (OpenAPI 3.1, SSE, webhooks). comandes knows nothing about the game (its ADR 0004).
- **quina's own client (D428):** `packages/comandes` mirrors the part of comandes's contract quina uses, pinned to a commit of it and held to it by a test; comandes's own client isn't used (it breaks on new enum values, weighs 73–141 KB gzipped against about 18, and retries POSTs by itself).
- **Per Game, a link to a comandes event and its two card entries** («Cartró normal», «Cartró especial», D404), set for the current Game in Admin's «Comandes» tab, which names comandes's event. The rehearsal's Game points at comandes's «Assaig 17 desembre» event, the night's at «Quina Musical»'s. A Game the cloud first hears of starts with a copy of the link of the Game it was on (D429), so the night's link is set by hand in Admin, and checked, on the event day (D604; the runbook).
- **quina's cloud sets the card entries' price and availability** (D403) whenever they change: a round is being played from its Intro until its Bingo (or last card standing) is confirmed, and its card type is off sale then; otherwise a type sells at the coming round's price (D429). Failures that may pass are retried on the GameRoom's alarm; any other refusal waits for «Sincronitza ara». The comandes secret key it uses goes only to https hosts under barrakudesbegur.org, or to http on localhost for the local mock (D431). Members can set both by hand in comandes, for example while the show laptop is offline (its ADR 0004).
- **comandes sends order webhooks to quina's cloud,** which pushes to the phones that follow the order's comandes customer at that event (at most 3 phones per customer and 3 customers per phone), with quina's own VAPID key (D430). A push for each song on the phone's own cards, opt-in, goes the same way (D537, answering U194).
- **The secrets** (Worker secrets, never in git): `COMANDES_SECRET_KEY` (comandes's `csk_` key for the card entries), `COMANDES_WEBHOOK_SECRET` (its `whsec_` signing secret for the webhooks) and `VAPID_PRIVATE_KEY` (the pushes); `VAPID_PUBLIC_KEY` and `VAPID_SUBJECT` are plain settings in wrangler.jsonc.
- **The D1 database `quina-ordering`** (EU jurisdiction; `migrations/ordering`, applied to the remote database before a Worker that needs them is deployed) holds the orders' last updates and the phones' links, so ordering never spends the GameRoom's Durable Object rows (D430), and since migration 0005 (`song_links`, applied 4 Dec before the cloud that needed it) the song pushes' phone links (D537).
- **The routes:** `GET /card-prices.json` (public, same origin: each card entry's price to players now, from comandes's menu, cached at the edge for 30 s, 502 when comandes or D1 fails; on the laptop the relay serves the same path by forwarding to the linked cloud, `cloudOrigin` in the link's status.json, with a 3 s timeout, and with no link running it answers 502; D518); `GET /ordering.json` (public: the current Game's link for phones, kept 30 s); `GET`/`PUT /api/ordering/link` and `POST /api/ordering/sync` (organizers, through Access); `GET /api/ordering/status` (signed in); `POST /hooks/comandes` (comandes, by its webhook signature, never Access); `POST`/`DELETE /push/subscriptions` (phones). The full table is in apps/cloud/README.md.
- **The prune:** an hourly Cron Trigger (minute 17, `17 * * * *`) deletes the phones' links 24 h after their last use and the orders 48 h after their last update, even when nobody calls the Worker (live since version 6e33cdef; `migrations/ordering/0003` indexes both).
- **The cost on the night:** about 26 GameRoom rows (the link and about 25 changes of the sale windows, plus an alarm per failed attempt; nothing with the link off) and about 3,000–4,000 D1 rows written (2 per phone's link, 4 or 5 per order), within D1's own free 100,000 a day.
- **Apple Pay (D405):** quina's Worker serves Apple's domain-association file at `/.well-known/apple-developer-merchantid-domain-association` on `quina.barrakudesbegur.org`, the payment-method domain registered with Stripe. It's served since 70e14fb9 (live 30 Nov, version 88109992): Stripe's own file, byte for byte, as text/plain (static/_headers), checked by static.e2e.test.ts. The user verifies Apple Pay again in Stripe's Dashboard (Settings › Payment method domains).
- **comandes's staging** runs in Stripe test mode from Thu 17 Dec (tentative), for development and quina's end-to-end tests.

## Rehearsals

_From event.md › Timing (Rehearsals)._

**2026 debrief.** The following schedule records the plan. On site the presenters started about an hour later than expected and rehearsed one round. The team missed the bar practice and the spare-laptop drill. [Protect both next time](../ideas.md#setting-up-and-recovering-the-show). Use a separate, isolated practice environment with payment integrations disabled for the bar team.

- Full-show rehearsals happen on days before the night, never on the day itself, when they share the cloud's free daily quota (2026 is the exception, below). In 2026 the rehearsal is the online one of Thu 17 Dec, with the staff at home (D605); the presenters rehearse on the 27th (D82, D664). A rehearsal with no phones costs under 1% of the daily quota; phones are the only big cost.
- **The real equipment is tested on the morning of the night, in the venue, before the public comes in (D605):** the hotspot, the projector and its delay, the PA and the chime, the tablet, the Wii remote's pairing and range, real phones, the ordering link and the swap to the spare laptop, by the [runbook's list](../night-runbook.md#the-morning-of-the-27th-in-the-venue). The rehearsal follows it (D664), in «Mode proves», on a Game of its own, stopped before the night's. The cloud link is on, so phones follow it; on Workers Paid (D442) the day's quota doesn't limit it.
- **2026's rehearsal with the presenters is on the day itself (D664),** from 10:00 in the venue, after those tests and on the same test Game. Workers Paid (D442) lifts the quota reason against it.
- **To keep a rehearsal on the day private, run it laptop-only:** the cloud link stays off and the tablet joins the laptop's hotspot, so it uses none of the cloud's quota and phones never see its songs or prizes.
- **The night's Game starts fresh** («Engegar el show» › «Partida nova» in the Mac app, never in «Mode proves»), so a rehearsal's Game is never continued. Players' cards are kept, since they're saved per edition.
- **The 2026 online rehearsal plan (D404, D605)** called for small live payments on a separate event («Assaig 17 desembre») and refunds afterwards. Keep payment-provider checks separate from team practice.
- It uses this year's Repertoire, the real plan and real phones.
- A rehearsal is its own Game in the same edition, so phones keep their cards.

## Privacy

_From event.md › What must never fail (Privacy), The songs._

- **Winners' names** are never shown on screen or published. They stay in the cloud's Game data, never in git.
- **Audio is never published:** no songs or generated song data in git or on a public address.
- Every card's songs are public, because phones need them. Anything may be public unless there's a reason to hide it, to keep the code simple (D78).
- **Hiding prizes is for the show's hype (D98):** the projector and phones show a round's prizes only once it's revealed.
- **One JSON per edition, in git (D116):** the plan, prizes and sponsors (businesses' names included), the songs and the cards. Local seeding uses it; the user or an agent uploads it to the cloud by hand, on the day or for a rehearsal, and an upload always saves the old settings first. Git isn't read at runtime: the cloud is the source of truth while running (D111). Logos stay in the bucket; money amounts only in the organizers' spreadsheet (D112).
- Phones have no account. Admin only sees which card numbers were opened, never who opened them.
- Admin, the console and the organizers' routes are behind the organizers' Google login. The laptop has its own key, kept only on the show laptops and never sent by chat or email. A browser's cross-site request that changes something (a POST, PUT or DELETE whose `Sec-Fetch-Site` or `Origin` isn't the cloud's own) is refused on every route behind Access; a request with neither header (the laptop's link, the Mac app, the tools) passes (D447).
- The cloud answers only on quina.barrakudesbegur.org: its workers.dev address is off (D446).
- The console's pairing token and the hotspot password are treated like the resume code: no photos. The hotspot password is the first line of defence, because anyone on the hotspot can reach the laptop's relay; the token then guards the commands.
- The repo is public: no people's names, no emails, secrets or personal data. Businesses' names are fine anywhere (D116, D307); sponsor logos stay out of git (D307).

## The day itself

_From event.md › Before the night (On the day), The night, step by step._

- In the morning the tech sets up the laptop, phones, PA, projector, tablet and Wii remote in the venue and tests them, by the [night runbook](../night-runbook.md) (D605). Everyone comes to set up in the afternoon, and the whole day is kept free.
- The checks (the Mac app's Comprovacions) run before the doors open, and every FALLA is fixed first.
- The sound check: an effect at low volume, then a few seconds of Hold music. Since D157–D158 the laptop plays about 6 dB quieter inside, to leave room for the chaotic moments, so the sound system is turned up about 6 dB compared with 2025. The cheat sheet and the laptop's setup notes say so. The console's sound test (D229) plays each kind of sound in turn for adjusting every level. With the tablet's interface sounds on (D208), tap a few tablet buttons near the presenters' microphones and check that the PA doesn't carry the clicks; if it does, switch them off in the tablet's settings.
- The night is started from the console only: the doors' big button «Començar la nit», by a tap (D299, D304). Nothing on the projector starts it.
- The QR address points at the new app since 25 Nov (D76).
