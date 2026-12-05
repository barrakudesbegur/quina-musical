<!--
  «Avís als mòbils» in the menu (the user, 5 Dec 2026: "can you make that in the console i can add an avis? it can be
  inside the menu"; logic/notice.ts): the «Avís» strip every phone shows on its home screen (the player's StatusStrip),
  the same one Admin's «Missatge per a tots els mòbils» sets. It says what the phones show now, and a field (B9
  TextField, three rows, the cloud's limit) starts from it: «Publica» sends the typed text, «Treu» takes the Avís away
  (the text stays in the field, ready to publish again). No confirmation, as in Admin. While the Avís isn't known (the
  cloud doesn't answer: the laptop's link offline, or not connected) both buttons are off and an orange note says why.
  A send shows «S'està publicant…» until the cloud's answer brings it back, then a green note (or a red one when no
  answer came within CONSOLE.notice.answerMs); typing again hides it. In the menu's second column, under «Cartrons
  venuts». Hooks: data-testid="phones-notice", "notice-publish", "notice-clear".
  Presentational: the model's `now`, `sent` and `status` come in, the sends go out (the DS page draws every state).
-->
<script lang="ts">
  import { PUBLIC_FEED, type PhonesNotice } from '@quina/protocol';
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import Notice from '../../../packages/ui/components/Notice.svelte';
  import TextField from '../../../packages/ui/components/TextField.svelte';
  import { MINI, NOTICES } from '../actions.ts';
  import { noticeActions, type NoticeSent, type NoticeStatus } from '../logic/notice.ts';
  import { S } from '../strings.ts';
  import Icon from './Icon.svelte';

  interface Props {
    /** What the phones show (`text` null: none), or null while it isn't known. */
    now: PhonesNotice | null;
    /** This console's last send and where it is (ConsoleModel.noticeSent, noticeStatus). */
    sent: NoticeSent | null;
    status: NoticeStatus;
    /** «Publica» (a text) or «Treu» (null); false when it couldn't leave this device. */
    onsend: (text: string | null) => boolean;
  }

  let { now, sent, status, onsend }: Props = $props();
  const uid = $props.id();
  let value = $state('');
  /** Typed in, or a button pressed: a later answer no longer refills the field. */
  let touched = false;
  /** The send whose note no longer shows: the field was typed in again after it. */
  let dismissed = $state.raw<NoticeSent | null>(null);

  // The field starts from the Avís up now (the menu mounts this card as it opens), or from the one heard a moment later
  // when it wasn't known yet, until it's typed in.
  $effect(() => {
    const text = now?.text ?? '';
    if (!touched) value = text;
  });

  const actions = $derived(noticeActions(value, now, status));
  const shown = $derived(sent !== dismissed ? status : 'idle');

  function send(text: string | null): void {
    touched = true;
    dismissed = null;
    onsend(text);
  }

  function submit(e: SubmitEvent): void {
    e.preventDefault();
    if (actions.publish) send(value);
  }
</script>

<section class="menu-group phones-notice" aria-labelledby="{uid}-title" data-testid="phones-notice">
  <h3 class="menu-group__title" id="{uid}-title"><Icon name="notice" />{S.phonesNotice.title}</h3>
  {#if now === null}
    <Notice {...NOTICES.unreachable} text={S.phonesNotice.unknown} />
  {:else if now.text === null}
    <p class="phones-notice__now">{S.phonesNotice.none}</p>
  {:else}
    <p class="phones-notice__now"><strong>{S.phonesNotice.now}</strong> <q>{now.text}</q></p>
  {/if}
  <form class="phones-notice__form" onsubmit={submit}>
    <TextField
      label={S.phonesNotice.field}
      rows={3}
      maxlength={PUBLIC_FEED.maxNoticeLength}
      hint={S.phonesNotice.hint(PUBLIC_FEED.maxNoticeLength)}
      bind:value
      oninput={() => ((touched = true), (dismissed = sent))}
    />
    <div class="phones-notice__buttons">
      <MiniButton {...MINI.noticePublish} type="submit" data-testid="notice-publish" disabled={!actions.publish} />
      <MiniButton {...MINI.noticeClear} data-testid="notice-clear" disabled={!actions.clear} onclick={() => send(null)} />
    </div>
  </form>
  <div class="phones-notice__status" aria-live="polite">
    {#if shown === 'sending'}
      <Notice {...NOTICES.sending} progress="dots" text={sent?.text === null ? S.phonesNotice.clearing : S.phonesNotice.publishing} />
    {:else if shown === 'done'}
      <Notice {...NOTICES.accepted} text={sent?.text === null ? S.phonesNotice.cleared : S.phonesNotice.published} />
    {:else if shown === 'failed'}
      <Notice {...NOTICES.refused} text={S.phonesNotice.failed} />
    {/if}
  </div>
</section>

<style>
  @layer app {
  .phones-notice__now {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--color-text);
    text-wrap: pretty;
    overflow-wrap: anywhere;
  }

  /* The field across the card (the column is narrow), «Publica» and «Treu» side by side under its hint, as «Cartrons
     venuts». */
  .phones-notice__form {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-2);
  }

  .phones-notice__form > :global(.text-field) {
    align-self: stretch;
  }

  .phones-notice__buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .phones-notice__status:empty {
    display: none;
  }
  }
</style>
