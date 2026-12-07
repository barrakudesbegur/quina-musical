// The show process's local storage (D348): what the Chrome page keeps in localStorage (the Game journal, which keeps
// the music sets' places too), as one file per key under <home>/engine/<repertoire>/. Each write goes to a temporary
// file, is fsynced, then renamed over the old one, so a crash or a power cut leaves the old value or the new one, never
// half of one (E1: a restarted show resumes from this journal).
import fs from 'node:fs';
import path from 'node:path';
import type { KeyValueStorage } from '../../journal-store.ts';

/** A key's file name: the key, with anything but letters, digits, `.`, `_` and `-` percent-encoded. */
export const fileNameOf = (key: string): string => encodeURIComponent(key).replace(/[!'()*~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export class FileStore implements KeyValueStorage {
  readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }

  private file(key: string): string {
    return path.join(this.dir, fileNameOf(key));
  }

  getItem(key: string): string | null {
    try {
      return fs.readFileSync(this.file(key), 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  setItem(key: string, value: string): void {
    const file = this.file(key);
    const temp = `${file}.${process.pid}.tmp`;
    const fd = fs.openSync(temp, 'w', 0o600);
    try {
      fs.writeSync(fd, value);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(temp, file);
    // The rename itself, on disk.
    const dir = fs.openSync(this.dir, 'r');
    try {
      fs.fsyncSync(dir);
    } finally {
      fs.closeSync(dir);
    }
  }

  removeItem(key: string): void {
    fs.rmSync(this.file(key), { force: true });
  }
}
