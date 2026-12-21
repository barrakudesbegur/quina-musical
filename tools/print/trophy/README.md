# Quina prize trophies

Ten numbered quines, the Desgraciat face and the Especial star. The winner
returns the trophy at prize collection and shows the winning card. Línia
prizes are handed out immediately.

## Print one first

Start with **Print/Quina-5.3mf**, upright at 100%, with the engraved logo
against the bed. The finished trophy is 58 mm across and 83.73 mm tall.
The 3MF contains a fused solid and a painted support region. Use the
printer's own profile and set the colour change and support options in
the slicer. There are no machine commands in these files.

**The ball needs support.** The first section of the sphere appears at
about 40.8 mm, several millimetres before the first raised foot meets it.

1. Choose manual tree or organic supports, restricted to painted areas.
   Allow branches to start on the model. Turn off build-plate-only supports.
2. Check the preview for a central tree starting on top of the base and
   reaching the lowest part of the sphere. The reference slice has no
   branches touching the faces or the numbers. If the slicer ignores the
   3MF paint, or if using the plain STL, paint a circular patch about
   13 mm across, centred under the ball. Recheck the slice.
3. For navy and gold, change filament once after the base finishes at
   **10.60 mm**. With 0.20 mm for the first layer and 0.16 mm thereafter,
   layer 66 finishes the base and layer 67 at Z 10.76 mm starts the figures.
   Check the preview if the profile uses other heights. Print multiple
   pieces by layer to share the change. All-gold needs no change.

The reference slice uses PrusaSlicer 2.9.8, a 0.4 mm nozzle, three walls,
five top and four bottom layers, 12% gyroid, organic supports on enforcers
only, 0.20 mm contact distance and two interface layers. These settings
are a starting point for the physical test. Check the first-layer islands
in the straight-cut logo, bridging above it, the legs, the lower tiles and
the raised marks. The tree may need to come out in pieces through the
gaps between the dancers. Test removal, balance and handling before a batch.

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
