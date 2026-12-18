<!--
  Work stream S's gallery sections (status, the finale, the stickers): E1 Ring, E2 Garland + HeatMeter (its own file,
  sections/HeatGarland.svelte), E3 Toast, F1 Nino, F2's compact «Editar», G1 StickerTitle, G2 Plate, G4 LogoTile +
  SponsorList / SponsorLoop / SponsorStrip, the sponsor stickers (SponsorList's stickers, the sticker wall, the collage), G5 QrBlock. Each in its variants and states at the page's density; the projector's pieces
  show on /ds/?density=projector. Captions in English (GLOSSARY.md); the words inside the components are UI content, so
  Catalan.
-->
<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import Button from '../../packages/ui/components/Button.svelte';
  import Icon from '../../packages/ui/icons/Icon.svelte';
  import LogoTile from '../../packages/ui/components/LogoTile.svelte';
  import Nino from '../../packages/ui/components/Nino.svelte';
  import Plate from '../../packages/ui/components/Plate.svelte';
  import Ring from '../../packages/ui/components/Ring.svelte';
  import SponsorList from '../../packages/ui/components/SponsorList.svelte';
  import SponsorLoop from '../../packages/ui/components/SponsorLoop.svelte';
  import StickerCollage from '../../packages/ui/components/StickerCollage.svelte';
  import { boxObstacle } from '../../packages/ui/components/sticker-collage.ts';
  import StickerTitle from '../../packages/ui/components/StickerTitle.svelte';
  import Toast from '../../packages/ui/components/Toast.svelte';
  import Notice from '../../packages/ui/components/Notice.svelte';
  import NumberDisc from '../../packages/ui/components/NumberDisc.svelte';
  import TextLink from '../../packages/ui/components/TextLink.svelte';
  import PriceTag from '../../packages/ui/components/PriceTag.svelte';
  import Confetti from '../../packages/ui/components/Confetti.svelte';
  import '../../packages/ui/components/particles.css';
  import type { PlateColor, StickerTitleSize } from '../../packages/ui/components/types.ts';
  import type { SponsorLogo } from '../../packages/ui/components/sponsor-types.ts';
  import { NINO_FOR, type NinoMoment } from '../../packages/ui/concepts.ts';
  import { NINO_POSES } from '../../packages/ui/ninos.ts';
  import { FINALE_POSES } from '../../packages/rules/finale.ts';
  import { ACTIONS, NOTICES, TOASTS, VERDICT_LOOKS } from '../console/actions.ts';
  import { RING_BADGES, RING_LOOKS } from '../console/ring-looks.ts';
  import { RING_STATES } from '../console/logic/now-ring.ts';
  import { PLAYER_TOASTS } from '../player/actions.ts';
  import { PLAYER_CONFIG } from '../player/config.ts';
  import { STAGE } from '../stage/config.ts';
  import CardMark from '../player/components/CardMark.svelte';
  import { SponsorStrip } from '../stage/render/parts.ts';
  import { imagePixels, stickerDataUrl } from '../../packages/ui/components/sticker-canvas.ts';
  import { StickerWallDom } from '../../packages/ui/components/sticker-wall-dom.ts';
  import { wallSeed } from '../../packages/ui/components/sticker-wall.ts';
  import { QrBlock } from '../stage/render/qr.ts';
  import HeatGarland from './sections/HeatGarland.svelte';
  import ConsoleFinale from './sections/ConsoleFinale.svelte';

  let { density }: { density: 'console' | 'phone' | 'projector' } = $props();
  const mode = untrack(() => density);
  const projector = mode === 'projector';
  const phone = mode === 'phone';

  /** Sample logos of different shapes (a wide wordmark, a square badge, a tall crest), drawn here as SVG. */
  const logo = (w: number, h: number, fill: string, text: string): string =>
    `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" rx="${h / 6}" fill="${fill}"/><text x="50%" y="58%" text-anchor="middle" font-family="Arial Black,sans-serif" font-size="${h / 3}" fill="#fff">${text}</text></svg>`)}`;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SPONSORS: SponsorLogo[] = [
    { name: 'Forn del poble', logo: logo(300, 100, '#C45A00', 'FORN') },
    { name: 'Botiga d’esports', logo: logo(120, 120, '#2D8FC4', 'BE') },
    { name: 'Restaurant del port', logo: logo(100, 140, '#157140', 'RP') },
    { name: 'Barrakudes', logo: null },
    { name: 'Ferreteria i Subministraments Industrials de Begur', logo: null },
    { name: 'Gelats', logo: logo(260, 120, '#C42F7A', 'GELATS') },
    { name: 'Cava', logo: logo(140, 140, '#7D4BC4', 'CAVA') },
    { name: 'Llibreria', logo: logo(320, 90, '#17132B', 'LLIBRES') },
  ];

  /** The collage's stand-ins: logos of every shape on transparency, as sponsors send them (a wordmark, a ring badge with
   * its hole, a crest, a boxed logo, a thin wide one), and two with no logo yet. Real logos never go in the repo. */
  const shape = (w: number, h: number, body: string): string =>
    `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`;
  const word = (x: number, y: number, size: number, fill: string, text: string) =>
    `<text x="${x}" y="${y}" text-anchor="middle" font-family="Arial Black,sans-serif" font-size="${size}" fill="${fill}">${text}</text>`;
  const COLLAGE: SponsorLogo[] = [
    { name: 'Forn del poble', logo: shape(320, 150, word(160, 70, 64, '#C45A00', 'FORN') + word(160, 132, 46, '#C45A00', 'DEL POBLE')) },
    { name: 'Botiga d’esports', logo: shape(200, 200, `<circle cx="100" cy="100" r="88" fill="none" stroke="#2D8FC4" stroke-width="26"/>${word(100, 118, 52, '#17132B', 'BE')}`) },
    { name: 'Gelats', logo: shape(380, 120, word(190, 92, 96, '#C42F7A', 'GELATS')) },
    { name: 'Restaurant del port', logo: shape(150, 210, `<path d="M10 10h130v110c0 50-40 76-65 86C50 196 10 170 10 120Z" fill="#157140"/>${word(75, 120, 54, '#fff', 'RP')}`) },
    { name: 'Cava', logo: shape(170, 150, `<rect width="170" height="150" rx="10" fill="#7D4BC4"/>${word(85, 92, 48, '#fff', 'CAVA')}`) },
    { name: 'Barrakudes', logo: null },
    { name: 'Llibreria', logo: shape(520, 90, word(260, 70, 72, '#17132B', 'LLIBRERIA')) },
    { name: 'Fleca', logo: shape(170, 170, `<circle cx="85" cy="85" r="80" fill="#FFC531"/>${word(85, 100, 40, '#17132B', 'FLECA')}`) },
    { name: 'Ferreteria i Subministraments Industrials de Begur', logo: null },
    { name: 'Pàdel', logo: shape(260, 160, `<rect x="4" y="4" width="252" height="152" rx="30" fill="#17132B"/>${word(130, 100, 56, '#3EE07F', 'PÀDEL')}`) },
  ];
  /**
   * The demo Celebration on the projector, as the stage draws it on two screen shapes (F7: the box is the whole screen,
   * 1080 box px high; F9: no ninos, no drum behind), drawn at 45 %: the title tilted −5° and the round's plate in the
   * middle, the stickers spread over the rest of the screen under the garland (the stage's region: 124 px down, 24 in
   * from the other edges; the title and plate grown by 16 px for their outline and drop).
   */
  const CELEBRATION_SHAPES = [
    { label: '16:9, 1920 × 1080', width: 1920 },
    { label: '4:3, 1440 × 1080', width: 1440 },
  ].map((shape) => {
    const title = { x: (shape.width - 780) / 2, y: 300, width: 780, height: 262 };
    const plate = { x: (shape.width - 330) / 2, y: 610, width: 330, height: 132 };
    const grown = (b: typeof title) => ({ x: b.x - 16, y: b.y - 16, width: b.width + 32, height: b.height + 32 });
    const obstacles = [boxObstacle(grown(title), -5), boxObstacle(grown(plate), 2)].map((o) => ({ points: o.points.map((q) => ({ x: q.x - 24, y: q.y - 124 })) }));
    return { ...shape, title, plate, obstacles };
  });
  /**
   * A round's intro on the projector (the user, 18 Dec 2026; apps/stage render/round-start.ts): «Quina 4» in the screen's
   * middle (the stage's 120 px name) and the round's sponsors round it at the intro's sizes (`STAGE.introCollage`), in a
   * box 24 px in from every edge (no garland at an intro); one or two in a band under the name, which rises by half of it.
   */
  const INTRO_NAME = { width: 420, height: 120 };
  function introShape(width: number, count: number) {
    const { inset, margin: m, fill, ceiling, few } = STAGE.introCollage;
    const isFew = count <= few.upTo;
    const middle = isFew ? (1080 - few.band) / 2 : 540;
    const name = { x: (width - INTRO_NAME.width) / 2, y: middle - INTRO_NAME.height / 2, ...INTRO_NAME };
    const obstacles = [boxObstacle({ x: name.x - m - inset, y: name.y - m - inset, width: name.width + 2 * m, height: name.height + 2 * m })];
    const bandWidth = Math.min(width - 2 * inset, count * few.widthEach);
    const area = isFew ? { x: (width - 2 * inset - bandWidth) / 2, y: name.y + name.height + m - inset, width: bandWidth, height: few.band } : null;
    return { name, obstacles, area, sizes: { fill: isFew ? few.fill : fill, ceiling } };
  }
  let collageCount = $state(5);
  let collageSeed = $state(1);
  let collageRun = $state(0);

  /**
   * The stand-ins as stickers (D328): each drawn logo made into its sticker here, the way tools/logos and Admin make the
   * real ones (sticker-sizing.ts: the 20 px rim, the logo-soup size), so every demo shows synthetic stickers at the
   * common scale, never a real logo (D307). Null until they're made.
   */
  async function asStickers(list: readonly SponsorLogo[]): Promise<SponsorLogo[]> {
    return Promise.all(
      list.map(async (s) => {
        if (!s.logo) return s;
        const sticker = await imagePixels(s.logo, 3).then((p) => stickerDataUrl(p)).catch(() => null);
        return { name: s.name, logo: sticker };
      }),
    );
  }
  let collageStickers = $state<SponsorLogo[] | null>(null);
  let listStickers = $state<SponsorLogo[] | null>(null);
  /** Enough stand-ins for a list longer than its box (each of both sets once). */
  const loopStickers = $derived(collageStickers && listStickers ? [...listStickers, ...collageStickers.filter((c) => !listStickers?.some((l) => l.name === c.name))] : null);
  $effect(() => {
    void asStickers(COLLAGE).then((s) => (collageStickers = s));
    void asStickers(SPONSORS).then((s) => (listStickers = s));
  });
  /** The sticker wall's round (D339: the order shuffles for every round). */
  let wallRound = $state(4);

  const MOMENTS = Object.keys(NINO_FOR) as NinoMoment[];
  const PLATES: PlateColor[] = ['gold', 'orange', 'slate', 'periwinkle', 'live', 'snow', 'red'];
  const PLATE_WORDS: Record<PlateColor, string> = {
    gold: 'Quina 3',
    orange: 'Cartró #57',
    slate: 'Cartró #57',
    periwinkle: 'Revisió manual',
    live: 'Salvats!',
    snow: '#57',
    red: '#34',
  };
  const PLATE_USE: Record<PlateColor, string> = {
    gold: 'the round’s name, always (U175 item 7)',
    orange: 'only the Check’s «CARTRÓ #57»',
    slate: 'a failed Check',
    periwinkle: 'a Review',
    live: '«Salvats!»',
    snow: 'a standing finalist',
    red: 'a fallen finalist',
  };
  const SIZES: StickerTitleSize[] = ['hero', 'hero-2', 'xl', 'l', 'm', 's', 'xs'];
  /** The countdown before the start (not built yet): the share left of the last 3 hours, full while more is left. */
  const BEFORE_WINDOW_MIN = 180;
  const before = (minutes: number, value: string, unit: string, label: string) => {
    const progress = Math.min(1, minutes / BEFORE_WINDOW_MIN);
    return { value, unit, label, progress, caption: `«${value} ${unit}»: ${progress === 1 ? 'full (more than 3 h left)' : `${Math.round(progress * 100)} % of the last 3 h left`}` };
  };
  const BEFORE = [
    before(24 * 60, '1', 'd', 'Comencem d’aquí a 1 dia'),
    before(120, '2', 'h', 'Comencem d’aquí a 2 hores'),
    before(60, '1', 'h', 'Comencem d’aquí a 1 hora'),
    before(25, '25', 'min', 'Comencem d’aquí a 25 minuts'),
  ];

  /** The projector's strip and QR are the stage's own DOM classes, on the shared CSS. `rows`: the strip's rows (S4's
   * knob); `count`: how many of the sample sponsors (a short list repeats, never a gap). */
  function strip(rows: number, count: number) {
    return (node: HTMLElement) => {
      const s = new SponsorStrip('', { rows });
      s.set(SPONSORS.slice(0, count).map((x) => ({ label: x.name, logo: x.logo })));
      node.append(s.root);
      let raf = requestAnimationFrame(function loop(t) {
        s.tick(t);
        raf = requestAnimationFrame(loop);
      });
      return () => cancelAnimationFrame(raf);
    };
  }
  /** The sticker wall (packages/ui sticker-wall-dom.ts): `rows` 1 (before the night) or 2 (the Break, D339), at the
   * stage's sizes; `count` of the stand-in stickers, `round` its seed. */
  function wall(rows: 1 | 2, count: number, round: number, list: readonly SponsorLogo[]) {
    return (node: HTMLElement) => {
      const w = new StickerWallDom({ rows, height: rows === 2 ? 340 : 160, gap: 28, pxPerSec: 60, pageMs: 8000 }, 'Patrocinadors');
      w.set(list.slice(0, count), wallSeed(round));
      node.append(w.root);
      let raf = requestAnimationFrame(function loop(t) {
        w.tick(t);
        raf = requestAnimationFrame(loop);
      });
      return () => {
        cancelAnimationFrame(raf);
        w.root.remove();
      };
    };
  }
  function qr(node: HTMLElement) {
    const q = new QrBlock();
    q.set({ href: 'https://quina.barrakudesbegur.org/c/57', label: 'quina.barrakudesbegur.org' });
    node.append(q.root);
  }
</script>

{#snippet cell(caption: string, body: Snippet)}
  <figure class="ds-gallery__cell">
    <div class="ds-gallery__stage" lang="ca">{@render body()}</div>
    <figcaption>{caption}</figcaption>
  </figure>
{/snippet}

<!-- ---- E1 · Ring ---------------------------------------------------------------------------------------------- -->
<section class="ds-gallery__section" aria-labelledby="s-e1">
  <h2 id="s-e1">E1 · Ring</h2>
  <p class="ds-prose">
    Props say what it draws: <code>arc</code> (progress, full, segments, none) in a <code>color</code>, <code>progress</code> (the share left: it
    empties as time passes), <code>pattern="hazard"</code>, <code>halo</code>, the <code>face</code> (number, icon, disc, bars; the Spin's record is gone since F17: its seconds to the landing take the centre),
    <code>pulse</code>, <code>tick</code> and a corner <code>badge</code>. The console’s show states are its looks table (ring-looks.ts), shown here
    one per state.
  </p>
  <div class="ds-gallery__grid ds-s__rings">
    {#each RING_STATES as state, i (state)}
      {#snippet r()}
        <span class="ds-s__ring">
          <Ring
            {...RING_LOOKS[state]}
            progress={0.62 - i * 0.02}
            value={state === 'waiting' ? null : state === 'autoLast' ? '2' : state === 'suspense' ? '12' : '7'}
            unit=" s"
            badge={state === 'auto' ? RING_BADGES.auto : state === 'manual' ? RING_BADGES.autoOff : state === 'lastStanding' || state === 'finaleWinner' ? RING_BADGES.final : state === 'talk' ? RING_BADGES.talk : state === 'stay' ? RING_BADGES.stay : null}
            label={state}
            faceKey={state}
          />
        </span>
      {/snippet}
      {@render cell(state, r)}
    {/each}
    {#snippet big()}<Ring arc="progress" color="cyan" face="number" framed progress={0.7} value="2" unit="min" label="Tornem d’aquí a uns 2 minuts" size={projector ? 390 : 170} />{/snippet}
    {@render cell(`framed: a countdown, cyan, ${projector ? '390' : '170'} px (the projector’s Break draws it bare since D333: no plate, no hub, ring-dom.ts)`, big)}
  </div>

  <h3>Before the start (not built yet)</h3>
  <p class="ds-gallery__note">
    A countdown to the Game’s start: the framed Ring in gold, the value with its unit (D114). How full: the share left of the last
    3 hours (full while more is left). Ring draws no words, so the start shows its closest face.
  </p>
  <div class="ds-gallery__grid ds-s__rings ds-s__before">
    {#each BEFORE as b (b.caption)}
      {#snippet r()}<Ring arc="progress" color="gold" face="number" framed progress={b.progress} value={b.value} unit={b.unit} label={b.label} size={projector ? 390 : 170} />{/snippet}
      {@render cell(`${b.caption} (not built yet: the projector’s Before shows no countdown)`, r)}
    {/each}
    {#snippet start()}<Ring arc="full" color="gold" face="disc" icon="play" pulse framed label="Ja comencem!" size={projector ? 390 : 170} />{/snippet}
    {@render cell('the start («JA COMENCEM!»): Ring shows no words, so its closest face, the full gold ring and a play disc breathing, the words only its spoken label (not built yet: the projector’s Before shows no countdown)', start)}
  </div>
</section>

<!-- ---- E2 · Garland, HeatMeter (sections/HeatGarland.svelte) ------------------------------------------------- -->
<HeatGarland {density} />

<!-- ---- E3 · Toast --------------------------------------------------------------------------------------------- -->
{#if !projector}
  <section class="ds-gallery__section" aria-labelledby="s-e3">
    <h2 id="s-e3">E3 · Toast</h2>
    <p class="ds-prose">
      A passing notice, never a control (27 Nov, §8 Y3): no ink outline, no 3D edge and no hard drop, only a soft shadow; one radius, no pill; it
      hugs its words. <code>solid</code>: the fill, white words. <code>paper</code>: paper, the icon in the colour’s text shade, a hairline in its pale
      shade. The phone places it just under the garland (<code>toast-drop</code>); the console stacks them above the cluster. Presets: the console’s
      TOASTS, the phone’s PLAYER_TOASTS.
    </p>
    <div class="ds-gallery__grid ds-gallery__grid--wide">
      {#snippet t1()}
        {#snippet mark()}<CardMark identity={3} decorative />{/snippet}
        <Toast {...PLAYER_TOASTS.card} text="Cartró #88 afegit" {mark} />
      {/snippet}
      {@render cell('solid · green + a card’s mark: a card added (phone)', t1)}
      {#snippet t2()}<Toast {...TOASTS.error} text="Següent: deixeu anar Aguanta o el Suspens primer" detail="Ho ha rebutjat el portàtil." onclose={() => {}} />{/snippet}
      {@render cell('paper · red, urgent (role alert), closable: a rejected command', t2)}
      {#snippet t3()}<Toast {...TOASTS.info} text="Desat" onclose={() => {}} />{/snippet}
      {@render cell('paper · navy: a notice', t3)}
      {#snippet t4()}<Toast {...PLAYER_TOASTS.info} text="Aquest cartró ja el segueixes" />{/snippet}
      {@render cell('paper · navy, no icon (phone)', t4)}
      {#snippet t5()}<Toast color="orange" variant="solid" icon="warning" text="All I Want for Christmas Is You: SUPERESTRELLA no ha sonat encara" />{/snippet}
      {@render cell('solid · orange, long words wrap (R9)', t5)}
      {#snippet t6()}
        <div class="ds-gallery__toast-phone">
          <span class="ds-gallery__toast-garland" aria-hidden="true"></span>
          <Toast {...PLAYER_TOASTS.info} text="Dades esborrades" />
        </div>
      {/snippet}
      {@render cell('the phone’s place: centred just under the garland and the safe area, over the header (toast-drop)', t6)}
    </div>
  </section>
{/if}

<!-- ---- E4 · Notice -------------------------------------------------------------------------------------------- -->
{#if !projector}
  <section class="ds-gallery__section" aria-labelledby="s-e4">
    <h2 id="s-e4">E4 · Notice</h2>
    <p class="ds-prose">
      One component, <code>layout</code> × <code>color</code> × <code>fill</code>: strip, note, box, scene; <code>solid</code> (the fill, its contrast
      words) or <code>subtle</code> (the tint, outlined in the colour’s dark edge, one even line all round). Presets: the console’s NOTICES; the phone’s Pause.
      A box can take a <code>leading</code> figure in the icon’s place and a quieter <code>sub</code> line under its text (then the text is ink,
      the line the colour’s text shade): the drawers’ order banner (5 Dec).
    </p>
    <div class="ds-gallery__grid ds-gallery__grid--wide">
      {#snippet n1()}<Notice {...NOTICES.breakSteered} text="Descans de 2:25: anem tard." />{/snippet}
      {@render cell('note · navy · subtle: a Break’s countdown Auto chose (19 Dec)', n1)}
      {#snippet n2()}<Notice {...NOTICES.warning} text="El cartró no passa: Falta «All I Want for Christmas Is You»." />{/snippet}
      {@render cell('box · orange · subtle: the review’s warning (words in the colour’s text shade)', n2)}
      {#snippet n3()}<Notice {...NOTICES.refused} live="off" text="Aquest cartró no existeix" />{/snippet}
      {@render cell('note · red · solid: a pad’s refusal (ink on #FF5A60)', n3)}
      {#snippet n4()}<Notice {...NOTICES.accepted} text="#57 és a la final" />{/snippet}
      {@render cell('note · green · solid', n4)}
      {#snippet n5()}<Notice layout="strip" color="periwinkle" icon="eye-off" live="off" text="Sense connexió · reconnectant…" />{/snippet}
      {@render cell('strip · periwinkle: offline (M34)', n5)}
      {#snippet n6()}<Notice layout="strip" color="navy" live="off" progress="dots" text="Comprovant el cartró #123" />{/snippet}
      {@render cell('strip · navy · dots: the check line', n6)}
      {#snippet n7()}<Notice layout="scene" color="navy" live="off" text="Tornem de seguida"><Nino pose="meditant" size={110} motion="breathe" /></Notice>{/snippet}
      {@render cell('scene: the Pause (the breathing nino)', n7)}
      {#snippet n8()}
        <Notice layout="box" color="green" fill="subtle" live="off" text="Passa a la barra i digues el 23" sub="Llest: Estrelles i Patates Ruedas">
          {#snippet leading()}<NumberDisc value="23" color="green" size="s" />{/snippet}
          {#snippet trailing()}<TextLink color="green" label="Veure ›" onclick={() => undefined} />{/snippet}
        </Notice>
      {/snippet}
      {@render cell('box · green · subtle with leading (a NumberDisc), sub and a trailing TextLink', n8)}
    </div>
  </section>

  <!-- ---- E5 · Verdict (the console's) --------------------------------------------------------------------------- -->
  {#if !phone}
    <section class="ds-gallery__section" aria-labelledby="s-e5">
      <h2 id="s-e5">E5 · Verdict (console)</h2>
      <p class="ds-prose">A recipe: VERDICT_LOOKS gives the outcome its palette; the words take its text shade, the ✗ disc its fill; the ✗ is the outline look, its line the word’s stem (S1). The projector’s verdict draws through Plate, the rays and Nino.</p>
      <div class="ds-gallery__grid ds-gallery__grid--wide">
        {#snippet v1()}<div class="check-verdict" data-pass="true" data-color={VERDICT_LOOKS.pass.color}><p class="check-verdict__line"><Icon name="check" /><span>Té línia: la fila 2 és completa</span></p></div>{/snippet}
        {@render cell('pass · green', v1)}
        {#snippet v2()}<div class="check-verdict" data-pass="false" data-color={VERDICT_LOOKS.fail.color}><p class="check-verdict__fail"><span class="check-verdict__cross"><Icon name="close" outline /></span><span class="check-verdict__word">Fallada</span></p></div>{/snippet}
        {@render cell('fail · red', v2)}
      </div>
    </section>
  {/if}
{/if}

<!-- ---- E6 · PriceTag, G3 · Rays + Confetti ---------------------------------------------------------------------- -->
<section class="ds-gallery__section" aria-labelledby="s-e6">
  <h2 id="s-e6">E6 · PriceTag, G3 · Rays + Confetti</h2>
  <p class="ds-prose">The price for the coming round only (D61): a gold tag, or a line. The rays: one resource in a palette colour; the confetti: one canvas, the palette’s colours.</p>
  <div class="ds-s__night">
    <PriceTag amount="10,50 €" />
    <PriceTag amount="Cartró: 4,50 €" variant="line" />
    <PriceTag amount="— €" />
  </div>
  <div class="ds-s__rays">
    {#each ['gold', 'red', 'live'] as const as color (color)}
      <figure class="ds-s__ray-cell"><div class="ds-rays ds-s__ray" data-color={color}></div><figcaption>rays · {color}</figcaption></figure>
    {/each}
    <figure class="ds-s__ray-cell ds-s__confetti"><Confetti count={projector ? 80 : 40} duration={60000} /><figcaption>confetti (reduced motion: none)</figcaption></figure>
  </div>
</section>

<!-- ---- F1 · Nino ---------------------------------------------------------------------------------------------- -->
<section class="ds-gallery__section" aria-labelledby="s-f1">
  <h2 id="s-f1">F1 · Nino</h2>
  <p class="ds-prose">
    Every pose that ships ({NINO_POSES.length}; tools/ninos/stickers.ts makes them from brand/ninos, the newest set preferred, #86). Props:
    <code>pose</code>, <code>size</code>, <code>tilt</code>, <code>hue</code>, <code>motion</code> (sway, breathe, none), <code>faded</code>,
    <code>flip</code>. Decorative (<code>alt=""</code>).
  </p>
  <div class="ds-s__ninos">
    {#each NINO_POSES as pose (pose)}
      <figure class="ds-s__nino">
        <Nino {pose} size={projector ? 150 : 96} motion="none" />
        <figcaption>{pose}{(FINALE_POSES as readonly string[]).includes(pose) ? ' · finalist' : ''}</figcaption>
      </figure>
    {/each}
  </div>

  <h3>Looks</h3>
  <div class="ds-gallery__grid">
    {#snippet n1()}<Nino pose="afro" size={110} motion="sway" />{/snippet}
    {@render cell('motion sway: ±3° (with motion allowed)', n1)}
    {#snippet n2()}<Nino pose="meditant" size={110} motion="breathe" />{/snippet}
    {@render cell('motion breathe: 1 → 1.04 over 4 s (the Pause)', n2)}
    {#snippet n3()}<Nino pose="ballet" size={110} motion="none" faded />{/snippet}
    {@render cell('faded: a Fallen finalist (D182)', n3)}
    {#snippet n4()}<Nino pose="sardana" size={110} motion="none" hue={150} />{/snippet}
    {@render cell('hue 150°: a ninth finalist’s tint', n4)}
    {#snippet n5()}<Nino pose="cuiner" size={110} motion="none" flip tilt={-8} />{/snippet}
    {@render cell('flip + tilt −8°', n5)}
  </div>

  <h3>NINO_FOR: a pool per moment (concepts.ts)</h3>
  <p class="ds-gallery__note">ninoFor(moment, seed) picks by a seed that changes each time (a round, a card number), so the same nino doesn’t always come back.</p>
  <div class="ds-s__moments">
    {#each MOMENTS as moment (moment)}
      <div class="ds-s__moment">
        <p>{moment}</p>
        <div>{#each NINO_FOR[moment] as pose (pose)}<Nino {pose} size={56} motion="none" />{/each}</div>
      </div>
    {/each}
  </div>
</section>

<!-- ---- F2 · FinalistSlot + FinaleRow: the compact «Editar» ------------------------------------------------------ -->
{#if !phone && !projector}
  <section class="ds-gallery__section" aria-labelledby="s-f2">
    <h2 id="s-f2">F2 · FinaleRow’s head</h2>
    <p class="ds-prose">«Editar» and «+ Afegir» are the compact <code>Button size="xs"</code> (D-h, #87): 44 px, the console’s floor.</p>
    <div class="ds-gallery__grid">
      {#snippet e1()}<Button {...ACTIONS.finaleEdit} pressed={false} />{/snippet}
      {@render cell('«Editar» off', e1)}
      {#snippet e2()}<Button {...ACTIONS.finaleEditOn} pressed />{/snippet}
      {@render cell('«Editar» on: gold, pressed', e2)}
      {#snippet e3()}<Button {...ACTIONS.finaleAddOne} />{/snippet}
      {@render cell('«+ Afegir» while editing', e3)}
    </div>
  </section>

  <!-- ---- F2 · the finale's Dempeus row (sections/ConsoleFinale.svelte) ------------------------------------------ -->
  <ConsoleFinale />
{/if}

<!-- ---- G1 · StickerTitle, G2 · Plate ---------------------------------------------------------------------------- -->
<section class="ds-gallery__section" aria-labelledby="s-g1">
  <h2 id="s-g1">G1 · StickerTitle, G2 · Plate</h2>
  <p class="ds-prose">Londrina in capitals with the ink stroke under the fill and a hard drop; a <code>.unit</code> keeps its case (D114).</p>
  <div class="ds-s__titles">
    {#each SIZES as size (size)}
      <div class="ds-s__title">
        <StickerTitle as="p" {size} color={size === 'hero' ? 'gold' : size === 'hero-2' ? 'live' : size === 'xl' ? 'mist' : 'white'} text={size === 'hero' ? 'Línia!' : size === 'hero-2' ? 'Salvats!' : size === 'xl' ? 'Descans' : 'Superestrella'} />
        <code>{size}</code>
      </div>
    {/each}
    <div class="ds-s__title">
      <StickerTitle as="p" size="l" color="gold" tilt={-5}>2 <span class="unit">min</span></StickerTitle>
    </div>
    <code class="ds-s__code">l · gold · tilt −5° · a .unit</code>
  </div>
  <h3>Plate: which plate is which colour (§ 11)</h3>
  <div class="ds-s__plates">
    {#each PLATES as color (color)}
      {#snippet p()}<Plate {color} size={projector ? 'm' : 'xs'} label={PLATE_WORDS[color]} icon={color === 'periwinkle' ? 'magnifier' : null} tilt={color === 'live' ? -3 : 0} />{/snippet}
      {@render cell(`${color}: ${PLATE_USE[color]}`, p)}
    {/each}
  </div>
</section>

<!-- ---- G4 · LogoTile, SponsorList / SponsorStrip ------------------------------------------------------------------ -->
<section class="ds-gallery__section" aria-labelledby="s-g4">
  <h2 id="s-g4">G4 · LogoTile, {projector ? 'SponsorStrip' : 'SponsorList, SponsorLoop'}</h2>
  {#if projector}
    <p class="ds-prose">
      The strip before the Game and in the Break (#88, D-v, S4): 240 × 150 px tiles in one row that pans slowly without end (60 px/s), from a random
      point of its loop each time it shows; its ends fade. Reduced motion: it stands still and turns its page every 8 s, from a random page. Its
      three knobs: the speed and the rows in the stage's <code>STAGE.sponsorStrip</code>, the tile size in <code>--stage-sponsor-w</code> /
      <code>-h</code>.
    </p>
    <div class="ds-s__strip" {@attach strip(1, SPONSORS.length)}></div>
    <h3>rows: 2</h3>
    <p class="ds-prose">The list split in order into two rows, each panning on its own from its own random point.</p>
    <div class="ds-s__strip" {@attach strip(2, SPONSORS.length)}></div>
    <h3>A short list</h3>
    <p class="ds-prose">Three sponsors: narrower than the strip, so the list repeats until one loop fills it, and no gap ever shows.</p>
    <div class="ds-s__strip" {@attach strip(1, 3)}></div>
  {:else}
    <p class="ds-prose">
      The phone’s list (D343 (b), «Col·laboren aquesta nit»): every sponsor as its sticker at the phone’s one zoom (× 0.145 of the prepared files, a round one about 66 px),
      a very long one at most 176 px wide (its aspect kept), in a centred wrapping flow with the same gap both ways, no cells; a sponsor without a file shows its name plate. A tap opens it larger in a dialog that grows out of it (a view transition; reduced motion fades). The stand-ins are small drawn logos made into stickers here.
    </p>
    <div class="ds-s__phone">
      {#if listStickers}<SponsorList sponsors={listStickers} />{/if}
    </div>
    <h3>While the files arrive (logo-reveal)</h3>
    <p class="ds-prose">
      The list shows lines from the top as soon as every sticker in a line has loaded (its size is its file’s), in plan order; the last line laid out waits
      unseen in its place until it is full, so a centred line never re-centres once it shows. Each sticker’s box shows a quiet placeholder (8 % white, rounded)
      until its own image has decoded, then the sticker fades in over it (220 ms; reduced motion: at once); one already decoded when it mounts shows at once,
      as the stand-ins here do. Measured with 2026’s 77 stickers at 4× CPU on “Fast 4G”: the first sticker at 0.34 s instead of 2.8 s (the last still
      arrives with the network, 2.8 s).
    </p>
    <h3>SponsorLoop: without end (logo-drift)</h3>
    <p class="ds-prose">
      The phone’s page after the night (the user, 17 Dec): the same flow drifting up by itself (24 px/s), in a list with no end either way that scrolls and
      flings with the phone’s own scrolling. A finger stops it; a fling dies down into the drift, the way it was going. The stickers fade out
      under the page’s title. A tap opens a sticker from whichever copy is under the finger. It fills its positioned parent; <code>--sponsor-loop-top</code>,
      <code>--sponsor-loop-bottom</code> and <code>--sponsor-loop-fade</code> place it. A list that fits stands still; reduced motion gets SponsorList, as here.
    </p>
    <div class="ds-s__phone ds-s__phone--loop">
      {#if loopStickers && reducedMotion}<SponsorList sponsors={loopStickers} />{:else if loopStickers}<SponsorLoop sponsors={loopStickers} drift={PLAYER_CONFIG.endLogos} />{/if}
    </div>
    <h3>layout: row</h3>
    <p class="ds-prose">The phone’s Break and the end of the night: one row that scrolls sideways, at the same zoom.</p>
    <div class="ds-s__phone">
      {#if listStickers}<SponsorList sponsors={listStickers} layout="row" />{/if}
    </div>
  {/if}
  <h3>LogoTile</h3>
  <div class="ds-gallery__grid">
    {#each [SPONSORS[0], SPONSORS[2], SPONSORS[3], SPONSORS[4]] as sponsor (sponsor.name)}
      {#snippet l()}<LogoTile {sponsor} />{/snippet}
      {@render cell(sponsor.logo ? 'a logo, contained' : 'no logo yet: the name', l)}
    {/each}
  </div>
  {#if projector}
    <h3>Sticker wall</h3>
    <p class="ds-prose">
      Every sponsor as its prepared sticker (D309, D328), all at one zoom, their natural sizes in proportion (D336): the tallest fills its row. One row
      before the night (160 px); the Break’s two rows laid like bricks (D339), each top sticker centred on a joint of the row below. The order is
      shuffled for every round by its seed (<code>wallSeed(round)</code>): the same round, the same order. It pans like the logo strip (60 px/s, from a
      random point; reduced motion: still, a page every 8 s); the loop is the wall drawn twice, so it never shows a seam. No fade at its ends (F7, 29 Nov):
      on the projector it runs from one edge of the screen to the other, and a sticker slides in and out across the screen’s edge. The stand-ins are stickers
      made here from drawn logos, never real ones. Not yet placed in the Break (the Orchestrator places it after the user’s look).
    </p>
    <div class="ds-s__collage-bar">
      <Button size="xs" color="purple" label="Another round (Quina {wallRound + 1})" sound="small" onclick={() => wallRound++} />
    </div>
    {#if collageStickers && listStickers}
      {@const all = [...collageStickers, ...listStickers.filter((s) => s.logo && !collageStickers?.some((c) => c.name === s.name))]}
      <h3>rows: 2 · the Break (D339) · round {wallRound}</h3>
      {#key wallRound}<div class="ds-s__strip" {@attach wall(2, all.length, wallRound, all)}></div>{/key}
      <h3>rows: 1 · before the night</h3>
      <div class="ds-s__strip" {@attach wall(1, all.length, 0, all)}></div>
      <h3>A short list (3)</h3>
      <div class="ds-s__strip" {@attach wall(1, 3, 0, all)}></div>
    {/if}
  {/if}
  <h3>Sticker collage</h3>
  <p class="ds-prose">
    A round’s sponsors, on the projector at its intro and its Quina’s Celebration (the user, 18 Dec 2026; a Line’s Celebration shows none, 17 Dec: they take part only in the Quines): who gives its Quina’s and its Line’s prizes, then the money-only sponsors spread to its round (D317), each once (<code>roundSponsors</code>), as their prepared
    sticker files shown as they are (D328: no die-cut in the browser; the hull from each file’s alpha), spread out by <code>sticker-collage.ts</code>
    round what the box holds, by their real shapes (F9, 29 Nov: never packed together): every sticker at one zoom, its natural size × the zoom, so their
    sizes stay in proportion (D336: no bigger headline sponsor, no random size variety), the one at which they cover about
    {projector ? 'a quarter' : 'a third'} of the free space; the set’s average sticker never under the floor
    ({projector ? 'the SponsorStrip’s 240 × 150 tile' : '112 × 70, the phone’s logo tile'}), bigger for fewer; tilted 3–9°, a wordmark less; never nearer each
    other than {projector ? '48' : '12'} px, then settled apart over the whole space (every neighbour pushes, an edge at half a neighbour’s distance: a
    blue-noise spread). No ninos round them (F9). The same seed (the Celebration’s key) draws the same collage. They slap on one at a time, the first sponsor first, then the two sides in turn
    ({projector ? 'from 900 ms, 110 ms apart' : 'from 200 ms, 80 ms apart'}); reduced motion: they fade in together. A sponsor with no logo gets its name.
  </p>
  <div class="ds-s__collage-bar">
    {#each [1, 2, 3, 5, 6, 10] as n (n)}
      <Button size="xs" color="navy" label={String(n)} pressed={collageCount === n} sound="small" onclick={() => (collageCount = n)} />
    {/each}
    <Button size="xs" color="purple" label="Another Celebration" sound="small" onclick={() => collageSeed++} />
    <Button size="xs" color="grey" label="Replay the entry" sound="small" onclick={() => collageRun++} />
  </div>
  {#key `${collageRun}`}
    {#if projector}
      {#each CELEBRATION_SHAPES as shape (shape.label)}
        <h3>{shape.label}</h3>
        <!-- sized inline too, so the design system page's static snapshots keep the 45 % box -->
        <div class="ds-s__collage-stage" style="width: {shape.width * 0.45}px; height: 486px; overflow: hidden">
          <div class="ds-s__collage-scene" style="width: {shape.width}px; height: 1080px; transform: scale(0.45); transform-origin: 0 0">
            <div class="ds-s__collage-title" style:left="{shape.title.x}px" style:top="{shape.title.y}px" style:width="{shape.title.width}px" style:height="{shape.title.height}px">
              <StickerTitle text="Quina!" size="hero" color="gold" fit />
            </div>
            <div class="ds-s__collage-plate" style:left="{shape.plate.x}px" style:top="{shape.plate.y}px" style:width="{shape.plate.width}px" style:height="{shape.plate.height}px">
              <Plate color="gold" size="l" label="Quina 3" />
            </div>
            <div class="ds-s__collage-box">
              {#if collageStickers}<StickerCollage sponsors={collageStickers.slice(0, collageCount)} seed="3:bingo@{collageSeed}" look="projector" obstacles={shape.obstacles} label="Patrocinadors de la quina" />{/if}
            </div>
          </div>
        </div>
      {/each}
      {#each CELEBRATION_SHAPES as shape (shape.label)}
        {@const intro = introShape(shape.width, collageCount)}
        <h3>A round’s intro, {shape.label}</h3>
        <div class="ds-s__collage-stage" style="width: {shape.width * 0.45}px; height: 486px; overflow: hidden">
          <div class="ds-s__collage-scene" style="width: {shape.width}px; height: 1080px; transform: scale(0.45); transform-origin: 0 0">
            <p class="ds-s__intro-name" style:left="{intro.name.x}px" style:top="{intro.name.y}px" style:width="{intro.name.width}px" style:height="{intro.name.height}px">Quina 4</p>
            <div class="ds-s__collage-box ds-s__collage-box--intro">
              {#if collageStickers}<StickerCollage sponsors={collageStickers.slice(0, collageCount)} seed="intro:4@{collageSeed}" look="projector" obstacles={intro.obstacles} area={intro.area} sizes={intro.sizes} label="Patrocinadors de la quina" />{/if}
            </div>
          </div>
        </div>
      {/each}
    {:else}
      <div class="ds-s__collage-phone">
        {#if collageStickers}<StickerCollage sponsors={collageStickers.slice(0, collageCount)} seed="3:bingo@{collageSeed}" look="phone" grow={1200} label="Patrocinadors del premi" />{/if}
      </div>
    {/if}
  {/key}
  <p class="ds-gallery__note">
    The stand-in stickers are made here from drawn logos; the boards (Projector-Celebracio-Stickers) show real ones. On the projector’s Quina’s Celebrations
    since D312, and its round intros since 18 Dec 2026: there the stickers aim smaller beside the 120 px name (18 % of the free space, at most 360 × 225, never
    under the floor), slap on from 480 ms as the name has risen, and one or two sit in a band under the name; the phones have no Celebration screen (D315, D334), so the phone look is the collage’s alone.
  </p>
</section>

<!-- ---- G5 · QrBlock --------------------------------------------------------------------------------------------- -->
{#if projector}
  <section class="ds-gallery__section" aria-labelledby="s-g5">
    <h2 id="s-g5">G5 · QrBlock</h2>
    <p class="ds-prose">Before the Game only (D32). The panel is pure white, the QR’s own paper, with one more step of padding (#89).</p>
    <div class="ds-s__qr" {@attach qr}></div>
  </section>
{/if}

<style>
  @layer app {
  .ds-s__ring {
    display: block;
    width: 112px;
    height: 112px;
    margin: 6px;
  }

  .ds-s__rings {
    grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
  }

  /* The framed rings at their own size (170 px; the projector's 390 px) */
  .ds-s__before {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 13rem), 1fr));
  }

  :global([data-density='projector']) .ds-s__before {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 26rem), 1fr));
  }

  .ds-s__ninos {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
    gap: var(--space-4);
  }

  .ds-s__nino {
    display: grid;
    justify-items: center;
    align-content: end;
    gap: var(--space-2);
    margin: 0;
    font-size: var(--text-sm);
    font-weight: 800;
  }

  .ds-s__moments {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
    gap: var(--space-3);
  }

  .ds-s__moment p {
    margin: 0 0 var(--space-1);
    font-weight: 900;
  }

  .ds-s__moment div {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: end;
  }

  .ds-s__titles {
    display: grid;
    gap: var(--space-4);
    padding: var(--space-4);
    border-radius: var(--radius-lg);
    background: var(--color-night);
    overflow-x: auto;
  }

  .ds-s__title {
    display: grid;
    gap: var(--space-1);
    color: var(--color-snow);
  }

  .ds-s__plates {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-5);
    align-items: start;
  }

  .ds-s__code {
    color: var(--color-snow);
  }

  .ds-s__night {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-6);
    align-items: center;
    padding: var(--space-5);
    border-radius: var(--radius-lg);
    background: var(--color-night);
    --color-text: var(--color-snow);
    --color-bg: var(--color-night);
  }

  .ds-s__rays {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
    gap: var(--space-4);
  }

  .ds-s__ray-cell {
    position: relative;
    display: grid;
    gap: var(--space-2);
    margin: 0;
    overflow: hidden;
    border-radius: var(--radius-lg);
    background: var(--color-night);
    color: var(--color-snow);
    font-size: var(--text-sm);
    font-weight: 800;
  }

  .ds-s__ray {
    width: 100%;
    aspect-ratio: 1;
  }

  .ds-s__ray-cell figcaption {
    padding: 0 var(--space-2) var(--space-2);
  }

  .ds-s__confetti {
    min-height: 14rem;
    align-content: end;
    padding: var(--space-2);
  }

  .ds-s__phone {
    max-width: 24rem;
    padding: var(--space-4);
    border-radius: var(--radius-lg);
    background: var(--color-night);
  }

  .ds-s__phone--loop {
    position: relative;
    /* shorter than the stand-ins' list, or it would stand still */
    height: 13rem;
    overflow: hidden auto;
  }

  .ds-s__phone--loop > :global(.sponsor-loop) {
    --sponsor-loop-top: 2rem;
    --sponsor-loop-gutter: var(--space-4);
  }

  .ds-s__strip {
    margin-inline: calc(-1 * clamp(var(--space-4), 4vw, var(--space-7)));
    /* the strip measures its own width to loop: never let its track widen it */
    contain: inline-size;
    min-width: 0;
  }

  .ds-s__qr {
    width: 34.25rem;
    max-width: 100%;
  }

  .ds-s__collage-bar {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-block: var(--space-2) var(--space-4);
  }

  .ds-s__collage-bar :global(.button) {
    width: auto;
  }

  /* The projector's whole screen at 45 % (1920 or 1440 × 1080 box px): the module lays out in the box's own px (a
     transform doesn't change them). */
  .ds-s__collage-stage {
    max-width: 100%;
    overflow: hidden;
    border-radius: var(--radius-lg);
    background: var(--color-bg, #18204a);
  }

  .ds-s__collage-scene {
    position: relative;
    height: 1080px;
    transform-origin: 0 0;
  }

  .ds-s__collage-title,
  .ds-s__collage-plate {
    position: absolute;
    display: grid;
    place-items: center;
  }

  .ds-s__collage-title {
    rotate: -5deg;
  }

  .ds-s__collage-plate {
    rotate: 2deg;
  }

  /* The stage's region: under the garland, 24 px in from the other edges (STAGE.celebrationCollage). */
  .ds-s__collage-box {
    position: absolute;
    inset: 124px 24px 24px;
    display: grid;
  }

  .ds-s__collage-box--intro {
    inset: 24px;
  }
  .ds-s__collage-box--intro :global(.sticker-collage) {
    --collage-start: var(--dur-slow);
  }
  .ds-s__intro-name {
    position: absolute;
    display: grid;
    place-items: center;
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--stage-text-xl);
    font-weight: var(--font-weight-strong);
    line-height: 1;
    text-transform: uppercase;
    white-space: nowrap;
    color: var(--color-accent);
  }
  .ds-s__collage-phone {
    display: grid;
    width: 342px;
    max-width: 100%;
    height: 420px;
    padding: var(--space-3) 0;
    border-radius: var(--radius-lg);
    background: var(--color-bg, #18204a);
  }
  }
</style>
