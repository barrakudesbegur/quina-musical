import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const script = path.join(import.meta.dirname, 'release.sh');

test('one Codex rollout across worktrees, from main push through deploy and handoff', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-release-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cwd = path.join(root, 'first');
  const second = path.join(root, 'second');
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...args: string[]) => execFileSync('git', args, { cwd, env, stdio: 'pipe' });
  fs.mkdirSync(cwd);
  git('init', '-b', 'main');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '--allow-empty', '-m', 'test');
  git('init', '--bare', '../remote.git');
  git('worktree', 'add', '--detach', second);
  function run(id: string, dir: string, ...args: string[]) {
    const [cmd, ...rest] = args[0] === 'push' ? ['git', ...args] : ['sh', script, ...args];
    return spawnSync(cmd!, rest, { cwd: dir, env: { ...env, CODEX_THREAD_ID: id }, encoding: 'utf8' });
  }
  const push = (id: string, ref: string) => run(id, second, 'push', '../remote.git', 'HEAD:refs/' + ref);
  fs.mkdirSync(path.join(cwd, '.git/quina-release'));
  assert.equal(run('a', cwd, 'claim').status, 1);
  assert.equal(run('a', cwd, 'recover-empty').status, 0);
  assert.equal(run('a', cwd, 'claim').status, 0);
  assert.equal(run('a', cwd, 'claim').status, 0);
  assert.equal(run('b', second, 'recover-empty').status, 1);
  assert.match(run('b', second, 'claim').stderr, /owned by Codex thread a/);
  assert.equal(run('b', second, 'check').status, 1);
  assert.equal(run('b', second, 'finish').status, 1);
  assert.equal(push('b', 'heads/main').status, 1);
  assert.equal(push('b', 'tags/mac-v1').status, 1);
  assert.equal(push('b', 'heads/feature').status, 0);
  assert.equal(push('a', 'heads/main').status, 0);
  assert.equal(run('a', second, 'finish').status, 0);
  assert.equal(push('b', 'tags/mac-v1').status, 1);
  assert.equal(run('b', second, 'claim').status, 0);
  assert.equal(run('a', cwd, 'recover', 'a').status, 1);
  assert.equal(push('b', 'tags/mac-v1').status, 0);
  assert.equal(push('', 'tags/mac-v2').status, 0);
  assert.equal(run('c', cwd, 'recover', 'b').status, 0);
  const hook = path.join(cwd, '.git/hooks/pre-push');
  fs.writeFileSync(hook, '# existing');
  assert.equal(run('c', cwd, 'claim').status, 1);
  assert.equal(fs.readFileSync(hook, 'utf8'), '# existing');
});
