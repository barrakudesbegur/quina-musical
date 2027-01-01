<!--
  Parlem or Aguanta (the Consola-Joc board): the generic TwoLevelButton (packages/ui/components, A3) with the engine's
  side. Its look is the preset (actions.ts: ACTIONS.hold, ACTIONS.stay; the strip in the top's own palette, D-k), its
  state comes from the show: a tap is the first level, holding past CONSOLE.escalateHoldMs the second
  (logic/hold-modes.ts decides what each sends). Parlem → Pausa; Aguanta → Suspens, landing when let go. An open
  Suspens pulses with its auto-release countdown (hook suspense-hold).
  With a Wii remote connected: Parlem −+ (a tap) and Pausa −+ held; Aguanta B held, Suspens B + A held at the strip's
  right end (D144, D147), after the shake «×3 / » while the shake is switched on (D148, D-j), until a Suspens is open.
  During Pausa this same control shows the elapsed time and the resume action on its moving zigzag.
  Hide the switch and strip until the pause ends. The held button keeps pointer capture until release.
  While its Hold is on in play, how long it has been on («2:19») shows in its top-left corner, placed absolutely (no
  layout shift); a tap on it again ends the Hold, as «Reprèn» did (the user's F39: the «En espera» panel went). Only in
  play: a Check's, a Celebration's or the Break's own Parlem has no start time in the state.
  The lock mirror (D234, logic/two-level-lock.ts): every press and let-go of this button here, and of its Wii keys
  (wii/session.ts), tells the engine (`twoLevelHold`); while another console holds it (`twoLevelHeld`), this
  one shows it locked: disabled, the padlock, «la manté <console>» as its note, no pattern (ANIMATIONS.md ›
  hold-locked-elsewhere). The same, in play, on the button of the Hold that another console's open pad keeps on (Q33:
  the tablet's claim pad holds the round in Aguanta; logic/hold-modes.ts padLockedMode): «la manté Tauleta» until the pad
  closes, while the other button still switches the Hold. Meanwhile Aguanta never reaches Suspens (the engine refuses it,
  `padOpen`: its let-go would land a song) and says «teclat obert a Tauleta», as the greyed «Següent» does.
  «Anunci» (the user, 5 Dec 2026, logic/announce.ts): Parlem carries the chime switch on its top-left corner (the DS
  Switch, small: the bell and its track; TwoLevelButton's `corner`, beside the button, never in it), the engine's one
  switch (`setAnnounce`), on by default outside a round. On, the button reads «Anunci» with the bell and its tap that
  turns Parlem on rings the chime; the icon and the word roll between the two (`rolling`, ANIMATIONS.md › Console
  `announce-switch`). Aguanta keeps the switch's row clear too (`cornerRow`), so the pair's words line up. While the
  chime rings the bell swings (`swing`, `announce-ring`), and a tap turns Parlem off as ever, the engine fading the chime
  out (the user, 7 Dec 2026: "i should be able to toggle off at any point, even before the chime finihes"). The switch
  is locked with the button (D234, Q33).
-->
<script lang="ts">
  import { formatCountdown } from '../../../packages/rules/time.ts';
  import { CONSOLE } from '../config.ts';
  import { getConsole, getWii } from '../context.ts';
  import { elapsedSec, suspenseCountdown } from '../logic/countdown.ts';
  import { modeCommand, secondLevel, type HoldMode } from '../logic/hold-modes.ts';
  import { announceView } from '../logic/announce.ts';
  import { LOCK_BUTTON } from '../logic/two-level-lock.ts';
  import type { TwoLevelAction } from '../../../packages/ui/components/hold/two-level.ts';
  import { S } from '../strings.ts';
  import { ACTIONS, WII, asDefault } from '../actions.ts';
  import TwoLevelButton from '../../../packages/ui/components/TwoLevelButton.svelte';
  import Switch from '../../../packages/ui/components/Switch.svelte';

  interface Props {
    mode: HoldMode;
    testId?: string;
    /** The Hold in progress, if any (its mode shows pressed). */
    active: HoldMode | null;
    enabled: boolean;
  }

  let { mode, active, enabled, testId }: Props = $props();

  const model = getConsole();
  const wii = getWii();
  /** Locked here, by whom: a hold on another console (D234), else another console's open pad (Q33). */
  const lock = $derived(model.holdLock(mode));
  const lockedBy = $derived(lock?.by ?? null);
  /** Parlem's chime switch («Anunci»): Parlem's only. */
  const checkTalk = $derived(mode === 'talk' && (model.show.flow.scene === 'check' || !!model.pad) && (model.show.flow.check?.kind ?? model.claimKind) !== 'standing');
  const announce = $derived(mode === 'talk' && !checkTalk ? announceView({ state: model.show.state, canSet: model.can('setAnnounce'), locked: lock !== null }) : null);
  const preset = $derived(mode === 'stay' ? ACTIONS.stay : announce?.on ? ACTIONS.announce : ACTIONS.hold);

  const level2 = $derived(
    secondLevel(mode, {
      paused: model.show.flow.pause !== null,
      suspenseOpen: model.controls.suspense.open,
      canPause: model.can('pause'),
      canSuspense: model.controls.suspense.enabled,
    }),
  );
  const resuming = $derived(mode === 'talk' && level2.on);
  const face = $derived(resuming ? asDefault(ACTIONS.pauseEnd, model.defaultAction?.control === 'endPause') : preset);
  const button = $derived(LOCK_BUTTON[mode]);
  // Usable when either level is: the first one (hold), or leaving the second (a tap while it's on).
  const usable = $derived(model.online && (enabled || level2.on || level2.canEnter));
  const countdown = $derived(model.online && mode === 'stay' && level2.on && model.show.state ? suspenseCountdown(model.show.state, model.show.now) : null);
  /** The pause has its own clock even when a Hold is already active. */
  const elapsed = $derived.by(() => {
    if (!model.online) return null;
    const pause = model.show.flow.pause;
    if (resuming && pause) {
      const clock = formatCountdown(elapsedSec(pause.sinceMs, model.show.now));
      return { text: clock, label: S.pause.elapsed(clock) };
    }
    const state = model.show.state;
    if (!state || state.scene !== 'play' || !state.hold || active !== mode || level2.on) return null;
    const clock = formatCountdown(elapsedSec(state.hold.sinceMs, model.show.now));
    return { text: clock, label: S.cluster.elapsed[mode](clock) };
  });
  /** The hold reached Suspens and the finger is still down. */
  let escalated = $state(false);
  const note = $derived.by(() => {
    if (resuming) return null;
    if (lockedBy !== null) return S.cluster.heldElsewhere(lockedBy);
    // Q33: no Suspens while another console's pad is open; Aguanta says why, as the greyed «Següent» does.
    if (mode === 'stay' && model.padOpenBy !== null && model.show.flow.scene === 'play' && !level2.on) return S.cluster.padOpenElsewhere(model.padOpenBy);
    if (mode === 'stay' && level2.on) return escalated ? S.cluster.suspenseOpen : S.cluster.suspenseTap;
    return active === mode ? S.cluster.activeNote : preset.note;
  });
  /** The strip's keys: Pausa's always; Suspens's until it's open, with the shake first while it's on (D148). */
  const stripWii = $derived(mode === 'talk' ? WII.pause : level2.on ? null : wii.shake ? { keys: ['shake'] as const, size: 'sm' as const, or: WII.suspense } : WII.suspense);

  function act(action: TwoLevelAction): void {
    if (action === 'escalate') escalated = true;
    if (action === 'release') escalated = false;
    // Read the current state for each action: a tap acts on what is on now.
    const command = modeCommand(mode, action, active, level2);
    // No command when its level isn't allowed now (a tap while only the second level could be entered).
    if (!command || (command.cmd === 'hold' && !enabled)) return;
    if (command.cmd === 'hold') model.act('hold', command.args);
    else if (command.cmd === 'pause') model.act('pause', command.args);
    else model.act('suspense', command.args);
  }
</script>

{#snippet talkSwitch()}
  <Switch size="s" layout="track" icon="cycle" label="Auto" note="Torna a Parlem entre cançons"
    checked={model.show.state?.game.checkTalkAuto !== false} disabled={!model.can('setGame')}
    data-testid="check-talk-auto" onchange={(checkTalkAuto) => model.act('setGame', { checkTalkAuto })} />
{/snippet}

{#snippet chimeSwitch()}
  <Switch
    size="s"
    layout="track"
    icon={ACTIONS.announce.icon}
    label={S.cluster.chime}
    note={S.cluster.chimeNote}
    checked={announce?.on === true}
    disabled={announce?.enabled !== true}
    data-testid="chime-switch"
    onchange={(on) => model.act('setAnnounce', { on })}
  />
{/snippet}

<TwoLevelButton
  {...face}
  data-testid={testId ?? (resuming ? 'end-pause' : undefined)}
  iconPlacement="top"
  {note}
  level2={resuming ? null : { ...preset.level2, wii: stripWii }}
  lead={S.cluster.holdFor}
  active={resuming ? 1 : level2.on ? 2 : active === mode ? 1 : null}
  canEscalate={level2.canEnter}
  disabled={lockedBy !== null || (resuming ? !model.can('pause') : !usable)}
  holdMs={CONSOLE.escalateHoldMs}
  badge={lock ? { icon: 'lock', label: lock.why === 'held' ? S.cluster.heldElsewhereLong(lock.by) : S.cluster.padHeldLong(lock.by) } : null}
  {elapsed}
  timer={countdown ? S.cluster.suspenseAutoRelease(countdown.secondsLeft) : null}
  pulse={mode === 'stay' && level2.on ? (countdown ? 1 - countdown.remaining : 0) : null}
  corner={checkTalk ? talkSwitch : announce ? chimeSwitch : null}
  cornerRow={mode === 'stay'}
  showCorner={!resuming}
  rolling={!resuming}
  swing={!resuming && announce?.on && announce.ringing ? announce.swingMs : null}
  data-mode={mode}
  data-announce={(!resuming && announce?.on) || undefined}
  data-ringing={(!resuming && announce?.ringing) || undefined}
  ontap={() => act('tap')}
  onescalate={() => act('escalate')}
  onrelease={() => act('release')}
  onpress={() => model.twoLevelPress(button, 'touch')}
  onletgo={() => model.twoLevelRelease(button, 'touch')}
/>
