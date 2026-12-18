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
  import { W, buttonSub, type Way } from './words.ts';

  export type Option = 'A' | 'B' | 'C';
  export interface ScreenState {
    way: Way;
    keptPhone?: boolean;
    keptCard?: boolean;
    cash?: Readonly<Record<string, number>>;
    total?: boolean;
  }

  let { option, initial }: { option: Option; initial: ScreenState } = $props();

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
    { id: 'cash', label: W.cash, icon: 'banknote-coin' },
    { id: 'terminal', label: W.terminal, icon: 'pay-terminal' },
  ];
  const LOOK = { A: 'pill', B: 'underline', C: 'folder' } as const;

  const NOTES = [
    { id: 'n5', value: '5', color: 'grey', cents: 500 },
    { id: 'n10', value: '10', color: 'red', cents: 1000 },
    { id: 'n20', value: '20', color: 'cyan', cents: 2000 },
    { id: 'n50', value: '50', color: 'orange', cents: 5000 },
  ] as const;
  const COINS = [
    { id: 'c50', value: '50', unit: 'cent', color: 'gold', rim: null, cents: 50 },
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

{#snippet bizumMark()}
  <svg class="bizum-mark" viewBox="0 0 38.1 50" aria-hidden="true" focusable="false"
    ><path
      fill="currentColor"
      d="M9.2,17.9c1.8,1.3,4.4,0.9,5.7-0.9l4.8-6.6C21,8.6,20.6,6,18.8,4.7c-1.8-1.3-4.4-0.9-5.7,0.9 l-4.8,6.6C7,14,7.4,16.5,9.2,17.9z M31,8.6c-1.8-1.3-4.4-0.9-5.7,0.9L6.1,35.8c-1.3,1.8-0.9,4.4,0.9,5.7c1.8,1.3,4.4,0.9,5.7-0.9 l19.1-26.3C33.2,12.5,32.8,9.9,31,8.6z M7.4,6.5c1.3-1.8,0.9-4.4-0.9-5.7C4.7-0.5,2.1-0.2,0.8,1.7C-0.5,3.5-0.2,6,1.7,7.4 C3.5,8.7,6,8.3,7.4,6.5z M36.4,42.6c-1.8-1.3-4.4-0.9-5.7,0.9c-1.3,1.8-0.9,4.4,0.9,5.7c1.8,1.3,4.4,0.9,5.7-0.9 C38.6,46.5,38.2,44,36.4,42.6z M28.9,32.2c-1.8-1.3-4.4-0.9-5.7,0.9l-4.8,6.6c-1.3,1.8-0.9,4.4,0.9,5.7c1.8,1.3,4.4,0.9,5.7-0.9 l4.8-6.6C31.1,36.1,30.7,33.5,28.9,32.2z"
    /></svg
  >
{/snippet}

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
        </div>
        <div class="switch-row"><Switch label={W.exact} checked={exact} onchange={(on) => { exact = on; if (on) cash = {}; }} /></div>
        <p class="cash__change" aria-live="polite">
          {#if brought > 0}<Icon name="cash-hand" />{changeLine}{:else}&nbsp;{/if}
        </p>
      </div>
    {:else}
      <p class="info-line"><span class="row-icon"><Icon name="pay-terminal" /></span>{W.terminalLine}</p>
    {/if}
  </div>
{/snippet}

{#snippet picker()}
  <OptionTabs options={WAYS} bind:value={way} label={W.ways} look={LOOK[option]} split={2} />
{/snippet}

<div class="screen" data-option={option}>
  {#if initial.total}
    {#snippet receipt()}
      <ul class="lines">
        <li><span class="lines__qty">3 ×</span><span class="lines__name">Estrella</span><span class="lines__price">7,50 €</span></li>
        <li><span class="lines__qty">1 ×</span><span class="lines__name">Gin tònic amb llimona i ginebra de la casa</span><span class="lines__price">5,00 €</span></li>
      </ul>
      <TotalLine label={W.total} note={W.vat} amount={W.amount}>
        <p>{W.noWithdrawal} {W.seller}</p>
        <p class="links"><TextLink label={W.privacy} /><TextLink label={W.whoSells} /></p>
      </TotalLine>
    {/snippet}
    <SectionTitle label="La teva comanda" />
    {#if option === 'B'}<div class="bare">{@render receipt()}</div>{:else}<Tray>{@render receipt()}</Tray>{/if}
  {:else}
    <SectionTitle label={W.title} />
    {#if option === 'A'}
      <Tray head={picker}>{@render details()}</Tray>
    {:else if option === 'B'}
      <div class="bare">{@render picker()}{@render details()}</div>
    {:else}
      <div class="folder">{@render picker()}<Tray line="ink">{@render details()}</Tray></div>
    {/if}
  {/if}
  <div class="screen__foot">
    <Button color="green" size="l" icon={payNow ? 'lock' : null} label={W.orderPay} sub={buttonSub(way, keptCard && cardPick === 'kept')} />
  </div>
</div>
