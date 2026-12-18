<!--
  One phone screen of «Com pagues?» in one option (A boxed, B unboxed, C the console's folder tabs) and one state. It is
  live: every control works, so the page can be tried with a finger. The order of things is comandes's (D632, second
  round); only the look differs.
-->
<script lang="ts">
  import Button from '../../../packages/ui/components/Button.svelte';
  import CardFace from '../../../packages/ui/components/CardFace.svelte';
  import IconButton from '../../../packages/ui/components/IconButton.svelte';
  import ListRow from '../../../packages/ui/components/ListRow.svelte';
  import MoneyToken from '../../../packages/ui/components/MoneyToken.svelte';
  import OptionTabs, { type OptionTab } from '../../../packages/ui/components/OptionTabs.svelte';
  import SectionTitle from '../../../packages/ui/components/SectionTitle.svelte';
  import Switch from '../../../packages/ui/components/Switch.svelte';
  import TextField from '../../../packages/ui/components/TextField.svelte';
  import TextLink from '../../../packages/ui/components/TextLink.svelte';
  import TotalLine from '../../../packages/ui/components/TotalLine.svelte';
  import Tray from '../../../packages/ui/components/Tray.svelte';
  import Icon from '../../../packages/ui/icons/Icon.svelte';
  import ChoiceCards, { type ChoiceCard } from '../../../packages/ui/components/ChoiceCards.svelte';
  import '../../../packages/ui/components/sheet.css';
  import CartLine from '../../player/ordering/components/CartLine.svelte';
  import DestinationLine from '../../player/ordering/components/DestinationLine.svelte';
  import { CTX_LINES } from './cart-fixture.ts';
  import PayMark from './PayMark.svelte';
  import { W, buttonSub, type Way } from './words.ts';

  export type Option = 'A' | 'B' | 'C';
  export interface ScreenState {
    way: Way;
    keptPhone?: boolean;
    keptCard?: boolean;
    cash?: Readonly<Record<string, number>>;
    total?: boolean;
  }

  let { option, initial, context = false }: { option: Option; initial: ScreenState; context?: boolean } = $props();
  let handover = $state<('delivery' | 'pickup')[]>(['delivery']);
  let name = $state('');
  const HANDOVER: ChoiceCard<'delivery' | 'pickup'>[] = [
    { id: 'delivery', label: 'Te la portem', picture: { kind: 'icon', icon: 'tray-hand' } },
    { id: 'pickup', label: 'A la barra', picture: { kind: 'icon', icon: 'pint-hand' } },
  ];
  const noop = (): void => {
    // the context's lines change nothing
  };

  // Each screen keeps its own copy (the page is a set of independent mockups).
  // svelte-ignore state_referenced_locally
  let way = $state<Way>(initial.way);
  // svelte-ignore state_referenced_locally
  let keptPhone = $state(initial.keptPhone ?? false);
  // svelte-ignore state_referenced_locally
  let keptCard = $state(initial.keptCard ?? false);
  let cardPick = $state<'kept' | 'other'>('kept');
  let remember = $state(false);
  let exact = $state(false);
  let phone = $state('');
  // svelte-ignore state_referenced_locally
  let cash = $state<Record<string, number>>({ ...(initial.cash ?? {}) });
  const uid = $props.id();

  const WAYS: readonly OptionTab<Way>[] = [
    { id: 'bizum', label: W.bizum, picture: bizumMark },
    { id: 'card', label: W.card, icon: 'card-pay' },
    { id: 'cash', label: W.cash, picture: notesMark },
    { id: 'terminal', label: W.terminal, picture: terminalMark },
  ];
  const LOOK = { A: 'pill', B: 'underline', C: 'folder' } as const;

  const NOTES = [
    { id: 'n5', value: '5', color: 'grey', cents: 500 },
    { id: 'n10', value: '10', color: 'red', cents: 1000 },
    { id: 'n20', value: '20', color: 'cyan', cents: 2000 },
    { id: 'n50', value: '50', color: 'orange', cents: 5000 },
  ] as const;
  const COINS = [
    { id: 'c50', value: '50', unit: 'c', color: 'gold', rim: null, cents: 50 },
    { id: 'c1', value: '1', unit: '€', color: 'silver', rim: 'gold', cents: 100 },
    { id: 'c2', value: '2', unit: '€', color: 'gold', rim: 'silver', cents: 200 },
  ] as const;
  const brought = $derived([...NOTES, ...COINS].reduce((sum, t) => sum + (cash[t.id] ?? 0) * t.cents, 0));
  const add = (id: string) => {
    exact = false;
    cash[id] = (cash[id] ?? 0) + 1;
  };
  const remove = (id: string) => (cash[id] = Math.max(0, (cash[id] ?? 0) - 1));
  const eur = (cents: number) => `${(cents / 100).toLocaleString('ca', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })} €`;
  const changeLine = $derived(brought >= 1250 ? `Portes ${eur(brought)}: et tornem ${eur(brought - 1250)}` : `Falten ${eur(1250 - brought)}`);
  const payNow = $derived(way === 'bizum' || way === 'card');
</script>

{#snippet bizumMark()}<PayMark name="bizum" />{/snippet}
{#snippet notesMark()}<PayMark name="notes" />{/snippet}
{#snippet terminalMark()}<PayMark name="terminal" />{/snippet}

{#snippet bin(label: string)}
  <IconButton icon="trash" {label} variant="bare" size="m" />
{/snippet}

{#snippet details()}
  <div class="details" data-way={way}>
    {#if way === 'bizum'}
      {#if keptPhone}
        <div class="rows">
          <ListRow title={W.keptPhone} sub={W.phone}>
            {#snippet leading()}<span class="row-icon"><Icon name="phone" /></span>{/snippet}
            {#snippet trailing()}<TextLink label={W.change} onclick={() => (keptPhone = false)} />{@render bin(W.forgetPhone)}{/snippet}
          </ListRow>
        </div>
      {:else}
        <TextField label={W.phone} type="tel" inputmode="numeric" autocomplete="tel-national" placeholder={W.phonePlaceholder} prefixIcon="phone" bind:value={phone} />
      {/if}
    {:else if way === 'card'}
      {#if keptCard}
        <div class="rows" role="radiogroup" aria-label={W.card}>
          <ListRow mark="radio" name="{uid}-card" title={W.keptCard} sub={W.keptCardSub} checked={cardPick === 'kept'} onselect={() => (cardPick = 'kept')}>
            {#snippet leading()}<CardFace brand="visa" />{/snippet}
            {#snippet trailing()}{@render bin(W.forgetCard)}{/snippet}
          </ListRow>
          <ListRow mark="radio" name="{uid}-card" title={W.otherCard} sub={W.bankLine} checked={cardPick === 'other'} onselect={() => (cardPick = 'other')}>
            {#snippet leading()}<CardFace variant="dashed" />{/snippet}
          </ListRow>
        </div>
      {:else}
        <div class="rows">
          <ListRow title={W.otherCard} sub={W.bankLine}>
            {#snippet leading()}<CardFace variant="dashed" />{/snippet}
          </ListRow>
          <div class="switch-row"><Switch label={W.remember} checked={remember} onchange={(on) => (remember = on)} /></div>
        </div>
      {/if}
    {:else if way === 'cash'}
      <div class="cash">
        <p class="cash__ask">{W.cashAsk}<span class="cash__note">{` · ${W.optional}`}</span></p>
        <div class="cash__notes">
          {#each NOTES as n (n.id)}
            <MoneyToken shape="note" color={n.color} value={n.value} unit="€" count={cash[n.id] ?? 0} label="{n.value} €" removeLabel="Treu un bitllet de {n.value} €" onadd={() => add(n.id)} onremove={() => remove(n.id)} />
          {/each}
        </div>
        <div class="cash__coins">
          {#each COINS as c (c.id)}
            <MoneyToken shape="coin" color={c.color} rim={c.rim} value={c.value} unit={c.unit} count={cash[c.id] ?? 0} label="{c.value} {c.unit}" removeLabel="Treu una moneda de {c.value} {c.unit}" onadd={() => add(c.id)} onremove={() => remove(c.id)} />
          {/each}
          <Button
            class="cash__exact"
            color={exact ? 'gold' : 'navy'}
            size="xs"
            label={W.exact}
            pressed={exact}
            pattern="stripes"
            sound={exact ? 'switchOff' : 'switchOn'}
            onclick={() => {
              exact = !exact;
              if (exact) cash = {};
            }}
          />
        </div>
        <p class="cash__change" aria-live="polite" data-quiet={!exact && brought === 0 ? '' : undefined}>
          {exact ? W.exactLine : brought > 0 ? changeLine : W.cashWhy}
        </p>
      </div>
    {:else}
      <p class="info-line"><span class="row-icon"><PayMark name="terminal" /></span>{W.terminalLine}</p>
    {/if}
  </div>
{/snippet}

{#snippet picker()}
  <OptionTabs options={WAYS} bind:value={way} label={W.ways} look={LOOK[option]} split={2} />
{/snippet}

{#snippet receipt(lines: boolean)}
  {#if lines}
    <div class="ctx-lines">
      {#each CTX_LINES as l (l.line.id)}
        <CartLine view={l} cart={CTX_LINES.map((x) => x.line)} refused={null} max={20} locked={false} onquantity={noop} onfix={noop} />
      {/each}
    </div>
  {:else}
    <ul class="lines">
      <li><span class="lines__qty">3 ×</span><span class="lines__name">Estrella</span><span class="lines__price">7,50 €</span></li>
      <li><span class="lines__qty">1 ×</span><span class="lines__name">Gin tònic amb llimona i ginebra de la casa</span><span class="lines__price">5,00 €</span></li>
    </ul>
  {/if}
  <TotalLine label={W.total} note={W.vat} amount={W.amount}>
    <p>{W.noWithdrawal} {W.seller}</p>
    <p class="links"><TextLink label={W.privacy} /><TextLink label={W.whoSells} /></p>
  </TotalLine>
{/snippet}

{#snippet order(lines: boolean)}
  {#if option === 'B'}<div class="bare">{@render receipt(lines)}</div>{:else}<Tray>{@render receipt(lines)}</Tray>{/if}
{/snippet}

{#snippet pay()}
  {#if option === 'A'}
    <Tray head={picker}>{@render details()}</Tray>
  {:else if option === 'B'}
    <div class="bare">{@render picker()}{@render details()}</div>
  {:else}
    <div class="folder">{@render picker()}<Tray line="ink">{@render details()}</Tray></div>
  {/if}
{/snippet}

{#snippet main()}
  <Button color="green" size="l" icon={payNow ? 'lock' : null} label={W.orderPay} sub={buttonSub(way, keptCard && cardPick === 'kept')} />
{/snippet}

{#if context}
  <div class="phone" data-option={option}>
    <div class="sheet ctx-sheet" data-draggable {...{ open: '' }}>
      <div class="sheet__bar">
        <span class="sheet__handle" aria-hidden="true"></span>
        <IconButton class="sheet__corner sheet__back" icon="chevron-left" label="Enrere" />
        <h1 class="sheet__title">Cistella</h1>
        <IconButton class="sheet__corner sheet__close" icon="close" label="Tanca" />
      </div>
      <div class="sheet__body">
        {@render order(true)}
        <section class="ctx-section">
          <SectionTitle label="Com t’ho donem?" />
          <ChoiceCards options={HANDOVER} value={handover} label="Com t’ho donem?" onchange={(v) => (handover = v)} />
        </section>
        <section class="ctx-section">
          <SectionTitle label="On et trobem?" />
          <DestinationLine text="A la taula B3" empty={false} ring={false} onopen={noop} />
        </section>
        <TextField label="Com et cridem?" labelLook="caps" labelNote="opcional" placeholder="El teu nom" bind:value={name} />
        <section class="ctx-section">
          <SectionTitle label={W.title} />
          {@render pay()}
        </section>
      </div>
      <div class="sheet__footer">{@render main()}</div>
    </div>
  </div>
{:else}
  <div class="screen" data-option={option}>
    {#if initial.total}
      <SectionTitle label="La teva comanda" />
      {@render order(false)}
    {:else}
      <SectionTitle label={W.title} />
      {@render pay()}
    {/if}
    <div class="screen__foot">{@render main()}</div>
  </div>
{/if}
