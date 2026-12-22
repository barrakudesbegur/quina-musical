# Sponsor logos 2026: handoff

The logos session (28–29 Nov) prepared every sponsor's logo as a sticker and wired them into the screens. On 2 Dec the
organizers' Drive was downloaded again and the new logos went the same way (below). How to run the tool is in
[README.md](README.md); this file says where things stand.

## Done

- **77 of the 78 sponsors have a logo** (2 Dec; the town council, Ajuntament de Begur, added by the user from its SVG), kept three ways in `temp/logos-2026/` (git-ignored): `original/`, `transparent/`
  and `sticker/`, plus `comparison.png` and `stickers-together.png`. The user approved the whole set (D320–D323, D328,
  D329, D336).
  - Each business's logo, and how it's cleaned, is its entry in the catalog `data/businesses.json` (3 Dec: one entry
    per business across years, 88 in all; the year's sponsors are `data/editions/2026.plan.json`'s). It replaced
    `data/editions/2026.logos.json`, `library.logos.json` and `2026.links.json`, which git history keeps.
  - The sizing is the published "logo soup" normalisation, shared by tools/logos and Admin through
    `packages/ui/components/sticker-sizing.json`.
- **The code is live** (deployed by the Orchestrator, f508a20b):
  - the screens show each prepared sticker as it is, all at one zoom (D328, D336);
  - on the projector: before the night, the Celebrations (D312, D317), the credits, and the Break's two-row wall
    (D339, D342, D359);
  - on the phones: the Premis drawer (D343) and the end of the night;
  - in Admin: a logo added later becomes a sticker the same way.
- **The plan is uploaded** to https://quina.barrakudesbegur.org, on 29 Nov:
  - the stickers went up at the common factor 0.6 (`--factor 0.6`), with their JPEG XL copies;
  - `data/editions/2026.plan.json` equals the live plan;
  - the cloud's previous plan is backed up in `data/link/backups/quina.barrakudesbegur.org-plan-20261129T002004Z.json`.
- **The design canvas** (v132–v134):
  - Projector-Abans, Projector-Final, DS-Adhesius-2 and Projector-Celebracio-Stickers show the stickers, the last one
    trimmed of its phone and «QUINA POTRA!» rows;
  - Mobil-Premis-D244 has the picked Premis look;
  - the Premis proposals board is archived as picked.
- **Sponsors' links** (each business's `links` in `data/businesses.json`): official pages for 49 of the 78, for the
  idea of letting players open a sponsor's page. Not built, and not proposed to the user yet.

## 2 Dec: the organizers' new Drive download

`temp/drive-download-20261202T193626Z-1-001 2/` (the catalog's source `drive2`; it holds every file of the 28 Nov
copy too). What changed, and what was done:
- **The sheet:** 7 new sponsors in the plan (Croack, La Gandula, La Pizza di Simo, Rostei, Carnisseria Figuerola,
  Farmàcia Es Mirador, Begu.u). «Pou Nou» became «Abril» (the shop; Pou Nou is its tote bag's brand): id `abril`, and its
  old files are in `temp/logos-2026/retired/`. 77 sponsors in all.
- **New logos:** Abril, Begu.u, La Gandula, La Pizza di Simo (its «PIZZA NAPOLETANA» cropped: unreadable at sticker
  size), Rostei (only «Rostei Restaurant», the user's ask), Carnisseria Figuerola, Estanc Begur (the maroon square kept:
  its yellow alone is 1.8:1 on white), S&S (only the S&S and the knot, in the box's navy: no box, frame or small text,
  the user's ask), Motos V. Rosés (the new PNG in place of the screenshot). Croack and Farmàcia Es Mirador sent none:
  last year's (D322), the pharmacy's without its pharmacists' names. Cactus Begur takes the Drive's file (a photo of a
  print, with «· BEGUR ·»), the user's pick over the website's.
- **The example prizes** in the plan now use the sponsors' own wording and counts. They are still examples (D235)
  until the organizers assign the prizes. The download also held the prize vouchers by mistake: they're redeemable, so
  nothing from them is copied anywhere, ever (the user, 2 Dec).
- **Uploaded** to https://quina.barrakudesbegur.org at the same factor 0.6, then the plan.

## 17 Dec: the organizers' files of 16 Dec

`temp/17 dec info/Logos 4/` (the catalog's source `drive4`), copied from the download the user put in comandes's temp/.
- **8 more sponsors** join the plan, 92 in all: Salut 360 Quiropràctic, Adre fet amb cor, CasaBegur (its file was already
  in the catalog), Eva Oller, P. Martín Llamas, Finestres Reyló, Carles Ponsatí and Garatge Mediterrà. LocadeAmor gets a
  bigger file. All 92 have a sticker, uploaded at the factor 0.6; the other 83 stickers are byte for byte the same.
- **Garatge Mediterrà's** car sits above its name, not at its left as on the card: side by side it was 9 times as wide as
  tall. The user hasn't seen it yet.
- Small sources worth replacing: Finestres Reyló (316×162), Eva Oller (367×272), P. Martín Llamas (a photo of a print).
- **The plan's Quina prizes are the organizers' real paneres now** (1–10, Desgraciat, Especial), no longer examples. The
  Lines hold only «Ampolla de vi, fuet i neules»: the sponsors with no panera in the organizers' document wait for the
  user to say where their prizes go.

## 21 Dec: the organizers' files of 21 Dec

`temp/21 dec info/Logos 4/` (the catalog's source `drive6`), the whole folder. All 94 sponsors have a logo.
- **Three new files** for the screens: Croack (this year's, replacing last year's), Begur Jewellery (sharper, in place of
  its Facebook picture, still in dark gold) and Begu.u (bigger). The other files are the ones we already had.
- Their stickers are in `temp/logos-2026/sticker/`. They're not uploaded: that goes with the next release.
- The print sheets were rebuilt from the same folder: `tools/print/logos/`. Clara Begur and Turandot are no longer in the
  organizers' sheet, so they have no page. Domus and CasaBegur are confirmed.

## Open

1. **1 sponsor has no logo,** so it shows a name plate: Arran de Mar (no logo online, the user checked, 2 Dec).
   - Perruqueria Canina Clàudia Caballero (`perruqueria-canina-claudia-caballero`) is the dog groomer once called Pet
     Love (`pet-love`), renamed on 18 Dec (D629). Its logo came in the user's `temp/more logos Originals/` (copied as
     `candidates/perruqueria-canina-claudia-caballero/`, the vector PDF rendered). Since 18 Dec it keeps its own
     colours, the green box and the pink letters (the owner: they're the brand), no longer recoloured (D321); the
     wide logo is made a little less wide (3.9:1) by `temp/logos-2026-edited/perruqueria-canina-claudia-caballero.py`:
     the logo's own two lines and the paw at their right (the user, 18 Dec), the parts moved closer, nothing redrawn,
     the photo smudge left out; kept whole as a box like Estanc Begur's square, its corners rounded (the user). Its new
     sticker isn't uploaded yet.
   - 1701 and LocadeAmor got theirs from their Instagram posts, which the user picked (2 Dec): 1701's black numerals
     without the post's grey flowers, and only «LOCA DE AMOR», in black (the user's ask), from a 332 px post, so a
     bigger file from the shop would sharpen it. Their files are in `temp/logos-2026/candidates/<id>/`.
   - For any new file: add its `logo` to the business's entry in `data/businesses.json`, run
     `npm run logos -- data/businesses.json --plan data/editions/2026.plan.json`, then upload as in the README. It's a
     cloud write: tell the Orchestrator first, when one is running.
   - An Instagram post's full-size picture: open the post in Chrome and save its `<img>` from the page (a script's
     download gets only the cropped preview).
2. **Small sources worth replacing,** if the businesses can send their originals: Begur Jewellery, Begur Dive, Tocineria
   Mario, La Palma, Estanc Begur (369×388) and Farmàcia Es Mirador (288×393).
   - Farmàcia Es Mirador's **transparent** file has gaps where the cross's white foam touched the background; its
     sticker is whole (the white backing fills them). Fix by hand in ArtCraft, or with a better file.
   - Carnisseria Figuerola's «BEGUR 1898» is its own light blue, 2.7:1 on white: readable, pale. Only a hand edit
     could darken just that line.
3. **The organizers' Drive:** the user wants `original/`, `transparent/` and `sticker/` saved there; the files are ready
   in `temp/logos-2026/` (2 Dec: 73 each). They are named by sponsor id.
4. **The Break wall's fix** (d302cb29: the drawing's 28 px row gap and its ±2° tilt) is on main and needs the
   Orchestrator's next deploy to show.
5. **The canvas Celebration boards** (Projector-Linia-D330, Projector-Quina-D330, Projector-Desgraciat-Quina-D331) are to
   get the D312/D317 sponsor collage once the Orchestrator publishes them. That job was this session's canvas helper's,
   so it goes back to the Orchestrator's board agent.
6. **The links idea** waits on a proposal: on the phones, a tap on a sponsor's sticker would open its Instagram or
   website.
7. **The library** (`npm run logos -- data/businesses.json --all`: every business in the catalog, 87 logos, output
   `temp/logos-all/`; the 2 Dec run of the old library manifest is in `temp/logos-library/`). Beside the 2026
   sponsors, the catalog has 10 businesses from past years (Begurio, CalesBegur, CasaBegur, Comangau, Domus, Finques
   Begur, Fusteria Pascual, Garbí mi electro, Karting Regencos, Estètica Somni's), prepared on 2 Dec for future
   years. Small or blurry sources: CalesBegur, Comangau, Finques Begur, Domus. Can Kai's and Recutrans's vector PDFs (`candidates/<id>/vector.png`) gave
   no crisper sticker, so 2026 keeps its files.
