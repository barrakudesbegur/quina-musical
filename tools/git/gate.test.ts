// The gate (gate.ts) against tiny steps of its own: steps run at once unless one waits for another, a failure or a
// missing file is the step's alone, a step that outlives its time is stopped with everything it started, and each
// tool's result line is read from its output.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { STEPS, chosen, failureExcerpt, gate, ready, resultLine, type Step } from './gate.ts';

const node = (name: string, code: string, extra: Partial<Step> = {}): Step => ({ name, title: name, command: process.execPath, args: ['-e', code], ...extra });

function scratch(): { repo: string; logDir: string } {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-gate-test-'));
  process.once('exit', () => fs.rmSync(base, { recursive: true, force: true }));
  fs.mkdirSync(path.join(base, 'logs'));
  return { repo: base, logDir: path.join(base, 'logs') };
}

test('the steps: one per check a push needs; the timed ones first, then the rest; the cloud\'s tests and the e2e wait for the copy of apps/show/dist', () => {
  const names = (steps: Step[]) => steps.map((s) => s.name);
  assert.deepEqual(names(STEPS), ['show', 'cloud-assets', 'cloud', 'tools', 'ordering', 'lint', 'mac', 'pytest', 'e2e']);
  assert.deepEqual(STEPS.filter((s) => s.after).map((s) => [s.name, s.after]), [['cloud', ['cloud-assets']], ['e2e', ['cloud-assets']]]);
  assert.deepEqual(names(ready(STEPS, new Set(), new Set())), ['cloud-assets', 'mac']);
  assert.deepEqual(names(ready(STEPS, new Set(['cloud-assets', 'mac']), new Set(['cloud-assets']))), ['cloud']);
  const timed = new Set(['cloud-assets', 'cloud', 'mac']);
  assert.deepEqual(names(ready(STEPS, timed, new Set(['cloud-assets', 'mac']))), [], 'the cloud\'s still run');
  assert.deepEqual(names(ready(STEPS, timed, timed)), ['show', 'tools', 'ordering', 'lint', 'pytest', 'e2e']);
  // --only takes the steps it waits for along; --skip and --no-e2e leave a step out, and a step left out holds nothing.
  assert.deepEqual(names(chosen(STEPS, ['cloud', 'lint'], [])), ['cloud-assets', 'cloud', 'lint']);
  assert.deepEqual(names(chosen(STEPS, null, ['e2e', 'pytest'])), ['show', 'cloud-assets', 'cloud', 'tools', 'ordering', 'lint', 'mac']);
  assert.deepEqual(names(ready(STEPS.filter((s) => s.name !== 'cloud-assets'), new Set(), new Set())), ['cloud', 'mac']);
  assert.deepEqual(names(ready(chosen(STEPS, ['lint'], []), new Set(), new Set())), ['lint'], 'asked for alone, it waits for nothing');
});

test('steps run at once, `after` waits for its step; a failure is that step\'s; the output is in its log', { timeout: 30_000 }, async () => {
  const { repo, logDir } = scratch();
  const marks = path.join(repo, 'marks');
  const mark = (what: string) => `require('fs').appendFileSync(${JSON.stringify(marks)}, ${JSON.stringify(what)} + ' ' + Date.now() + '\\n')`;
  const said: string[] = [];
  const outcomes = await gate({
    repo,
    logDir,
    say: (line) => said.push(line),
    steps: [
      node('a', `${mark('a0')}; setTimeout(() => { ${mark('a1')}; console.log('ℹ tests 2\\nℹ pass 2\\nℹ fail 0'); }, 600)`),
      node('b', `${mark('b0')}; setTimeout(() => { ${mark('b1')}; console.log('boom'); process.exit(3); }, 600)`),
      node('c', `${mark('c0')}`, { after: ['a'] }),
    ],
  });
  assert.deepEqual(outcomes.map((x) => [x.name, x.ok]), [['a', true], ['b', false], ['c', true]]);
  const at = Object.fromEntries(fs.readFileSync(marks, 'utf8').trim().split('\n').map((l) => l.split(' ')).map(([k, v]) => [k, Number(v)]));
  assert.ok(at.b0! < at.a1!, 'b started while a ran');
  assert.ok(at.c0! >= at.a1!, 'c after a');
  assert.equal(resultLine(fs.readFileSync(outcomes[0]!.log, 'utf8')), 'node --test ×1: 2 passed');
  assert.match(fs.readFileSync(outcomes[1]!.log, 'utf8'), /boom/);
  assert.equal(said.filter((l) => l.includes('▶')).length, 3);
});

test('a missing file fails its step at once, saying which; a step past its time is stopped with its children', { timeout: 30_000 }, async () => {
  const { repo, logDir } = scratch();
  const pidFile = path.join(repo, 'grandchild.pid');
  const outcomes = await gate({
    repo,
    logDir,
    timeoutMs: 1500,
    say: () => {},
    steps: [
      node('needy', 'process.exit(0)', { needs: [{ path: 'tools/prep/.venv/bin/python', why: "the pipeline's venv" }] }),
      // It starts a child that would outlive it, then hangs.
      node('stuck', `const c = require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }); require('fs').writeFileSync(${JSON.stringify(pidFile)}, String(c.pid)); setInterval(() => {}, 1000)`),
    ],
  });
  assert.deepEqual(outcomes.map((x) => [x.name, x.ok, x.note]), [
    ['needy', false, "tools/prep/.venv/bin/python is missing: the pipeline's venv"],
    ['stuck', false, 'stopped after 2 s (STEP_TIMEOUT_MS)'],
  ]);
  const grandchild = Number(fs.readFileSync(pidFile, 'utf8'));
  await new Promise((r) => setTimeout(r, 200));
  assert.throws(() => process.kill(grandchild, 0), /ESRCH/, 'its child went with it');
});

test("each tool's result line; a failure's excerpt is node --test's list of failing tests", () => {
  const output = [
    'ℹ tests 653', 'ℹ pass 653', 'ℹ fail 0', 'ℹ cancelled 0', 'ℹ skipped 0',
    'ℹ tests 1571', 'ℹ pass 1570', 'ℹ fail 1', 'ℹ skipped 2',
    '      Tests  126 passed (126)',
    '112 passed, 1 skipped in 32.48s',
    '  3 passed (4.0m)',
    'lint: 8 paths clean (ESLint, and strict types in 7 folders)',
  ].join('\n');
  assert.equal(resultLine(output), 'node --test ×2: 2223 passed, 1 failed, 2 skipped; vitest: 126 passed (126); pytest: 112 passed, 1 skipped in 32.48s; playwright: 3 passed (4.0m); lint: 8 paths clean (ESLint, and strict types in 7 folders)');
  assert.equal(resultLine('==== 3 failed, 109 passed in 30.01s ===='), 'pytest: 3 failed, 109 passed in 30.01s');
  assert.equal(resultLine('.... [100%]\n112 passed, 1 skipped in 99.23s (0:01:39)\n'), 'pytest: 112 passed, 1 skipped in 99.23s');
  assert.equal(resultLine('npm notice run node scripts/assets.ts --quick\nstatic assets: static/ → dist/.\n'), 'static assets: static/ → dist/.');
  assert.equal(failureExcerpt('a\nb\n✖ failing tests:\n\ntest at x.test.ts:1:1\n✖ it (1ms)\n'), '✖ failing tests:\n\ntest at x.test.ts:1:1\n✖ it (1ms)');
  assert.equal(failureExcerpt(Array.from({ length: 50 }, (_, i) => `line ${i}`).join('\n'), 3), 'line 47\nline 48\nline 49');
});

test('parallel pipeline gates have distinct roots for temporary song data', async () => {
  const cases = [scratch(), scratch()];
  await Promise.all(cases.map(async dirs => {
    const [result] = await gate({ ...dirs, steps: [node('pytest', 'console.log(process.env.PYTEST_DEBUG_TEMPROOT)')], say: () => {} });
    assert(result?.ok);
    assert.equal(fs.readFileSync(result.log, 'utf8').trim().split('\n').at(-1), dirs.logDir);
  }));
});
