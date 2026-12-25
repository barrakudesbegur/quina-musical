// The console's service worker under the laptop's https name (D684; secure.ts serves it there only). It keeps nothing of
// the app and touches nothing but the page's own load: if the console is opened or reloaded while its name can't be
// found (the phone lost its data) or the laptop doesn't answer, the browser would show its own error page, with no way
// on. This shows one with the http address, which needs no DNS, the pairing token and this tablet's settings kept.
import { SECURE_CHECK_PATH } from '@quina/protocol';

export const SECURE_WORKER_PATH = '/console/secure-worker.js';

/** How long the console may take to start answering before the way out shows. */
const WAIT_MS = 6000;

// The page works alone: nothing it needs can come from the laptop.
const PAGE = `<!doctype html>
<html lang="ca">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Consola · Quina Musical</title>
<style>
  :root { color-scheme: light dark }
  body { margin: 0; min-height: 100dvh; display: grid; place-content: center; justify-items: center; gap: 20px; padding: 24px;
    box-sizing: border-box; text-align: center; font: 700 20px/1.35 system-ui, sans-serif; background: #fff3dc; color: #1b1430 }
  h1 { margin: 0; font-size: 30px; line-height: 1.15; text-wrap: balance }
  p { margin: 0; max-width: 32em; text-wrap: pretty }
  a { padding: 18px 28px; border: 3px solid #1b1430; border-radius: 18px; background: #ffc83d; color: #1b1430; font-size: 24px;
    font-weight: 900; text-decoration: none; box-shadow: 0 5px #1b1430 }
  a:active { translate: 0 4px; box-shadow: 0 1px #1b1430 }
  small { font-size: 16px; font-weight: 500 }
  @media (prefers-color-scheme: dark) { body { background: #1b1430; color: #fff3dc } }
</style>
<h1>No trobem el portàtil</h1>
<p>El show pot continuar igualment: potser només ha caigut internet. Obre la consola per l'altra adreça.</p>
<a id="plain">Obre la consola</a>
<small>Si aquesta adreça torna a respondre, la consola s'obre sola.</small>
<script>
  const kept = {};
  for (const key of Object.keys(localStorage)) if (key.startsWith('quina.console.')) kept[key] = localStorage.getItem(key);
  const to = new URL('http://' + location.hostname.split('.')[0].replaceAll('-', '.') + ':' + (location.port - 1) + '/console/');
  const token = localStorage.getItem('quina.relay.token.v1');
  if (token) to.searchParams.set('t', token);
  to.hash = 'device=' + encodeURIComponent(JSON.stringify(kept));
  document.getElementById('plain').href = to;
  setInterval(() => fetch(${JSON.stringify(SECURE_CHECK_PATH)}, { cache: 'no-store' }).then((r) => r.ok && location.reload(), () => {}), 3000);
</script>
</html>
`;

export const SECURE_WORKER = `// Quina Musical: apps/show/relay/secure-worker.ts
const PAGE = ${JSON.stringify(PAGE)};
addEventListener('install', () => skipWaiting());
addEventListener('activate', (event) => event.waitUntil(clients.claim()));
addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  const late = new Promise((resolve, reject) => setTimeout(reject, ${WAIT_MS}));
  event.respondWith(Promise.race([fetch(event.request), late]).catch(() => new Response(PAGE, { headers: { 'content-type': 'text/html; charset=utf-8' } })));
});
`;
