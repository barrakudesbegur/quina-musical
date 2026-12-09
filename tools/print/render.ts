// Prints an HTML page to a PDF, for the venue's printed material (tools/print/README.md). The page sets its own paper
// with CSS `@page { size: … }` and says when it's ready with `window.printReady = true` (after building itself and
// loading its images); fonts are awaited too. The repo root is served on a local port, so a page can use the repo's
// files and `temp/`'s (the logos) by their paths from the root. Uses the system Chrome through the repo's Playwright.
//
//   node tools/print/render.ts <page.html, from the repo root> <out.pdf> [--query 'a=1&b=2']
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff2': 'font/woff2',
};

const { positionals, values } = parseArgs({ allowPositionals: true, options: { query: { type: 'string' } } });
const [pagePath, outPath] = positionals;
if (pagePath === undefined || outPath === undefined) {
  throw new Error('usage: node tools/print/render.ts <page.html> <out.pdf> [--query a=1]');
}

const root = resolve(import.meta.dirname, '..', '..');
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://local').pathname));
  if (path === '/favicon.ico') {
    res.writeHead(204).end();
    return;
  }
  const file = join(root, path);
  if (!file.startsWith(root + sep)) {
    res.writeHead(403).end();
    return;
  }
  readFile(file).then(
    (body) => res.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream' }).end(body),
    () => res.writeHead(404).end('not found'),
  );
});
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
const address = server.address();
if (address === null || typeof address === 'string') throw new Error('no port');

const browser = await chromium.launch({ channel: 'chrome' });
const problems: string[] = [];
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console: ${m.text()}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400) problems.push(`${String(r.status())}: ${r.url()}`);
  });
  const query = values.query === undefined ? '' : `?${values.query}`;
  await page.goto(`http://127.0.0.1:${String(address.port)}/${pagePath}${query}`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => (window as unknown as { printReady?: boolean }).printReady === true, null, { timeout: 60_000 });
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  if (problems.length > 0) throw new Error(`the page had problems:\n${problems.join('\n')}`);
  await mkdir(dirname(resolve(outPath)), { recursive: true });
  await page.pdf({ path: resolve(outPath), preferCSSPageSize: true, printBackground: true });
  process.stdout.write(`${outPath}\n`);
} finally {
  await browser.close();
  server.close();
}
