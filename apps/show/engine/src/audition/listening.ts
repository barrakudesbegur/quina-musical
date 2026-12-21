// The review and the full playground may both be open. Opening a page is silent until
// it actually takes playback, at which point any other preview relinquishes the audio.
export function listening(stop: () => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  const channel = new BroadcastChannel('quina-audition');
  channel.onmessage = stop;
  return () => channel.postMessage('playing');
}
