<script lang="ts">
  import SectionTitle from './SectionTitle.svelte';
  import Dialog from '../../../packages/ui/components/Dialog.svelte';
  import IconButton from '../../../packages/ui/components/IconButton.svelte';
  import Icon from '../../../packages/ui/icons/Icon.svelte';
  import WiiKey from '../../../packages/ui/components/WiiKey.svelte';
  import RemoteStatus from './RemoteStatus.svelte';
  import Switch from '../../../packages/ui/components/Switch.svelte';
  import RemoteMap from './RemoteMap.svelte';
  let active = $state('');
  function inspect(e: PointerEvent) {
    active = (e.target as Element).closest<HTMLElement>('[data-buttons]')?.dataset.buttons || '';
  }
  import type { WiiKey as Key, IconName } from '../../../packages/ui/components/types.ts';
  import FxPicker from './FxPicker.svelte';
  import { S } from '../strings.ts';
  import { getWii } from '../context.ts';
  const wii = getWii();
  let { which = $bindable('') }: { which: string } = $props();
  let picking = $state(false);
  let open = $state(false),
    page = $state('wii');
  $effect(() => {
    if (which) {
      page = which;
      open = true;
    }
  });
  const laptop: [string, IconName, string, [string, string][]][] = [
    [
      'Consola',
      'tablet',
      'Tanca els ajustos i surt dels camps de text.',
      [
        ['→ / Av Pàg', 'Acció marcada amb A'],
        ['+', 'Un pas més lent'],
        ['−', 'Un pas més ràpid'],
        ['Esc', 'Tanca la finestra oberta'],
      ],
    ],
    [
      'App del Mac',
      'music',
      'Amb l’app del show en marxa, des de qualsevol finestra.',
      [
        ['⏭ F9', 'Acció marcada amb A'],
        ['⏯ F8', 'Parlem o reprèn'],
      ],
    ],
    [
      'Motor web',
      'speaker',
      'Només amb la finestra del motor al davant.',
      [
        ['→ / Retorn', 'Següent o acaba Aguanta'],
        ['←', 'Desfés l’última cançó'],
        ['Espai', 'Parlem o reprèn'],
        ['S', 'Suspens'],
        ['A', 'Activa o atura l’avanç automàtic'],
        ['+ / −', 'Més lent o més ràpid'],
        ['[ / ]', 'Ajusta el desfasament ±5 ms'],
        ['Esc', 'Silenci absolut'],
      ],
    ],
  ];
</script>

{#snippet action(keys: Key[], title: string, note: string, hold = false, combo = false, shake = false)}
  {@const group = combo ? 'a b' : keys[0] === 'minus' ? 'talk' : keys[0] === 'one' ? 'back' : keys[0]}
  <div class="guide-action" data-buttons={group}>
    <div class="keycap">
      {#if keys.length > 1}<WiiKey spec={{ keys: [keys[0]], hold }} /><small>o</small><WiiKey spec={{ keys: [keys[1]], hold }} />
      {:else if shake}<WiiKey spec={{ keys: ['b'], size: 'sm' }} /><WiiKey spec={{ keys: ['shake'], size: 'sm' }} />
      {:else}<WiiKey spec={{ keys, hold, withA: combo }} />{/if}
    </div>
    <div>
      <h3><span class="visually-hidden">{keys.join(' o ')} {combo ? '+ A' : ''} </span>{title}</h3>
      {#if shake}<Switch
          layout="inline"
          size="s"
          label="Sacsejada amb B"
          disabled={!wii.canSetShake}
          checked={wii.shake}
          onchange={(v) => wii.setShake(v)}
        />{:else}<p>{note}</p>{/if}
    </div>
  </div>
{/snippet}
<Dialog
  bind:open
  onclose={() => {
    which = '';
    active = '';
  }}
  dismiss={picking ? 'closerequest' : 'any'}
  size="l"
  role="dialog"
  class="refbook"
  data-anim="wii-dialog"
  title={page === 'wii' ? 'Botons de la Wii' : 'Dreceres de teclat'}
  icon={page === 'wii' ? 'wii-remote' : 'keyboard'}
>
  {#snippet trailing()}{#if page === 'wii'}<span class="guide-state">{wii.remoteUnconfirmed ? S.offline.lastRemote : S.wii.status[wii.linkStatus]}</span>{/if}<IconButton
      class="exit-ref"
      tooltip
      label="Tanca"
      icon="close"
      onclick={() => (open = false)}
    />{/snippet}
  {#key page}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard users can scroll the labelled reference) -->
    <div class="reference-scroll" role="region" aria-label="Guia" tabindex="0">
      {#if page === 'wii'}
        <RemoteStatus compact />
        <div
          class="wiibook"
          role="group"
          aria-label="Botons i funcions"
          onpointerover={inspect}
          onpointerdown={inspect}
          onpointerleave={() => (active = '')}
        >
          <div class="diagram"><RemoteMap {active} /></div>
          <div class="chapters">
            <section>
              <h2>Durant la quina</h2>
              {@render action(['a'], 'Següent', 'Fes l’acció marcada amb A a la consola.')}
              {@render action(['b'], 'Aguanta', 'Mantén el gallet del darrere per allargar la cançó.', true)}
              {@render action(['minus', 'plus'], 'Parlem', 'Toca per abaixar la música. Torna a tocar per reprendre.')}
              {@render action(['minus', 'plus'], 'Pausa', 'Mantén per aturar la partida. Toca per tornar-hi.', true)}
              {@render action(['one', 'two'], 'Enrere', 'Mantén 1,5 s per desfer l’última cançó.', true)}
              {@render action(['home'], 'Comprovar cartró', 'Obre o tanca el teclat durant la quina.')}
            </section>
            <section>
              <h2>Suspens</h2>
              {@render action(
                ['b'],
                'Amb els dos botons',
                'Mantén B i prem A fins a la tercera vibració. Deixa anar B per acabar.',
                false,
                true,
              )}
              {@render action(['b'], 'Mantén B i sacseja tres cops', '', false, false, true)}
              {@render action(['b'], 'Amb avanç manual', 'Mantén B fins a la tercera vibració. Si el deixes abans, es cancel·la.', true)}
              <h2>Comprovació</h2>
              {@render action(['a'], 'Destapa', 'Toca per avançar o mantén per destapar seguides. Al final, fes el senyal.')}
              {@render action(['one', 'two'], 'Treu la marca', 'Toca per desfer l’última marca.')}
            </section>
          </div>
          <div class="legendfx" data-buttons="dpad">
            <SectionTitle>Efectes de la creu</SectionTitle>
            <FxPicker bind:shown={picking} />
          </div>
        </div>
      {:else}
        <div class="keyboard-book">
          {#each laptop as [name, icon, desc, lines]}
            <section>
              <h2><Icon name={icon} />{name}</h2>
              <p>{desc}</p>
              {#each lines as [combo, action]}
                <div class="key-line" class:hazard={action.startsWith('Silenci')}>
                  <div>
                    {#each combo.split(' / ') as key, i}{#if i}<small>o</small>{/if}<kbd>{key}</kbd>{/each}
                  </div>
                  <b>{action}</b>
                </div>
              {/each}
            </section>
          {/each}
        </div>
      {/if}
    </div>
  {/key}
</Dialog>
