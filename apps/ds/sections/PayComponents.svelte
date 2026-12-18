<!--
  The gallery's «Com pagues?» components (D635, the user's pick C of round 3, 18 Dec): B18 OptionTabs (the console's
  folder tabs stacked for a phone) joined to a C6 Tray, B19 ListRow, B20 CardFace, B21 MoneyToken and B22 TotalLine,
  in every state, long names included, at the phone's density on the night ground. Captions in English with
  GLOSSARY.md's terms; the specimens' words are UI content, so Catalan.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import CardFace from '../../../packages/ui/components/CardFace.svelte';
  import IconButton from '../../../packages/ui/components/IconButton.svelte';
  import ListRow from '../../../packages/ui/components/ListRow.svelte';
  import MoneyToken from '../../../packages/ui/components/MoneyToken.svelte';
  import OptionTabs, { type OptionTab } from '../../../packages/ui/components/OptionTabs.svelte';
  import TotalLine from '../../../packages/ui/components/TotalLine.svelte';
  import Tray from '../../../packages/ui/components/Tray.svelte';

  let { cell }: { cell: Snippet<[string, Snippet]> } = $props();

  type Way = 'bizum' | 'card' | 'cash' | 'terminal';
  const WAYS: OptionTab<Way>[] = [
    { id: 'bizum', label: 'Bizum', icon: 'bizum-symbol' },
    { id: 'card', label: 'Targeta', icon: 'card-pay' },
    { id: 'cash', label: 'Efectiu', icon: 'banknotes' },
    { id: 'terminal', label: 'Datàfon', icon: 'pay-terminal' },
  ];
  const BLOCKED: OptionTab<Way>[] = WAYS.map((w) => ({ ...w, disabled: w.id === 'bizum' || w.id === 'card' }));
  const LONG: OptionTab<string>[] = [
    { id: 'a', label: 'Targeta regal de la comissió', icon: 'gift' },
    { id: 'b', label: 'Bizum', icon: 'bizum-symbol' },
    { id: 'c', label: 'Efectiu', icon: 'banknotes' },
  ];
  let way = $state<Way>('card');
  let blocked = $state<Way>('cash');
  let long = $state('a');
  let pick = $state<'a' | 'b'>('a');
  let counts = $state<Record<string, number>>({ n20: 0, n10: 1, n50: 3, c1: 0, c50: 2 });
</script>

<section class="ds-gallery__section ds-pay" aria-labelledby="pay-components">
  <h2 id="pay-components">Comandes · «Com pagues?» (D635)</h2>

  <h3>B18 · OptionTabs + C6 · Tray line="ink"</h3>
  <div class="ds-gallery__grid">
    {#snippet tabs()}
      <div class="ds-pay__stack">
        <OptionTabs options={WAYS} bind:value={way} label="Com pagues" />
        <Tray line="ink" padding="s"><p class="ds-pay__text">El que la manera triada necessita.</p></Tray>
      </div>
    {/snippet}
    {@render cell('folder tabs, evenly spaced: the chosen one raised and joined to the Tray; a pick makes it rise (option-rise)', tabs)}
    {#snippet off()}
      <div class="ds-pay__stack">
        <OptionTabs options={BLOCKED} bind:value={blocked} label="Com pagues" />
        <Tray line="ink" padding="s"><p class="ds-pay__text">Amb el mòbil, mínim 0,50 €.</p></Tray>
      </div>
    {/snippet}
    {@render cell('disabled options (under the minimum): faded, the arrows skip them', off)}
    {#snippet longName()}
      <div class="ds-pay__stack">
        <OptionTabs options={LONG} bind:value={long} label="Com pagues" />
        <Tray line="ink" padding="s"><p class="ds-pay__text">…</p></Tray>
      </div>
    {/snippet}
    {@render cell('a long name wraps, balanced; large text drops the icons (under 16 em)', longName)}
  </div>

  <h3>C6 · Tray</h3>
  <div class="ds-gallery__grid">
    {#snippet trays()}
      <div class="ds-pay__trio">
        <Tray padding="s"><p class="ds-pay__text">hair</p></Tray>
        <Tray padding="s" line="ink"><p class="ds-pay__text">ink</p></Tray>
        <Tray padding="s" line="none"><p class="ds-pay__text">none</p></Tray>
      </div>
    {/snippet}
    {@render cell('line hair (default) · ink (under folder tabs) · none: a quiet box, no 3D edge, no drop', trays)}
  </div>

  <h3>B19 · ListRow + B20 · CardFace</h3>
  <div class="ds-gallery__grid">
    {#snippet rows()}
      <div class="ds-pay__rows">
        <ListRow mark="radio" name="ds-pay" title="···4242" spoken="Mastercard acabada en 4242" sub="Caduca 08/28" checked={pick === 'a'} onselect={() => (pick = 'a')}>
          {#snippet leading()}<CardFace brand="mastercard" />{/snippet}
          {#snippet trailing()}<IconButton icon="trash" label="Oblida la targeta" variant="bare" />{/snippet}
        </ListRow>
        <ListRow mark="radio" name="ds-pay" title="Targeta de l’Associació de Veïns del Barri Antic" sub="A la pàgina segura del banc" checked={pick === 'b'} onselect={() => (pick = 'b')}>
          {#snippet leading()}<CardFace variant="dashed" />{/snippet}
        </ListRow>
        <ListRow title="612 34 56 78" sub="mark none: an info row">
          {#snippet leading()}<CardFace />{/snippet}
        </ListRow>
      </div>
    {/snippet}
    {@render cell('mark radio, checked and not (radio-dot); a trailing bin; a long title; mark none', rows)}
    {#snippet faces()}
      <div class="ds-pay__faces">
        <CardFace brand="visa" /><CardFace brand="mastercard" /><CardFace brand="amex" /><CardFace brand="diners" /><CardFace brand="jcb" /><CardFace /><CardFace variant="dashed" /><CardFace brand="visa" size="s" />
      </div>
    {/snippet}
    {@render cell('CardFace: visa · mastercard · amex (its blue face) · diners · jcb · no mark · dashed · size s', faces)}
  </div>

  <h3>B21 · MoneyToken</h3>
  <div class="ds-gallery__grid">
    {#snippet money()}
      <div class="ds-pay__notes">
        <MoneyToken color="cyan" value="20" unit="€" count={counts.n20} label="20 €" removeLabel="Treu" onadd={() => counts.n20++} onremove={() => counts.n20--} />
        <MoneyToken color="red" value="10" unit="€" count={counts.n10} label="10 €" removeLabel="Treu" onadd={() => counts.n10++} onremove={() => counts.n10--} />
        <MoneyToken color="orange" value="50" unit="€" count={counts.n50} label="50 €" removeLabel="Treu" onadd={() => counts.n50++} onremove={() => counts.n50--} />
        <MoneyToken color="green" value="100" unit="€" label="100 €" removeLabel="Treu" />
      </div>
      <div class="ds-pay__coins">
        <MoneyToken shape="coin" color="silver" rim="gold" value="1" unit="€" count={counts.c1} label="1 €" removeLabel="Treu" onadd={() => counts.c1++} onremove={() => counts.c1--} />
        <MoneyToken shape="coin" color="gold" value="50" unit="c" count={counts.c50} label="50 cèntims" removeLabel="Treu" onadd={() => counts.c50++} onremove={() => counts.c50--} />
        <MoneyToken shape="coin" color="gold" rim="silver" value="2" unit="€" label="2 €" removeLabel="Treu" />
      </div>
    {/snippet}
    {@render cell('notes: none, one, ×2, ×3 (copies peek behind: money-add); coins bimetal and plain, the figure large, the unit small on its right', money)}
  </div>

  <h3>B22 · TotalLine</h3>
  <div class="ds-gallery__grid">
    {#snippet totals()}
      <div class="ds-pay__rows">
        <TotalLine label="Total" note="IVA inclòs, 0,23 €" amount="2,50 €" />
        <TotalLine label="Total" note="IVA inclòs: 10 % menjar i begudes, 21 % alcohol" amount="128,50 €"><p>No hi ha dret de desistiment.</p></TotalLine>
      </div>
    {/snippet}
    {@render cell('a dashed tear rule; a long note wraps under the label, the amount stays on the end side; small print as children', totals)}
  </div>
</section>

<style>
  @layer app {
    .ds-pay__stack,
    .ds-pay__rows {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
      width: min(100%, 22rem);
    }

    .ds-pay__stack {
      gap: 0;
    }

    .ds-pay__text {
      margin: 0;
      color: var(--color-text-soft);
      font-size: var(--text-sm);
    }

    .ds-pay__trio {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: var(--space-3);
      width: min(100%, 22rem);
    }

    .ds-pay__faces {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3);
      align-items: center;
    }

    .ds-pay__notes {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: var(--space-3);
      width: min(100%, 22rem);
      padding-top: var(--space-4);
    }

    .ds-pay__coins {
      display: flex;
      gap: var(--space-5);
      padding-top: var(--space-4);
    }
  }
</style>
