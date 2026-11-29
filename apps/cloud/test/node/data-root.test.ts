// The data root (QUINA_ROOT, D379) on the laptop side: the media sync's folders and `pull --into` follow it, and the
// preflight finds the Hold music's audio under it (the Hold index names each file relative to the data root).
// repertoire.ts reads the variables when it loads, so each case runs in a child process with its own environment.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { tempDir } from '../support/temp.ts';

const LAPTOP = path.resolve(import.meta.dirname, '../../laptop');
const REPO = path.resolve(import.meta.dirname, '../../../..');
const url = (file: string) => JSON.stringify(pathToFileURL(file).href);

/** Runs `body` (an async module body that sets `result`) with `env`, the caller's QUINA_* variables cleared. */
function inChild(env: Record<string, string>, body: string): unknown {
  const code = `let result; ${body}; console.log(JSON.stringify(result));`;
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^QUINA_(ROOT|OUT_DIR|LINK_DIR|REPERTOIRE)$/.test(k)));
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...clean, ...env }, encoding: 'utf8' }));
}

const inside = (dir: string, file: string) => !path.relative(dir, file).startsWith('..') && !path.isAbsolute(path.relative(dir, file));

test("with QUINA_ROOT the media sync's folders are the data root's, and pull --into places them relative to it", () => {
  const root = fs.realpathSync(tempDir('quina-root-sync-'));
  const r = inChild({ QUINA_ROOT: root }, `
    const { loadRepertoire } = await import(${url(path.join(REPO, 'apps/show/relay/repertoire.ts'))});
    const { repertoireRoots, rootsUnder } = await import(${url(path.join(LAPTOP, 'repertoire-roots.ts'))});
    const roots = repertoireRoots(loadRepertoire('2026'));
    result = { roots: roots.map((x) => [x.root, x.dir]), under: rootsUnder(roots, '/tmp/empty').map((x) => [x.root, x.dir]) };`) as { roots: [string, string][]; under: [string, string][] };
  assert.ok(r.roots.length >= 13);
  for (const [name, dir] of r.roots) assert.ok(inside(path.join(root, 'data'), dir), `${name}: ${dir}`);
  for (const [i, [name, dir]] of r.under.entries()) assert.equal(dir, path.join('/tmp/empty', path.relative(root, r.roots[i]![1])), name);
  assert.deepEqual(r.under.find(([name]) => name === 'hold-cache'), ['hold-cache', '/tmp/empty/data/cache/hold']);
});

test('the preflight looks for the Hold music under the data root', () => {
  const root = fs.realpathSync(tempDir('quina-root-hold-'));
  const name = 'r1-data-root-probe';
  fs.mkdirSync(path.join(root, 'data/out/hold'), { recursive: true });
  fs.writeFileSync(path.join(root, 'data/out/hold/index.json'), JSON.stringify({ files: [{ name, pcm: `data/cache/hold/${name}.flac` }] }));
  fs.mkdirSync(path.join(root, 'data/cache/hold'), { recursive: true });
  fs.writeFileSync(path.join(root, 'data/cache/hold', `${name}.flac`), 'x');
  const hold = (env: Record<string, string>) => inChild(env, `
    const { runPreflight } = await import(${url(path.join(LAPTOP, 'preflight/gather.ts'))});
    const checks = await runPreflight({ relay: 'http://127.0.0.1:9', cloud: null, headers: {}, dataDir: ${JSON.stringify(tempDir('quina-root-link-'))}, fast: true, only: ['Repertoire'] });
    result = checks.find((c) => c.name === 'Hold music');`) as { status: string; detail: string };
  assert.equal(hold({ QUINA_ROOT: root }).status, 'pass', 'its audio is under the data root');
  // The same index read through QUINA_OUT_DIR, with the repo as the data root: the audio isn't in the repo.
  const repo = hold({ QUINA_OUT_DIR: path.join(root, 'data/out') });
  assert.equal(repo.status, 'fail');
  assert.match(repo.detail, new RegExp(name));
});
