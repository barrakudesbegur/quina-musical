# Quina prize trophies

Ten numbered quines, the Desgraciat face and the Especial star. The winner
returns the trophy at prize collection and shows the winning card. Línia
prizes are handed out immediately.

## Print one first

Open **Print/Quina-5.3mf as a project in Creality Print**. Keep the two
parts in their original positions within one assembly. The base is 58 mm
across and the trophy is 83.73 mm tall. The logo faces the bed. The project
targets the Creality Hi with a 0.4 mm nozzle and two generic PLA slots.
Map slot 1 to black and slot 2 to yellow gold. Use calibrated material
profiles for the actual spools. There are no machine commands in the file.

1. Inspect the objects. Base has top-surface ironing and ends at 10.60 mm.
   Trofeu starts there, with ironing off. All seven contact patches belong
   under the dancers. There should be no gold faces across the platter.
   With a 0.20 mm first layer and 0.16 mm thereafter the base ends on layer
   66 and the figures start on layer 67. The part assignments provide the
   colour change. Do not add a second change manually.
2. Check Arachne walls, three loops, 7% cubic infill and five top and four
   bottom layers. If printing a batch, print by layer to share the change.
3. **The ball needs support.** Use manual organic trees restricted to
   the painted area, build plate only. The branches should start outside
   the base and reach through the open spaces to the bottom of the ball
   near Z 40.8 mm. Inspect the preview for extra contacts on the figures,
   lettering or numerals. If the editor drops paint, mark a patch 13 mm
   across under the ball. The reference uses 56° maximum and 40° preferred
   branch angle, 1.6 mm diameter, 2° diameter angle, a 0.20 mm top contact
   distance and two interface layers.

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
  their independent placements.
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

Append names such as `5 10 Especial Desgraciat` to the build command for
a subset. The check expects the entire set. It verifies the three hand
and two foot contacts, stance, forward knee bend, wrist contact, elbow
opening, radius behind the marks, straight logo cut, named components,
fused solid and stored support paint.
It checks every sampled section for floating islands,
allowing only the planned start of the globe inside the painted patch.
Always check the actual slicer toolpaths too.
