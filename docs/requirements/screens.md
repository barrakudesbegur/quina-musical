# Screens

What each screen must show, who uses it, and what it must never show: the projector, the console, the player app, Admin, the cheat sheet and the Wii remote.

- Every rule here comes from [event.md](../event.md). Why a rule is the way it is, and what it replaced, is in [decision-log.md](../decision-log.md).
- "(pending U30)" points to [open-questions.md](../open-questions.md); the rule states the default in force meanwhile.
- "**Not built yet.**" marks a rule the handoffs list as still to do.
- Terms follow [GLOSSARY.md](../../GLOSSARY.md). Every animation is specced in [ANIMATIONS.md](../../packages/ui/ANIMATIONS.md), with its trigger, timing, sound and fallback, before it's built.

## Every screen

_From event.md › The audience, Atmosphere and style, Fairness and trust._

- **Everything is in Catalan,** in informal, natural language.
  - A round is "Quina 1"…, the special round "Quina Especial" and the Desgraciat "Quina del Desgraciat", or simply "Desgraciat" where space is short (D251). No total ("de 12") on any screen (D305).
  - A Line is "Línia", a full card "Quina!" ("premi de quina"). Card numbers are written "#123". Times use am/pm.
- **A show, not a meeting:** a festive Christmas look, styled like a mobile game, "juicy" and full of animation. The projector and the player app get the full look; the console and Admin can be simpler. One design system covers all of them.
- **Animations are part of the show.** Each one is planned in [ANIMATIONS.md](../../packages/ui/ANIMATIONS.md) before it's coded. Motion never tells a secret: nothing shows a song before it lands, even when a phone already holds the Spin's target (D277).
- Barrakudes' figures ("ninos") may appear, only family-friendly ones, and only if they fit the style.
- **Londrina is always in capitals** (D96): titles, buttons, names and numbers. Unit symbols beside a number stay lowercase ("9 s", "10:14 pm"), and Nunito text inside a Londrina button keeps its case (D114).
- **Buttons are fully round only when floating** (D189). Every other button is a rounded rectangle.
- **Every press feels good (D215):** each interactive element travels when pressed, with its sound (except in Admin, D208) and, on Android phones, a short vibration. iPhones and iPads have no vibration, so they get the sound and the motion.
- **"On" is animated (D215):** a temporary active state, such as a Hold mode, shows panning stripes. Nothing is on by default, and a locked state is never striped.
- **Placement (D215):** a control in a corner sits at the same distance from both edges. A ring keeps one even gap all round, its 3D edge included. Headings wrap balanced and body text wraps "pretty".
- Images are JPEG XL, with a PNG or JPEG fallback. Never WebP.
- **Browsers (D219, D293):** Safari 18 (iOS and iPadOS 18) and Chrome 131 or newer, on the phones, the tablet and Admin. A newer feature is used only behind `@supports` or a feature test, with a visible fallback; a lint enforces it (packages/ui/baseline.ts). The game works fully with paper, so a phone that can't update loses only the companion.
- **The ending stays secret.** Nothing public shows the next song, the Queue, who might win, or how close the end is.
- The approved look still has to be applied to the projector, the console and Admin (pending U12; not ready yet). The player app already has it.

## Projector

_From event.md › When and where (Projection), The night, step by step, Claims and checks, Fairness and trust; the decisions doc › Projector._

**Who uses it:** the whole audience. It's a 4:3 projector far from the audience, so only big things are readable and there's no small text. It must also work at 16:10 and 16:9, the most common projector formats (D276). The scenes fill the whole screen on every shape: nothing letterboxed or pillarboxed, nothing fading at the screen's edges, and the garland hangs from the screen's top edge with every bulb whole (D393). A second projector, if one is found, shows the same image from an HDMI splitter (D276), or opens the projector screen from the cloud's address on another computer and network (D300; the design with the setup session). It's silent: the sound comes from the engine on the PA. **Nothing on the projector starts the event** (D299): the night starts only from the console, and an audio-unlock click stays only if the audio can't start without it, as a completely different button that only unlocks the audio (D313). The agreed looks: in play, `Abans-28nov-Projector-Joc` (D294); before the night, `Abans-28nov-Projector-Abans` (D297); the Check, `Projector-Comprovacio*` with the squashed nino and its new head drawing (D303); the Line's Celebration, `Projector-Linia` with «LÍNIA!» nearer the centre and the drum behind fixed (D302), since D394 with no drum behind it; the Desgraciat's finale, `Projector-Desgraciat-Final` (D301); the Break, `Projector-Descans` with D308's changes; «QUINA POTRA!», `Projector-Desgraciat-Potra` with D302's changes (D310). **Every sponsor shows as a sticker** (D309).

| State | What it shows |
|---|---|
| Before the Game | The edition's name; a preview of the night's rounds (regular, the Desgraciat with a sad face, the Especial with a star); each card type with its colour and the rounds it plays (the normal card: Quines 1–10; the special card: the Desgraciat and the Especial, D243); the price of a card for round 1 (D69: 15 €); a large "scan your card" QR on a pure white panel with generous padding (D216); the sponsors as a sticker wall (D309); a rough countdown |
| A round's intro | "Quina N" (or "Quina Especial", "Quina del Desgraciat"). **No prizes for now** (D311: the presenters read them; how to show them is a later task); its sponsors pending U240. The drum's band is the starry night: the drum appears with the round's covers as the Shuffle ends (D344; a drum at rest there instead is U292) |
| The Shuffle | Every cover in a grid, shaken, flying into the drum |
| In play | A big edge-to-edge drum of pending songs; the current song big after each landing; only the last 3 songs in a row under the drum; the round's name; the Heat. From a Spin's start the current song becomes the newest of the last 3 (its title and cover fly there) and no title shows until the landing; the Spin starts from the covers on screen; some Spins nearly land on the song next to it, then correct at the landing (D392), more often the hotter the round: 10 % early, 20 % mid, 35 % late, 50 % in the final Phase (D418). The last 3's titles fit from 36 px down to 32, then two balanced lines, the artists from 26 px down to 23, never «…»; the oldest of the 3 slides off to the right, whole, as the row moves (D419) |
| Hold ("Parlem") | No visible change |
| Pause | "Tornem de seguida" |
| Claim and Check | When a Check comes in from play, the round leaves as it comes back, backwards: the drum slides up out of its band, the last-3 row down off the screen, the rest fades (D420; pending U277). "CARTRÓ #123" and one label for the card's type and side, "Normal 1–5", "Normal 6–10", "Desgraciat" or "Especial" (D163, D193, D266), first (a wrong type fails here); the card's grid; each song ✓ or ✗ in turn, at the presenters' pace (a press marks the song before it at once, so quick presses never leave the card more than one song behind, D396); the result. A Check under review stays on the Check screen with "Revisió manual", no pass or fail (D118, D119, D123) |
| A failed Check | A huge red ✗ with red light beams, and no text. The Desgraciat has no public Check: its finale on stage replaces it (D166) |
| Celebration | "LÍNIA!" or "QUINA!" huge (the Desgraciat's end is a Quina's, its plate naming the round, D331), in the middle with the rays' source moving with the title (D330) and confetti, on the plain night sky: no drum behind it and no ninos, coming in under its flash with nothing cross-fading behind (D394); in the Desgraciat's finale the round leaves backwards as it starts (D420). The garland's party colours never burn: no flames (D421). **No prize for now** (D311). A Line's Celebration shows no prize panel for now, on the projector or the phones (D242). The Line's and the Quina's Celebrations show only the stickers of the sponsors whose gifts make up that prize, spread over the free space round the title and never packed together (D394), on the projector (the phones have no Celebration screen, D315), with no prize text and no «Gentilesa de» label (D285, D287, D312). The Quina's fireworks are shells going off behind «QUINA!», animated (D285). When it ends, the next screen comes in from its edges: after a Line the drum slides down and the last-3 row up; after a Quina the Break's timeline drops in and its wall rises; at the night's end the title drops in and the credits rise (D394) |
| Interval (the Break) | The coming round's name alone (no «Següent», no total: D305, D308); a horizontal timeline of the night like a progress bar, a dot per round with its Quina number inside and the Break as its own dot, the progress between the dots (on the Break's dot during a Break); a big countdown ring in whole minutes (440 px of the 1080 px box, D421), its last minute «1», never «<1», and «ARA», breathing, once its time is up (D398; the look pending U265), and beside it the coming round's card price just as big; the sponsors as stickers (D309); ninos, not the sardanes one. No «Tornem d'aquí…» (D308) |
| After the Game | Thanks and sponsor credits, the sponsors as stickers (D309) |

- **Card prices:** only the coming round's card price, on that round's Interval screen. The before-the-Game screen counts as round 1's Interval. Before the Quina Especial it's the special card's price. The prices themselves are in [songs-and-cards.md › Prices](songs-and-cards.md#prices). The Interval shows the coming round's card in its colour with its price ("Cartró: 10,50 €"), and nothing until a price is set.
- **The Desgraciat's Celebration** is a Quina's, «QUINA!», with its plate «Quina del Desgraciat» (D331).
- **The night sky** behind the scenes (and on the phones) is stars scattered at random, seeded so every screen draws the same sky, with no visible grid (D421).
- **It never shows:**
  - the next song, the Queue, the possible winners or the standing cards;
  - a winning card number or a winner's name;
  - a prize before its round's intro, or any prize in the Interval;
  - a QR or URL during play or the Interval;
  - fairness code, how-to-play text or a resume code.
- How many cards still stand in the Desgraciat: the console shows it, the projector doesn't, since the count includes unsold cards (D72).

## Console

_From event.md › The presenters (What they can do, What they see privately, Their equipment); the decisions doc › Changes._

**Who uses it:** the two presenters, on one shared tablet in landscape. The tech opens the same page in portrait on their phone, or on the laptop, to help. Every open console stays in sync, live (D234). While one console holds a two-level button (Parlem → Pausa, Aguanta → Suspens), the others show it locked until it's let go (D234); their Wii remote's press of that button is refused with a short "no" rumble. It has a light theme, simpler and with icons, and keeps its dark theme as the alternative (D2). The layout must be very well thought out: "Següent", Hold and the claim stay in the same places in landscape and portrait (R2-Q21): one cluster in the same order, the right column in landscape and fixed at the bottom in portrait. To be checked against R2-Q21 at the theme pass.

- **Always visible:** the round, with its played songs under its name («12 cançons», D397), the Phase and the real Heat, these only while a round is in play (D426: between rounds, from the Break to the next round's Shuffle, only the coming round's name, larger, with no Heat, no count and no Drift: D413, D437), the clock, the expected end of the round, the Drift and the connections (cloud or hotspot, phones' feed, Wii remote). Núvol is the laptop's cloud link online; Mòbils counts the phones on the feed, read from the cloud every 30 s («—» until known, and always on a console reached through the cloud). Every clock time on every screen is the night's place's (Europe/Madrid), whatever the device's time zone. The links panel is as wide as its chips and the menu, with room for a three-digit phones count, so it never resizes (D416; the tablet upright pending U270).
- **"Ara sona"** is the playing song, with a ring that counts down to the next auto-advance and shows the state (manual, "Parlem", "Aguanta"…). While a song plays in a round and no Spin runs, «+7 s» at the ring's bottom-right is the length of the Spin a press then plays (D400); when the Spin starts it flies into the ring's centre and becomes the countdown to the landing. No «Girant…» chip and no «Últim gir» line (D390). For the break and Pausa sets it shows the playing track with its cover (D395). It names what the room hears, once it is heard and at its real level (D439): in a Check, the Hold music that plays with it (the victory track on the last card's plaque, a fail song with its own fanfare from its cue, or the music from before a late Claim's Check), with its cover, else by its kind («Música de celebració», «Música d'error»), «baixa» only while the Check holds it far down, never in Pausa (D444); in the round's Hold, the fail song by its title, «Música d'error» only until it is heard; a Celebration's music that plays on with no Celebration and no song (after a cancelled Spin or Back, a Line's «Següent» until its Spin starts) by its track with its cover, «Música de celebració» until it is heard, or the Winning song by its title (D444). Between rounds the title and the artist are one line each, the throw song's cover shows while «Llançament» or «Tempesta» plays, and «Salta la cançó» sits at the right of «Descans | Pausa», busy until the next track takes over, the cover crossfading (D411).
- **"Següent"** is the next song, private, so the presenters can name it on the hit; its countdown is in «Ara sona»'s ring (D390).
- **No «Ara sona» or «Següent» label** on the song panels (D390); the compact «Ara sona» line over the pads and the Check keeps its label (pending U255).
- **The buttons:** every action in [show-and-music.md › The presenters' actions](show-and-music.md#the-presenters-actions). "Enrere" takes a quarter to a third of the bottom row, and "Comprovar cartró" the rest. Each control a Wii button triggers shows a small badge with that button. «Barreja» (while a round is introduced) and «Passa al descans» (in a Bingo's or the last card standing's Celebration) are the right column's big button, in «Següent»'s place, and the default action (D390). The big buttons carry only their A badge, never the orange ring: the ring marks the control A presses among several, such as «Acaba la pausa» or «Comprovar #57» (D410). Every button's words balance their lines (D410). A Hold shows its time in its own button's corner («0:14»), with no «En espera» panel (D409).
- **Tabs:**
  - Their order (D187): "Estat", "Cerca", "Futur", "Premis", "Efectes";
  - **"Cerca", the lookup (D162, D170, D187):** one tab, its «Cançons / Cartró» switch in the panel at the search box's right (D414); a private quick check at any time in a round: a fuzzy song search (title or artist, typos accepted, matches highlighted), and a card check whose "show future" also tells whether the card can still win;
  - **"Estat", the game's state (D170, D173):** always visible. On the left, a column chart of how many cards miss each number of songs, 0–4 for the Line and 0–12 for the Quina, each count above its bar (D414); on the right, the round's song history, scrolling;
  - "Futur" (D170): hidden until someone taps "Mirar el futur"; its switch is the track alone, a confirmed Line a ✓, and the distances bare numbers (D414). The possible winners and the songs to the first possible Line and Quina on the left; the upcoming songs on the right, each with how far ahead it is and how many more songs until any card can win;
  - "Premis": the round's prize lines and sponsors, ready to read out, «Revelar premis» and the special round's rules; no claim rules (D414);
  - "Efectes": the sound pad, as icons;
  - in the Desgraciat, "Dempeus" comes first: the count of standing cards, each standing card's number from 60 down, and "Comprovar #57" as the default action when one card stands. The claim slot's «Final a l'escenari» has two sizes: it grows in one step at 10 or fewer standing, when it becomes the recommended action, its icon at its usual size (D417). Once "Començar final" starts the finale, the finalists' view lives in this tab (D187): the ninos, with "Al revés"; "+ Finalista"; and "Editar", whose label stays while on, with "+ Afegir" in the panel's header and an × only on standing finalists (D183). The remote's A stays "Següent", so the finale opens from the tablet only. "Enrere" grows at most from 84 to 100 px (D184);
  - the tab bar keeps the chosen tab's height, so the panel never moves (D414). In the Break only Efectes can be chosen, the bar collapsed to icons (D411; U275); at a round's intro there are no tabs (D412).
- **During a Check (D107–D110, D117):** the card as its 3×4 grid, already marked privately, with any warnings ("not registered as sold"); the next song's title large, to read out; the play screen's places kept (D363, D368): «Enrere» and «Revisió manual» on the short row ("Revisió manual" sends the Check to review with no pass or fail, the claim shows "En revisió"; tablet only, the remote's − / + held is Pausa here too), Parlem in Parlem's place (in a Check it only ducks the revealed song, held is Pausa), «+ Candidat» in Aguanta's place, and the big button in Següent's: «Destapa», a two-level button (a tap reveals the next song, as the remote's A does; held 800 ms, «Seguides» latches on: «Destapant», its dots animated (D390), with panning stripes, the strip «SEGUIDES»; a tap or A stops it), then the presenters' cue for the fanfare, a plain button; in Pausa the Check shows Parlem locked on, with no pause panel; on the phone console the three rows stay pinned at the bottom (built 23a06e9e, bbdeac74; the Check's own Parlem waits for D368's engine part); then the review's four choices: continue, win by hand, lose by hand, discard (D121), with a warning when a choice goes against the card; "+ Candidat" (D179). The list of claimed cards only shows when there are 2 or more, and covers only the claims of the Check's own kind and round (D415). There's no "Confirmar". The board's marks keep up with quick presses, as the projector's do (D396).
  - Then a Celebration music override, the winner's name and notes, saved as they're typed (D391). No slip number: the card's number identifies the winner (D388).
- **During the Interval (D411):** «Ara sona» on top (above); a short time panel: −5 −1 [«Acaba a les», the device's own time field in the design system's look] +1 +5, with a small ring of the minutes left at its right, counted as the projector's («1» in the last minute, then «Ara»; D398); the next round's prizes alone, with no heading. Its cluster: Parlem, which ducks the Break's music (D399), and «Llançament» side by side and short, the Efectes pads, then «Introducció» with «següent quina» under it as the big button. The throw buttons show no player. In the Descans the presenters pick its music: the break set or the Pausa set (D228).
- **At a round's intro (D412):** the prizes alone and larger, with no heading and no tabs. The cluster: Enrere, held, only at an intro that came out of a Break (it goes back to that Break as it was); a held Pausa where «Comprovar» was («Acaba la pausa» there while it's on); the Efectes pads; «Barreja» as the big button (D390). No Parlem, Aguanta or Comprovar. From «Barreja» to the first song (the Shuffle) the console is the play screen.
- **Text fields save as they're typed (D391):** 700 ms after the last key, at once on leaving the field or on Enter, with «Desant…», «Desat» or «Sense connexió: es desarà quan torni» where «Desa» was (the winner form, the device label), and a field never loses what's typed when the state changes. Kept on a press, because they act at once or can't be undone: «Afegeix» (the cards in play), «Comprovar», «Començar final», plan B's resume, «Proves», «Acabar la nit».
- **In-game admin (D234):** what the night needs from Admin is also on the console, starting with adding sold cards to the cards in play (the rest pending U202).
- **The sound test (D229):** a mode for setting up the PA on the day, before the night starts. It plays each kind of sound in turn at its slider's level, so every volume can be adjusted. A step whose automatic sound is off still plays in the test and says «apagat a Sons automàtics»; «Victòria» and «Fallada» include their fanfares.
- **Automatic sounds, one by one (D237):** a section to switch each automatic sound (the drum's click and the others) on or off.
- **At the doors (D195, D304):** the big slot is «Començar la nit»: only a tap on a console starts the night, the remote's A does nothing before it, and the menu item goes. «Llançament», when available, is a slimmer button over Parlem and Aguanta. «Enrere» and «Comprovar» aren't shown, since they can't act there, and neither are they on the end screen (D199). The end screen has «Tempesta» and no «Llançament» (D194). The Break's cluster is D411's (above).
- **The layout (D196):** the playback ("Ara sona") is always at the top of the left column, on every console screen. The right column holds only action buttons. Where a pad or tab covers the left column (the claim pad, the finalists' pad, Cerca), and on the Check screens, a compact "Ara sona" line stays at its top (D199).
- **The menu:** start and end the night, the Schedule, Panic, the resume code, and "Comandament", a drawing of the Wii remote's buttons that opens by itself when a remote connects.
- **On the laptop:** the tech must be able to drive the whole show from the laptop alone: the console on the laptop's own screen, the show page on the projector as a separate display (never mirrored, since the console shows the next song), and a USB presenter clicker (→ or PageDown) running the console's default action. Set up as in the night runbook's "Without the tablet".
- **It never reaches** the projector or phones: the next song, Futur, the song lookup, the standing cards (except the Desgraciat's finalists on stage, D161) and the resume code stay on the console.
- **The claim pad** closes with "Torna a la quina", its larger button (D164), its words the size of the top row's (D415). Its rows (D363, D368, D391): «Torna a la quina» at full width / Parlem alone at full width (its hold Pausa; opening the pad doesn't turn it on) / «Comprovar». The keypad is a phone's, ⌫ 0 ↵ on its last row: ↵, under the 9, makes the typed number a candidate (the laptop's Enter stays «Comprovar», pending U256). Like the player's, it disables the digits that can't lead to a printed card's number, as the finalists' pad and Cerca's card keypad do (D415). Its heading says what's claimed («Han cantat línia», «Han cantat quina», «Últim cartró dempeus») and never asks. While it's open the round is held in Aguanta, so no song lands (D391). No «Algú més?» panel: the reminder to ask it is on the cheat sheet and in the runbook. On the phone console the controls stay pinned at the bottom.
- **The finalists' pad** (the Desgraciat's «Final a l'escenari», D434): while it's open the round is held in Aguanta, as on the claim pad, from its opening until «Torna a la quina», Escape or the finalists are sent. Between its number field and its keys, «Dempeus · N» and the cards still standing in number order (from 60 down; above 60, «Quan en quedin 60 o menys, hi veuràs els números.»): a tap types the card's number and ↵ checks and adds it; a finalist is a gold tile with a ✓ in its own place, never tapped again. «Torna a la quina» is 30 px in every layout, the compact one included (D434).
- **Interface sounds (D208):** on by default, with a switch in the settings. The sound check confirms the presenters' microphones don't pick them up. The show laptop stays silent.
- Both iPad and Android tablets must work (pending U19, the check on real devices).

## Player app

_From event.md › Players' phones; the decisions doc › Changes._

**Who uses it:** players who want to, on their own phones. The game works fully with paper and corn; phones are a companion.

- **On a desktop or a tablet** it looks decent: the phone layout with a maximum width, so the screen doesn't stretch. It isn't a separate responsive design (D212).
- **It's an installable web app (PWA, D221).** The service worker always goes to the network first and updates itself aggressively, so nobody keeps an old version (D222). Its icons are the ninos' disco ball as a ball of covers on gold, the Mac app's art (D386, which replaced D223's afro nino): the app icon, a maskable icon whose ball sits at Material's 52 dp circle keyline on Android's home screen (D422; the size pending U272), and a monochrome badge for Android's status bar.
  - **Install:** an install button on the home only when the browser can install the app and it isn't installed; where it goes is pending U230 (U193's place went with D290). Ajustos also offers the install, or says it's already installed. On iPhones there's no install button on the home, only in Ajustos, with a drawer explaining how to add it to the home screen, unless iOS offers a one-tap install (research, 27 Nov).
  - **The QR opens the right flow for each platform directly,** grandma-proof (D224; research, 27 Nov).
- **A reload never flashes the welcome (D225):** the tab keeps its last public state for up to 5 minutes and reopens on it. With none, it shows an empty sky for 3 s. The first paint has no fades. If the feed still hasn't come by then, the phone says «Sense connexió» and shows its cards from the static card data (side 1, the covers), with nothing in the drum's place, no marks and no round, greyed under the strip, while it keeps retrying (the user, 30 Nov, amending D225's 20 s for a phone with no state: D427).
- **A card without a name** shows only its number, never a made-up name. A card that doesn't play this round shows its header alone, three to a row, with nothing at its end (D289).
- **It feels like an app (D220):** no tap highlight, no pull-to-refresh (on every app, so the console can't reload from a stray swipe mid-show), no text selection outside text fields, and full-screen layers sized to the large viewport so no strip shows while the URL bar hides.
- **The home (D220):** Historial and Cartrons switch by a tap or a horizontal swipe, one axis at a time, with the coloured indicator following the finger, each tab keeping its scroll, and always animated. Scrolling down collapses the drum into its compact look, stuck to the top on both tabs. Historial's rows shrink and fade slightly at the bottom edge, behind the corner buttons. While idle, the drum can be tugged sideways: very stiff, springing back on release, and never while it spins.
- **Drawers (D220):** one can be dragged closed from any point once its content is scrolled to the top. The QR scanner opens as its own stacked drawer. Editing a card is titled «Editar», with the number as the usual field and its QR button, and a green «Desar».

- **Getting in:** players scan the QR on their card, straight in the browser. There's nothing to install and no account.
  - They add more cards by scanning, or by typing the number on the big add-card pad, opened from the "+ Cartró" button (D188), which shows only with 1 to max−1 cards. With no cards, the home's empty state is the heading «Afegir cartrons» and two floating buttons: «Escanejar el QR» (the pad with the camera over it) and «Escriure el número» (the pad) (D290). It shows on Cartrons whenever there are no cards, and on Historial only while there's no song to list; cards that all sit out the round don't count as empty. Leaving the pad with a number typed asks first, and each of that question's buttons says what happens ("Descarta els canvis", "Segueix editant").
  - **"Add another?" (D241, replacing D200's banner):** after «Desar», the drawer shows the new card's mark with a ✓, «Cartró #N afegit!», the phone's cards, and «Vols afegir un altre cartró?» with «+ Un altre» (a fresh form) and «Fet» (closes, and rings the new card on the home). Most people play several cards and follow their relatives', and many don't know a phone can hold more than one.
  - The pad's QR button scans the card inside the app, in the drawer, keeping the name and icon already picked (D141).
  - The pad has one save button: full width, square corners, with a tick icon, and always visible on a small screen (D188); no "Desar i afegir-ne un altre" (D95). **Not built yet:** the board's name field, QR button and smart keypad. The icon picker mixes B and C: B's labels and its faded background for a taken icon; C's circular shape, frame and border (D131).
  - They can name each card ("Àvia"). Each card gets its own icon and colour, always corn first, then nine more (among them a heart, grapes, a top hat and the Tió). Removing a card asks first.
  - Cards are kept on the phone for the whole edition. Last year's links show "Aquest cartró és de l'any passat".
- **Layout (D73):** one home screen, two corner buttons and stacked drawers. The tabs are gone, with no fallback layout kept in the code (built in 71caa9c).
  - the home screen: the drum on top, then the current round's songs ("Historial", including the one playing now) and the player's cards as grids;
  - the Premis corner button opens the current round's bundle and sponsors, with future rounds locked. The drawer (D244): the round selector from board P1 and the content from P2; a locked round shows «Premis sorpresa» with its sponsors under it; bigger sponsor cards; it scrolls;
  - the sponsors show as their stickers (D309, D343): «Col·laboren aquesta nit» is a centred wrapping flow of the prepared stickers at one phone zoom (×0.145, a round sticker about 66 px; a very long one capped at 176 px wide), a revealed round's prize rows show each prize's sponsor sticker beside it at the same zoom (capped at 112 px), a sponsor without a file shows its name plate, and a tap opens a sticker larger in a dialog (D216). The zoom works in the prepared files' units, so the upload's common factor (0.6 for 2026) never shows (built 28165cbd);
  - the Horari corner button opens the schedule, with real times for what has happened and "~" predictions for what's next: "Venda de cartrons" first (D152), then the rounds with the night's one "Descans" among them, then "Fi" (D150, D192; a "Comencem" row and "+ llançament", pending U168). Breaks are "Descans" on every screen (D149);
  - more drawers: adding a card, the menu (the player's cards, sounds, last year's card, "Esborrar dades") and last year's card.
  - The corner buttons use style B, with matching icons, and the drawers use hierarchy J2; the menu drawer is titled with a settings word, not "Menu" (D87). The prizes drawer (D244, answering U30): the round selector ‹ round › at its top, each round's bundles under it, and a locked round's «Premis sorpresa» with the night's sponsors as stickers (D343).
  - **Being built to match the boards (D132)**; the prizes drawer to `Mobil-Premis-D244`.
- **Ordering (D401, D406, D440; being built, the corners live since version 6e33cdef, D448):** players order from the bar through comandes, Barrakudes's ordering app, and these screens call its API. What they hold and the API are in comandes's spec (`docs/spec/screens.md` › Quina player app, `docs/spec/api.md`, in github.com/barrakudesbegur/comandes).
  - **The corner buttons (D440, D448):** «Info» on the left, one drawer with «Premis | Horari» (D244's prizes and the schedule; a round tapped in Horari turns to its prizes), which replaces the Premis and Horari corners; «Barra» on the right, the orders button, drawn only while the current Game has a comandes link saved.
  - **The screens:** the menu, the cart and checkout, and the player's orders, with comandes's customer-app rules.
  - **Paying:** Stripe's Express Checkout Element (Apple Pay, Google Pay) and a card form on the same page, with no redirect.
  - **No account:** a per-event customer token on the phone, in localStorage plus a cookie copy.
  - **The table:** a table's QR (`/26/t/<tableId>`, for example `/26/t/k7m2q`, D406) saves comandes's table id with the player's data. The phone shows that table's label from comandes's table list (`GET /events/{id}/tables`), and the player changes the table in Ajustos by picking from that list. An order preselects it and sends the id (`handover: { kind: "delivery", tableId }`, or a free-text `place`). Ids are kept when comandes copies a venue map, so the same QRs work at the «Assaig» rehearsal and later events.
  - **Push for orders** comes from quina's cloud (U194's setup, still open).
  - Boards for the user first; no code until the user says to build it.
- **The card's side (D102):** a normal card has two sides with the same number. Pending U50, the phone shows the side of the current or coming round by itself.
- **Before the Game:** the night's rounds and the card types, round 1's prizes, and adding cards. No how-to-play text. The card types' preview: **Not built yet** (the phone shows the rounds and prizes).
- **Collapsed cards (D286, D289):** with 2 or more cards that play the round, each shows as a tile with its map (one card: the full card; the Desgraciat round keeps full cards). The playing song's cell gets the full card's running dashes on every tile that holds it, in step. A Line or a full card shows a big «LÍNIA!» or «QUINA!» card in the map's space until the winning song passes or the claim is validated, whichever comes first; «LÍNIA!» only while the round has no validated Line (one Line per round). The presenters can turn this off in the console's settings (on by default). The song marks swing on the beat like a nodding head. A one-time scribble shows that a tile opens, until one is tapped.
- **Marking:** every landed song is marked on the cards, the latest included. The song that's playing has the design system's running ring, its cover undimmed. No near-win marking on the card (D237); the near-win chime and the 30-40-30 ms buzz play (D278). No banner.
- **The drum matches the projector's** (D237): the same covers in the same order, the same spin and blur, and the same landing (3a0d00bf). How it lands before the song is public is U206.
- **The Desgraciat:** each card shows "Dempeus" or "Assegut", and a card sits down at the landing that sinks it.
- **Only the current round** shows in "Historial", and only the cards of the round's type count in it (only special cards in the Quina Especial).
- **No Celebration screen on the phones** (D315). The Check's ribbon carries it: «Comprovant #332» while the card is checked; a failed Check turns it red, «Línia incorrecta!» or «Quina incorrecta!» with the card number on the right, until the next Spin starts; a correct Line turns it green, «Línia correcta!», until the next Spin starts; a correct Quina, green, «Quina correcta!», until the screen changes to the Break or whatever comes next. Every phone gets the same ribbon, the winner's too; the Desgraciat's end reads «Tenim desgraciat!», green, with the card number, until the screen changes (D316).
- **Behaviour:** interface sounds only, on by default (Admin sets the default for everyone, and a player's own choice wins). One «Sons» switch covers the touch sounds and the game sounds. Touch sounds are recorded clicks, wobbly and bouncy, and a tap on something that can't be used gives a dull thud with a small "no" motion (D206–D208); the screen stays awake while a game is live (from the round's start to the end, the Interval included; never before or after the night, never in the background); vibration is only a bonus, because iPhones have none; it reconnects by itself, and offline it keeps its normal screens, visibly marked as offline.
- **It never shows:** "you won" or any win announcement; the next song or the Queue, before a landing (its drum shows only songs still to come, blurred while it turns, in an order unrelated to the Queue; the agreed boards, canvas v61 onwards); earlier rounds' songs; a prize before its round's intro; other players' cards or the standing count.
- **When the landed song is on your card (D74):** a flash turns the background from dark blue to gold, stage spotlights loop on the gold with option A's particles (a shooting-star streak, rising corn and hearts), and no lightning-bolt drawing. Two in a row play it again. It fades out smoothly when the drum starts spinning, and never plays in the Desgraciat (the card falls instead). Its flashes and particles play on top of everything, open drawers included (D90).
- **A Celebration closes the open drawers** (Premis, Horari, Ajustos), but not the add-card pad while a number is being typed (D90).
- **A fallen card** in the Desgraciat shows the sitting nino (D72).
- **The cards** keep the printed 3×4 grid in the current design's style (D77). No card-stacking scroll (D75).

## The grandmother test

_From event.md › The audience, Players' phones._

Many people distrust computers and barely use their phones. The player app must pass this test:
- large, clear and simple, in plain Catalan;
- big tap targets, high contrast, large text, usable with one thumb;
- anything at most 2 taps away;
- sounds that can be muted;
- the screen stays on;
- it reconnects by itself.

## Admin

_From event.md › Prizes and sponsors, The cards; the decisions doc › Admin._

**Who uses it:** the organizers, behind their Google login. A simpler design is fine. It has no interface sounds (D208).

- **Setup** (pending U18, the night's plan):
  - the edition's name and the cards in play, as ranges;
  - the rounds in order, each with its kind (regular, Desgraciat, Especial) and card type. Only one Desgraciat a night, with a single bundle;
  - prize bundles, sponsors (money donors too) and their logos, picked from the private logo library (pending U16);
  - bulk JSON import and export, so an AI agent can load the organizers' spreadsheet. Its private columns are never read;
  - the Schedule, with the throw breaks (after any round but the last, 5 minutes by default; the planned end counts them).
- **On the night:** live edits to upcoming rounds (played rounds stay fixed), the Plan B resume, the winners list, and which card numbers have been opened on phones (anonymous).
- **Player app:** the default for sounds, and a message banner to every phone.
- **Tools:** the hook audition page, a full JSON export, and the Shuffle seeds.
- The card types show read-only: they come from the card generation, with their prices and price rules (`card-types.json`).

## Cheat sheet

_From event.md › Prizes and sponsors (the presenters' cheat sheet); the decisions doc › Console._

**Who uses it:** the presenters, printed and on the tablet (the console's "Premis" tab).

- It lists every prize with its sponsor, round by round, three rounds to an A4 page and never splitting a round. A last section, "Altres patrocinadors: agraïu-los també", lists the sponsors that no prize names, such as money donors.
- The claim rules (printed only: the console's Premis tab dropped them, D414; pending U271) and the special rounds' rules.
- The presenters' checklist for the night's running order ([show-and-music.md › The night's running order](show-and-music.md#the-nights-running-order)).
- The Wii mapping and the laptop's keys, for Plan B.

## Wii remote

_From event.md › The presenters (Their equipment); the decisions doc › Changes (R2-Q38)._

**Who uses it:** the presenters. It's the intended experience: it's fun, they joke about it, and shaking it to start a Suspense is a show moment of its own.

- It pairs with the show laptop (desktop Chrome only). Its buttons are in [show-and-music.md › The presenters' actions](show-and-music.md#the-presenters-actions).
- Every action rumbles. A deliberate shake pattern starts a Suspense, so dancing doesn't.
- **The two-level lock covers the remote too (D234):** while another console holds Parlem → Pausa or Aguanta → Suspens, the remote's press of that button (− or +, B, and A while a refused B is down) sends nothing and rumbles "no": three quick buzzes, 220 ms in all (4e9dfa9d). The other two-level button works as usual. The engine enforces it (f8492f38): the first hold wins, and the other console's Parlem, Pausa, Aguanta or Suspens is refused with no toast. On the remote it's the same "no" rumble, and the rest of that press is dropped. Through the cloud, each console is its own sender (ed631847) once Backend deploys.
- Its plan B is the tablet: the console can do everything the remote does. Its range is in [operations.md › Fallbacks](operations.md#fallbacks).
- The console counts the remote's drops over the last 10 minutes and shows them in the "Comandament" dialog. From 2 drops it warns: come closer to the laptop, or keep the tablet at hand.
- It still has to be tried on real hardware (pending U19).

## Every sponsor appears

_From event.md › Prizes and sponsors (Mention everyone)._

- Every sponsor in the plan appears somewhere on the projector during the night: before the start, in a round's intro, in the Interval's thanks or in the closing credits. Money donors are thanked too, without a prize. Before the start and in the Break, every sponsor shows as a sticker (D309): in the Break a two-row wall like bricks, each row panning edge to edge in a seamless loop with no fade at the screen's edges (D393), shuffled every round (D342, D359); before the start a sticker wall too. The closing credits roll the whole list as stickers.
