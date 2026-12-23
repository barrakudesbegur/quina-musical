// Ask Codex's audio model to listen to a file and answer a question about it, on the ChatGPT sign-in the Codex app
// already has. `codex exec` takes images only, so this speaks to `codex app-server` (JSON lines over stdio), whose
// `localAudio` input reaches a model that lists audio.
//
//   node tools/listen/astra.ts [--effort low] [--schema FILE.json] "question" clip.wav [clip2.wav …]
//
// It listens and nothing else: a throwaway read-only thread in an empty folder, no approvals. A run that used a tool is
// refused (it may have read the samples with a script instead of hearing them), so an answer always comes from the ears.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';

export const MODEL = 'gpt-6.3-astra';
const CODEX = ['/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex', '/Applications/Codex.app/Contents/Resources/codex-cli/bin/codex'];
const INSTRUCTIONS = 'You are a careful listener. Answer only from what you hear in the attached audio. Never use tools, run commands or open files. If you cannot hear the audio, say exactly CANNOT HEAR.';
/** Items a listening turn may hold; any other is a tool. */
const ALLOWED = new Set(['userMessage', 'agentMessage', 'reasoning', 'hookPrompt']);

export interface Heard {
  text: string;
  tokens: { input: number; output: number; reasoning: number };
  seconds: number;
}

export interface ListenOptions {
  effort?: string;
  /** JSON Schema the answer must follow. */
  schema?: unknown;
  timeoutMs?: number;
}

type Message = { id?: number; method?: string; params?: Record<string, any>; result?: Record<string, any>; error?: { message: string } };

function codexPath(): string {
  const found = [process.env.CODEX_BIN, ...CODEX].find((p) => p && fs.existsSync(p));
  if (!found) throw new Error('Codex not found: install the ChatGPT or Codex app, or set CODEX_BIN');
  return found;
}

/** The model hears `files` in order, then reads `question`. */
export async function listen(question: string, files: readonly string[], { effort = 'low', schema, timeoutMs = 300_000 }: ListenOptions = {}): Promise<Heard> {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'listen-'));
  const child = spawn(codexPath(), ['app-server'], { cwd, stdio: ['pipe', 'pipe', 'ignore'] });
  const began = performance.now();
  const waiting = new Map<number, (m: Message) => void>();
  let next = 0;
  let text = '';
  const tokens = { input: 0, output: 0, reasoning: 0 };
  let finish: (error?: Error) => void = () => {};
  const done = new Promise<void>((resolve, reject) => {
    finish = (error) => (error ? reject(error) : resolve());
  });
  done.catch(() => {});
  const send = (message: object) => child.stdin.write(JSON.stringify(message) + '\n');
  const call = (method: string, params: object) => new Promise<Record<string, any>>((resolve, reject) => {
    const id = ++next;
    waiting.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result ?? {})));
    send({ id, method, params });
  });
  createInterface({ input: child.stdout }).on('line', (line) => {
    let m: Message;
    try {
      m = JSON.parse(line) as Message;
    } catch {
      return;
    }
    if (m.id != null && !m.method) return waiting.get(m.id)?.(m);
    // Anything the server asks for (an approval, a tool) is refused.
    if (m.id != null) return void send({ id: m.id, error: { code: -32000, message: 'listening only' } });
    const p = m.params ?? {};
    if (m.method === 'item/started' && !ALLOWED.has(p.item?.type)) finish(new Error(`it used a tool (${p.item?.type}) instead of listening`));
    if (m.method === 'item/completed' && p.item?.type === 'agentMessage') text = p.item.text;
    if (m.method === 'thread/tokenUsage/updated') {
      const t = p.tokenUsage?.total ?? {};
      Object.assign(tokens, { input: t.inputTokens ?? 0, output: t.outputTokens ?? 0, reasoning: t.reasoningOutputTokens ?? 0 });
    }
    if (m.method === 'error' && !p.willRetry) finish(new Error(p.error?.message ?? 'the turn failed'));
    if (m.method === 'turn/completed') finish(p.turn?.status === 'failed' ? new Error(p.turn.error?.message ?? 'the turn failed') : undefined);
  });
  child.on('exit', (code) => finish(new Error(`codex app-server ended (${code})`)));
  const timer = setTimeout(() => finish(new Error('no answer in time')), timeoutMs);
  try {
    const run = (async () => {
      await call('initialize', { clientInfo: { name: 'listen', title: null, version: '1' }, capabilities: null });
      send({ method: 'initialized' });
      const { thread } = await call('thread/start', { model: MODEL, cwd, approvalPolicy: 'never', sandbox: 'read-only', ephemeral: true, baseInstructions: INSTRUCTIONS, config: { web_search: 'disabled' } });
      await call('turn/start', {
        threadId: thread.id, effort, ...(schema ? { outputSchema: schema } : {}),
        input: [...files.map((file) => ({ type: 'localAudio', path: path.resolve(file) })), { type: 'text', text: question, text_elements: [] }],
      });
    })();
    await Promise.race([run.then(() => done), done]);
  } finally {
    clearTimeout(timer);
    child.kill();
    fs.rmSync(cwd, { recursive: true, force: true });
  }
  if (/CANNOT HEAR/.test(text)) throw new Error('the model says it cannot hear the audio');
  return { text, tokens, seconds: (performance.now() - began) / 1000 };
}

export interface RateWindow { usedPercent: number; windowDurationMins: number; resetsAt?: number | null }

/** The sign-in's quota, as Codex counts it. */
export async function rateLimits(): Promise<{ primary?: RateWindow | null; secondary?: RateWindow | null }> {
  const child = spawn(codexPath(), ['app-server'], { stdio: ['pipe', 'pipe', 'ignore'] });
  const send = (message: object) => child.stdin.write(JSON.stringify(message) + '\n');
  const timer = setTimeout(() => child.kill(), 20_000);
  try {
    send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'listen', title: null, version: '1' }, capabilities: null } });
    for await (const line of createInterface({ input: child.stdout })) {
      const m = JSON.parse(line) as Message;
      if (m.error) throw new Error(m.error.message);
      if (m.id === 1) {
        send({ method: 'initialized' });
        send({ id: 2, method: 'account/rateLimits/read' });
      }
      if (m.id === 2) return m.result?.rateLimits ?? {};
    }
    throw new Error('codex app-server said nothing about the quota');
  } finally {
    clearTimeout(timer);
    child.kill();
  }
}

if (import.meta.main) {
  const { values, positionals: [question, ...files] } = parseArgs({ allowPositionals: true, options: { effort: { type: 'string' }, schema: { type: 'string' } } });
  if (!question || !files.length) throw new Error('usage: node tools/listen/astra.ts [--effort low] [--schema FILE] "question" clip.wav …');
  const heard = await listen(question, files, { effort: values.effort, schema: values.schema ? JSON.parse(fs.readFileSync(values.schema, 'utf8')) : undefined });
  console.log(heard.text);
  console.error(`${heard.seconds.toFixed(0)} s · ${heard.tokens.input} tokens in, ${heard.tokens.output} out (${heard.tokens.reasoning} reasoning)`);
}
