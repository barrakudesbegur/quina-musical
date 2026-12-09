# Price posters

The two posters that hang at the bar: «Preus barra» and «Preus cartrons».

Both use the Barrakudes theme (the user, 9 Dec): Londrina Solid only (900, and 400 for small text), black ink with orange details (`#ff8200`, and `#c45a00` for orange words that must be read), no outlines. That is `barrakudes.css`, loaded over `poster.css`.

- **«Preus barra»** keeps `poster.css`'s layout.
- **«Preus cartrons»** adds `cartrons.css` (option E2, flattened into the bar's style: "also use the generic barrakudes style and dont use so many borders"):
  - the orange title «PREUS CARTRONS», on one line, fitted to the sheet's width by the page (`.title.fit`);
  - a flat area per card type in the colour of the paper it prints on (light blue, pink, from `apps/cards/src/config.ts`), with no border; its name in ink capitals, the same size on both, over a thin orange rule;
  - the normal card's ten prices as the bar's rows: «Quina N», orange dot leaders, the price, 1–5 down the left column and 6–10 down the right;
  - the especial card's fixed price at its head, and its two quines with the Desgraciat's sad face and the Especial's star in orange (from `packages/ui/icons/line.ts`).

  The ten prices are made to be compared (the user, 9 Dec: "the prices have different lengths … too blocky … make the cents a bit more faded"):
  - each has two decimals («15,00 €», «9,00 €»), written by `make.ts`;
  - the euros are Londrina 900 at 24 mm; the cents at 14 mm in Londrina 400 and ink at 55 %, so the eye reads 15, 13, 12… first; «€» at 14 mm in ink;
  - Londrina's figures differ in width, so the euros sit right-aligned in a box as wide as two figures and the cents in a box as wide as «,00»: every comma and every «€» lines up down each column.

  Londrina has no minus sign (U+2212): the rule line «–1,50 € per cada quina jugada» uses the en dash, or Chrome would fall back to another font.

They carry no event footer, because they hang at the event itself. Each poster comes as A3 portrait, to hang, and as the same design at A4 portrait. Both are vector.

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

Words and layout are in `make.ts` (the HTML), `poster.css` and `barrakudes.css` (both posters) and `cartrons.css` (the cards' layout). Sizes are in mm on the A3 sheet; the A4 file is the same sheet zoomed by 210/297.

## Assets

- The bar's drawings are the shared ones in `../assets/` (see [../README.md](../README.md)).
- The cards poster's sad face and star are the icons of `packages/ui/icons/line.ts`.
- The font is Londrina Solid from `node_modules/@fontsource`.
