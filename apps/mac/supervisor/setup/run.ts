// «Prepara aquest portàtil» runs the steps (D353, D362, plan §1.4): each step the app can do itself, as its own child
// process (or, for MacWiiPair, a download checked against its pinned SHA-256), stoppable at any moment («Atura la
// preparació»): `npm ci` with the app's own npm, the pages' build, the repertoire's media (`media.ts pull
// --json-progress`: a determinate bar), the Game plan (`media.ts plan`), and MacWiiPair (downloaded, checked, copied to
// /Applications and opened for the one-time SYNC). steps.ts says what is missing; this only does it.
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AppSetupStepId } from '@quina/protocol';

/** MacWiiPair's release, pinned (docs/research/reports/wii-remote-mac.md: aureliothuerch/MacWiiPair, GPL-3.0). A new
 * release is a new pin, checked by hand: the app never runs a download it hasn't the hash of. */
export const MACWIIPAIR = Object.freeze({
  version: '0.2.3',
  url: 'https://github.com/aureliothuerch/MacWiiPair/releases/download/v0.2.3/MacWiiPair-0.2.3.dmg',
  sha256: 'b072d72d54afad23a6cdc166aba7dfa73892c8c0f934687ef70a22ea51bdc0f8',
  bytes: 1_077_100,
  app: 'MacWiiPair.app',
});

/** The steps the app runs itself. The engine (bundled) and the disk (room to make) have nothing to run. */
export const RUNNABLE_STEPS: readonly AppSetupStepId[] = ['packages', 'pages', 'macWiiPair', 'media', 'plan'];
/** Steps that need `.env.link` (the cloud's address and the laptop's token). */
export const NEEDS_ENV_LINK: readonly AppSetupStepId[] = ['media', 'plan'];

export interface RunPlaces {
  repo: string;
  /** The Node the app runs (its bundled one, D362): it runs npm and the scripts, so native binaries match. */
  node: string;
  repertoire: string;
  /** Where MacWiiPair goes (/Applications; a scratch folder in tests). */
  applications: string;
  /** Where downloads wait (<home>/downloads). */
  downloads: string;
  macWiiPair: { url: string; sha256: string; app: string };
  /** Opens the installed MacWiiPair for its SYNC (`open`; tests give their own). */
  openApp: (appPath: string) => void;
  env?: NodeJS.ProcessEnv;
}

export interface StepProgress {
  doneBytes: number;
  totalBytes: number;
  /** Seconds left at the rate so far, or null before there is one. */
  etaS: number | null;
}

export interface RunningStep {
  /** Resolves when the step ends: null when it did its job, else the reason (its last line). */
  done: Promise<string | null>;
  /** «Atura la preparació»: the step's processes go (a pull or a download resumes where it was, next time). */
  stop(): void;
}

/** npm as the app's Node has it (the official tarball's layout, which the app bundles: lib/node_modules/npm). */
export const npmCli = (node: string): string => path.join(path.dirname(node), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js');

/** Runs one step. `onProgress` hears the media pull's bytes; the others have no bar. */
export function runStep(step: AppSetupStepId, p: RunPlaces, onProgress: (progress: StepProgress) => void, log: (line: string) => void): RunningStep {
  const env = { ...(p.env ?? process.env), PATH: `${path.dirname(p.node)}:${(p.env ?? process.env).PATH ?? ''}` };
  const node = (args: string[], cwd: string, onLine?: (line: string) => void) => runProcess(p.node, args, { cwd, env, log, onLine });
  switch (step) {
    case 'packages':
      return node([npmCli(p.node), 'ci', '--no-audit', '--no-fund'], p.repo);
    case 'pages':
      return node([npmCli(p.node), 'run', 'build'], p.repo);
    case 'plan':
      return node([path.join(p.repo, 'apps/cloud/laptop/media.ts'), 'plan'], path.join(p.repo, 'apps/cloud'));
    case 'media': {
      const started = Date.now();
      let failure: string | null = null;
      const run = node([path.join(p.repo, 'apps/cloud/laptop/media.ts'), 'pull', '--repertoire', p.repertoire, '--json-progress'], path.join(p.repo, 'apps/cloud'), (line) => {
        const m = readJson(line) as { type?: string; doneBytes?: number; totalBytes?: number; message?: string } | null;
        if (m?.type === 'progress' && typeof m.doneBytes === 'number' && typeof m.totalBytes === 'number') {
          onProgress({ doneBytes: m.doneBytes, totalBytes: m.totalBytes, etaS: eta(m.doneBytes, m.totalBytes, Date.now() - started) });
        } else if (m?.type === 'error' && typeof m.message === 'string') failure = m.message;
      });
      return { done: run.done.then((reason) => (reason === null ? null : failure ?? reason)), stop: run.stop };
    }
    case 'macWiiPair':
      return installMacWiiPair(p, log);
    case 'engine':
    case 'disk':
    case 'envLink':
    case 'remotePairing':
      return { done: Promise.resolve(`${step}: not a step the app runs`), stop: () => {} };
  }
}

/** Seconds left at the rate so far (after a few seconds of it, so the first guess isn't wild). */
export function eta(doneBytes: number, totalBytes: number, elapsedMs: number): number | null {
  if (doneBytes <= 0 || elapsedMs < 3000) return null;
  return Math.max(0, Math.round(((totalBytes - doneBytes) * elapsedMs) / doneBytes / 1000));
}

const readJson = (line: string): unknown => {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
};

/**
 * A child process in its own process group (npm starts its own children: a stop ends them all), each line of its
 * output to `onLine` (stdout) and the log. Done with null on exit 0, else its last line.
 */
function runProcess(cmd: string, args: string[], o: { cwd: string; env: NodeJS.ProcessEnv; log: (line: string) => void; onLine?: (line: string) => void }): RunningStep {
  o.log(`setup: ${path.basename(cmd)} ${args.map((a) => path.basename(a)).join(' ')} (in ${o.cwd})`);
  const child: ChildProcess = spawn(cmd, args, { cwd: o.cwd, env: o.env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let last = '';
  let stopped = false;
  const lines = (stream: NodeJS.ReadableStream | null, toLine?: (line: string) => void) => {
    let buffer = '';
    stream?.setEncoding('utf8');
    stream?.on('data', (chunk: string) => {
      buffer += chunk;
      let i: number;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, i).trim();
        buffer = buffer.slice(i + 1);
        if (!line) continue;
        if (!line.startsWith('{')) last = line;
        o.log(`setup|${line}`);
        toLine?.(line);
      }
    });
  };
  lines(child.stdout, o.onLine);
  lines(child.stderr);
  const done = new Promise<string | null>((resolve) => {
    child.once('error', (error) => resolve(error.message));
    child.once('exit', (code, signal) => resolve(stopped ? 'stopped' : code === 0 ? null : last || `exit ${code ?? signal}`));
  });
  return {
    done,
    stop: () => {
      stopped = true;
      try {
        if (child.pid) process.kill(-child.pid, 'SIGTERM');
      } catch {
        // gone already
      }
    },
  };
}

/** MacWiiPair: the pinned release downloaded, its SHA-256 checked, the app copied out of the disk image into
 * Applications, then opened for the SYNC. A download whose hash differs is deleted, never opened. */
function installMacWiiPair(p: RunPlaces, log: (line: string) => void): RunningStep {
  const abort = new AbortController();
  const done = (async (): Promise<string | null> => {
    fs.mkdirSync(p.downloads, { recursive: true });
    const dmg = path.join(p.downloads, path.basename(new URL(p.macWiiPair.url).pathname));
    const part = `${dmg}.part`;
    log(`setup: MacWiiPair from ${p.macWiiPair.url}`);
    const response = await fetch(p.macWiiPair.url, { signal: abort.signal, redirect: 'follow' });
    if (!response.ok || !response.body) return `MacWiiPair: HTTP ${response.status}`;
    const hash = createHash('sha256');
    const file = fs.createWriteStream(part);
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      hash.update(chunk);
      if (!file.write(chunk)) await new Promise((resolve) => file.once('drain', resolve));
    }
    await new Promise<void>((resolve, reject) => file.end((error?: Error | null) => (error ? reject(error) : resolve())));
    const got = hash.digest('hex');
    if (got !== p.macWiiPair.sha256) {
      fs.rmSync(part, { force: true });
      return `MacWiiPair: the download's SHA-256 is ${got.slice(0, 12)}…, not the pinned ${p.macWiiPair.sha256.slice(0, 12)}…`;
    }
    fs.renameSync(part, dmg);
    const mount = fs.mkdtempSync(path.join(p.downloads, 'mnt-'));
    const tool = (args: string[]) => new Promise<string | null>((resolve) => {
      const child = spawn(args[0]!, args.slice(1), { stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      child.stdout?.on('data', (d) => (out += d));
      child.stderr?.on('data', (d) => (out += d));
      child.once('error', (error) => resolve(error.message));
      child.once('exit', (code) => resolve(code === 0 ? null : out.trim().split('\n').at(-1) ?? `exit ${code}`));
    });
    const attached = await tool(['diskutil', 'image', 'attach', '--mountOptions', 'nobrowse', '--readOnly', '--mountPoint', mount, dmg]);
    if (attached) return `MacWiiPair: ${attached}`;
    try {
      const source = path.join(mount, p.macWiiPair.app);
      if (!fs.existsSync(source)) return `MacWiiPair: no ${p.macWiiPair.app} in the disk image`;
      const target = path.join(p.applications, p.macWiiPair.app);
      fs.rmSync(target, { recursive: true, force: true });
      const copied = await tool(['ditto', source, target]);
      if (copied) return `MacWiiPair: ${copied}`;
    } finally {
      await tool(['diskutil', 'eject', mount]);
      fs.rmSync(mount, { recursive: true, force: true });
    }
    log(`setup: MacWiiPair ${MACWIIPAIR.version} in ${p.applications}; opening it for the SYNC`);
    p.openApp(path.join(p.applications, p.macWiiPair.app));
    return null;
  })().catch((error: unknown) => (abort.signal.aborted ? 'stopped' : `MacWiiPair: ${error instanceof Error ? error.message : String(error)}`));
  return { done, stop: () => abort.abort() };
}
