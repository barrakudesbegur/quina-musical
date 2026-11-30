<!-- «Comandes» (D401, D403, D404): the current Game's link to comandes (which comandes: «Proves» or «Producció», a
     SegmentedControl whose choice saves that environment's URL from link.ts, plus «Local» and its URL only where the
     cloud takes the local mock; its client key, event and two card entries, and the on/off switch), what the cloud computes now for each card entry (its price and availability, D403),
     its last sync to comandes, and «Sincronitza ara». The saved link's comandes environment («Proves» or «Producció», by
     its apiBase's host) shows with whether the cloud has each of that environment's three secrets. Only Admin served from the cloud has it: the link lives in the
     cloud's GameRoom. The status is read again every ORDERING_POLL_MS while the page is visible; while D1 refuses the
     phones' copy of the link (configMirror.behind), one line says the phones don't see it yet. Design system
     components, all silent (Admin has no UI sounds, D208); no animation of its own. -->
<script module lang="ts">
  import type { NoticePreset } from '../../../packages/ui/components/types.ts';

  /** Each message's look (PlayerSettings' set): a failure interrupts, the rest are polite or silent. */
  const LOOKS = {
    working: { layout: 'note', color: 'navy', fill: 'subtle', icon: null, live: 'off' },
    done: { layout: 'note', color: 'green', fill: 'solid', icon: 'check', live: 'off' },
    failed: { layout: 'note', color: 'red', fill: 'solid', icon: 'close', live: 'assertive' },
    warn: { layout: 'note', color: 'orange', fill: 'subtle', icon: 'warning', live: 'off' },
  } as const satisfies Record<string, NoticePreset>;
</script>

<script lang="ts">
  import type { GamePlan } from '@quina/protocol';
  import Button from '../../../packages/ui/components/Button.svelte';
  import Notice from '../../../packages/ui/components/Notice.svelte';
  import SegmentedControl from '../../../packages/ui/components/SegmentedControl.svelte';
  import Switch from '../../../packages/ui/components/Switch.svelte';
  import TextField from '../../../packages/ui/components/TextField.svelte';
  import type { PrintedCardType } from '../../../packages/ui/data/card-types.ts';
  import type { OrderingStatus } from '../../cloud/src/ordering/api.ts';
  import { fetchStatus, saveLink, syncNow, type OrderingFetch } from './data.ts';
  import { LINK_FIELDS, ORDERING_POLL_MS, apiBaseOf, apiTargets, bodyOf, entryViews, environmentView, eventText, fieldIssues, formOf, formSaved, momentText, problemTexts, type ApiTarget, type LinkField, type LinkForm } from './logic.ts';
  import { C } from './strings.ts';

  let { cloud, plan, types }: { cloud: boolean; plan: GamePlan | null; types: readonly PrintedCardType[] } = $props();

  const fetchImpl: OrderingFetch = (input, init) => fetch(input, { ...init, credentials: 'same-origin' });

  let status = $state.raw<OrderingStatus | null>(null);
  let loadFailed = $state<number | null>(null);
  let form = $state<LinkForm>(formOf(null));
  /** The form was edited since it last took the cloud's link: a status read no longer overwrites it. */
  let edited = $state(false);
  let blurred = $state<Record<LinkField, boolean>>({ localApiBase: false, clientKey: false, eventId: false, normal: false, especial: false });
  let submitted = $state(false);
  let save = $state<{ kind: 'idle' | 'saving' | 'saved' | 'refused' } | { kind: 'failed'; status: number }>({ kind: 'idle' });
  let sync = $state<{ kind: 'idle' | 'syncing' | 'done' } | { kind: 'failed'; status: number }>({ kind: 'idle' });
  const inputs = $state<Partial<Record<LinkField, HTMLInputElement | HTMLTextAreaElement>>>({});

  const devHosts = $derived(status?.devHosts ?? false);
  const issues = $derived(fieldIssues(form, devHosts));
  const targets = $derived(apiTargets(devHosts).map((id) => ({ id, label: C.link.targets[id] })));
  /** The text fields, the event's then its card entries: «Local»'s URL only when it's chosen. */
  const fieldGroups = $derived([LINK_FIELDS.slice(0, 3).filter((f) => f !== 'localApiBase' || form.target === 'local'), LINK_FIELDS.slice(3)]);
  const shownInvalid = (field: LinkField): boolean => issues.has(field) && (blurred[field] || submitted);
  const saved = $derived(status ? formSaved(form, status.link) : false);
  const entries = $derived(status ? entryViews(status, plan, types) : []);
  const problems = $derived(status ? problemTexts(status.problems, types) : []);
  const event = $derived(status ? eventText(status) : null);
  const environment = $derived(status ? environmentView(status) : null);

  async function refresh(): Promise<void> {
    const answer = await fetchStatus(fetchImpl);
    if (!answer.ok) {
      if (!status) loadFailed = answer.status;
      return;
    }
    loadFailed = null;
    status = answer.value;
    if (!edited) form = formOf(answer.value.link);
  }

  // Served from the cloud: the status now, then every ORDERING_POLL_MS while the page is visible (none while hidden).
  $effect(() => {
    if (!cloud) return;
    const tick = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    tick();
    const timer = setInterval(tick, ORDERING_POLL_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  });

  function changed(): void {
    edited = true;
    if (save.kind !== 'saving') save = { kind: 'idle' };
  }

  async function submit(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    if (save.kind === 'saving') return;
    submitted = true;
    const first = LINK_FIELDS.find((f) => issues.has(f));
    if (first !== undefined) {
      // The browser's way after a failed submit: focus the first field in red, so its error is read out.
      inputs[first]?.focus();
      save = { kind: 'refused' };
      return;
    }
    save = { kind: 'saving' };
    const result = await saveLink(fetchImpl, bodyOf(form));
    if (!result.ok) {
      save = result.issues.length > 0 ? { kind: 'refused' } : { kind: 'failed', status: result.status };
      return;
    }
    // At once, as saved; the status read that follows brings the sync it started.
    form = formOf(result.link);
    edited = false;
    submitted = false;
    if (status) status = { ...status, link: result.link };
    save = { kind: 'saved' };
    void refresh();
  }

  async function syncAgain(): Promise<void> {
    if (sync.kind === 'syncing') return;
    sync = { kind: 'syncing' };
    const answer = await syncNow(fetchImpl);
    if (answer.ok) {
      status = answer.value;
      sync = { kind: 'done' };
    } else sync = { kind: 'failed', status: answer.status };
  }
</script>

<section class="panel surface comandes" aria-labelledby="comandes-title">
  <h2 class="panel__title" id="comandes-title">{C.title}</h2>

  {#if !cloud}
    <Notice {...LOOKS.warn} text={C.notCloud} />
  {:else if !status}
    {#if loadFailed !== null}
      <Notice {...LOOKS.failed} text={C.loadFailed(loadFailed)} />
      <div class="panel__actions"><Button color="grey" sound={null} label={C.retry} onclick={() => void refresh()} /></div>
    {:else}
      <Notice {...LOOKS.working} progress="dots" text={C.loading} />
    {/if}
  {:else}
    <p class="panel__help">{status.gameId !== null ? C.game(status.gameId) : C.noGame}</p>
    {#if status.configMirror.behind}
      <Notice {...LOOKS.warn} text={C.mirrorBehind} />
    {/if}

    <form class="comandes__form" onsubmit={submit} novalidate>
      <fieldset class="comandes__fieldset">
        <legend>{C.link.title}</legend>
        <p class="panel__help">{C.link.help}</p>
        <Switch layout="row" sound={null} checked={form.enabled} label={C.link.enabled} note={C.link.enabledNote} onchange={(on: boolean) => {
            form.enabled = on;
            changed();
          }} />
        <div class="comandes__target">
          <span class="comandes__label" id="comandes-target-label">{C.link.target}</span>
          <SegmentedControl
            options={targets}
            value={form.target}
            labelledby="comandes-target-label"
            sound={null}
            data-testid="comandes-target"
            onchange={(id: ApiTarget) => {
              form.target = id;
              changed();
            }}
          />
          {#if form.target !== 'local'}<code class="comandes__url">{apiBaseOf(form)}</code>{/if}
        </div>
        {#each fieldGroups as group, g (g)}
          <div class="comandes__fields">
            {#each group as field (field)}
              <TextField
                label={C.link.fields[field]}
                hint={shownInvalid(field) ? C.link.errors[field] : C.link.hints[field]}
                invalid={shownInvalid(field)}
                bind:value={form[field]}
                bind:element={inputs[field]}
                oninput={changed}
                onblur={() => (blurred[field] = true)}
                type={field === 'localApiBase' ? 'url' : 'text'}
                inputmode={field === 'localApiBase' ? 'url' : undefined}
                autocomplete="off"
                autocapitalize="off"
                spellcheck={false}
                required
              />
            {/each}
          </div>
        {/each}
      </fieldset>
      {#if event}
        <Notice {...(event.ok ? LOOKS.done : LOOKS.warn)} text={event.text} />
      {/if}
      {#if environment}
        <dl class="comandes__environment">
          <dt>{C.environment.title}</dt>
          <dd><strong>{environment.name}</strong></dd>
          {#each environment.secrets as secret (secret.name)}
            <!-- A long name breaks after an underscore, never inside a word. -->
            <dt><code class="comandes__secret">{#each secret.name.split('_') as part, i (i)}{#if i > 0}_<wbr />{/if}{part}{/each}</code><span class="comandes__muted">{secret.use}</span></dt>
            <dd data-set={secret.set}>{secret.state}</dd>
          {/each}
        </dl>
      {/if}
      <div class="panel__actions">
        <Button type="submit" color="gold" sound={null} busy={save.kind === 'saving'} disabled={save.kind === 'saving' || (saved && !submitted)} label={save.kind === 'saving' ? C.link.saving : saved ? C.link.unchanged : C.link.save} />
      </div>
      <div class="comandes__status" aria-live="polite">
        {#if save.kind === 'saved'}
          <Notice {...LOOKS.done} text={C.link.saved} />
        {:else if save.kind === 'refused'}
          <Notice {...LOOKS.failed} text={C.link.refused} />
        {:else if save.kind === 'failed'}
          <Notice {...LOOKS.failed} text={C.link.failed(save.status)} />
        {/if}
      </div>
    </form>

    <section class="comandes__now" aria-labelledby="comandes-now-title">
      <h3 class="comandes__subtitle" id="comandes-now-title">{C.now.title}</h3>
      <p class="comandes__moment">{status.windows ? momentText(status.windows.moment, plan) : C.now.noWindows}</p>
      {#each problems as problem (problem)}
        <Notice {...LOOKS.warn} text={problem} />
      {/each}
      <div class="comandes__entries">
        {#each entries as entry (entry.cardType)}
          <table class="comandes__entry" data-on-sale={entry.onSale || undefined}>
            <caption>{entry.name}</caption>
            <tbody>
              <tr>
                <th scope="row">{C.entry.price}</th>
                <td>
                  <strong class="comandes__price">{entry.price}</strong>
                  {#if entry.priceFor}<span class="comandes__muted comandes__line">{entry.priceFor}</span>{/if}
                </td>
              </tr>
              <tr>
                <th scope="row">{C.entry.state}</th>
                <td>
                  <span class="comandes__state">{entry.state}</span>
                  {#if entry.reason}<span class="comandes__muted comandes__line">{entry.reason}</span>{/if}
                </td>
              </tr>
              <tr>
                <th scope="row">{C.entry.sync}</th>
                <td data-tone={entry.syncTone}>
                  <span class="comandes__sync">{entry.sync}</span>
                  {#if entry.syncNext}<span class="comandes__muted comandes__line">{entry.syncNext}</span>{/if}
                  {#if entry.entryId}<code class="comandes__id">{entry.entryId}</code>{/if}
                </td>
              </tr>
            </tbody>
          </table>
        {/each}
      </div>
      <div class="panel__actions">
        <Button color="grey" sound={null} icon="reload" busy={sync.kind === 'syncing'} disabled={sync.kind === 'syncing' || status.link?.enabled !== true} label={sync.kind === 'syncing' ? C.sync.syncing : C.sync.now} onclick={() => void syncAgain()} />
      </div>
      <div class="comandes__status" aria-live="polite">
        {#if sync.kind === 'done'}
          <Notice {...LOOKS.done} text={C.sync.done} />
        {:else if sync.kind === 'failed'}
          <Notice {...LOOKS.failed} text={C.sync.failed(sync.status)} />
        {/if}
      </div>
    </section>
  {/if}
</section>

<style>
  @layer app {
  .comandes__form,
  .comandes__now {
    display: grid;
    gap: var(--space-3);
  }
  .comandes__fieldset {
    display: grid;
    gap: var(--space-3);
  }
  /* Which comandes: its label as a text field's (B9), the choice, the URL it saves under it. */
  .comandes__target {
    display: grid;
    gap: var(--space-1);
    justify-items: start;
  }
  .comandes__label {
    font-size: 0.9375rem;
    font-weight: 900;
    line-height: 1.25;
  }
  .comandes__url {
    font-size: var(--text-xs);
    color: var(--color-text-muted);
    overflow-wrap: anywhere;
  }
  /* The event's three fields, then its two card entries: wide enough for a whole id (26 characters after the prefix). */
  .comandes__fields {
    display: grid;
    gap: var(--space-3);
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
  }
  /* The environment and its secrets: name on the left, its state on the right; a missing one in red, in words too. */
  .comandes__environment {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--space-1) var(--space-3);
    font-size: var(--text-sm);
  }
  .comandes__environment dt {
    overflow-wrap: anywhere;
  }
  .comandes__environment dd {
    margin: 0;
    text-align: end;
  }
  .comandes__secret {
    display: block;
    font-size: var(--text-xs);
  }
  .comandes__environment dd[data-set='true'] {
    color: var(--color-online);
  }
  .comandes__environment dd[data-set='false'] {
    color: var(--color-danger-on-night);
    font-weight: var(--font-weight-strong);
  }
  .comandes__subtitle {
    font-size: var(--text-md);
  }
  .comandes__moment {
    font-weight: var(--font-weight-strong);
  }
  .comandes__entries {
    display: grid;
    gap: var(--space-3);
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
  }
  .comandes__entry {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--text-sm);
    border: var(--line-width) solid var(--color-line);
    border-radius: var(--radius-md);
  }
  .comandes__entry caption {
    text-align: start;
    font-weight: var(--font-weight-strong);
    padding-block-end: var(--space-1);
  }
  .comandes__entry th,
  .comandes__entry td {
    padding: var(--space-2);
    border-block-end: var(--line-width) solid var(--color-line);
    text-align: start;
    vertical-align: top;
  }
  .comandes__entry th {
    color: var(--color-text-muted);
    font-weight: normal;
    white-space: nowrap;
    inline-size: 1%;
  }
  .comandes__price {
    font-size: var(--text-lg);
  }
  .comandes__muted {
    color: var(--color-text-muted);
  }
  .comandes__entry[data-on-sale] .comandes__state {
    color: var(--color-online);
  }
  .comandes__entry td[data-tone='error'] .comandes__sync {
    color: var(--color-danger-on-night);
  }
  .comandes__line,
  .comandes__id {
    display: block;
    overflow-wrap: anywhere;
  }
  .comandes__id {
    font-size: var(--text-xs);
    color: var(--color-text-muted);
  }
  }
</style>
