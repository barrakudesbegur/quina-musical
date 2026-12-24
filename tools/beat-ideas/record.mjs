// PROTOTYPE TOOL: records one clip of a page, frame by frame on its own clock (clock.js), and muxes its sound.
// node tools/beat-ideas/record.mjs <job.json> ; job: { url, params, width, height, scale, fps, ms, pre, out, probe }
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const here = import.meta.dirname;
const EPOCH = Date.UTC(2026, 11, 27, 21, 0, 0);

export async function record(browser, job) {
  // A page that stops answering must not hold the machine's queue.
  let beat = Date.now();
  const watch = setInterval(() => { if (Date.now() - beat > 60_000) { console.error(`stuck: ${job.out}`); process.exit(3); } }, 5000);
  try { return await recordFrames(browser, job, () => (beat = Date.now())); } finally { clearInterval(watch); }
}

async function recordFrames(browser, job, alive) {
  const { width, height, scale = 1, fps = 60, ms, pre = 8000, out } = job;
  mkdirSync(dirname(out), { recursive: true });
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, ...(job.phone ? { isMobile: true, hasTouch: true } : {}) });
  await context.addInitScript({ path: join(here, 'clock.js') });
  // The sponsors' logos: a local copy of the uploads ($QUINA_MEDIA), as a demo has no cloud.
  const media = process.env.QUINA_MEDIA;
  if (media) await context.route('**/media/*.*', (route) => {
    const file = join(media, decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop()));
    return existsSync(file) ? route.fulfill({ path: file }) : route.continue();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const url = new URL(job.url);
  for (const [k, v] of Object.entries({ t0: EPOCH + pre, ...job.params })) url.searchParams.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  await page.goto(url.href);
  // The page settles on slow steps of its clock while the real network, fonts and covers come in.
  const steps = 80;
  for (let i = 1; i <= steps; i++) {
    await page.evaluate((t) => window.quinaClock.tick(t), (pre * 0.8 * i) / steps);
    await new Promise((r) => setTimeout(r, i < 30 ? 60 : 15));
    alive();
    if (job.setup && i === 45) await page.evaluate(job.setup);
  }
  // The page's own timers are the recorder's, so a fixed wait here (Vite's socket never lets the network go idle).
  await new Promise((r) => setTimeout(r, 1500));
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter((i) => i.complete && i.naturalWidth).map((i) => i.decode().catch(() => {})));
  });
  const fonts = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family));
  const cdp = await context.newCDPSession(page);
  for (let t = pre * 0.8; t < pre + (job.from ?? 0) - 0.5; t += 1000 / fps) await page.evaluate((x) => window.quinaClock.tick(x), t);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-threads', '3', '-crf', String(job.crf ?? 15), '-pix_fmt', 'yuv420p', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const probe = [];
  const count = Math.round((ms * fps) / 1000);
  for (let i = 0; i < count; i++) {
    const t = pre + (job.from ?? 0) + (i * 1000) / fps;
    const seen = await page.evaluate(async ([x, js]) => { await window.quinaClock.tick(x); return js ? eval(js) : { ...window.quinaProbe }; }, [t, job.probe ?? '']);
    alive();
    probe.push([+(t - pre).toFixed(2), seen]);
    const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 95, optimizeForSpeed: true });
    if (!ff.stdin.write(Buffer.from(shot.data, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end();
  await new Promise((r, no) => ff.on('close', (c) => (c ? no(new Error(`ffmpeg ${c}`)) : r())));
  writeFileSync(out.replace(/\.mp4$/, '.probe.json'), JSON.stringify(probe));
  await context.close();
  return { out, frames: count, fonts: [...new Set(fonts)], errors: [...new Set(errors)].slice(0, 5) };
}

export const launch = () => chromium.launch({ channel: 'chrome', args: ['--mute-audio', '--force-color-profile=srgb', '--hide-scrollbars'] });

if (process.argv[2]?.endsWith('.json')) {
  const browser = await launch();
  for (const job of [JSON.parse(readFileSync(process.argv[2], 'utf8'))].flat()) console.log(await record(browser, job));
  await browser.close();
}
