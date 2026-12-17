# Platform handoff

The single place to resume Platform's work from. Sessions get cleared, so keep it current at each milestone.

## What's left (28 Nov, after the realistic test)

The user, after today's realistic test in production: "it went HORIBLY WRONG. yes, the songs played and the player app mostly works. but the console logic is very bad, the transitions need a lot of improvement, the setup and startup is confusing, the show page (projected screen) has absolutely nothing to do with the design from the mockups."

What follows was checked against the code, docs/requirements/operations.md and docs/night-runbook.md on 28 Nov evening, not taken from earlier notes. Platform's area is the setup and startup, the cloud and the feed, and the rehearsal tooling. The console's logic, the transitions and the projector's design belong to Frontend and Sound engine, and are only mentioned here where my tests failed to catch them.

### 1. The setup and startup, as a non-developer lives it

**A non-developer did not start today's test: I did, as a developer.** Everything below comes from the runbook (docs/night-runbook.md), checked against the code, plus what happened today.

**Once per laptop:**
1. Clone the repo.
2. Install Homebrew, node, uv, rubberband and Chrome.
3. Get `apps/cloud/.env.link`.
4. Run `npm run setup:laptop`.
   - **Broken as written.** The runbook's command has no `--repertoire`, so setup.ts defaults to `default`. R2 holds only `manifests/2026.json` (checked with `/api/sync` today). So step 5, the media pull, fails on a new spare laptop. It needs `-- --repertoire 2026`, and the runbook doesn't say so.
   - **Stale.** The "spare-laptop dry run READY" was on 24–25 Nov, before the 2026 repertoire and R2 by content (D248). No laptop has run setup end to end since.
   - **Not done on this Mac.** setup:laptop creates the Chrome profiles in `~/Library/Application Support/Quina/`, and it hadn't been rerun here since that change (f63af09f). I made the folders by hand today.

**On the day,** from a closed laptop to the doors (runbook steps 1–10):
1. Phone A tethered by USB with its hotspot (and a password). Phone B on standby.
2. Power, the PA by cable, the projector by HDMI as a separate display.
3. Terminal 1: `caffeinate -dis`.
4. Terminal 2: `cd apps/show && npm start -- --lan --repertoire 2026`. It builds the show, then prints the console's LAN address with its token.
5. Terminal 3: `cd apps/cloud && npm run link`.
6. The show page: a one-line `open -na "Google Chrome" --args …` command with eight flags, a profile path, `--kiosk`, and `&fresh=1` the first time only.
   - **Then someone must click Start on the projector's own screen** (or press Enter or Space with it focused). That's the browser's audio unlock; until then the engine is `locked`.
   - Today the kiosk didn't go full screen at first.
7. The tablet: join the hotspot and type `http://<laptop IP>:5174/console/?t=<token>`, copied from terminal 2's output.
   - The runbook says "or the console's QR". **That QR (LanQr.svelte) only appears on a console already opened on a LAN address.** The laptop's own console on `localhost` shows none, so the first pairing is always typed by hand.
   - Today the Mac changed network three times (172.26.205.80, 192.168.10.153, 192.168.10.31), so the printed address went stale. Since f54eb5f8 the relay reprints it when it changes; the preflight was fixed in 2f69f56c.
8. The Wii remote:
   - Pair it once with MacWiiPair. That's untested (U220).
   - Open the laptop's console with a second long Chrome command, then Comandament → Connectar.
   - Do a walk test from the stage.
   - **Not exercised in any test so far.**
9. The preflight: `cd apps/cloud && npm run preflight`.
   - **Wrong as written:** without `-- --repertoire 2026` it checks the default repertoire. It reports 77 songs, and «Relay: it serves repertoire "2026", not "default"» as a FAIL. setup.ts's closing hint has the same omission.
   - The output is about 30 lines. Several WARNs are expected today, and a non-developer can't tell expected from alarming: provisional hooks, placeholder voices, laptop speakers, no projector.
   - Today it also reported a FAIL that wasn't real («Media files … missing», against a stale local manifest while the cloud wasn't reachable); fixed in aed18cc8.
   - And it PASSed «Browser: … in kiosk mode» for the wrong Chrome: a kiosk left running since the 27 Nov test (profile `/tmp/quina-show`). That kiosk had reconnected to the new relay as a second show page, and I had to quit it.
10. The sound check, and the projector's delay calibration: a third Chrome command, `test.html`, filmed in slow motion.
11. **Starting the night: console → «Menú» → «Començar la nit».** The user couldn't find it today. They looked for a Start on the main screen and found only «Llançament», the prize-throw music. The only hint is a small note in the «Abans de la nit» panel.

**What else needed a developer today:**
- **A Game replaced by a reload.** A reload of a `fresh=1` tab started a new Game mid-test, at 11:55 Begur time. `fresh` is now one-shot (11948775), but a relaunch from a command line carrying `&fresh=1` still starts a new Game.
- **The Game ended without explanation.** When I restarted the show in test mode, the Game sat at «Final de la nit» (scene `after`), and I don't know who ended it or why.
- **Asking which process is which.** The user had to ask "what are the 3 shells?".
- **The kiosk.** A developer reopened it full screen on the same Game.
- **Restarts.** Every restart (relay, show page, console) needed someone to know the commands, the profiles and the click on Start.

**What D282 (the Mac app, on hold) would have to cover,** so that none of the above needs a terminal:
- **One button to start, one to stop.** Start runs caffeinate, the relay with `--lan --repertoire <name>`, the link, and the show and console Chrome windows with their profiles and flags. Stop stops all of them cleanly.
- **New Game or resume, as an explicit choice.** Never a URL flag that survives into a reload or relaunch.
- **Finding and closing stale show pages** from earlier runs (`/tmp/quina-show`, other profiles) before starting.
- **Status lights:**
  - relay up;
  - link online and in sync;
  - cloud reachable;
  - show page connected, and whether it's waiting for its Start click;
  - audio clock running;
  - consoles connected;
  - Wii remote;
  - projector as a separate display;
  - power, and laptop speakers vs the PA.
- **Pairing the tablet:** the current LAN address and token as a QR, updated when the network changes.
- **The preflight** run with the right repertoire, its results in plain words, and the expected WARNs marked as expected.
- **A test-mode switch for rehearsals (`--test`),** off for the night.
- **The same app on the spare laptop,** including setup with the right repertoire.

### 2. The cloud and the phones' feed

**Built and live** (version `759b4691`, from `7f28fa9e`):
- One GameRoom per edition, with journal sync by `seq`.
- The public feed as a whitelist. Every privacy rule in operations.md is enforced in projection.ts and covered by tests and the e2e's forbidden keys.
- Phones reconnect with backoff and jitter and resync from a snapshot.
- Consoles through the cloud, with the test tools kept off them.
- Admin's plan, logos and plan-B resume.
- R2 by content (2026: 2,772 blobs, 8.04 GB; a dry run today shows 0 to push).
- `/api/stats` and the preflight's «Daily usage».
- The QR domain on the same Worker.
- The installable player, and the strict sponsor-logo rule.

**Untested at the night's scale:**
- **(17 Dec: superseded. `npm run loadtest` now models today's phone and the whole night, against a cloud of its own: README › Load test.)** Until then the only load test was 24 Nov's: 400 simulated phones, under `wrangler dev` on this Mac, a 3 × 30-song script, never against the deployed Worker. Its estimate ("a pessimistic night is about half the daily quota") predates:
  - the 12-round plan with 96 prizes and 58 sponsors (a bigger snapshot);
  - drum seeds and targetId;
  - the beat (deltas about once a minute, capped at one per 4 s; outgoing messages are free);
  - **the logos phones load.** Each `/media/*` request runs the Worker even when Cloudflare's edge cache answers it. So 400 phones loading 56 logos once each is about 22,000 Worker requests, not in the 24 Nov estimate of 20,000–50,000 out of 100,000. Browsers then cache them for a year.
- **The usage counter only counts the GameRoom's own requests** (domain/usage.ts), not the Worker's. So «Daily usage» undercounts the Worker's 100,000 a day by every `/media` and static-route hit that never reaches the GameRoom.
- **The real number of phones has never been seen.** Today's peak was 3 phones (330 billed GameRoom requests, 0.3%).

**Real devices (U19):**
- The phone app broke on iOS 18 today: Historial and the cards were blank, because the strip-fade mask relied on scroll timelines. Fixed in 20c8423e, e6d95db1 and 7f28fa9e, and Frontend's support lint (`packages/ui/baseline.ts`) now catches that class of bug.
- **The fix was only verified on the iOS 27 Simulator with the feature forced off.** The user hasn't confirmed it on their iPhone (iOS 18.6.2).
- The tablet, iPad or Android, has never been used on a real phone hotspot, so the runbook's client-isolation question is untested.
- The cloud console with an organizer's Google login has never been used on the night's network.

**Admin, the plan and the logos:**
- **The cloud's plan is a placeholder:** the Orchestrator's example bundles (`temp/wip prizes/2026-example-bundles.json`), not the organizers' real prizes.
- 56 of 58 sponsors have a logo. s-and-s and peixos-arnau have no file (U16).
- The logos were cleaned by an agent and uploaded with the edition tool. **No organizer has uploaded a logo through Admin's Google login yet** (U16).
- The edition file (D116) is built but not committed (U75).
- U126 (were Admin edits lost to the 26 Nov plan-save bug?) is unanswered.
- The cards on the QR domain are the 699 temporary ones; the real cards are 4–5 Dec.
- Moving the cards into the repertoires (queue item 3, 1–3 Dec) isn't done.

**Plan B paths:**
- **Takeover by a spare laptop** is covered by link.e2e and unit tests, but has never been done between two real laptops.
- **The laptop-only presenters' rehearsal** has never been rehearsed.
- **Admin's manual resume** is covered by the cloud's tests, but has never been done by a person.
- **Access on quina.barrakudesbegur.org** (D337, deploy-plan step 7.4) is set (29 Nov), but the laptop's `.env.link` still points at quina-dev until the user moves it; quina-dev goes after that (step 7.6).

### 3. The rehearsal tooling, and why it passed while the test went wrong

**What the e2e (`tools/e2e/show.spec.ts`, `npm run test:e2e`) is:**
- One show in headless Chrome, with audio output disabled (`--disable-audio-output`, since 28 Nov).
- The **default** repertoire (last year's 77 test songs) and a **2-round** test plan, not 2026's 135 songs and 12 rounds.
- A fixed Queue (`?queue=`) so the claims really win.
- Driven **through the protocol, as commands**, not by a person tapping the console. The console is only read through its `data-testid` hooks.
- Its own relay, scratch link folder and Chrome, with the Worker under `wrangler dev`.
- It covers rounds 1–2: before → intro → Shuffle → three landings → Parlem → Aguanta → Suspense → a claim reviewed and discarded → a Line → a two-card Bingo → the Interval → round 2's first landing. Along the way it checks every screen's `data-scene` and the phones' state, and that phones get nothing private.

**What the e2e doesn't cover:**
- Rounds 3–12, the Descans and Llançament, the special round, the finale and the end of the night, Pausa, Panic recovery, resume and takeover, and «Proves».
- The 2026 repertoire and plan, and a real pace.
- **How anything sounds:** the audio is off, so it can't judge transitions.
- **What the projector looks like:** there are no screenshot comparisons against the boards, so it can't see that the stage doesn't match the mockups.
- **Whether the console's logic makes sense to a presenter:** it sends the right commands itself, so it never meets the menus, the hidden «Començar la nit», or the order of actions.
- **The startup procedure:** it never runs the runbook's commands, profiles, the Start click or the preflight.
- Safari or iOS, real devices, the deployed Worker, and a network change.

**`desgraciat-live.spec.ts`** is an opt-in run of one Desgraciat round against the deployed cloud, with one phone. Like the e2e, it checks state, not experience.

**«Proves» (D292):**
- Sound engine unit-tested its gates and `testJump` from 14 moments, and Frontend tested the card.
- I only checked that the card appears on the laptop's console under `--test`.
- **No test runs a reset or a jump end to end, and I don't know if the user used them today.**

**Why everything was green while the test went wrong:**
- Every deploy today was gated on the e2e, and it passed every time.
- The e2e proves that the engine, the journal, the cloud's projection and the screens' state hooks agree, and that privacy holds. It has no assertion about the presenter's experience, the sound, the visual design, or a non-developer's setup.
- So "green" meant "the plumbing agrees". I reported it as "tested" without saying how narrow that is.

### 4. Reported as done, but not fully done (Platform's)

- **"`npm run setup:laptop`: one command to set up a show laptop" / "spare-laptop dry run READY":**
  - as written in the runbook, it fails on a new laptop (it tries repertoire `default`, which R2 no longer has);
  - the dry run predates 2026 and D248;
  - this Mac's Chrome profiles were missing.
- **"The night runbook":**
  - its preflight and setup commands lack `--repertoire 2026`;
  - step 6's "or the console's QR" isn't true for the first pairing;
  - it's 10+ manual steps with three terminals and three long Chrome commands. **It isn't usable by a non-developer**, and D282 is on hold.
- **"A pessimistic night is about half the daily quota":** from a local load test on 24 Nov, before logos on phones and the real plan. It was wrong: the logos and the Break's prices make a night of 400 phones about 150,000 Worker requests, past the Free plan's 100,000 a day (17 Dec's load test). **The account must stay on Workers Paid through the night.** The usage counter still doesn't count Worker requests.
- **"The e2e covers the phones' production path":** true for the plumbing (wrangler dev, default repertoire, Chrome only, 2 rounds), not for the night's path.
- **"Preflight: fix every FAIL, then READY":** today it gave:
  - a wrong FAIL without `--repertoire` (still in the runbook);
  - a false media FAIL (fixed);
  - a PASS for a stale kiosk from another test (not fixed: it can't tell which Chrome is tonight's);
  - a stale LAN address (fixed).
- **"The player works on phones":** it didn't on iOS 18 until today's fixes. Those fixes haven't been confirmed on a real iOS 18 device.
- **"The test tools are ready" (D292):** built and deployed, but with no end-to-end test, and the user's experience of them is unknown.
- **"Each rehearsal: the preflight; watch the daily quota":** never done at the scale of a real rehearsal with phones. Today peaked at 3 phones.
- **Leftover processes:** a manual test leaves Chrome kiosks and relays running (the 27 Nov kiosk ran for a day). Nothing in the tooling finds or stops them.
- **Open, still waiting on the user:**
  - U16: the logos through Admin;
  - U19: real devices;
  - U64: R2's payment method;
  - U126: whether any Admin edits were lost;
  - U220: the Wii remote with MacWiiPair.

## Now (2026-11-28, after the user's prod test)

- **The prod test is over** (the user: "you can stop everything"). Nothing runs on this Mac; the cloud's plan is back to 27 Dec 17:00/18:00 (the test plan saved in `data/link/backups/`). Live: `b57a3eb6` (from `e6d95db1`). The previous session's `wt-fix` and my `wt-guard`/`wt-e2e` worktrees stay (mine are unlinked); a hook refuses removing worktrees by hand.
- **R2 needs no push:** `media push --repertoire 2026 --dry-run` says 0 changed, and the preflight from the main checkout passes. The test's FAIL came from a stale local manifest used when the cloud's couldn't be fetched (the Mac switching networks).
- **Done after the test:** the preflight names its media fallback (`aed18cc8`: a WARN with the local copy's date, not a FAIL); `/media/*` stays same-origin with the screens (`470454d9`, D287's canvas); Sound engine's `LOGO_PATH_RE` (`284b8d0a`) with my write mode on PUT /api/plan, `link.plan` and the edition tool (`168d1c2d`). Live as `54fa6b59`.
- **Done by Frontend (live in `759b4691`):** the support lint I suggested, against `animation-timeline`/`view()`/`scroll()` outside `@supports` (the e2e can't see Safari 18: Playwright's WebKit is newer, this Mac's simulators are iOS 27). Prize `image` paths are still any string: apply `LOGO_PATH_RE`'s rule if a canvas ever reads them.
- **Found today:** a 27 Nov kiosk (profile `/tmp/quina-show`) was still running and reconnected to a new relay as a second show page; I quit it. Reloading a `fresh=1` tab started a new Game (now one-shot, `11948775`). The Mac switches networks (172.26.205.80, 192.168.10.153, 192.168.10.31), so the relay now prints its address again when it changes.

## Before (2026-11-27)

- **D227 and D235, the realistic run in production (27 Nov):**
  - **The edition tool's shared parts** (tools/edition, `npm run edition`): `check`, `upload` (preview, then `--yes` saves the cloud's plan to `data/link/backups/` and PUTs; `--start "YYYY-MM-DD HH:MM"` moves the start, Begur's time, and the doors an hour before, for a test, without touching the file), and `logos` (sips to the 300 KB limit, POST /api/media, paths written into the plan). The laptop's service token may now save the plan and upload images (a separate agent token is U63). `build 2026` assembles the plan source, the repertoire's songs (Sound engine's `editionSongs`) and its cards (song ids) into `data/editions/2026.json`, checked with the protocol's `checkEdition` (628 KB; committing it waits on U75).
  - **The plan is up on the cloud:** `data/editions/2026.plan.json` (tracked): D192's order with D193's and D226's sides, the 10-minute Descans after round 6, the Orchestrator's example bundles (96 prizes, 58 sponsors, 55 logos; no money), 27 Dec times. The old plan is saved in `data/link/backups/`. The test's start time is U204: re-upload with `--start`, then a plain upload restores 27 Dec.
  - **The 2026 temporary cards and covers are on both names** (`db958fd2`): deploys now name their repertoire (`QUINA_REPERTOIRE=2026 npm run deploy`; assets.ts refuses dist/ without one).
  - **The voice cues sync** (roots `voice-cache` and `voice-data`, D198, D202–D204; `voice/` left out of the default repertoire's `cache` and `data` roots), with a preflight check (FAIL a missing cue or file, WARN placeholders). The Worker's `SYNC_ROOTS` takes them, so they go up with the next push.
  - **The 2026 media is in R2, by content (D248; last pushed 28 Nov after Sound engine's renumber):** `manifests/2026.json` names 2,783 files in 2,772 blobs, 8.04 GB, 0 unnamed. 135 songs: pool 1 has 70, pool 2 has 70, 5 shared (5, 44, 46, 54, 62); the 66 renumbered songs cost nothing (same blobs), the 2 new ones (#93, #112) went up. Folders named `_retired/` (dropped songs, kept locally) are never synced (`b4aa6fb`). When Sound engine changes hooks, stems or voices: push (only new hashes go), then `npm run media -- prune` and `--yes`. Since `e3de22c4` R2's transient `10001` errors are retried. `data/*/repertoires/2026-before-final` is the old fetch's, never pushed; deleting it waits on the user.
  - **The preflight** now FAILs a stale show build (Sound engine's build stamp, `distProblem`) and WARNs provisional hooks. My tests remove their temp folders (5,500 had piled up, 2.1 GB, deleted).
- **In progress (27 Nov, evening), nothing half-built.**
  - **Step 6.5 is done (27 Nov, about 8:15 pm; D246, D247):** all of `pools/` is deleted: 1,903 files one by one from its old manifest (`wrangler r2 object delete`), then the rest (older files the manifest no longer named) with the dashboard's folder delete of `pools/default/`, at the user's suggestion. The bucket root holds only `repertoires/`; `/api/sync` shows 2026 with 2,796 files, 8.18 GB, and a dry run shows 0 to upload. The rule `pools-before-d178` is removed: nothing in the bucket expires (D246). U161 is moot.
  - **D248 is live** (`5cc26fce`, then `e3de22c4`): the routes, push, pull and prune as the README's media section says; deploy-plan step 6 is the runbook.
  - **U204, the test's start time, from the Orchestrator:** `npm run edition -- upload data/editions/2026.plan.json --repertoire 2026 --start "2026-11-27 HH:MM"` (preview), then the same with `--yes`. After the test, the same without `--start` restores 27 Dec 17:00/18:00.
  - **Every deploy from now:** `QUINA_REPERTOIRE=2026 npm run deploy`, from a detached worktree at the tested sha, after the e2e there.
- **Resume here (the deploy cycle, as run all day on 27 Nov):**
  - Make a detached worktree in your scratchpad (`git worktree add --detach <scratchpad>/wt-fix origin/main`) and link it as "The shared tree" says below. Then for each sha: `git checkout -q --detach <sha>`, and relink new root node_modules entries (`for e in <repo>/node_modules/*; do n=$(basename $e); [ "$n" = "@quina" ] && continue; [ -e node_modules/$n ] || ln -s "$e" node_modules/$n; done`).
  - The e2e: `cd tools/e2e && QUINA_OUT_DIR=<repo>/data/out npx playwright test --reporter=line` (1 passed, 1 skipped, about 4 min). Not in the shared checkout. **4 Dec:** the cloud's tests and the e2e do run side by side, as `npm run gate` runs them (3 rounds of `npm run test:checks` beside the e2e, then the gate's runs, no hang); what must not overlap is the start of the cloud's `npm test`, `scripts/assets.ts --quick`, which copies apps/show/dist while the e2e's build empties and rewrites it, so the gate runs that copy first, alone (`cloud-assets`). The 27 Nov hang in link.e2e wasn't reproduced and its cause wasn't found; the cloud's Node tests now fail a test after 2 min with its name (`--test-timeout=120000`), so a test that hangs fails in minutes; a file that stays up after its tests would still hold its run (the gate stops a step at 20 min). Not `--test-force-exit`: on a loaded machine it lost a file's results on their way to the runner (seen in the Mac app's suite, 4 Dec).
  - Deploy: `cd apps/cloud && QUINA_REPERTOIRE=2026 npm run deploy`. Verify the name (`/`, `/26/123`; `/console/` and `/admin/` 302 to the Google login), and `/api/ping` and `/api/plan` with the token from `.env.link` (`QUINA_CLOUD_URL`'s wss origin as https; headers `CF-Access-Client-Id` and `CF-Access-Client-Secret`).
  - Then a deploy-plan.md row and this file's deploy list, committed by path; `git fetch`, rebase onto origin (check the incoming commits don't touch apps/cloud), push the explicit sha.
- **The player's PWA is live (`956645b2`, 27 Nov, D221–D223).** Agreed with Frontend: the worker `/player-sw.js` (scope `/`, `updateViaCache: 'none'`; never `/sw.js`, which stays last year's kill switch), caches prefixed `quina-player-`, `/player.webmanifest`, fixed icons under `/icons/` (`player-192`, `player-512`, `player-maskable-512`, `player-badge-96`, `apple-touch-icon-180`, all `.png`), from the UI build's public folder at `apps/show/dist/`. The worker never answers `/console/`, `/admin/`, `/api/`, `/ws/`, `/media/`, `/sw.js`, non-GET or cross-origin requests (Access's 302 must never be cached). Done: scripts/assets.ts copies the three into dist/ (and warns while the UI build lacks them); static/_headers gives them `no-cache` (the manifest `application/manifest+json`) and hashed `/assets/*` a year, immutable; test/node/static.e2e.test.ts checks it; live since `650d9089`. When Frontend's files land: check them live after that deploy (the deploy's PWA warning goes).
  - **For Sound engine when the pause lifts** ("not now" in docs/HANDOFF.md since 27 Nov: Sound engine does important tasks only): the relay's `--dist` serving (apps/show/relay/server.ts `serveFile`, one `cache` per target) needs the same `no-cache` for `/player-sw.js` and the manifest, and a MIME type for `.webmanifest`. Service workers need a secure context, so on the venue LAN over plain http (not localhost) the worker won't register at all; the relay part matters only for localhost.
- **Just done (26 Nov):**
  - **Thirty-four deploys** (deploy-plan.md), each tested on its sha first:
    - `94b395be` (`2503050`): the plan-save fix;
    - `fddfdc1d` (`a89826f`): step 1 of the paced Check;
    - `ec6983b0` (`242a8cd`): step 2 (D127–D165);
    - `d963856b` (`ba17a40`): the Desgraciat's finale (D166–D172);
    - `18f816f5` (`fd9feaa`): a song's first play slower (D174, D175). The shared reducer folds `playedBefore`; the settings check takes `remoteShake` (D148). The new state fields stay off phones (the projection copies named fields only).
    - `c93f219c` (`161c3f6`): the repertoire (D178), D177 and D180. The media sync keeps each repertoire under `repertoires/<name>/` (v2 manifest); `fellLast` stays readable in older journals;
    - `228d23ab` (`f4185fd`): the cloud's step B of card sides (queue item 4);
    - `5a57015e` (`ec4912c`): cards in sides, with my two readers (`5ff17b7`);
    - `f63790a9` (`593fef2`): screens only (round names, the phones' confetti);
    - `0948f16b` (`c612e95`): screens and card-types.json only (the finale's screens, D193's labels, D192's Throw, D194);
    - `e86ecb72` (`2fe0ace`): the console only (D195, D196, D199);
    - `e1fb7821` (`1dfc1ea`, 27 Nov): Frontend's labels and the phone's add-card drawer, and the preflight's clock check (`8c884a8`: time.apple.com from the Laptop group, WARN past 2 s, FAIL past 60 s, since the doors cues count down by it);
    - `d2155f8a` (`92f531e`): the voice cues' engine side and the drum roll, and the «Veus» slider;
    - `514a042c` (`5d91be5`): Frontend's first modern-web fixes;
    - `55028805` (`5fda630`): the audit's batch 2 and reduced motion (D209);
    - `057f4fcc` (`6aff25e`): the player's maximum width (D212) and the UI sounds (D206–D208).
    - `3cb67cbf` (`9a168b6`): screens only («Aquest cartró no existeix», the garland's lights, the falling comet, beams to the edge).
    - `c7289263` (`a843dff`): screens only (the icon family, H1, R8).
    - `9ca2350b` (`81ba3e0`): screens only (the design system's foundation, D210, D211; the 15.4 fallbacks go, D219). The gallery (`apps/ds`) stays out of the build.
    - `1da4c336` (`cca19f4`): screens only (the player's fixes from the user's Android test: no tap highlight, no pull-to-refresh, full-height layers).
    - `bd1dbd97` (`8912640`): screens only (no welcome flash on reload, the home's labels);
    - `650d9089` (`1cd2bb9`): mine, the serving of the player's PWA (no-cache for its worker, manifest and icons; hashed assets a year, immutable). Checked live on both names.
    - `7497175b` (`13e7c19`): screens only (the ninos, the sponsors redone D216, the QR panel, the card and song components D1–D6).
    - `7bb3cc92` (`de04d5e`): screens only (the panels family: native dialogs and sheets, the drawer fixes, tickets and prize cards).
    - `133446fd` (`c7e9058`): screens only (the buttons family: the hold buttons, the SoundPad grid, the "on" stripes, the pressed look).
    - `ae688f69` (`47a6e09`): screens only (the ✗ marks back to the error red, long card names, the projector's last three on SongTile).
    - `1909c987` (`17bc4ca`): screens only (the phone's sponsors row, components on the palette, the Break's countdown Ring, the error red).
    - `a0650f6e` (`efe30fb`): screens only (the controls family: switches, tabs, the Cerca search, the slider, the «Editar» drawer).
    - `acf7c5a2` (`6dbc57d`, pushed as `3aa5879`): Frontend's phone home and D226, Admin's banner and sounds sent to the phones, and my GET for them;
    - `c4449e5c` (`1c367a1`, pushed as `2968b58`): the laptop's token saves the plan and uploads logos; the preflight's show build and provisional hooks; tests clean their temp folders;
    - `db958fd2` (`2c37ec3`, `--repertoire 2026`): the 2026 temporary cards (both types two-sided) and 136 covers on both names.
    - `bc4113ec` (`81c8205`, `QUINA_REPERTOIRE=2026 npm run deploy`): Frontend's `96f6ee8` (the home's fixed garland, the drum's landing, your song's gold), the push's `--dry-run` and the deploy's repertoire guard; the 2026 cards and covers kept.
    - `8ae5bf1d` (`067fd01`, repertoire 2026): the Worker's sync takes the voice cues' roots (`voice-cache`, `voice-data`).
    - `956645b2` (`48fda40`, repertoire 2026): Frontend's player PWA (D221–D223): `/player-sw.js`, `/player.webmanifest` and `/icons/*` served `no-cache` on both names; the deploy's PWA warning is gone.
    - `9ceb373f` (`ea5c234`, tested as `a38dba4`, repertoire 2026): D237's public drum seeds for phones (`PublicRound.drumSeed`, `PublicSpin.spinSeed`; the Spin's `drum` stays private, U206), and D229's `soundTest` through the cloud's command check. Frontend's dev copy of the feed (`apps/player/feed/project.ts`) doesn't carry the seeds yet: theirs, with the phone's drum.
    - `ca3c0a3d` (`8659ff1`, tested as `3ded3ed`, repertoire 2026): Frontend's `3e3cb15` and `e190854` (the drawers, forms and toasts, add another; the console's Descans picker, Sons automàtics, Prova de so, Cartrons venuts); the media sync's retries and resume; the settings' `finalLapStinger`/`voicesOn` optional and `autoSounds` checked (D237), so the engine drops the mirrors.
    - `a242fba5` (`a5db23c`, repertoire 2026): Frontend's phone drum matching the projector's (`3a0d00b`, D237, the drum's physics in packages/rules) and the cells' playing ring; Sound engine's `addCardsInPlay` (journaled as `cards.set`), `twoLevelHold` and the relay's `from` stamps, and the mirrors' removal (`717cbf3`).
    - `5cc26fce` (`f817bf9`, repertoire 2026): D248, R2 by content (blobs and v3 manifests); v2's routes gone.
    - `e3de22c4` (`51a5aa2`, repertoire 2026): Frontend's `7d68998` and everything under it (the Premis drawer, the throw and storm icons, the lock UI); D234's cloud ids; the blob PUT's 503 for R2's transient errors; the preflight's «Reduce motion» WARN.
    - `837b4f33` (`66f0968`, repertoire 2026): Frontend's cascade layers (production orders CSS as development does; the hold buttons' `touch-action` in production) and the CSS order check.
    - `64ced39e` (`70065cb`, repertoire 2026): D251, «Quina del Desgraciat» on every screen; the 2026 card-types.json's especial side 1 «Desgraciat» (Sound engine updated the file; R2 got the one changed blob, and the old one was pruned).
    - `58be65b4` (`51c0d22`, repertoire 2026): the phone header's «Desgraciat» fallback below about 360 px (D251); comment-only renames.
    - `3643c9ea` (`6652e44`, repertoire 2026): the phone drum's performance (each Spin solved in an inline Web Worker; only the ring restyled per frame; the solver's golden test). No CSP is set anywhere, so the `blob:` worker loads.
    - `7617c6af` (`feaaa2e`, repertoire 2026): the new cover 122 (Sound engine swapped a wrong Christmas best-of for the song's own album); R2 got it with D260's 40 renamed analysis files (41 blobs, the 41 old ones pruned).
    - `b488bafa` (`b4aa6fb`, repertoire 2026): Sound engine's renumber (135 songs, 66 new ids, 2 new tracks), its 135 covers and the remade temporary cards (699, `checkLabel` in card-types.json); `/cards/*` byte-identical to the data on both names.
    - `3aa936b9` (`aa4c4d6`, repertoire 2026): Frontend's phone jank pass (the reel's attribute is now `data-phase`); the live Desgraciat run then passed against quina-dev with `QUINA_REPERTOIRE=2026` (it leaves a rehearsal Game as the current Game, never a plan).
    - `9516f6be` (`a2083a5`, repertoire 2026): Frontend's D266 (every screen names a card side by card-types.json's `checkLabel`; its reader is strict, so a file without `checkLabel`/`shortName` reads as no types). The served card-types.json has carried both since `b488bafa`.
    - `84998894` (`d52edb5`, repertoire 2026): Frontend's canvas-redraw fixes (`855935c`: the phone's Check strip and Admin's notice no longer 0 px, Londrina in capitals with a lint, the console at 1194 × 834, the Pausa nino, «Seguides», the Wii note naming MacWiiPair, the ✗ red).
    - `3e96560a` (`90f45de`, repertoire 2026): the projector's Line and «QUINA!» Celebrations (gold round plate, corner ninos), a phone opened offline drawing the drum's covers, lower-case am/pm, the console header's Heat labels, the pace presets at phone width.
    - `c9865a9e` (`ebeea86`, tested as `057ff2a`, repertoire 2026): D277, the public Spin's `targetId` from its start (my projection) and the phone drum resting on it (Frontend's `453f971`); the e2e's headless Chrome gets `--disable-audio-output` (this Mac's CoreAudio stopped pulling Chrome's audio on 28 Nov, freezing every run before the first landing).
    - `68340f6f` (`843bb85`, repertoire 2026): D279/D280 in the console (the bare padlock, level 2's stripes, the side chip hidden when it repeats the round, the Efectes pads at 1194 × 834, the demo plan «Quina Quina! 3», the menu's light dismiss, Pausa's music named).
    - `cf9e4ea9` (`9defcd2`, repertoire 2026): «#57» card numbers on the phone, the near-win chime and buzz back (D278), the toast off the header, the console's pre-night cleanup.
    - `ff40c7c4` (`6ee5d54`, repertoire 2026): Frontend's D276 (every stage scene at 4:3, 16:10 and 16:9), stage fixes, U225's thick Check marks; Sound engine's `c91a721` (the flag and moon count from the plan's start until round 1, so phones' end time does too).
    - `a4bcdd18` (`95580b6`, repertoire 2026): D284's console banner for `audioStalled` (so D284 is complete: the engine's watchdog, the consoles' banner, my preflight FAIL), «Cartró #57» on the console and in Admin.
    - `e28ec4f8` (`449ccb2`, repertoire 2026): the phone fixes from the user's phone test (edge to edge with safe-area insets, the `strip-fade` mask, no empty scroll after the last card).
    - `8b5489e5` (`baafcdc`, repertoire 2026): the phone's slim Check strip under the drum, full-circle count pills, the one-line card header, the playing pill's halo on warm card colours.
    - `885de668` (`ac3b54d2`, repertoire 2026): the prod test's build (D288): `state.beat` and `announceWins` to phones (my `f8f40194`), the collapsed cards and the beat bob (D289).
    - `958a0fd2` (`20c8423e`, repertoire 2026): the iOS 18 fix (strip-fade's mask behind `@supports`), the test tools (D292) and the «Proves» card; my `116f6cc9` keeps them off the cloud.
    - `b57a3eb6` (`e6d95db1`, repertoire 2026): the Safari 18 follow-up, one-shot `fresh=1`, the relay's and the preflight's LAN address on the default route (`2f69f56c`).
    - `54fa6b59` (`168d1c2d`, repertoire 2026): sponsor logos checked strictly on save (`LOGO_PATH_RE`), the preflight's media fallback named, same-origin logo tests.
    - `759b4691` (`7f28fa9e`, repertoire 2026): Frontend's Safari 18 support lint and its three fixes (iPadOS 18 console tabs, SegmentedControl, the phone's reduced-motion switch).
  - **The cloud side of step 2:**
    - `check.started` replaces `check.scheduled`; reveals stay off phones;
    - Pausa reaches phones only with its overlay (D135);
    - `settings.volumes` is checked up to VOLUME_MAX;
    - the GameRoom folds the journal's newest volumes into `plan.volumes` (domain/volumes.ts), and a plan saved from Admin or the laptop keeps the cloud's.
  - **The finale:** `finale.set` is checked and publishes nothing (U150). Its wins are standing claims (`manual: true` when a removal decided it).
  - **The e2e** runs the presenter-paced Check (`0cabdf1`): a claim reviewed then discarded, a Line by presses, and a two-card Bingo with automatic reveal (the second card fails, then the press for the Celebration). Green on step 2 and on the finale.
    - **Frontend's rule:** read the stage's `check` only while its scene is `check`. A lone pass goes straight to the Celebration.
  - **R2:** the breaks set, the intro, the throw song and Pausa's set (in `pausa/`) are pushed. The old top-level `interval-*` keys left the manifest and wait for the post-night prune (agreed with Sound engine: under a cent a month). Hold's `audition/` is excluded.
  - **The plan-save bug** (`2503050`): edits that change nothing public were lost when the GameRoom restarted. U126 asks the user to check the cloud's plan.
- **Next:**
  - **D284's preflight side is in** (`1a9714c`): «Audio clock» (Network) FAILs while the relay's last state has `audioStalled` and a show page is connected, quoting the runbook's fix; `audioStalled` is in the projection test's and the e2e's forbidden keys.
  - **D282, held by the user (28 Nov: resumed in a later session, with Rubber Band in WebAssembly, the backup remote and each device's place):** "a mac app that i open and has a basic ui that has buttons". The brief is the Orchestrator's message of 28 Nov and docs/research/reports/laptop-app.md (option a). My design notes: `npm run night -- --repertoire 2026` (tools/laptop) supervises caffeinate, the relay with `--lan`, the link, the two Chrome windows from chrome-profiles.ts, then the preflight; `--laptop-only`, `--fresh`; it stops its children cleanly. The supervisor itself (not the relay: stopping the relay would kill the page) serves the control page and its status API on 127.0.0.1 only, gathering the lights from the relay's state, the link, `/api/health` and the audio output. The control page's look is Frontend's (a board first); the data side and a `.app` built in the repo (osacompile or a shell bundle, so no quarantine) are mine. Build nothing until the Orchestrator relays the go.
  - **D268 is complete** (`7c2c6a5` mine; Sound engine's step 3 `d6bb94a` dropped `pool` everywhere): every reader takes a song's `pools`; R2 has the index without `pool` (1 blob, the old one pruned).
  - **D234's lock through the cloud is live** (`e3de22c4`): each cloud console's commands carry `from: cloud:<its hello clientId>`, and the link hands the relay `cloud.consoles { ids }` (Sound engine's `ed63184`). A laptop's link must run the new code (`npm run link` restarted) to forward the list. Frontend checks it live.
  - remember that the one Worker serves the QR domain, so every deploy also changes what the QR codes open;
  - Sound engine's `upcoming` event (D170, getUpcoming) is private: add it to the scans when it lands;
  - the fail cue's 3 s in `check` (Sound engine's `a54d866`): the e2e can check the stage's `data-cue="fail"` there;
  - **D178**: each set of 70 songs is a pool (Pool 1, Pool 2); what the tools prepare together is the **repertoire** (agreed with Sound engine and the Orchestrator; "library" is the logo library's). My side is `40e3df1` (deployed as `c93f219c`): `--repertoire` everywhere, R2 under `repertoires/<name>/` (manifest v2), the preflight's Repertoire group. The old `pools/` keys stay, unreachable by the tool, until deploy-plan step 6.5 expires them (after this year's push: until then they're R2's only copy of the Hold and Interval music);
  - this year's songs to R2 as soon as they're prepared (U55, D113). Prune last year's after the night;
  - 1–3 Dec: the cards move into the repertoires (queue item 3; deploys already name their repertoire).
- **Not building:** Pausa in the journal (U111); the edition file's `build`, cloud-kept versions and reset (U68–U75); a token of its own for agents (U63).
- **Blocked:** nothing.
- **Waiting on the user** (docs/open-questions.md):
  - **U16**, the logo library upload;
  - **U19**, real devices;
  - **U55** (Sound engine's), preparing Pool 1;
  - **U63**, **U68–U75**: the plan tool, its `quina-agent` token, and the edition file;
  - **U64**, a glance at Cloudflare's billing for R2's payment method;
  - **U79** and **U150**: whether phones show a Review, and the finale;
  - **U126**, whether any Admin edits were lost to the plan-save bug;
  - the permission rules for deploys and R2 pushes (`/permissions`), which only the user can add.

**What this covers:** the cloud (`apps/cloud`: the Worker, one GameRoom Durable Object per edition, Access, R2), the laptop's cloud link, media sync and preflight (`apps/cloud/laptop`), the public feed for phones (with UI; `packages/protocol/public.ts`), the load test, CI (`.github/workflows/ci.yml`), the end-to-end test (`tools/e2e`) and the laptop setup (`tools/laptop`). The Game journal is shared with Sound engine.

**Where else to look:**
- How the cloud works and every route: [`../README.md`](../README.md).
- What was changed in Cloudflare, with how to undo it, and the user's remaining steps: [`deploy-plan.md`](deploy-plan.md).
- The load test's numbers: [`../reports/`](../reports/).
- The decisions: `GLOSSARY.md`, `docs/adr/` (0003: the cloud owns the Game, the laptop owns playback), `docs/show-ui-and-platform-decisions.md`. The team roles: `docs/team.md`. Questions for the user: `docs/open-questions.md`.

## Milestones

The night is **Sun 27 Dec 2026**; the final playlist arrives **Tue 1 Dec**; the user makes the cards on **4–5 Dec** (D83). Cards are sold only on the night and print in a few hours (D71). Rehearsals have no fixed dates (D82): the user runs a tech rehearsal when everything feels ready, and maybe a presenters' rehearsal a day or two before or on the day itself. The whole plan is in [`docs/timeline.md`](../../../docs/timeline.md). Tell the orchestrator early if one of these slips.

| When | Platform's milestone | Depends on |
|---|---|---|
| Done (25 Nov) | The cloud side of card type per round and of the Desgraciat round | |
| Done (25 Nov) | `quina.barrakudesbegur.org` points at the Worker (deploy-plan step 7, D76) | |
| By Fri 4 Dec | This year's repertoire measured in R2 | the repertoire prepared (1–4 Dec) |
| Before the tech rehearsal | This year's repertoire pushed, the old copies pruned from R2; the show laptop and the spare synced (deploy-plan step 6) | the repertoire prepared; hooks and stems done |
| Each rehearsal | The preflight; watch the daily quota (`/api/stats`). A presenters' rehearsal on the day itself runs laptop-only (no `npm run link`) | D82 |
| Sun 27 Dec | The night | |

## Done so far

All of this is on `main`, green when committed.

| What | Commits |
|---|---|
| **C1:** the GameRoom (SQLite, Hibernation API), journal sync by `seq` (idempotent, `cloud.need` for holes, `cloud.conflict`), the laptop link, the public feed for phones, the 400-phone load test | `6494192` |
| **C2:** consoles through the cloud on `/ws/console` (the relay protocol); Admin's Game plan and logos; takeover (`link.fetch`); Admin's manual resume (`/api/resume`, `resume.json` via the relay's read-only `/cloud/`); phones opened, notice, sounds | `18243a9`, `cb716bc`, `18e9b96`, `24184b4`, `c8f0ea7` |
| **C3:** `npm run assets` builds `dist/`; R2 media sync (`npm run media -- push\|pull`); the load test with consoles; the preflight; the relay lockdown audit; privacy fixes from the audit | `51344aa`, `6fa3522`, `bc1b694`, `3376607`, `133911c`, `08a9da5`, `bc9c0ad` |
| The repo reorganisation (apps/, packages/, tools/, data/, legacy/2025) | `3399fb3`, `60f9d12` |
| `relay.plan` (the plan pushed to every screen) and the laptop's plan B (`PUT /api/plan` on the relay) | `12c9f40` |
| Covers, logos and prize pictures as JPEG XL with a JPEG/PNG fallback; the projector's logos offline | `b201f05`, `233655d`, `c1ac64d` |
| **Prize secrecy:** phones see only the revealed rounds' prizes (`publicPlan`) | `6fbbc32` |
| CI: every suite on each push to main and each PR | `29440e8`, `22c1516` |
| The Custom Domain `quina-dev.barrakudesbegur.org`, Access and the R2 bucket (logged in deploy-plan.md) | `295549a`, `6656398`, `7561eb8` |
| **The e2e test:** one whole show, headless, every screen following | `4942b87`, `811b64f`, `53abaac` |
| R2 on; a spare laptop fetches the plan without taking over; sync progress | `a170114` |
| `npm run setup:laptop`: one command to set up a show laptop | `3ae9468` |
| Preflight: FAIL when the show's Chrome can be throttled; the `especial` cards counted | `ab8e237`, `82c1ff1` |
| The relay forwards the Wii Remote's status between paired consoles only | `6243678` |
| **Show-night health:** the GameRoom counts its daily usage against the free limits (`/api/stats`, the preflight's "Daily usage") | `15e4e8d` |
| The cloud link asks again for a journal hole until it is filled (found by the production-path e2e: phones missed round 1's intro) | `988eadd` |
| **Cutover kit:** `npm run media -- prune` for this year's pool; deploy-plan steps 6 (the new pool) and 7 (the QR domain) | `94bc4f1` |
| **The e2e on the phones' production path:** the Worker in wrangler dev, the cloud link, a phone on `/feed`, the player as the cloud serves it; prize secrecy and "nothing private" checked on everything the phone got | `b73e864` |
| **quina-dev redeployed** (version `82c1b157`) with a coherent build of `b73e864`: the usage report, the pool list and prune, the console, Wii and projector UI (logged in deploy-plan.md) | `b73e864` (deploy only) |
| **Card type per round, step B:** journal-check accepts `cardType` (format only); the projection gives `PublicRound.cardType` and `intro.cardType` (else the kind's default); the GameRoom reads its stored plan through `checkGamePlan` on load (older versions migrate, and phones' public plan is derived again); the resume point carries `cardType`; `card-types.json` is served beside `cards.json` and synced to takeover laptops; the preflight checks every card's type against `card-types.json` and that every round's type has printed cards | `f3e8ade` |
| **The Desgraciat round, step B:** journal-check takes round and win kinds from the protocol's lists (`desgraciat`, `standing` accepted; a `fallen` verdict refused); a valid `standing` claim ends the round like a Bingo, with no Line; `ShowState.standing`, the Futur's `lastStandingAt`/`standingCurve` and a Check's `outcome` are checked never to reach phones (projection test, e2e) | `cb35dd1` |
| **quina-dev redeployed** (version `ee41deae`) with `cbcc1d3`: card type per round (the live v2 plan migrates on read) and the Desgraciat round's cloud side, so Sound engine's C may journal the new kinds | `cbcc1d3` (deploy only) |
| **Card type per round, step C** (Sound engine's plan v3, with Platform's v3 test fixtures `91b1a43`); quina-dev redeployed (version `3095a797`): its stored v2 plan reads as v3 | `ebf1a5d` (deploy) |
| **The live Desgraciat run on quina-dev** (`tools/e2e/desgraciat-live.spec.ts`, opt-in with `QUINA_LIVE_CLOUD`). It found two cloud bugs, both fixed and deployed: phones never saw round 1's intro, because the engine journals round 1 at boot (`5ed3a84`); and the cloud refused a `standing` Check's live event (`92002a6`). Then it passed: intro, every landing, the Check, the winner, the round's end, nothing refused, nothing private | `5ed3a84`, `92002a6` |
| **`npm run sync-main`** (tools/git): brings the shared main up to origin without touching anyone's uncommitted work. It replays local commits in the object store, writes only the files origin changed, and refuses if one of them is being edited. Tested on throwaway repos (`npm run test:tools`, in `npm test` and CI) | `53c09db`, `b4c8981` |

## In progress

Nothing half-built. Card type per round and the Desgraciat round are done on Platform's side (see Done); both landed in steps A/B/C with Sound engine and Frontend.

## The next queue, in priority order

1. **Provisional hooks WARN in the preflight**, once Sound engine sends the field (see item 2).
2. **This year's repertoire** (D113: each pool goes to R2 as soon as it's prepared; going past 10 GB is fine): measure it, push it, and sync both laptops before the tech rehearsal; prune last year's songs, and this year's after the night (deploy-plan step 6). **Today's format stays** (orchestrator and Sound engine, 2026-11-25). The draft playlist has 86 songs at about 68 MB each (2 approved hooks a song): 5.9–7.9 GB, which would fit in R2's 10 GB on its own.
   - **Contingency (option d)**, only if the final repertoire goes past about 100 songs, or the user approves many hooks a song. It needs about 20 MB a song and ffmpeg with libopus on both laptops. Sound engine measured these commands:
     - push: the repertoire's source audio as it is (`audioDir`, about 3.5 MB) plus `cache/<id>/mix.json`; each stem `ffmpeg -nostdin -v error -y -i <part>.<window>.flac -c:a libopus -b:a 256k <part>.<window>.opus` (0.55× the FLAC); the rest (signatures/, snippet.flac, onset.npy, raw.json, data/) as today;
     - pull: `ffmpeg -nostdin -v error -y -i <source> -map 0:a -ar 48000 -c:a flac -sample_fmt s16 cache/<id>/mix.flac` (bit-identical PCM with the same ffmpeg), and each stem `ffmpeg -nostdin -v error -y -i <part>.<window>.opus -ar 48000 -c:a flac -sample_fmt s16 cache/<id>/stems/<part>.<window>.flac` (exact length, within 2 samples);
     - the manifest then lists the .opus and source files. The decoded FLACs stay local, so the preflight's hash check must skip them.
   - **Provisional hooks** (Sound engine, coming): a bulk approval of each song's top automatic hook, marked `provisional: true`, so a new repertoire can be rehearsed before the user's approval pass. The preflight should WARN when a playable song's best hook is provisional. Sound engine sends the exact field.
3. **The cards move (1–3 Dec, agreed with Sound engine and Frontend; nothing before 1 Dec, D80).** The 2026 repertoire (`data/repertoires/2026.json`, Sound engine's) uses `apps/cards/dist/cards.json`, which becomes this year's cards on 4–5 Dec. Last year's test cards move to `data/repertoires/default/cards/`. Sound engine commits first; then mine, on top:
   - `tools/e2e/show.spec.ts` and `desgraciat-live.spec.ts` read the cards through `loadRepertoire().cardsJson` ($QUINA_REPERTOIRE, else default), as the e2e's relay does;
   - the live run first checks that the cloud's `/cards/cards.json` is byte-identical to that repertoire's, and fails at once if not (after the 2026 deploy: `QUINA_REPERTOIRE=2026`);
   - ~~deploys name their repertoire~~ done (`81c8205`): `QUINA_REPERTOIRE=2026 npm run deploy`; assets.ts refuses dist/ without a named repertoire, so last year's test cards can't reach the QR domain by accident;
   - a preflight check that the cloud's cards.json matches the repertoire's (FAIL if not).
4. **Card sides and pools, step B** (D100–D102, D178; Sound engine's step A is `e8e10d3`/`e1c54ec`). **Done in `3cf30a6`:** journal-check takes `side` (1–9, absent for side 1); PublicRound.side and the public intro's side, only when not 1; Admin's resume point carries it (`-C<n>`); the preflight's Card sides check (the protocol's `sideWarnings`, pools counted from songs.json: FAIL for a round on an unprinted side or an empty pool, WARN for a printed side no round plays). Deployed as `228d23ab`, before any side-2 round. **The cards.json readers** (on Frontend's `dd240f2`, cards in `sides`): the preflight's cards check reads each card's sides against its type's (card-types.json), each side 3×4 with its songs in its side's pool, and an old card's `lines` as side 1, as the engine's `cardFace` does; a side whose pool has no songs here (today's test repertoire has no pool 2) warns. show.spec.ts reads the round's side. The default test repertoire: all songs in pool 1, so its cards' side 2 is drawn from the whole repertoire.
5. The Pausa scene in the public feed, once UI proposes its shape (it reuses `pause {on}`; nothing new expected).

6. **The presenter-paced Check, step 2** (D107–D110; agreed with Sound engine, 26 Nov; after Sound engine's protocol step 1):
   - journal-check and the projection accept `claim.stopped` and `claim.dropped`;
   - the public CheckInfo (total, revealed[], auto, cue) never says in advance whether the card passes;
   - the projection strips ClaimInfo's private `markedCard`, `cueNext` and `revealUntil`; the e2e's forbidden keys include them;
   - flaggedDecisions is reduced to a valid card with `notSold`;
   - Admin's Games and the export show stopped and dropped claims.
   Deploy it before Sound engine's step 3 journals them. That same day, the e2e moves from `decide` to `checkNext {claimId, step}` presses: one claim by presses, one with checkAuto, one stopped then dropped, and a two-number claim. The live Desgraciat run uses presses.
7. **The plan tool (U63; D111: the cloud is always the source of truth, no settings file in git).** Proposed: `npm run plan -- pull|check|push` on a gitignored working copy (data/link/plan-edit.json). Push shows the diff and refuses if the cloud's plan changed since the pull, so a phone edit is never overwritten. It uses a separate Access service token `quina-agent` that may only GET/PUT /api/plan (apps/cloud/.env.agent, never on the show laptops). Build nothing until U63.
8. **At a rehearsal (U220):** after a `kill -9` of the show's Chrome and a reboot, check whether a "Restore pages?" bubble or a "profile in use on another computer" dialog appears in the kiosk window. The Chrome profiles now live in `~/Library/Application Support/Quina/` and outlive a crash, unlike `/tmp`.

## Waiting on the user

- **deploy-plan step 6:** this year's repertoire (the playlist isn't final). Don't start.
- **D337, one name:** Access on `quina.barrakudesbegur.org` is set (deploy-plan step 7.4, 29 Nov); left: the laptop's `.env.link` moved to it (`QUINA_CLOUD_URL=wss://quina.barrakudesbegur.org/ws/show`), then quina-dev dropped (step 7.6).
- **Open questions** in `docs/open-questions.md`: the player checked on desktop only (U19). The printed cards being public is answered (D78: public unless there's a reason).
- **The logo library** isn't uploaded yet. Admin's upload needs a person's Google login. The user offered to sign in and let Platform drive their Chrome, but that was called off. Only start it if the user asks directly.

## Known issues and risks

- **Prepared data.** The e2e and the media sync need the default repertoire prepared on this machine (`data/out`, `data/cache`); without it the e2e skips. CI has no prepared repertoire, so CI doesn't run the e2e.
- **Workers Paid through the night.** 400 phones make about 150,000 Worker requests in a night, past the Free plan's 100,000 a day; Paid includes 10 million a month (the load test, 17 Dec). Never move the account back to Free before 28 Dec.
- **R2 is 10 GB free, and going past it is fine (D113).** Last year's songs take 6.6 GB. For size: Each song is about 92 MB in the bucket (the decoded `mix.flac` about 45 MB, plus `stems/` about 47 MB). With the shared Hold and Interval music, that's room for about **100 songs**. Past that, R2 just costs a few cents a month (D113); option d above shrinks it if needed. Measure it once the repertoire is prepared (2 Dec): `npm run media -- prune` shows the bucket against 10 GB.
- **The shared tree.** Other sessions' uncommitted edits sit in the same checkout: commit by path, and test the committed state in a detached worktree of HEAD (node_modules symlinked, `QUINA_OUT_DIR` pointing at the real `data/out`). Never `rm` inside a copy whose node_modules is a symlink. When main and origin have diverged, use `npm run sync-main`, never `pull --rebase --autostash`. For the e2e in a worktree, also link `data/out`, `data/cache`, the untracked `data/media/*` folders and `tools/prep/.venv` (the relay renders Blends with it; without it the relay crashes at the first Check).
- **The live Desgraciat run** (`QUINA_LIVE_CLOUD=https://quina.barrakudesbegur.org npx playwright test desgraciat-live` in tools/e2e) leaves a rehearsal Game as the cloud's current Game. Its phone screenshots go to `tools/e2e/results/`. Run it again after any change to the feed or the player's Desgraciat screens.
- **Don't commit** `legacy/2025/last-year-data/` (last year's app database export: personal data) or anything from `legacy/2025` that isn't Platform's.
- **macOS has no `timeout`:** use `perl -e 'alarm N; exec @ARGV' …`.

## How to run and test

From the repo root, once: `npm install` (workspaces). Then:

**Test:**
- `npm test` (repo root): the show's suites, then the cloud's (`apps/cloud`: typecheck, Node tests, the Worker in workerd).
- `npm run test:e2e` (repo root): one whole show, headless, with the phones' production path. It builds apps/show first and needs the prepared default repertoire. About 4 minutes.
- `npm run relay-audit` in apps/cloud (on a build): the relay lockdown checks.
- `npm run loadtest` in apps/cloud: 400 phones and a whole night, on this machine or against the load test's own deployed cloud (README › Load test).

**Run:**
- `npm run dev` in apps/cloud: wrangler dev on http://localhost:8787 (copy `.dev.vars.example` to `.dev.vars` first).
- `npm run link` in apps/cloud: the laptop link, relay → cloud (`.env.link` for quina.barrakudesbegur.org).
- `npm run preflight` in apps/cloud: before every rehearsal and show.
- `npm run setup:laptop` (repo root): a spare show laptop, safe to rerun.

**Deploy (quina.barrakudesbegur.org, within the guard-rails in docs/team.md):** `npm run build` in apps/show; then in apps/cloud `npm test`, `npm run assets`, `npx wrangler deploy`; check `/api/health`, the player, a locked route (403 or the Google login); log it in deploy-plan.md with its undo.
