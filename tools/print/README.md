# Printed material for the venue

What the copy shop prints for the night, besides the cards (apps/cards): the sponsors' logo sheets, the bar's and the
cards' price posters, and the QR cards for the tables. Each lives in its own folder, with a `make.ts` that writes its
PDFs to `temp/print-<year>/` (git-ignored: the real logos never go in git) and preview PNGs to
`temp/print-<year>/preview/`.

| Folder | What it prints | Paper |
|---|---|---|
| [logos/](logos/README.md) | one sponsor's logo per page, to hang around the tent | A4 landscape |
| [prices/](prices/README.md) | the bar's price list and the cards' price list | A3 portrait (and A4) |
| `parking/` | the reserved parking spaces' sign, and the card for each authorized car | A4 landscape, and A5 two to an A4 |
| [qr/](qr/README.md) | the QR cards for the tables, the bar and spares, four to a sheet, to cut and laminate | A4 portrait |

Three looks, all on white paper, and nothing hung at the event carries its name, date or place (the user, 9 Dec:
"no need to add the event info in the event itself"; the parking signs, for the street and the police, have the date):
- **The poster's** («3a QUINA QUINA!», `ig-post.jpg`): red `#c11418` Kalnia titles, black `#0e0e0e` text in Fraunces,
  as the 2026 Instagram slides drew it. The fonts are in `fonts/` (SIL Open Font License, `fonts/OFL.txt`).
- **The app's**, adapted to print (the user, 9 Dec, for the QR cards: "use the app style, but adapted to print media
  with white bg"): `packages/ui`'s Londrina Solid and Nunito (from `node_modules/@fontsource`), its ink, colours,
  paper pieces and stickers. The QR cards and the cards' price poster (`prices/cartrons.css`) use it.
- **The Barrakudes theme**: Londrina Solid, black with orange details; the bar's price poster (`prices/barrakudes.css`).

A printed sheet is a printed document, never a web page: no app chrome, and information is never drawn as a button.

The shared pictures are in `assets/`:
- `product-*.svg`: comandes's sticker drawings, unchanged, from `design/illustrations/` at comandes `origin/main`
  7faad83c (9 Dec 2026); see that folder's README and manifest.json. Copy a new one from there the same way.

`qr-svg.ts` draws the printed QRs (the table cards' and the bar poster's): error correction Q, vector modules, nothing
in the middle, a 4-module quiet zone.

## How a sheet is made

Each sheet is an HTML page with its paper set by CSS (`@page { size: A4 landscape; margin: 0 }`). Once it has built
itself and loaded its images, it sets `window.printReady = true`. `render.ts` prints it to PDF with the system Chrome
through the repo's Playwright, after the fonts load, and stops on any failed request or page error:

```sh
node tools/print/render.ts tools/print/<folder>/page.html temp/print-2026/<name>.pdf
uv run --with pypdfium2 --with pillow python -I tools/print/preview.py temp/print-2026/<name>.pdf temp/print-2026/preview --dpi 60
```

It serves the repo root on a local port, so a page names files by their path from the root (`/temp/logos-2026/…`,
`/tools/print/fonts/…`). In a worktree, `temp/` is a link to the main checkout's: never `git add -A` there, since git
doesn't ignore a link named `temp`.

## Before the copy shop

- Look at every page's preview, and check the PDF's fonts are the real ones (a fallback font means a missing file).
- Keep everything at least 8 mm inside the paper or the card: copy-shop printers don't print to the edge.
- Print at 100 % ("actual size"), never "fit to page", or the QR cards' cut lines move.
