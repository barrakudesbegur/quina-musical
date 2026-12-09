# Price posters

The two posters that hang at the bar: «Preus barra» and «Preus cartrons».

- **«Preus barra»** uses the Barrakudes theme (the user, 9 Dec): Londrina Solid only, black ink with orange details (`#ff8200`, and `#c45a00` for orange words that must be read). That is `barrakudes.css`, loaded over `poster.css`, whose layout it keeps.
- **«Preus cartrons»** uses the player app's look on white paper (option E, the user's pick of 9 Dec), from `cartrons.css` alone:
  - the gold outlined title «PREUS DELS CARTRONS»;
  - a band per card type in the colour of the paper it prints on, with the app's MiniCard drawing and the card's name in outlined Londrina, the same size on both bands;
  - the normal card's band lists its price before each Quina in white cells «Quina N», 1–5 down the left column and 6–10 down the right (option E2, picked 9 Dec);
  - the especial card's band carries its fixed price on the app's gold price tag («5 €») and its two quines as the projector's pills, which fill the band's width;
  - Londrina Solid only for the title, the names, the price tag and the pills, Nunito for the rest, both from `node_modules/@fontsource`; the star and the sad face come from `packages/ui/icons/line.ts`.

  The ten prices are made to be compared (the user, 9 Dec: "the prices have different lengths and numbers are hard to compare … too blocky"):
  - they are Nunito 800 at 18 mm, lighter than the Londrina 900 they replaced;
  - each has two decimals («15,00 €», «9,00 €»), written by `make.ts`;
  - they are right-aligned in their cells. Nunito's digits all have one width (the Fontsource cut has no `tnum` feature, and needs none), so the commas and the «€» line up down each column;
  - the cents («,00», «,50») are smaller (14 mm) and in a softer ink (55 %), so the eye reads 15, 13, 12… first (the user: "make the cents a bit more faded (or smaller)"). Being the same width in every price, they keep the alignment.

  Only the header pieces have black outlines (the user, 10 Dec: "dont use black borders (except on the header elements (card icon, card name stroke, price tag on special))"): the title, the MiniCards, the outlined names and the 5 € tag. The bands, the price cells and the pills have none: they stand apart by their fills, and the bands keep their own darker bottom edge.

They carry no event footer, because they hang at the event itself. Each poster comes as A3 portrait, to hang, and as the same design at A4 portrait. Both are vector. The cards poster's outlined Londrina (the title, the names, the price tag) reaches the PDF as vector glyphs in Type3 fonts, which is how Chrome writes stroked text.

The bar's poster has the QR to order from the phone. It encodes the `link` of `data/editions/2026.qr.json` with the code `preus-barra` (kind `menu`: the player opens the bar's menu): `https://quina.barrakudesbegur.org/26/t/preus-barra`. It is drawn by the shared `tools/print/qr-svg.ts`, as the table cards' are: error correction Q, vector modules, nothing in the middle, a 4-module quiet zone. It is version 5 (37 modules), with the symbol 69.7 mm on the A3 (modules of 1.88 mm) and about 49 mm on the A4.

The head beside the QR has three rows: the title «PREUS BARRA» on one line, the «Servei a taula» badge, and one line to order from the phone. It is exactly as tall as the QR's symbol:
- its rows are spread apart, and its text is trimmed to cap height and baseline (CSS `text-box`);
- the page sizes the title to the width beside the QR;
- the page then measures the head's top and bottom against the QR's modules, and fails if either is more than 0.2 mm off, or if two rows come closer than `HEAD_GAP_MM`.

```sh
node tools/print/prices/make.ts
```

This writes `temp/print-2026/preus-barra-{A3,A4}.pdf` and `preus-cartrons-{A3,A4}.pdf`, with 60 dpi previews in `temp/print-2026/preview/`. The pages it renders are in `temp/print-2026/src/`.

A page fails to render if one of these is true:
- a font didn't load;
- anything is closer than 10 mm to the paper's edge;
- a line is wider than its box;
- the sheet overflows.

When that happens, shorten the text or shrink the sizes in `poster.css` or `cartrons.css`.

Then `check_qr.py` decodes each bar PDF's QR at 300 and at 100 dpi. The build stops unless the page holds exactly one QR, at error correction Q, reading exactly the poster's link.

## Changing a price

- **The bar:** edit `menu.json`. Prices are in cents (`250` is «2,50 €»). `kinds` is the small line under a name, and `extra` is the small line under a price (the Combinat's Red Bull). Then rebuild.
- **The cards:** the prices and the paper colours come from `apps/cards/src/config.ts` (`CARD_TYPES`).
  - The normal card's `priceCents` is its price per quina, and the band's line «−1,50 € per cada quina jugada» says it. Before Quina *n* it costs that × the regular quines still to play (`REGULAR_QUINES` in `make.ts`); the Desgraciat doesn't count.
  - The especial card's `priceCents` is its fixed price.
  - Each type's `color` is the colour of the paper it prints on.
  - Change them there, because the show reads them too, then rebuild.

Words and layout are in `make.ts` (the HTML), `poster.css` with `barrakudes.css` (the bar's) and `cartrons.css` (the cards'). Sizes are in mm on the A3 sheet; the A4 file is the same sheet zoomed by 210/297.

## Assets

- The bar's drawings are the shared ones in `../assets/` (see [../README.md](../README.md)).
- The cards poster draws the app's pieces itself (the MiniCard, the price tag and the pills, after `packages/ui/components` and `apps/stage/stage.css`), with the icons of `packages/ui/icons/line.ts`.
- The fonts are Londrina Solid and Nunito from `node_modules/@fontsource`.
