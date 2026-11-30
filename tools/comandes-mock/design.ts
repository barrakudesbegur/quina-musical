// Where comandes's design folder is: beside quina's main checkout (found through git, so it works from a worktree).
import { execFileSync } from 'node:child_process';
import path from 'node:path';

export function defaultDesignDir(): string {
  const repo = path.resolve(import.meta.dirname, '../..');
  const common = execFileSync('git', ['-C', repo, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim();
  return path.resolve(path.dirname(common), '../comandes/design');
}
