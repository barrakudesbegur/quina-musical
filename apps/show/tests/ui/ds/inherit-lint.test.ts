// No registered property that isn't inherited (`@property … inherits: false`) is passed down by `inherit`: Safari
// doesn't pass a change of one on, only the value it had at first. It left the phone's drum between two covers
// (`--drum-n`, 17 Dec) and full size over the Historial | Cartrons switch (`--reel-collapse`, 24 Dec). Let the property
// inherit and give the elements it must not reach a value of their own, or set it on each element that draws with it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const REPO = path.resolve(import.meta.dirname, '../../../../..');

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === 'node_modules' || entry.name === 'dist') return [];
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return files(full);
    return /\.(css|svelte)$/.test(entry.name) ? [full] : [];
  });
}

/** The properties `source` registers as not inherited, and those it sets to `inherit`. */
export function inheritance(source: string): { kept: string[]; passed: string[] } {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, '');
  return {
    kept: [...css.matchAll(/@property\s+(--[\w-]+)\s*\{([^}]*)\}/g)].filter((m) => /inherits:\s*false/.test(m[2]!)).map((m) => m[1]!),
    passed: [...css.matchAll(/(?:^|[\s;{])(--[\w-]+)\s*:\s*inherit\b/g)].map((m) => m[1]!),
  };
}

test('the lint reads what is registered and what is passed down', () => {
  const css = '@property --a {\n  syntax: "<number>";\n  inherits: false;\n}\n@property --b { inherits: true; }\n/* --c: inherit; */\n.x { --a: inherit; color: inherit; --d: var(--a) }';
  assert.deepEqual(inheritance(css), { kept: ['--a'], passed: ['--a'] });
});

test('no property registered as not inherited is passed down by `inherit` (Safari keeps its first value)', () => {
  const read = ['apps', 'packages'].flatMap((root) => files(path.join(REPO, root))).map((file) => ({ file, ...inheritance(readFileSync(file, 'utf8')) }));
  const kept = new Set(read.flatMap((r) => r.kept));
  assert.ok(kept.has('--drum-n'), 'the registered properties were read');
  const found = read.flatMap((r) => r.passed.filter((name) => kept.has(name)).map((name) => `${path.relative(REPO, r.file)}: ${name}`));
  assert.deepEqual(found, []);
});
