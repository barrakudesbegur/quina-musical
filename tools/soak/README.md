# The whole night, in real time

`run.ts` plays the entire event on this Mac with nobody touching it: the doors, every round, every Break, the end. It
looks for what short tests can't show: memory that creeps, a screen that stops following, sound that breaks up, landings
that drift, a cloud connection that doesn't come back.

What is real: the Mac app (its verify build, from this checkout), its supervisor, the show and its sound card, the
projector and console windows (WebKit), the cloud link, the tablet (Chrome, pressed with touches), an Android and an
iPhone page (Chrome, Playwright's WebKit). What is simulated: the presenters (`presenter.ts`, from docs/event.md and the
17 December rehearsal's activity log), the room's phones (the load test's), an online console and projector.

The plan's times move to the run's own start, and `--late` minutes are lost on purpose twice (the welcome, the Break before
round 4), so `schedule.ndjson` shows whether Auto wins them back (D638) and how good each forecast was.

What it can't tell: how it sounds to a person, the Wii remote, a real iPad or iPhone, the projector's cable, the hotspot,
payments.

It never touches the person's app, the live site or comandes: its own home, port and cloud, and `run.ts` refuses theirs.

    npm run mac -- --variant verify --dest ~/Library/Caches/Quina-verify/app   # an older verify build may ask for its Keychain item: give this copy another bundle id and sign it again
    # a home with a copy of the laptop's data/ (cp -Rc: media, out, repertoires, cache, link/media*), never its journal
    node tools/soak/run.ts --app "~/Library/Caches/Quina-verify/app/Quina Musical Dev Verify.app" --home <home> \
      --out temp/soak/<name> --cloud https://quina-loadtest.barrakudesbegur.org --outages 110,200
    node tools/soak/report.ts temp/soak/<name>

`--cloud local` runs the Worker here instead (put a build in apps/cloud/loadtest/out/dist first; for the deployed one,
`npm run loadtest:cloud -- up` in apps/cloud, and `down` after). A short try before a real night: `--rounds 1,6,12 --tempo 0.15
--doors 2 --after 1 --phones 20`. `ordering/` keeps orders coming on comandes's staging meanwhile (see the top of its main.ts).

## A release's risky moments first

`--focus 26` plays, instead of a night, what a release can break (`focus.ts`): the show killed at the Welcome, at the
prizes, in the middle of the Shuffle, in a Break and in a song; Parlem, Pausa, a claim, Enrere and a Spin while something
moves on the projector; phones opened and reloaded while the song on their card plays; «Animacions»; a Line, a Quina and
the next round's quick Shuffle. About 20 minutes; every answer in `checks.ndjson`. A night then looks all along at the
phones' marks and the projector at rest (`eyes.ts`).

To try the released app itself, not a build: copy it out of the release's dmg, set its Info.plist to `QuinaVariant` verify
and another bundle id, replace its `QuinaMusical` by one built here (the test socket's `webFrame` holds the projector in a
corner), and sign it again ad hoc (apps/mac/tools/sign.ts). Everything else in it stays the release's.

The test cloud is edition 99: phones drop a card of another edition, so give its copy of the player that edition too
(`edition:` in `assets/config-*.js` of `apps/cloud/loadtest/out/dist`, before `loadtest:cloud -- up`) and open `/99/<card>`.
