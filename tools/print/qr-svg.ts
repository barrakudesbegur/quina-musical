// The printed QR, shared by the table cards (qr/make.ts) and the bar's price poster (prices/make.ts): error correction H,
// drawn as vector modules (one SVG path of rectangles, a run of dark modules per row), the player app's icon on a white
// pad in the centre, a 4-module quiet zone. The page serves the repo root, so the icon is apps/player/icons/app.svg.
import QRCode from 'qrcode';

/** The white pad in the centre, in modules (odd, so it centres on a module), and the icon on it. */
const PAD_MODULES = 9;
const ICON_MODULES = 7.4;
export const QUIET_MODULES = 4;

export interface PrintedQr {
  /** The <svg>, sized in mm (the quiet zone included). */
  svg: string;
  version: number;
  /** Modules per side, without the quiet zone. */
  size: number;
  /** The symbol's side, mm, without and with the quiet zone. */
  symbolMm: number;
  totalMm: number;
}

const escapeAttr = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${String(c.charCodeAt(0))};`);

/**
 * `text` is what the QR encodes; `version` fixes its version (else the smallest that holds it at H); `moduleMm` is a
 * module's printed size; `id` must be unique on the page (it names the icon's clip path).
 */
export function qrSvg(opts: { text: string; moduleMm: number; id: string; version?: number; className?: string }): PrintedQr {
  const qr = QRCode.create(opts.text, { errorCorrectionLevel: 'H', ...(opts.version === undefined ? {} : { version: opts.version }) });
  const size = qr.modules.size;
  const padFrom = (size - PAD_MODULES) / 2;
  const padTo = padFrom + PAD_MODULES;
  const underPad = (r: number, c: number): boolean => r >= padFrom && r < padTo && c >= padFrom && c < padTo;
  const runs: string[] = [];
  for (let r = 0; r < size; r += 1) {
    let c = 0;
    while (c < size) {
      if (!qr.modules.get(r, c) || underPad(r, c)) {
        c += 1;
        continue;
      }
      const start = c;
      while (c < size && qr.modules.get(r, c) && !underPad(r, c)) c += 1;
      runs.push(`M${String(start)} ${String(r)}h${String(c - start)}v1h-${String(c - start)}z`);
    }
  }
  const total = size + 2 * QUIET_MODULES;
  const iconAt = (size - ICON_MODULES) / 2;
  const clip = `qr-icon-${opts.id}`;
  const side = `${String(total * opts.moduleMm)}mm`;
  const svg = `<svg class="${opts.className ?? 'qr'}" viewBox="${String(-QUIET_MODULES)} ${String(-QUIET_MODULES)} ${String(total)} ${String(total)}" style="width:${side};height:${side}" shape-rendering="crispEdges" role="img" aria-label="${escapeAttr(opts.text)}">
      <path fill="#000" d="${runs.join('')}"/>
      <rect x="${String(padFrom)}" y="${String(padFrom)}" width="${String(PAD_MODULES)}" height="${String(PAD_MODULES)}" fill="#fff"/>
      <clipPath id="${clip}"><rect x="${String(iconAt)}" y="${String(iconAt)}" width="${String(ICON_MODULES)}" height="${String(ICON_MODULES)}" rx="1.7"/></clipPath>
      <image href="/apps/player/icons/app.svg" x="${String(iconAt)}" y="${String(iconAt)}" width="${String(ICON_MODULES)}" height="${String(ICON_MODULES)}" clip-path="url(#${clip})" shape-rendering="auto"/>
    </svg>`;
  return { svg, version: qr.version, size, symbolMm: size * opts.moduleMm, totalMm: total * opts.moduleMm };
}
