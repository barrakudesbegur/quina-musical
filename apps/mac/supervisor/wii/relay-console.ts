// The supervisor as the Wii remote's console (D325, D361): on the supervisor's relay socket (SUPERVISOR_CLIENT_ID, an admin
// on this laptop), it keeps what the console's model keeps for the remote (the show's state, the Game plan, who is
// connected) and does what the console does for it: works out the default action as the console draws it (with no pad
// of its own: the supervisor has no screen; a pad open on a console, the tablet's, is A's there: `padPress`, Q34), and
// when it last changed to another step (one press is one step: A and ⏭ wait for it to settle, DefaultSettle), sends
// the commands, keeps D234's mirror of the two-level buttons and its own-vs-other rule, and hears the refusals the lock
// explains. wii/session.ts runs the remote on top of it.
import {
  PROTOCOL_VERSION,
  SUPERVISOR_CLIENT_ID,
  checkGamePlan,
  newReqId,
  remoteStatusMessage,
  type CommandRejected,
  type CommandVia,
  type RelayClients,
  type RemoteStatus,
  type ShowState,
  type TwoLevelButton,
} from '@quina/protocol';
import { CONSOLE, WII } from '../../../console/config.ts';
import { DefaultSettle, defaultAction, defaultStep, type Act, type DefaultAction } from '../../../console/logic/default-action.ts';
import { canSend, controlsModel } from '../../../console/logic/scene.ts';
import { isOnline } from '../../../console/logic/status.ts';
import { LockPresses, consoleIds, heldByOther, isLockRefusal, isOwnId, type LockSource } from '../../../console/logic/two-level-lock.ts';
import { padElsewhere } from '../../../console/logic/pad-open.ts';
import type { WiiHost } from '../../../console/wii/session.ts';
import { flowOf, type AnyCommandArgs, type AnyCommandName } from '../../../../packages/ui/flow.ts';
import type { GamePlan } from '../../../../packages/ui/plan.ts';
import type { RelayClient, RelayListener } from '../relay-client.ts';

/** How many of its own commands' reqIds it remembers, to tell its refusals from other consoles'. */
const SENT_KEPT = 32;
/** Starts every reqId it sends, as a console's starts with its device label (ui/client's reqPrefix), so a reqId names
 * the remote as its sender. */
export const REQ_PREFIX = 'Comandament';

/** A command it sent, as the activity log keeps it. */
export interface SentCommand {
  cmd: string;
  reqId: string;
  fields: Record<string, unknown>;
}

export class RelayConsole implements WiiHost, RelayListener {
  private relay: RelayClient | null = null;
  private unlisten: (() => void) | null = null;
  private connected = false;
  private current: ShowState | null = null;
  private plan: GamePlan | null = null;
  private clients: RelayClients['clients'] = [];
  private readonly presses = new LockPresses();
  /** Its commands' reqIds, oldest first. */
  private readonly sent = new Set<string>();
  /** The mirror's `twoLevelHold` presses sent (reqId → button), so a `busy` refusal says the hold isn't ours. */
  private readonly twoLevelSent = new Map<string, TwoLevelButton>();
  private readonly log: (line: string) => void;
  /** One press is one step: when the default action last changed to another step, noted as each snapshot arrives. */
  private readonly settle = new DefaultSettle(CONSOLE.defaultSettleMs);
  /** The socket's hello is done (the session republishes its remote then). */
  onOpen: () => void = () => {};
  /** A refusal the lock explains, of one of its commands (the session rumbles «no»). */
  onLockRefusal: (reqId: string) => void = () => {};
  /** How the commands it sends now were given, at the end of their reqIds (newReqId's via, the activity log's): the
   * remote's, but while a media key is being applied (SupervisorRemote.mediaKey). */
  via: CommandVia = 'wii';
  /** Each command that left (the activity log). */
  onSent: (sent: SentCommand) => void = () => {};

  constructor(log: (line: string) => void) {
    this.log = log;
  }

  /** The supervisor's relay socket, while the show runs; null when it stops. */
  use(relay: RelayClient | null): void {
    if (relay === this.relay) return;
    this.unlisten?.();
    this.unlisten = null;
    this.closed();
    this.relay = relay;
    if (relay) this.unlisten = relay.listen(this);
  }

  // ---- RelayListener --------------------------------------------------------------------------------------------

  open(): void {
    this.connected = true;
    this.onOpen();
  }

  closed(): void {
    this.connected = false;
    this.current = null;
    this.clients = [];
  }

  message(m: Record<string, unknown>): void {
    if (m.v !== PROTOCOL_VERSION) return;
    switch (m.type) {
      case 'state':
        this.current = m as unknown as ShowState;
        this.noteDefault();
        return;
      case 'relay.plan': {
        const check = m.plan == null ? null : checkGamePlan(m.plan);
        this.plan = check?.ok ? check.plan : null;
        this.noteDefault();
        return;
      }
      case 'relay.clients':
        if (Array.isArray(m.clients)) this.clients = m.clients as RelayClients['clients'];
        return;
      case 'command.rejected':
        this.rejected(m as unknown as CommandRejected);
    }
  }

  // ---- WiiHost --------------------------------------------------------------------------------------------------

  /** The show's clock: the engine runs on this laptop, on its wall clock. */
  now(): number {
    return Date.now();
  }

  state(): ShowState | null {
    return this.current;
  }

  defaultAction(): DefaultAction | null {
    const state = this.current;
    const flow = flowOf(state);
    const input = { state, flow, online: this.online() };
    return defaultAction({
      state,
      flow,
      nowMs: this.now(),
      plan: this.plan,
      nextEnabled: controlsModel(input).next.byDefault,
      can: (cmd) => canSend(cmd, input),
      padElsewhere: padElsewhere(state, (id) => isOwnId(id, SUPERVISOR_CLIENT_ID)),
    });
  }

  defaultSettled(): boolean {
    return this.settle.settled(defaultStep(this.defaultAction()), this.now());
  }

  shake(): boolean {
    return this.current?.game.remoteShake ?? WII.shakeOn;
  }

  act: Act = <C extends AnyCommandName>(cmd: C, ...args: AnyCommandArgs<C>): string | null => {
    // As the console's client sends it (packages/ui/client/show-client.ts).
    const reqId = newReqId(REQ_PREFIX, this.via);
    const fields = (args[0] ?? {}) as Record<string, unknown>;
    if (!this.relay?.send({ ...fields, v: PROTOCOL_VERSION, type: 'cmd', cmd, reqId })) {
      this.log(`remote: ${cmd} not sent (no relay)`);
      return null;
    }
    try {
      this.onSent({ cmd, reqId, fields });
    } catch {
      // The activity log never stops a command.
    }
    this.sent.add(reqId);
    for (const old of this.sent) {
      if (this.sent.size <= SENT_KEPT) break;
      this.sent.delete(old);
    }
    return reqId;
  };

  twoLevelPress(button: TwoLevelButton, source: LockSource): void {
    const command = this.presses.press(button, source, this.now());
    if (!command) return;
    const reqId = this.act('twoLevelHold', command);
    if (reqId === null) return;
    this.twoLevelSent.set(reqId, button);
    for (const old of this.twoLevelSent.keys()) {
      if (this.twoLevelSent.size <= 8) break;
      this.twoLevelSent.delete(old);
    }
  }

  twoLevelRelease(button: TwoLevelButton, source: LockSource): void {
    const command = this.presses.release(button, source, this.now());
    if (command) this.act('twoLevelHold', command);
  }

  twoLevelReleaseAll(source: LockSource): void {
    for (const command of this.presses.releaseAll(source, this.now())) this.act('twoLevelHold', command);
  }

  heldElsewhereNow(button: TwoLevelButton): boolean {
    const own = { clientId: SUPERVISOR_CLIENT_ID, presses: this.presses.presses, consoles: consoleIds(this.clients) };
    return heldByOther(this.current?.twoLevelHeld, button, own, this.now(), CONSOLE.lock) !== null;
  }

  publish(status: RemoteStatus): void {
    this.relay?.send(remoteStatusMessage(status));
  }

  // ----

  /** The default action's step as this snapshot makes it: its changes start the wait of one press, one step. */
  private noteDefault(): void {
    this.settle.see(defaultStep(this.defaultAction()), this.now());
  }

  /** Commands reach the engine: the socket is open and the show is on the relay (as the console's `online`). */
  private online(): boolean {
    return isOnline(this.connected, this.clients.some((c) => c.role === 'show'));
  }

  private rejected(r: CommandRejected): void {
    if (r.reqId === null) return;
    // D234: its press of a two-level button lost to another console's: the hold isn't ours.
    const lost = r.cmd === 'twoLevelHold' ? this.twoLevelSent.get(r.reqId) : undefined;
    if (lost && isLockRefusal(r)) {
      this.presses.lose(lost);
      return;
    }
    if (!this.sent.has(r.reqId)) return;
    if (isLockRefusal(r)) return this.onLockRefusal(r.reqId);
    this.log(`remote: ${r.cmd ?? '?'} refused (${r.reason}${r.detail ? `: ${r.detail}` : ''})`);
  }
}
