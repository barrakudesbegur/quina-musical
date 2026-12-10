// `npm run activity -- export`'s parts: the laptop's files and the cloud's pages merged, each row once; one Game's rows;
// the journal from the laptop's two copies without winners' names; and the export folder's three files.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ActivityRow } from '@quina/protocol';
import { exportDate, fetchCloudRows, mergeRows, parseRows, readJournal, readLaptopRows, rowsOfGame, writeExport } from './export.ts';

const T = Date.parse('2026-12-22T19:00:00.000Z');

function row(src: ActivityRow['src'], sessionId: string, seq: number, atMs: number, kind: string, extra: Record<string, unknown> = {}): ActivityRow {
  return { v: 1, src, sessionId, seq, atMs, monoMs: seq * 10, kind, ...extra };
}

const ndjson = (rows: readonly unknown[]) => rows.map((r) => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n');
const tmp = (prefix: string) => fs.mkdtempSync(path.join(os.tmpdir(), prefix));

test("the laptop's files: every row checked, a bad line and a torn last line skipped and counted", () => {
  const dir = tmp('quina-activity-laptop-');
  fs.writeFileSync(path.join(dir, 'engine-20261222T190000Z-abc.ndjson'), `${ndjson([row('engine', 'abc', 1, T, 'engine.started'), 'not json', { v: 2 }, row('engine', 'abc', 2, T + 5, 'song.landed')])}\n{"v":1,"src":"eng`);
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'not a log');
  const read = readLaptopRows(dir);
  assert.equal(read.files, 1);
  assert.deepEqual(read.rows.map((r) => r.seq), [1, 2]);
  assert.equal(read.bad, 3);
  assert.equal(readLaptopRows(path.join(dir, 'missing')).files, 0, 'no folder: no rows');
});

test("the cloud's pages: each fetched with the laptop's token, following x-activity-next until there is none", async () => {
  const pages = [
    { body: ndjson([row('cloud', 'w1', 1, T, 'phones.sampled'), row('engine', 'abc', 1, T, 'engine.started')]), next: 'engine.abc.1' },
    { body: ndjson([row('engine', 'abc', 2, T + 5, 'song.landed')]), next: null },
  ];
  const asked: { url: string; headers: unknown }[] = [];
  const fetcher = (async (url: URL, init?: RequestInit) => {
    asked.push({ url: String(url), headers: init?.headers });
    const page = pages[asked.length - 1];
    if (!page) return new Response('no more', { status: 500 });
    return new Response(`${page.body}\n`, { headers: page.next ? { 'x-activity-next': page.next } : {} });
  }) as typeof fetch;
  const read = await fetchCloudRows('https://cloud.example', { 'CF-Access-Client-Id': 'id' }, { fetcher, sinceMs: T - 1000, pageSize: 2 });
  assert.equal(read.pages, 2);
  assert.equal(read.rows.length, 3);
  assert.equal(asked[0]?.url, `https://cloud.example/api/activity?limit=2&since=${T - 1000}`);
  assert.equal(asked[1]?.url, `https://cloud.example/api/activity?limit=2&since=${T - 1000}&cursor=engine.abc.1`);
  assert.deepEqual(asked[0]?.headers, { 'CF-Access-Client-Id': 'id' });
  const refused = (async () => new Response('forbidden', { status: 403 })) as typeof fetch;
  await assert.rejects(fetchCloudRows('https://cloud.example', {}, { fetcher: refused }), /HTTP 403/);
});

test('merged: each row once by (src, sessionId, seq), whichever copy has it, in time order', () => {
  const laptop = [row('engine', 'abc', 2, T + 5, 'song.landed'), row('engine', 'abc', 1, T, 'engine.started')];
  const cloud = [row('engine', 'abc', 1, T, 'engine.started'), row('cloud', 'w1', 1, T + 2, 'phones.sampled'), row('link', 'l1', 1, T + 1, 'cloud.connected')];
  const merged = mergeRows(laptop, cloud);
  assert.deepEqual(merged.map((r) => `${r.src}/${r.seq}`), ['engine/1', 'link/1', 'cloud/1', 'engine/2']);
});

test("one Game's rows: those naming it, and the rows without a Game of the sessions that name it", () => {
  const rows = [
    row('engine', 'abc', 1, T, 'engine.started', { gameId: null }),
    row('engine', 'abc', 2, T + 5, 'song.landed', { gameId: 'g-night' }),
    row('engine', 'old', 1, T - 1e8, 'song.landed', { gameId: 'g-rehearsal' }),
    row('mac', 'm1', 1, T, 'app.started'),
    row('cloud', 'w1', 1, T + 2, 'phones.sampled', { gameId: 'g-night' }),
  ];
  assert.deepEqual(rowsOfGame(rows, 'g-night').map((r) => `${r.src}/${r.sessionId}/${r.seq}`), ['engine/abc/1', 'engine/abc/2', 'cloud/w1/1']);
});

test("the journal from the link's copy and the show's, each entry once, winners' names left out", () => {
  const home = tmp('quina-activity-home-');
  const linkDir = path.join(home, 'data', 'link', 'journal');
  fs.mkdirSync(linkDir, { recursive: true });
  const e = (seq: number, kind: string, extra: Record<string, unknown> = {}) => ({ gameId: 'g-night', seq, atMs: T + seq, kind, ...extra });
  fs.writeFileSync(path.join(linkDir, 'g-night.jsonl'), `${ndjson([e(1, 'round.started'), e(2, 'song.landed')])}\n{"torn`);
  const engineDir = path.join(home, 'engine', '2026');
  fs.mkdirSync(engineDir, { recursive: true });
  fs.writeFileSync(path.join(engineDir, 'mixer.2026.journal.g-night'), JSON.stringify([e(1, 'round.started'), e(2, 'song.landed'), e(3, 'winner.noted', { claimId: 'c1', name: 'Àvia Rosa', notes: 'taula 4' })]));
  fs.writeFileSync(path.join(engineDir, 'mixer.2026.journal.current'), 'g-night');
  fs.writeFileSync(path.join(engineDir, 'mixer.2026.journal.g-other'), JSON.stringify([{ ...e(1, 'round.started'), gameId: 'g-other' }]));
  fs.writeFileSync(path.join(engineDir, 'mixer.2026.interval.cursor'), '{"not":"a journal"}');
  const all = readJournal(home);
  assert.deepEqual(all.entries.map((x) => `${x.gameId}/${x.seq}`), ['g-night/1', 'g-night/2', 'g-night/3', 'g-other/1']);
  const night = readJournal(home, 'g-night');
  assert.equal(night.entries.length, 3);
  assert.deepEqual(night.entries[2], e(3, 'winner.noted', { claimId: 'c1', name: '(kept out)', notes: '(kept out)' }));
  assert.ok(!JSON.stringify(all).includes('Rosa'));
});

test('the export folder: its date is the night\'s, and its three files', () => {
  const rows = parseRows(ndjson([row('engine', 'abc', 1, T, 'engine.started')])).rows;
  assert.match(exportDate(rows, 0), /^2026-12-2[23]$/);
  const dir = path.join(tmp('quina-activity-out-'), 'activity', '2026-12-22');
  writeExport(dir, rows, [], '-- queries\n');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['activity.ndjson', 'journal.ndjson', 'queries.sql']);
  assert.equal(fs.readFileSync(path.join(dir, 'activity.ndjson'), 'utf8'), `${JSON.stringify(rows[0])}\n`);
  assert.equal(fs.readFileSync(path.join(dir, 'journal.ndjson'), 'utf8'), '');
});

test("queries.sql reads the views' files from its own folder and names only the README's fields", () => {
  const sql = fs.readFileSync(path.join(import.meta.dirname, 'queries.sql'), 'utf8');
  assert.match(sql, /read_ndjson_objects\('activity\.ndjson'\)/);
  assert.match(sql, /read_ndjson_objects\('journal\.ndjson'\)/);
  for (const kind of ['song.landed', 'state.changed', 'claim.opened', 'transition.planned', 'command.handled', 'phones.sampled', 'phone.qrOpened', 'health.changed']) assert.ok(sql.includes(`'${kind}'`), kind);
  // The printed QRs' queries (U303) read the row's own fields (protocol phone.ts), never `kind` for the QR's.
  for (const field of ['code', 'qrKind', 'label', 'savedData', 'openedAtMs', 'scene']) assert.ok(sql.includes(`j->>'${field}'`), field);
  // Every statement ends with a semicolon (DuckDB's .read runs them one by one).
  const statements = sql.replace(/--[^\n]*\n/g, '\n').split(';').map((s) => s.trim()).filter(Boolean);
  assert.ok(statements.length >= 15);
  for (const s of statements) assert.match(s, /^(CREATE OR REPLACE VIEW|SELECT|WITH)\b/);
});
