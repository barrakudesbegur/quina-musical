// GitHub owns the queue. No durable state in the agent's chat or worktree.
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const run = (cmd: string, ...args: string[]) => execFileSync(cmd, args, {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 16_000_000,
}).trim();
const git = (...args: string[]) => run('git', ...args);
const gh = (...args: string[]) => run('gh', ...args);
const api = (suffix: string, ...args: string[]) => gh('api', 'repos/{owner}/{repo}/' + suffix, ...args);
const sha = () => git('rev-parse', 'HEAD');
const branch = () => git('branch', '--show-current');
const batch = 'codex/release-';
const fields = 'number,title,headRefOid,headRefName,baseRefName,isCrossRepository,isDraft,labels,url,state,body,mergeCommit';
const context = (n: number) => 'quina/approved-pr-' + n;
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
  body: string; mergeCommit: { oid: string } | null;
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
function lock() {
  assert(process.env.CODEX_THREAD_ID, 'Set a stable release owner ID.');
  run('sh', 'tools/git/release.sh', 'check');
}
function push(name: string) {
  const ref = 'refs/heads/' + name;
  const head = sha();
  git('push', 'origin', head + ':' + ref);
  assert.equal(git('ls-remote', '--exit-code', 'origin', ref).split('\t')[0], head);
  console.log('Saved on origin', name, head);
}
function marks(p: PR, add: string, remove: string[]) {
  // Add first. Losing the connection cannot drop a pending rollout.
  if (add && !label(p, add)) api('issues/' + p.number + '/labels', '-f', 'labels[]=' + add);
  for (const l of remove) if (label(p, l)) api('issues/' + p.number + '/labels/' + l, '-X', 'DELETE');
}

export function eligible(p: PR, approvedSha: string | null) {
  return p.state === 'OPEN' && !p.isDraft && !p.isCrossRepository && p.baseRefName === 'main'
    && !p.headRefName.startsWith(batch) && label(p, 'approved') && !label(p, 'blocked') && !label(p, 'paused')
    && p.headRefOid === approvedSha;
}
function approved(p: PR) {
  if (!label(p, 'approved')) return false;
  const status = api('commits/' + p.headRefOid + '/status', '--jq',
    'select(any(.statuses[]; .context == "' + context(p.number) + '" and .state == "success")) | .sha');
  return eligible(p, status);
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
  const pending = list('--state', 'merged', '--label', 'rollout-pending');
  for (const p of [...pending, ...open]) {
    const state = p.state === 'MERGED' ? 'MERGED, VERIFICATION PENDING' : p.headRefName.startsWith(batch) ? 'batch'
      : approved(p) ? 'approved' : label(p, 'approved') ? 'approval invalid'
      : ['blocked', 'paused', 'review'].find(l => label(p, l)) ?? (p.isDraft ? 'draft' : 'unapproved');
    console.log(state, p.url, p.title, p.headRefOid);
  }
  if (!pending.length && !open.length) console.log('No open PRs or pending rollouts.');
  console.log(gh('issue', 'list', '--state', 'open', '--limit', '100', '--json', 'url,title', '--jq', '.[] | .url + " " + .title'));
  const linked = linkedWorktrees(git('worktree', 'list', '--porcelain', '-z'), open);
  if (linked.length) {
    console.log('Linked worktrees (local only, check ownership and files before cleanup)');
    for (const line of linked) console.log(line);
  }
}
function save(title: string) {
  const name = branch();
  assert(/^(codex|claude)\//.test(name) && !name.startsWith(batch), 'Use a named feature branch in a separate worktree.');
  clean();
  const p = list('--head', name).find(x => !x.isCrossRepository && x.baseRefName === 'main');
  if (p && p.headRefOid !== sha()) {
    if (!p.isDraft) gh('pr', 'ready', String(p.number), '--undo');
    marks(p, '', ['approved', 'review']);
  }
  push(name);
  if (!p) {
    assert(title, 'Branch saved. Supply a short PR title.');
    gh('pr', 'create', '--draft', '--head', name, '--base', 'main', '--title', robot(title),
      '--body', robot('Work in progress. ' + title));
  }
  const saved = list('--head', name).find(x => !x.isCrossRepository && x.baseRefName === 'main');
  assert(saved, 'Remote branch exists but the PR is missing.');
  current(saved, sha());
  console.log(saved.url);
}
function approve(n: number, head: string) {
  const p = view(n);
  current(p, head);
  assert(!p.headRefName.startsWith(batch) && !label(p, 'blocked') && !label(p, 'paused'));
  if (p.isDraft) gh('pr', 'ready', String(n));
  api('statuses/' + head, '-f', 'state=success', '-f', 'context=' + context(n),
    '-f', 'description=🤖 Product approval recorded for this revision', '-f', 'target_url=' + p.url);
  marks(p, 'approved', ['review']);
  const saved = view(n);
  current(saved, head);
  assert(approved(saved), 'Could not verify the remote approval.');
  console.log('Approved', saved.url, head);
}

export function manifest(body: string) {
  const entries = [...body.matchAll(/^Include #([1-9]\d*) ([a-f0-9]{40})\r?$/gm)].map(m => ({ n: number(m[1]), head: exact(m[2]) }));
  assert(entries.length && new Set(entries.map(e => e.n)).size === entries.length, 'Missing or duplicate batch entries.');
  return entries;
}
export function checkScope(open: PR[], included: number[], commits: Set<string>) {
  for (const p of open) {
    if (!p.isCrossRepository && !p.headRefName.startsWith(batch) && commits.has(p.headRefOid)) {
      assert(included.includes(p.number), 'Batch contains unselected PR #' + p.number);
    }
  }
}
function prepare(ids: string[]) {
  lock();
  clean();
  assert(branch().startsWith(batch), 'Use a fresh codex/release-* branch.');
  assert(!list('--state', 'merged', '--label', 'rollout-pending').length, 'Reconcile the pending rollout first.');
  git('fetch', 'origin', 'main');
  const base = git('rev-parse', 'FETCH_HEAD');
  assert.equal(sha(), base, 'Start at the latest origin/main.');
  const open = list();
  assert(!open.some(p => p.headRefName.startsWith(batch) && !p.isCrossRepository), 'Finish or reconcile the open batch first.');
  const available = open.filter(approved);
  const selected = ids.length ? ids.map(i => {
    const p = available.find(p => p.number === number(i));
    assert(p, 'Unapproved or missing PR #' + i);
    return p;
  }) : available;
  assert(selected.length && new Set(selected).size === selected.length, 'Select one or more distinct approved PRs.');
  for (const p of available) if (!selected.includes(p)) console.log('Deferred', p.url);
  const entries = selected.map(p => 'Include #' + p.number + ' ' + p.headRefOid).join('\n');
  for (const p of selected) {
    git('fetch', 'origin', 'refs/pull/' + p.number + '/head');
    assert.equal(git('rev-parse', 'FETCH_HEAD'), p.headRefOid, 'PR changed during integration.');
    git('merge', '--no-ff', '-m', robot('Integrate #' + p.number), p.headRefOid);
  }
  checkScope(open, selected.map(p => p.number), new Set(git('rev-list', 'HEAD', '^' + base).split('\n')));
  push(branch());
  console.log(gh('pr', 'create', '--draft', '--base', 'main', '--head', branch(), '--label', 'rollout-pending',
    '--title', robot('Integrate ' + selected.map(p => '#' + p.number).join(', ')),
    '--body', robot('Release batch. Record checks, intended destinations and verification here.\n\n' + entries)));
}
export function versionOnly(before: string, after: string, lockBefore: string, lockAfter: string) {
  const versions = [before, after].map(text => {
    const { version, ...rest } = JSON.parse(text);
    assert(typeof version === 'string' && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version));
    return { version, rest };
  });
  assert.deepEqual(versions[0]!.rest, versions[1]!.rest);
  const expected = JSON.parse(lockBefore);
  assert.equal(expected.packages['apps/mac'].version, versions[0]!.version);
  expected.packages['apps/mac'].version = versions[1]!.version;
  assert.deepEqual(JSON.parse(lockAfter), expected);
  assert(versions[0]!.version.localeCompare(versions[1]!.version, 'en', { numeric: true }) < 0);
}
function merge(n: number, head: string) {
  lock();
  clean();
  assert(!list('--state', 'merged', '--label', 'rollout-pending').length, 'Reconcile the pending rollout first.');
  const p = view(n);
  current(p, head);
  assert(p.headRefName.startsWith(batch) && !p.isDraft && label(p, 'rollout-pending'));
  assert.equal(sha(), head);
  git('fetch', 'origin', 'main');
  const base = git('rev-parse', 'FETCH_HEAD');
  git('merge-base', '--is-ancestor', base, head);
  const entries = manifest(p.body);
  for (const e of entries) {
    const member = view(e.n);
    current(member, e.head);
    assert(approved(member), 'Approval changed for #' + e.n);
    git('merge-base', '--is-ancestor', e.head, head);
  }
  checkScope(list(), entries.map(e => e.n), new Set(git('rev-list', head, '^' + base).split('\n')));
  const extra = git('rev-list', head, '^' + base, ...entries.map(e => '^' + e.head)).split('\n').filter(Boolean);
  for (const commit of extra) {
    const parents = git('show', '-s', '--format=%P', commit).split(' ');
    if (parents.length === 2 && entries.some(e => e.head === parents[1])) {
      assert.equal(git('merge-tree', '--write-tree', parents[0]!, parents[1]!), git('rev-parse', commit + '^{tree}'));
    } else {
      const files = ['apps/mac/package.json', 'package-lock.json'];
      assert(parents.length === 1 && git('diff', '--name-only', parents[0]!, commit) === files.join('\n'),
        'Unexpected integration commit ' + commit);
      for (const file of files) assert(git('ls-tree', commit, file).startsWith('100644 blob '));
      versionOnly(git('show', parents[0] + ':' + files[0]), git('show', commit + ':' + files[0]),
        git('show', parents[0] + ':' + files[1]), git('show', commit + ':' + files[1]));
    }
  }
  lock();
  console.log(gh('pr', 'merge', String(n), '--merge', '--match-head-commit', head,
    '--subject', robot('Merge release batch #' + n), '--body', robot('Integrate the verified batch.')));
  git('fetch', 'origin', 'main');
  const merged = git('rev-parse', 'FETCH_HEAD');
  assert.equal(git('show', '-s', '--format=%P', merged), base + ' ' + head);
  assert.equal(git('rev-parse', merged + '^{tree}'), git('rev-parse', head + '^{tree}'));
  console.log('Merged', merged, 'Verification pending', p.url);
}
function verified(n: number, head: string, evidence: string) {
  lock();
  const p = view(n);
  assert(p.state === 'MERGED' && p.headRefName.startsWith(batch) && label(p, 'rollout-pending'));
  assert.equal(p.mergeCommit?.oid, head);
  assert(evidence.trim(), 'Supply public verification details.');
  gh('pr', 'comment', String(n), '--body', robot('Verified ' + head + '\n\n' + evidence));
  marks(p, 'verified', ['rollout-pending']);
  const result = view(n);
  assert(label(result, 'verified') && !label(result, 'rollout-pending'));
  queue();
}
if (import.meta.main) {
  const [cmd, ...args] = process.argv.slice(2);
  switch (cmd) {
    case undefined: case 'list': queue(); break;
    case 'save': save(args.join(' ')); break;
    case 'approve': approve(number(args[0]), exact(args[1])); break;
    case 'batch': prepare(args); break;
    case 'merge': merge(number(args[0]), exact(args[1])); break;
    case 'verified': verified(number(args[0]), exact(args[1]), args.slice(2).join(' ')); break;
    default: throw new Error('Use list, save TITLE, approve PR SHA, batch [PR...], merge PR SHA or verified PR MERGE_SHA EVIDENCE');
  }
}
