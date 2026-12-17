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
  import PayWhen from '../../player/ordering/components/PayWhen.svelte';
  import { BizumForm } from '../../player/ordering/pay/bizum-form.svelte.ts';
  import { euro } from '../../player/ordering/logic/money.ts';
  import { O } from '../../player/ordering/strings.ts';
  import cervesa from '../stickers/product-cervesa.svg';
  import combinat from '../stickers/product-combinat.svg';
  import ginTonica from '../stickers/combination-combinat-gin-tonica.svg';
  import redBull from '../stickers/option-combinat-red-bull.svg';
  import cartro from '../stickers/product-cartro-normal.svg';
  import patates from '../stickers/product-patates-xips.svg';
  import applePayMark from '../../player/ordering/assets/apple-pay-mark.svg';
  import googlePayMark from '../../player/ordering/assets/google-pay-mark.svg';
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

  const APPLE = { kind: 'logo', src: applePayMark, width: 165.52, height: 105.97 } as const;
  const GOOGLE = { kind: 'logo', src: googlePayMark, width: 752, height: 400 } as const;
  const PAY: ChoiceCard<string>[] = [
    { id: 'applePay', label: 'Apple Pay', labelHidden: true, picture: APPLE },
    { id: 'googlePay', label: 'Google Pay', labelHidden: true, picture: GOOGLE },
    { id: 'card', label: 'Targeta', picture: { kind: 'icon', icon: 'card-pay' } },
    { id: 'later', label: 'En rebre-ho', picture: { kind: 'icon', icon: 'banknote-coin' } },
  ];
  let pay = $state<string[]>(['applePay']);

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
  let when = $state<'now' | 'later'>('now');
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
    {#snippet p1()}<ChoiceCards options={PAY} value={pay} layout="row" label="Com pagues?" onchange={(v) => (pay = v)} />{/snippet}
    {@render cell('layout row: one slim row; Apple Pay’s and Google Pay’s own marks as their only visible name (labelHidden: the name is for screen readers), then the line icons card-pay and banknote-coin', p1)}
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
        {#each ['banknote-coin', 'info-circle', 'pencil', 'tray-hand', 'pint-hand'] as const as icon (icon)}<li><Icon name={icon} /><code>{icon}</code></li>{/each}
      </ul>
    {/snippet}
    {@render cell('line: banknote-coin («En rebre-ho»: the note cut where the coin passes), info-circle («Qui ven i condicions»), pencil (a Cistella line’s ✎), tray-hand and pint-hand (the handover cards’ drawings, small here)', t4)}
  </div>

  <h3>Paying on Redsys and with Bizum (P6): «Com pagues?», the panel, the buttons, the wait, the veil</h3>
  <div class="ds-gallery__grid">
    {#snippet w1()}<PayWhen picked={when} bizum minimumNote={null} later={{ note: null }} bizumAlone={false} labelledby="comandes-choices" onpick={(v) => (when = v)} />{/snippet}
    {@render cell('PayWhen: two picture cards, phone-hand (a fist holding up a phone with a card on it) and cash-hand (an open hand with a note and a coin); «En rebre-ho» picked says what it means under them', w1)}
    {#snippet w2()}<PayWhen picked="now" bizum={false} minimumNote={null} later={{ note: O.payLaterBusy }} bizumAlone={false} labelledby="comandes-choices" onpick={() => {}} />{/snippet}
    {@render cell('only the bank’s page: «Targeta o Bizum»; «En rebre-ho» refused, its reason in red under the cards', w2)}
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
        <Button color="green" size="l" icon="lock" label={O.bizumPay(euro(1250))} style="inline-size: 100%; --button-label-size: 1.0625rem" />
        <Button color="navy" variant="plain" size="l" icon="card-pay" label={O.bankCard} style="inline-size: 100%" />
        <Button color="green" size="l" icon="lock" label={O.bizumRetry} sub={O.bizumPay(euro(1250))} style="inline-size: 100%; --button-label-size: 1.25rem; --button-sub-size: 0.9375rem" />
      </div>
    {/snippet}
    {@render cell('the footer’s two buttons: the Bizum one, and the card’s outlined (variant plain) and as tall; after a failed request the amount stays as its sub', b4)}
    {#snippet b5()}<BizumWait deadlineMs={DEADLINE} nowMs={0} phone="600 00 00 01" {helpOpen} onhelp={() => (helpOpen = !helpOpen)}>{#snippet help()}<Button color="green" size="l" icon="lock" label={O.bizumResend} sub={O.bizumPay(euro(1250))} />{/snippet}</BizumWait>{/snippet}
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
    {@render cell('line: phone, phone-hand and cash-hand (the two payment cards’ drawings, small here), beside the lock and the card', b7)}
  </div>
</section>
