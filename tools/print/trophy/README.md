# Quina prize trophies

The set has ten numbered quines, the Desgraciat face and the Especial star.
A winner brings the trophy back at collection and shows their winning card.
Línia prizes are handed out immediately.

## Print one first

Start with `Print/Quina-5.stl` upright at 100%. The assembled trophy measures
52 mm across and 81.33 mm high. The Barrakudes logo faces the bed. The rim
reads **QUINA MUSICAL BARRAKUDES BEGUR**, one phrase under each nino.

For a navy base and gold sculpture, set one filament change after the base
finishes at **8.20 mm**. With a 0.20 mm first layer and 0.16 mm thereafter,
layer 51 finishes the base and **layer 52 at Z 8.36 mm** starts the feet.
Check the first layer containing only feet in the preview if the profile
uses different heights. For several trophies, print by layer to share the
change. An all-gold print uses the same STL with no change.

The reference slice uses a 0.4 mm nozzle, three walls, five top and four
bottom layers, 12% gyroid, no supports and no raft. Use a calibrated material
profile on the printer. Inspect the first-layer lettering, the small arch
between the legs, the underside of the ball and the raised mark on the first
print before making the whole set. The digital checks cannot verify physical
adhesion, finish or stability. No machine commands or filament changes are
embedded in the geometry files.

## Edit the design

- `Edit/` contains one multipart 3MF assembly per round. Each has a base,
  three individually named dancers, a disco ball and a round mark repeated
  at 120° intervals. Keep the assembly together when importing.
- `Parts/` contains the same meshes as aligned STL sources. Import them
  together at the original coordinates if an editor rearranges 3MF objects.
  Use a single Marca file at a time. The parts overlap intentionally.
  Union them after editing, then slice the single solid as in `Print/`.
  The finished print has no detachable pieces.
- In `sculpture.py`, the legs, head and arms are blended volumes. Each arm
  meets the globe and the heads cradle its tapered underside. When changing
  poses, preserve contact with both the base and the ball. The tile grid
  and raised glints belong to the ball. The numerals and icons wrap onto
  its three clear panels.
- `artwork.py` uses the card logo SVG, Londrina Solid and the same icon
  paths as the player round indicator. Narrow stencil ties keep small
  islands attached to the underside. The engraving narrows in steps to
  limit bridging.

## Rebuild from the repository root

Use an isolated Python 3.12 environment. The build reads the repository
assets and writes only to the supplied output directory. A full rebuild
replaces exports of the same name, so keep edited versions elsewhere.

```sh
uv venv --python 3.12 temp/trophy-env
uv pip install --python temp/trophy-env/bin/python -r tools/print/trophy/requirements.txt
temp/trophy-env/bin/python tools/print/trophy/make.py temp/trophies
temp/trophy-env/bin/python tools/print/trophy/check.py temp/trophies
```

Append individual names such as `5 10 Especial Desgraciat` to the build
command for a subset. The check expects the entire set. It reopens each
assembly, compares its named parts to the loose sources, tests the exported
STL for a single closed solid and checks each sampled layer for islands.
Inspect the slicer preview as well, since partial overhangs can still sag.
