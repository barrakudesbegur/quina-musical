# Songs and cards

What the song pool, the song preparation and the printed cards must be, as it stands now.

- Every rule here comes from [event.md](../event.md). Why a rule is the way it is, and what it replaced, is in [decision-log.md](../decision-log.md).
- "(pending U34)" points to [open-questions.md](../open-questions.md); the rule states the default in force meanwhile.
- "**Not built yet.**" marks a rule the handoffs list as still to do.
- Dates are in [timeline.md](../timeline.md). Terms follow [GLOSSARY.md](../../GLOSSARY.md).

## The pool

_From event.md › The songs._

- A **Pool** is a curated playlist a side of the cards is printed from. Each round plays one pool, and its Queue is a shuffle of that whole pool.
- **2026 has two pools of 70 songs** (D101, D178), split by the organizers (D193). A song may be in both pools: the repertoire holds each song once, and each pool lists its songs (D268). In 2026, 5 songs are in both, so the repertoire has 135 songs (D269): pool 1 for Quines 1–5, pool 2 for Quines 6–10. The special card is printed on both sides like the normal one (D226): side 1 from pool 1 for the Desgraciat, side 2 from pool 2 for the Especial. Each pool plays six rounds.
- The team builds it together:
  - over several weeks, everyone adds songs to a shared Spotify playlist;
  - then a few members filter it down to the final count;
  - an archive playlist keeps past songs.
- Pool 1 was final on 25 Nov at 70 songs (D100). Pool 2 (https://open.spotify.com/playlist/0sWgctjhXP6TS1aB4jfaHb) is still being filled by the organizers, then filtered to 70.
- The songs are popular hits from every era and genre, including Catalan, Spanish and Christmas songs.
- Last year's 77 songs are only test material. Everything that depends on the Pool must run again on a new one: preparation, hooks, cards and storage.
- **The songs are never published.** Audio stays out of the public repo and off the public internet.

## The pool's size

_From event.md › The songs, Timing; 2025's song-count notes; the mixer decisions › Phase and Heat._

The size is a hard choice, because it shapes the night: more songs mean longer rounds. Each edition decides its own when it finalises the playlist. Card generation reports, for a given pool size and number of cards sold, the expected songs to the first Line and to the Bingo, to help choose (R1-Q31). For 2026: 70 songs per pool, final (D100), the study's recommendation.

**2025's planning numbers:**

| Measure | 2025 plan |
|---|---|
| Songs in the Pool | About 80 (fewer was fine) |
| Songs per card | 12 (3 lines of 4) |
| Cards in play | About 250 of 350 printed |
| Songs per round | 46–56, 51 on average |
| Round length | 12–14 minutes, at about 15 s a song |
| Chance of a tie | 11% |
| A card's share of the Pool | 12 songs = 15% (16.6% in classic bingo) |

**What happened:**
- 2025 had 77 songs. Regular rounds averaged 50 songs (42–56) and 16 minutes (11–20); the Desgraciat took 21. The 2026 study is in [research/reports/pool-size-2026.md](../research/reports/pool-size-2026.md) (pending U34).
- 2024 had 87 songs, which was too many. We expected 35 songs a round and got about 60.
- A simulation with 77 songs and about 200 cards in play puts the first Line around song 16 (80% of rounds between songs 11 and 21) and the Bingo around song 50 (45–55).

The storage limit also caps the size: about 100 songs fit in today's format ([operations.md › Storage](operations.md#storage)).

## Hooks

_From event.md › The songs; the decisions doc › Changes; the mixer decisions › Transitions._

- **Every song lands on a Hook:** a moment where its most recognizable part starts on a downbeat, usually a chorus. A song has one best hook, and may have alternate and reserve hooks (D643). Its first play of the night always lands on its best hook (D174).
- **Which hook a song lands on (D689):** its best hook on its first play of the night, when it completes a card, out of a Suspense, and always in the Desgraciat and the Especial (D669). Otherwise the round is planned as a whole, over its known Queue:
  - first a moment of the song the room hasn't heard tonight, then one unlike the last it landed on, and well known;
  - unlike the songs just before and after it, and never two breathers in a row;
  - with the energy climbing from the round's start, or from the last win, to the next one;
  - only hooks with at least 20 s of the song left to hear (the best one with less);
  - in the late and final Phases, only anthems (or the best hook, when the song has no other).
- **The plan is made again** when the Queue's place, a landing, the cards in play or the Phase change it: after «Enrere», a confirmed Line or a restart. The same landings give the same plan. "Tonight" counts the Game's landings over all rounds; one undone doesn't count; the journal keeps each landing's hook. The plan is private: it knows who is about to win, so the projector isn't told a landing's hook.
- **What each hook is** (its moment, kind, energy and how well the room knows it) was heard once by a model with every hook of a song side by side: `data/repertoires/2026/moments.json`. A hook moved by more than a second, or a new one, counts as a moment of its own, as its slot promises. In a repertoire nobody listened to, the slots take turns: the best, the alternates, then the reserves, and only the best near a win (D643).
- This year's hooks are detected automatically: the chorus start, an energy jump and the vocals coming in, snapped to phrases.
- **They're proposals.** On last year's songs, the top automatic candidate was within a bar of the real hook in only 26 of 77 songs.
- **In the review (D643; built 68b178bb, Mac app 0.1.34),** Enter approves the candidate playing as the best hook; «M» marks it as an alternate hook (a song's first two marks; later ones are reserve hooks, no limit); Shift+M moves a hook between alternate and reserve; «M» on a marked hook unmarks it. Alternates are optional, marked in the same pass, only where a song has a clearly good one. X on a marked hook rejects and unmarks it; Enter on one makes it the best hook (its mark goes). «M» on the best hook makes it an alternate, and the first unmarked, unrejected candidate stands in as the best, provisionally. ⇧M making a reserve an alternate beside two others makes the higher-numbered of them a reserve. A mark is kept where it lands, with its pickup; a beat's nudge moves the song's bars and its other hooks with them, as for the best.
- **The user approves, rejects or nudges each hook** on the audition page, about 2 minutes a song (pending U14, under way since 17 Dec, D607). A song can't play until its hook is approved.
- A song keeps its id when the playlist is reordered (the id follows its Spotify track), so approvals made on the draft carry over to the final pool (D79).
- **Once a pool is final, its ids are alphabetical (D103):** the user sorts the playlist by hand, leading articles included ("The …" under T, unlike Spotify's sort), and Sound engine checks the order before numbering. pool 1 is 1–70; pool 2 continues from 71 (pending U57).
- A provisional bulk approval of each song's top hook may stand in for rehearsals, marked as provisional everywhere, with a preflight warning. **Not built yet.**

## Song preparation

_From event.md › The songs; the Sound engine handoff._

- The tech prepares every song: download, decode, analysis, snippets, validation, keys, stems, Signatures, hooks and the Interval music. A full run on 86 songs takes about 45 minutes.
- The download method is the tech's call (D66): whatever gets every song through the quality check below with little work for the user. The user downloads by hand only the few songs it can't get. Downloads run with the VPN off: YouTube asks VPN addresses to sign in.
- **The quality check.** Every source must pass, or be flagged for the user to check by ear:
  - a bitrate of about 128 kbps or more;
  - no brick-wall low-pass under 15 kHz;
  - a length within 5 s of Spotify's;
  - no wrong version (live, cover, karaoke, sped up).
- Downloads keep the source's own audio stream, with no re-encode.
- **Every music track keeps its cover (D395):** the break and Pausa sets' tracks and the Hold, intro, Celebration and throw tracks save their cover beside their audio (the picture in the file, else the playlist's cover), even where no screen shows it yet. The console's «Ara sona» shows the break and Pausa covers.
- Unusable songs are flagged the day the Pool is prepared, so the user can swap them before the cards are printed.
- Generated song data never goes in git. It lives in the private R2 bucket and the database, so any prepared laptop can run the Quina.

## The card

_From event.md › The cards._

- A card has 12 songs in 3 lines of 4, a number (written "#123") and a QR code. **2026: the organizers' «Apaïsat sense portades» (D295): the 21 × 9.9 cm card, three to an A4 page, without covers, in black and white on coloured paper, with last year's 16 pt titles.** It's printed on both sides.
- **The normal card is printed on both sides (D102):** side 1 plays Quines 1–5 (pool 1), side 2 Quines 6–10 (pool 2) (D193), with the same number on both. Side 2 has its own design, and each side shows which rounds it's for. Both are designed by the user with Frontend; nobody changes the card's design before then.
- **Last year's cards stay easy to spot** (D85): 2026's have the new side labels, and «2026» in the faint stamp (D263).
- **The header, in one line (D295, as the organizers saw it):** «QUINA QUINA!» and «BARRAKUDES · 2026», the centred 38 pt heading, the GOMET circle, and «CARTRÓ #n» next to its QR. The QR is never smaller than last year's 16 mm, and the heading never shrinks (D258). The card number sits next to the QR, since it's the QR's content (D258). The generator's layout is `3x1-h-bw` (tools/card-mockup/README.md › Option 2).
- **The style is last year's printed card** (apps/cards/dist/cards-normal.pdf): it's a printed document, not the app's look, so no web components (D250).
- **Each side's title, centred on the card's width (D254):** the normal card's «QUINES 1–5» on side 1 and «QUINES 6–10» on side 2, white on black. The special card's «DESGRACIAT» and «ESPECIAL» (D252).
- The faint background stamp carries the logo and «2026», as last year's did (D263).
- **A sticker circle (D231, D253):** a dotted circle of about 15 mm with «GOMET» centred in it, larger and letter-spaced (about 10.5 pt, 0.15 em), for a coloured shape sticker matching the card's mark on the phone (D5), on both sides (D265). No name field (D250).
- **The number** has a faded «#» before it (D250).
- **No song covers on the cards (D295):** the organizers chose the card without covers, so D233's covers in colour don't apply. Covers stay on the screens.
- **Paper (D267, D295):** last year's coloured paper (blue for normal cards, pink for special ones), printed in black and white, with a proof sheet first. The print shop gets the PDF, as last year (D88).
- **The generator (7092e216):** the A4 layout by default (D295), the print names, the pools, and each side's `checkLabel` and `heading`. **The A3 square layout with covers stays** (`--layout a3-6`, D256, D259): the user will probably print one or two A3 sheets for a test with real players on the night, to see which card is faster to play (D295).
- **Song names (D260):** cleaned for print and screens. Spotify's tags come off the titles (" - Remix", "(feat. X)", " - 2012 Remaster"…), the artist is the main one (duets keep both), and a few are fixed by hand. They're for reference, so they don't need to be complete. The design is done with the card design session (canvas https://claude.ai/code/artifact/8af06588-238f-4095-8d67-a594d91c7392). The spec is in tools/card-mockup/README.md (008cf3b6).
- The price isn't printed.

## Card types

_From event.md › The cards; the decisions doc › Changes._

- The card types come from the card generation, not from Admin. Each type has an id, a name, a pastel colour and a printed title.
- There are two:
  - **normal cards** play the regular rounds;
  - **special cards** ("especial") play the Quina Especial, whose prizes are bigger, so its card is sold separately. They also play the Desgraciat, one card for both rounds (D70, D81).
- Fewer special cards are printed than normal ones. Each type has its own colour.
- Admin only chooses which type each round plays, and shows the types read-only.
- 2026: normal and especial, 450 and 348 (the user, 5 Dec 2026; D585).

## Numbers and amounts

_From event.md › The cards (Amounts)._

- Card numbers restart each edition, normal cards first (2025: normal #1–399, special #400–699).
- **2026 (D585, the user, 5 Dec):** 450 normal cards, #1–450, and 348 special cards, #500–847. The special cards start on a round number, so a three-digit card's first digit still tells its type: 1–4 normal, 5–8 special (D264). On A4, three a page, both amounts fill whole pages: 150 + 116 = 266 sheets, printed on both sides (D295), with no «MOSTRA» samples. The A3 test sheets repeat the last numbers of each run: one sheet per card type, its last 6 cards (normal #445–450, special #842–847; D327); the A4 cards with those numbers stay off sale with the user, who hands one or the other to a known buyer of two cards and tracks who holds them (D306).
- 2024: 250 of each type printed; 214 normal and 147 special sold.
- 2025: about 250 cards in play expected; about 190 normal and 151 special actually played.

## Generating and printing

_From event.md › The cards (Printing); timeline.md._

- The cards are generated from the final Pool, so no two cards and no two lines are the same.
- The same seed and Pool always give the same cards, so a reprint matches.
- The generator checks everything before it writes: duplicate songs, songs without a title, bad type ids, amounts, each type's numbers in order and never overlapping, a Pool of fewer than 12 songs.
- **A balanced draw (D585):** the user asked for cards "well done distribution wise", with the same chance of winning and the fewest Line ties, "at least on the firstly sold cards". Each type's side is drawn as one group in number order, since cards are sold from the lowest number up. Hard rules: 12 different songs, no line sharing 3 songs with another, no two cards sharing more than 5, no repeated card or line across types. Soft: every song on as many cards as the others at every number, pairs already together in a line or a card avoided. `npm run fairness` measures ties and each card's chances against a plain random draw (apps/cards/README.md).
- **Once the cards are printed, no song can change.** A playlist change after the cards go to print means reprinting them; after they're printed, it's not possible.
- **Print well ahead.** Never the day before. Printing takes a few hours at a local print shop, and cards are sold only on the night (D71), The user makes the cards on 4–5 December if the playlist is ready (D83), so the pool is prepared and quality-checked between 1 and 4 December, and swaps happen before then.
- **Duplex (D102):** the PDF alternates front and back pages in the same card order, for a long-edge flip ("dúplex, vora llarga"). Every element stays at least 5 mm inside the cut edges on both sides; the cut lines are on the front only; the back has no full-bleed colour that depends on alignment. One proof sheet comes first (pending U52).
- The PDF needs a native module; the user approved its install script (U17).
- Every card's songs are public, because phones need them (D78).

## Prices

_From event.md › The cards (Prices); the user's answer to U5._

- The price isn't printed on the card. A price list hangs at the bar.
- **A normal card's price drops as rounds are played.** It's the per-round price × the regular rounds still to play, the coming one included. The Desgraciat doesn't count. 2025: 1.50 € a round, so 15 € before round 1 and 1.50 € before the last.
- **A special card has a fixed price** (2025: 5 €).
- **2026 uses 2025's prices** (D69, confirmed by D451): 1.50 € a round and 5 €, so a normal card is 15 € before Quina 1.
- Both prices come from the setup data, never from code: a price rule per card type in `card-types.json` (per regular round still to play for normal cards, fixed for special cards), read through one shared helper (D64). Prices are never printed on the cards.
- **The screens show comandes's prices (D518, 4 Dec):** before the Game every card type's, in the Break the coming round's card's, on the projector and the phone alike, read from `/card-prices.json` ([screens.md › Projector](screens.md#projector)); card-types.json's rules only set comandes's prices. With no comandes answer, or while that card is off sale, they show none.
- **Mid-round sales.** Customers and staff can buy the active type while a later round still uses it. At each Intro the price moves to the coming round’s price. Sales of a type still close at the Intro of its last round. A regular card can join the round in progress on physical handover. Its earlier marks remain. A row already complete at that moment cannot win the Line, even when unclaimed.
- **Presenter check.** In «Cerca» → «Cartró» enter the printed number and press «Lliurat ara» at handover. Verify the response on the console. Correct mistakes with «Corregeix» before a claim. If a handover was missed, verify the paper card with the person who issued it and use the Line claim pad’s question to record the last row already complete at issue. Earlier completed rows are excluded too. A later row can still win. Without evidence, verify in person before submitting. Neither a phone lookup nor an order establishes the handover.
- **Recovery.** The private journal keeps the handover for this round. Undo removes the original landing from the calculation. A replay counts as a new event. A fresh round or a manual resume without the journal has no record of handovers, so use the paper check. The shuffle, confirmed awards, Bingo and Desgraciat rules stay unchanged.
- **2026 sales behaviour (D403, D496).** while a round is played, the card type that plays it is off sale; the other type sells. Since D496 (4 Dec) this binds the player app only: players can't buy the card type that plays the round while it's on (comandes's `unavailable` with `audience: 'customers'`, sent at the round's Intro), and staff can sell any type any time. Between rounds, each type sells at the coming round's price. With D192's order:
  - during Quines 1–5 and 6–10, normal cards are off sale and special cards sell at 5 €;
  - during the Desgraciat, special cards are off sale and normal cards sell at 7.50 € (Quina 6's price);
  - normal cards are off sale during Quina 10 and never sold after it; special cards stop once the Especial starts.
- **Ordered cards (D401):** comandes sells the cards as two menu entries, «Cartró normal» and «Cartró especial». quina's cloud sets each one's price and availability at every round change, from the same setup data and helper; off sale shows as unavailable, never as sold out. A card’s price label reads «Des de la Quina N». The active regular card’s menu row shows «Preu de la Quina N» to distinguish the rate from the round in play. The stored label stays unchanged, and a card left in a cart carries on to the next Quinas at their price (D483). Which comandes event and entries a Game uses is in its setup data ([operations.md › Ordering through comandes](operations.md#ordering-through-comandes)).

## The printed QR

_From event.md › The cards, Players' phones; the decisions doc › Player app._

- Each card's QR opens the player app at `quina.barrakudesbegur.org/<edition>/<number>`, this year `/26/123`.
- The edition tag is the same as the Game plan's edition, so phones keep each year's cards apart.
- Last year's links show "Aquest cartró és de l'any passat".
- The QR keeps its own white background, so it scans on any paper colour.
- **A table's QR** is another kind of link, on its own path so it's never read as a card: `quina.barrakudesbegur.org/26/t/<code>`, lowercase. There is one per table of the venue map (`a1`…`e5`), three outside the tent (`fora-1`…`fora-3`, «Exterior»), eight spares for places improvised on the night (`extra-1`…`extra-8`), and the bar's price poster's (`preus-barra`), which opens the bar's menu (D601).
  - The QR map, data/editions/2026.qr.json, says what each code opens. A table's code saves that table's comandes id (D406), and the others only open the app (the menu for `preus-barra`).
  - The label printed big on the QR's card lets a player whose app is already open pick the same table by hand.
  - A printed code is never reused; what it opens changes in the map (a deploy).
  - `npm run edition -- qr` checks the table codes. comandes's own `/26/t/<tableId>` links still work.
  - Each printed code a phone opens is one `phone.qrOpened` row in the activity log (D603): which QR, never which phone. See [screens.md › Player app](screens.md#player-app) (Ordering).
  - **Built (cb6a0baa, 1a4f7213).** The cards are printed by tools/print/qr (A6, four per A4 sheet).
- The address points at the new app since 25 Nov (D76); last year's app lives on at its GitHub Pages address. A printed card is checked against it once the cards are printed.
