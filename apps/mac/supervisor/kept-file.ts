// The Mac app's own JSON files (settings.json, the data root's data/projectors.json) never reset to defaults over a
// bad read (D631): each save first copies the file to `<file>.bak`; a file that can't be read is moved aside to
// `<name>.broken-<time>.json` (never saved over) and its `.bak` loads instead, if it reads. Tested in kept-file.test.ts.
import fs from 'node:fs';
import path from 'node:path';

export type Log = (line: string) => void;
const supervisorLog: Log = (line) => console.log(`[supervisor] ${line}`);

export const backupOf = (file: string): string => `${file}.bak`;

/** `<name>.broken-2026-12-18T17-50-30-123Z.json`, beside the file. */
export const brokenFile = (file: string, nowMs: number): string =>
  path.join(path.dirname(file), `${path.basename(file, '.json')}.broken-${new Date(nowMs).toISOString().replace(/[:.]/g, '-')}.json`);

type Read = { ok: true; json: unknown } | { ok: false; missing: boolean; why: string };

function readValid(file: string, valid: (json: unknown) => boolean): Read {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    return { ok: false, missing: (error as NodeJS.ErrnoException).code === 'ENOENT', why: String(error) };
  }
  try {
    const json: unknown = JSON.parse(text);
    return valid(json) ? { ok: true, json } : { ok: false, missing: false, why: 'not the expected shape' };
  } catch (error) {
    return { ok: false, missing: false, why: String(error) };
  }
}

/** Move a file that can't be read aside. Throws when it can't be moved (so nothing saves over it). */
function moveAside(file: string, why: string, log: Log, nowMs: number): void {
  const aside = brokenFile(file, nowMs);
  fs.renameSync(file, aside);
  log(`${file} can't be read (${why}): moved aside to ${aside}`);
}

/**
 * The file's JSON when it reads and passes `valid`. One that exists but can't be read is moved aside; then (and when
 * there is no file, as after a move aside) its `.bak`, if it reads; else undefined.
 */
export function readKept(file: string, valid: (json: unknown) => boolean, log: Log = supervisorLog, nowMs: number = Date.now()): unknown {
  const got = readValid(file, valid);
  if (got.ok) return got.json;
  if (!got.missing) {
    try {
      moveAside(file, got.why, log, nowMs);
    } catch (error) {
      log(`${file} can't be read (${got.why}) nor moved aside (${String(error)}): it won't be saved over`);
    }
  }
  const bak = readValid(backupOf(file), valid);
  if (!bak.ok) return undefined;
  log(`${file}: loaded ${backupOf(file)} instead`);
  return bak.json;
}

/**
 * Write `text` atomically (a temp file, then a rename). The file there now is first copied to `.bak` when it reads,
 * else moved aside; when it can't be moved this throws and nothing is written.
 */
export function writeKept(file: string, text: string, valid: (json: unknown) => boolean, options: { mode?: number; log?: Log; nowMs?: number } = {}): void {
  const log = options.log ?? supervisorLog;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const current = readValid(file, valid);
  if (current.ok) fs.copyFileSync(file, backupOf(file));
  else if (!current.missing) moveAside(file, current.why, log, options.nowMs ?? Date.now());
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, text, options.mode === undefined ? undefined : { mode: options.mode });
  fs.renameSync(temp, file);
}
