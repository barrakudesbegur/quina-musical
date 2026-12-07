# The show's engine in Node (node-web-audio-api 2.3.0), measured on this Mac, 29 Nov 2026

The first step of D348's port: does Node play our real audio graph like Chrome, can a display-only page land the drum on the beat, and does the output device work. Measured by a helper of the setup session; the repo was only read (nothing written, installed or served from it; nothing on port 5174 touched; throwaway Chrome profiles). Setup: M1 Pro, macOS 27, Node 26.13, node-web-audio-api 2.3.0, Chrome 158; the MacBook Pro speakers (the only output), 48 kHz; other sessions running (load average 30–70).

## The answers

**Fidelity: pass for the graph, with 2 must-fix items.**
- Both sides choose the same plans and render the same lengths. Every scheduled event sounds on the same sample (lag 0.000 ms with the limiter bypassed): each B start, the landing T, sfx, synths, the stem lane, the Blend, the pre-verb, 63 drum ticks, 5 Check events.
- A Check's reveals, the ✗'s broken tape included, match at 83 dB SNR (about 1 LSB of 16-bit FLAC).
- **Must-fix 1, the master limiter differs.** Node's DynamicsCompressor looks ahead 8 ms (Chrome 6 ms), so everything comes 2.000 ms later, and it limits less: peaks −0.32 dBFS (Blend scene) and 0.00 dBFS (Spin scene) against Chrome's −1.75 and −1.65; 31–34 samples per render over −1 dBFS in Node, none in Chrome. graph.ts `processingLatencySec` still says Chrome's 0.006.
- **Must-fix 2, the echo's feedback loop differs.** Chrome adds 128 frames (2.67 ms) per repeat; Node adds none (repeats at 12480/24608/36736 frames in Chrome vs 12480/24480/36480 in Node).
- Synth layers differ slightly: square 32 dB, sawtooth 30, triangle 47–61, sine 110 dB SNR.

**Drum timing on a display-only page: pass on everything measured; one constant unknown.**

| Link | Measured |
|---|---|
| Landing frame after the landing time | 0.8–14.7 ms, median 7.0 (one 60 Hz frame; today's page has it too) |
| Clock mapping movement over a Spin | 0.04–0.48 ms |
| Page clock vs Node's clock | 0.10 ms (sd 0.14), from pings |
| Socket delay | 0.3–1.5 ms |
| Landing message arrives ahead | 5.3–8.3 s, so the socket has no effect |

- **The unknown: when the sound leaves the speaker.** Node has no `getOutputTimestamp` (it throws "not yet implemented"; clock.ts only checks `typeof`, so `AudioClock.audible()` would throw at once). Node reports outputLatency 5.67 ms; Chrome reports 32 ms for the same speakers. CoreAudio lists latency 70, safety offset 74, buffer 512 and stream latency 690 frames; Node's 272 frames are 128 + 70 + 74, so the 690-frame (14.4 ms) stream latency is missing. Node's timestamps may be up to about 26 ms early, close to the 30 ms budget, until calibrated with Node's audio in the loop, once per output device.
- A device change mid-run shifts the clock mapping by +62.8 ms: a Spin announced before the change lands about 63 ms off unless the engine re-announces it.
- Net: the variable error the port adds over today is about 2 ms.

**Output device: choosing passes; following a change or loss unknown.** Node plays the system default (`sinkId ''`). `enumerateDevices()` lists devices by id; `setSinkId(id)`, `setSinkId({type:'none'})` and `setSinkId('')` work in 8–19 ms and fire `sinkchange`; an unknown id gives NotFoundError. A change while playing pauses the clock about 63 ms. Unplugging or a new default couldn't be tested (one output device, no SwitchAudioSource).

**Live in Node:** a real transition (R7 «roll», 26 «Flowers» → 50 «Poker Face», with drum ticks), 18 s audible at −30 dB. CPU 10.1 % of one core; 0 underruns in 147 s; render load 5 % average, 11 % max, one peak at 79 % of a block. Decoding a 4:17 FLAC: 390–565 ms in Node vs 348 ms in Chrome. **Each decoded song adds 168–197 MB of resident memory, about twice the 92 MB loader.ts assumes.**

**D284:** in the same 3 minutes under the same load, headless Chrome's audio clock lost 367 ms (its getOutputTimestamp offset grew 460 → 827 ms in jumps up to 109 ms); Node's lost nothing (rate 0.9999–1.0001, −0.01 ppm against the system clock). One run of headless Chrome; coreaudiod untouched, and a coreaudiod hang would likely stall both.

## API coverage (grep counts in apps/show/engine/src)

| Feature | In 2.3.0 | Chrome vs Node |
|---|---|---|
| createGain (79); setValueAtTime, linear/exp ramps | yes | same (146 dB) |
| setTargetAtTime, setValueCurveAtTime | yes | same (129 / 171 dB) |
| cancelScheduledValues, cancelAndHoldAtTime | yes | bit-equal |
| createBufferSource: start(when, offset, duration), loop, stop, onended | yes | bit-equal |
| playbackRate and its automation | yes | same (154 dB) |
| createBiquadFilter (lowpass, highpass, bandpass, peaking; automation) | yes | same (120–126 dB) |
| decodeAudioData FLAC / MP3 | yes | 1 LSB (93 dB; Node equals soundfile) / bit-equal |
| createBuffer, getChannelData | yes | same, but **writes through getChannelData after `source.buffer = b` are silent in Node** (the engine fills before assigning today) |
| OfflineAudioContext, startRendering | yes | same; must be a global (preverb.ts, holdmusic.ts) |
| OfflineAudioContext.suspend/resume (test.ts only) | racy | 0–5 % rejected before startRendering; tests need a retry |
| createOscillator, createPeriodicWave | yes | sine 110 dB, square 32, sawtooth 30, triangle 47–61; periodic 98 dB |
| createDelay | yes | fixed bit-equal; fractional 57 dB; feedback loop differs (above) |
| createStereoPanner | yes | same (141 dB) |
| createConvolver | yes | normalize on 43 dB (scale); off 132 dB |
| createWaveShaper '2x' | yes | 74–93 dB ('4x' differs; unused) |
| createDynamicsCompressor (master limiter) | yes | **differs** (look-ahead 384 vs 288 frames; −0.57 vs −7.93 dB reduction on loud noise) |
| outputLatency, baseLatency | yes | Node 5.67 / 0 ms ('interactive'); Chrome 32 / 5.33 ms |
| **getOutputTimestamp** | **throws** | – |
| createMediaStreamDestination, MediaRecorder (demo-recorder.ts) | no | – |
| AudioWorklet | not used | – |

Node also offers render-load and underrun counters, setSinkId with a change event, and a device list.

**A Node host must supply:** fetch for the relay's relative routes (/audio, /analysis, /data, /stems, /signatures, /snippets, /fx, /stingers, /holdaudio, /intervalaudio, /voiceaudio, POST /api/stretch), or direct fs reads; localStorage (clock.ts displayOffsetMs, the journal, controls) as a file-backed store; AudioContext and OfflineAudioContext as globals (the package's polyfill also sets `globalThis.window = {}`, which fools `typeof window` checks). Present already: performance, setTimeout, crypto.getRandomValues, WebSocket. main.ts also needs location (bus.ts), matchMedia, history, requestAnimationFrame, document, the drum's DOM and mountStage.

## How it was measured

The seam: show.ts is pure; its `startTransition` effect reaches main.ts `startTransition()` (a Deck, `applyPlan` in scheduler.ts, deck A stopped), and `checkReveal` reaches `CheckPlayer.reveal`. main.ts can't run headless (document, matchMedia, location, localStorage at import; the DOM drum; requestAnimationFrame), so `src/harness.mjs` replays startTransition and checkReveal line for line on the repo's unmodified modules (graph, deck, scheduler, loader, the stem/signature/blend/pre-verb stores, plan-inputs, the planner, check.ts, drumTick, the drum solver), in Node and, bundled with esbuild, in headless Chrome, seeded per scene.

| Scene | Plan | SNR as live | Peak Chrome / Node | SNR, limiter bypassed |
|---|---|---|---|---|
| Blend: 12 → 11, D10 forced, mid phase | D10 «wash», Blend 2 bars, pre-verb landing | −2.2 / −2.3 dB | −1.75 / −0.32 dBFS | 18.7 dB; 46–59 with the synth bus muted |
| Spin: 26 → 50, early, 24 cards | R2 «echo», 63 ticks | −2.6 / −2.6 dB | −1.65 / 0.00 dBFS | 17.7 dB; 41 with the echo return cut |
| Check: ✓ 12, ✗ 26 (tape breaks), ✓ 50 | – | −2.3 / −2.2 dB | −8.43 / −8.43 dBFS | 83.1 / 83.7 dB |

The remaining differences come from the riser and impact synths (Blend) and the echo return (Spin); the drum ticks stay at 28–54 dB (triangle oscillator, noise read from off-frame offsets). The Blend in-process in Node: the cut equals stretch.py's inputs exactly; WASM Rubber Band stretches it in 2.60 s on 8 worker threads under load (7.9 s CPU, 473 MB peak).

Node's clock without getOutputTimestamp (180 s, ~1 ms sampling): currentTime moves in 128-frame steps, sometimes 256–768 under load; offset jitter sd 0.85 ms raw, sd 0.33 ms with clock.ts's EMA fallback. The drum page: a headed `--app` window at 60 Hz, D277's public Spin, the shared solver, clock synced by pings; 11 Spins over 130 s with one setSinkId; frames p50 16.5 ms, p99 17.6 ms; ping round trip p50 0.40 ms.

## What the port must build

1. A real-time AudioContext (48 kHz, 'interactive') and an AudioClock without getOutputTimestamp: EMA or median offset, plus outputLatency, a calibrated constant per output device and the limiter's 8 ms; re-estimate and re-announce on `sinkchange`; a stall watchdog on currentTime and the underrun counters (stall.ts is pure and reusable; recovery probably recreates the context or calls setSinkId again, unverified).
2. Media from disk (fs reads into decodeAudioData); budget about 200 MB per decoded 4-minute song.
3. The Game's local copy (journal, interval cursors, display offsets) as a file-backed store. (Since 7 Dec the interval cursors are in the journal: `music.track`, D593.)
4. The bus: a relay socket from Node (bus.ts's `location` replaced) or the relay in-process.
5. Display-only pages: the drum moves to the page, fed D277-style timestamps; the engine schedules the drum ticks itself from `tickTimes(solution)`.
6. The Blend in-process: decode, cut and stretch with WASM Rubber Band in worker threads, filling BlendStore directly.
7. Parity fixes: replace or retune the master limiter and set its 8 ms in `processingLatencySec`; decide the echo's repeats (Chrome's +128 frames or exact); a retry around OfflineAudioContext.suspend in tests.

## Risks

The limiter (on every sound, reached 0 dBFS: clipping at the PA possible); the unknown constant output latency (CoreAudio's stream latency missing; the venue's interface will differ); device changes untested; getChannelData writes after assignment lost; the offline suspend race in tests; a young binding (getOutputTimestamp unimplemented; the darwin binary's tags read 2.2.0 inside 2.3.0); oscillator timbre on the risers, impacts, ticks and Hold-music arps.

## Not verified

Absolute output latency (no acoustic loopback); the display's own delay after a frame (same as today); following the default device, unplugging, a USB or HDMI PA; D284's actual failure in Node; long runs (147 s max); load skew (30–70); headed Chrome's clock under load; the Blend beyond 2 bars, with bass or vocals.

## After the port: underruns under memory pressure (29 Nov, the 3-hour soak and the fix, acb768f2)

- The soak (the Mac app, 3 h 05 min, master at 0 on the real output, the Mac short of memory) logged 38 underruns, most within a few seconds of a landing. The cause: macOS paged out the show's decoded audio, and the render thread waited for it inside a 128-frame (2.67 ms) callback.
- 10-minute runs under an 11 GB memory hog (20–30 MB free, about 6.8 M swapins): 141 underruns with 128-frame buffers; 96 with the landing's decodes moved to 1 s after T alone; 1 with 1024-frame buffers; 0 with both. Kept: latencyHint 'playback' (1024 frames, outputLatency 24.3 ms on the MacBook speakers, 5.7 ms before) and the decodes at T + 1 s (ENGINE.decodeAfterLandingSec).
- Each latency hint gets the buffer plus 144 frames of outputLatency, counted from the callback, so the clock maps from the lower envelope of wall − currentTime plus one callback's jump (the old median was half a buffer early). Under load currentTime moves a quantum at a time inside a callback; jumps under 1.5 ms apart count as one callback.
- engine.health reports the worst render peak since the last status, the underruns' time, and `pagedOut` (resident memory below the decoded audio); the preflight's Laptop › Memòria warns under 2 GB available or with 1 GB of swap in use.
- Still open: the absolute output latency (an acoustic loopback; check the projectors' sync by eye at the next rehearsal), and a Check's extra decoded songs (about +250 MB while it runs; the soak peaked at 2.1 GB, churn, not a leak).

## Files (in the setup session's scratch folder, scratchpad/node-engine/, not in the repo)

src/harness.mjs, engine-node.mjs, engine-chrome-entry.mjs, build.mjs, compare-engine.mjs (offline comparison); src/blend-node.mjs, media.mjs, serve.mjs, run-chrome*.sh (Blend and media); src/probe-features*.mjs, probe-getchanneldata.mjs, repro-suspend.mjs (API probes); src/live.mjs, drum-page-entry.mjs with web/drum.html, clock-node.mjs, web/clock.html, swift/latency.swift (live, clock, drum page); results/*.json; listen/{blend,spin,check}-{chrome,node,difference}.wav; out/ (raw renders, about 420 MB).
