# apps/player: the phones' app

The players' app (Svelte 5): the drum, Historial | Cartrons, the cards, the drawers, and ordering from the bar
(`ordering/`, D401). The cloud serves it at the root of quina.barrakudesbegur.org (`/`, `/26/123` for a printed card's
QR, `/26/t/k7m2q` for a table's QR); development serves it at `/player/`. Its words are in `strings.ts`, its numbers in
`config.ts`, its controls' looks in `actions.ts`, its motion in `packages/ui/ANIMATIONS.md`.

## The home's corners and drawers (D73, D87, D401)

- **«Info»** (left): one drawer with «Horari | Premis» (a clock and a trophy; ordering/components/InfoDrawer.svelte). It
  opens on Horari, then on the tab open when it last closed in this browser tab (sessionStorage, the user, 4 Dec 2026).
  A round tapped in Horari turns it to that round's prizes, and ‹ goes back to Horari. Horari's past rows show when they
  really began; the rest a live «~» prediction (logic/timeline.ts). Premis lists each bundle under a TitleRule, every
  prize in the organizers' order, beside its giver's sticker (Barrakudes's round orange one for the club's own, as big
  as a sponsor's round sticker; the club's small things are one prize, «Lot de Nadal», as the plan gives them). A
  bundle one of the phone's cards won says «Guanyat amb el teu cartró» with the card's mark; one somebody else won says
  nothing (5 Dec 2026).
- **«Barra»** (right): ordering, drawn only while the cloud's `/ordering.json` names a comandes event for this Game. Its
  badge shows the cart's count or an open order's state; the bar drawer holds the menu, the Cistella and the orders as
  pages inside one sheet. All of it is in `ordering/` (its README is the interface for the screens).
- **The table link** (D406): `/26/t/<tableId>` saves comandes's table id with the player's data (and its cookie copy, as
  the cards) and settles the address on `/26/`; with ordering on it opens the bar drawer. Ajustos shows the table and
  changes it. A table link never adds a card, whatever its id looks like (`/26/123` is still card 123).
- **An order's notification** opens `/26/?order=<orderId>`: the bar drawer on that order, if it's this phone's.
- **Ajustos › Notificacions** (the user, 4 Dec 2026; `components/NoticesSettings.svelte`): «Cançons dels teus cartrons», off
  until the player turns it on, sends this phone's card numbers to the cloud
  (`device/song-push.svelte.ts`, `POST /push/songs`), which pushes the song's name over «#123 la té» (no quotes) at each
  landing on a card that plays the round (packages/protocol/song-push.ts), with the song's cover as its icon; the
  service worker writes the player's own names for the cards in place of the numbers («Àvia la té», «Àvia i #57 la
  tenen»: the named cards first), from the names kept beside the follow on the phone (never sent); a tap opens `/26/123`
  (that card). While the
  bar is on, «Comandes» is the Order page's «Avisa'm» (its own OrderPush), usable once the phone has ordered. On an
  iPhone's Safari tab both wait for the app to be installed, with a link to the steps; with notifications denied, a
  line says where to change it. Demos: `&avisos=switch|on|install|blocked|failure`.
- **Song alerts during the intro** (`components/SongNotice.svelte`): while the presenters explain the rules, a player
  with a printed card can opt in above Historial | Cartrons. If unseen, a later intro with a playing card can offer
  them below the cards, after any turn instruction. No offer at the doors, on the ordinary Break screen or from the
  Shuffle onwards. A visible offer or either action is remembered for this Game. Only the bell action or the
  separate song switch can request permission for songs. A previous song opt-out stays off. The order page keeps
  its existing behavior. With permission already granted it can automatically follow an eligible order unless
  the player opted out. Hosted demos use a simulated song subscription, disabled without an explicit hint.
  Try `?demo=introWelcome&avisos=switch&cards=128`
  or `?demo=turnCard&avisos=switch&cards=128`. Demos start with fresh in-memory storage on every reload.

## The Break (Q38)

In a Break the home shows no Historial | Cartrons: `components/BreakPage.svelte` takes their place (`logic/break.ts`
works out what it shows; `App.svelte` swaps it in while the scene is `interval`). «Descans»; the countdown card (the
framed cyan Ring, its arc emptying from the Break's start to its end, with the minutes left, «Ara» at the end; «Següent», the coming round's name and when it should start:
the Break's `guideEndMs`, which the console moves); the coming round's card type and price as the projector's Break
writes it (the plan's round; its name and colour from card-types.json, its price comandes's from `/card-prices.json` at its own origin, the cloud's route or the relay's forwarding to its linked cloud, packages/ui/data/card-prices.ts, asked as the page shows (as a Break begins, at a random moment of its first 3 s, so a room of phones never asks in the same instant) and every 15 s while it shows; no answer, as a relay with no cloud link or a demo without `&prices=<url>`, shows no price); the phone's cards folded (which play
the coming round, which don't); the sponsors' stickers. Nothing about the prizes. The corners and the bottom slot stay;
«+ Cartró» shows. Everything comes from the public state's `interval` (`nextRound`, `sinceMs`, `guideEndMs`) and plan, and the
static card data, so it works the same on the cloud's feed and the relay's.

The same page stays through a round's Intro after its Break, for every round but the night's first (the user, 4 Dec:
"In the player app homescreen, dont show the prizes. remove that. on the first round you can simply keep showing what
was before, with the top part updated. and in the other rounds, same as the break"): an Intro isn't a «Descans», so the
title is the introduced round's name («Quina 4», «Quina del Desgraciat») and the countdown card goes (the Break is over,
and «Següent» would repeat the title); the header says «Parlen els presentadors» in the round name's place. The first round's
Intro keeps the doors' welcome with the switch and the views. No Intro shows the prizes on the phone (they are in Info ›
Premis); the Shuffle shows the round's name over its fan of cards (`logic/break.ts` `introLook`).

## After the Game

When the night ends (scene `after`) the home gives way to the sponsors' page (`components/EndPage.svelte`): «Gràcies als
col·laboradors» and every sponsor's sticker in the Break's centred flow, nothing else (the user, 5 Dec: "he should simply
see the sponsors when it ends"). No drum, no Historial | Cartrons, no «+ Cartró», no summary of the night's prizes or
winners; the prizes stay in Info › Premis, which marks a prize won by one of the phone's own cards.

The stickers drift up by themselves in a list with no end, which the player scrolls and flings with the phone's own
scrolling (the user, 17 Dec; `packages/ui/components/SponsorLoop.svelte`, ANIMATIONS.md › `logo-drift`; its speed is
`PLAYER_CONFIG.endLogos`). It has a scroll box of its own over the whole screen, under the header and the title, so the
home's is never touched. Reduced motion or Data Saver, and a list short enough to fit, show the plain list.

## Smooth on any phone (25 Dec 2026)

About 300 phones keep the app open for four hours, some of them five years old. Two things are measured apart: whether what
moves is smooth, and what the page costs the battery while nothing happens. The rules are ANIMATIONS.md › Principles 6 and 9.

`npm run build && node tools/e2e/perf/phone.ts` opens the built page in Chrome as a phone with a processor `--cpu` times
slower (4), scene by scene (`--only playing,spin`), and prints for each: the screen's redraws a second, the frames that came
late (`latePct`) or went by under a long task (`mainLatePct`), the main thread's milliseconds a second (`mainMs`) and its
longest task, how often style, layout and paint are worked out, and the GPU process's work (to compare only: it is this
computer's). `--phone iphone`, `--motion few|none`, `--css "…"` to try styles, `--names` for the loops running, `--json`,
`--shots`. A busy computer spoils the times: look at `uptime`, and measure before and after one after the other.

**The budget, at 4×:** at rest under 60 ms of main thread a second (since 25 Dec: 2 to 25), no style worked out but the
clock's (tools/e2e/phone-rest.spec.ts keeps that one, by counting) and no late frames; in a Spin or a landing at most 3 %;
hidden, nothing. What can't be made cheaper: a tap that opens a card or a drawer is one task of some 80 ms (the browser makes
the whole page behind it inert), before anything moves.

### Presenter control

Open the console menu and find **Mòbils dels jugadors → Animacions als mòbils**. The choice lasts for the current
Game and reaches connected players through the existing feed. Phones that reconnect get it in the snapshot.

- **Lliure** is the original default (D682). Each phone uses its saved choice or starts at **Totes**.
- **Auto** starts the same way. On an unconfigured phone, three consecutive slow samples reduce motion to **Poques**
  for this page visit. In Ajustos a player can override it or choose **Auto** again. A new Game or reload starts fresh.
- **Poques** caps motion for the room, keeping the drum and beat lights for players who haven't chosen **Cap**.
- **Cap** turns off motion throughout the room. Returning to **Lliure** restores each saved choice.

Reduced motion and Data Saver always win. Auto measures frame intervals locally, without sending telemetry.
After four seconds on the visible home screen it measures 1.5 seconds of frames. A steady 30 fps is fine. A median
interval over 45 ms or at least 20% clearly late frames prompts another measurement after a second. A healthy sample
resets the streak and lets the sampler sleep for 30 seconds. Hiding the page or opening a drawer cancels the sample.
Older players ignore the change and older shows omit the console control.

## Review links (development and demos)

`?demo=play` (a demo feed; the Break's page: `?demo=break`, `breakEnding`, `breakOver`, `breakSpecial`, `breakDesgraciat`,
`breakNoCards`; a round that ends and its bulbs cooling down: `roundOver` (into the Break), `nightOver` (into the end), `after` (the end), `roundDropped` (by hand, its flames burning); a round's Intro: `roundStart` (Quina 4, the Break's page), `introWelcome` (the Welcome, round 1's prizes locked), `introFirst` (the night's first, the welcome), `turnCard` (Quina 6, «Gireu el cartró!»; the Break before it: `turnCardBreak`);
before the night: `before` (no cards), `beforeCards`, `beforeStart` (the header's countdown); the Desgraciat round: `desgraciat` (two cards: its small view), `desgraciatFall`, `desgraciatSeated`, and with many cards `desgraciatMany` (8 especial cards, live: they fall one after another, two at once) or `desgraciatMany-<cards>-<landed>[-live][-undo][-rest]` (up to 14 cards, `landed` songs in, `-undo` for «Enrere» 4 s in, `-rest` adds two cards that don't play; feed/stand-demo.ts)), `&view=historial|cartrons`, `&open=info|premis|horari|bar|ajustos|pad|install` with
`&tab=horari|premis` (Info; none: the tab last open), or `&tab=comandes` or `&tab=cistella` (the bar), `&cards=123,57`, `&install=prompt|steps|installed`, `&prices=<url>` (a /card-prices.json for the Break's price: a demo asks no cloud, so none shows without it; a data: URL will do), and
`&comandes=http://localhost:8750/v1`: ordering without a cloud, from tools/comandes-mock (`npm run comandes:mock --
--port 8750`), which hands over its event and keys at `GET /_mock`. For example
`/player/?demo=play&comandes=http://localhost:8750/v1&open=bar`, or a table's link `…#/26/t/k7m2q`.

## The installable app (D221–D223)

- **Manifest:** `public/player.webmanifest`, served at `/player.webmanifest`. No `start_url`, so an app added to an
  iPhone's Home Screen opens the page it was added from; `id` `/`; standalone; the night sky's colours (a test keeps
  them equal to `--color-night`); a `related_applications` `webapp` entry, so a Chrome tab can tell the app is
  installed (`getInstalledRelatedApps()`).
- **Icons (D386):** `icons/app.svg`, `icons/maskable.svg` and `icons/badge.svg` (the ninos' disco ball,
  `brand/ninos/objects/objecte-bola-discoteca.svg`, as a ball of covers on gold, the same art as the Mac app's icon) are the source
  (`maskable.svg` frames the ball for Android's home screen at Material's 52 dp circle keyline, F70);
  `node tools/ninos/app-icons.ts` renders the PNGs into `public/icons/` (committed: building never needs the renderer).
- **Tab icon (the user, 4 Dec: circular):** the same script cuts `app.svg` to a disc (transparent outside it, the ball
  a little bigger than in the square) as `public/icons/favicon.svg`, plus `favicon-32.png` and `favicon-48.png` for a
  browser that draws no SVG icon. Every page the build serves (player, console, admin, projector, the show's pages, the
  gallery) links those three; the home-screen icons above stay square.
- **Android's bars when installed (4 Dec, B9; researched, nothing to change):** in a Chrome tab the page draws under both
  bars (Chrome 135+, `viewport-fit=cover`). Installed (a WebAPK, standalone), stable Chrome still pads the page below the
  status bar and above the gesture bar and paints them: the status bar with the page's `theme-color` (main.ts, gold in
  `your-song`), the gesture bar with the manifest's `theme_color` (the night). Drawing under them is Chromium's
  `WebAppShortEdgesCutoutMode` with its `enable_standalone` parameter, disabled by default at Chromium's HEAD (4 Dec
  2026; `chrome://flags/#web-app-short-edges-cutout-mode`, issue 407420295). The app already has what it needs for that
  day: `viewport-fit=cover`, and every control clear of the bars with `env(safe-area-inset-*)`. `display: fullscreen`
  (or the CLs' `cover-display-cutout`) would hide the bars, which isn't wanted; Blink's manifest parser drops
  `cover-display-cutout` as an unknown `display_override` value.
- **Installing** (`logic/install.ts`, `device/install.svelte.ts`): Chrome (Android, desktop) hands the page an install
  prompt; while one is held, Ajustos and the home's `InstallPrompt` offer «Instal·la l'app», which opens Chrome's own
  dialog. The home's floating pill sits after the cards with a ✕ that hides it for good on this phone
  (`PlayerData.installHidden`, Q22); Ajustos keeps its row. iPhones can't install from a page: only Ajustos offers it, as a drawer with the steps. Installed (running as
  the app, or a tab of a phone that has it): Ajustos says «App instal·lada».
- **Cards on iPhones:** a Home Screen app starts with empty storage but a copy of the browser's cookies, so the card list
  (numbers, icons, names, and the table) is also kept in the `quina_cards` cookie (`logic/card-cookie.ts`), and an empty
  localStorage restores from it. Ordering's customer token has its own copy, `quina_ct`, on the same path
  (`ordering/logic/token-cookie.ts`); it is only ever sent to comandes. The cookie holds players' own names, so it is scoped to the app's home: `Path=/26/` and
  `SameSite=Strict`, never sent with `/api/` or `/feed`. Every player page settles its address on `/26/` as it opens
  (`logic/router.ts` `settledHref`): `/26/123`, the root `/` and last year's `/?c=` all show `/26/`, so that's the address
  an iPhone adds to its Home Screen, and the Home Screen app, loaded at `/26/`, sees the cookie. (A page *loaded* at `/`
  can't read it: the browser keeps the load's path for `document.cookie`, whatever replaceState shows. That page writes
  the cookie all the same, never an empty list over a copy it can't see, and no Home Screen app opens there.) A card's own link (`/26/123`) adds that card
  from the URL alone, whatever browser opens it (Google Lens opens its own, with empty storage).

## Updates and offline (D222)

"I don't want issues of users having an old version" (the user). So:

- **One service worker, `/player-sw.js`** (`sw/player-sw.ts`; never `/sw.js`, which is last year's kill switch), scope
  `/`, registered with `updateViaCache: 'none'` and served `no-cache`, so every check asks the server. The build bundles
  it on its own (`apps/show/vite.config.ts`) with the player page's files and an id of them baked in: any deploy that
  changes the player changes the worker's bytes.
- **Network first, always.** The worker answers only the player's pages (`/`, `/26/123`) and the hashed `/assets/`, and
  only from the network while there is one. Its cache (`quina-player-<build>`) is the fallback for when there isn't (the night's images aside, below):
  offline, the app still opens and shows its offline screen. Everything else never reaches it: `/console/`, `/admin/`
  (Cloudflare Access's redirect must never be cached), `/api/`, `/ws/`, `/media/` (but the logos, below), `/sw.js`, non-GET requests and other
  origins (`sw/routing.ts`, tested in `apps/show/tests/ui/player/sw.test.ts`).
- **No feed at all** (a first open or a cleared phone while the cloud is down: on 30 Nov its GameRoom answered 503):
  the sky stays empty while the first snapshot is on its way (D225), and once its feed has been missing 3 s it says
  «Sense connexió» (the user, 30 Nov; a phone with a state waits 20 s) and shows its cards from the static card data (`/cards/cards.json`, the covers), on their side 1, with nothing in the
  drum's place, no marks and no round, greyed under the strip, while the feed keeps retrying (`logic/status.ts`
  `homeShown`).
- **The night's images in the background** (the user, 4 Dec 2026: "it should download the covers in the background, so
  they dont show loading the first time user sees them"): every cover of the repertoire and the plan's sponsor logos, in
  the format the `<picture>` shows: JPEG XL where the browser decodes a 1-pixel one (a feature test, never the user agent:
  Chrome 155+, Firefox 158+, Safari 17+), else the JPEG cover or PNG logo (Chrome 131–154); never WebP. The page fetches
  them at low priority into `quina-player-media` (kept across builds), and the worker answers
  `/assets/covers/<id>.<hash>.jpg|jxl` and `/media/<32 hex>.png|jpg|jxl` from it first (`sw/routing.ts` `isNightMedia`;
  other `/media/` paths, the audio, and the covers' plain names still pass through). Every name it keeps changes with its
  content, so nothing it holds is ever stale and it never checks again; what the night no longer names (a new
  repertoire, a cover prepared again) goes. The build's own files (fonts, ninos, stickers, illustrations) are kept as the
  worker installs.
  - **A tiny picture of every cover first** (24 Dec 2026, the user: "they shold have very low quality at first and then
    load higher quality later"): the covers' sheet, all of them at 40 px in one image (28 KB as JPEG XL, 44 KB as JPEG),
    by song id, under its content's hash (`/assets/covers/sheet.<hash>.jxl|jpg`, made by apps/cloud/scripts/assets.ts,
    named in the page's covers index and preloaded). Every Cover draws its square of it as its background
    (packages/ui/data/cover-source.ts `coverSquare`) and its own file comes over it. With it, the drum asks only for the
    files of the tile it rests on and two on each side, as each Spin starts, and shows the rest as they are kept
    (`device/covers-here.svelte.ts`); before, a round's first Spin asked for all its songs' at once, about 50 files. The
    laptop's own page has no index, so no sheet: there each cover loads as it comes into view.
  - **How fast** (17 Dec 2026, `logic/precache.ts` `TRICKLE`): the sheet and the phone's own cards' covers at once, a card added later
    too. The rest starts within a minute, at random, then one image every 2.5 s or so, the round's songs first, the
    logos last: about 8 minutes of the page open. Hundreds of phones open together at the doors, on the mobile cells the
    laptop's hotspot and the card payments are on; all at once, 400 were 2 GB in the first minute.
  - **What's on screen never waits for it**: an `<img>` asks for itself, and what the screen fetched costs the trickle
    nothing (the HTTP cache). The order comes from the printed cards and the round's public side, so nothing a phone
    fetches tells the next song.
  - **The page drives it, not the worker**, which a browser stops soon after its last event. A page put away pauses, and
    goes on from what it has when it shows or opens again; an image that fails is tried again later, after the others.
    Nothing is fetched while the phone asks to save data.
  - 2026: 135 covers, 2.0 MB as JPEG XL (3.5 MB as JPEG), and 92 logos, 2.4 MB (4.6 MB as PNG), once a night.
- **A new deploy reaches every open phone by itself** (the user, 5 Dec 2026: "if they have to reload the site, they must
  do it … ALL phones must get the update as soon as possible, even if the players dont refresh the screen"). The deploy
  stamps each page with its build (`<meta name="quina-build">`: an id of its files, the player's worker and covers
  included, and the deploy's time; apps/cloud/scripts/stamp.ts) and lists them in `/version.json` (no-cache). The page
  hears of a newer build from its feed (every snapshot names it, and a deploy restarts the GameRoom, so every phone
  reconnects to one within seconds) and from its own look at `/version.json` when it shows again, the network comes
  back, it returns from the back-forward cache, and every minute while on screen (packages/ui/client/update-watch.ts).
  Only a later deploy with other code counts at once (`isNewerBuild`); an older one (`npx wrangler rollback`) counts
  once `/version.json` still names it 30 s later, so an edge's few seconds of lag after a deploy never send a page back.
  Then the worker updates (it installs, skips waiting and
  takes over; the reload waits 2 s at most for it) and the page reloads at once (`logic/update-gate.ts`), unless that would lose or
  break something: a number half typed on the pad, a text field in use, an order being placed or paid (those hold it
  even in the background); on screen it also waits out a finger down, a product's choices, the Check's result and the
  your-song moment, and a second and a half without a touch. Drawers don't hold it: the drawers and the bar drawer's tab
  and pages come back after the reload (`logic/update-restore.ts`), the cards, the cart, the order and Info's tab are
  on the phone already, and the feed's last state opens the page (`logic/boot-cache.ts`). Each tab counts its tries for
  one build (sessionStorage): an edge still serving the old page gets another try after 30 s, 1, 2, 5, then every 10
  minutes, never a loop. Drilled end to end in `tools/e2e/hotfix-drill.spec.ts`.
- **A build file that won't load** (3 Dec: a page of one deploy asked for `/assets/` files only another one had, and the
  phone stayed blank): `index.html`'s first script reloads the page once, past any cached copy (`?quina-reload=…`,
  dropped again before the app reads the address), when the entry script, a stylesheet, a preload or a later chunk
  (`vite:preloadError`, a failed `import()`) fails; at most once per 10 minutes in a tab (sessionStorage), so it never
  loops, and an entry that still fails then says «No s’ha pogut obrir la Quina Musical. Torna-ho a provar.». The worker
  never keeps or serves a page's HTML as a build file (`sw/routing.ts` `assetMissing`): the old copy if it has one, else
  a 404. The cloud carries the previous version's files into each deploy and answers a missing one 404, never with the
  page (apps/cloud/README.md). Tested in `tools/e2e/player-files.spec.ts`.
- **Where:** only the cloud's player, at the site's root over HTTPS. Development, demos and the laptop's `/player/` pages
  register no worker (a LAN page over plain http can't have one anyway).
- **Last year's leftovers:** `logic/cleanup.ts` removes other workers and caches once per edition, and keeps ours
  (`config.ts` `LEGACY.ourWorker`, `ourCachePrefix`).
