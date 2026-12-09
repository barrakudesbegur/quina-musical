# The QR cards for the tables

One A6 card per code of [`data/editions/2026.qr.json`](../../../data/editions/2026.qr.json): the 25 tables (A1–E5),
the bar's three and four spares. Codes of any other kind get no card: `preus-barra` (kind `menu`) is the bar's price
poster's QR (../prices/). The cards carry no event footer, as they hang at the event; only the code, small in a corner,
for the staff. There are four cards to an A4 portrait sheet with no gutters, so each sheet needs
just two guillotine cuts, along the light centre lines (the black ticks mark them at the paper's edges). Each card is
then laminated and taped in its place.

Every QR encodes the mapping's `link` with its code (`https://quina.barrakudesbegur.org/26/t/a1`). It is version 6,
error correction H (drawn by the shared `../qr-svg.ts`), with 1.45 mm modules (a 59.45 mm symbol plus a 4-module quiet zone), and the player app's icon sits
on a white pad in the centre.

```sh
node tools/print/qr/make.ts
```

This writes `temp/print-2026/qr-taules-A4.pdf` (and the `.html` it prints) and the previews in
`temp/print-2026/preview/`. Then it runs `check.py`, which stops the build if any of these fails:

- every QR, rendered at 300 and at 100 dpi, decodes to exactly its code's link, on its card;
- the only fonts are Kalnia and Fraunces, embedded;
- nothing prints within 8 mm of a card's edge.

The page itself also refuses to render if a font or an image fails to load, or if any text overflows.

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

- The drawings are the shared ones in `../assets/` (see [../README.md](../README.md)).
- The QR's icon is `apps/player/icons/app.svg` itself.
