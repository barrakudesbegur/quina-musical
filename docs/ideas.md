# Ideas for later

What worked on the night and what to consider next time. The proposals here still need a decision before they become requirements.

## 2026 feedback for 2027

### A room with more space

The tent drew a big crowd. The planned 5 × 5 layout grew to [six columns of different lengths](../data/editions/2026.qr.json). The map stops there. The team added a row near the stage, tables facing it and seats at the projector table. A separate table on the left used an «Exterior» sticker and two tables stood outside by the bar. People still sat too close together to be comfortable.

Ask the town council early for a venue with more room between tables and better temperature control. Our first choice is the Pavelló Municipal. In December 2026 the organizers reported that the council had declined to approve the pavilion for a crowd this size over concerns about the emergency exits and was working to resolve them. Follow up on progress and ask about other venues if the pavilion is still unavailable.

If the room allows it, try a suggestion from the audience. Ask arriving groups how many seats they need and guide them to a suitable table. See whether this reduces single empty seats without slowing entry. Keep it optional. Walk the final layout with the bar team and check where each QR sends a delivery.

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

### Keeping control from the stage

The Mac stayed out of sight beside the stage, with a long HDMI cable to the projector. That worked well and kept routine technical work away from the audience's view.

When the phone providing the hotspot moved away, the presenters lost their link to the Mac during a claim. The show kept advancing. For next time, leave a dedicated, powered phone at the Mac or try a small router that keeps the local network up even when its internet source leaves. Rehearse a claim with the internet disconnected, then separately with the tablet disconnected. See the [runbook](night-runbook.md#the-morning-of-the-27th-in-the-venue).

The switch to Spotify at closing needed a brief stop. Test the handover at the end of a rehearsal using the actual mixer. Keep the system audio on the Mac speakers and select the wired mixer in Quina. Have a separate playback input ready if available. See [Spotify Connect](../apps/show/night/spotify/README.md).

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
