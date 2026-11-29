// The engine's core (engine/src/runtime/, D348) runs in Node as well as on the Chrome page, so neither it nor any module
// it loads may touch a browser-only global: window, document, localStorage, sessionStorage, location, matchMedia,
// history, requestAnimationFrame, cancelAnimationFrame. Not even `typeof window`: node-web-audio-api's polyfill sets
// `window = {}`, so such a test would lie. What the core needs from its place comes from the host (runtime/host.ts).
// The check follows every import that loads a module (`import type` loads none) from runtime/ and asks the TypeScript
// checker which identifiers resolve to those globals.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const SHOW = path.join(import.meta.dirname, '..');
const ENGINE = path.join(SHOW, 'engine/src');
const RUNTIME = path.join(ENGINE, 'runtime');
const PROTOCOL = path.join(SHOW, '../../packages/protocol/index.ts');
const BROWSER_ONLY = new Set(['window', 'document', 'localStorage', 'sessionStorage', 'location', 'matchMedia', 'history', 'requestAnimationFrame', 'cancelAnimationFrame']);

/** The modules a file loads: its value imports and re-exports (relative, or @quina/protocol), resolved to files. */
function loads(file: string): string[] {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const specifiers: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly && ts.isStringLiteral(node.moduleSpecifier)) specifiers.push(node.moduleSpecifier.text);
    else if (ts.isExportDeclaration(node) && !node.isTypeOnly && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) specifiers.push(node.moduleSpecifier.text);
    else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) specifiers.push(node.arguments[0].text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return specifiers.flatMap((s) => {
    if (s === '@quina/protocol') return [PROTOCOL];
    if (!s.startsWith('.')) return []; // a package (node: built-ins, the Rubber Band WASM): not ours to read
    const resolved = path.resolve(path.dirname(file), s.replace(/\?.*$/, ''));
    return resolved.endsWith('.ts') ? [resolved] : [];
  });
}

/** Every file the given roots load, transitively. */
function reachable(roots: readonly string[]): string[] {
  const seen = new Set<string>();
  const todo = [...roots];
  while (todo.length) {
    const file = todo.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    todo.push(...loads(file));
  }
  return [...seen].sort();
}

/** Each use of a browser-only global in `files`, as `file:line name`. */
function browserGlobals(files: readonly string[]): string[] {
  const config = ts.getParsedCommandLineOfConfigFile(path.join(SHOW, 'tsconfig.json'), {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} });
  assert.ok(config, 'apps/show/tsconfig.json');
  const program = ts.createProgram({ rootNames: files, options: config.options });
  const checker = program.getTypeChecker();
  const found: string[] = [];
  for (const file of files) {
    const source = program.getSourceFile(file);
    assert.ok(source, file);
    const visit = (node: ts.Node): void => {
      if (ts.isIdentifier(node) && BROWSER_ONLY.has(node.text)) {
        const symbol = checker.getSymbolAtLocation(node);
        if (symbol?.declarations?.some((d) => program.isSourceFileDefaultLibrary(d.getSourceFile()))) {
          const { line } = source.getLineAndCharacterOfPosition(node.getStart());
          found.push(`${path.relative(SHOW, file)}:${line + 1} ${node.text}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return found;
}

const runtimeFiles = fs.readdirSync(RUNTIME).filter((f) => f.endsWith('.ts')).map((f) => path.join(RUNTIME, f));
const core = reachable(runtimeFiles);

test('the core loads the engine, never the page: no DOM drum, no page host, no AudioClock of its own', () => {
  const rel = core.map((f) => path.relative(ENGINE, f));
  for (const needed of ['runtime/engine.ts', 'show/show.ts', 'audio/graph.ts', 'net/bus.ts', '../../../../packages/rules/drum-motion.ts']) assert.ok(rel.includes(needed), needed);
  for (const page of ['hosts/browser.ts', '../../../stage/render/drum.ts', '../../../stage/render/drum-cards.ts', 'clock.ts', 'dom.ts', 'net/websocket.ts', 'demo-recorder.ts']) assert.ok(!rel.includes(page), `${page} is the page's`);
});

test('nothing the core loads touches a browser-only global (not even typeof window)', () => {
  assert.deepEqual(browserGlobals(core), []);
});

test('the check sees them: the page host uses several', () => {
  const page = browserGlobals([path.join(ENGINE, 'hosts/browser.ts')]).map((hit) => hit.split(' ')[1]);
  for (const name of ['localStorage', 'location', 'matchMedia', 'history', 'requestAnimationFrame', 'window', 'document']) assert.ok(page.includes(name), name);
});
