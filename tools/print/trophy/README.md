# Quina prize trophies

Ten numbered quines, the Desgraciat face and the Especial star. The winner
returns the trophy at prize collection and shows the winning card. Línia
prizes are handed out immediately.

## Choose a print

[Preview all twelve trophies in 3D](https://quina-musical-trofeus.barrakudes.workers.dev/) ·
[Download the printable projects](https://github.com/barrakudesbegur/quina-musical/releases/tag/trophies-v1.1.0).
Start with one trophy. For the rest, the three batches of four limit
how much work is lost if a print fails.

| Project | Contents |
| --- | --- |
| `Quina-individuals.zip` | Twelve independent 3MF projects, one per round |
| `Quina-01-04.3mf` | 1–4 |
| `Quina-05-08.3mf` | 5–8 |
| `Quina-09-10-Desgraciat-Especial.3mf` | 9, 10, Desgraciat, Especial |
| `Quina-12-trofeus.3mf` | All twelve, in four staggered rows of three |
| `Quina-models.zip` | Editable assemblies, aligned parts, single-solid STLs and limb measurements |

Open the 3MF as a project in Creality Print. Keep the saved layout and
print by layer. The full plate runs left to right from the front row
towards the back. The third row leaves room on the left for an 18 mm
prime tower. Creality Print can move the tower on import. If needed,
place its lower left corner at X 17.5, Y 151 mm and slice again.
Each trophy centre is at least 41 mm from the bed edge. The smaller
batches use a 100 mm centre spacing on both axes.

**Check the sliced paths before printing.** Tree roots can extend beyond
the bases. Inspect the first layer, tower brim and support routes with
the actual printer and filament profiles. If there is a boundary warning,
use a smaller batch. Never send a plate with out-of-bounds paths.

The faster profile trades a little surface resolution and wall thickness
for time. It keeps the logo, two colours and tree supports.
Silk PLA needs at least 14 seconds per layer to cool, so a single trophy
spends much of its time waiting. Several on one plate cool while the nozzle
works on the others. With the installed profiles one alone takes 2 h 15 min
and a batch of four 6 h 5 min, or 1 h 31 min each.

## Print one first

Open **Print/Quina-5.3mf as a project in Creality Print**. Keep the two
parts in their original positions within one assembly. The base is 58 mm
across and the trophy is 83.73 mm tall. The logo faces the bed. The project
targets the Creality Hi with a 0.4 mm nozzle, generic PLA in slot 1 and
generic silk PLA in slot 2. Map slot 1 to black and slot 2 to yellow gold. Use calibrated material
profiles for the actual spools. There are no machine commands in the file.

1. Clean the bed. The logo leaves small islands, such as the drink, that
   must stick on their own, so the first layer runs slowly. Inspect the
   objects. Base ends at 10.60 mm and Trofeu starts there. Ironing is off
   because it left holes in the base. All seven contact patches belong
   under the dancers. There should be no gold faces across the platter.
   At 0.20 mm throughout, the base ends on layer 53 and the figures
   start on layer 54 at 10.80 mm. The part assignments provide the
   colour change. Do not add a second change manually.
2. Check Arachne walls, two loops, 7% cubic infill and four top and three
   bottom layers. If printing a batch, print by layer to share the change.
3. **The ball needs support.** Use manual organic trees restricted to
   the painted area, build plate only. The branches should start outside
   the base and reach through the open spaces to the bottom of the ball
   near Z 39.9 mm. The paint covers only the faces of the lowest tiles.
   The grooves between them stay free. Inspect the preview for extra
   contacts on the figures, lettering or numerals. If the editor drops
   paint, mark a patch 19 mm across under the ball. The reference uses 52°
   maximum and 45° preferred branch angle, 1.5 mm diameter, 2° diameter
   angle, a 0.20 mm top contact distance and two interface layers. Expect
   about three trunks.

For other slicers, use the **single solid Print/Quina-5.stl** and apply
settings manually. PrusaSlicer 2.9.8 can drop the upper volume of the
Creality project to the bed and report conflicting paths. Do not print a
misaligned import. Reference slices used the fused shape and the same
painted patch for geometry and support checks. Those checks do not verify
Creality's native ironing or purge sequence.

Check the first-layer islands in the logo, the bridge over it, the lower
tiles, support removal and handling before making the whole set.

## Measurements

`Limbs.csv` records the lengths in millimetres along each swept curve,
from shoulder to rounded hand centre or from hip to ankle plus the segment
to the foot centre. Side means left or right when facing that pose. These
are sculpting measurements, including overlap inside the torso. They
change with the stance and are not exposed surface lengths.

## Edit the design

- `Edit/` contains a separate six-part 3MF assembly for each round.
  Keep the parts aligned when importing. The three ninos have independent
  poses. The first raises both arms. The second lifts with one hand.
  Its other hand rests against the hip with a crease around the wrist
  and a small opening inside the elbow. This contact supports the arm
  during printing. The third balances on both hands and the crown of
  the head, with the knees bent forward. Keep both raised feet in
  contact with the ball when editing the pose.
- `Parts/` contains aligned STL sources for editors that rearrange 3MF
  objects. Use Base, all three Nino files, Bola and exactly one Marca.
  The meshes intentionally overlap. Union the parts after editing and
  paint the ball underside again before slicing. No clips or glue are needed.
- `sculpture.py` controls the body sections and limb paths. One continuous
  curved surface forms the head from chin to crown. The eye rings
  follow the face at a constant 0.63 mm engraving depth. The
  globe has 18 tile columns. Each mark rises directly from the 19.2 mm
  radius at the bottom of the grooves. The six raised sparkles keep
  their independent placements. The tiles continue to the bottom, where
  nine wider ones surround a round one. Their lower edges are sloped to
  print without support outside the painted area. The grooves get
  shallower towards the cap.
- `artwork.py` reads the original card logo SVG for the 48 mm underside
  engraving. It is a straight 0.52 mm cut. The rim uses Nunito ExtraBold
  at a nominal depth of 0.54 mm. Equaliser bars separate the phrases.
  The marks use Nunito Black and the player round indicator icons.

## Rebuild from the repository root

Run the usual repository setup to install the Nunito WOFFs from
`@fontsource/nunito`. Use an isolated Python 3.12 environment. The build
replaces exports of the same name, so keep edited versions elsewhere.

```sh
uv venv --python 3.12 temp/trophy-env
uv pip install --python temp/trophy-env/bin/python -r tools/print/trophy/requirements.txt
temp/trophy-env/bin/python tools/print/trophy/make.py temp/trophies
temp/trophy-env/bin/python tools/print/trophy/check.py temp/trophies
```

A complete build also creates the combined plate and three batches of four.
Append names such as `5 10 Especial Desgraciat` to the build command for
a subset. The check expects the entire set. It verifies the three hand
and two foot contacts, stance, forward knee bend, wrist contact, elbow
opening, radius behind the marks, straight logo cut, named components,
fused solid and stored support paint.
It checks every sampled section for floating islands,
allowing only the lowest tiles of the globe, each above painted support.
Always check the actual slicer toolpaths too.

## Continue on another computer

Everything comes from this repository and the
[release](https://github.com/barrakudesbegur/quina-musical/releases/tag/trophies-v1.1.0).
To print, download the 3MF files. No other setup is needed. To change the
design, clone the repository and rebuild as above. Slicing and rendering
below were tried on a Mac with an Apple chip.

`slice.py` slices a project with the installed Creality Print, without its
window. It prints the time, the area used on the bed, the amount of support,
the number of trunks and the unsupported plastic under the ball. Compare them
with the last good print before sharing a file. The Especial in version 1.1
takes 2 h 15 min, with 14.1 m of support on three trunks and 22 mm² unsupported,
never more than 0.44 mm out.

```sh
temp/trophy-env/bin/python tools/print/trophy/slice.py temp/trophies/Print/Quina-Especial.3mf temp/slice
```

`render.py` draws the release pictures with Blender's engine, which needs its
own Python 3.11 environment. Add `--draft` for a quick look.

```sh
uv venv --python 3.11 temp/bpy-env
uv pip install --python temp/bpy-env/bin/python "bpy==4.5.*" --extra-index-url https://download.blender.org/pypi/
temp/bpy-env/bin/python tools/print/trophy/render.py temp/trophies/Parts temp/pictures --supports temp/slice/supports.json
```

For a release, attach the four plates, `Quina-individuals.zip` with the 3MF
files in Print, `Quina-models.zip` with Edit, Parts, the STL files in Print and
`Limbs.csv`, `SHA256SUMS.txt` and the pictures. GitHub locks the files on
publishing, so upload everything to a draft first. Send large files one at a
time. Then [update the hosted viewer](../trophy-viewer/README.md#update-the-hosted-copy).

## What the full check covers

The full check also compares every assembly in all four shared projects
against their individual files, including all painted triangles, part
assignments and object settings.
