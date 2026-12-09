# The QR cards for the tables

One A6 card per code of [`data/editions/2026.qr.json`](../../../data/editions/2026.qr.json): the 25 tables (A1–E5),
the bar's three and four spares. Codes of any other kind get no card: `preus-barra` (kind `menu`) is the bar's price
poster's QR (../prices/). There are four cards to an A4 portrait sheet with no gutters, so each sheet needs just two
guillotine cuts, along the light centre lines (the black ticks mark them at the paper's edges). Each card is then
laminated and taped in its place.

The cards use the player app's type (`packages/ui`: Londrina Solid, Nunito) in plain black on white. Each QR is bare on
the paper with its quiet zone. There are two layouts, for the user to pick one; the other then goes:

- **main** (`qr-taules-A4.pdf`): «TAULA» in small spaced capitals over the table's number, big and centred; the QR;
  under it, two things the app does, each with the menu's drawing: the card (`../assets/product-cartro-normal.svg`)
  with «Quina cançó sona» / «i els teus cartrons», and the bar's glass with «Demana i» / «t’ho portem».
- **minimal** (`qr-taules-minimal-A4.pdf`): «TAULA», the number, the QR, then the number and «TAULA» again turned 180°,
  so both sides of a long table read it the right way up. Nothing else.

The bar's cards say «BARRA», with no title over it, since the word says what it is. A spare has an empty field to write
the place on with a marker; the minimal layout has one at each end. No event footer and no small code: the cards hang
at the event, and the spares are told apart by what's written on them.

Every QR encodes the mapping's `link` with its code (`https://quina.barrakudesbegur.org/26/t/a1`). It is version 6,
error correction H (drawn by the shared `../qr-svg.ts`), with 1.4 mm modules: a 57.4 mm symbol, plus a 4-module quiet
zone. The player app's icon sits on a white pad in the centre.

```sh
node tools/print/qr/make.ts
```

It writes both layouts' PDFs (and the `.html` each prints) to `temp/print-2026/`, and their previews to
`temp/print-2026/preview/`. Then it runs `check.py` on each PDF, and the build stops if any of these fails:

- every QR, rendered at 300 and at 100 dpi, decodes to exactly its code's link, on its card;
- each QR's 4-module quiet zone is white all round;
- the only fonts are the app's, Londrina Solid and Nunito, embedded;
- nothing prints within 8 mm of a card's edge.

The page itself also refuses to render if a font or an image fails to load, if any text overflows, or if a word or a
field comes within 1.5 mm of the QR's box (its quiet zone included).

## Adding a place

Add an entry to `codes` in the mapping, in the right group (tables, then bars, then spares), and rebuild. Print only
the new sheet.

- A table: `kind: "table"`, its label, and comandes's `tableId`.
- A bar: `kind: "bar"` and its label.
- A spare: `kind: "spare"`, with no label.

Its code is lowercase and is never changed afterwards.

**A printed code is never reused for another place.** Old cards outlive any plan. If a place goes away or moves,
change what its code opens in the mapping; for a new place, add a new code.

## Assets

- The card is the menu's, `../assets/product-cartro-normal.svg` (see [../README.md](../README.md)). The «Barra»
  corner's glass is redrawn from `packages/ui/icons/StickerIcon.svelte`, with its colours from `tokens.css`.
- The QR's icon is `apps/player/icons/app.svg` itself.
