<script lang="ts">
  import { PHONE_MOTION_MODES, PUBLIC_FEED, type PhoneMotionMode, type PhonesNotice, type GameSettings } from '@quina/protocol';
  import SegmentedControl from '../../../packages/ui/components/SegmentedControl.svelte';
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import TextField from '../../../packages/ui/components/TextField.svelte';
  import Switch from '../../../packages/ui/components/Switch.svelte';
  import IconButton from '../../../packages/ui/components/IconButton.svelte';
  import SectionTitle from './SectionTitle.svelte';
  import { noticeActions, type NoticeSent, type NoticeStatus } from '../logic/notice.ts';
  import { announceWinsArgs, announceWinsNow } from '../logic/announce-wins.ts';
  import { S } from '../strings.ts';
  import { CONSOLE } from '../config.ts';
  let {
    now,
    sent,
    status,
    onsend,
    game,
    disabled = true,
    canPublish = false,
    ongame,
    onsounds,
  }: {
    now: PhonesNotice | null;
    sent: NoticeSent | null;
    status: NoticeStatus;
    onsend: (text: string | null) => boolean;
    game?: Pick<GameSettings, 'announceWins' | 'phoneMotion'>;
    disabled?: boolean;
    canPublish?: boolean;
    ongame?: (args: ReturnType<typeof announceWinsArgs> | { phoneMotion: PhoneMotionMode }) => void;
    onsounds?: (on: boolean) => boolean;
  } = $props();
  const uid = $props.id();
  const mode = $derived(game?.phoneMotion ?? 'free');
  const modes = PHONE_MOTION_MODES.map((id) => ({ id, label: S.menu.phoneMotion[id] }));
  let draft = $state<string | null>(null);
  const message = $derived(now?.text ?? '');
  const value = $derived(draft ?? message);
  const restoring = $derived(Boolean(message && message !== value));
  const actions = $derived(noticeActions(value, now, status));
  let pending = $state<boolean | null>(null);
  let failed = $state(false);
  function sounds(on: boolean) {
    failed = !onsounds?.(on);
    if (!failed) pending = on;
  }
  $effect(() => {
    if (pending === null) return;
    const timeout = setTimeout(() => {
      pending = null;
      failed = true;
    }, CONSOLE.notice.answerMs);
    return () => clearTimeout(timeout);
  });
  $effect(() => {
    if (pending !== null && now?.soundsDefault === pending) pending = null;
  });
  let submitted = $state<string | null>(null);
  function publish() {
    if (onsend(value)) submitted = value;
  }
  function noticeAction() {
    if (restoring || !message) draft = null;
    else if (actions.clear) onsend(null);
  }
  $effect(() => {
    if (draft === message) draft = null;
    if (submitted !== null && status === 'done' && sent?.text === message) {
      if (draft === submitted) draft = null;
      submitted = null;
    }
  });
</script>

<section class="block notice" data-testid="phones-notice">
  <div class="hrow"><SectionTitle icon="phone">Mòbils dels jugadors</SectionTitle></div>
  <Switch
    layout="inline"
    size="s"
    class="inline-toggle"
    label="Anuncia línia i quina"
    title={S.menu.announceWinsNote}
    checked={announceWinsNow(game)}
    {disabled}
    data-testid="announce-wins"
    onchange={(on) => ongame?.(announceWinsArgs(on))}
  />
  <Switch
    layout="inline"
    size="s"
    class="inline-toggle"
    label="Sons per defecte"
    title="Cada jugador pot triar si vol sentir-los."
    checked={pending ?? now?.soundsDefault ?? false}
    disabled={!canPublish || pending !== null || typeof now?.soundsDefault !== 'boolean' || !onsounds}
    onchange={sounds}
  />
  {#if failed}<p role="status">No s’ha pogut confirmar el canvi de so.</p>{/if}
  {#if game?.phoneMotion}
    <div class="phone-motion">
      <strong>{S.menu.phoneMotionLabel}</strong>
      <SegmentedControl
        size="xs"
        label={S.menu.phoneMotionLabel}
        options={modes}
        weights={[1.1, 1, 1.3, 0.9]}
        bind:value={() => mode, (phoneMotion) => { if (phoneMotion) ongame?.({ phoneMotion }); }}
        {disabled}
        data-testid="phone-motion"
      />
      <p>{S.menu.phoneMotionHint[game.phoneMotion]}</p>
    </div>
  {/if}
  <div class="message-area">
    <TextField
      class="short-field"
      label="Avís"
      id={uid + '-av'}
      name="notice"
      disabled={!canPublish}
      maxlength={PUBLIC_FEED.maxNoticeLength}
      rows={2}
      {value}
      oninput={(e) => (draft = e.currentTarget.value)}
      aria-describedby={uid + '-notice-state'}
    >
      {#snippet suffix()}<small>{value.length}/{PUBLIC_FEED.maxNoticeLength}</small>{/snippet}
    </TextField>
    <span class="notice-state" aria-live="polite" id={uid + '-notice-state'}>
      {!canPublish || !now
        ? 'Sense núvol'
        : status === 'sending'
          ? 'Publicant…'
          : status === 'failed'
            ? 'Sense resposta'
            : restoring
              ? 'Canvis sense publicar'
              : message
                ? 'Publicat'
                : 'Sense publicar'}
    </span>
  </div>
  {#if restoring}<p class="sent" data-anim="notice">Ara es mostra «{message}»</p>{/if}
  <div class="notice-actions">
    <IconButton
      data-testid="notice-clear"
      icon={restoring ? 'undo' : 'trash'}
      size="s"
      class="clear-notice"
      tooltip
      label={restoring ? 'Restaura l’avís publicat' : message ? 'Retira l’avís' : 'Esborra el text'}
      disabled={!canPublish || (!restoring && (message ? !actions.clear : !value))}
      onclick={noticeAction}
    />
    <MiniButton
      data-testid="notice-publish"
      size="xs"
      color="gold"
      class="post"
      icon="send"
      label={message ? 'Actualitza' : 'Publica'}
      disabled={!canPublish || !actions.publish}
      onclick={publish}
    />
  </div>
</section>
