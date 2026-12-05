<!--
  The gallery's «Comandes» section (apps/player/ordering/COMPONENTS.md): every design-system component ordering adds or
  changes, in every state, at the phone's density on the night ground, with its motion live (ANIMATIONS.md ›
  Ordering): A10 SummaryBar, B11 QuantityStepper, B12 ChoiceChips, B13 RadioCard, E7 RollingNumber, E8 StatusSteps,
  G6 NumberDisc, G7 Stamp, H2 StickerImage, the icons, motion/fly.ts and presence.ts, and the changed CornerButton,
  Sheet, Notice and Button (`rolling`). Captions are English with GLOSSARY.md's terms; the specimens' words are UI content, so Catalan.
  The stickers are comandes's (design/illustrations).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import ChoiceChips, { type ChoiceOption } from '../../../packages/ui/components/ChoiceChips.svelte';
  import CornerButton, { type CornerBadge } from '../../../packages/ui/components/CornerButton.svelte';
  import Notice from '../../../packages/ui/components/Notice.svelte';
  import NumberDisc from '../../../packages/ui/components/NumberDisc.svelte';
  import QuantityStepper from '../../../packages/ui/components/QuantityStepper.svelte';
  import RadioCard from '../../../packages/ui/components/RadioCard.svelte';
  import RadioCardGroup from '../../../packages/ui/components/RadioCardGroup.svelte';
  import RollingNumber from '../../../packages/ui/components/RollingNumber.svelte';
  import Sheet from '../../../packages/ui/components/Sheet.svelte';
  import Stamp from '../../../packages/ui/components/Stamp.svelte';
  import StatusSteps, { type StatusStep } from '../../../packages/ui/components/StatusSteps.svelte';
  import StickerImage from '../../../packages/ui/components/StickerImage.svelte';
  import SummaryBar from '../../../packages/ui/components/SummaryBar.svelte';
  import Button from '../../../packages/ui/components/Button.svelte';
  import Icon from '../../../packages/ui/icons/Icon.svelte';
  import StickerIcon from '../../../packages/ui/icons/StickerIcon.svelte';
  import { flyTo } from '../../../packages/ui/motion/fly.ts';
  import { dropAway, liftAway, stampLift } from '../../../packages/ui/motion/presence.ts';
  import cervesa from '../stickers/product-cervesa.svg';
  import combinat from '../stickers/product-combinat.svg';
  import ginTonica from '../stickers/combination-combinat-gin-tonica.svg';
  import redBull from '../stickers/option-combinat-red-bull.svg';
  import cartro from '../stickers/product-cartro-normal.svg';
  import patates from '../stickers/product-patates-xips.svg';
  import applePayMark from '../../player/ordering/assets/apple-pay-mark.svg';
  import googlePayMark from '../../player/ordering/assets/google-pay-mark.svg';
  import OrderBanner from '../../player/ordering/components/OrderBanner.svelte';
  import { PILL_LOOK, type PillView } from '../../player/ordering/logic/pill.ts';
  import './ordering.css';

  let { cell }: { cell: Snippet<[string, Snippet]> } = $props();

  const euros = new Intl.NumberFormat('ca', { style: 'currency', currency: 'EUR' });
  const money = (cents: number) => euros.format(cents / 100);

  // ---- the cart: a flight lands in the bar, which bumps; the bar drops away when it's empty
  let cart = $state({ count: 2, cents: 600 });
  let bump = $state(0);
  let flying: HTMLElement | undefined = $state();
  let barDisc: HTMLElement | undefined = $state();
  async function addBeer(): Promise<void> {
    const from = flying;
    if (from) await flyTo({ from, to: () => barDisc ?? null, waitMs: cart.count === 0 ? 120 : 0 });
    cart = { count: cart.count + 1, cents: cart.cents + 300 };
    bump++;
  }

  // ---- steppers
  let rowQty = $state(0);
  let lineQty = $state(1);
  let pageQty = $state(1);

  // ---- chips
  const KINDS: ChoiceOption<'gin' | 'rom' | 'vodka' | 'whisky'>[] = [
    { id: 'gin', label: 'Gin' },
    { id: 'rom', label: 'Rom' },
    { id: 'vodka', label: 'Vodka' },
    { id: 'whisky', label: 'Whisky', disabled: true, note: 'Esgotat' },
  ];
  let kind: ('gin' | 'rom' | 'vodka' | 'whisky')[] = $state(['gin']);
  const MIXERS: ChoiceOption<'llimona' | 'tonica' | 'cola' | 'redbull'>[] = [
    { id: 'llimona', label: 'Fanta Llimona' },
    { id: 'tonica', label: 'Tònica' },
    { id: 'cola', label: 'Coca-Cola' },
    { id: 'redbull', label: 'Red Bull', sub: '+1,00 €', note: 'Queden 2', noteColor: 'orange' },
  ];
  /** The product page's quick picks (comandes's `suggestions`): one tap fills every group. */
  const QUICK: ChoiceOption<'gintonic' | 'roncola' | 'vodka-llimona' | 'whisky-cola'>[] = [
    { id: 'gintonic', label: 'Gintònic', picture: ginTonica },
    { id: 'roncola', label: 'Roncola', picture: combinat },
    { id: 'vodka-llimona', label: 'Vodka llimona', picture: ginTonica },
    { id: 'whisky-cola', label: 'Whisky-cola', picture: redBull },
  ];
  let quick: ('gintonic' | 'roncola' | 'vodka-llimona' | 'whisky-cola')[] = $state(['gintonic']);
  let mixers: ('llimona' | 'tonica' | 'cola' | 'redbull')[] = $state(['tonica', 'redbull']);
  const CATEGORIES: ChoiceOption<string>[] = ['Cartrons', 'Begudes', 'Cerveses', 'Vins', 'Combinats', 'Menjar', 'Postres'].map((label) => ({ id: label.toLowerCase(), label }));
  let category: string[] = $state(['cartrons']);
  let missing: 'red' | null = $state(null);
  function ringMissing(): void {
    missing = 'red';
    setTimeout(() => (missing = null), 1000);
  }
  function nextCategory(): void {
    const at = CATEGORIES.findIndex((c) => c.id === category[0]);
    const next = CATEGORIES[(at + 1) % CATEGORIES.length];
    if (next) category = [next.id];
  }

  // ---- radio cards
  let handover: 'table' | 'bar' | 'place' = $state('table');
  let pay: 'applePay' | 'googlePay' | 'card' | 'later' = $state('applePay');
  const APPLE_PAY_MARK = { src: applePayMark, width: 165.52, height: 105.97 };
  const GOOGLE_PAY_MARK = { src: googlePayMark, width: 752, height: 400 };

  // ---- rolling numbers
  const AMOUNTS = [950, 1000, 1400, 950, 12550];
  let amountAt = $state(0);
  const amount = $derived(money(AMOUNTS[amountAt % AMOUNTS.length] ?? 0));

  // ---- steps
  const STEPS: StatusStep[] = [{ label: 'Rebuda', icon: 'check' }, { label: 'Llesta', icon: 'bell' }, { label: 'Lliurada', icon: 'check' }];
  const STEPS_4: StatusStep[] = [{ label: 'Rebuda' }, { label: 'Llesta', icon: 'bell' }, { label: 'De camí', icon: 'chevron-right' }, { label: 'Lliurada', icon: 'check' }];
  let live = $state(0);

  // ---- the number
  let number: string | null = $state(null);
  let reveal = $state(0);
  function arrive(): void {
    number = number === '23' ? '107' : '23';
    reveal++;
  }

  // ---- stamps
  let stampKey = $state(0);
  let stamped = $state(true);

  // ---- stickers
  const SWAPS = [combinat, ginTonica, redBull];
  let swapAt = $state(0);

  // ---- the corner's badge
  const BADGES: { name: string; badge: CornerBadge | null }[] = [
    { name: 'none', badge: null },
    { name: 'cart: the count', badge: { text: '3', color: 'orange' } },
    { name: 'placed: the number, the running ring', badge: { text: '23', color: 'snow', ring: 'running' } },
    { name: 'ready: green, ✓', badge: { text: '23', color: 'green', icon: 'check' } },
    { name: 'taken: green, on its way', badge: { text: '23', color: 'green', icon: 'chevron-right' } },
    { name: 'awaiting payment: the bank card, no «!»', badge: { text: '', color: 'orange', icon: 'card-pay' } },
  ];
  let badgeAt = $state(1);
  let kick = $state(0);
  const badge = $derived(BADGES[badgeAt]?.badge ?? null);
  function ready(): void {
    badgeAt = 3;
    kick++;
  }

  // ---- the sheet out of the bottom's centre, its banner, the notices
  let sheetOpen = $state(false);
  let bannerOn = $state(false);
  /** The banner's order: a part ready to collect (its sticker). */
  const BANNER_PILL: PillView = {
    orderId: 'o',
    moment: 'readyPickup',
    part: true,
    number: '23',
    numberIcon: null,
    ...PILL_LOOK.readyPickup,
    sticker: { url: cervesa, mediaType: 'image/svg+xml' },
    stickerKey: 'a',
    mark: null,
    label: 'Comanda 23',
  };
  let noticeOn = $state(true);
</script>

<section class="ds-gallery__section ds-ordering" aria-labelledby="comandes">
  <h2 id="comandes">Comandes · ordering from the bar</h2>
  <p class="ds-prose">
    The components the bar drawer's screens are built from (apps/player/ordering/COMPONENTS.md), each in its states, with
    its motion (ANIMATIONS.md › Ordering). Every one is live: tap them. Reduced motion (or the phone’s Data Saver) keeps
    the information with fades.
  </p>

  <h3>A10 · SummaryBar (the cart bar) and the flight into it</h3>
  <div class="ds-gallery__grid">
    {#snippet bar()}
      <div class="ds-ordering__fly">
        <div class="ds-ordering__row">
          <StickerImage src={cervesa} size="s" tilt={-3} bind:element={flying} />
          <span class="ds-ordering__row-name">Cervesa<br /><small>3,00 €</small></span>
          <Button color="orange" size="s" icon="plus" label="Afegeix" sound="iconPick" onclick={addBeer} />
        </div>
        <div class="ds-ordering__footer">
          {#if cart.count > 0}
            <div out:dropAway>
              <SummaryBar count={String(cart.count)} label="Cistella" amount={money(cart.cents)} {bump} bind:element={barDisc} aria-label="Cistella: {cart.count} coses, {money(cart.cents)}. Obre-la" />
            </div>
          {/if}
        </div>
        <Button color="grey" size="xs" label="Buida la cistella" onclick={() => (cart = { count: 0, cents: 0 })} />
      </div>
    {/snippet}
    {@render cell('add-fly → cart-bump: «Afegeix» flies the sticker into the count disc (motion/fly.ts), the bar squashes, its count and total roll; emptied, it drops away (out:dropAway), and comes back rising (cart-bar-in)', bar)}
    {#snippet barM()}<SummaryBar size="m" count="12" label="Cistella" amount="124,50 €" aria-label="Cistella: 12 coses, 124,50 €. Obre-la" />{/snippet}
    {@render cell('size m (48 px); two-digit count, a long amount', barM)}
    {#snippet barGreen()}<SummaryBar color="green" count="1" label="Veure la comanda" amount="7,50 €" aria-label="Veure la comanda" />{/snippet}
    {@render cell('another palette: green; a long label ellipsises', barGreen)}
    {#snippet barOff()}<SummaryBar count="3" label="Cistella" amount="9,00 €" disabled aria-label="Cistella" />{/snippet}
    {@render cell('disabled', barOff)}
  </div>

  <h3>B11 · QuantityStepper</h3>
  <div class="ds-gallery__grid">
    {#snippet q1()}
      <div class="ds-ordering__line">
        <span>Cervesa</span>
        <QuantityStepper value={rowQty} collapse removeIcon sound={rowQty === 0 ? 'iconPick' : 'digit'} lessLabel="Treure Cervesa" moreLabel="Afegir Cervesa" valueLabel="{rowQty} a la cistella" onchange={(v) => (rowQty = v)} />
      </div>
    {/snippet}
    {@render cell('collapse: a lone + at 0; + grows the plate out of it (add-morph); the bin at 1; − at 1 folds it back', q1)}
    {#snippet q2()}
      <div class="ds-ordering__line">
        <span>Combinat</span>
        <QuantityStepper value={lineQty} max={3} removeIcon lessLabel="Treure Combinat" moreLabel="Afegir Combinat" valueLabel="{lineQty} a la cistella" onchange={(v) => (lineQty = v)} />
      </div>
    {/snippet}
    {@render cell('max 3: + fades at it (aria-disabled: the app’s touch rules shake it, refused-tap); the number rolls (stepper-tick)', q2)}
    {#snippet q3()}
      <div class="ds-ordering__line">
        <span>Quantitat</span>
        <QuantityStepper value={pageQty} min={1} color="navy" size="s" lessLabel="Una menys" moreLabel="Una més" valueLabel="{pageQty} unitats" onchange={(v) => (pageQty = v)} />
      </div>
    {/snippet}
    {@render cell('size s (36 px; 44 px of target), min 1, the navy +: the product page', q3)}
    {#snippet q4()}<div class="ds-ordering__line"><span>Al màxim</span><QuantityStepper value={20} lessLabel="Treure" moreLabel="Afegir" valueLabel="20" /></div>{/snippet}
    {@render cell('at its max (20): + faded', q4)}
  </div>

  <h3>B12 · ChoiceChips</h3>
  <div class="ds-gallery__grid">
    {#snippet c1()}<ChoiceChips options={KINDS} value={kind} label="Quin?" onchange={(v) => (kind = v)} />{/snippet}
    {@render cell('single (a radiogroup: Tab once, arrows move and pick); a disabled chip with its note (Esgotat): a pick pops (choice-pick)', c1)}
    {#snippet c2()}<ChoiceChips options={MIXERS} mode="multi" max={2} value={mixers} label="Amb què?" onchange={(v) => (mixers = v)} />{/snippet}
    {@render cell('multi, max 2: full, the others refuse a pick (aria-disabled); a sub after the label; an orange note on a chip still on sale (Queden 2, noteColor)', c2)}
    {#snippet c5()}<ChoiceChips options={QUICK} value={quick} size="s" color="orange" label="Suggeriments" onchange={(v) => (quick = v)} />{/snippet}
    {@render cell('size s, orange, `picture`: the product page’s quick picks («Suggeriments»), each with its combination’s sticker (4 Dec); a tap fills every group and folds them (quick-pick, group-fold); none picked once a pick is changed by hand', c5)}
    {#snippet c3()}
      <div class="ds-ordering__stack">
        <ChoiceChips options={CATEGORIES} value={category} scroll size="s" label="Categories" onchange={(v) => (category = v)} />
        <Button color="grey" size="xs" label="La secció següent" onclick={nextCategory} />
      </div>
    {/snippet}
    {@render cell('scroll, size s: one line, the edge fades while there’s more; the gold slides to the chip given and the row keeps it in view (the Menú no longer has category chips, 4 Dec)', c3)}
    {#snippet c4()}
      <div class="ds-ordering__stack">
        <ChoiceChips options={KINDS} value={[]} color="orange" ring={missing} label="Quin?" onchange={(v) => (kind = v)} />
        <Button color="grey" size="xs" label="Afegeix sense triar" onclick={ringMissing} />
      </div>
    {/snippet}
    {@render cell('orange; nothing picked; the missing group’s red ring for 1 s (ring)', c4)}
  </div>

  <h3>B13 · RadioCard in a RadioCardGroup</h3>
  <div class="ds-gallery__grid">
    {#snippet r1()}
      <RadioCardGroup label="Com t’ho donem?">
        <RadioCard icon="table" label="A la taula 🎄 7" sub="Te la portem" checked={handover === 'table'} onchange={() => (handover = 'table')} />
        <RadioCard icon="glass" label="A la barra" sub="Et cridem pel número" checked={handover === 'bar'} onchange={() => (handover = 'bar')} />
        <RadioCard icon="map-pin" label="En un altre lloc" checked={handover === 'place'} onchange={() => (handover = 'place')} />
      </RadioCardGroup>
    {/snippet}
    {@render cell('checked: the gold face with ink words and its own gold edge, the dot (it pops): the DS’s “chosen” (4 Dec: the raised navy with only a gold edge looked broken); the arrows move the pick (native radios)', r1)}
    {#snippet r2()}
      <div class="ds-ordering__pay">
        <RadioCardGroup label="Com pagues?">
          <RadioCard logo={APPLE_PAY_MARK} label="Apple Pay" sub="Pagues ara" checked={pay === 'applePay'} onchange={() => (pay = 'applePay')} />
          <RadioCard logo={GOOGLE_PAY_MARK} label="Google Pay" sub="Pagues ara" checked={pay === 'googlePay'} onchange={() => (pay = 'googlePay')} />
          <RadioCard icon="card-pay" label="Targeta" sub="Pagues ara" checked={pay === 'card'} onchange={() => (pay = 'card')} />
          <RadioCard icon="banknote-coin" label="En rebre-ho" sub="En efectiu o amb targeta" checked={pay === 'later'} onchange={() => (pay = 'later')} />
        </RadioCardGroup>
      </div>
    {/snippet}
    {@render cell('«Com pagues?» (UX.md § 4.5): `logo` draws a brand’s own mark in the icon’s place (never recoloured); `--radio-card-icon-slot` lines the labels up', r2)}
    {#snippet r3()}
      <!-- pay-swap: the bottom button follows the pick, crossfading in one place. The wallets' buttons are Stripe's own
           (an iframe the brands draw; we never copy them), so the gallery shows where they go, not them. -->
      <div class="ds-ordering__action">
        <div class="ds-ordering__wallet" data-shown={pay === 'applePay' || undefined}>Stripe’s Apple Pay button: its mark, white, 55 px, our radius</div>
        <div class="ds-ordering__wallet" data-shown={pay === 'googlePay' || undefined}>Stripe’s Google Pay button: its mark, white, 55 px, our radius</div>
        <div data-shown={pay === 'card' || undefined}><Button color="green" size="l" label="Demana i paga 14,00 €" /></div>
        <div data-shown={pay === 'later' || undefined}><Button color="green" size="l" label="Demana · 14,00 €" sub="Pagues en rebre-ho" /></div>
      </div>
    {/snippet}
    {@render cell('pay-swap: the bottom button follows the pick above (the wallet’s own, or ours), crossfading in place', r3)}
    {#snippet r4()}
      <RadioCardGroup label="Com pagues? (no wallet)">
        <RadioCard icon="card-pay" label="Targeta" sub="Pagues ara" checked onchange={() => {}} />
        <RadioCard icon="banknote-coin" label="En rebre-ho" sub="En efectiu o amb targeta" note="Ja en tens una per pagar" disabled checked={false} onchange={() => {}} />
      </RadioCardGroup>
    {/snippet}
    {@render cell('disabled with its note: the reason replaces the sub line; no wallet here, so «Targeta» alone pays now', r4)}
  </div>

  <h3>E7 · RollingNumber</h3>
  <div class="ds-gallery__grid">
    {#snippet n1()}
      <div class="ds-ordering__stack">
        <span class="ds-ordering__outlined"><RollingNumber value={amount} size="l" /></span>
        <Button color="grey" size="xs" label="Canvia l’import" onclick={() => amountAt++} />
      </div>
    {/snippet}
    {@render cell('display, l: the changed digits roll, right to left, 30 ms apart; up when it grows, down when it shrinks; a new width at once (total-tick)', n1)}
    {#snippet n2()}<span class="ds-ordering__plain"><RollingNumber value={amount} font="body" size="m" /></span>{/snippet}
    {@render cell('body (Nunito, tabular figures), m: the same value', n2)}
    {#snippet n3()}<span class="ds-ordering__plain"><RollingNumber value={String(amountAt)} font="body" size="s" direction="down" /></span>{/snippet}
    {@render cell('direction forced down, s', n3)}
    {#snippet n4()}
      <div class="ds-ordering__stack">
        <Button color="orange" size="l" icon="plus" sound="submit" rolling label="Afegeix · {amount}" onclick={() => amountAt++} />
      </div>
    {/snippet}
    {@render cell('changed, A1 Button `rolling`: the label drawn as a RollingNumber in its own type, so the amount ticks (the product page’s «Afegeix», total-tick); tap it to change the amount', n4)}
  </div>

  <h3>E8 · StatusSteps</h3>
  <div class="ds-gallery__grid">
    {#snippet s1()}
      <div class="ds-ordering__stack">
        <StatusSteps steps={STEPS} current={live} color={live >= 1 ? 'green' : 'orange'} pattern={live < 2 ? 'stripes' : 'none'} doneLabel="fet" />
        <div class="ds-ordering__buttons">
          <Button color="grey" size="xs" label="Enrere" onclick={() => (live = Math.max(0, live - 1))} />
          <Button color="grey" size="xs" label="Endavant" onclick={() => (live = Math.min(2, live + 1))} />
        </div>
      </div>
    {/snippet}
    {@render cell('live: the line to the next step fills, its dot pops; the line being worked on pans stripes (status-step, pattern-pan)', s1)}
    {#snippet s2()}<StatusSteps steps={STEPS} current={0} pattern="stripes" doneLabel="fet" />{/snippet}
    {@render cell('placed: orange, stripes', s2)}
    {#snippet s3()}<StatusSteps steps={STEPS_4} current={2} color="green" pattern="stripes" doneLabel="fet" />{/snippet}
    {@render cell('four steps, on its way: green', s3)}
    {#snippet s4()}<StatusSteps steps={STEPS} current={2} color="green" doneLabel="fet" />{/snippet}
    {@render cell('handed over: all done, no stripes', s4)}
    {#snippet s5()}<StatusSteps steps={STEPS} current={0} color="slate" size="s" doneLabel="fet" />{/snippet}
    {@render cell('slate (cancelled, greyed), size s', s5)}
  </div>

  <h3>G6 · NumberDisc</h3>
  <div class="ds-gallery__grid">
    {#snippet d1()}
      <div class="ds-ordering__disc-stage">
        <NumberDisc value={number} size="xl" {reveal} />
        <div class="ds-ordering__buttons">
          <Button color="green" size="xs" label="Arriba el número" onclick={arrive} />
          <Button color="grey" size="xs" label="Espera" onclick={() => (number = null)} />
        </div>
      </div>
    {/snippet}
    {@render cell('xl (30 % of its column): «··» spinning while the number hasn’t come; then it rolls in like the drum and lands, the disc slams, paper confetti bursts (order-number)', d1)}
    {#snippet d2()}
      <div class="ds-ordering__discs">
        <NumberDisc value="23" size="l" />
        <NumberDisc value="23" size="s" color="green" icon="check" />
        <NumberDisc value="" size="s" color="orange" icon="card-pay" />
        <NumberDisc value="23" size="s" color="slate" />
        <NumberDisc value="3" size="xs" color="orange" />
        <NumberDisc value="123" size="l" color="green" />
      </div>
    {/snippet}
    {@render cell('l, s, xs; snow (ink figures), green with ✓, orange with the bank card alone (an order to pay: no number yet, never a «!»), slate; three digits', d2)}
    {#snippet d4()}
      <div class="ds-ordering__weights">
        {#each [['900', 'var(--font-weight-strong)'], ['400', 'var(--font-weight-display-small)']] as [name, weight] (name)}
          <span class="ds-ordering__weight-row">
            <code>{name}</code>
            {#each ['3', '23', '412'] as n (n)}<span class="ds-ordering__figures" style:font-weight={weight}>{n}</span>{/each}
          </span>
        {/each}
        <span class="ds-ordering__weight-row"><code>xs · s</code><NumberDisc value="3" size="xs" color="orange" /><NumberDisc value="23" size="xs" color="orange" /><NumberDisc value="3" size="s" /><NumberDisc value="23" size="s" color="green" /><NumberDisc value="412" size="s" /></span>
      </div>
    {/snippet}
    {@render cell('small figures in Londrina’s regular cut (--font-weight-display-small, 400): its 900 (top row, 15 px white on the ink outline) closes up when small; NumberDisc xs and s, the order pill’s number and «+1», the cart bar’s count use the 400 (5 Dec, the user: "the number in bold is hard to read on that font when small")', d4)}
    {#snippet d3()}<div class="ds-ordering__discs"><NumberDisc value="23" size="l" ring="running" /><NumberDisc value="23" size="s" ring="running" /><NumberDisc value="23" size="xs" ring="running" /></div>{/snippet}
    {@render cell('ring running: CardCell’s orange dashes, one even gap out (corner-live)', d3)}
  </div>

  <h3>G7 · Stamp</h3>
  <div class="ds-gallery__grid">
    {#snippet st1()}
      <div class="ds-ordering__stamp-stage">
        {#key stampKey}<Stamp label="Cancel·lada" />{/key}
        <Button color="grey" size="xs" label="Torna-la a picar" onclick={() => stampKey++} />
      </div>
    {/snippet}
    {@render cell('red: it slams on, scale 2 → 1 from −16° to −8° (order-cancel)', st1)}
    {#snippet st2()}
      <div class="ds-ordering__stamp-stage">
        {#if stamped}<span out:stampLift><Stamp label="Pagada" color="green" icon="check" /></span>{/if}
        <Button color="grey" size="xs" label={stamped ? 'Aixeca-la' : 'Pica-la'} onclick={() => (stamped = !stamped)} />
      </div>
    {/snippet}
    {@render cell('green with an icon (paid-stamp); a refused cancel lifts it off (out:stampLift)', st2)}
    {#snippet st3()}<div class="ds-ordering__stamp-stage"><Stamp label="Caducada" color="slate" tilt={6} /></div>{/snippet}
    {@render cell('slate (expired), tilted the other way', st3)}
  </div>

  <h3>H2 · StickerImage</h3>
  <div class="ds-gallery__grid">
    {#snippet i1()}<div class="ds-ordering__stickers"><StickerImage src={cartro} size="xs" /><StickerImage src={patates} size="s" tilt={-4} /><StickerImage src={cervesa} size="m" tilt={3} /></div>{/snippet}
    {@render cell('xs 40, s 56 (tilt −4°), m 96 (tilt 3°): the soft drop under the die-cut', i1)}
    {#snippet i2()}
      <div class="ds-ordering__stack ds-ordering__center">
        <StickerImage src={SWAPS[swapAt % SWAPS.length] ?? combinat} size="l" loading="eager" />
        <Button color="grey" size="xs" label="Canvia la tria" onclick={() => swapAt++} />
      </div>
    {/snippet}
    {@render cell('l 160: a pick that changes the picture crossfades to it, 160 ms, opacity only (sticker-swap); tap fast: the latest wins', i2)}
    {#snippet i3()}<div class="ds-ordering__stickers"><StickerImage src={combinat} size="m" drop={false} /></div>{/snippet}
    {@render cell('drop off', i3)}
  </div>

  <h3>Icons: the «Barra» sticker and the new line icons</h3>
  <div class="ds-gallery__grid">
    {#snippet ic1()}<div class="ds-ordering__stickers"><span class="ds-ordering__sticker-icon"><StickerIcon name="glass-straw" /></span><span class="ds-ordering__sticker-icon"><StickerIcon name="gift" /></span><span class="ds-ordering__sticker-icon"><StickerIcon name="alarm-clock" /></span></div>{/snippet}
    {@render cell('sticker: glass-straw (a glass, a straw, a lemon slice), beside the family’s gift and alarm clock', ic1)}
    {#snippet ic2()}
      <ul class="ds-ordering__icons">
        {#each ['basket', 'table', 'map-pin', 'bell', 'glass', 'card-pay', 'receipt'] as const as name (name)}<li><Icon {name} /><code>{name}</code></li>{/each}
      </ul>
    {/snippet}
    {@render cell('line: basket, table, map-pin, bell, glass, card-pay, receipt (the bar drawer’s «Comandes» tab, 5 Dec) (the family’s stroke)', ic2)}
  </div>

  <h3>A5 · CornerButton, changed: the badge and the kick</h3>
  <div class="ds-ordering__corner-demo">
    <div class="ds-ordering__corners">
      <CornerButton side="left" label="Info" icon="alarm-clock" />
      <CornerButton side="right" label="Barra" icon="glass-straw" {badge} {kick} aria-label="Barra" />
    </div>
    <div class="ds-ordering__buttons">
      {#each BADGES as b, i (b.name)}<Button color={i === badgeAt ? 'gold' : 'grey'} size="xs" label={b.name} onclick={() => (badgeAt = i)} />{/each}
      <Button color="green" size="xs" label="Llesta! (kick)" onclick={ready} />
    </div>
  </div>
  <p class="ds-gallery__note">
    The badge is a NumberDisc (xs) straddling the disc’s edge towards the screen’s centre, the same reach inside the paper as
    outside (corner-badge: it pops out, a new count pops as it rolls, it shrinks away). The placed order’s running ring
    (corner-live). «Llesta!» bumps <code>kick</code>: the badge flips like paper to green with ✓, the disc springs, the glass
    wiggles (corner-ready). Without a badge it is the corner it always was.
  </p>

  <h3>C3 · Sheet, changed: out of the bottom’s centre, and the banner slot · E4 · Notice: notice-drop</h3>
  <div class="ds-gallery__grid">
    {#snippet sh()}<Button color="navy" size="s" label="Obre el calaix" onclick={() => (sheetOpen = true)} />{/snippet}
    {@render cell('origin="center": it grows out of the bottom’s centre (the order pill opens the bar drawer, drawer-open); the banner sits under the title bar, above the content, and never scrolls; it slides down out of the bar (ready-pill) and back up under it (out:tuckUp)', sh)}
    {#snippet no()}
      <div class="ds-ordering__stack">
        {#if noticeOn}
          <div out:liftAway class="ds-ordering__stack">
            <Notice layout="box" color="red" fill="subtle" icon="warning" live="assertive" text="El Combinat s’ha esgotat. Treu-lo per demanar." data-anim="notice-drop" />
            <Notice layout="strip" color="slate" text="La barra està plena. Torna-ho a provar d’aquí a uns minuts." data-anim="notice-drop" />
            <Notice layout="strip" color="green" text="Ja pots demanar!" data-anim="notice-drop" />
          </div>
        {/if}
        <Button color="grey" size="xs" label={noticeOn ? 'Treu-les' : 'Torna-les'} onclick={() => (noticeOn = !noticeOn)} />
      </div>
    {/snippet}
    {@render cell('notices marked data-anim="notice-drop" drop in from 12 px above; out:liftAway takes them back up', no)}
  </div>

  {#snippet sheetFooter()}<Button color="green" size="m" label="Demana i paga" />{/snippet}
  {#snippet readyBanner()}
    <OrderBanner banner={{ view: BANNER_PILL, title: 'Comanda 23 · Llest: Birra', sub: 'Passa a la barra i digues el 23', link: 'Veure la comanda 23' }} onopen={() => undefined} />
  {/snippet}
  {#if sheetOpen}
    <Sheet title="Barra" closeLabel="Tanca" origin="center" footer={sheetFooter} banner={bannerOn ? readyBanner : undefined} onclose={() => (sheetOpen = false)}>
      <Button color="grey" size="xs" label={bannerOn ? 'Treu el bàner' : 'Posa el bàner'} onclick={() => (bannerOn = !bannerOn)} />
      {#each ['Cartrons', 'Begudes', 'Cerveses', 'Menjar'] as name (name)}<p class="ds-ordering__filler">{name}</p>{/each}
    </Sheet>
  {/if}
</section>
