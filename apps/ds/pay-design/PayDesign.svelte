<!--
  «Com pagues?» round 3: the design options (the user, 18 Dec: "that doesnt match our visual style. but our visual
  language has flaws and maybe would clutter too much the ui, please think well and come up with new components and
  patterns. and i'm unsure if wraping everything in a box matches our design system, anyways, consider both options";
  then "also explore using a tab component similar to the one used in console"). Every state of A (boxed: one Tray
  holds the picker and the details), B (unboxed: on the sheet, structured by type, hairlines and alignment) and C (the
  console's folder tabs, stacked, joined to an ink-outlined Tray), then the new components. Captions in English with
  GLOSSARY.md's terms; the specimens' words are UI content, so Catalan.
-->
<script lang="ts">
  import CardFace from '../../../packages/ui/components/CardFace.svelte';
  import IconButton from '../../../packages/ui/components/IconButton.svelte';
  import ListRow from '../../../packages/ui/components/ListRow.svelte';
  import MoneyToken from '../../../packages/ui/components/MoneyToken.svelte';
  import OptionTabs, { type OptionTab } from '../../../packages/ui/components/OptionTabs.svelte';
  import Tabs from '../../../packages/ui/components/Tabs.svelte';
  import TotalLine from '../../../packages/ui/components/TotalLine.svelte';
  import Tray from '../../../packages/ui/components/Tray.svelte';
  import PayScreen, { type Option, type ScreenState } from './PayScreen.svelte';
  import { W, type Way } from './words.ts';
  import './pay-design.css';

  const OPTIONS: readonly { id: Option; name: string }[] = [
    { id: 'A', name: 'A · boxed (OptionTabs pill in a Tray)' },
    { id: 'B', name: 'B · unboxed (OptionTabs underline on the sheet)' },
    { id: 'C', name: 'C · folder tabs (the console’s B3 look, stacked)' },
  ];
  const STATES: readonly { n: number; slug: string; caption: string; state: ScreenState }[] = [
    { n: 1, slug: 'bizum', caption: 'Bizum, empty field', state: { way: 'bizum' } },
    { n: 2, slug: 'bizum-kept', caption: 'Bizum with a kept number', state: { way: 'bizum', keptPhone: true } },
    { n: 3, slug: 'card-kept', caption: 'Targeta with a kept card + «Una altra targeta»', state: { way: 'card', keptCard: true } },
    { n: 4, slug: 'card-new', caption: 'Targeta, no kept card, «Recorda-la per a la propera»', state: { way: 'card' } },
    { n: 5, slug: 'cash', caption: 'Efectiu: notes and coins with counts', state: { way: 'cash', cash: { n10: 2, c2: 1 } } },
    { n: 6, slug: 'terminal', caption: 'Datàfon', state: { way: 'terminal' } },
    { n: 7, slug: 'total', caption: 'The total line, its small print, the main button', state: { way: 'bizum', total: true } },
  ];

  // Specimens for the components section.
  const WAYS = [
    { id: 'bizum', label: W.bizum, icon: 'phone' },
    { id: 'card', label: W.card, icon: 'card-pay' },
    { id: 'cash', label: W.cash, icon: 'banknote-coin' },
    { id: 'terminal', label: W.terminal, icon: 'pay-terminal' },
  ] as const satisfies readonly OptionTab<Way>[];
  const LONG: readonly OptionTab<string>[] = [
    { id: 'a', label: 'Targeta regal de la comissió', icon: 'gift' },
    { id: 'b', label: 'Bizum', icon: 'phone' },
    { id: 'c', label: 'Efectiu', icon: 'banknote-coin' },
  ];
  let pill = $state<Way>('card');
  let under = $state<Way>('cash');
  let folder = $state<Way>('terminal');
  let long = $state('a');
  let consoleTab = $state<Way>('card');
  let pick = $state<'a' | 'b'>('a');
  let counts = $state<Record<string, number>>({ n20: 0, n10: 1, n50: 3, c1: 0, c50: 2 });
</script>

<main class="page" data-density="phone" data-motion="full" data-ground="night">
  <header class="intro">
    <h1>«Com pagues?» · three looks</h1>
    <p>
      comandes’s structure (Bizum first; four ways, now | later; the details under them; a kept card as two radio rows;
      cash as notes and coins; the total with its small print), in our language. A keeps one box, B has none, C uses the
      console’s folder tabs. Every control works.
    </p>
  </header>

  {#each OPTIONS as o (o.id)}
    <h2 class="option-title">{o.name}</h2>
    {#each STATES as s (s.n)}
      <section class="shot" id="{o.id}-{s.n}" data-shot="{o.id}-{s.n}-{s.slug}">
        <p class="shot__caption">{o.id}-{s.n} · {s.caption}</p>
        <PayScreen option={o.id} initial={s.state} />
      </section>
    {/each}
  {/each}

  <h2 class="option-title">In context: the whole Cistella, 390 × 844</h2>
  {#each OPTIONS as o (o.id)}
    <section class="ctx-shot" id="{o.id}-ctx" data-ctx="{o.id}-ctx">
      <p class="shot__caption">{o.id}-ctx · {o.name}, Targeta with a kept card</p>
      <PayScreen option={o.id} initial={{ way: 'card', keptCard: true }} context />
    </section>
  {/each}

  <h2 class="option-title">New components</h2>
  <section class="shot components" id="components" data-shot="components">
    <h3>B18 · OptionTabs</h3>
    <p class="note">look pill (in a Tray), the split after two</p>
    <Tray head={pillHead} />
    {#snippet pillHead()}<OptionTabs options={WAYS} bind:value={pill} label="Com pagues" look="pill" split={2} />{/snippet}
    <p class="note">look underline (on the sheet)</p>
    <OptionTabs options={WAYS} bind:value={under} label="Com pagues" look="underline" split={2} />
    <p class="note">look folder, joined to a Tray line="ink"</p>
    <div class="stack0">
      <OptionTabs options={WAYS} bind:value={folder} label="Com pagues" look="folder" split={2} />
      <Tray line="ink"><p class="specimen-text">El que la manera triada necessita.</p></Tray>
    </div>
    <p class="note">a long name wraps, balanced; the others keep their row</p>
    <Tray head={longHead} />
    {#snippet longHead()}<OptionTabs options={LONG} bind:value={long} label="Com pagues" look="pill" />{/snippet}
    <p class="note">for comparison, the console’s B3 Tabs as they are, at 390 px: three of the four ways collapse to their icon (#44)</p>
    <Tabs tabs={WAYS} bind:selected={consoleTab} label="Com pagues">
      {#snippet panel(id)}<p class="specimen-text">{id}</p>{/snippet}
    </Tabs>

    <h3>C5 · Tray</h3>
    <p class="note">line hair (default) · line ink · line none</p>
    <div class="trio">
      <Tray padding="s"><p class="specimen-text">hair</p></Tray>
      <Tray padding="s" line="ink"><p class="specimen-text">ink</p></Tray>
      <Tray padding="s" line="none"><p class="specimen-text">none</p></Tray>
    </div>

    <h3>B19 · ListRow + B20 · CardFace</h3>
    <p class="note">mark radio, checked and not; a trailing bin; a long title</p>
    <div class="rows">
      <ListRow mark="radio" name="spec" title="···4242" sub="Caduca 08/28" checked={pick === 'a'} onselect={() => (pick = 'a')}>
        {#snippet leading()}<CardFace brand="mastercard" />{/snippet}
        {#snippet trailing()}<IconButton icon="trash" label="Oblida la targeta" variant="bare" />{/snippet}
      </ListRow>
      <ListRow mark="radio" name="spec" title="Targeta de l’Associació de Veïns del Barri Antic" sub="A la pàgina segura del banc" checked={pick === 'b'} onselect={() => (pick = 'b')}>
        {#snippet leading()}<CardFace variant="dashed" />{/snippet}
      </ListRow>
      <ListRow title="612 34 56 78" sub="mark none: an info row">
        {#snippet leading()}<CardFace />{/snippet}
      </ListRow>
    </div>
    <p class="note">CardFace: visa · mastercard · amex · diners · jcb · no mark · dashed · size s</p>
    <div class="faces">
      <CardFace brand="visa" /><CardFace brand="mastercard" /><CardFace brand="amex" /><CardFace brand="diners" /><CardFace brand="jcb" /><CardFace /><CardFace variant="dashed" /><CardFace brand="visa" size="s" />
    </div>

    <h3>B21 · MoneyToken</h3>
    <p class="note">notes: none, one, ×2 and ×3 (copies peek behind); coins: bimetal and plain</p>
    <div class="cash-spec">
      <MoneyToken color="cyan" value="20" unit="€" count={counts.n20} label="20 €" removeLabel="Treu" onadd={() => counts.n20++} onremove={() => counts.n20--} />
      <MoneyToken color="red" value="10" unit="€" count={counts.n10} label="10 €" removeLabel="Treu" onadd={() => counts.n10++} onremove={() => counts.n10--} />
      <MoneyToken color="orange" value="50" unit="€" count={counts.n50} label="50 €" removeLabel="Treu" onadd={() => counts.n50++} onremove={() => counts.n50--} />
      <MoneyToken color="green" value="100" unit="€" count={0} label="100 €" removeLabel="Treu" />
    </div>
    <div class="coin-spec">
      <MoneyToken shape="coin" color="silver" rim="gold" value="1" unit="€" count={counts.c1} label="1 €" removeLabel="Treu" onadd={() => counts.c1++} onremove={() => counts.c1--} />
      <MoneyToken shape="coin" color="gold" value="50" unit="c" count={counts.c50} label="50 cent" removeLabel="Treu" onadd={() => counts.c50++} onremove={() => counts.c50--} />
      <MoneyToken shape="coin" color="gold" rim="silver" value="2" unit="€" label="2 €" removeLabel="Treu" />
    </div>

    <h3>B22 · TotalLine</h3>
    <p class="note">dashed rule · a long note wraps under the label, the amount stays on the end side</p>
    <TotalLine label="Total" note="IVA inclòs, 0,23 €" amount="2,50 €" />
    <TotalLine label="Total" note="IVA inclòs: 10 % menjar i begudes, 21 % alcohol" amount="128,50 €"><p>No hi ha dret de desistiment.</p></TotalLine>
  </section>
</main>
