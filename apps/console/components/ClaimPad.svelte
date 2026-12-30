<!--
  The claim pad (D110, D126, D368; boards Consola-Comprovacio-Ritme ①, -Casos ⑤, D363-Consola-Reclamacio), over the
  whole body under the header, from «Comprovar cartró» or a Check's «+ Candidat»:
  - left: what's claimed, «Han cantat línia» or «quina» («Últim cartró dempeus» in the Desgraciat): the show knows it,
    so the pad never asks (F13; show-data.ts claimKind); the numbers so far as chips and the one being typed, then the
    keys, the phone pad's ⌫ 0 ↵ under them: ↵, under the 9, makes the typed number a chip (F20, where the top right's
    «+ Candidat» was; hook claim-chip-add);
  - right: «Torna a la quina» (D164: back to the round's screen; it leaves Parlem as it is), the full width; Parlem
    alone, the full width (D363: opening the pad doesn't turn it on, the presenters press it; its hold is Pausa, as on
    the play screen); and the big «Comprovar» (the default action: A, → or PageDown). On a phone that column pins at the
    bottom, under the scrolling keys (R2-Q21).
  The keys are the phone's smart keypad (F43): a digit that can't lead to a printed card's number is disabled (and
  ignored from the keyboard), ⌫ only once something is typed.
  A number that isn't a printed card is refused here, in private: it stays typed, in red, and shakes once; a chip the
  engine refused (its `unknownCard` rejection) comes back marked. Physical keys: digits, Backspace, Delete, + (Un
  Candidat), Enter (Comprovar), Escape (Torna a la quina). The pad's state is the model's (logic/claim-pad.ts).
  While it's open no song lands (F8): the model keeps the round in Aguanta, the song at full volume (Parlem is still
  the presenters' to press), and «Torna a la quina» lets it go.
-->
<script lang="ts">
  import IconButton from '../../../packages/ui/components/IconButton.svelte';
  import { onMount } from 'svelte';
  import { getConsole } from '../context.ts';
  import { claimedCards } from '../logic/claim-pad.ts';
  import { talkMode } from '../logic/check.ts';
  import { padEnabled, padKeyFromKeyboard, type PadKey } from '../logic/numpad.ts';
  import Notice from '../../../packages/ui/components/Notice.svelte';
  import { S } from '../strings.ts';
  import Button from '../../../packages/ui/components/Button.svelte';
  import { ACTIONS, WII, ICONS, NOTICES, asDefault } from '../actions.ts';
  import NumberField from '../../../packages/ui/components/NumberField.svelte';
  import NumberPad from '../../../packages/ui/components/NumberPad.svelte';
  import HoldModeButton from './HoldModeButton.svelte';
  import NowLine from './NowLine.svelte';
  import LineIssue from './LineIssue.svelte';
  import { touchPress, touchTap } from '../../../packages/ui/sounds/touch.ts';

  const model = getConsole();
  const uid = $props.id();
  let root: HTMLElement | undefined = $state();
  /** Bumps on each refusal, so the shake plays again. */
  let shakes = $state(0);
  /** The chip that just popped in (claim-chip-add). */
  let added = $state<number | null>(null);

  const pad = $derived(model.pad);
  const kind = $derived(model.claimKind);
  const claim = $derived(model.padClaim);
  const ids = $derived(model.padDraft ? claimedCards(model.padDraft) : (pad?.chips.map((c) => c.cardId) ?? []));
  const isDefault = $derived(model.defaultAction?.control === 'claimPad');
  const full = $derived(pad !== null && pad.chips.length >= model.padRules.maxCards);
  /** The digits that can still lead to a printed card's number (F43: the others are disabled, as on the phone). */
  const enabled = $derived(padEnabled(pad?.digits ?? '', model.padRules));

  onMount(() => root?.focus());

  function press(key: PadKey): void {
    model.padPress(key);
  }

  function add(): void {
    const before = pad?.digits ?? '';
    const outcome = model.padAdd();
    // The chip's sound (`claim-chip-add`): it pops in, or the number is refused.
    if (outcome === 'unknown') {
      shakes++;
      touchPress('refused');
    }
    if (outcome === 'added') {
      added = Number(before);
      touchTap('chipAdd');
    }
  }

  function submit(): void {
    const before = pad?.refused;
    model.padSubmit();
    if (model.pad?.refused && !before) {
      shakes++;
      touchPress('refused');
    }
  }

  function onkeydown(e: KeyboardEvent): void {
    if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
    if (e.key === 'Enter' && e.target instanceof Element && e.target.closest('.line-issue')) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      model.closePad();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      submit();
      return;
    }
    if (e.key === '+') {
      e.preventDefault();
      add();
      return;
    }
    const key = padKeyFromKeyboard(e.key);
    if (key === null) return;
    e.preventDefault();
    // A digit whose key is disabled types nothing, and sounds nothing.
    if (key !== 'back' && key !== 'clear' && !enabled.has(key)) return;
    // A physical key sounds like the pad's own.
    touchTap(key === 'back' || key === 'clear' ? 'backspace' : 'digit');
    press(key);
  }
</script>

<svelte:window {onkeydown} />

{#if pad}
  <section class="claim-pad" bind:this={root} tabindex="-1" aria-label={S.numpad.label} data-testid="claim-pad">
    <div class="claim-pad__left">
      <NowLine />
      <div class="panel claim-pad__entry">
        <div class="claim-pad__head">
          <h2 class="panel__label" id="{uid}-title">{S.numpad.title(kind)}</h2>
          <p class="claim-pad__same">{S.numpad.same}</p>
        </div>

        <div class="claim-pad__numbers">
          <ul class="claim-pad__chips" aria-label={S.check.claims}>
            {#each pad.chips as chip (chip.cardId)}
              <li class="claim-chip" data-unknown={chip.unknown || undefined} data-anim={added === chip.cardId ? 'claim-chip-add' : undefined}>
                <span class="claim-chip__number">{S.numpad.chip(chip.cardId)}</span>
                {#if chip.unknown}<span class="claim-chip__note">{S.numpad.unknownChip}</span>{/if}
                <IconButton {...ICONS.removeChip} label={S.numpad.removeChip(chip.cardId)} class="claim-chip__remove" onclick={() => model.padRemove(chip.cardId)} />
              </li>
            {/each}
          </ul>
          {#key shakes}
            <NumberField class="claim-pad__display" label={S.numpad.display} value={pad.digits} invalid={pad.refused} data-anim={shakes > 0 && pad.refused ? 'claim-chip-refused' : undefined} />
          {/key}
        </div>

        {#if pad.refused || pad.chips.some((c) => c.unknown)}
          <Notice {...NOTICES.refused} class="private-strip" text={S.numpad.unknown} />
        {:else if full}
          <p class="note">{S.numpad.full(model.padRules.maxCards)}</p>
        {/if}

        <span class="claim-pad__spacer"></span>
        <NumberPad
          class="claim-pad__keys"
          label={S.numpad.keypad}
          backLabel={S.numpad.back}
          {enabled}
          canDelete={pad.digits !== ''}
          enter
          enterLabel={S.numpad.enter}
          canEnter={Boolean(pad.digits) && !full}
          enterTestid="claim-pad-enter"
          onkey={(key) => (key === 'enter' ? add() : press(key))}
        />
      </div>
    </div>

    <div class="claim-pad__actions">
      <Button {...ACTIONS.padCancel} wii={model.show.flow.scene === 'play' && kind !== 'standing' ? WII.home : null} class="claim-pad__cancel" onclick={() => model.closePad()} />
      <div class="claim-pad__talk">
        <HoldModeButton mode="talk" active={talkMode(model.show.state)} enabled={model.controls.hold.enabled} />
      </div>
      {#if kind === 'line' && model.show.state?.lineIssues && ids.length}
        <div class="claim-issues">
          {#each ids as cardId (cardId)}<LineIssue {cardId} claim />{/each}
        </div>
      {/if}
      <Button
        {...asDefault(ACTIONS.padSubmit, isDefault)}
        class="claim-pad__submit"
        label={S.numpad.submit(ids)}
        note={S.numpad.submitNote(kind, ids)}
        disabled={claim === null || !model.can('claim')}
        onclick={submit}
      />
    </div>
  </section>
{/if}

<style>
  @layer app {
    .claim-issues {
      grid-column: 1 / -1;
      display: grid;
      gap: var(--space-2);
      max-block-size: 8rem;
      overflow: auto;
      padding: var(--space-1);
    }

    .claim-issues:empty {
      display: none;
    }

    @media (orientation: landscape) and (min-width: 48rem) {
      .claim-pad__actions:has(.claim-issues:not(:empty)) {
        grid-template-rows: auto minmax(9rem, 1.25fr) auto minmax(6rem, 1.35fr);
      }

      /* Keep the last keypad row accessible when several candidates wrap on a short tablet. */
      .claim-pad__entry {
        overflow-y: auto;
      }

      @media (max-height: 46rem) {
        .claim-pad__entry {
          gap: var(--space-1);
        }

        .claim-pad__entry :global(.numpad__key) {
          --key-height: 48px;
        }

        .claim-pad__actions:has(.claim-issues:not(:empty)) .claim-pad__cancel {
          --button-min-height: 4rem;
        }
      }
    }
  }
</style>
