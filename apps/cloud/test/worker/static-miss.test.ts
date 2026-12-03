// A request no static file matches, in workerd: the Worker answers it (wrangler.jsonc `not_found_handling: "none"`;
// test/node/static.e2e.test.ts checks the same through `wrangler dev`'s real asset routing). A page gets the player's
// index.html from the ASSETS binding; a missing build file 404, never HTML and never cached (the 3 Dec blank player).
import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { BASE } from './clients.ts';

describe('no static file', () => {
  it("a card link gets the player's page", async () => {
    const response = await SELF.fetch(`${BASE}/26/123`, { headers: { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' } });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toMatch(/^text\/html/);
    expect(await response.text()).toContain('/assets/player-Fixture1.js');
  });

  it('a hashed build file another deploy had is 404, not the page', async () => {
    const response = await SELF.fetch(`${BASE}/assets/player-B-FZgBzW.js`, { headers: { 'sec-fetch-dest': 'script' } });
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).not.toMatch(/html/);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).not.toContain('<html');
  });

  it('a missing cards file or cover is 404, even as a navigation', async () => {
    for (const path of ['/cards/cards.json', '/covers/17.jxl']) {
      const response = await SELF.fetch(`${BASE}${path}`, { headers: { 'sec-fetch-mode': 'navigate' } });
      expect(response.status, path).toBe(404);
      await response.arrayBuffer();
    }
  });
});
