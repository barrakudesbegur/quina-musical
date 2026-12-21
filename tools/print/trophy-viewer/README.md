# Local trophy viewer

Build one portable HTML file from a complete trophy export. The viewer
needs only the aligned STL files under Parts. It runs offline in a modern
WebGL 2 browser. Nothing is deployed with the player app.

From this directory, after the normal repository setup for fonts and icons,
install the isolated viewer dependencies and point the build at an export.

```sh
npm ci --ignore-scripts --workspaces=false
npm run build -- /path/to/Parts /path/to/Visor.html
npm run preview -- /path/to/Visor.html
```

Open the file directly or visit http://127.0.0.1:4182/. To review on a
phone on the same trusted Wi-Fi, pass a specific LAN address, port and path
as additional preview arguments. Only the requested page is served.
Stop the process after the review.

## Interaction

Drag or move one finger to orbit. The surface hit at the start of the drag
stays at its screen location. Dragging the background rotates around the
centre. Use a wheel or pinch to zoom at the cursor or the midpoint of the
gesture. Pan with two fingers, right drag or shift-drag.

The play button toggles slow rotation. The controls menu switches the
return to upright, surface pivot and layer shading independently.
Reset restores the front view. Focus the canvas to use arrows, plus,
minus, Home or Space. The page fills the viewport even where the browser
does not offer native fullscreen. Reduced-motion mode starts paused.

## Verification

Check round navigation including both special marks. Orbit the model
from a foot and from the background. At high zoom, drag a detail vertically,
release and check that the same detail returns. Disable upright return and
check that the angle holds. Test pinch, pan and portrait-to-landscape resizing.

The build computes creased normals and ambient occlusion for the actual
parts, then embeds compressed indexed geometry, the font and rendering code.
The optional layer shader approximates a 0.16 mm print. It does not show
slicer paths, tree supports, real-world seams or filament calibration.
