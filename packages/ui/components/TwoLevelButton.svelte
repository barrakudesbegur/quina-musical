<!--
  A3 · TwoLevelButton: a button whose tap is level 1 and whose hold escalates to level 2, shown as a strip at its foot
  (components-v2.md § 2 › A3, with the 27 Nov comments). The console's Parlem → Pausa and Aguanta → Suspens, and the
  Throw's two buttons («Llançament», «Tempesta»: a tap starts, stops or resumes; the hold restarts from the hook).

  It knows nothing of the game: a preset gives its look (`color`, `pattern`, `icon`, `label`,
  `sub`, `note`, `wii`, and `level2`: the strip's words, icon and keys), and the app's thin wrapper gives its state
  and gets its gestures: `active` (null, 1 or 2: which level is on), `canEscalate`, `disabled`, and `ontap`,
  `onescalate` (the hold crossed `holdMs`, finger still down), `onrelease` (an escalated press ended); `onpress` and
  `onletgo` say when any press starts and ends (let go, or taken away: cancelled, blurred, disabled, the page hidden,
  unmounted), whatever it turns out to be (the console's lock mirror, D234).

  The look of each state (R3, D-k, #14, #17–#23):
  - off: the body in its palette, no pattern; the strip pale (its palette's `pale`), «mantén» before its words;
  - level 1 on: the body sunk (aria-pressed), its `pattern` (stripes) panning;
  - escalating: the strip fills with light left to right (hook escalate-hold), clipped to the strip;
  - level 2 on: the strip fills with the button's full colour (its palette's `solid`), no pattern, its words white
    Londrina capitals with the ink outline; the body sunk, panning its `pattern` (28 Nov, the board's look). `badge`
    means the button is locked (the padlock: Parlem locked on during a Pausa, or a button held on another console):
    a bare icon in its top-left corner, no frame, at half opacity, or, on a button with a corner row (below), in its
    icon's place (that corner is the control's); locked on, the body pans the zigzag, never the stripes (#23, 2b853e91);
  - `elapsed`: how long its level 1 has been on («2:19»), a small pill beside the icon, on its left, centred on it
    (the console's Parlem and Aguanta, F39; in the top-left corner before that corner held Parlem's chime switch, 5 Dec
    2026), absolutely placed so neither the icon nor the words move when it comes;
  - `level2={null}`: no strip; the hold's light sweeps the whole body (the last round's top row);
  - `corner` (5 Dec 2026): a control of its own over the body's top-left corner, the corner inset from both edges (the
    console's chime Switch on Parlem). It is drawn beside the <button>, never inside it (no control in a control): the
    two share a box (`.two-level-host`), the corner rides the face down when it sinks, and the body keeps one row clear
    for it at its top. `cornerRow` keeps that row clear on a button with no control there (Aguanta beside Parlem: their
    words line up);
  - `rolling`: a new icon and label roll in (RollingIcon, RollingNumber: ANIMATIONS.md › `rolling-swap`), the console's
    Parlem turning into «Anunci» and back; `swing` (ms): the icon swings like a hand bell, once over that long
    (`button-swing`), while «Anunci»'s chime rings.
  `pulse` (0..1) makes the strip pulse while level 2 is on, faster towards 1 (hook suspense-hold); `timer` is the
  strip's countdown text; `busy` steps Button's three dots
  after the label (a level that runs by itself: «Destapant…»); `children`, free content under the note (the Check's
  «Destapa» carries the next song, D368). Structure as Button's
  (button.css): the <button> is `ds-pushable`, `.button__piece` (`ds-piece`) sinks.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import ElapsedPill from './ElapsedPill.svelte';
  import Icon from '../icons/Icon.svelte';
  import { CA } from '../i18n/ca.ts';
  import { holdSounds } from '../sounds/touch.ts';
  import RollingIcon from './RollingIcon.svelte';
  import RollingNumber from './RollingNumber.svelte';
  import { HoldGesture } from './hold/gesture.svelte.ts';
  import { TWO_LEVEL_IDLE, twoLevel, twoLevelProgress, type TwoLevelState } from './hold/two-level.ts';
  import { useDs } from './providers.ts';
  import type { ButtonColor, ButtonSize, IconName, Level2, Pattern, Ring, UiSound, WiiKeySpec } from './types.ts';
  import './button.css';
  import './two-level.css';

  type Props = Omit<HTMLButtonAttributes, 'children' | 'class' | 'disabled' | 'aria-pressed'> & {
    color?: ButtonColor;
    size?: ButtonSize;
    pattern?: Pattern;
    ring?: Ring | null;
    icon?: IconName | null;
    iconPlacement?: 'start' | 'top';
    label: string;
    /** A second line under the label (Button's `sub`: a Throw's «de blat de moro»). */
    sub?: string | null;
    note?: string | null;
    wii?: WiiKeySpec | null;
    level2?: Level2 | null;
    /** The strip's small lead-in while idle («mantén»). */
    lead?: string | null;
    active?: 1 | 2 | null;
    canEscalate?: boolean;
    disabled?: boolean;
    holdMs?: number;
    badge?: { icon: IconName; label: string } | null;
    /** How long level 1 has been on, shown in the top-left corner: `text` drawn («2:19»), `label` spoken. */
    elapsed?: { text: string; label: string } | null;
    timer?: string | null;
    pulse?: number | null;
    /** What the hold does, for screen readers; by default «Mantén premut per passar a <level 2>». */
    how?: string | null;
    /** Something runs by itself: Button's three dots step after the label. */
    busy?: boolean;
    /** Free content in the body, under the note. */
    children?: Snippet;
    /** A control of its own on the body's top-left corner, beside the <button> (never inside it). */
    corner?: Snippet | null;
    /** Hide the corner and reclaim its space without remounting a held button. */
    showCorner?: boolean;
    /** Keeps the corner control's row clear at its top, with no control there (a button beside one that has it). */
    cornerRow?: boolean;
    /** A new icon and label roll in (`rolling-swap`). */
    rolling?: boolean;
    /** The icon swings like a hand bell, once over this many ms (`button-swing`); null: still. */
    swing?: number | null;
    /** The press's touch sound; the escalation plays `holdDone` (holdSounds). */
    sound?: UiSound | null;
    ontap?: () => void;
    onescalate?: () => void;
    onrelease?: () => void;
    /** A press started (finger or key down); `onletgo` always follows, after the press's own actions. */
    onpress?: () => void;
    /** The press ended: let go, or taken away. */
    onletgo?: () => void;
    class?: string;
    element?: HTMLButtonElement;
  };

  let {
    color = 'grey',
    size = 'm',
    pattern = 'none',
    ring = null,
    icon = null,
    iconPlacement = 'start',
    label,
    sub = null,
    note = null,
    wii = null,
    level2 = null,
    lead = null,
    active = null,
    canEscalate = true,
    disabled = false,
    holdMs = 800,
    badge = null,
    elapsed = null,
    timer = null,
    pulse = null,
    how = null,
    busy = false,
    children,
    corner = null,
    showCorner = true,
    cornerRow = false,
    rolling = false,
    swing = null,
    sound = 'big',
    ontap,
    onescalate,
    onrelease,
    onpress,
    onletgo,
    class: className = '',
    element = $bindable(),
    ...rest
  }: Props = $props();

  const uid = $props.id();
  const { wii: Wii } = useDs();
  const sounds = holdSounds(() => sound ?? 'big');
  const config = () => ({ holdMs, canEscalate });

  const hold = new HoldGesture<TwoLevelState>({
    idle: TWO_LEVEL_IDLE,
    usable: () => !disabled,
    pressing: (s) => s.phase !== 'idle',
    next: (s) => (s.phase === 'pressing' ? 'frame' : null),
    progress: (s, at) => twoLevelProgress(s, at, config()),
    step(state, event) {
      const result = twoLevel(state, event, config());
      if (event.type === 'down' && state.phase === 'idle') onpress?.();
      if (sound !== null) {
        if (event.type === 'down' && state.phase === 'idle') sounds.down();
        if (result.actions.includes('escalate')) sounds.done();
        if (event.type === 'up') sounds.up();
        if (event.type === 'cancel') sounds.cancel();
      }
      for (const action of result.actions) {
        if (action === 'tap') ontap?.();
        else if (action === 'escalate') onescalate?.();
        else onrelease?.();
      }
      if (state.phase !== 'idle' && result.state.phase === 'idle') onletgo?.();
      return result.state;
    },
  });

  /** Level 2 shows on while it's on, and from the moment the hold reaches it (finger still down). */
  const level2On = $derived(active === 2 || hold.state.phase === 'escalated');
  /**
   * The body's pattern (R3): locked on (a badge) pans the zigzag, never the stripes (#23, 2b853e91); otherwise its
   * `pattern` while level 1 or level 2 is on (28 Nov: level 2 pans the body too, the strip filled); nothing while disabled.
   */
  const bodyPattern = $derived(disabled ? null : badge ? 'zigzag' : (active === 1 || (level2 && level2On)) && pattern !== 'none' ? pattern : null);
  const howText = $derived([badge?.label, how ?? (level2 ? CA.controls.holdFor(level2.label) : null)].filter(Boolean).join('. '));
  const describedBy = $derived(
    [note ? `${uid}-note` : null, elapsed ? `${uid}-elapsed` : null, howText ? `${uid}-how` : null, rest['aria-describedby'] ?? null].filter(Boolean).join(' ') || undefined,
  );
  /** A corner row (a control there, or the row kept clear): the corner isn't the padlock's, so it takes the icon's place. */
  const hasCorner = $derived(corner !== null && showCorner);
  const cornered = $derived(hasCorner || cornerRow);
  const shownIcon = $derived(cornered && badge ? badge.icon : icon);
</script>

{#snippet face()}
<button
  bind:this={element}
  {...rest}
  type="button"
  class="button two-level ds-pushable {className}"
  data-color={color}
  data-variant="solid"
  data-size={size}
  data-icon-placement={iconPlacement}
  data-ring={ring ?? undefined}
  data-elapsed={elapsed ? '' : undefined}
  data-corner={hasCorner ? '' : undefined}
  data-corner-row={!hasCorner && cornerRow ? '' : undefined}
  data-swing={swing === null ? undefined : ''}
  data-touch="none"
  data-state={hold.state.phase}
  data-sunk={hold.state.phase !== 'idle' || undefined}
  data-strip={level2 ? (level2On ? 'on' : 'idle') : undefined}
  data-anim="press {level2 ? 'escalate-hold' : 'long-press-confirm'}{level2On && pulse !== null ? ' suspense-hold' : ''}"
  style="--progress: {hold.progress}; --pulse-progress: {pulse ?? 0}{swing === null ? '' : `; --button-swing-ms: ${swing}ms`}"
  aria-pressed={active !== null}
  aria-busy={busy || undefined}
  aria-labelledby={sub ? `${uid}-label ${uid}-sub` : `${uid}-label`}
  aria-describedby={describedBy}
  {disabled}
  {...hold.handlers}
  {@attach hold.attach}
>
  <span class="button__piece ds-piece">
    {#if bodyPattern}<span class="ds-pattern" data-pattern={bodyPattern} aria-hidden="true"></span>{/if}
    {#if !level2 && canEscalate}<span class="two-level__fill two-level__fill--body" aria-hidden="true"></span>{/if}
    <span class="button__body">
      <span class="button__head">
        {#if shownIcon}
          <span class="button__icon" aria-hidden="true">
            {#if rolling}<RollingIcon name={shownIcon} outline />{:else}<Icon name={shownIcon} outline />{/if}
            {#if elapsed}<ElapsedPill text={elapsed.text} beside />{/if}
          </span>
        {/if}
        <span class="button__words">
          <span class="button__label" id="{uid}-label">{#if rolling}<RollingNumber value={label} />{:else}{label}{/if}</span>
          {#if sub}<span class="button__sub" id="{uid}-sub">{sub}</span>{/if}
        </span>
        {#if busy}<span class="button__dots" aria-hidden="true"><span></span><span></span><span></span></span>{/if}
      </span>
      {#if note}<span class="button__note" id="{uid}-note">{note}</span>{/if}
      {@render children?.()}
      {#if !level2 && canEscalate}<span class="two-level__percent" aria-hidden="true">{CA.controls.percent(Math.round(hold.progress * 100))}</span>{/if}
    </span>
    {#if level2}
      <span class="two-level__strip" data-on={level2On || undefined}>
        <span class="two-level__fill" aria-hidden="true"></span>
        <span class="two-level__strip-words">
          {#if !level2On && lead}<span class="two-level__lead" aria-hidden="true">{lead}</span>{/if}
          {#if level2.icon}<Icon name={level2.icon} />{/if}
          <span class="two-level__strip-label">{level2.label}</span>
          {#if timer}<span class="two-level__timer" role="timer">{timer}</span>{/if}
          <span class="two-level__percent" aria-hidden="true">{CA.controls.percent(Math.round(hold.progress * 100))}</span>
        </span>
        {#if level2.wii && Wii}<span class="two-level__strip-wii" aria-hidden="true"><Wii spec={level2.wii} /></span>{/if}
      </span>
    {/if}
    {#if badge && !cornered}<span class="two-level__badge ds-corner" data-corner="top-left"><Icon name={badge.icon} alone /></span>{/if}
    {#if elapsed}<span class="visually-hidden" id="{uid}-elapsed">{elapsed.label}</span>{/if}
    {#if wii && Wii}
      <span class="button__wii ds-corner" data-size={wii.size ?? 'md'} data-hold={wii.hold || undefined} aria-hidden="true"><Wii spec={wii} /></span>
    {/if}
  </span>
</button>
{/snippet}

{#if corner}
  <span class="two-level-host" data-color={color}>
    {@render face()}
    {#if showCorner}<span class="two-level__corner">{@render corner()}</span>{/if}
  </span>
{:else}
  {@render face()}
{/if}
{#if howText}<span class="visually-hidden" id="{uid}-how">{howText}</span>{/if}
