# Quina trophy viewer

[Share the 3D preview](https://quina-musical-trofeus.barrakudes.workers.dev/).
The standalone Cloudflare Worker `quina-musical-trofeus` serves only
`index.html` and `trofeus.jpg`. Keep the 1200 × 630 JPEG beside the HTML
when updating the hosted copy. Social crawlers read the absolute image
URL from the initial HTML. Keep both generated assets out of Git.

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

## Update the hosted copy

Put the new `index.html` and `trofeus.jpg` alone in one folder and deploy it
with the Barrakudes Cloudflare account. `render.py` makes the picture. Resize it
to 1200 × 630.

```sh
npx wrangler deploy --name quina-musical-trofeus --assets /path/to/folder --compatibility-date 2026-11-09
```

## Interaction

Drag or move one finger to orbit. Release to coast into a slow spin
in the direction of the throw. The default pivot is the model centre.
With the surface pivot enabled, the viewer keeps the touched point in
place until the framing limits take precedence. Dragging the background
rotates around the centre. Use a wheel or pinch to zoom at the cursor
or the midpoint of the gesture. Pan with two fingers, right drag or
shift-drag.

The play button toggles slow rotation. The controls menu switches the
return to upright, surface pivot and layer shading independently.
Reset restores the front view. Focus the canvas to use arrows, plus,
minus, Home or Space. The page fills the viewport even where the browser
does not offer native fullscreen. Reduced-motion mode starts paused and skips
release inertia.

## Verification

Check round navigation including both special marks. At 1.15× zoom,
pan to the side and let the model spin through a full turn. Check for
jumps as the model crosses the viewport edge. Orbit the model
from a foot and from the background. At high zoom, drag a detail vertically,
release and check that the same detail returns. Disable upright return and
check that the angle holds. Test pinch, pan and portrait-to-landscape resizing.

The build computes creased normals and ambient occlusion for the actual
parts, then embeds compressed indexed geometry, the font and rendering code.
The optional layer shader approximates a 0.20 mm print. It does not show
slicer paths, tree supports, real-world seams or filament calibration.
