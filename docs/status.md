# Status

One screen: where each area stands, what's blocked, and what waits on the user. Written by the orchestrator from each handoff's "Now" block; the detail is in the handoffs. Dates are in [timeline.md](timeline.md), and the user's items (U1, U2…) in [open-questions.md](open-questions.md).

**Deployed is not verified.** This page says what is built and live; the user's own test games (28 Nov, 4 Dec, 6–7 Dec) keep finding what the tests can't see, and their notes are logged: 29–30 Nov in [whats-left.md](whats-left.md) §14, 4 Dec as D516–D559, 6–7 Dec as D586–D595 in [decision-log.md](decision-log.md). The verified list of 28 Nov is whats-left.md's first sections. **Updated:** 2026-12-07, and on 17 Dec only for D605–D607 (the rehearsal, the prints, the hooks); [HANDOFF.md](HANDOFF.md)'s Now block is newer for the rest. **The night:** Sun 27 Dec. **The playlists:** final since Fri 27 Nov (D230, D269). **The cards:** generated on 5 Dec (D585), printed (D606). **The rehearsal:** Thu 17 Dec, online; the equipment is tested in the venue on the morning of 27 Dec (D605).

## The critical path

| Step | State |
|---|---|
| The playlists | **Done (27–28 Nov):** final (D230, D269). One repertoire of 135 songs: pool 1 has 70, pool 2 has 70, 5 of them shared (D268) |
| The repertoire downloaded, checked and prepared | **Done** (U238's #90 and #117 fixed on 7 Dec, D600): every song downloaded, checked and renumbered, with clean print names (D260); in R2 by content (D248). The fail songs are levelled (D563) and the Windows song gone (D564); the recorded voices left the media (D560): manifest 2026, 2856 files (5 Dec) |
| Hooks approved | **Under way (D607):** the user reviews them now (U14); a quick-review mode (U56) and a transitions playground are being built. Every song plays on provisional hooks meanwhile |
| The voices | **None recorded (D560):** the presenters speak, and «Anunci» rings the chime (D567, D588) |
| The cards | **Generated 5 Dec (D585):** 450 normal (#1–450) and 348 especial (#500–847), a balanced draw, 266 A4 sheets. The cloud serves the real 798 cards. **Printed (17 Dec, D606)** |
| The other prints | **Printed (17 Dec, D606):** the logo sheets, the price lists and the tables' QR cards |
| The Mac app | **0.1.20** (mac-v0.1.20 on 11278b4d, 7 Dec): the activity log (D598), the add-card pad after a QR (D596), and every fix since 0.1.11 |
| The cloud | **Live:** `02d226da` from fb9d8d76, the Worker and UI of 11278b4d (7 Dec, 21:37 UTC); every deploy in apps/cloud/docs/deploy-plan.md |
| Ordering | Live on comandes production's «Assaig 17 desembre», for the 17 Dec rehearsal. Before the night Admin must point it at «Quina Musical» (D604, the runbook); the live Stripe keys before the night (U302) |
| The rehearsal | Online, 17 Dec; none on 22 Dec (D605) |
| The real equipment | **Never tried together.** The tests in the venue on the morning of 27 Dec ([runbook](night-runbook.md#the-morning-of-the-27th-in-the-venue)): projector, PA, hotspot, tablet, Wii remote (D325), phones, the spare laptop |

## By area

| Area | Now | Next | Waiting on the user |
|---|---|---|---|
| **Orchestrator** (quina-musical-76, [handoff](HANDOFF.md)) | The main Orchestrator since 7 Dec (D599): leads the test-fix batches with helpers, integrates, pushes and deploys every session's changes; D508–D600 logged | The user's morning answers; helper I's Android bottom fade (D595) | U13, U14, U19, U302 |
| **Frontend** ([handoff](../packages/ui/HANDOFF.md)) | The 4–7 Dec batches built and live (the phone, the projector, the console, the Mac app's views) | The canvas boards for 4–7 Dec (D236); the layout-cost audit; real devices | U19 |
| **Sound engine** ([handoff](../apps/show/docs/HANDOFF.md)) | «Anunci» and the chime (D560, D567, D587, D588); one Descans order for the night (D593); the Heat at once (D592) | The hooks' quick review and the transitions playground (D607); the listening pass (U13): the final-lap minimum (D514), and the chime over the PA on the morning of 27 Dec | U13, U14 |
| **Ordering** ([handoff](../apps/player/ordering/HANDOFF.md)) | The 4–5 Dec reviews built and live (D542–D558, D566, D570, D573, D574, D582); the comandes pin at af467bc (Redsys, 9 Dec) | P6 (paying on the bank's page: PAYCOMET or Redsys) when the user starts it, design first; the mock's flake (quina-musical-1f) | U302 |
| **Cards** (quina-musical-be, [README](../apps/cards/README.md)) | The real cards generated (D585); #90 and #117 re-prepared (D600) | Printed (D606); nothing left | — |
| **Activity log** (quina-musical-1f, [design](../tools/activity/README.md)) | Built and shipped in 0.1.20 (D598) | The first real check: the 17 Dec rehearsal's log (no rehearsal on 22 Dec, D605) | — |

## Recently done (4–7 Dec)

- **4 Dec:** the sound session's voices and doors panel in 0.1.12 (D508–D515); the user's test game at 12:05 and its ~75 fixes in 0.1.13 (D516–D559).
- **5 Dec:** no recorded voices, «Anunci» as Parlem's mode (D560, D567); the fail songs as loud as the songs (D563); every page follows a new deploy (D565); the Break's ⏮ ⏭ (D568); the Mac app's polish (D569); Barra's rows and Premis (D570); «Avís als mòbils» from the console (D578), «Tots públics» (D580), the phone after the night (D583); the real cards generated (D585). Mac app 0.1.14 to 0.1.18.
- **6–7 Dec:** the user's production test, undone (D586), and its fixes in 0.1.19 (D587–D595); the morning page's picks (D588, D593, D596, D597) and the activity log (D598) in 0.1.20.
