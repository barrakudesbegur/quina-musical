// Hosted runners have no repository-wide priority flag. Release CI gets a
// separate run. Yield only this repo's routine PR checks, never a deployment.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

export const gh = (...args: string[]) => execFileSync('gh', args, { encoding: 'utf8' }).trim();
export const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const journal = () => path.join(git('rev-parse', '--git-common-dir'), 'quina-interrupted-ci.json');
interface Run {
  databaseId: number; headSha: string; headBranch: string; event: string;
  status: string; conclusion: string; workflowName: string;
}
interface Open { headRefName: string; headRefOid: string; isDraft: boolean; isCrossRepository: boolean }
const fields = 'databaseId,headSha,headBranch,event,status,conclusion,workflowName';
const runs = (): Run[] => JSON.parse(gh('run', 'list', '--workflow', 'ci.yml', '--event', 'pull_request',
  '--limit', '100', '--json', fields));
const open = (): Open[] => JSON.parse(gh('pr', 'list', '--limit', '1000', '--json',
  'headRefName,headRefOid,isDraft,isCrossRepository'));
const view = (id: string): Run => JSON.parse(gh('run', 'view', id, '--json', fields));

export function currentChecks(r: Run, prs: Open[], recent: Run[]) {
  return r.event === 'pull_request' && r.workflowName === 'CI' &&
    prs.some(p => !p.isDraft && !p.isCrossRepository && p.headRefName === r.headBranch && p.headRefOid === r.headSha) &&
    !recent.some(x => x.headBranch === r.headBranch && x.headSha === r.headSha && x.databaseId > r.databaseId);
}

export function startChecks(head: string) {
  assert(!fs.existsSync(journal()), 'Reconcile interrupted PR checks first.');
  const url = gh('workflow', 'run', 'ci.yml', '--ref', 'main');
  console.log('Release checks', url);
  const id = url.match(/\/actions\/runs\/(\d+)/)?.[1];
  assert(id, 'Check the dispatched CI run on GitHub before retrying.');
  const run = view(id);
  assert(run.headSha === head && run.event === 'workflow_dispatch' && run.workflowName === 'CI',
    'Release checks started on a different revision.');
  const recent = runs();
  const prs = open();
  const other = recent.filter(r => ['queued', 'in_progress', 'waiting', 'pending', 'requested'].includes(r.status)
    && currentChecks(r, prs, recent));
  if (other.length) {
    fs.writeFileSync(journal(), JSON.stringify(other), { flag: 'wx', mode: 0o600 });
    for (const r of other) {
      try { gh('run', 'cancel', String(r.databaseId)); }
      catch { console.warn('Check the current status of PR run', r.databaseId); }
    }
  }
  return id;
}

export function resumeChecks() {
  const file = journal();
  if (!fs.existsSync(file)) return;
  const interrupted: Run[] = JSON.parse(fs.readFileSync(file, 'utf8'));
  const recent = runs();
  const prs = open();
  for (const r of interrupted) {
    if (!currentChecks(r, prs, recent)) continue;
    const now = view(String(r.databaseId));
    assert(now.status === 'completed', 'PR check not settled. Retry resume-checks when it finishes.');
    if (now.conclusion === 'cancelled') gh('run', 'rerun', String(r.databaseId));
  }
  fs.unlinkSync(file);
}
