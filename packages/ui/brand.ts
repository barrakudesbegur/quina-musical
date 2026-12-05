// The club's own marks for the screens (brand/README.md: apps copy what they need).
//
// Barrakudes's sticker: the club's round orange logo (the user's logo-cercle-taronja.svg, 1024 × 1024: the barracuda
// round «Joves · Begur · Barrakudes» in white on #FF8200) on the white die-cut rim every sponsor's sticker has. The
// Premis drawer shows it beside the prizes the club gives, as a sponsor's sticker beside theirs (the user, 5 Dec 2026:
// "you didnt use the correct barrakudes logo. i want the … logo-cercle-taronja.svg . moreover the sticker you made has
// the wrong size"). It is the sticker tools/logos/prepare.py makes from that logo (die-cut.ts's 20 px rim, sized by
// sticker-sizing.json: a 455 px disc on a 459 px canvas), drawn as SVG: for a round logo the die-cut is a circle 20 px
// out, so the file is the logo with that white circle behind it. It is at the prepared files' scale (1), never the
// upload's factor, so a screen sizes it with scale 1 (sticker-zoom.ts phoneStickerSize).
export const BARRAKUDES_STICKER = new URL('./assets/brand/barrakudes-sticker.svg', import.meta.url).href;

/** The club's sticker file's scale: the prepared files' own (the sponsors' uploads are at their common factor). */
export const BARRAKUDES_STICKER_SCALE = 1;
