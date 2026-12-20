// GitHub owns the queue. No durable state in the agent's chat or worktree.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const run = (cmd: string, ...args: string[]) => execFileSync(cmd, args, {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 16_000_000,
}).trim();
const git = (...args: string[]) => run('git', ...args);
const gh = (...args: string[]) => run('gh', ...args);
const sha = () => git('rev-parse', 'HEAD');
const branch = () => git('branch', '--show-current');
const fields = 'number,title,headRefOid,headRefName,baseRefName,isCrossRepository,isDraft,labels,url,state,autoMergeRequest';
const robot = (message: string) => '🤖 ' + message.replace(/^🤖\s*/, '');
const exact = (s?: string) => {
  assert(s && /^[0-9a-f]{40}$/.test(s), 'Supply the full reviewed commit SHA.');
  return s;
};
const number = (s?: string) => {
  assert(s && /^[1-9]\d*$/.test(s), 'Supply a PR number.');
  return Number(s);
};

export interface PR {
  number: number; title: string; headRefOid: string; headRefName: string; baseRefName: string;
  isCrossRepository: boolean; isDraft: boolean; labels: { name: string }[]; url: string; state: string;
  autoMergeRequest: unknown;
}
const label = (p: PR, name: string) => p.labels.some(l => l.name === name);
const view = (n: number): PR => JSON.parse(gh('pr', 'view', String(n), '--json', fields));
function list(...args: string[]): PR[] {
  const prs: PR[] = JSON.parse(gh('pr', 'list', '--limit', '1000', '--json', fields, ...args));
  assert(prs.length < 1000, 'List truncated. Paginate before integrating.');
  return prs;
}
const current = (p: PR, head: string) => {
  assert(p.state === 'OPEN' && p.baseRefName === 'main' && !p.isCrossRepository && p.headRefOid === exact(head),
    'Expected an open same-repository PR to main at the reviewed SHA.');
};
function clean() {
  assert(!git('status', '--porcelain'), 'Use a clean worktree. Review and commit only your own paths first.');
}
function push(name: string, head: string) {
  const ref = 'refs/heads/' + name;
  git('push', 'origin', head + ':' + ref);
  assert.equal(git('ls-remote', '--exit-code', 'origin', ref).split('\t')[0], head);
  console.log('Saved on origin', name, head);
}
// A matching PR only accounts for committed history. It says nothing about
// running previews, ownership, local changes or ignored files.
export function linkedWorktrees(porcelain: string, open: PR[]): string[] {
  // Git lists the primary checkout first. -z preserves whitespace in paths.
  return porcelain.split('\0\0').slice(1).filter(Boolean).map(record => {
    const fields = record.split('\0');
    const name = fields.find(f => f.startsWith('branch refs/heads/'))?.slice('branch refs/heads/'.length);
    const head = fields.find(f => f.startsWith('HEAD '))?.slice(5);
    const pr = open.find(p => !p.isCrossRepository && p.headRefName === name);
    const match = pr ? '#' + pr.number + (pr.headRefOid === head ? ' same HEAD' : ' different HEAD')
      : 'no open PR for branch';
    const flags = fields.filter(f => /^(locked|prunable)( |$)/.test(f)).map(f => f.split(' ')[0]);
    return [JSON.stringify(fields[0]!.slice('worktree '.length)), name ?? 'detached', head?.slice(0, 10),
      name ? match : '', ...flags].filter(Boolean).join(' ');
  });
}

function queue() {
  const open = list();
  const pending = git('rev-parse', '--git-common-dir') + '/quina-production/plan.json';
  if (fs.existsSync(pending)) console.log('Production verification pending', JSON.parse(fs.readFileSync(pending, 'utf8')).head);
  for (const p of open) {
    const state = label(p, 'blocked') ? 'blocked' : p.isDraft ? 'draft' : 'ready for review';
    console.log(state, p.url, p.title, p.headRefOid);
  }
  if (!open.length) console.log('No open PRs.');
  git('fetch', 'origin', 'main', '--tags');
  const production = git('describe', '--tags', '--abbrev=0', '--first-parent', '--match', 'production-*',
    '--always', 'origin/main');
  // First adoption starts at the last verified rollout, before production markers existed.
  const baseline = production.startsWith('production-') ? production : 'a387282dfa30701bdaf2c614abcf85701250af55';
  if (baseline === production) {
    assert.equal(git('ls-remote', 'origin', 'refs/tags/' + production + '^{}').split('\t')[0],
      git('rev-parse', production + '^{}'), 'Local production marker differs from origin. Verify the rollout.');
  }
  git('merge-base', '--is-ancestor', baseline, 'origin/main');
  console.log('Merged since verified production', baseline,
    git('log', '--first-parent', '--format=%n%h %s', baseline + '..origin/main') || '(none)');
  console.log(gh('issue', 'list', '--state', 'open', '--limit', '100', '--json', 'url,title', '--jq', '.[] | .url + " " + .title'));
  const linked = linkedWorktrees(git('worktree', 'list', '--porcelain', '-z'), open);
  if (linked.length) {
    console.log('Linked worktrees (local only, check ownership and files before cleanup)');
    for (const line of linked) console.log(line);
  }
}
export function reviewable(p: PR, head: string) {
  current(p, head);
  assert(!p.autoMergeRequest && !label(p, 'blocked'), 'Resolve the blocker or pending auto-merge first.');
}

function save(title: string) {
  const name = branch();
  assert(/^(codex|claude)\//.test(name), 'Use a named feature branch in a separate worktree.');
  clean();
  const head = sha();
  const p = list('--head', name).find(x => !x.isCrossRepository);
  if (p) {
    current(p, p.headRefOid);
    assert(!p.autoMergeRequest, 'Cancel any outstanding auto-merge first.');
    if (p.headRefOid !== head && !p.isDraft) gh('pr', 'ready', String(p.number), '--undo');
  }
  assert.equal(branch(), name);
  assert.equal(sha(), head);
  push(name, head);
  if (p && p.isDraft && p.headRefOid === head) return console.log(p.url);
  if (!p) {
    assert(title, 'Branch saved. Supply a short PR title.');
    gh('pr', 'create', '--draft', '--head', name, '--base', 'main', '--title', robot(title),
      '--body', robot('Work in progress. ' + title));
  }
  const saved = p ? view(p.number) : list('--head', name).find(x => !x.isCrossRepository);
  assert(saved, 'Remote branch exists but the PR is missing.');
  current(saved, head);
  if (!p || p.headRefOid !== head) assert(saved.isDraft);
  console.log(saved.url);
}

function ready(n: number, head: string) {
  const p = view(n);
  reviewable(p, head);
  if (p.isDraft) gh('pr', 'ready', String(n));
  const result = view(n);
  reviewable(result, head);
  assert(!result.isDraft);
  console.log('Ready for review', p.url, head);
}

function merge(n: number, head: string) {
  const p = view(n);
  reviewable(p, head);
  assert(!p.isDraft, 'Mark the reviewed revision ready first.');
  // A native auto-merge request can survive another push from the same writer.
  // The trusted workflow supplies the expected SHA at the actual merge instead.
  console.log(gh('workflow', 'run', 'merge.yml', '--ref', 'main', '-f', 'pr=' + n, '-f', 'head=' + head));
  console.log('Merge requested', p.url, head);
}

if (import.meta.main) {
  const [cmd, ...args] = process.argv.slice(2);
  switch (cmd) {
    case undefined: case 'list': queue(); break;
    case 'save': save(args.join(' ')); break;
    case 'ready': ready(number(args[0]), exact(args[1])); break;
    case 'merge': merge(number(args[0]), exact(args[1])); break;
    default: throw new Error('Use list, save TITLE, ready PR SHA or merge PR SHA');
  }
}
