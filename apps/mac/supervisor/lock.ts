// One supervisor per home (plan §1.4): `<home>/supervisor.lock` holds the running one's pid. A lock whose process is
// gone (a crash, a kill -9, the laptop's power) is taken over, also when another program has that pid now; a live one's
// never is.
import fs from 'node:fs';
import path from 'node:path';
import { pidReused } from '../../show/night/ipc.ts';

export const lockFile = (home: string): string => path.join(home, 'supervisor.lock');

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
};

/** Takes the lock, or answers the pid of the supervisor that holds it. */
export function takeLock(home: string, pid = process.pid): { ok: true; release: () => void } | { ok: false; pid: number } {
  const file = lockFile(home);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      fs.writeFileSync(file, `${pid}\n`, { flag: 'wx', mode: 0o600 });
      return {
        ok: true,
        release: () => {
          try {
            if (Number(fs.readFileSync(file, 'utf8').trim()) === pid) fs.rmSync(file);
          } catch {
            // already gone
          }
        },
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      const holder = Number(fs.readFileSync(file, 'utf8').trim());
      if (Number.isInteger(holder) && holder > 0 && holder !== pid && alive(holder) && !pidReused(holder, file)) return { ok: false, pid: holder };
      fs.rmSync(file, { force: true });
    }
  }
  throw new Error(`could not take ${file}`);
}
