// The printed QR, shared by the table cards (qr/make.ts) and the bar's price poster (prices/make.ts): error correction Q
// (a quarter of it can be dirty or worn and it still reads: the cards are laminated and lie on the tables all night),
// drawn as vector modules (one SVG path of rectangles, a run of dark modules per row), nothing in the middle (the user,
// 9 Dec: "remove the image inside the qr"), a 4-module quiet zone, which is the page's white.
import QRCode from 'qrcode';

export const QUIET_MODULES = 4;
export const ERROR_CORRECTION = 'Q';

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

/** `text` is what the QR encodes; `version` fixes its version (else the smallest that holds it at Q); `moduleMm` is a
 * module's printed size. */
export function qrSvg(opts: { text: string; moduleMm: number; version?: number; className?: string }): PrintedQr {
  const qr = QRCode.create(opts.text, { errorCorrectionLevel: ERROR_CORRECTION, ...(opts.version === undefined ? {} : { version: opts.version }) });
  const size = qr.modules.size;
  const runs: string[] = [];
  for (let r = 0; r < size; r += 1) {
    let c = 0;
    while (c < size) {
      if (!qr.modules.get(r, c)) {
        c += 1;
        continue;
      }
      const start = c;
      while (c < size && qr.modules.get(r, c)) c += 1;
      runs.push(`M${String(start)} ${String(r)}h${String(c - start)}v1h-${String(c - start)}z`);
    }
  }
  const total = size + 2 * QUIET_MODULES;
  const side = `${String(total * opts.moduleMm)}mm`;
  const svg = `<svg class="${opts.className ?? 'qr'}" viewBox="${String(-QUIET_MODULES)} ${String(-QUIET_MODULES)} ${String(total)} ${String(total)}" style="width:${side};height:${side}" shape-rendering="crispEdges" role="img" aria-label="${escapeAttr(opts.text)}">
      <path fill="#000" d="${runs.join('')}"/>
    </svg>`;
  return { svg, version: qr.version, size, symbolMm: size * opts.moduleMm, totalMm: total * opts.moduleMm };
}
