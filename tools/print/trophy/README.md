# Quina prize trophies

The set has ten numbered quines, the Desgraciat face and the Especial star.
A winner brings the trophy back at collection and shows their winning card.
Línia prizes are handed out immediately.

## Print one first

Start with `Print/Quina-5.stl` upright at 100%. The assembled trophy measures
58 mm across and 84.93 mm high. The Barrakudes logo faces the bed. The rim
reads **QUINA MUSICAL BARRAKUDES BEGUR**, one phrase under each nino.

For a navy base and gold sculpture, set one filament change after the base
finishes at **10.60 mm**. With a 0.20 mm first layer and 0.16 mm thereafter,
layer 66 finishes the base and **layer 67 at Z 10.76 mm** starts the feet.
Check the first layer containing only feet in the preview if the profile
uses different heights. For several trophies, print by layer to share the
change. An all-gold print uses the same STL with no change.

The reference slice uses a 0.4 mm nozzle, three walls, five top and four
bottom layers, 12% gyroid, no supports and no raft. Use a calibrated material
profile on the printer. PrusaSlicer 2.9.8 flags low bed adhesion and long
bridges with the straight-walled engraving. Filling only the underside engraving
removed both warnings in a comparison slice of Quina 5.
Watch the small islands inside the eyes and letters on the first layer
and the bridges above the logo at Z 0.68 mm. Inspect the small arch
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
  meets the globe and three arches behind the necks support its underside.
  When changing poses, preserve contact with both the base and the ball.
  The tile grid and raised glints belong to the ball. The numerals and
  icons wrap onto its three clear panels.
- `artwork.py` reads the original card logo SVG for the 48 mm underside
  engraving. It is a straight 0.52 mm cut with no stencil ties. The rim
  uses the app’s Nunito ExtraBold at a nominal depth of 0.54 mm. Equaliser
  bars separate the phrases. The number panels use Nunito Black and the
  same icon paths as the player round indicator.

## Rebuild from the repository root

Run the usual repository setup first so the Nunito WOFFs are available
from `@fontsource/nunito`. Use an isolated Python 3.12 environment. The build reads the repository
assets and writes only to the supplied output directory. A full rebuild
replaces exports of the same name, so keep edited versions elsewhere.

```sh
uv venv --python 3.12 temp/trophy-env
uv pip install --python temp/trophy-env/bin/python -r tools/print/trophy/requirements.txt
temp/trophy-env/bin/python tools/print/trophy/make.py temp/trophies
temp/trophy-env/bin/python tools/print/trophy/check.py temp/trophies
```

Append individual names such as `5 10 Especial Desgraciat` to the build
command for a subset. The check expects the entire set. It verifies all six
arm contacts and the straight logo cut. It also reopens each
assembly, compares its named parts to the loose sources, tests the exported
STL for a single closed solid and checks each sampled layer for islands.
Inspect the slicer preview as well, since partial overhangs can still sag.
