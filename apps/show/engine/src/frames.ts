// Reading a window of a song's frames, never the whole song (D348). node-web-audio-api copies a whole channel on every
// getChannelData() of a buffer a source plays (about 46 MB for a 4-minute channel, measured), so the code that measures
// a decoded song (where its audio dies, a chop's onset, a snippet's exact start, a scratch's grain) reads only the frames
// it needs, with copyFromChannel. Pure: the measuring functions take a FrameSource, and the tests give them arrays.

/** A source's frames, read a window at a time. */
export interface FrameSource {
  /** Frames in the longest channel. */
  readonly length: number;
  /**
   * Frames [from, to) of every channel, cut to what the channel has (a channel shorter than `to` gives fewer frames,
   * one entirely before 0 or past its end none). `from` and `to` are whole frames.
   */
  frames(from: number, to: number): readonly Float32Array[];
}

/** Arrays as a FrameSource (the tests' songs; a window already read). */
export function arrayFrames(channels: readonly Float32Array[]): FrameSource {
  return {
    length: channels.reduce((n, c) => Math.max(n, c.length), 0),
    frames: (from, to) => channels.map((c) => c.subarray(Math.max(0, Math.min(from, c.length)), Math.max(0, Math.min(to, c.length)))),
  };
}

/** A decoded buffer as a FrameSource: each window copied out of it (copyFromChannel). */
export function bufferFrames(buffer: AudioBuffer): FrameSource {
  return {
    length: buffer.length,
    frames: (from, to) => {
      const start = Math.max(0, Math.min(from, buffer.length));
      const end = Math.max(start, Math.min(to, buffer.length));
      return Array.from({ length: buffer.numberOfChannels }, (_, c) => {
        const data = new Float32Array(end - start);
        if (data.length) buffer.copyFromChannel(data, c, start);
        return data;
      });
    },
  };
}

/** Frames [from, to) of `buffer` as new arrays, cut to the buffer, and the frame the arrays start at. */
export function readFrames(buffer: AudioBuffer, from: number, to: number): { channels: Float32Array<ArrayBuffer>[]; start: number } {
  const start = Math.max(0, Math.min(Math.floor(from), buffer.length));
  const end = Math.max(start, Math.min(Math.ceil(to), buffer.length));
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => {
    const data = new Float32Array(end - start);
    if (data.length) buffer.copyFromChannel(data, c, start);
    return data;
  });
  return { channels, start };
}
