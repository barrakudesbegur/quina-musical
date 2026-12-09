// Vendors comandes's contract into quina (D401): the part of packages/contract/openapi.json that quina uses (the
// operations marked `x-comandes-quina`, the webhooks, and every component they reference), from a pushed commit of
// comandes, into packages/comandes/contract/. packages/comandes/schemas.ts mirrors it by hand, and its
// contract.test.ts fails when they part, so a re-sync shows what to change.
//
//   node tools/comandes-sync/main.ts                    re-extract the pinned commit (source.json)
//   node tools/comandes-sync/main.ts --commit <sha>     move the pin to <sha> (it must be on comandes's origin/main)
//   node tools/comandes-sync/main.ts --check            exit 1 if the vendored files differ from the pinned commit's
//   --comandes <dir>                                    comandes's checkout (default: ../comandes beside quina's main checkout)
//
// It reads pushed commits only (`git show <sha>:<path>`), never comandes's working tree. Fetch comandes first.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { extractQuinaSubset, isRecord } from './subset.ts';

const repo = path.resolve(import.meta.dirname, '../..');
const outDir = path.join(repo, 'packages/comandes/contract');
const SOURCE_PATH = 'packages/contract/openapi.json';

interface Source {
  readonly repository: string;
  readonly commit: string;
  readonly path: string;
  /** SHA-256 of the whole openapi.json at that commit. */
  readonly sha256: string;
}

function readSource(): Source | null {
  const file = path.join(outDir, 'source.json');
  if (!fs.existsSync(file)) return null;
  const value: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!isRecord(value)) throw new Error(`${file} is not an object`);
  const { repository, commit, path: sourcePath, sha256 } = value;
  if (typeof repository !== 'string' || typeof commit !== 'string' || typeof sourcePath !== 'string' || typeof sha256 !== 'string') {
    throw new Error(`${file} is missing repository, commit, path or sha256`);
  }
  return { repository, commit, path: sourcePath, sha256 };
}

/** Room for comandes's whole openapi.json (past 1 MB, execFileSync's default buffer, since comandes 7c2b3d5, 9 Dec). */
const GIT_MAX_BUFFER = 64 * 1024 * 1024;
const git = (dir: string, ...args: string[]): string => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', maxBuffer: GIT_MAX_BUFFER });

/** comandes next to quina's main checkout (found through git, so it works from a worktree too). */
function defaultComandesDir(): string {
  const common = git(repo, 'rev-parse', '--path-format=absolute', '--git-common-dir').trim();
  return path.resolve(path.dirname(common), '../comandes');
}

function main(): void {
  const { values } = parseArgs({
    options: {
      commit: { type: 'string' },
      comandes: { type: 'string', default: defaultComandesDir() },
      check: { type: 'boolean', default: false },
    },
  });
  const comandes = values.comandes;
  const pinned = readSource();
  const wanted = values.commit ?? pinned?.commit;
  if (wanted === undefined) throw new Error('No pin yet: pass --commit <sha>');
  const commit = git(comandes, 'rev-parse', '--verify', `${wanted}^{commit}`).trim();
  try {
    git(comandes, 'merge-base', '--is-ancestor', commit, 'origin/main');
  } catch {
    throw new Error(`${commit} is not on comandes's origin/main (fetch it, and pin pushed commits only)`);
  }

  const text = git(comandes, 'show', `${commit}:${SOURCE_PATH}`);
  const document: unknown = JSON.parse(text);
  if (!isRecord(document)) throw new Error(`${SOURCE_PATH} is not an object`);
  const subset = extractQuinaSubset(document);
  const source: Source = {
    repository: 'github.com/barrakudesbegur/comandes',
    commit,
    path: SOURCE_PATH,
    sha256: createHash('sha256').update(text).digest('hex'),
  };
  const files: Record<string, string> = {
    'openapi.quina.json': `${JSON.stringify(subset, null, 2)}\n`,
    'source.json': `${JSON.stringify(source, null, 2)}\n`,
  };

  if (values.check) {
    const stale = Object.entries(files).filter(
      ([name, content]) => !fs.existsSync(path.join(outDir, name)) || fs.readFileSync(path.join(outDir, name), 'utf8') !== content,
    );
    if (stale.length > 0) {
      console.error(`packages/comandes/contract differs from ${commit}: ${stale.map(([name]) => name).join(', ')}`);
      process.exitCode = 1;
      return;
    }
    console.log(`packages/comandes/contract matches comandes ${commit.slice(0, 7)}`);
    return;
  }
  fs.mkdirSync(outDir, { recursive: true });
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(outDir, name), content);
  const operations = Object.values(subset.paths).reduce((count, item) => count + Object.keys(item).length, 0);
  console.log(
    `Vendored comandes ${commit.slice(0, 7)}: ${String(operations)} operations, ` +
      `${String(Object.keys(subset.components.schemas).length)} schemas, ${String(Object.keys(subset.webhooks).length)} webhooks. ` +
      'Now run node --test packages/comandes/contract.test.ts.',
  );
}

main();
