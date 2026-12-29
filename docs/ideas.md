# Ideas for later

What worked on the night and what to consider next time. The proposals here still need a decision before they become requirements.

## 2026 feedback for 2027

### A room with more space

The tent drew a big crowd. The planned 5 × 5 layout grew to [six columns of different lengths](../data/editions/2026.qr.json). The map stops there. The team added a row near the stage, tables facing it and seats at the projector table. A separate table on the left used an «Exterior» sticker and two tables stood outside by the bar. People still sat too close together to be comfortable.

Ask the town council early for a venue with more room between tables and better temperature control. Our first choice is the Pavelló Municipal. In December 2026 the organizers reported that the council had declined to approve the pavilion for a crowd this size over concerns about the emergency exits and was working to resolve them. Follow up on progress and ask about other venues if the pavilion is still unavailable.

If the room allows it, try a suggestion from the audience. Ask arriving groups how many seats they need and guide them to a suitable table. See whether this reduces single empty seats without slowing entry. Keep it optional. Walk the final layout with the bar team and check where each QR sends a delivery.

**Table names.** People used the grid even where the printed table was missing from the map. Some added the nearest landmark. Keep short codes on the signs, with a second line such as «Escenari» or «Projector» where useful. Check A6 and B6 in particular. They had printed backup codes in 2026. Activate the matching table in Comandes when putting a spare sign out. Give each extra table outside its own destination.

**Projection.** The drum was visible, but tent supports cut across the image and people further back could miss the last three songs. The beam took up seating space and shone into one seat. Try a large, raised screen with the projector aligned to it. Check the bottom row over seated heads, the beam at eye level and the shape of the picture before filling the room.

### Playing on paper and on a phone

Most players still marked the paper card with corn, as the presenters suggested. Many also opened the app to catch up after a distraction, a trip away from the table or an order. Some preferred playing entirely on the phone. People without battery, familiarity with phones or awareness of the app could still play. Neighbours sometimes followed an extra card for them. The organizers heard no complaints about an unfair advantage.

**Printing.** The horizontal cards without covers worked well. The colour samples with covers were printed but never handed out for comparison. Given the cost, the organizer favours the existing layout. The trial gave no evidence about which design was faster to read.

**«GOMET».** The presenters explained that the stickers distinguish several cards. The connection between a sticker's colour and its phone icon seemed to go unnoticed. Some players wore the stickers for fun. Before removing them, try showing a matching sticker and icon when adding a second card.

### More variety across the night

**The card turn worked.** The [projector reminder](open-questions.md#u50--how-the-screens-point-to-the-right-side) made the change to «Quines 6–10» clear. Players also picked the right card for the Desgraciat and the Especial. The organizer couldn't recall whether the presenters needed to explain the switch.

**Learning the songs took a round.** People playing on paper got faster as they memorized their card. After turning it over, some still expected a song from the old side or missed one on the new side. That confusion eased after a round.

Some songs came up particularly often. In 2026 the [Desgraciat and the Especial](requirements/songs-and-cards.md#the-pool) each reused the regular pool for their half of the night. Five songs appeared in both [70-song pools](../data/repertoires/2026/songs.json), making them eligible in all 12 rounds. That overlap may explain the repeats.

- First check for duplicates within and between the two regular playlists. Removing overlap still lets players learn one side over five rounds.
- Separate playlists for the Quina del Desgraciat and Quina Especial could bring more variety. Each would give paper players only one chance to learn a new set. Before printing, compare familiar and unfamiliar songs with people playing on paper, including someone following two cards. In the Desgraciat a single missed song can leave someone standing.

### Transitions, song clips and timing

The transitions worked well in the room. One sound caused confusion. The [R5 spinback](../apps/show/engine/src/plan/recipes.ts) between songs sounded like [«Enrere»](../apps/show/engine/src/audio/deck.ts), even though the game was moving forward. For the next listening test, try keeping the rewind sound for an actual undo and using the other R5 variant, the brake, during play.

The different clips of the same song worked well. Occasionally a presenter wanted to sing along just as a slower section came in. That was an acceptable trade-off. The presenter used «Aguanta» well to give songs more time when the room wanted it.

The presenters were happy with the pace. The show began about 20 minutes late, and they chose to finish about 20 minutes later to keep the full playing time. Keep that decision in mind when reviewing the schedule.

### Keeping control from the stage

The Mac stayed out of sight beside the stage, with a long HDMI cable to the projector. That worked well and kept routine technical work away from the audience's view.

When the phone providing the hotspot moved away, the presenters lost their link to the Mac during a claim. The show kept advancing. **Use a spare phone we already have.** Leave it charging beside the Mac all night. Consider a borrowed or inexpensive router only if the rehearsal shows a need. Rehearse a claim with the internet disconnected, then separately with the tablet disconnected. See the [runbook](night-runbook.md#the-morning-of-the-27th-in-the-venue).

The switch to Spotify at closing needed a brief stop. Test the handover at the end of a rehearsal using the actual mixer. Keep the system audio on the Mac speakers and select the wired mixer in Quina. Have a separate playback input ready if available. See [Spotify Connect](../apps/show/night/spotify/README.md).

### Public checks and suspense

Keep the two presenters' roles. One stayed at the controls while the other took the microphone and the trophy to the player in one trip. The winner read the titles aloud. The public check worked well. The organizers heard playful «tongo» chants and no serious complaint about a repeat winner. A short, funny fact about repeat wins could be an optional presenter cue.

- **During a check**, suggest a reveal for suspense and let the presenter decide whether to use it and how long to hold it. Include the last title of a Line or full card as a possible cue. A straightforward check should also be easy to finish.
- **During play**, the organizers tried the three-song «Suspens» before doors and left it unused in the live game. The successive audio clips confused listeners on the PA. Keep the idea of three possible songs open. Try showing three candidates with a single clear audio reveal, then check whether paper players mark the right song.
- **After a mistake**, distinguish correcting the entered number from undoing a song. In Quina 3, the first number was discarded. The replacement card lacked exactly the song that had just been undone. It passed when that song played again. Keep the active number, last counted song and any undo visible to the presenters. Rehearse a misheard number and a connection loss together.
- **Desgraciat.** Participants arrived late, stood out of number order and sometimes stayed on stage after a song eliminated them. The keypad hid information needed to reconcile the list. The [keypad fix](https://github.com/barrakudesbegur/quina-musical/pull/115) came after the event. Rehearse matching each physical number to its on-screen figure, adding a late arrival and calling out who should sit down. Don't depend on people lining up in numerical order.

### Which cards are in play?

Consider an opt-in way to use the numbers followed on phones alongside the [manual ranges](requirements/game-rules.md#cards-in-play). Count each printed number once for the current game. Keep manual additions for paper players and preserve explicit exclusions when a number reconnects.

The physical recount found both distributed cards that never appeared on phones and leftover numbers that did. Early in the night the gap was larger. Show the organizer which numbers came from phones, which they entered and which are guesses. Suggest short gaps within one card type, stop at a known break in the stack and leave long gaps alone. Even two consecutive numbers can be unsold. Let the organizer confirm a proposed range before the shuffle and flag later changes separately. A phone lookup alone cannot establish a sale or settle a claim.

### Printing for the venue

The team used «Vehicle autoritzat». The separate «Aparcament reservat» sign went unused. Check whether a reserved space is needed before printing that one again.

### Managing orders at the bar

Ordering from the tables worked well. The bar team managed with the tablet and raised few complaints, but an organizer noticed confusion and felt that one person had to watch the tablet full time. Members didn't use their phones to manage orders.

Before changing the tablet view, walk through a rush with the team. How do they want to split preparation and handover? Can someone step in and see what needs doing without a dedicated tablet operator? See the [Comandes planning notes](https://github.com/barrakudesbegur/comandes/blob/main/docs/plan.md#later).

Water and bikinis ran out. Record stock brought in during the night and what was left afterwards, including supplies used for walk-up sales. Consider one simple addition such as pizza slices or frankfurts. For phone payments, check both Apple Pay and Google Pay with the provider while keeping Bizum available.

## The presenters' notebook on the tablet

_The user, 27 Nov 2026. First the user asks the presenters whether they want it at all (U191). "It is very likely they still preffer paper."_

**Where it starts:** the presenters prepare their own notes, a document (a .docx or similar) that marks who says what, one colour per presenter.

**The idea:**
- **Import:** they send us that file, and we parse it into Markdown shown with our own components.
- **Tabs, like a notebook:** their document's pages become tabs, for example the intro, the prizes, the notes for the rounds (one document with a title per Quina and its notes under it) and the closing.
- **On the tablet:**
  - it opens as a dialog over one half of the console screen, styled as a notebook with a spiral and bookmarks for the tabs;
  - it reads like a teleprompter;
  - it can be dragged, with inertia and physics, between the left half and the right half. It always snaps to one of the two halves and never stops in between;
  - the controls under the other half stay usable, and the notebook moves out of the way easily.
- **Its button:** an open/close notebook button where the status badges are today. The user thinks the badges aren't important.

**Things to check when it's developed** (the orchestrator's notes):
- **The status badges hold the connections** (cloud or hotspot, the phones' feed, the Wii remote), and the console warns after the remote's drops. Those need to stay visible somewhere.
- **Each half has a job (D196):** the playback is at the top of the left column, and the right column holds the action buttons. Covering the left half hides "Ara sona" and "Següent"'s countdown, which the presenters need to name songs on the hit. Covering the right half hides the actions, which the remote mostly covers.
- **The cheat sheet's "Premis" tab** already shows the prizes and sponsors to read out. The notebook's prizes tab could be that same content.
- **Colours:** the "who says what" colours must stay readable against the notebook's paper look.

---

**Ordering from the tables to the bar** was decided on 29–30 Nov, so it's no longer an idea: a separate app, comandes, which the player app calls (D401–D406). It lives in [requirements/screens.md › Player app](requirements/screens.md#player-app) (Ordering) and [requirements/operations.md › Ordering through comandes](requirements/operations.md#ordering-through-comandes).
