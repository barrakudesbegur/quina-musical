# Audio files

Moved here from last year's `client/public/audios/` (still in `legacy/2025/`, without the untracked files).

The repo is public, so copyrighted audio stays out of git. Only `fx/` is tracked. Every other folder is gitignored (see `data/.gitignore`) and has to be downloaded again on a new machine from the sources below.

| Folder | Purpose (see `GLOSSARY.md`) | Source |
|---|---|---|
| `song/<id>.mp3` | The bingo songs of the default repertoire. `<id>` is the `id` in `data/repertoires/default/songs.json` | Spotify playlist via spotDL (`tools/prep/playlist-fetcher/`) |
| `fx/` | Sound effects the presenters trigger (tracked in git) | Various |
| `hold/` | The fail songs, after a failed Check (D366). The consoles name each by its file's own title and artist tags (F77). Each one's settings, by hand, in `<name>.json` beside it (`tools/prep/hold.py` step 9): `{"repeat": true}` plays it whole, a Repeat (Q10: `windows-error-remix`, `directed-by-robert-b-weide`); `{"fanfare": false}`, its own fanfare instead of the app's (Q39: `mkwii-grand-prix-low-place`) | `windows-error-remix.mp3`: «DJ Titon - Windows» (uploader Finchiik), <https://www.youtube.com/watch?v=dkVcdZZfyek>, the user's pick of 3 Dec (Q10), its best audio (Opus, 48 kHz) to MP3 (LAME VBR 0, 48 kHz), tagged «Windows» by «DJ Titon» on 4 Dec · `directed-by-robert-b-weide.mp3`: «Directed by Robert B. Weide- theme meme» (uploader Piedra Que Habla), <https://www.youtube.com/watch?v=X-KwYX2u8e4>: the meme's music is Luciano Michelini's «Frolic» (Curb Your Enthusiasm's theme), tagged «Directed by Robert B. Weide» by «Luciano Michelini» on 4 Dec (the tags added with `ffmpeg -c copy`: the audio is the same) · `mkwii-grand-prix-low-place.mp3`: Mario Kart Wii OST, "Grand Prix - Low Place" |
| `hold-rejected/` | Fail songs the user replaced, kept (not played) | `windows-error-remix.mp3`: the earlier Windows Error Remix, three remixes in 7:09, <https://www.youtube.com/watch?v=dj9KbKKJVVo> (replaced on 3 Dec, Q10) |
| `celebration/` | Victory music for the celebration after a successful check (`mkwii-grand-prix-1st-place.json`: `{"fanfare": false}`, F77) | `mkwii-grand-prix-1st-place.mp3`: Mario Kart Wii OST, "Grand Prix - 1st Place" |
| `stingers/` | Short one-shot fanfares for game moments (final lap, check passed or failed, shuffle) | Mario Kart Wii OST: "Final Lap!", "Mission Clear! (Fanfare Only)", "Mission Failure... (Fanfare Only)", "Grand Prix - Low Place (Fanfare Only)" · `mkwii-item-box.mp3`: <https://www.youtube.com/watch?v=a4eJjmAxUGA> |
| `interval/<set>/` | The music sets (D129), one folder each, prepared by `tools/prep/interval.py`. Each folder's track metadata is in its `playlist.spotdl` | `breaks/`: the breaks between rounds, and after the Game for now (U97), Spotify `0fvoRGCC8zXqDyj5uLhJVg` via spotDL. `pausa/`: Pausa's lofi and silly-core, Spotify `0XTlZPUpt7xPoPxk4AUU3O` (D104, D129). The earlier Interval set `0SsuXelEzN8gsS7WufySOg` is kept in `interval-old-0SsuXelEzN8gsS7WufySOg/` |
| `intro/` | A round's intro track (D129), looped by `tools/prep/hold.py` | `parasail-minigame.mp3`: "5-12. Parasail Minigame" (The Legend of Zelda: Breath of the Wild), from the user (it was in `temp/`) |
| `throw/` | The throw song (D138), decoded by `tools/prep/hold.py` | `flying-free.mp3`: "Flying Free" (Pont Aeri, Marian Dacal), a copy of last year's `song/24.mp3` (Spotify `1cpIInDCM09St4ajfPvPPZ`). Its throw hook is `THROW.hookSec` in `apps/show/engine/src/config.ts` |

The Mario Kart Wii files come from <https://downloads.khinsider.com/game-soundtracks/album/mario-kart-wii>. khinsider has many video-game songs and effects in their original quality.

Hold, celebration and intro tracks loop from a point inside the track, not from its very start or end: game music plays the composer's loop (its intro once, then its body), which the analysis pipeline in `tools/prep/` (`hold.py`) finds. A track marked `{"repeat": true}` plays whole instead, a Repeat: the engine cuts it once its ending gets quiet and starts it again at its first sound, over a 0.15 s crossfade (`apps/show/engine/src/plan/repeat.ts`).
