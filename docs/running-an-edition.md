# Running an edition of Quina Musical

[Project overview](../README.md) · [Event and venue](event.md) · [Night runbook](night-runbook.md) · [Recovery](night-runbook.md#when-something-goes-wrong)

A code release, an edition plan and a live game have separate lifecycles. Updating the app leaves the plan and the game's progress in place.

## Returning next season

1. Fetch origin and tags. Run `npm run changes` to see open work and changes since verified production. On the prepared Mac, compare `npm run production -- inspect` with the [deployment log](../apps/cloud/docs/deploy-plan.md) and [release history](https://github.com/barrakudesbegur/quina-musical/releases). Resolve any unfinished rollout first.
2. Follow the [local review workflow](../tools/git/ROLLOUT.md#local-review) in a fresh linked checkout. Rehearse the opening with `/console/?demo=openingIntro`. The demo uses sample state and does not play the show's audio.
3. Recover the private media, printed card data and caches from the show laptop or its backup. See [song preparation](../apps/show/README.md#run-it), [the hook editor](../apps/show/README.md#the-hook-editor), [card generation](../apps/cards/README.md) and [print materials](../tools/print/README.md). Check the spare laptop too. Keep credentials, journals, backups and exports containing winners' names private.
4. Review the [plan and QR paths](../data/editions/), [repertoire manifest](../data/repertoires/2026.json), Worker `EDITION` in [wrangler.jsonc](../apps/cloud/wrangler.jsonc) and the selections in [setup](../tools/git/worktree.sh), [preview](../apps/show/tools/preview.ts) and [production](../tools/git/production.ts) together. In 2026 the public route used `26` and the repertoire used `2026`. Check the ordering event and prices separately.
5. Check the plan against the printed sides and pools. Rehearse on isolated systems before changing live plans, uploading media or requesting [production](../tools/git/ROLLOUT.md#production).

## Check a plan

On a prepared checkout, substitute the intended season in both places.

```sh
npm run edition -- check data/editions/2026.plan.json --repertoire 2026
```

The [edition tool](../tools/edition/main.ts) also builds a combined edition file from the plan, song pools and printed cards. Its `upload` command previews the changes against the cloud. Adding `--yes` backs up the current plan in `data/link/backups/` and replaces it. To restore a plan, preview the saved backup with the same command before applying it. A plan upload changes shared data.

## Who controls what

| Surface | Responsibilities |
| --- | --- |
| [Admin](../apps/admin/README.md#views) | Set rounds, sides, prizes, sponsors and times. Review validation errors, print the cheat sheet, manage phone settings and configure the Comandes link. Export the night privately. |
| [Mac app](../apps/mac/) | Run preflight, start or resume a game, open the projector windows and pair the tablet. For a takeover, follow the [spare laptop procedure](night-runbook.md#swap-to-the-spare-laptop). |
| [Presenter console](../apps/console/) | Introduce rounds, update the cards in play under **Cartrons venuts**, run the shuffle, cue songs, check claims and record winners. |
| [Player app](../apps/player/README.md) | Scan a paper card, add more cards, see what has played and use [ordering](../apps/player/ordering/README.md) when enabled. |

Organizers sign in through Cloudflare Access. The show laptop uses its own token. On the laptop, Admin edits the local copy during an outage. The cloud link sends those changes when connectivity returns.

## Venue setup

![The Mac runs the audio and projector locally. The Wii remote and tablet control it. Cloudflare keeps the game and sends a public feed to phones.](setup.svg)

Use an extended display for the projector and a wired connection to the mixing desk. Pair the tablet with the Mac's QR code on the same hotspot. The [runbook](night-runbook.md) covers the sound check, Wii remote, backup hotspot and shutdown.

## Checks before the night

- `npm test` covers the show, screens, cloud, tools, ordering logic and lint. `npm run check:css` compares the development and built styles in Chrome.
- On a release Mac, use `npm run setup:worktree -- --gate` when setting up the checkout. With prepared media, `npm run gate` also runs Mac and Python tests and a [headless show](../tools/e2e/). See [gate.ts](../tools/git/gate.ts) for step selection and per-step logs.
- For ordering changes, also run `npm run test:e2e:ordering` with the local mock. For timing and recovery, use the [real-time rehearsal](../tools/soak/README.md). Leave time to test the physical remotes, projector, phones and PA at the venue.
