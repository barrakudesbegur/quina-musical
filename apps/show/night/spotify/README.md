# Spotify Connect on macOS

Spotify is optional. The Mac app runs the local show independently of Spotify, Chrome and internet access. Setup lives in So. Local and signed-in online presenter consoles can control playback. The Mac checks the scene, receiver and playback revision before switching audio. Account setup and Jam invitations stay on the Mac. The registered OAuth callback uses loopback port 5189.

## First use

1. Keep the PA disconnected. Use the built-in speakers for the first check. Install Google Chrome in Applications.
2. Open So in the Mac app and click Connecta Spotify. The receiver requests streaming and the SDK account scopes in addition to the playback permissions. Quina does not display or save the account profile.
3. Optionally click Comprova el receptor en silenci while the show is stopped. A temporary muted receiver registers, verifies its ID and name against Spotify's device list and shuts down without playing music. This checks registration only.
4. Start the show in rehearsal mode, then allow macOS system audio access. The receiver prepares silently by default. Use Activa el receptor for manual preparation or to retry.
5. Choose Quina Musical in Spotify's device list. Leave a song paused there. Run Prova Spotify for six seconds or select Spotify on the rehearsal console. The receiver resumes the song. Local music stays up until the receiver has audio and Spotify confirms playback on that device.
6. Check skip, queue movement, pause, same-song resume, both throws, intro, Pànic, switching devices, losing network and switching back to local music. Only a presenter may initially open the Spotify channel. Check Jam participation and transitions with real accounts. Neither is guaranteed by receiver registration.

## Isolation

The show starts a dedicated background Chrome process on a temporary profile. A silent Web Audio source gives that process a Core Audio output. The private tap accepts only the receiver process tree. After the muted tap is ready, the player loads Spotify's hosted SDK, asks the show for a short-lived access token and registers its device ID. It never transfers the user's existing session automatically. The renderer is loopback-only, uses a single-use socket and has no access to the refresh token. Normal browser tabs and Spotify Desktop are separate.

A changed device, lost socket or missing audio closes the gain. The Web API still confirms the device on activation and during playback. Keep the PA on a dedicated output separate from the system default. A tap or browser failure can return audio to the default device. The output has the same headroom and soft ceiling as the show, with its own separate gain. Check relative levels on the intended output before going live.
