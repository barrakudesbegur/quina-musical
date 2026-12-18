// «Cançons» (D623, D630): the hooks' review (/show/audition.html) and the transition playground (/show/transitions.html)
// served by the app itself, from its own build of the pages (apps/show/dist in its copy of the code) and its own data
// folder (the songs' audio, stems, analysis and hooks the media pull brought), on this Mac only (127.0.0.1). No
// checkout, no Vite, no Node outside the app, no Python: a save isn't derived here (the prep derives it after the
// agents' pull), so POST /api/derive answers `derived: false`.
// The saves go through relay/review.ts's store: the files in the data folder, the local journal, then the cloud with
// the supervisor's key (it never reaches the page: the page talks to this server only).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { AppHooksPage } from '@quina/protocol';
import { insideDir, mediaRoutes, serveFile } from '../../show/relay/media-routes.ts';
import type { Repertoire } from '../../show/relay/repertoire.ts';
import { handleReviewApi, type ReviewStore } from '../../show/relay/review.ts';

export const REVIEW_PAGES: Record<AppHooksPage, string> = { audition: '/show/audition.html', transitions: '/show/transitions.html' };
/** Its port: the relay's plus 4 (5178 for the person's app), so a verify run on another relay port gets its own too. */
export const reviewPort = (relayPort: number): number => relayPort + 4;
export const reviewUrl = (port: number, page: AppHooksPage): string => `http://localhost:${port}${REVIEW_PAGES[page]}`;

/** Whether this data folder has the repertoire's media the pages need: its analysis index and some songs' audio. */
export function hasReviewMedia(repertoire: Repertoire): boolean {
  try {
    if (!fs.existsSync(path.join(repertoire.dataDir, 'analysis', 'index.json'))) return false;
    return fs.readdirSync(repertoire.cacheDir).some((d) => /^\d+$/.test(d) && fs.existsSync(path.join(repertoire.cacheDir, d, 'mix.flac')));
  } catch {
    return false;
  }
}

export interface ReviewServer {
  readonly port: number;
  close(): Promise<void>;
}

/** Listens on 127.0.0.1:`port`; rejects when it can't (EADDRINUSE: another program holds the port). */
export async function startReviewServer(o: { port: number; distDir: string; repertoire: Repertoire; store: ReviewStore; log?: (line: string) => void }): Promise<ReviewServer> {
  const media = mediaRoutes(o.repertoire);
  const notFound = (res: http.ServerResponse) => void res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
  const server = http.createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? '/', 'http://local');
      if (url.pathname === '/' || url.pathname === '/show' || url.pathname === '/show/') return void res.writeHead(302, { location: REVIEW_PAGES.audition }).end();
      if (url.pathname === '/api/repertoire' && req.method === 'GET') {
        return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ name: o.repertoire.name }));
      }
      if (url.pathname.startsWith('/api/')) {
        if (!(await handleReviewApi(o.store, req, res, url, null))) notFound(res);
        return;
      }
      const target = media(url.pathname);
      if (target) {
        if (!(await serveFile(req, res, target))) notFound(res);
        return;
      }
      // The engine's pages are built at /show/engine/<page>; /show/<page> is the same page, as the relay serves it.
      let rel = decodeURIComponent(url.pathname).slice(1);
      if (rel.startsWith('show/') && !rel.startsWith('show/engine/') && fs.existsSync(path.join(o.distDir, 'show', 'engine', rel.slice('show/'.length)))) {
        rel = `show/engine/${rel.slice('show/'.length)}`;
      }
      const page = insideDir(o.distDir, rel, 'no-store');
      if (!page || !(await serveFile(req, res, page))) notFound(res);
    })().catch((error: unknown) => {
      o.log?.(`review server: ${req.method} ${req.url}: ${error instanceof Error ? error.message : String(error)}`);
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain' }).end('failed');
      else res.destroy();
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(o.port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
  return {
    port: o.port,
    close: () => new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    }),
  };
}
