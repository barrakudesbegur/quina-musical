// One supervisor per home (lock.ts): a live holder keeps it; a file left by a crash or a power cut never does, also when
// its pid is another program's after the restart (the app then started a supervisor every 0.2 s and never said why).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { lockFile, takeLock } from './lock.ts';

test('the lock: a live holder keeps it, a dead one or a pid since given to another program does not', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-lock-'));
  const file = lockFile(home);
  try {
    const first = takeLock(home);
    assert.ok(first.ok);
    assert.deepEqual(takeLock(home, process.pid + 1), { ok: false, pid: process.pid });
    if (first.ok) first.release();
    assert.equal(fs.existsSync(file), false);

    fs.writeFileSync(file, '999999\n');
    const afterCrash = takeLock(home);
    assert.ok(afterCrash.ok);
    if (afterCrash.ok) afterCrash.release();

    fs.writeFileSync(file, `${process.pid}\n`);
    const before = new Date(Date.now() - 3_600_000);
    fs.utimesSync(file, before, before);
    const afterRestart = takeLock(home, process.pid + 1);
    assert.ok(afterRestart.ok, 'a pid file older than its process is not that process');
    if (afterRestart.ok) afterRestart.release();
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
