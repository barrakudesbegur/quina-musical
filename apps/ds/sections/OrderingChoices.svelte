<!--
  The gallery's «Comandes · picking and paying» section (4 Dec, the user's review of the test game): B15 ChoiceCards
  (the product page's option grid, one group at a time, the Cistella's two handover cards, «Com pagues?»'s row), B11
  QuantityStepper's › for a row with choices («›», «− n ›», «n ›»), B9 TextField's section label, A8 TextLink's icon,
  the «no one under eighteen» sign (comandes's drawing), the new line icons, and paying on Redsys and with Bizum (P6). Every state, long names included, at
  the phone's density on the night ground. Captions in English with GLOSSARY.md's terms; the specimens' words are UI
  content, so Catalan.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import ChoiceCards, { type ChoiceCard } from '../../../packages/ui/components/ChoiceCards.svelte';
  import QuantityStepper from '../../../packages/ui/components/QuantityStepper.svelte';
  import TextField from '../../../packages/ui/components/TextField.svelte';
  import TextLink from '../../../packages/ui/components/TextLink.svelte';
  import Button from '../../../packages/ui/components/Button.svelte';
  import Icon from '../../../packages/ui/icons/Icon.svelte';
  import AdultsMark from '../../player/ordering/components/AdultsMark.svelte';
  import BankLeaving from '../../player/ordering/components/BankLeaving.svelte';
  import BizumPanel from '../../player/ordering/components/BizumPanel.svelte';
  import BizumWait from '../../player/ordering/components/BizumWait.svelte';
  import CashPicker from '../../player/ordering/components/CashPicker.svelte';
  import PayChoices from '../../player/ordering/components/PayChoices.svelte';
  import { NO_CASH, type CashCount } from '../../player/ordering/logic/handover-payment.ts';
  import type { PayCard, PayChoice } from '../../player/ordering/logic/pay-method.ts';
  import { BizumForm } from '../../player/ordering/pay/bizum-form.svelte.ts';
  import { euro } from '../../player/ordering/logic/money.ts';
  import { O } from '../../player/ordering/strings.ts';
  import cervesa from '../stickers/product-cervesa.svg';
  import combinat from '../stickers/product-combinat.svg';
  import ginTonica from '../stickers/combination-combinat-gin-tonica.svg';
  import redBull from '../stickers/option-combinat-red-bull.svg';
  import cartro from '../stickers/product-cartro-normal.svg';
  import patates from '../stickers/product-patates-xips.svg';
  import './ordering.css';

  let { cell }: { cell: Snippet<[string, Snippet]> } = $props();

  const sticker = (src: string) => ({ kind: 'sticker', src }) as const;
  const TWO: ChoiceCard<string>[] = [
    { id: 'estrella', label: 'Estrella', picture: sticker(cervesa) },
    { id: 'daura', label: 'Daura', picture: sticker(patates), sub: '+0,50 €' },
  ];
  const THREE: ChoiceCard<string>[] = [
    { id: 'gin', label: 'Ginebra', picture: sticker(ginTonica) },
    { id: 'rom', label: 'Rom', picture: sticker(combinat) },
    { id: 'whisky', label: 'Whisky', picture: sticker(cartro), disabled: true, note: 'Esgotat' },
  ];
  const FOUR: ChoiceCard<string>[] = [
    { id: 'pernil', label: 'Pernil', picture: sticker(patates) },
    { id: 'formatge', label: 'Formatge', picture: sticker(cartro) },
    { id: 'nutella', label: 'Nutella', picture: sticker(combinat), note: 'Queden 2', noteColor: 'orange' },
    { id: 'mixt', label: 'Pernil i formatge', picture: sticker(cervesa) },
  ];
  const SEVEN: ChoiceCard<string>[] = [
    { id: 'cola', label: 'Coca-Cola', picture: sticker(redBull) },
    { id: 'zero', label: 'Coca-Cola Zero', picture: sticker(redBull) },
    { id: 'taronja', label: 'Fanta Taronja', picture: sticker(combinat) },
    { id: 'llimona', label: 'Fanta Llimona', picture: sticker(ginTonica) },
    { id: 'nestea', label: 'Nestea', picture: sticker(cervesa), disabled: true, note: 'Esgotat' },
    { id: 'tonica', label: 'Tònica', picture: sticker(ginTonica) },
    { id: 'redbull', label: 'Red Bull', picture: sticker(redBull), sub: '+1,00 €' },
  ];
  let two = $state<string[]>(['estrella']);
  let three = $state<string[]>([]);
  let four = $state<string[]>(['pernil', 'nutella']);
  let seven = $state<string[]>(['zero']);
  let ring: 'red' | null = $state(null);
  function ringIt(): void {
    ring = 'red';
    setTimeout(() => (ring = null), 1000);
  }

  const HANDOVER: ChoiceCard<'delivery' | 'pickup'>[] = [
    { id: 'delivery', label: 'Te la portem', picture: { kind: 'icon', icon: 'tray-hand' } },
    { id: 'pickup', label: 'A la barra', picture: { kind: 'icon', icon: 'pint-hand' } },
  ];
  let handover = $state<('delivery' | 'pickup')[]>(['delivery']);

  const NO_WALLETS = { applePay: 'no', googlePay: 'no' } as const;
  const BOTH_WALLETS = { applePay: 'yes', googlePay: 'yes' } as const;
  let payRedsys = $state<PayChoice>('bizum');
  let payStripe = $state<PayChoice>('applePay');
  let cashCount = $state<CashCount>({ exact: false, counts: { 2000: 1, 1000: 1, 100: 2 } });
  let cashEmpty = $state<CashCount>(NO_CASH);
  const BANK_BIZUM = { way: { kind: 'bank', bizum: true }, wallets: NO_WALLETS, nowBlocked: false, later: true } as const;
  const BANK_ONLY = { way: { kind: 'bank', bizum: false }, wallets: NO_WALLETS, nowBlocked: false, later: true } as const;
  const STRIPE = { way: { kind: 'stripe' }, wallets: BOTH_WALLETS, nowBlocked: false, later: true } as const;

  // The row's stepper with ›: none, one configuration, several.
  let one = $state(2);
  let name = $state('');

  // P6: the Bizum panel's states, each on its own number (nothing is sent from here).
  const keeper = (phone: string | null) => {
    let kept = $state(phone);
    return { bizumPhoneNow: () => kept, forgetPhone: () => { kept = null; } };
  };
  const emptyForm = new BizumForm(keeper(null));
  const keptForm = new BizumForm(keeper('+34600000001'));
  const refusedForm = new BizumForm(keeper(null));
  refusedForm.typed = '600 00 00 01';
  refusedForm.message = O.bizumNone;
  const waitForm = new BizumForm(keeper('+34600000001'));
  waitForm.answered({ kind: 'tooSoon', waitS: 86_400 });
  let helpOpen = $state(false);
  let veil = $state<'bank' | 'bizum' | null>(null);
  function showVeil(kind: 'bank' | 'bizum'): void {
    veil = kind;
    setTimeout(() => (veil = null), 2500);
  }
  const DEADLINE = 238_000;
</script>

<section class="ds-gallery__section ds-ordering" aria-labelledby="comandes-choices">
  <h2 id="comandes-choices">Comandes · picking and paying (4 Dec)</h2>

  <h3>B15 · ChoiceCards: the grid (the product page’s groups)</h3>
  <div class="ds-gallery__grid">
    {#snippet g2()}<ChoiceCards options={TWO} value={two} label="Quin?" onchange={(v) => (two = v)} />{/snippet}
    {@render cell('two: side by side, 96 px stickers; picked: the gold face, ink words, its own edge (the DS’s “chosen”), never a radio; a sub under the label', g2)}
    {#snippet g3()}
      <div class="ds-ordering__stack">
        <ChoiceCards options={THREE} value={three} label="Alcohol" {ring} onchange={(v) => (three = v)} />
        <Button color="grey" size="xs" label="Afegeix sense triar" onclick={ringIt} />
      </div>
    {/snippet}
    {@render cell('three in a row, 72 px; sold out: dashed, faded, «Esgotat» in its corner, refuses a tap; nothing picked; the missing group’s red ring for 1 s', g3)}
    {#snippet g4()}<ChoiceCards options={FOUR} mode="multi" max={2} value={four} label="Amb què?" onchange={(v) => (four = v)} />{/snippet}
    {@render cell('four as 2 × 2, 80 px; multi, max 2: full, the others refuse; «Queden 2» in orange; a long name wraps under its picture', g4)}
    {#snippet g7()}<ChoiceCards options={SEVEN} value={seven} label="Amb què?" onchange={(v) => (seven = v)} />{/snippet}
    {@render cell('seven: rows of three, the last one centred; «Coca‑Cola Zero» never breaks at its hyphen (U+2011)', g7)}
  </div>

  <h3>B15 · ChoiceCards: the Cistella’s «Com t’ho donem?» and «Com pagues?»</h3>
  <div class="ds-gallery__grid">
    {#snippet h1()}<ChoiceCards options={HANDOVER} value={handover} label="Com t’ho donem?" onchange={(v) => (handover = v)} />{/snippet}
    {@render cell('two cards side by side with their line drawings in the card’s own ink (tray-hand: a tray carried on an open hand; pint-hand: a hand taking the pint at the bar; the beer the one solid part), as a kiosk’s eat-in / take-away; an icon in the grid is drawn big (80 px) with the family’s line at the cards’ text size', h1)}
  </div>

  <h3>B11 · QuantityStepper with ›: a menu row with choices</h3>
  <div class="ds-gallery__grid">
    {#snippet s0()}<div class="ds-ordering__line"><span>Refresc</span><QuantityStepper value={0} collapse removeIcon more="open" lessLabel="Treure Refresc" moreLabel="Tria Refresc" valueLabel="0 a la cistella" onopen={() => {}} /></div>{/snippet}
    {@render cell('more="open", none in the cart: «›» alone, the + button’s shape; a tap opens the product page', s0)}
    {#snippet s1()}<div class="ds-ordering__line"><span>Refresc</span><QuantityStepper value={one} collapse removeIcon more="open" lessLabel="Treure Refresc" moreLabel="Tria Refresc" valueLabel="{one} a la cistella" onchange={(v) => (one = v)} onopen={() => (one += 1)} /></div>{/snippet}
    {@render cell('one configuration in the cart: «− n ›»; − takes one off (the bin at 1, folding back into «›»)', s1)}
    {#snippet s2()}<div class="ds-ordering__line"><span>Combinat</span><QuantityStepper value={3} less={false} more="open" lessLabel="Treure Combinat" moreLabel="Tria Combinat" valueLabel="3 a la cistella" onopen={() => {}} /></div>{/snippet}
    {@render cell('several configurations: less={false}, «n ›» (the number as the stepper draws it, no −)', s2)}
  </div>

  <h3>B9 · TextField’s section label · A8 · TextLink’s icon · the «18» sign · new line icons</h3>
  <div class="ds-gallery__grid">
    {#snippet t1()}<TextField label="Com et cridem?" labelLook="caps" labelNote="opcional" placeholder="El teu nom" bind:value={name} />{/snippet}
    {@render cell('labelLook caps: the label reads as the page’s section titles, its note quiet in plain case; still the input’s <label>', t1)}
    {#snippet t2()}<TextLink label="Qui ven i condicions" icon="info-circle" color="gold" onclick={() => {}} />{/snippet}
    {@render cell('icon: info-circle before the words, not underlined, travelling with them when pressed', t2)}
    {#snippet t3()}
      <div class="ds-ordering__line"><span>Birra 2,50 € <AdultsMark /></span><span>Combinat <AdultsMark size="m" /></span></div>
    {/snippet}
    {@render cell('«no one under eighteen» (packages/ui/icons/sign-18.svg, comandes’s drawing as it is): a light disc, a red ring, «18», the stroke from upper left to lower right; s 20 px, m 28 px; named «Només per a majors d’edat»', t3)}
    {#snippet t4()}
      <ul class="ds-ordering__icons">
        {#each ['banknote-coin', 'pay-terminal', 'info-circle', 'pencil', 'tray-hand', 'pint-hand'] as const as icon (icon)}<li><Icon name={icon} /><code>{icon}</code></li>{/each}
      </ul>
    {/snippet}
    {@render cell('line: banknote-coin («Efectiu»: the note cut where the coin passes), pay-terminal («Datàfon»: a card terminal, its keys and the contactless waves), info-circle («Qui ven i condicions»), pencil (a Cistella line’s ✎), tray-hand and pint-hand (the handover cards’ drawings, small here)', t4)}
  </div>

  <h3>Paying on Redsys and with Bizum (P6): «Com pagues?», the panel, the buttons, the wait, the veil</h3>
  <div class="ds-gallery__grid">
    {#snippet w1()}<PayChoices rules={BANK_BIZUM} settled picked={payRedsys} comesToThem minimum={null} firstNote={null} labelledby="comandes-choices" onpick={(v: PayChoice) => (payRedsys = v)}>{#snippet panel(at: PayCard)}{#if at === 'bizum'}<BizumPanel form={emptyForm} busy={false} onsubmit={() => {}} />{/if}{#if at === 'cash'}<CashPicker amountCents={1250} count={cashEmpty} onchange={(c) => (cashEmpty = c)} />{/if}{/snippet}</PayChoices>{/snippet}
    {@render cell('PayChoices (18 Dec, comandes 142fbdc): picture cards two to a row in two labelled groups, «Ara, amb el mòbil» (Bizum, its mark only; «Targeta», the bank’s page) and «Quan te la portem» («Efectiu», «Datàfon»); the way last used picked first, else Bizum. The picked card opens a panel under its group in the card’s gold, its notch pointing at the card: Bizum’s field, «A la pàgina segura del banc.», «Et portem el datàfon.», or «Amb què pagaràs?»', w1)}
    {#snippet w2()}<PayChoices rules={BANK_ONLY} settled picked="terminal" comesToThem={false} minimum={null} firstNote={O.firstBig(O.firstPayAtBar)} labelledby="comandes-choices" onpick={() => {}} />{/snippet}
    {@render cell('without Bizum from our page: one «Targeta» («Targeta o Bizum, a la pàgina segura del banc.»); a pickup that doesn’t say where: «Quan la recullis», «Datàfon» «Amb targeta, a la barra.», and the pay-first line in its panel', w2)}
    {#snippet w3()}<PayChoices rules={STRIPE} settled picked={payStripe} comesToThem minimum={null} firstNote={null} labelledby="comandes-choices" onpick={(v: PayChoice) => (payStripe = v)} />{/snippet}
    {@render cell('on Stripe: one «Targeta», «Apple Pay, Google Pay o targeta, aquí mateix.», the wallets that work here and the card form picked in its panel', w3)}
    {#snippet w4()}<PayChoices rules={{ ...STRIPE, nowBlocked: true }} settled picked="cash" comesToThem minimum={euro(50)} firstNote={null} labelledby="comandes-choices" onpick={() => {}} />{/snippet}
    {@render cell('under 0,50 €: «Targeta» is disabled with «Mínim 0,50 €», «Efectiu» picked', w4)}
    {#snippet w5()}<CashPicker amountCents={1250} count={cashCount} onchange={(c) => (cashCount = c)} />{/snippet}
    {@render cell('CashPicker, «Amb què pagaràs?» with its «Opcional» pill: note tiles (long) and coin tiles (round), then «Ho tinc just»; a tap adds one («×2» inside the tile), «−» on its corner takes one back; the line: «Així et portem el canvi.», then «Portes 32 €: et tornem 19,50 €», «Just, sense canvi», «Falten 2,50 €» (orange)', w5)}
    {#snippet b1()}<BizumPanel form={emptyForm} busy={false} onsubmit={() => {}} />{/snippet}
    {@render cell('BizumPanel, no number yet: a TextField with its phone icon and no placeholder; a whole number reads 600 00 00 01 once left', b1)}
    {#snippet b2()}<BizumPanel form={keptForm} busy={false} onsubmit={() => {}} />{/snippet}
    {@render cell('a number kept on the phone: plain words, never a button; only «Canviar» and «Oblida’l» are links', b2)}
    {#snippet b3()}<BizumPanel form={refusedForm} busy={false} onsubmit={() => {}} />{/snippet}
    {@render cell('Bizum’s answer in place: the field’s red edge and the red box under it (bizum-message); the same for a bad number and for too many tries', b3)}
    {#snippet b3w()}<BizumPanel form={waitForm} busy={false} onsubmit={() => {}} />{/snippet}
    {@render cell('sent again within 20 s: only a wait, so an orange box with the clock; it goes by itself', b3w)}
    {#snippet b4()}
      <div class="ds-ordering__stack">
        <Button color="green" size="l" icon="lock" label={O.orderPay} sub={`${euro(1250)} ${O.withBizum}`} style="inline-size: 100%; --button-label-size: 1.25rem" />
        <Button color="green" size="l" label={O.orderPay} sub={`${euro(1250)} ${O.onDelivery}`} style="inline-size: 100%; --button-label-size: 1.25rem" />
        <Button color="green" size="l" label={O.payLaterDelivery} style="inline-size: 100%; --button-label-size: 1.25rem" />
        <Button color="green" size="l" icon="lock" label={O.bizumRetry} sub={`${euro(1250)} ${O.withBizum}`} style="inline-size: 100%; --button-label-size: 1.25rem" />
      </div>
    {/snippet}
    {@render cell('the one button, its words following «Com pagues?»: «Demanar i pagar» with how much and how under it («12,50 € amb Bizum») (the lock when the bank takes it), «12,50 € en rebre-la» for «Efectiu» and «Datàfon» («en recollir-la» for a pickup); on an order left unpaid, «Efectiu» or «Datàfon»’s panel sends it to the bar, «Pagar quan me la portin»; after a failure «Tornar-ho a provar», the amount under it', b4)}
    {#snippet b5()}<BizumWait deadlineMs={DEADLINE} nowMs={0} phone="600 00 00 01" {helpOpen} onhelp={() => (helpOpen = !helpOpen)}>{#snippet help()}<Button color="green" size="l" icon="lock" label={O.bizumResend} sub={`${euro(1250)} ${O.withBizum}`} />{/snippet}</BizumWait>{/snippet}
    {@render cell('BizumWait: the phone rings on its gold disc (bizum-ring), the countdown in tabular figures, «No m’arriba» opening what to do', b5)}
    {#snippet b6()}
      <div class="ds-ordering__stack">
        <Button color="grey" size="xs" label="El banc" onclick={() => { showVeil('bank'); }} />
        <Button color="grey" size="xs" label="Bizum" onclick={() => { showVeil('bizum'); }} />
        {#if veil !== null}<BankLeaving bizum={veil === 'bizum'} amount="12,50 €" />{/if}
      </div>
    {/snippet}
    {@render cell('BankLeaving: the veil over everything on the way to the bank’s page (shown for 2,5 s here): the lock, or the phone for Redsys’s page on Bizum', b6)}
    {#snippet b7()}
      <ul class="ds-ordering__icons">
        {#each ['phone', 'phone-hand', 'cash-hand', 'lock', 'card-pay'] as const as icon (icon)}<li><Icon name={icon} /><code>{icon}</code></li>{/each}
      </ul>
    {/snippet}
    {@render cell('line: phone (Bizum), phone-hand and cash-hand (the lead’s drawings for the two payment cards, unused since 18 Dec’s one list), beside the lock and the card', b7)}
  </div>
</section>
