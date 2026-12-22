# Timeline to the night

**The night is Sunday 27 December 2026.** The playlists were made final on **Friday 27 November**, earlier than the planned 1 December (D230). Everything below is planned backwards from the cards and the night. The orchestrator keeps this page current; sessions plan their queues against it.

**Only the user's dates are dates:** the final playlists (Fri 27 Nov), the cards made on 4–5 Dec (D83), the rehearsal (Thu 17 Dec, online) and the night (Sun 27 Dec). There is no rehearsal on 22 Dec: the equipment is tested in the venue on the morning of the night (D605). comandes's dates of D404 were tentative. Cards are sold only on the night (D71), never a type during a round it plays (D403).

## The critical path

The playlists → the repertoire prepared and checked → the cards made → the hooks → the rehearsal → the tests in the venue → the night. A song can't change once the cards are printed.

| When | Milestone | Who |
|---|---|---|
| **Fri 27 Nov** | **Playlists final**, sorted (the user, D230, D269; earlier than the planned 1 Dec) | User |
| Done (27–28 Nov) | Repertoire 2026 (`data/repertoires/2026.json`, 3cb10aaa; pools became repertoires in D178): one repertoire of 135 songs, two pools of 70 with 5 shared (D268, d6bb94ae) | Sound engine |
| Done (27–28 Nov) | Every song downloaded, checked, renumbered (8e50cd01) and prepared on provisional hooks; in R2 (D248) and deployed (b488bafa) with 699 temporary cards | Sound engine, Backend |
| Done (28 Nov) | The organizers picked «Apaïsat sense portades», the A4 card without covers (D295) | Organizers |
| Before the cards | Last year's test cards move under the default repertoire, and every test reads cards through its repertoire (still `apps/cards/dist/cards.json` today) | Sound engine, then Frontend and Backend |
| Done (29 Nov) | Both music playlists checked against Spotify: unchanged since their download on 26 Nov; «break» 50 of 50, «pause» 37 of 39 (D106); all prepared and in R2's 2026 manifest, so a spare laptop pulls them (D366) | Orchestrator |
| Done (4 Dec) | The user's test game in production (the doors at 12:05) and its ~75 fixes, live the same evening (D516–D559) | User, the lead's helpers |
| Done (5 Dec) | **The cards generated** in the organizers' layout (D295: A4, three a page, no covers): 450 normal (#1–450) and 348 especial (#500–847), a balanced draw, 266 sheets (D585), live in the cloud | User, the cards session |
| Done (17 Dec) | **The prints:** the copy shop has finished the cards, the logo sheets, the price lists and the tables' QR cards (D606). No song can change any more | User |
| Done (6–7 Dec) | The user's production test and its fixes (D586–D595), the morning page's picks (D596, D597) and the activity log (D598), in Mac app 0.1.20 | User, the Orchestrator |
| **Now** | Hooks: the user reviews them now (D607, U14); the quick-review mode (U56) and a transitions playground are being built. Then Signatures vetted, stems rendered, pushed to R2 and both laptops synced; the Pausa, break and Hold music into the repertoire (D268); the night's plan in Admin (U18); the checks on real phones (U19) | User, Sound engine, Backend |
| Mon 14 Dec (tentative, D404) | comandes's API spec frozen; quina builds its ordering screens against a mock of it (their boards first, D401) | comandes-98 |
| **Thu 17 Dec** | **The rehearsal (D605):** online, with the staff at home, on comandes production's «Assaig 17 desembre». No projector, PA, hotspot or Wii remote | User, everyone |
| From 22 Dec | The user has the Wii remote again (D325). Pairing it with both laptops (U220) can be done at home from then | User |
| After the rehearsal | The fixes for what it found, and the hooks' work (D607). Deploys go on, each after its checks (D605); every one changes what the printed QR codes open | All sessions |
| The day before | Pack and charge, update the app, prepare both laptops ([runbook](night-runbook.md#the-day-before)) | Organizers |
| **Sun 27 Dec, from 10:00** | **The preparation and the rehearsal in the venue (D664),** and the definitive prize list. The tests of D605: all the real equipment together for the first time: the hotspot, the projector and its delay, the PA, the tablet, the Wii remote's pairing and range, real phones, the ordering link, the swap to the spare laptop ([the list](night-runbook.md#the-morning-of-the-27th-in-the-venue)) | User, organizers |
| **Sun 27 Dec** | **The night**; cards sold at the start and during it, never a type during a round it plays (D403) | |

## The user's items

The items themselves, with their defaults, are in [open-questions.md](open-questions.md).
- **Any day:** U13 (the listening pass), U16 (the logo library).
- **Now:** U14 (the hooks, D607; U56 makes it faster).
- **Before the night:** U18 (the plan in Admin), U19's checks on phones, U302 (the live Stripe keys in comandes production).
- **On the morning of 27 Dec, in the venue (D605):** U19's checks with the real equipment, U220 if the Wii remote isn't paired yet, U13's chime over the PA.
- **Any time:** U20 (more Hold and victory music), U12 (the theme pass, not ready yet).

## Risks

- **The real equipment meets for the first time on the morning of the night (D605).** There's no second try: what fails there is worked around, not fixed. The runbook gives each thing its way around (no Wii remote: the tablet does everything it does). A swap to a spare laptop has never been done for real.
- **Hook approval is on the critical path.** Every song plays on provisional hooks today, but the user's approval is still needed (U14, under way since 17 Dec, D607): about 2 minutes a song, about 4.5 hours for 135 songs. The quick-review mode being built would make it about 1.4 hours, and one hook per song cuts it further (U56). Prep then runs again, and the changes go up to R2.
- **Storage:** repertoire 2026 takes 8.04 GB in R2 for 135 songs (D248: each file stored once), under the free 10 GB. Past it is fine, at a few cents a month (D113). It's pruned after the night.
- **The night's length:** first plays at 22 s (D174, D175) put the rounds' end about 21:46, 21:58 in the bad case, against a planned 22:00. Little margin left for a late start. With the organizers' order (D192), Sound engine's model puts the end about **21:45**. That counts an 18:00 start, 2.5-minute breaks between rounds, the Descans after the Desgraciat as a 10-minute break, and first plays costing about 6 minutes in Q1 and Q6. It doesn't count Pausa or long Checks. U167 doesn't change it.
- **Disk space:** both final pools are prepared, and the laptop has about 70 GiB free (U55). Two old sets wait for the user's OK to delete: last year's 77 test songs and 2026's data from before the final playlists. Nothing is deleted without it (D80).
- **No song can change:** the cards are printed (D606). Hooks and preparation still can.
- **Hooks are proposals:** on last year's songs the automatic top candidate was within a bar of the real hook in only 26 of 77 songs. The user's approval pass is needed, not optional.
- **The QR domain switch** retires last year's app at that address; nobody uses it (D76). It's in `apps/cloud/docs/deploy-plan.md` (step 7), with an undo.
