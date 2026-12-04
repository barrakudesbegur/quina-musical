<!--
  The gallery's «Comandes · picking and paying» section (4 Dec, the user's review of the test game): B15 ChoiceCards
  (the product page's option grid, one group at a time, the Cistella's two handover cards, «Com pagues?»'s row), B11
  QuantityStepper's › for a row with choices («›», «− n ›», «n ›»), B9 TextField's section label, A8 TextLink's icon,
  the «no one under eighteen» sign (comandes's drawing) and the new line icons. Every state, long names included, at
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
  import cervesa from '../stickers/product-cervesa.svg';
  import combinat from '../stickers/product-combinat.svg';
  import ginTonica from '../stickers/combination-combinat-gin-tonica.svg';
  import redBull from '../stickers/option-combinat-red-bull.svg';
  import cartro from '../stickers/product-cartro-normal.svg';
  import patates from '../stickers/product-patates-xips.svg';
  import delivery from '../../player/ordering/assets/handover-delivery.svg';
  import pickup from '../../player/ordering/assets/handover-pickup.svg';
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
    { id: 'delivery', label: 'Te la portem', picture: sticker(delivery) },
    { id: 'pickup', label: 'A la barra', picture: sticker(pickup) },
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
  const PAY_WAITING: ChoiceCard<string>[] = [
    { id: 'applePay', label: 'Apple Pay', pending: true },
    { id: 'googlePay', label: 'Google Pay', pending: true },
    { id: 'card', label: 'Targeta', picture: { kind: 'icon', icon: 'card-pay' } },
    { id: 'later', label: 'En rebre-ho', picture: { kind: 'icon', icon: 'banknote-coin' }, disabled: true },
  ];

  // The row's stepper with ›: none, one configuration, several.
  let one = $state(2);
  let name = $state('');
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
    {@render cell('two cards side by side with their stickers (a tray carried; a glass taken from the bar), as a kiosk’s eat-in / take-away', h1)}
    {#snippet p1()}<ChoiceCards options={PAY} value={pay} layout="row" label="Com pagues?" onchange={(v) => (pay = v)} />{/snippet}
    {@render cell('layout row: one slim row; Apple Pay’s and Google Pay’s own marks as their only visible name (labelHidden: the name is for screen readers), then the line icons card-pay and banknote-coin', p1)}
    {#snippet p2()}<ChoiceCards options={PAY_WAITING} value={['card']} layout="row" label="Com pagues? (esperant)" />{/snippet}
    {@render cell('pending: a still dashed card keeps each wallet’s place while it answers (method-in), no control; «En rebre-ho» disabled (its reason goes in the caption under the row)', p2)}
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
        {#each ['banknote-coin', 'info-circle', 'pencil'] as const as icon (icon)}<li><Icon name={icon} /><code>{icon}</code></li>{/each}
      </ul>
    {/snippet}
    {@render cell('line: banknote-coin («En rebre-ho»: the note cut where the coin passes), info-circle («Qui ven i condicions»), pencil (a Cistella line’s ✎)', t4)}
  </div>
</section>
