# Sponsor logos 2026: handoff

The logos session (28–29 Nov) prepared every sponsor's logo as a sticker and wired them into the screens. How to run the
tool is in [README.md](README.md); this file says where things stand.

## Done

- **64 of the 70 sponsors have a logo,** kept three ways in `temp/logos-2026/` (git-ignored): `original/`, `transparent/`
  and `sticker/`, plus `comparison.png` and `stickers-together.png`. The user approved the whole set (D320–D323, D328,
  D329, D336).
  - The list of logos, and how each one is cleaned, is `data/editions/2026.logos.json`.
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
- **Sponsors' links** (`data/editions/2026.links.json`): official pages for 42 of the 70, for the idea of letting players
  open a sponsor's page. Not built, and not proposed to the user yet.

## Open

1. **6 sponsors still have no logo,** so they show a name plate: 1701, Arran de Mar, Estanc Begur, LocadeAmor, Pet Love
   and S&S.
   - Arran de Mar (@arrandemar_begur) and LocadeAmor (@locadeamor_spain) have Instagram profiles, which block automatic
     downloads. The user can save their profile pictures into `temp/`.
   - For any new file: add `"file"` to its manifest entry, run `npm run logos -- data/editions/2026.logos.json`, then
     upload as in the README. Tell the Orchestrator before the upload, because it is a cloud write.
2. **Small sources worth replacing,** if the businesses can send their originals: Begur Jewellery, Begur Dive, Tocineria
   Mario and La Palma.
3. **The organizers' Drive:** the user wants `original/`, `transparent/` and `sticker/` saved there; the files are ready
   in `temp/logos-2026/`. They are named by sponsor id.
4. **The Break wall's fix** (d302cb29: the drawing's 28 px row gap and its ±2° tilt) is on main and needs the
   Orchestrator's next deploy to show.
5. **The canvas Celebration boards** (Projector-Linia-D330, Projector-Quina-D330, Projector-Desgraciat-Quina-D331) are to
   get the D312/D317 sponsor collage once the Orchestrator publishes them. That job was this session's canvas helper's,
   so it goes back to the Orchestrator's board agent.
6. **The links idea** waits on a proposal: on the phones, a tap on a sponsor's sticker would open its Instagram or
   website.
