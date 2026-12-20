import { createContext } from 'svelte';
import { readStored, writeStored } from './storage.ts';
import { WII } from './config.ts';
import { getConsole, getWii } from './context.ts';
import { consoleWarnings, type WarningTarget } from './logic/warnings.ts';
import { linksOf } from './logic/status.ts';

// Acknowledgements belong to this presenter, across drawer openings. They expire
// with the condition. Missing cards for the next round are a new warning.
export function createAttention() {
  const console = getConsole(), wii = getWii();
  const state = $derived(console.show.state);
  const links = $derived(linksOf(console.show.connected, console.show.showOnline, wii.linkStatus, console.cloud));
  const cards = $derived(!state ? '' : console.noCards
    ? 'round-' + (console.show.flow.intro?.round ?? state.round.number)
    : state.cards.inPlayCount === 0 && console.show.flow.scene !== 'after' ? 'empty' : '');
  const remote = $derived(wii.anyConnected
    ? wii.batteryLevel !== null && wii.batteryLevel < WII.batteryLow ? 'battery' : wii.drops >= WII.dropWarnAt ? 'drops' : ''
    : wii.linkStatus === 'lost' ? 'lost' : 'missing');
  const connection = $derived(!console.online ? 'offline' : state?.status === 'locked' ? 'locked' : links.cloud === 'down' ? 'cloud' : '');

  const issues = $derived(consoleWarnings(cards, remote, connection, console.testMode));

  function reminder(key: string, value: () => string, target: WarningTarget) {
    // A site update reloads the same tab. Do not lose acknowledgements before the
    // first snapshot, or carry them into a new tab or across devices.
    const storage = 'quina.console.' + (console.show.demo ? 'demo.' : '') + 'ack.' + key;
    let dismissed = $state(readStored(storage, true) ?? '');
    $effect(() => {
      if (!state || !console.online) return;
      if (key === 'network' && links.cloud === 'unknown') return;
      if (dismissed && value() !== dismissed) {
        dismissed = '';
        writeStored(storage, null, true);
      }
    });
    return {
      get reason() { return value(); },
      get urgent() { return issues.find(item => item.target === target)?.level === 'urgent'; },
      get title() { return issues.find(item => item.target === target)?.detail ?? ''; },
      get muted() { return !!value() && dismissed === value(); },
      get pending() { return !!value() && dismissed !== value(); },
      toggle() {
        dismissed = dismissed === value() ? '' : value();
        writeStored(storage, dismissed || null, true);
      },
    };
  }
  const sold = reminder('cards', () => cards, 'entered');
  const controller = reminder('wii', () => remote, 'equipment');
  const network = reminder('network', () => connection, 'connections');
  const pending = $derived(issues.filter(issue => {
    if (issue.target === 'entered') return sold.pending;
    if (issue.target === 'connections') return network.pending;
    return controller.pending;
  }));
  return {
    sold, controller, network,
    get pending() { return pending; },
    get count() { return pending.length; },
    get urgent() { return pending.some(issue => issue.level === 'urgent'); },
    get summary() { return pending.map(issue => issue.label).join('. '); },
    get active() {
      return pending.find(issue => issue.duringPlay && issue.level === 'urgent') ?? pending.find(issue => issue.duringPlay);
    },
  };
}

export type Reminder = ReturnType<typeof createAttention>['sold'];
export const [getAttention, setAttention] = createContext<ReturnType<typeof createAttention>>();
