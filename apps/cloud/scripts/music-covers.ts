// The console and projector use the relay's stable music URLs in both environments.
// Share the jacket art only. These folders also hold private audio and analysis files.
import fs from 'node:fs';
import path from 'node:path';

export function copyMusicCovers(cache: string, out: string): number {
  let copied = 0;
  function collect(source: string, destination: string, allowed: RegExp): void {
    if (!fs.existsSync(source)) return;
    for (const file of fs.readdirSync(source, { withFileTypes: true })) {
      if (!file.isFile() || !allowed.test(file.name)) continue;
      fs.mkdirSync(destination, { recursive: true });
      fs.copyFileSync(path.join(source, file.name), path.join(destination, file.name));
      copied++;
    }
  }
  collect(path.join(cache, 'hold'), path.join(out, 'holdcovers'), /^[A-Za-z0-9_-][A-Za-z0-9._-]*\.jpg$/);
  for (const set of ['breaks', 'pausa']) {
    collect(path.join(cache, 'interval', set), path.join(out, 'intervalcovers', set), /^[a-z0-9][a-z0-9-]*\.jpg$/);
  }
  return copied;
}
