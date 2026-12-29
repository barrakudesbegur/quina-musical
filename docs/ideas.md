# Ideas for later

What worked on the night and what to consider next time. The proposals here still need a decision before they become requirements.

## 2026 feedback for 2027

### A room with more space

The tent drew a big crowd. We expanded the planned 5 × 5 table layout to roughly 6 × 6 ([six columns of different lengths](../data/editions/2026.qr.json)). People still sat too close together to be comfortable.

Ask the town council early for a venue with more room between tables and better temperature control. Our first choice is the Pavelló Municipal. In December 2026 the organizers reported that the council had declined to approve the pavilion for a crowd this size over concerns about the emergency exits and was working to resolve them. Follow up on progress and ask about other venues if the pavilion is still unavailable.

### More variety across the night

**The card turn worked.** We were unsure whether players would know to turn over the normal card when the playlist changed after the Desgraciat. The organizers reported no trouble switching from «Quines 1–5» to «Quines 6–10». The [reminder on the screens](open-questions.md#u50--how-the-screens-point-to-the-right-side) used the same words as the printed card. We don't know which cue helped most.

Some songs came up particularly often. In 2026 the [Desgraciat and the Especial](requirements/songs-and-cards.md#the-pool) each reused the regular pool for their half of the night. Five songs appeared in both [70-song pools](../data/repertoires/2026/songs.json), making them eligible in all 12 rounds. That overlap may explain the repeats.

- Check for duplicates before generating cards. Aim to include each song just once across all playlists. Songs can still come up again in rounds that use the same pool.
- For even more variety, consider two extra playlists, one just for the Quina del Desgraciat and one just for the Quina Especial. Neither would share songs with the other or with the regular pools. Decide this before generating the two sides of the special card.

### Managing orders at the bar

Ordering from the tables worked well. The bar team managed with the tablet and raised few complaints, but an organizer noticed confusion and felt that one person had to watch the tablet full time. Members didn't use their phones to manage orders.

Before changing the tablet view, walk through a rush with the team. How do they want to split preparation and handover? Can someone step in and see what needs doing without a dedicated tablet operator? See the [Comandes planning notes](https://github.com/barrakudesbegur/comandes/blob/main/docs/plan.md#later).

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
