# The QR cards for the tables

One A6 card per code of [`data/editions/2026.qr.json`](../../../data/editions/2026.qr.json): the tables (A1–G7, some of them
backups in case the room is rearranged), the three for the people outside the tent (EXTERIOR) and eight spares. Codes of any other kind get no card: `preus-barra`
(kind `menu`) is the bar's price poster's QR (../prices/). There are four cards to an A4 portrait sheet with no gutters,
so each sheet needs just two guillotine cuts, through the centre of the sheet. Only their ends are marked: 7 mm ticks in
a very light grey (`#d0d0d0`) where each cut line meets the paper's edges. Each card is then laminated and taped in its
place.

The cards use the player app's type (`packages/ui`: Londrina Solid, Nunito), in black and white only: every word and the
QR are pure black `#000000`. A card lies flat on a long table with people on both sides, so it reads the same after a
half turn:

- at each end, «TAULA» (Nunito 900, 17 pt, spaced capitals) next to the QR, then the place's name (Londrina Solid 400)
  nearer the card's edge. Each end is the right way up for the people on its own side: the bottom one as printed, the
  top one turned 180°. Every name is one size, the largest that fits its room (about 30 mm type, 21 mm capitals); only
  a name too wide for the card at that size shrinks to fit it: «EXTERIOR» does, to 22.8 mm type (16.5 mm capitals);
- in the middle, the QR, bare on the paper;
- along each side of the QR, one short line turned 90°, in the user's words and capitals: «APP QUINA» and «DEMANA A
  BARRA», their letters' tops towards the QR. «APP QUINA» (on the right as printed) reads bottom to top, «DEMANA A
  BARRA» (on the left) top to bottom, which is bottom to top for the people across. Both are one size, Nunito 900, as
  large as the QR's height and the strip beside it allow (about 18 pt; «DEMANA A BARRA» runs the QR's full height).

The cards for the people outside the tent (codes `fora-*`, kind `outside`, label «Exterior») say «ZONA» over «EXTERIOR»
at each end, under the shared rule for the names' size. The bar has no card of its own. A spare has no title and no
name: its ends are empty, and the team writes the place there by hand with a marker. No event footer and no small code:
the cards hang at the event, and the spares are told apart by what's written on them.

Every QR encodes the mapping's `link` with its code (`https://quina.barrakudesbegur.org/26/t/a1`). It is drawn by the
shared `../qr-svg.ts` with nothing in its middle, at version 4 and error correction Q: a quarter of the code can be dirty
or worn and it still reads. Version 4 just holds the longest link (`…/26/t/extra-4`, 46 bytes), so every card shares
it. The modules are 1.5 mm: a 49.5 mm symbol, 61.5 mm with the 4-module quiet zone.

```sh
node tools/print/qr/make.ts
node tools/print/qr/make.ts --only f1,f2,f3 --name qr-taules-extra-A4   # just these cards, in this order
```

It writes `temp/print-2026/qr-taules-A4.pdf` (and the `.html` it prints) and its previews to
`temp/print-2026/preview/`. Then it runs `check.py`, and the build stops if any of these fails:

- every QR, rendered at 300 and at 100 dpi, decodes to exactly its code's link, on its card, at version 4 and Q;
- each QR's 4-module quiet zone is white all round;
- black and white only: no pixel has any colour, and every card's darkest ink is black;
- the cut lines are blank across the sheet, marked only at the paper's edges;
- the only fonts are the app's, Londrina Solid and Nunito, embedded;
- nothing prints within 8 mm of a card's edge.

The page itself also refuses to render if a font fails to load, if a number overflows, or if a title, a name or a side
line comes within 1.5 mm of the QR's box (its quiet zone included).

## Adding a place

Add an entry to `codes` in the mapping, in the right group (tables, then outside, then spares), and rebuild with
`--only` and `--name`: just the new cards.

- A table: `kind: "table"`, its label, and comandes's `tableId`. With `backup: true` when it isn't on the venue map: the
  id is then reserved, and comandes's `packages/domain/src/quina-venue.ts` has it too.
- A place outside: `kind: "outside"` and its label.
- A spare: `kind: "spare"`, with no label.

Its code is lowercase and is never changed afterwards.

**A printed code is never reused for another place.** Old cards outlive any plan. If a place goes away or moves,
change what its code opens in the mapping; for a new place, add a new code.

## Assets

None: the cards are type and the QR only.
