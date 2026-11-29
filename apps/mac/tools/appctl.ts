// appctl: the supervisor's socket from a terminal, for agents and tests (plan §1.4).
//   node apps/mac/tools/appctl.ts [--home <dir>] view [--summary]
//   node apps/mac/tools/appctl.ts [--home <dir>] cmd '<AppCommand JSON>'        prints the ack; exit 1 when refused
//   node apps/mac/tools/appctl.ts [--home <dir>] wait-for-state <name|code> [--timeout <s>]   exit 1 on timeout
//   node apps/mac/tools/appctl.ts [--home <dir>] send '<message JSON>'           a raw message, as Swift would send one
//   node apps/mac/tools/appctl.ts [--home <dir>] watch [--summary]              every view and notification until ^C
// The home is the supervisor's (~/Library/Application Support/Quina unless named).
import path from 'node:path';
import type { AppCommand, AppInbound, AppOutbound, AppView } from '@quina/protocol';
import { connectApp, defaultHome, viewIs } from './app-client.ts';

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
};
const has = (name: string): boolean => {
  const i = args.indexOf(name);
  if (i >= 0) args.splice(i, 1);
  return i >= 0;
};
const home = path.resolve(flag('--home') ?? defaultHome());
const timeoutS = Number(flag('--timeout') ?? 60);
const summary = has('--summary');
const [verb, arg] = args;

/** The view in a few lines: the state, the header, the steps, the banners, the lights, the windows. */
export function summarize(v: AppView): string {
  const e = v.estat;
  const lines = [
    `${v.code} ${v.state} · ${v.subtitle} · icon ${v.icon.badge}${v.icon.title ? ` (${v.icon.title})` : ''}`,
    `  ${e.header.title}${e.header.note ? ` — ${e.header.note}` : ''}${e.header.since ? ` (${e.header.since})` : ''}`,
    `  toolbar: ${v.toolbar.primary.title}${v.toolbar.primary.enabled ? '' : ' (off)'}`,
  ];
  for (const g of e.steps) for (const s of g.steps) lines.push(`  [${s.state}] ${s.name}${s.detail ? ` — ${s.detail}` : ''}`);
  for (const b of e.banners) lines.push(`  ${b.level.toUpperCase()} ${b.title}${b.action ? ` [${b.action.title}]` : ''}`);
  for (const l of e.lights) lines.push(`  ${l.name}: ${l.word}${l.message ? ` · ${l.message}` : ''}`);
  for (const r of e.game?.rows ?? []) lines.push(`  ${r.label}: ${r.value}`);
  for (const w of v.windows) lines.push(`  window ${w.id}: ${w.url}`);
  return lines.join('\n');
}

const print = (m: AppOutbound) => {
  if (m.type === 'view') console.log(summary ? `#${m.seq}\n${summarize(m.view)}` : JSON.stringify(m));
  else console.log(JSON.stringify(m));
};

async function main(): Promise<number> {
  if (!verb || !['view', 'cmd', 'wait-for-state', 'send', 'watch'].includes(verb)) {
    console.error('usage: appctl [--home <dir>] view [--summary] | cmd <json> | wait-for-state <state> [--timeout <s>] | send <json> | watch [--summary]');
    return 2;
  }
  const app = await connectApp(home);
  const first = await app.untilView(() => true);
  switch (verb) {
    case 'view':
      console.log(summary ? summarize(first) : JSON.stringify(first, null, 2));
      break;
    case 'cmd': {
      const ack = await app.cmd(JSON.parse(arg ?? '') as AppCommand);
      console.log(JSON.stringify(ack));
      app.close();
      return ack.ok ? 0 : 1;
    }
    case 'wait-for-state':
      try {
        const v = await app.untilView((x) => viewIs(x, arg ?? ''), timeoutS * 1000);
        console.log(summarize(v));
      } catch {
        console.error(`appctl: still ${app.view()?.code} ${app.view()?.state} after ${timeoutS} s (waiting for ${arg})`);
        app.close();
        return 1;
      }
      break;
    case 'send':
      app.send(JSON.parse(arg ?? '') as AppInbound);
      // The supervisor answers no raw message; give it a moment to read this one before the socket closes.
      await new Promise((r) => setTimeout(r, 300));
      break;
    case 'watch':
      print({ type: 'view', v: 1, seq: 0, view: first });
      app.onMessage(print);
      await app.closed;
      return 0;
  }
  app.close();
  return 0;
}

process.exitCode = await main();
