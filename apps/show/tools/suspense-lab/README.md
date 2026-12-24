# The Suspense lab: a mashup

A prototype of the Suspense to listen to, with no change to the show. The playing song keeps its groove, a song still to land sings its famous line on it, the playing song answers, the two of them trade the same lines shorter and shorter, and after a beat of silence the next one lands. Held on, another guest takes over. **Every note comes from the songs.** The only added sounds are a swell, a cymbal and the hit of the landing.

## The rules

What people who make live mashups and stem mixes do, and what the first version of this idea ("Tension") got wrong.

| # | Rule | From | Tension |
|---|---|---|---|
| 1 | **One low end, one groove.** Two kicks or two basslines at once are the classic mistake: one song owns them, start to finish. | [VirtualDJ](https://virtualdj.com/articles/how-to-create-live-mashups-that-hit-hard), [MusicRadar](https://www.musicradar.com/tuition/tech/22-mash-up-tips-33726) (21) | Broke it. It threw the song's drums and bass away, put synthesized ones in, and changed them at bars 2, 4 and 8. Nothing carried the room. |
| 2 | **One main thing from each song**, not everything from all of them. When a voice leads, what's behind it gets simpler. | [VirtualDJ](https://virtualdj.com/articles/how-to-create-live-mashups-that-hit-hard) | Kept |
| 3 | **Come in on the phrase, with a whole line.** Crowds forgive a bit of dissonance, "they will not forgive a mashup that drops a vocal in at the wrong bar". | [VirtualDJ](https://virtualdj.com/articles/how-to-create-live-mashups-that-hit-hard) | Broke it. Every call was a bar or half a bar from the start, cut mid-word, its pickup gone. |
| 4 | **Same key or its relative** for a long overlay. A key next door only for a short hook. A voice moves one or two semitones at most. | [The DJ Mixtape](https://thedjmixtape.com/harmonic-mixing-for-beginners/), [MusicRadar](https://www.musicradar.com/tuition/tech/22-mash-up-tips-33726) (8) | Broke it. It never looked at the keys. |
| 5 | **Stretch within about a tenth, with the pitch kept.** Further apart, run one song at half or double time. | [junh1024](https://github.com/junh1024/junh1024-Documents/blob/master/Music/How%20to%20make%20good%20mashups%20V2.md), [MusicRadar](https://www.musicradar.com/tuition/tech/22-mash-up-tips-33726) (22) | Broke it. It sped songs up like a record, pitch and all, and left the far ones at their own tempo. |
| 6 | **The voice has to fit the chords under it**, not only the key: same section on same section. | [MusicRadar](https://www.musicradar.com/tuition/tech/22-mash-up-tips-33726) (15), [junh1024](https://github.com/junh1024/junh1024-Documents/blob/master/Music/How%20to%20make%20good%20mashups%20V2.md) | Broke it |
| 7 | **Choosing the songs is most of the work.** DJ Earworm keeps his by tempo, key and chords, and tries them out by brute force. | [Trans](https://www.sibetrans.com/trans/article/13/bastards-and-booties-production-copyright-and-the-mashup-community) | Broke it. Any two pending songs. |
| 8 | **Don't show it all at once.** Let a line be heard before it's layered or cut, and drop a small piece of what comes in full later. | [VirtualDJ](https://virtualdj.com/articles/how-to-create-live-mashups-that-hit-hard), [Ethan Hein on DJ Earworm's book](https://ethanhein.substack.com/p/dj-earworm-on-the-art-of-the-mashup) | Half. The pieces were never heard whole first. |
| 9 | **Carve room.** Lows out of the voices, a lighter riff under them, the same room and the same small dip on the beat for everyone. | [MusicRadar](https://www.musicradar.com/tuition/tech/22-mash-up-tips-33726) (13, 16, 21) | Half |
| 10 | **Change tempo gradually over a phrase** (16 bars in their examples, 8 here) while something steady plays. | [Crossfader](https://wearecrossfader.co.uk/blog/12-high-energy-dj-transitions/) (11, 12) | Didn't try |
| 11 | **Build by tightening**: the same piece at four bars, two, one, a half. | [Crossfader](https://wearecrossfader.co.uk/blog/12-high-energy-dj-transitions/) (3, 9) | Started too late, and with pieces nobody had heard long |

**Why it struggled:** with the song's own drums and bass gone there was nothing steady to stand on, and each guest arrived in another key and often another tempo, cut in the middle of a word. It kept stopping and starting over.

## How it's put together

- `parts.py`: each song's line, riff and groove around its hook, with their notes, tempo and tuning.
- `mashup.ts`: who joins (rules 4 to 7), and who sings when (rules 2, 3, 8, 11). Pure.
- `known.json`: the songs everybody in the village knows, picked by hand. They go first when they fit.
- `fit.ts`: a piece put on the groove's tempo and key with the show's Rubber Band.
- `play.ts`: the mix. All of it can be ready when the song lands: the release only chooses where it ends.
- `lab.ts` renders, `hear.ts` marks by ear, `page.ts` writes the MP3s and `clips.json`.

## What listening taught

- **Two hooks answering each other beat a parade.** Three or four singers in turn were heard as "changing stations". The best moment so far is a joke anyone gets: «Mamma Mia» answered by «Ave María».
- **A line needs its first syllable and its last.** Turns last what the sentence lasts (the sung lines in the stems' files), with their way in before the bar.
- **Only the groove goes under a guest.** What's left of a song without its singer still has a ghost of the singer in it.
- **Each singer bringing their own bass and chords** over the same drums was heard as switching tracks: one groove for all of them won on both songs compared.
