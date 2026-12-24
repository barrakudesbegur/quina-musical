# apps/admin: Admin

The organizers' setup and fixes page (GLOSSARY: **Admin**). Svelte 5 on the shared foundation in `packages/ui/` (see `packages/ui/README.md`). It connects as relay role `admin`.

Open it at `/admin/` on the relay (`npm run dev` in `apps/show`). Any `?demo=<fixture>` from `packages/ui/fixtures/states.ts` replays a fixture instead of the relay, for example `/admin/?demo=celebration#nit`. In demo mode nothing is saved.

## Views

One view per URL hash. Who owns what (D633, the user's rule of 18 Dec): the Mac app owns the laptop and the night's show; Admin owns the shared data in the cloud, from any device. So Admin no longer starts the night (the console starts the rounds, Q16), nor picks or ends the Game (the Mac app's start sheet picks a Game, continues one or takes one over from the cloud, and its «Acaba la partida…» ends it, Q15); it shows which Game plays. Served by the laptop (`/admin/` on the relay), Admin is the night's Plan B for when the internet fails (Q14 b): a plain note at the top says it is the laptop's copy and that saves reach the cloud when the internet is back.

| Hash | View | What it does |
|---|---|---|
| `#preparacio` | Setup | The edition's name and year, the repertoire the Mac app plays (`repertoire`, D633), when prizes are revealed, the printed card types (read-only, from card-types.json), rounds with their card type, card side and prize bundles (add, remove, move, "Destacat"), sponsors and logos, the schedule, and the cheat-sheet rules |
| `#json` | Import and export | Bulk import of a whole plan (paste or file) with every error and a diff, then "Substituir". Export as a download or a copy |
| `#nit` | On the night | Show status, cards in play (Game data, D634 Q18: typed ranges added with `addCardsInPlay` or taken out with `removeCardsInPlay`, as the console's «Cartrons venuts»; never the whole list replaced), the Winners' names and notes (entered on the console during the Game; read only here until the night ends, then corrected with `winnerInfo`, D634), which Game plays (served from the cloud, read only; a resume code is typed in the Mac app's start sheet, D634), the player-app settings (sent to the phones from the cloud's Admin, D227), plus a stub for cards open on phones |
| `#comandes` | Ordering (D401, D403, D404) | The current Game's link to comandes (which comandes: «Proves» or «Producció», a new link starting at «Producció» (D502), plus «Local» with its URL where the cloud takes the local mock; the client key, event, the two card entries, on/off), checked as the cloud checks it; the saved link's environment and whether each of its secrets is set; the comandes event's name; where the Game stands for card sales and each card entry's price and availability now (D403); each entry's last sync and the next retry; «Sincronitza ara». Served from the cloud only (the link lives there); the status is read again every 15 s while the page is visible. `ordering/` |
| `#eines` | Tools | The Mac app's download, a full JSON export (the plan plus the night's data), and Shuffle seeds (stub) |
| `#xuleta` | Cheat sheet | Printable on one A4 page ("Imprimir") |

## Layout

```
apps/admin/
  index.html, main.ts   entry: show client, plan session, command tracker → App.svelte
  App.svelte            header, tabs, one view per hash
  components/           one component per section; markup and looks only
  state/                reactive glue (.svelte.ts): PlanSession (loading, draft, check, autosave, other tabs), CommandTracker
  logic/                pure, tested in apps/show/tests/ui/admin/: cards preview, plan checks and diff, plan edits,
                        logo pixel pipeline, cheat-sheet model, command log, Winners, exports, routes, the header's
                        title, badges and load-failure words (status.ts)
  data/                 I/O: plan store adapter (logos, failures), logo canvas glue, files, local settings
  config.ts             every tunable (autosave delay, logo limits, storage keys)
  strings.ts            every word on screen (Catalan); shared terms come from ui/i18n/ca.ts
  manage.css, print.css layout on tokens; print theme for the cheat sheet
```

## How the plan is saved

- **Loaded first (whats-left 7.1).** Served from the cloud or the relay, Admin shows «Carregant el pla…» and nothing editable until the plan arrives (`GET /api/plan` or the socket's `relay.plan`, whichever comes first), and nothing is saved before. If it can't load it (an error, or no answer in 15 s), it says why in a Catalan sentence («El núvol no ha respost en 15 segons.») with «Tornar-ho a provar», never a blank plan; a late answer still loads it. Only when there is no plan anywhere does it start from a blank one, and that is sent only once edited: until then the badge says «Encara no hi ha cap pla desat», not «Desat…».
- **Based on a version.** Every save names the `savedAtMs` it was loaded at (or last saved), in `x-quina-plan-base`. If the plan changed elsewhere since, the cloud or the relay refuses it (409): Admin says «No s'ha desat: el pla ha canviat en un altre lloc…», asks to reload, and saves nothing more until it does, or until the newer plan arrives and the person picks it or keeps their own edits. The cloud keeps the plans saves replaced (the newest 20: `npm run edition -- history`).
- **Autosave, valid plans only.** A plan is saved through the `PlanStore` (`packages/ui/data/plan-store.ts`, localStorage today, a cloud store later) 0.6 s after the last edit, but only when it passes the check. Otherwise Admin lists every error with its path and keeps the draft in memory. Leaving the page with unsaved edits asks first.
- **Logos.** A cleaned logo is a WebP data URL in `Sponsor.logo`. The shared validator only accepts logo paths of up to 500 characters, and a plan it refuses would read as "no plan" on every other screen. So Admin stores data-URL logos beside the plan (key `quina.manage.logos.v1`, by sponsor id), stores the plan with `logo: null` for them, and puts them back on load. Export and import carry them inline. When the Platform session moves logos to R2, `logo` becomes a short URL and this goes away by itself: a plan the shared validator accepts is always stored whole.
- **Another tab or device** saved a different plan: if this page has no unsaved edits, it loads it. Otherwise it asks which one wins, and saves nothing until then.

## Defined failures

| What | What Admin does |
|---|---|
| Invalid JSON in the import | "No és JSON vàlid" with the parser's position. Nothing changes |
| A plan that fails the check | Every error with its JSON path (import or editing). Nothing is saved; the draft is kept |
| Browser storage full (big logos) | "Emmagatzematge ple". The plan without the new logos is still saved, and the draft is kept. Logos over 200 KB are refused before that |
| The plan can't be loaded (cloud or relay) | «No s'ha pogut carregar el pla» with the reason and «Tornar-ho a provar». Nothing editable, nothing saved |
| A save refused as stale (409) | «No s'ha desat: el pla ha canviat en un altre lloc des que l'has obert», with «Tornar a carregar la pàgina». The draft stays, and saving stops. The header's title adds «(sense desar)» |
| Browser refuses storage (private mode) | Says so permanently, and asks before the page is closed. Export still works |
| Socket disconnected | The status bar says so, naming the cloud or the show's laptop («Sense connexió amb el núvol»), and every command button is disabled. Setup keeps working |
| Show page not open | Same: the relay would drop the command, so it is not sent |
| A rejected command | The engine's reason, in Catalan, next to the button. A Winner's name stays in its field until the engine has it |
| Clipboard refused (the LAN console has no secure context) | The JSON is shown in a box to copy by hand |

## The plan's JSON (for an AI agent)

Loading the organizers' sponsor sheet (column by column, what goes into the plan and what never does): [`docs/sponsor-sheet.md`](docs/sponsor-sheet.md).

The import and the export use the `GamePlan` shape from `packages/ui/plan.ts`, checked by `checkGamePlan`. To fill it from the organizers' Google Sheet, produce exactly this:

```json
{
  "v": 3,
  "edition": "26",
  "title": "Quina Quina 3",
  "prizeReveal": "perRound",
  "rounds": [
    {
      "number": 1,
      "kind": "normal",
      "cardType": "normal",
      "line": [
        { "title": "Coca de recapte", "detail": null, "sponsorId": "forn-del-poble", "image": null, "headline": true },
        { "title": "Samarreta", "detail": null, "sponsorId": "barrakudes", "image": null, "headline": false }
      ],
      "bingo": [
        { "title": "Sopar per a dos", "detail": "Qualsevol divendres de gener", "sponsorId": "restaurant-de-la-placa", "image": null, "headline": true },
        { "title": "Lot de productes", "detail": null, "sponsorId": "forn-del-poble", "image": null, "headline": false }
      ]
    },
    {
      "number": 2,
      "kind": "desgraciat",
      "cardType": "normal",
      "line": [],
      "bingo": [{ "title": "Panera de Nadal", "detail": null, "sponsorId": "barrakudes", "image": null, "headline": true }]
    },
    {
      "number": 3,
      "kind": "special",
      "cardType": "especial",
      "line": [],
      "bingo": [{ "title": "Pernil", "detail": null, "sponsorId": "barrakudes", "image": null, "headline": true }]
    }
  ],
  "sponsors": [
    { "id": "forn-del-poble", "name": "Forn del poble", "logo": null },
    { "id": "restaurant-de-la-placa", "name": "Restaurant de la plaça", "logo": null },
    { "id": "barrakudes", "name": "Barrakudes", "logo": null }
  ],
  "schedule": { "startAtMs": 1798390800000, "roundMinutes": 17.5, "intervalMinutes": 2 },
  "cheatSheet": {
    "claimRules": [
      "Guanya el primer que canta. Si dos canten amb la mateixa cançó, es reparteixen el premi.",
      "Si algú canta tard i ningú més ha cantat, guanya igualment.",
      "Un premi que ningú canta es perd."
    ],
    "specialRoundRules": ["Només compten els cartrons especials."]
  }
}
```

Rules (every key is required, and an unknown key is an error, so a typo can't silently drop a prize):
- `v`: always `3`. Version 1 and 2 plans are still read: a version 1 plan's single prize per Line and Quina becomes a bundle of one headline prize, and a version 2 plan's `cardTypes` only picks each round's `cardType`, then is dropped.
- `edition`: the two-digit year as a string (`"26"`). It must match the cards' QR links (`apps/cards/src/config.ts`).
- `title`: the edition's name, on every screen (`"Quina Quina 3"`).
- `prizeReveal`: `"perRound"` («Una quina a la vegada»: phones see all prizes through the latest introduced or resumed round, including jumps in Proves. No prizes appear automatically at the doors), `"allPublic"` («Tots públics»: phones see every round's prizes from the start) or `"allSecret"` («Manual»: phones see none until the presenters reveal a round from the console).
- `rounds`: 1 to 20 rounds in play order, numbered `1, 2, 3…` with no gaps.
  - `kind`: `"normal"`, `"special"` (the Quina Especial) or `"desgraciat"` (the Quina del Desgraciat, D251: the last card standing wins). At most one round is special and at most one is Desgraciat. A Desgraciat round has no Line: its `line` must be `[]`, and its `bingo` bundle is the last-standing prize.
  - `cardType`: the printed card type the round plays, an id from `apps/cards/dist/card-types.json` (`"normal"`, `"especial"`…): only cards of that type count in it. A round that leaves it out plays its kind's default (normal cards in normal and Desgraciat rounds, especial cards in the special round). Admin picks it per round and warns when the id isn't in card-types.json.
  - `side` (optional): the side of the card the round plays (D178): only that side's songs count, and its pool (card-types.json's `sides`) is the round's songs. Absent means 1. Admin sets it on every new round by D193: the first five normal rounds (Quines 1–5) play side 1 ("1–5"), the later ones side 2 ("6–10"); the Desgraciat plays the especial card's side 1 ("Desgraciat") and the Especial its side 2 ("Quina Especial", D226), or the first side of a card type that has no side 2. The normal rounds count on their own, wherever the specials sit, as «Quina N» does on screen. It can be changed per round; Admin warns (`sideWarnings`) when a round names a side its card type doesn't have, or when no round plays a side of a type the plan uses. The warnings don't stop saving.
- `line` and `bingo` (the Quina's prizes): the bundle, a list of up to 40 prizes in the order screens show them, `[]` while there are none. Headline prizes (usually one or two) come first.
  - `title`: what is won, as presenters read it out (1–200 characters).
  - `detail`: extra text, or `null`.
  - `sponsorId`: the `id` of a sponsor in `sponsors`, or `null`.
  - `image`: a picture path, or `null` (screens show it for headline prizes).
  - `headline`: `true` for the prizes shown first and bigger.
- `sponsors`: up to 200.
  - `id`: lowercase letters, digits and dashes (`forn-del-poble`), unique. Prizes refer to sponsors by this id.
  - `name`: as shown on screen.
  - `logo`: `null`. Logos are added and cleaned up in Admin. Admin's own export also accepts a PNG data URL of up to 200 KB.
- `schedule`:
  - `doorsAtMs` (optional): when the doors open and the cards go on sale, in epoch milliseconds, never after `startAtMs`. The phones' Horari starts with it ("Venda de cartrons"). Leave it out when not known.
  - `startAtMs`: when the first round starts, in epoch milliseconds (the example is 27 Dec 2026, 18:00 in Begur), or `null`.
  - `roundMinutes`: 1–240, decimals too: the rounds' average length. The night ends at the start + the rounds × this + the Breaks; Admin's «Final previst» sets it from the end. Each round's own planned length and start come from it by what the round holds (`plannedTimes`, @quina/protocol): Quina 1's welcome and new songs take longer, the Desgraciat half (D672).
  - `intervalMinutes`: 0–120.
  - `throws` (optional): the planned Throws, `[{ "afterRound": 3, "minutes": 5 }]`, each after a round that isn't the last, once per round, 1–60 minutes on top of that break. Leave it out when there are none.
- `cheatSheet`: `claimRules` and `specialRoundRules`, each a list of up to 30 non-empty sentences in Catalan.

Text is trimmed. Errors come back as `path: message` lines, for example `plan.rounds[2].line[0].sponsorId: no sponsor with id "forn"`. An agent can fix them all and paste again.

**Full export** (`#eines`): `{ "kind": "quina.fullExport", "v": 1, "private": true, "exportedAtMs", "plan", "game": { "cardsInPlay", "cardsInPlayCount", "winners" } | null }`. It holds the Winners' names. Those are PRIVATE: they never go to git, the projector or the phones.

## Stubs and why

- **Plan B:** no resume here (D633, D634): the Mac app's start sheet takes a Game over from the cloud or resumes from a code; served from the cloud, «La nit» shows which Game plays and its code.
- **Cards opened on phones:** needs the Platform session's public feed.
- **Player-app settings** (D227: default interface sounds, a banner for every phone with its on/off): «Enviar als mòbils» saves them on this device and, when Admin is served from the cloud, sends them with `PUT /api/sounds` `{ soundsDefault }` and `PUT /api/notice` `{ notice }` (null when the banner is off or empty; up to 200 characters, the cloud's limit `maxNoticeLength`). The cloud puts both in the public feed, so every phone gets them, a phone that connects later too; a player's own sound choice wins. The form starts from what this device last sent, then takes what the phones have now (`GET /api/notice` and `GET /api/sounds`) unless it was already edited. Served by the laptop, the banner («Avís als mòbils», the console menu's name for it) goes as the console's menu sends it: protocol `notice.set` to the relay, the laptop's cloud link, the GameRoom, whose answer comes back on `link.cloud`; the card says «S'està publicant l'avís…», then published, or that it didn't reach the cloud (no answer within the console's `notice.answerMs`), and while the cloud doesn't answer it says so and only saves here. The sounds default is only kept here (the relay doesn't serve `/api/sounds`).
- **Shuffle seeds:** the journal's `round.started` keeps them, but Admin has no way to read the journal yet.
- **Logos in R2:** the Platform session will store logos as files. Until then they are data URLs, as above.

## Checks

```sh
npx tsc -p tsconfig.ui.json
npx svelte-check --tsconfig ./tsconfig.ui.json --threshold error
node --test "tests/ui/**/*.test.ts"
```
