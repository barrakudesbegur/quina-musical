# Spotify Connect on macOS

Spotify is optional. The Mac app runs the local show independently of Spotify, Chrome and internet access. Setup lives in So. Local and signed-in online presenter consoles can control playback. The Mac checks the scene, receiver and playback revision before switching audio. Account setup and Jam invitations stay on the Mac. The registered OAuth callback uses loopback port 5189.

## First use

1. Keep the PA disconnected. Use the built-in speakers for the first check. Install Google Chrome in Applications.
2. Open So in the Mac app and click Connecta Spotify. The receiver requests streaming and the SDK account scopes in addition to the playback permissions. Quina does not display or save the account profile.
3. Optionally click Comprova el receptor en silenci while the show is stopped. A temporary muted receiver registers, verifies its ID and name against Spotify's device list and shuts down without playing music. This checks registration only.
4. Start the show in rehearsal mode, then allow macOS system audio access. The receiver prepares silently by default. Use Activa el receptor for manual preparation or to retry.
5. Choose Quina Musical in Spotify's device list. Leave a song paused there. Run Prova Spotify for six seconds or select Spotify on the rehearsal console. The receiver resumes the song. Local music stays up until the receiver has audio and Spotify confirms playback on that device.
6. Check skip, queue movement, pause, same-song resume, both throws, intro, Pànic, switching devices, losing network and switching back to local music. Only a presenter may initially open the Spotify channel. Check Jam participation and transitions with real accounts. Neither is guaranteed by receiver registration.

## When the receiver is lost

The network, Chrome or the audio tap can fail during the night. Local music takes over at once. With an account connected and «Prepara el so en engegar el show» on, a receiver that had been ready is then prepared again by itself, in silence. It waits 5 s, 15 s, 30 s and then 60 s between attempts, and only tries where the Mac's button works too: the doors, a Pausa, a Break or the end. Each attempt first reads the playback state, so Chrome stays closed while the network is away. The waits start over once the receiver has stayed ready for a minute.

Recovery never plays, resumes or transfers anything. Each console mentions a loss once, calmly, and only where Spotify could play. Being ready again says nothing. Spotify sees a new device, so somebody has to choose Quina Musical again in Spotify's device list, then Spotify on the console. Choosing Spotify first says so.

These stay manual, with their message in So and on the console: a first preparation that fails, a different sound output, a Disconnect, an account without Premium, a refused authorization, a refused audio permission and a missing Chrome. The audio helper marks its own with `manual` instead of `error`. If the show's session has expired, recovery waits for the Mac's next one.

A show that is killed can't close its Chrome, and Chrome stays open without a window. The next receiver closes it. It must be Google Chrome started headless on a `quina-connect-` profile in the temporary folder, and its parent must be gone.

## Isolation

The show starts a dedicated background Chrome process on a temporary profile. A silent Web Audio source gives that process a Core Audio output. The private tap accepts only the receiver process tree. After the muted tap is ready, the player loads Spotify's hosted SDK, asks the show for a short-lived access token and registers its device ID. It never transfers the user's existing session automatically. The renderer is loopback-only, uses a single-use socket and has no access to the refresh token. Normal browser tabs and Spotify Desktop are separate.

A changed device, lost socket or missing audio closes the gain. The Web API still confirms the device on activation and during playback. Keep the PA on a dedicated output separate from the system default. A tap or browser failure can return audio to the default device. The output has the same headroom and soft ceiling as the show, with its own separate gain. Check relative levels on the intended output before going live.
