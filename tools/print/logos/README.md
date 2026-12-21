# Logo sheets: every collaborator, one per page

Sheets to hang around the venue, one business per A4 landscape page, its logo as big as fits inside 18 mm margins
(copy-shop printers don't print to the edge). Nothing else is on the page: no title, no page number (the user, 9 Dec:
"each in a page in big").

```sh
node tools/print/logos/make.ts [--plan data/editions/2026.plan.json]
```

It writes `temp/print-<year>/logos-colaboradors-A4.pdf`, its 60 dpi previews in `temp/print-<year>/preview/`, and
`logos-colaboradors-A4.md`: each page, who it is, why it's there, and its logo's resolution on paper.

## Who gets a page

- **First, the year's sponsors:** every sponsor in the plan, `data/editions/<year>.plan.json`, by name.
- **Then, the businesses still waiting for an answer:** the ones the organizers' sheet marks «Esperant», by name.
  - They're listed in `<year>.json` here, under `waiting`. They don't go in the plan until they confirm.
  - Their pages come last, so they're easy to pull out. The user: "include the confirmed but also the pending, and in
    case they fail on the last moment, we simply discard their sheet".
- A business that confirms moves from `waiting` to the plan (see `tools/logos/README.md`).

## Which logo

- **A business that sent us its logo this year:** that file, as they sent it. The other organizers asked for this
  (the user, 10 Dec: "use the original logos as they sent them to us").
  - `<year>.json`'s `sent` names each business's file in the organizers' Drive folder: for 2026, «Logos 4» of 21 Dec, the source
    `drive6`.
  - **On a white ground** (white, off-white, light-grey paper, or already transparent): only that ground goes, the
    logos tool's plain way. The edges and the holes in letters go; nothing is cropped, recoloured or erased. So
    off-white paper doesn't print as a faint box.
  - **With a real background** (a coloured box, a gradient, a photo, a card on colour): it prints whole.
  - `resample.py --measure` tells the two apart. It reads the file's border (its outer 1 %): when at least 60 % is
    near-white or transparent, the ground is white. It goes by share, not the median, so a logo that touches its edge
    still counts as on white.
  - The ground's tolerance is fitted to the file: the tool's 0.1, up to 0.16 when it fades, as a screenshot's shading
    does.
  - `sentWhole` in `<year>.json` names files on white that print whole anyway, with the reason. 2026:
    - Instal·lacions Poch, its whole card (the user: "the poch should be kept as a rectangle");
    - Dana Taboe, a photo of their badge on a grey gradient.
  - Their pages say «sent» in the list, with «white removed» or «whole».
- **A sponsor that sent nothing:** our transparent logo, `temp/logos-<year>/transparent/<id>.png`, from the logos tool.
  - Run `npm run logos -- data/businesses.json --plan data/editions/<year>.plan.json` first.
  - Those crops already drop addresses, phones and social handles.
- **A waiting business:** its catalog logo (`data/businesses.json`), prepared the same way into
  `temp/print-<year>/logos-extra/`.
- **No logo in the catalog:** a logo found online, if `<year>.json` has one under `found`.
  - It takes the same fields as a catalog entry's `logo`, with its file in `temp/logos-<year>/candidates/<id>/`.
  - It prints until the organizers confirm it or send theirs. Its page says «found online» in the list.
- **Nothing at all:** the business's name, large, in black Fraunces Cartell Black.

## Print quality

- Each logo's resolution is worked out at its size on paper.
- Under 190 dpi, the logo is upscaled with Lanczos to 200 dpi, so it prints soft rather than as visible pixels.
- Over 300 dpi, it's shrunk to 300 dpi, to keep the PDF small. `resample.py` does both, on premultiplied alpha, so no
  fringe shows round the logo.
- A soft logo needs a bigger file: ask the business for its original, then point its catalog entry at it.
  - A bigger file of the same logo that the screens shouldn't use (last year's, while D322 keeps this year's) goes in
    `<year>.json` under `print`: the sheets use it, the catalog and the stickers don't. 2026: Can Pere.

## File size

The PDF goes to the copy shop by email, so it's kept small (2026: 24 MB for 88 pages) with no visible loss at print size.
- The page is white, so `resample.py` flattens each logo onto white: no transparency in the PDF.
- A logo in flat colours (most) is saved as a 256-colour palette PNG, when that changes nothing visible (PSNR ≥ 42 dB).
  JPEG would ring round its flat edges.
- Any other (a photo, a gradient, a watercolour) is the smaller of a lossless PNG and a JPEG at quality 92 with no
  chroma subsampling.
- Chrome keeps a JPEG as it is, but stores every other image as raw RGB. `compact.py` stores those again as indexed
  images: the same pixels, a fraction of the bytes. Chrome's own PDF stays in `temp/print-<year>/src/`.

## Before the copy shop

- Look at every page's preview. Watch for clipping, leftover background, a white box behind a logo, or a halo.
- The page itself stops the render if a font or an image didn't load, if a name doesn't fit, or if anything is
  inside the margin.
- Print at 100 % ("actual size"), on white paper.

## Folders for the organizers' Drive

```sh
node tools/print/logos/drive.ts [--plan data/editions/2026.plan.json]
```

Run it after `make.ts`. It fills `temp/drive-logos-<year>/`, rewriting it each time:
- `tots/`: every business on the sheets, the sponsors and the waiting ones;
- `confirmats/`: the plan's sponsors only;
- a zip of each folder, and `LLEGEIX-ME.txt`, in Catalan, for the organizers.

Each folder has `original/` (the file the business sent us, `<year>.json`'s `sent`; else the file our logo came from),
`transparent/` and `sticker/` (the logos tool's files, at full size, not
the cloud's upload factor), every file named by the business's id. A logo the catalog takes from a hand-edited file
(`edited:`) gets the file it was made from in `original/`: `<year>.json`'s `originals` names that file, with a line for
`LLEGEIX-ME.txt` (2026: Perruqueria Styl, from a photo of their business card).
