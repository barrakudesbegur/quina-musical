<script lang="ts">
  // One bundle on the Premis drawer's page (D244, P2's content; components-v2.md § 11.11; the user, 4 Dec 2026): its
  // kind as a full-width TitleRule («Línia», «Quina»: a title and the separator between bundles), «Guanyat amb el teu
  // cartró» with the card's mark when one of the phone's cards won it (never a number; nothing when somebody else did:
  // the user, 5 Dec 2026, "remove the "ja te guanyador""), and every prize as one list in the organizers'
  // order (most valuable first; Admin's ↑ ↓ set it), none highlighted and no count. Each prize sits beside its giver's
  // sticker, drawn by one SponsorSticker at the phone's one zoom (D309, D343 (c): PHONE_STICKERS, in the prepared files'
  // units whatever the upload's factor; a very long one at the rows' max width): Barrakudes's own when the club gives it
  // (a prize no sponsor gave; brand.ts, its round orange logo at the prepared scale, so it is as big as a sponsor's round
  // sticker: the user, 5 Dec 2026), else its sponsor's, or the sponsor's name plate while it has no file.
  import { BARRAKUDES_STICKER, BARRAKUDES_STICKER_SCALE } from '../../../packages/ui/brand.ts';
  import type { ChipColor } from '../../../packages/ui/components/control-types.ts';
  import SponsorSticker from '../../../packages/ui/components/SponsorSticker.svelte';
  import TitleRule from '../../../packages/ui/components/TitleRule.svelte';
  import { logoFile, logoFiles, readSticker, uploadScale, type LogoSticker } from '../../../packages/ui/components/logo-sticker.ts';
  import { PHONE_STICKERS, phoneStickerSize, prizeBadge } from '../../../packages/ui/components/sticker-zoom.ts';
  import { CA } from '../../../packages/ui/i18n/ca.ts';
  import { PRIZE_COLOR } from '../../../packages/ui/recipes/prizes.ts';
  import { prizeContents } from '../logic/prizes.ts';
  import type { SavedCard } from '../logic/storage.ts';
  import type { PrizeItem, PrizeLine } from '../logic/view.ts';
  import { S } from '../strings.ts';
  import CardMark from './CardMark.svelte';
  import './prizes.css';

  let { line, mine = [], locked = false }: { line: PrizeLine; mine?: readonly SavedCard[]; locked?: boolean } = $props();
  const own = $derived(mine.filter((c) => line.ownCardIds.includes(c.id)));
  const uid = $props.id();
  const paths = $derived([...new Set(line.items.flatMap((p) => (p.logo ? [p.logo] : [])))]);
  /** The sponsors' sticker files read since this bundle mounted (by path), for their natural size. */
  let loaded = $state<ReadonlyMap<string, LogoSticker | null>>(new Map());
  $effect(() => {
    const list = paths;
    let live = true;
    void logoFiles(list).then((all) => {
      if (live) loaded = new Map(list.map((p, i) => [p, all[i]]));
    });
    return () => {
      live = false;
    };
  });
  /** A sponsor's file: read since mount, else already read by the page (its first frame draws it), else none yet. */
  const stickerOf = (path: string): LogoSticker | null => loaded.get(path) ?? readSticker(path) ?? null;
  /** The scale the files are at (1 as prepared; the upload's common factor). */
  const scale = $derived(uploadScale(paths.map(stickerOf)));
  /** The club's sticker file, read once a prize of the club's shows (its name plate until then, as a sponsor's). */
  const hasClub = $derived(line.items.some((p) => prizeBadge(p) === 'club'));
  let club = $state<LogoSticker | null>(readSticker(BARRAKUDES_STICKER) ?? null);
  $effect(() => {
    if (!hasClub || club !== null) return;
    let live = true;
    void logoFile(BARRAKUDES_STICKER).then((file) => {
      if (live) club = file;
    });
    return () => {
      live = false;
    };
  });
  /** The kind's colour from the concepts (the Line gold, the Quina orange, the last one standing green). */
  const color = $derived.by((): ChipColor => {
    const c = PRIZE_COLOR[line.kind];
    return c === 'gold' || c === 'orange' || c === 'green' ? c : 'grey';
  });
</script>

{#snippet badge(prize: PrizeItem)}
  {@const kind = prizeBadge(prize)}
  <span class="prize-bundle__badge" data-badge={kind} aria-hidden="true">
    {#if kind === 'club'}
      <SponsorSticker sponsor={{ name: S.prizesByClub, logo: BARRAKUDES_STICKER }} sticker={club} size={phoneStickerSize(club, BARRAKUDES_STICKER_SCALE, PHONE_STICKERS.rowMaxWidth)} />
    {:else}
      {@const sticker = prize.logo ? stickerOf(prize.logo) : null}
      <!-- a file not read (yet, or at all) shows the name plate, never an empty space -->
      <SponsorSticker sponsor={{ name: prize.sponsor ?? '', logo: prize.logo }} {sticker} size={phoneStickerSize(sticker, scale, PHONE_STICKERS.rowMaxWidth)} />
    {/if}
  </span>
{/snippet}

<section class="prize-bundle" data-kind={line.kind} aria-labelledby="{uid}-kind">
  <TitleRule id="{uid}-kind" label={CA[line.kind]} {color} />
  {#if line.won && own.length > 0}
    <p class="prize-bundle__won">
      {#each own as card (card.id)}<span class="prize-bundle__mark"><CardMark identity={card.color} decorative /></span>{/each}
      {S.wonByYou}
    </p>
  {/if}
  {#if !locked}
    {#if line.items.length}
      <ul class="prize-bundle__rows" style:--prize-badge-slot="{PHONE_STICKERS.rowMaxWidth}px">
        {#each line.items as prize, i (i)}
          {@const contents = prizeContents(prize.detail)}
          <li class="prize-bundle__row">
            <div class="prize-bundle__item">
              {@render badge(prize)}
              <p class="prize-bundle__text">
                <span class="prize-bundle__title">{prize.title}</span>
                {#if prize.detail && !contents.length}<span class="prize-bundle__detail">{prize.detail}</span>{/if}
                <span class="prize-bundle__sponsor">{prize.club ? S.prizesByClub : prize.sponsor}</span>
              </p>
            </div>
            {#if contents.length}
              <ul class="prize-bundle__contents" aria-label={prize.title}>
                {#each contents as item, j (j)}<li>{item}</li>{/each}
              </ul>
            {/if}
          </li>
        {/each}
      </ul>
    {:else}
      <p class="prize-bundle__none">{S.noPrize}</p>
    {/if}
  {/if}
</section>
