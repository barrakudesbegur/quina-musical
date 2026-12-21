# Folding table marker prototypes

Generate one plate of up to three open-bottom Quina table markers for a 260 mm Creality Hi bed. Each
marker prints as one connected piece. The 60 mm dimension is the nominal body size. The fork tips
extend 2.05 mm beyond the adjacent panel when closed. The snap fit and crease life need a physical test.

From the repo root after installing the npm dependencies (fonts and QR encoder), run with Python 3.12 and uv.

```sh
uv run --python 3.12 --with-requirements tools/print/cubes/requirements.txt tools/print/cubes/check.py
uv run --python 3.12 --with-requirements tools/print/cubes/requirements.txt tools/print/cubes/make.py --labels A1 A2 A3
uv run --python 3.12 --with-requirements tools/print/cubes/requirements.txt tools/print/cubes/corner.py temp/cubes/Corner.stl
```

The default output is in `temp/cubes`. The table labels select the links in the 2026 edition mapping.
Use `--stickers` for blank tops with room for a 52 mm square label, including the QR margin. For a single
test cube use `--labels A1`. The 3MF includes one assembly to preserve placement, with two independently
assigned parts per marker. The back left cell is for the slicer's prime tower.

## Test first

1. Try the single-colour corner STL on its flat side with a 0.4 mm nozzle and 0.20 mm first and subsequent
   layers. Fold the wing with the fork first, then press the notched wing over it. Inspect the crease
   for cracking and the fork arms for binding. Check release by pinching the tips together.
2. Open the 3MF as a project in Creality Print. Check the two PLA assignments, the actual prime tower and
   brim, the edge clearances and the first four layers before printing. Keep the saved placement and print
   by layer. At 0.20 mm the first layer should bridge every hinge. Black features end after the second
   layer, white panels after the fourth. The smooth build-plate face goes outside.
3. Test one marker before a batch. Verify the actual link by scanning, pick it up by the lid and try
   folding it flat again. The 2026 codes include the year. Replace them for another edition.

## Assembly order

With the inside facing up and the empty cell at the rear left, the rows from back to front are
`.333`, `3322`, `2221`, `1111`. Fold towards the grooves. Fit the teeth before pressing the forks home.

- **1** Wrap the four front panels from left to right, engage the last vertical edge, then close the lid.
- **2** Fold the three walls in the row behind the first marker, then the lid, then the right wing.
- **3** Fold the three walls at the back, then the lid, then the left wing.

Reverse the order for storage. The narrow opening in each receiving edge leaves a lip over each arm.
The alternating fingers resist sideways movement. The latch supplies retention.

## Geometry checks

The model allows a quarter circle at the neutral axis of each 1.4 mm span. A 45° bevel on each side
leaves a 0.20 mm web between 0.80 mm walls. This is a fold allowance estimate. Material, first-layer
squish and toolpaths affect the result. The generator checks connected shells, folded clearances,
inlay volume, plate bounds and at least 5 mm separation. The assembly test samples each fold in order,
with and without barb overhang, to distinguish intended snap interference from rigid panel collisions.
It does not simulate material deformation, grip force or repeated use.
