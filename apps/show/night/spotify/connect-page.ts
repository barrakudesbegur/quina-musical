// Private renderer for the Mac's Connect receiver. No UI, credentials or URLs
// on the LAN. Chrome provides the supported Spotify web playback environment.
// The native helper attaches to this profile's silent audio process before
// the SDK receives a short-lived access token or publishes a device.
export const receiverPage = `<!doctype html>
<meta charset="utf-8"><title>Quina Musical · Spotify Connect</title>
<script>
'use strict';
const key = location.hash.slice(1);
history.replaceState(null, '', '/');
const socket = new WebSocket('ws://' + location.host + '/receiver/' + key);
const send = packet => { if (socket.readyState === 1) socket.send(JSON.stringify(packet)); };
let context, player, last = Date.now(), pending = [], playRequest;
function stop() {
  player?.disconnect();
  context?.close();
  socket.close();
  window.close();
}
socket.onclose = stop;
setInterval(() => { if (Date.now() - last > 5500) stop(); }, 1000);
socket.onopen = async () => {
  try {
    await navigator.requestMediaKeySystemAccess('com.widevine.alpha', [
      {audioCapabilities: [{contentType: 'audio/mp4; codecs="mp4a.40.2"'}, {contentType: 'audio/webm; codecs="opus"'}]}
    ]);
    context = new AudioContext();
    const silence = context.createConstantSource();
    silence.offset.value = 0;
    silence.connect(context.destination);
    silence.start();
    await context.resume();
    send({type: 'warm'});
  } catch { send({type:'error', name:'initialization_error'}); }
};
function loadPlayer(muted) {
  window.onSpotifyWebPlaybackSDKReady = async () => {
    try {
      player = new Spotify.Player({name:'Quina Musical', volume:muted ? 0 : 1, getOAuthToken: cb => {
        pending.push(cb);
        send({type:'token'});
      }});
      for (const name of ['initialization_error','authentication_error','account_error','playback_error','autoplay_failed','not_ready']) {
        player.addListener(name, () => send({type:'error', name}));
      }
      player.addListener('ready', e => send({type:'ready', id:e.device_id}));
      player.addListener('player_state_changed', state => {
        const window = state?.track_window;
        send({type:'state', state: window ? {
          paused:state.paused, position:state.position, context:state.context,
          item:window.current_track, next:window.next_tracks?.slice(0,4)
        } : null});
      });
      if (!await player.connect()) send({type:'error', name:'connect'});
    } catch { send({type:'error', name:'initialization_error'}); }
  };
  const script = document.createElement('script');
  script.src = 'https://sdk.scdn.co/spotify-player.js';
  script.onerror = () => send({type:'error', name:'connect'});
  document.head.appendChild(script);
}
socket.onmessage = async e => {
  const msg = JSON.parse(e.data);
  last = Date.now();
  if (msg.type === 'ping') return send({type:'pong'});
  if (msg.type === 'start') return loadPlayer(msg.muted);
  if (msg.type === 'token') {
    for (const cb of pending.splice(0)) cb(msg.access);
    return;
  }
  if (msg.type === 'stop') return stop();
  if (msg.type === 'cancel' && msg.id === playRequest) playRequest = undefined;
  if (msg.type !== 'command') return;
  playRequest = msg.action === 'play' ? msg.id : undefined;
  try {
    if (msg.action === 'next') await player.nextTrack();
    else if (msg.action === 'previous') await player.previousTrack();
    else if (msg.action === 'play') {
      const current = await player.getCurrentState();
      if (!current || playRequest !== msg.id || socket.readyState !== 1) throw Error();
      if (current.paused) await player.resume();
    } else if (msg.action === 'pause') await player.pause();
    else throw Error();
    send({type:'ack',id:msg.id,ok:true});
  } catch { send({type:'ack',id:msg.id,ok:false}); }
};
</script>`;
