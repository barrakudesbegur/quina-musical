"""The Interval playlist (tools/prep/interval.py): matching files to playlist.spotdl, playing a recording once, the
slugs, the edges; then the whole step on three synthetic tracks in a temp dir (one of them a duplicate).

Nothing here reads the real playlist: its audio is copyrighted and gitignored.
"""
from __future__ import annotations

import json
import subprocess

import numpy as np
import pytest
from conftest import needs_ffmpeg, run_script, synth_song

import hold
import interval as iv
from steps import cover_art

# The real playlist's shape: spotDL entries with `list_position`; #4 and #16 are one recording, #15 has no file.
PLAYLIST = [
    {"name": "Apartment Theme - Style Savvy Bitcrushed Old Speaker Lofi Mix", "artists": ["Nostalgiacore"],
     "artist": "Nostalgiacore", "duration": 186, "list_position": 1, "song_id": "a1", "list_name": "[Intermedi]"},
    {"name": "New Look - Wii U Mii Maker Lofi Mix", "artists": ["Secret Potion", "Nostalgiacore"],
     "artist": "Secret Potion", "duration": 162, "list_position": 4, "song_id": "n4"},
    {"name": "Island Broadcast (From \"Animal Crossing: New Horizons\") [Cover]", "artists": ["Masters of Sound"],
     "artist": "Masters of Sound", "duration": 89, "list_position": 15, "song_id": "i15"},
    {"name": "New Look (Wii U Mii Maker Lofi Mix)", "artists": ["Secret Potion"], "artist": "Secret Potion",
     "duration": 162, "list_position": 16, "song_id": "n16"},
    {"name": "Beedle's Shop (From \"The Legend Of Zelda: The Wind Waker\")", "artists": ["Good Knight Productions"],
     "artist": "Good Knight Productions", "duration": 208, "list_position": 14, "song_id": "b14"},
]
FILES = [
    "01 Apartment Theme - Style Savvy Bitcrushed Old Speaker Lofi Mix - Nostalgiacore.mp3",
    "04 New Look - Wii U Mii Maker Lofi Mix - Secret Potion.mp3",
    "14 Beedle's Shop (From 'The Legend Of Zelda- The Wind Waker') - Good Knight Productions.mp3",
    "16 New Look (Wii U Mii Maker Lofi Mix) - Secret Potion.mp3",
    "20 Extra Track - Somebody.mp3",
]


def test_file_names_are_parsed_the_spotdl_way():
    assert iv.parse_file_name(FILES[1]) == (4, "New Look - Wii U Mii Maker Lofi Mix", "Secret Potion")
    assert iv.parse_file_name("ditto - frad.flac") == (None, "ditto", "frad")
    assert iv.parse_file_name("07 untitled.mp3") == (7, "untitled", "")


def test_files_take_their_title_and_artist_from_the_playlist():
    playlist = iv.read_playlist(json.dumps(PLAYLIST))
    tracks, missing = iv.match_tracks(FILES, playlist)
    assert [t.position for t in tracks] == [1, 4, 14, 16, 20]
    beedle = tracks[2]
    assert beedle.title == "Beedle's Shop (From \"The Legend Of Zelda: The Wind Waker\")"  # not the file's sanitized one
    assert (beedle.artist, beedle.spotify_id, beedle.duration_sec) == ("Good Knight Productions", "b14", 208.0)
    assert tracks[1].artists == ["Secret Potion", "Nostalgiacore"]
    extra = tracks[4]
    assert (extra.title, extra.artist, extra.spotify_id) == ("Extra Track", "Somebody", None)  # no entry: its name
    assert missing == [{"position": 15, "title": PLAYLIST[2]["name"], "artist": "Masters of Sound"}]
    assert iv.read_playlist(json.dumps({"songs": PLAYLIST[:1]})) == {1: PLAYLIST[0]}
    assert iv.read_playlist("[1, {\"name\": \"no position\"}]") == {}


def test_a_recording_plays_once():
    tracks, _ = iv.match_tracks(FILES, iv.read_playlist(json.dumps(PLAYLIST)))
    kept, dropped = iv.dedupe(tracks)
    assert [t.position for t in kept] == [1, 4, 14, 20]
    assert [(t.position, t.duplicate_of, t.duplicate_reason) for t in dropped] == [(16, 4, "same title, artist and duration")]
    # The same title and artist but another length is another recording (a remix, an extended mix).
    a = iv.Track("a.mp3", 1, "Song", "Band", ["Band"], duration_sec=180.0)
    b = iv.Track("b.mp3", 2, "Song!", "band", ["band"], duration_sec=240.0)
    c = iv.Track("c.mp3", 3, "song", "BAND", ["BAND"], duration_sec=181.2)
    kept, dropped = iv.dedupe([a, b, c])
    assert [t.file for t in kept] == ["a.mp3", "b.mp3"] and [t.file for t in dropped] == ["c.mp3"]
    assert iv.norm("New Look (Wii U Mii Maker Lofi Mix)") == iv.norm("New Look - Wii U Mii Maker Lofi Mix")
    assert iv.norm("Beedle’s Café Niño") == "beedles cafe nino"


def test_slugs_are_short_unique_and_safe():
    taken: set[str] = set()
    assert iv.slugify("cupcake.", "Carpe", taken) == "cupcake-carpe"
    assert iv.slugify("Beedle's Shop (From \"The Legend Of Zelda: The Wind Waker\")", "Good Knight Productions", taken) \
        == "beedles-shop-from-the-legend-of-zelda-the-wind-waker"  # the artist only when it fits whole
    assert iv.slugify("cupcake", "Carpe", taken) == "cupcake-carpe-2"
    assert iv.slugify("cupcake", "Carpe", taken) == "cupcake-carpe-3"
    assert iv.slugify("¿¡!?", "", taken) == "track"
    long = iv.slugify("a" * 70, "b", taken)
    assert long == "a" * iv.SLUG_MAX
    assert iv.slugify("a" * 70, "b", taken) == "a" * (iv.SLUG_MAX - 2) + "-2"
    assert all(len(s) <= iv.SLUG_MAX and s == s.lower() for s in taken)


def test_edges_find_the_sound_its_fade_and_the_first_downbeat():
    sr = 1000
    t = np.arange(int(20 * sr)) / sr
    level = np.where((t >= 1) & (t < 17), 1.0, 0.0)
    level = np.where((t >= 14) & (t < 17), 1.0 - (t - 14) / 3, level)  # a 3 s fade to silence
    tone = 0.3 * np.sin(2 * np.pi * 110 * t) * level
    signal = np.stack([tone, tone], axis=1).astype(np.float32)
    edges = iv.edges(signal, sr, np.array([-0.004, 1.0, 3.0, 5.0]))
    assert edges["startSec"] == pytest.approx(1.0, abs=0.02)
    assert edges["endSec"] == pytest.approx(16.9, abs=0.15)
    assert 14.0 <= edges["fadeStartSec"] <= 16.0
    assert edges["firstDownbeatSec"] == 1.0
    assert iv.edges(signal, sr, np.array([]))["firstDownbeatSec"] is None
    starts_at_zero = np.stack([0.3 * np.sin(2 * np.pi * 110 * t)] * 2, axis=1).astype(np.float32)
    assert iv.edges(starts_at_zero, sr, np.array([-0.004, 2.0]))["firstDownbeatSec"] == 0.0  # the grid reached before 0


def test_the_same_envelope_is_the_same_recording():
    rng = np.random.default_rng(3)
    a = rng.normal(-20, 4, 300)
    shifted = np.concatenate([rng.normal(-60, 0.1, 4), a])[:300] + rng.normal(0, 0.3, 300)  # 2 s later, re-encoded
    assert iv.same_recording(a, shifted) > iv.SAME_ENVELOPE_CORR
    assert iv.same_recording(a, rng.normal(-20, 4, 300)) < 0.5
    assert iv.same_recording(np.full(50, -20.0), np.full(50, -20.0)) == -1.0  # flat: no evidence


@needs_ffmpeg
def test_the_step_on_a_synthetic_playlist(tmp_path):
    source, out, cache = tmp_path / "interval", tmp_path / "data", tmp_path / "cache"
    synth_song(source / "01 First Groove - Test Band.mp3", 0.5, seconds=24)
    synth_song(source / "02 Second Groove - Other Band.mp3", 0.6, seconds=24)
    synth_song(source / "03 First Groove - Test Band.mp3", 0.5, seconds=24)  # the playlist has it twice
    entries = [
        {"name": "First Groove", "artist": "Test Band", "artists": ["Test Band"], "list_position": 1, "duration": 24},
        {"name": "Second Groove", "artist": "Other Band", "artists": ["Other Band"], "list_position": 2, "duration": 24},
        {"name": "First Groove", "artist": "Test Band", "artists": ["Test Band"], "list_position": 3, "duration": 24},
        {"name": "Not Downloaded", "artist": "Nobody", "artists": ["Nobody"], "list_position": 4, "duration": 60},
    ]
    (source / iv.PLAYLIST).write_text(json.dumps(entries))
    args = ("--source", str(source), "--out", str(out), "--cache", str(cache))
    first = run_script("interval.py", *args)
    assert first.returncode == 0, first.stdout + first.stderr
    index = json.loads((out / "index.json").read_text())
    assert [t["slug"] for t in index["tracks"]] == ["first-groove-test-band", "second-groove-other-band"]
    assert [(d["position"], d["duplicateOf"]) for d in index["dropped"]] == [(3, 1)]
    assert [m["position"] for m in index["missing"]] == [4]
    assert not (cache / "first-groove-test-band-2.flac").exists()  # a duplicate is never decoded
    track = json.loads((out / "first-groove-test-band.json").read_text())
    assert track["title"] == "First Groove" and track["sampleRate"] == 48000 and track["position"] == 1
    assert track["tempo"]["bpm"] == pytest.approx(120, rel=0.03)
    assert len(track["downbeats"]) >= 8 and track["edges"]["firstDownbeatSec"] is not None
    assert track["edges"]["startSec"] < 0.5 and track["edges"]["endSec"] > 23
    assert (cache / "first-groove-test-band.flac").exists() and track["pcm"] == "cache/interval/first-groove-test-band.flac"
    assert "gainToTargetDb" in track["loudness"]
    # No picture in the files and no cover_url in the playlist: no cover.
    assert track["cover"] is False and [t["cover"] for t in index["tracks"]] == [False, False]
    assert not list(cache.glob("*.jpg"))

    again = run_script("interval.py", *args)
    assert again.returncode == 0
    assert again.stdout.count("up to date") == 2
    assert json.loads((out / "index.json").read_text()) == index


# ------------------------------------------------------------------------------------------- covers (F23)

def image(path, size: str, codec_args=()):
    """A one-frame test image (`size` "WxH"): its format from the file's extension."""
    path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", f"testsrc=s={size}",
                    "-frames:v", "1", *codec_args, str(path)], check=True)
    return path


def with_picture(song, picture, dest):
    """`song` with `picture` embedded as its cover (an ID3 attached picture, as spotDL writes one)."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(song), "-i", str(picture), "-map", "0:a",
                    "-map", "1:v", "-c", "copy", "-id3v2_version", "3", "-disposition:v:0", "attached_pic", str(dest)],
                   check=True)
    return dest


def dimensions(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=codec_name,width,height",
                          "-of", "csv=p=0", str(path)], capture_output=True, text=True, check=True).stdout.strip()
    codec, width, height = out.split(",")
    return codec, int(width), int(height)


@needs_ffmpeg
def test_a_cover_comes_from_the_file_a_jpeg_as_it_is_anything_else_as_a_jpeg_that_fits(tmp_path):
    song = synth_song(tmp_path / "song.mp3", 0.5, seconds=2)
    small = image(tmp_path / "small.jpg", "320x320")
    assert cover_art.from_audio(with_picture(song, small, tmp_path / "a.mp3"), tmp_path / "a.jpg")
    assert (tmp_path / "a.jpg").read_bytes() == small.read_bytes()  # copied, never re-encoded
    big = image(tmp_path / "big.png", "1000x800")
    assert cover_art.from_audio(with_picture(song, big, tmp_path / "b.mp3"), tmp_path / "b.jpg")
    assert (tmp_path / "b.jpg").read_bytes()[:3] == cover_art.JPEG_MAGIC
    assert dimensions(tmp_path / "b.jpg") == ("mjpeg", 640, 512)  # scaled to fit, its shape kept
    assert not cover_art.from_audio(song, tmp_path / "none.jpg") and not (tmp_path / "none.jpg").exists()
    assert not list(tmp_path.glob(".*.tmp"))


@needs_ffmpeg
def test_a_cover_comes_from_the_url_when_the_file_has_none_and_stays_once_saved(tmp_path):
    song = synth_song(tmp_path / "song.mp3", 0.5, seconds=2)
    png = image(tmp_path / "art.png", "200x200")
    dest = tmp_path / "out" / "track.jpg"
    assert cover_art.save(song, dest, png.as_uri())
    assert dimensions(dest) == ("mjpeg", 200, 200)
    # Kept as it is on the next run, even with a URL that no longer answers; without either, no cover.
    before = dest.read_bytes()
    assert cover_art.save(song, dest, (tmp_path / "gone.jpg").as_uri())
    assert dest.read_bytes() == before
    assert cover_art.save(song, dest, (tmp_path / "gone.jpg").as_uri(), force=True)  # it can't be made again: it stays
    assert not cover_art.save(song, tmp_path / "out" / "other.jpg", None)
    # The file's own picture wins over the URL.
    pictured = with_picture(song, image(tmp_path / "own.jpg", "64x64"), tmp_path / "own.mp3")
    assert cover_art.save(pictured, tmp_path / "out" / "own.jpg", png.as_uri())
    assert dimensions(tmp_path / "out" / "own.jpg") == ("mjpeg", 64, 64)


@needs_ffmpeg
def test_the_step_saves_each_tracks_cover_even_when_its_analysis_is_up_to_date(tmp_path):
    source, out, cache = tmp_path / "interval", tmp_path / "data", tmp_path / "cache"
    groove = synth_song(tmp_path / "groove.mp3", 0.5, seconds=16)
    with_picture(groove, image(tmp_path / "embedded.jpg", "96x96"), source / "01 Pictured - Band.mp3")
    synth_song(source / "02 Linked - Band.mp3", 0.6, seconds=16)
    linked = image(tmp_path / "linked.jpg", "48x48")
    entries = [
        {"name": "Pictured", "artist": "Band", "artists": ["Band"], "list_position": 1, "duration": 16},
        {"name": "Linked", "artist": "Band", "artists": ["Band"], "list_position": 2, "duration": 16, "cover_url": linked.as_uri()},
    ]
    (source / iv.PLAYLIST).write_text(json.dumps(entries))
    args = ("--source", str(source), "--out", str(out), "--cache", str(cache), "--set", "breaks")
    first = run_script("interval.py", *args)
    assert first.returncode == 0, first.stdout + first.stderr
    index = json.loads((out / "index.json").read_text())
    assert [(t["slug"], t["cover"]) for t in index["tracks"]] == [("pictured-band", True), ("linked-band", True)]
    assert json.loads((out / "pictured-band.json").read_text())["cover"] is True
    assert dimensions(cache / "pictured-band.jpg") == ("mjpeg", 96, 96)
    assert (cache / "linked-band.jpg").read_bytes() == linked.read_bytes()
    # A cover lost (or a step from before covers): the next run makes it again and analyses nothing.
    (cache / "linked-band.jpg").unlink()
    doc = json.loads((out / "linked-band.json").read_text())
    del doc["cover"]
    (out / "linked-band.json").write_text(json.dumps(doc))
    again = run_script("interval.py", *args)
    assert again.returncode == 0, again.stdout + again.stderr
    assert again.stdout.count("up to date") == 2
    assert (cache / "linked-band.jpg").exists() and json.loads((out / "linked-band.json").read_text())["cover"] is True
    assert json.loads((out / "index.json").read_text()) == index


@needs_ffmpeg
def test_a_hold_tracks_cover_is_its_embedded_picture_and_its_json_says_so(tmp_path, monkeypatch):
    monkeypatch.setattr(hold, "CACHE", tmp_path / "cache")
    monkeypatch.setattr(hold, "OUT", tmp_path / "data")
    (tmp_path / "data").mkdir()
    song = synth_song(tmp_path / "plain.mp3", 0.5, seconds=2)
    pictured = with_picture(song, image(tmp_path / "art.png", "1400x1400"), tmp_path / "pictured.mp3")
    for src in (song, pictured):
        result = {"name": src.stem, "file": src.name}
        (tmp_path / "data" / f"{src.stem}.json").write_text(json.dumps(result))
        hold.save_cover(src, result, force=False)
    assert json.loads((tmp_path / "data" / "pictured.json").read_text())["cover"] is True
    assert dimensions(tmp_path / "cache" / "pictured.jpg") == ("mjpeg", 640, 640)
    assert json.loads((tmp_path / "data" / "plain.json").read_text())["cover"] is False
    assert not (tmp_path / "cache" / "plain.jpg").exists()


@needs_ffmpeg
def test_a_hold_tracks_title_and_artist_come_from_its_tags_without_invisible_marks(tmp_path, monkeypatch):
    monkeypatch.setattr(hold, "OUT", tmp_path / "data")
    (tmp_path / "data").mkdir()
    song = synth_song(tmp_path / "plain.mp3", 0.5, seconds=2)
    tagged = tmp_path / "tagged.mp3"
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(song), "-c", "copy",
                    "-metadata", "title=Grand Prix - 1st Place\u200e", "-metadata", "artist=Ryu Nagamatsu", str(tagged)], check=True)
    for src in (song, tagged):
        result = {"name": src.stem, "file": src.name}
        (tmp_path / "data" / f"{src.stem}.json").write_text(json.dumps(result))
        hold.save_tags(src, result)
    saved = json.loads((tmp_path / "data" / "tagged.json").read_text())
    assert (saved["title"], saved["artist"]) == ("Grand Prix - 1st Place", "Ryu Nagamatsu")
    plain = json.loads((tmp_path / "data" / "plain.json").read_text())
    assert (plain["title"], plain["artist"]) == (None, None)


def test_a_hold_tracks_settings_come_from_its_json_beside_it_and_survive_a_re_run(tmp_path, monkeypatch, capsys):
    """F77: `{"fanfare": false}` beside the user's track says it has its own fanfare; hold.py copies it into the track's
    data/hold JSON on every run (an up-to-date track too), true without the file; a mistake stops the run."""
    monkeypatch.setattr(hold, "OUT", tmp_path / "data")
    (tmp_path / "data").mkdir()
    media = tmp_path / "celebration"
    media.mkdir()
    own, plain = media / "own.mp3", media / "plain.mp3"
    own.with_suffix(".json").write_text('{"fanfare": false}\n')
    body = [{"kind": "body", "preferred": True, "afterIntro": True, "startSec": 20.4}]
    for src in (own, plain):
        result = {"name": src.stem, "file": src.name, "category": "celebration", "loops": body}
        (tmp_path / "data" / f"{src.stem}.json").write_text(json.dumps(result))
        hold.save_settings(result, hold.read_settings(src))
    saved = lambda name: json.loads((tmp_path / "data" / f"{name}.json").read_text())  # noqa: E731
    assert (saved("own")["fanfare"], saved("plain")["fanfare"]) == (False, True)
    assert "own: its own fanfare" in capsys.readouterr().out
    # A re-run of an up-to-date track (its JSON as analyze() returns it) keeps it, without writing the file again.
    before = (tmp_path / "data" / "own.json").stat().st_mtime_ns
    hold.save_settings(saved("own"), hold.read_settings(own))
    assert saved("own")["fanfare"] is False and (tmp_path / "data" / "own.json").stat().st_mtime_ns == before
    # The user turns it back on.
    own.with_suffix(".json").write_text('{"fanfare": true}')
    hold.save_settings(saved("own"), hold.read_settings(own))
    assert saved("own")["fanfare"] is True
    # A track it can't be heard on (its loop doesn't start at its top) says so.
    own.with_suffix(".json").write_text('{"fanfare": false}')
    hold.save_settings({**saved("own"), "loops": [{"kind": "bars", "preferred": True, "afterIntro": True, "startSec": 6.8}]},
                       hold.read_settings(own))
    assert "own fanfare won't be heard" in capsys.readouterr().out
    # Mistakes stop the run, naming the file.
    for text, says in (('{"fanfare": "no"}', "fanfare must be true or false"), ('{"fanfar": false}', "unknown setting fanfar"),
                       ('{"fanfare": 0}', "fanfare must be true or false"), ("fanfare: false", "not JSON"), ("[false]", "must be an object")):
        own.with_suffix(".json").write_text(text)
        with pytest.raises(SystemExit, match=says):
            hold.read_settings(own)


def test_the_intros_own_tracks_are_read_from_the_repertoire_and_a_mistake_stops_the_run(tmp_path, capsys):
    path = tmp_path / "intro-music.json"
    assert hold.read_intro_music(path, {"a"}) is None
    path.write_text('{"welcome": "a", "rounds": {"1": "b", "12": "a"}}')
    assert hold.read_intro_music(path, {"a", "b"}) == {"welcome": "a", "rounds": {"1": "b", "12": "a"}}
    assert capsys.readouterr().out == ""
    # A track that isn't there yet: named all the same, with a warning.
    assert hold.read_intro_music(path, {"a"})["rounds"]["1"] == "b"
    assert "round 1 plays b" in capsys.readouterr().out
    path.write_text('{"rounds": {"3": "b"}}')
    assert hold.read_intro_music(path, {"b"}) == {"welcome": None, "rounds": {"3": "b"}}
    for text, says in (('{"welcom": "a"}', "only"), ('{"rounds": ["a"]}', "only"), ('{"rounds": {"Quina 1": "a"}}', "place in the plan"),
                       ('{"rounds": {"0": "a"}}', "place in the plan"), ('{"rounds": {"1": ""}}', "round 1 must name"), ('{"welcome": 3}', "welcome must name"),
                       ("[]", "only"), ("welcome: a", "not JSON")):
        path.write_text(text)
        with pytest.raises(SystemExit, match=says):
            hold.read_intro_music(path, {"a"})


def test_the_nights_intro_music_is_well_formed():
    assert hold.read_intro_music(hold.INTRO_MUSIC, set())["welcome"]


def test_a_hold_track_can_play_whole_a_repeat_and_its_whole_loudness_is_always_measured(capsys, tmp_path, monkeypatch):
    """Q10: `{"repeat": true}` beside the user's track says it plays whole, a Repeat, instead of its loop (the fail songs
    that aren't game music); `whole` holds the whole track's loudness for it. A Repeat plays from its top, so its own
    fanfare (F77) is heard."""
    sr = 48000
    t = np.arange(3 * sr) / sr
    signal = np.stack([0.1 * np.sin(2 * np.pi * 440 * t)] * 2, axis=1).astype(np.float32)
    whole = hold.whole_levels(signal, sr)
    assert set(whole) == {"lufs", "playedLufs", "gainToTargetDb"}
    assert whole["lufs"] < -14 and whole["gainToTargetDb"] > 0
    bars = [{"kind": "bars", "preferred": True, "afterIntro": True, "startSec": 6.8}]
    assert hold.plays_from_top({"repeat": True, "whole": whole, "loops": bars})
    assert not hold.plays_from_top({"repeat": False, "whole": whole, "loops": bars})
    monkeypatch.setattr(hold, "OUT", tmp_path / "data")
    (tmp_path / "data").mkdir()
    media = tmp_path / "hold"
    media.mkdir()
    src = media / "whole.mp3"
    src.with_suffix(".json").write_text('{"repeat": true, "fanfare": false}')
    result = {"name": "whole", "category": "error", "whole": whole, "loops": bars}
    hold.save_settings(result, hold.read_settings(src))
    saved = json.loads((tmp_path / "data" / "whole.json").read_text())
    assert (saved["repeat"], saved["fanfare"]) == (True, False)
    out = capsys.readouterr().out
    assert "own fanfare won't be heard" not in out and "whole: its own fanfare" in out
    # No file: its loop, as before. A wrong value stops the run.
    assert hold.read_settings(media / "plain.mp3") == {"fanfare": True, "repeat": False}
    src.with_suffix(".json").write_text('{"repeat": "whole"}')
    with pytest.raises(SystemExit, match="repeat must be true or false"):
        hold.read_settings(src)


def test_a_hold_tracks_trim_is_for_what_the_room_hears_first_as_the_engine_plays_it(tmp_path, monkeypatch):
    """The user, 5 Dec 2026: "the windoes error remix song is in too low volume, rise it". A track's trim brings its
    first PLAYED_SEC, as the engine plays it, to the songs' loudness: a Repeat from its top, the preferred composer's loop
    with the intro first, any other loop from its own start, again and again. Windows Error Remix opens quiet and gets
    loud: trimmed as a whole, its first half-minute played under the songs. A hand gain beside a track is gone (a sidecar
    that still says `gainDb` stops the run, naming it)."""
    sr = 48000
    tone = lambda sec, amp: np.stack([amp * np.sin(2 * np.pi * 440 * np.arange(int(sec * sr)) / sr)] * 2,  # noqa: E731
                                     axis=1).astype(np.float32)
    # 15 s quiet (10 dB down, above the measure's relative gate), then 45 s loud: the whole track is louder than its
    # first half-minute.
    signal = np.concatenate([tone(15, 0.1), tone(45, 0.3)])
    frames = int(hold.PLAYED_SEC * sr)
    first = hold.integrated_lufs(signal[:frames], sr)
    whole = hold.whole_levels(signal, sr)
    assert whole["playedLufs"] == first and whole["lufs"] > first + 0.5
    assert whole["gainToTargetDb"] == hold.loud_step.gain_to_target(first)
    # A loop over the loud part: with the intro first it is trimmed by the first half-minute of the track; from its own
    # start, by itself (it plays nothing else).
    s, e = 20 * sr, 30 * sr
    with_intro = hold.loop_levels(signal, sr, s, e, 0)
    own = hold.loop_levels(signal, sr, s, e, s)
    assert with_intro["playedLufs"] == first and with_intro["gainToTargetDb"] > own["gainToTargetDb"] + 0.5
    assert abs(own["playedLufs"] - own["lufs"]) < 0.05
    # played(): from the start to the loop's end, then the loop again and again; a short track starts again from its top.
    ramp = np.arange(4.0)[:, None].repeat(2, axis=1)
    assert hold.played(ramp, 0, 2, 4, 9)[:, 0].tolist() == [0, 1, 2, 3, 2, 3, 2, 3, 2]
    assert hold.played(ramp, 2, 2, 4, 3)[:, 0].tolist() == [2, 3, 2]
    assert hold.played(ramp, 0, 0, 4, 6)[:, 0].tolist() == [0, 1, 2, 3, 0, 1]
    # The report says what the trim is for.
    monkeypatch.setattr(hold, "REPORT", tmp_path / "report.md")
    report = {"name": "windows", "file": "windows.mp3", "folder": "hold", "category": "error", "integratedLufs": -10.91,
              "durationSec": 91.3, "sourceSampleRate": 48000, "introEndSec": 0.0, "outroStartSec": 91.3, "flags": [],
              "remixes": [], "sections": [], "loops": [], "body": {}, "repeat": True,
              "whole": {"lufs": -10.91, "playedLufs": -12.02, "gainToTargetDb": -1.98}, "fanfare": False, "analysis": {}}
    hold.write_report([report])
    assert "-10.91 LUFS, its first 30 s -12.02 LUFS, -2.0 dB" in (tmp_path / "report.md").read_text()
    # The 4 Dec sidecar's hand gain is refused: the measured trim replaces it.
    media = tmp_path / "hold"
    media.mkdir()
    src = media / "windows.mp3"
    src.with_suffix(".json").write_text('{"repeat": true, "fanfare": false, "gainDb": 6}')
    with pytest.raises(SystemExit, match=r"windows\.json: unknown setting gainDb"):
        hold.read_settings(src)
