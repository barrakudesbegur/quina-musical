# Price posters

The two posters that hang at the bar, in this year's «Cartell» style (the 2 Dec Instagram carousel's slides «La barra» and «Els cartrons», re-laid out for paper). Each poster comes as A3 portrait, to hang, and as the same design at A4 portrait. Both are vector.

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
