// The menu-bar icon's art (D623): the player app's monochrome badge, apps/player/icons/badge.svg (the disco ball, its
// grid cut out, the hanger up to the top edge), turned into Swift paths in Sources/QuinaMusical/DiscoBall.swift, which
// StatusItem.swift draws as a template image (vector, so crisp at any scale; no resource in the bundle). Run it again
// whenever badge.svg changes; menu-bar-icon.test.ts fails while the Swift file is stale:
//
//   node apps/mac/tools/menu-bar-icon.ts
//
// badge.svg draws a white rect through a luminance mask: in the mask, each white shape shows the art and each black
// one, painted over it, hides it again. Every path is M, L, C and Z in absolute coordinates; anything else is refused.
import fs from 'node:fs';
import path from 'node:path';

const MAC = path.resolve(import.meta.dirname, '..');
export const BADGE_SVG = path.resolve(MAC, '../player/icons/badge.svg');
export const SWIFT_FILE = path.join(MAC, 'Sources/QuinaMusical/DiscoBall.swift');

export interface Layer {
  /** True: the shape shows the art (white in the mask); false: it cuts it out (black). */
  shows: boolean;
  fill: boolean;
  /** The stroke's width in the path's units, or 0 for none. */
  lineWidth: number;
  round: boolean;
  /** [command, ...numbers]. */
  commands: (['M' | 'L', number, number] | ['C', number, number, number, number, number, number] | ['Z'])[];
}

export interface Badge {
  /** The SVG's viewBox side. */
  side: number;
  /** The art group's transform: translate(tx ty) scale(s). */
  tx: number;
  ty: number;
  scale: number;
  layers: Layer[];
}

const attr = (tag: string, name: string): string | null => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? null;

function commands(d: string): Layer['commands'] {
  const out: Layer['commands'] = [];
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  let i = 0;
  const num = (): number => {
    const t = tokens[i++];
    const n = Number(t);
    if (t === undefined || !Number.isFinite(n)) throw new Error(`badge.svg: a number expected in «${d.slice(0, 40)}…»`);
    return n;
  };
  while (i < tokens.length) {
    const c = tokens[i++]!;
    if (c === 'M' || c === 'L') out.push([c, num(), num()]);
    else if (c === 'C') out.push(['C', num(), num(), num(), num(), num(), num()]);
    else if (c === 'Z') out.push(['Z']);
    else throw new Error(`badge.svg: path command «${c}» (only absolute M, L, C, Z are read)`);
    // Repeated coordinates after a command (an implicit repeat) aren't in badge.svg: refuse rather than misread.
    if (i < tokens.length && !/^[A-Za-z]$/.test(tokens[i]!)) throw new Error(`badge.svg: implicit repeated ${c} in «${d.slice(0, 40)}…»`);
  }
  return out;
}

export function readBadge(svg: string): Badge {
  const side = /viewBox="0 0 (\d+) \1"/.exec(svg)?.[1];
  const g = /<g transform="translate\(([-\d.]+) ([-\d.]+)\) scale\(([\d.]+)\)">/.exec(svg);
  if (!side || !g) throw new Error('badge.svg: expected a square viewBox and one <g transform="translate(x y) scale(s)">');
  const mask = /<mask id="m">([\s\S]*?)<\/mask>/.exec(svg)?.[1];
  if (!mask || !/fill="#fff" mask="url\(#m\)"/.test(svg)) throw new Error('badge.svg: expected a white rect drawn through <mask id="m">');
  const layers = [...mask.matchAll(/<path[^>]*\/>/g)].map(([tag]): Layer => {
    const colour = (v: string | null) => (v === null || v === 'none' ? null : v === '#fff' ? 'white' : v === '#000' ? 'black' : 'other');
    const fill = colour(attr(tag, 'fill'));
    const stroke = colour(attr(tag, 'stroke'));
    if (fill === 'other' || stroke === 'other' || (fill && stroke && fill !== stroke) || (!fill && !stroke)) throw new Error(`badge.svg: a mask path not all white or all black: ${tag.slice(0, 80)}`);
    return {
      shows: (fill ?? stroke) === 'white',
      fill: fill !== null,
      lineWidth: stroke ? Number(attr(tag, 'stroke-width') ?? 1) : 0,
      round: attr(tag, 'stroke-linecap') === 'round',
      commands: commands(attr(tag, 'd') ?? ''),
    };
  });
  if (!layers.length) throw new Error('badge.svg: no paths in the mask');
  return { side: Number(side), tx: Number(g[1]), ty: Number(g[2]), scale: Number(g[3]), layers };
}

const n = (x: number): string => String(x);

function swiftPath(c: Layer['commands']): string {
  const lines = c.map((x) => {
    switch (x[0]) {
      case 'M': return `p.move(to: CGPoint(x: ${n(x[1])}, y: ${n(x[2])}))`;
      case 'L': return `p.addLine(to: CGPoint(x: ${n(x[1])}, y: ${n(x[2])}))`;
      case 'C': return `p.addCurve(to: CGPoint(x: ${n(x[5])}, y: ${n(x[6])}), control1: CGPoint(x: ${n(x[1])}, y: ${n(x[2])}), control2: CGPoint(x: ${n(x[3])}, y: ${n(x[4])}))`;
      case 'Z': return 'p.closeSubpath()';
    }
  });
  return lines.map((l) => `      ${l}`).join('\n');
}

export function swiftSource(b: Badge): string {
  const layers = b.layers.map((l) => [
    `    layer(shows: ${l.shows}, fill: ${l.fill}, lineWidth: ${n(l.lineWidth)}, round: ${l.round}) { p in`,
    swiftPath(l.commands),
    '    },',
  ].join('\n'));
  return `// Generated by apps/mac/tools/menu-bar-icon.ts from apps/player/icons/badge.svg (D623): never edit by hand; run
//   node apps/mac/tools/menu-bar-icon.ts
// after changing badge.svg. The player app's monochrome badge, the disco ball, as the menu-bar icon's art.
import CoreGraphics

enum DiscoBall {
  /// One shape of badge.svg's mask, in its paths' units: \`shows\` (white) adds to the art, else (black) cuts it out.
  struct Layer {
    let shows: Bool
    let fill: Bool
    let lineWidth: CGFloat
    let round: Bool
    let path: CGPath
  }

  /// badge.svg's viewBox side, and the art group's transform from the paths' units into it.
  static let side: CGFloat = ${n(b.side)}
  static let transform = CGAffineTransform(a: ${n(b.scale)}, b: 0, c: 0, d: ${n(b.scale)}, tx: ${n(b.tx)}, ty: ${n(b.ty)})

  private static func layer(shows: Bool, fill: Bool, lineWidth: CGFloat, round: Bool, _ build: (CGMutablePath) -> Void) -> Layer {
    let p = CGMutablePath()
    build(p)
    return Layer(shows: shows, fill: fill, lineWidth: lineWidth, round: round, path: p)
  }

  /// In badge.svg's order: each one paints over the ones before.
  static let layers: [Layer] = [
${layers.join('\n')}
  ]
}
`;
}

if (import.meta.main) {
  fs.writeFileSync(SWIFT_FILE, swiftSource(readBadge(fs.readFileSync(BADGE_SVG, 'utf8'))));
  console.log(`apps/player/icons/badge.svg → ${path.relative(path.resolve(MAC, '../..'), SWIFT_FILE)}`);
}
