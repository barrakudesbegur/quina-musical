# Sponsor logos: preparing them before the event

Every sponsor shows on the projector and the phones as a sticker (D309). The screens show the sticker files made here,
all at one common scale (D328). For the organizers' Drive, each logo is kept three ways (D320).

`prepare.py` turns each sponsor's logo file into three files:
- **original:** the file as it came;
- **transparent:** the logo alone on transparency, with no background, not even inside letters;
- **sticker:** the white die-cut sticker the screens show. It's made by `packages/ui/components/die-cut.ts` through
  `die-cut-cli.ts`, at the common scale.

It also makes two sheets for a person to check them. The logo files themselves never go in git (D307).

## Two lists: the businesses, and each year's sponsors

- **The catalog, `data/businesses.json`:** every business that has given to the Quina, once, kept across years so a
  logo cleaned one year is ready the next. Each entry has the business's `id` (the one the plans use), its `name`,
  its `logo` (the file and how to clean it; left out while there's none) and its `links` (its public pages: an idea
  for the phones, not built yet). `sources` names the folders under `temp/` the files come from.

  ```json
  {"id": "can-pol", "name": "Can Pol", "logo": {"file": "drive:Can Pol.jpg", "background": "light-ink", "luma": [110, 190], "ink": {"color": "box"}}, "links": {"instagram": "https://instagram.com/pizzeriacanpolbegur", "source": "search"}}
  ```

- **The year's collaborators, its plan `data/editions/<year>.plan.json`:** its `sponsors` are this year's businesses
  (`id`, `name` and the uploaded sticker), and its prizes point at them by `sponsorId`. A business is in a year only if
  it's in that year's plan.

`prepare.py` reads the catalog, and the plan to say which businesses: `--plan` prepares only the year's sponsors, in
the plan's order; `--all` prepares every business in the catalog.

## Set up once

From the repo root, with `uv` and Node installed:

```sh
uv venv --python /opt/homebrew/bin/python3.13 tools/logos/.venv
uv pip install --python tools/logos/.venv/bin/python -r tools/logos/requirements.txt
```

Tests: `tools/logos/.venv/bin/python -m unittest discover -s tools/logos`.

## For each edition

1. **Collect the files.**
   - The organizers' Drive folder `Col·laboradors/Logos` goes in `temp/`, under a folder named for the download.
   - Last year's logo stands in when a sponsor sent none this year (D322).
   - Logos found online go in `temp/logos-<year>/candidates/<sponsor id>/`, each named after its source (website,
     Facebook…). Write down where each came from, and have the organizers confirm each find.
   - `temp/` is git-ignored: keep the files there.
2. **The sponsors come first:** every business marked «Si» in the organizers' sheet is a sponsor in
   `data/editions/<year>.plan.json`. See `apps/admin/docs/sponsor-sheet.md`, including its privacy rules.
3. **The catalog:** every sponsor in the plan needs an entry in `data/businesses.json` with the plan's `id`.
   - A business from past years already has one: check its name, and whether this year's file is newer (below).
   - A new business gets a new entry, its `id` the same as in the plan.
   - A new download folder goes in `sources`, under a new short name.
   - The logo's `file` is `"<source>:<file name>"`; leave `logo` out while the logo is missing (the screens show a
     plate with the name).
   - Every `logo` field is described at the top of `prepare.py`.
4. **Run it:** `npm run logos -- data/businesses.json --plan data/editions/<year>.plan.json`.
   - It prepares only the plan's sponsors, in the plan's order. A plan sponsor missing from the catalog stops it,
     with the ids to add.
   - The output goes to `temp/logos-<year>/` (the year from the plan's file name), rewritten on every run.
   - While tuning a few logos, add `--only id,id --out <a scratch folder>`.
5. **Check:**
   - `comparison.png` shows each sponsor's original, transparent logo and sticker. The transparent one sits on tinted
     squares, so any white left over shows.
   - `stickers-together.png` shows every sticker at the common scale on the projector's navy: rims and sizes should
     look even.
   - `report.md` lists what was done to each logo and what to look at.
6. **Fix by hand when the tool can't:** edit in ArtCraft (or any image editor), save as
   `temp/logos-<year>-edited/<id>.png`, and point the entry's logo at it: `"file": "edited:<id>.png"`. The sticker is
   then made from your file.
7. **Deliver:**
   - Copy `original/`, `transparent/` and `sticker/` to the organizers' Drive.
   - The stickers reach the plan through `npm run edition -- logos data/editions/<year>.plan.json --from
     temp/logos-<year>/upload.json` (upload.json lists each sponsor's `sticker/<id>.png`). It shrinks every sticker by
     one common factor, the largest at which each fits the cloud's 300 KB (2026 went up with `--factor 0.6`; the screens
     size the factor away, D343), and uploads
     each with its JPEG XL. Without `--yes` it only says what would go up. Tell the Orchestrator before any upload:
     it's a cloud write.

## Which settings for which logo

| The logo | The entry's `logo` |
|---|---|
| a PNG already on transparency | nothing (`keep` is the default when the border is transparent) |
| on a plain white or light background | nothing (`edges` is the default): the background goes, and the holes inside letters too |
| no white anywhere in the design | `"background": "all"`: every white goes, the drawing's included |
| white lettering on a coloured box (D321) | `"background": "all", "ink": {"color": "box"}`: the box goes, and the lettering takes the box's colour, darkened until it reads on white |
| on a box that isn't one colour (a photo, a gradient) | `"light-ink"` or `"dark-ink"` with `"luma": [low, high]`, plus `ink` for white lettering |
| white letters outlined in a colour | `"holes": 0`, or `"keepWhite": [[l, t, r, b]]` round only those letters |
| a drawing whose white is part of it (a face) | a lower `"holes"` (e.g. `0.008`) |
| an address, a phone number, a person's name, a social handle | `"crop"`: none of these ever shows on screen |
| pictures or text beside the logo that don't belong (a collage, stars, a second line) | `"crop"` to the logo |
| a stray bit a crop can't reach without cutting a letter | `"erase": [[l, t, r, b]]`, fractions of the cropped image |
| a round badge in a photo | `"crop"` round it and `"mask": "ellipse"` |
| the sticker's outline has dips | `"sticker": {"reach": 0.18}` (up to `0.35`) |
| an open shape that should close (a circle drawn with a gap) | `"sticker": {"shape": "convex"}` |
| a pale logo (cream, light gold) | `"ink": {"color": "#8c6a2c"}`, or another dark tone of its colour |
| lettering in a dark grey on a black box, beside coloured artwork, left faint by the cut | `"ink": {"color": "#000000", "boxes": [[l, t, r, b]]}` round the lettering only: inside the boxes it turns solid black, the rest stays as cut (Pàdel Indians, U273) |

The common scale is set in `packages/ui/components/sticker-sizing.json`, read by `prepare.py` (its `STICKER_*` constants) and by Admin (`sticker-sizing.ts`), both checked against `sizing-samples.json`; every screen draws the files as they are, at one zoom (D328):
- **The rim:** every sticker gets the same rim in pixels.
- **The size:** each sticker is sized by the published "logo soup" normalisation, measured on the sticker itself. Its
  sources: [Dan Paquette's proportional formula](https://danpaquette.net/read/automatically-resizing-a-list-of-icons-or-logos-so-theyre-visually-proportional/),
  with [Logo Soup](https://github.com/johannschopplich/logo-soup)'s density compensation and its defaults, explained in
  [Sanity's write-up](https://www.sanity.io/blog/the-logo-soup-problem).
- **What that does:** every sticker's box gets about the same area. A solid, boxy sticker comes out a little smaller
  and a sparse one a little bigger, so they look the same size side by side.

The sheet `stickers-together.png` shows the result, with each sponsor's name under its sticker.

## A logo that arrives later

The plan accepts a sponsor without a logo: it shows as a plate with the business's name. To give it a logo, add its
`logo` to the business's catalog entry, run the tool with the year's plan and upload as above. A logo added in Admin
on the night (the clean-up step, Admin's logo library, the bulk upload) is made into its sticker the same way, by
`sticker-sizing.ts`: die-cut.ts with the same rim and sizing, at the plan's stickers' scale; a file that already is a
sticker is kept as it is. Afterwards, put its file in `temp/` and add it to the business's catalog entry, so the next
year has it.

## A newer logo

A business's entry keeps one logo: the newest. When it sends a new one, point its `logo.file` at the new file, retune
the settings for it and update the `note` (git history keeps the old entry). Last year's logo stands in only while
there's no newer one (D322). The next `--plan` run makes the sticker from the new file; upload it as above.

## The library: every business

`npm run logos -- data/businesses.json --all` prepares every business in the catalog, this year's sponsors and the
past years' alike, into `temp/logos-all/`, to keep them ready for future years. It writes no `upload.json`: the library
is never uploaded; a business is uploaded only through a year's plan. The past years' logos came from the organizers'
older files (`temp/more logos Originals/`, the source `past`, the user's, 2 Dec). When a past business sponsors again,
add it to that year's plan with its catalog `id`.
