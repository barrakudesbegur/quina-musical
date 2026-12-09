# Price posters

The two posters that hang at the bar: «Preus barra» and «Preus cartrons».

- **«Preus barra»** uses the Barrakudes theme (the user, 9 Dec): Londrina Solid only, black ink with orange details (`#ff8200`, and `#c45a00` for orange words that must be read). That is `barrakudes.css`, loaded over `poster.css`, whose layout it keeps.
- **«Preus cartrons»** still uses this year's «Cartell» look (Kalnia and Fraunces, the poster red; the 2 Dec Instagram carousel's slides, re-laid out for paper), from `poster.css` alone, until its redesign is picked. The page's theme is set in `make.ts` (`Theme`).

They carry no event footer, because they hang at the event itself. Each poster comes as A3 portrait, to hang, and as the same design at A4 portrait. Both are vector (but the app icon's glow in the QR, which Chrome rasterizes at about 300 dpi).

The bar's poster has the QR to order from the phone. It encodes the `link` of `data/editions/2026.qr.json` with the code `preus-barra` (kind `menu`: the player opens the bar's menu): `https://quina.barrakudesbegur.org/26/t/preus-barra`. It is drawn by the shared `tools/print/qr-svg.ts`, as the table cards' are: error correction H, vector modules, the app's icon on a white pad, a 4-module quiet zone. It is version 6 with 1.7 mm modules on the A3 (a 69.7 mm symbol, about 49 mm on the A4).

The head beside the QR is the title on two lines and one line to order from the phone. It is exactly as tall as the QR's symbol:
- its text is trimmed to cap height and baseline (CSS `text-box`);
- the page sizes the title so the gap under it is `HEAD_GAP_MM`;
- the page then measures both edges against the QR's modules, and fails if either is more than 0.2 mm off.

```sh
node tools/print/prices/make.ts
```

This writes `temp/print-2026/preus-barra-{A3,A4}.pdf` and `preus-cartrons-{A3,A4}.pdf`, with 60 dpi previews in `temp/print-2026/preview/`. The pages it renders are in `temp/print-2026/src/`.

A page fails to render if one of these is true:
- a font didn't load;
- anything is closer than 10 mm to the paper's edge;
- a line is wider than its box;
- the sheet overflows.

When that happens, shorten the text or shrink the sizes in `poster.css`.

Then `check_qr.py` decodes each bar PDF's QR at 300 and at 100 dpi. The build stops unless the page holds exactly one QR, at error correction H, reading exactly the poster's link.

## Changing a price

- **The bar:** edit `menu.json`. Prices are in cents (`250` is «2,50 €»). `kinds` is the small line under a name, and `extra` is the small line under a price (the Combinat's Red Bull). Then rebuild.
- **The cards:** the prices and the paper colours come from `apps/cards/src/config.ts` (`CARD_TYPES`).
  - The normal card's `priceCents` is its price per quina. Before Quina *n* it costs that × the regular quines still to play (`REGULAR_QUINES` in `make.ts`).
  - The especial card's `priceCents` is its fixed price.
  - Each type's `color` is the colour of the paper it prints on.
  - Change them there, because the show reads them too, then rebuild.

Words and layout are in `make.ts` (the HTML) and `poster.css` (sizes in mm on the A3 sheet; the A4 file is the same sheet zoomed by 210/297).

## Assets

- The drawings and the Barrakudes logo are the shared ones in `../assets/` (see [../README.md](../README.md)).
  - `make.ts` recolours the two card stickers to the cards' paper colours: cream to blue for the normal card, gold to pink for the especial.
- The fonts are in `tools/print/fonts/`.
