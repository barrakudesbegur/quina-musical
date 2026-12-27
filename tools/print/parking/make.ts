// The parking signs for the day (tools/print/README.md; the user, 27 Dec): the police keep some spaces for the
// association, and these say so. In the Barrakudes theme (Londrina Solid, black, orange details), readable in black and
// white too. Unlike the rest of the venue's print they carry the date: the street and the police read them, not guests.
// - aparcament-reservat-A4.pdf: one A4 landscape sign, for each reserved space.
// - aparcament-cotxes-A5.pdf: the card for each car's dashboard, A5 landscape, two to an A4 portrait sheet with one cut.
//
//   node tools/print/parking/make.ts
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const OUT_DIR = 'temp/print-2026';

const WHO = 'Associació Juvenil Barrakudes';
const DAY = '27 de desembre';
const UNTIL = 'fins a les 23 h';

const FONTS = '/node_modules/@fontsource/londrina-solid/files/londrina-solid-latin';
const CSS = `
  @font-face { font-family: 'Londrina Solid'; font-weight: 400; src: url('${FONTS}-400-normal.woff2') format('woff2'); font-display: block; }
  @font-face { font-family: 'Londrina Solid'; font-weight: 900; src: url('${FONTS}-900-normal.woff2') format('woff2'); font-display: block; }
  * { box-sizing: border-box; margin: 0; }
  body { font-family: 'Londrina Solid', sans-serif; color: #000; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .page { position: relative; overflow: hidden; break-after: page; }
  .page:last-of-type { break-after: auto; }
  /* A sign, sized by --u (1 mm on the A4, 1/√2 mm on the A5): the title as wide as the paper allows, then who and until when. */
  .sign { width: calc(297 * var(--u)); height: calc(210 * var(--u)); padding: calc(13 * var(--u)) calc(14 * var(--u)); display: flex; flex-direction: column; justify-content: space-between; }
  .title { font-weight: 900; text-transform: uppercase; line-height: 0.9; letter-spacing: 0.01em; }
  .title span { display: block; width: max-content; white-space: nowrap; }
  .foot { display: flex; align-items: center; gap: calc(9 * var(--u)); border-top: calc(2 * var(--u)) solid #ff8200; padding-top: calc(7 * var(--u)); }
  .foot img { width: calc(42 * var(--u)); height: calc(42 * var(--u)); flex: none; }
  .who { font-weight: 900; font-size: calc(19 * var(--u)); line-height: 1.05; }
  .when { font-weight: 400; font-size: calc(17 * var(--u)); line-height: 1.15; white-space: nowrap; }
  .when b { font-weight: 900; }
  .cut { position: absolute; top: 148.5mm; width: 7mm; border-top: 0.3mm solid #d0d0d0; }
`;

/** The title at one size, its longest line as wide as the sign's inside; then nothing may overflow the sign. */
const SCRIPT = `
  await Promise.all(['400 10px "Londrina Solid"', '900 10px "Londrina Solid"'].map((f) => document.fonts.load(f, 'Aà')));
  await Promise.all([...document.images].map((i) => i.decode()));
  for (const sign of document.querySelectorAll('.sign')) {
    const inside = sign.querySelector('.foot').getBoundingClientRect().width;
    const title = sign.querySelector('.title');
    title.style.fontSize = '100px';
    const widest = Math.max(...[...title.children].map((line) => line.getBoundingClientRect().width));
    title.style.fontSize = 100 * inside / widest + 'px';
    const box = sign.getBoundingClientRect();
    if (sign.scrollHeight > sign.clientHeight + 1 || sign.scrollWidth > sign.clientWidth + 1) console.error('the sign overflows its paper');
    for (const el of sign.querySelectorAll('.who, .when')) if (el.getBoundingClientRect().right > box.right - 30) console.error(el.className + ' comes too near the edge');
  }
  window.printReady = true;
`;

function sign(title: readonly string[], unitMm: number, lead: string | null = null): string {
  return `<section class="sign" style="--u: ${unitMm.toFixed(5)}mm">
    <h1 class="title">${title.map((line) => `<span>${line}</span>`).join('')}</h1>
    <div class="foot"><img src="/packages/ui/assets/brand/barrakudes-sticker.svg" alt="">
      <div>${lead === null ? '' : `<p class="when">${lead}</p>`}<p class="who">${WHO}</p><p class="when">${DAY}, <b>${UNTIL}</b></p></div></div>
  </section>`;
}

async function print(name: string, size: string, body: string): Promise<void> {
  const html = `<!DOCTYPE html><html lang="ca"><head><meta charset="utf-8"><title>${name}</title>
<!-- Written by tools/print/parking/make.ts: don't edit, rebuild. -->
<style>@page { size: ${size}; margin: 0; }${CSS}</style></head><body>${body}<script type="module">${SCRIPT}</script></body></html>\n`;
  await writeFile(join(ROOT, OUT_DIR, `${name}.html`), html);
  const run = (cmd: string, args: string[]): void => {
    execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit' });
  };
  run(process.execPath, ['tools/print/render.ts', `${OUT_DIR}/${name}.html`, `${OUT_DIR}/${name}.pdf`]);
  run('uv', ['run', '--quiet', '--with', 'pypdfium2', '--with', 'pillow', 'python', '-I', 'tools/print/preview.py', `${OUT_DIR}/${name}.pdf`, `${OUT_DIR}/preview`, '--dpi', '60']);
}

await mkdir(join(ROOT, OUT_DIR, 'preview'), { recursive: true });
await print('aparcament-reservat-A4', 'A4 landscape', `<div class="page">${sign(['Aparcament', 'reservat'], 1)}</div>`);
const car = sign(['Vehicle', 'autoritzat'], 0.70707, 'Aparcament reservat');
await print('aparcament-cotxes-A5', 'A4 portrait', `<div class="page">${car}${car}<i class="cut" style="left:0"></i><i class="cut" style="right:0"></i></div>`);
