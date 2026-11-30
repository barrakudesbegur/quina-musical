// `npm run lint`: the ordering batch's strict lint and types (D401), over eslint.config.js's ORDERING_PATHS only.
// 1. ESLint (typescript-eslint strictTypeChecked + stylisticTypeChecked, eslint-plugin-svelte), no warnings allowed.
// 2. The strict TypeScript of each ordering folder's tsconfig.json (which extends tsconfig.ordering.json): tsc for
//    TypeScript folders, svelte-check for folders with Svelte files. A folder's code imports code that isn't the
//    batch's (packages/ui, packages/protocol, the cloud's own modules), and strict flags apply to every file of a
//    program, so only errors located in the batch's files count: what the batch writes is held to the strict bar,
//    and the code it uses keeps its owners' rules.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ESLint } from 'eslint';
import ts from 'typescript';
import { ORDERING_PATHS } from '../../eslint.config.js';

const repo = path.resolve(import.meta.dirname, '../..');
const existing = ORDERING_PATHS.filter((entry) => fs.existsSync(path.join(repo, entry)));
const folders = existing.filter((entry) => fs.statSync(path.join(repo, entry)).isDirectory());

/** Whether a file (absolute) is one of the batch's. */
function inBatch(file: string): boolean {
  const relative = path.relative(repo, path.resolve(file));
  return existing.some((entry) => relative === entry || relative.startsWith(`${entry}${path.sep}`));
}

function filesUnder(folder: string, extension: RegExp): string[] {
  return fs
    .readdirSync(path.join(repo, folder), { recursive: true, encoding: 'utf8' })
    .filter((file) => extension.test(file) && !file.split(path.sep).includes('node_modules'));
}

async function lint(): Promise<number> {
  const eslint = new ESLint({ cwd: repo, errorOnUnmatchedPattern: false });
  const results = await eslint.lintFiles(existing);
  const formatter = await eslint.loadFormatter('stylish');
  const text = await formatter.format(results);
  if (text !== '') console.log(text);
  return results.reduce((count, result) => count + result.errorCount + result.warningCount, 0);
}

function tscErrors(config: string): number {
  const parsed = ts.getParsedCommandLineOfConfigFile(config, undefined, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
      console.error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
    },
  });
  if (parsed === undefined) return 1;
  const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options, projectReferences: parsed.projectReferences ?? [] });
  const diagnostics = [...parsed.errors, ...ts.getPreEmitDiagnostics(program)].filter(
    (diagnostic) => diagnostic.file === undefined || inBatch(diagnostic.file.fileName),
  );
  if (diagnostics.length > 0) {
    console.log(
      ts.formatDiagnosticsWithColorAndContext(diagnostics, {
        getCanonicalFileName: (file) => file,
        getCurrentDirectory: () => repo,
        getNewLine: () => '\n',
      }),
    );
  }
  return diagnostics.length;
}

interface SvelteCheckDiagnostic {
  readonly type: string;
  readonly filename: string;
  readonly start?: { readonly line: number; readonly character: number };
  readonly message: string;
}

function isDiagnostic(value: unknown): value is SvelteCheckDiagnostic {
  return typeof value === 'object' && value !== null && 'type' in value && 'filename' in value && 'message' in value;
}

function svelteCheckErrors(folder: string): number {
  const workspace = path.join(repo, folder);
  const run = spawnSync(
    path.join(repo, 'node_modules/.bin/svelte-check'),
    ['--workspace', workspace, '--tsconfig', path.join(workspace, 'tsconfig.json'), '--output', 'machine-verbose', '--threshold', 'warning'],
    { cwd: repo, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  let count = 0;
  for (const line of run.stdout.split('\n')) {
    const json = line.slice(line.indexOf(' ') + 1);
    if (!json.startsWith('{')) continue;
    const parsed: unknown = JSON.parse(json);
    if (!isDiagnostic(parsed) || (parsed.type !== 'ERROR' && parsed.type !== 'WARNING')) continue;
    const file = path.resolve(workspace, parsed.filename);
    if (!inBatch(file)) continue;
    count += 1;
    const where = parsed.start === undefined ? '' : `:${String(parsed.start.line + 1)}:${String(parsed.start.character + 1)}`;
    console.log(`${path.relative(repo, file)}${where} ${parsed.type.toLowerCase()} ${parsed.message}`);
  }
  if (run.status !== 0 && count === 0 && run.stderr.trim() !== '') console.error(run.stderr);
  return count;
}

/** The cloud's Workers types are generated (`wrangler types`), not committed. */
function ensureWorkerTypes(): void {
  if (fs.existsSync(path.join(repo, 'apps/cloud/worker-configuration.d.ts'))) return;
  execFileSync(path.join(repo, 'node_modules/.bin/wrangler'), ['types'], { cwd: path.join(repo, 'apps/cloud'), stdio: 'ignore' });
}

async function main(): Promise<void> {
  // Before ESLint too: its typed rules read the same types.
  if (folders.some((folder) => folder.startsWith('apps/cloud/') && filesUnder(folder, /\.ts$/u).length > 0)) ensureWorkerTypes();
  let problems = await lint();
  for (const folder of folders) {
    const config = path.join(repo, folder, 'tsconfig.json');
    if (!fs.existsSync(config)) {
      console.log(`${folder}: needs a tsconfig.json that extends tsconfig.ordering.json`);
      problems += 1;
      continue;
    }
    const svelte = filesUnder(folder, /\.svelte$/u).length > 0;
    if (!svelte && filesUnder(folder, /\.ts$/u).length === 0) continue;
    problems += svelte ? svelteCheckErrors(folder) : tscErrors(config);
  }
  if (problems > 0) {
    console.log(`lint: ${String(problems)} problem${problems === 1 ? '' : 's'}`);
    process.exitCode = 1;
  } else {
    console.log(`lint: ${String(existing.length)} paths clean (ESLint, and strict types in ${String(folders.length)} folders)`);
  }
}

await main();
