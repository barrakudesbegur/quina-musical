// Before the Game: the edition's name, a preview of the night (each card type that plays, in its colour, with
// its price and its rounds: one band per type, so it's plain that the normal card plays Quines 1–10 and the special card
// the Quina Especial and the Quina del Desgraciat, D243; the Desgraciat gets its own pill with a sad face, like the
// Especial's star; every type's price as comandes sells it now, the user's 4 Dec 2026 words: "in the start the especial
// should also show the price. and make sure they use the prices from comandes"; none while comandes isn't read), a
// rough countdown to the planned start, the player app's QR as large as possible (no text; the sitting nino
// on its corner) and the sponsors as their stickers (D309, D328), one row panning at one zoom (packages/ui
// sticker-wall-dom.ts, as the logo strip did). No how-to-play text: the presenters explain.
import { STAGE } from '../config.ts';
import { ballsPerRow, type NightCardType } from '../model/night.ts';
import type { BeforeView, StageView } from '../view.ts';
import { priceLabel, STAGE_TEXT } from '../strings.ts';
import { h, setData, setHidden, setText } from './dom.ts';
import { CountdownChip, MiniCard, sadIcon, starIcon, stickerImage } from './parts.ts';
import { StickerWallDom } from '../../../packages/ui/components/sticker-wall-dom.ts';
import { wallSeed } from '../../../packages/ui/components/sticker-wall.ts';
import { QrBlock } from './qr.ts';
import '../../../packages/ui/components/price-tag.css';
import { sceneRoot, type SceneRenderer } from './scene.ts';

/** One card type's band: its card (with the price tag while comandes has a price for it), its name, and the rounds it plays. */
function typeBand(t: NightCardType): HTMLElement {
  const card = new MiniCard('night__card');
  card.set(t.color, t.special);
  const price = priceLabel(t.priceCents);
  const art = h('div', 'night__art', card.root, price ? h('p', { class: 'price-tag night__price', data: { variant: 'tag', color: 'gold' } }, price) : null);
  // Up to 7 balls in one row, more in two (ten regular rounds: 1–5 over 6–10, D243).
  const rounds = t.regularRounds.length
    ? h(
        'div',
        { class: 'night__rounds', attrs: { 'aria-label': STAGE_TEXT.roundsLabel(t.regularRounds), style: `--balls: ${ballsPerRow(t.regularRounds.length)}` } },
        h('span', { class: 'night__word', attrs: { 'aria-hidden': 'true' } }, STAGE_TEXT.roundsWord),
        h('span', { class: 'night__balls', attrs: { 'aria-hidden': 'true' } }, ...t.regularRounds.map((n) => h('span', 'night__ball', String(n)))),
      )
    : null;
  const special = t.special ? h('p', 'night__pill', starIcon('night__pill-icon'), STAGE_TEXT.specialRoundName) : null;
  const desgraciat = t.desgraciat ? h('p', { class: 'night__pill', data: { round: 'desgraciat' } }, sadIcon('night__pill-icon'), STAGE_TEXT.desgraciatRoundName) : null;
  const band = h(
    'li',
    { class: 'night__band', data: { type: t.type, special: String(t.special) }, attrs: { 'aria-label': STAGE_TEXT.priceOf(t.label, price) } },
    art,
    h('div', 'night__info', h('p', 'night__name', t.label), rounds, special || desgraciat ? h('div', 'night__pills', special, desgraciat) : null),
  );
  band.style.setProperty('--type-color', t.color);
  return band;
}

export class BeforeScene implements SceneRenderer<BeforeView> {
  readonly root = sceneRoot('before');
  private readonly title: HTMLElement;
  private readonly night: HTMLElement;
  private readonly countdown = new CountdownChip('start');
  private readonly qr = new QrBlock('before__qr');
  private readonly sponsors = new StickerWallDom(
    { ...STAGE.beforeStickers, pxPerSec: STAGE.sponsorStrip.pxPerSec, pageMs: STAGE.sponsorStrip.pageMs },
    STAGE_TEXT.sponsorsLabel,
    'before__sponsors',
  );
  private body: BeforeView | null = null;
  private nightKey = '';

  constructor() {
    this.title = h('h1', { class: 'before__title', data: { anim: 'idle' } });
    this.night = h('ul', { class: 'night', hidden: true });
    this.countdown.root.classList.add('before__countdown');
    const sticker = stickerImage(STAGE.stickers.before, 'before__sticker');
    if (sticker) setData(sticker, 'anim', 'idle');
    this.root.append(
      this.title,
      h('div', 'before__main', h('div', 'before__night', this.night, this.countdown.root), h('div', 'before__qr-spot', this.qr.root, sticker)),
      this.sponsors.root,
    );
  }

  render(body: BeforeView, view: StageView): void {
    this.body = body;
    setText(this.title, view.title);
    const key = JSON.stringify(body.cardTypes);
    if (key !== this.nightKey) {
      this.nightKey = key;
      this.night.replaceChildren(...body.cardTypes.map(typeBand));
      setHidden(this.night, body.cardTypes.length === 0);
    }
    this.qr.set(body.link);
    this.sponsors.set(
      body.sponsors.map((s) => ({ name: s.label, logo: s.logo })),
      wallSeed('before'),
    );
  }

  tick(nowMs: number): void {
    this.countdown.update(this.body?.startAtMs ?? null, nowMs);
    this.sponsors.tick(nowMs);
  }
}
