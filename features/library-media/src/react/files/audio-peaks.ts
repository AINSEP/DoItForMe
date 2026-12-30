const columns = 2000;

/** The loudest sample in each column, keeping its sign. */
function channelPeaks(samples: Float32Array) {
  const width = Math.max(1, Math.ceil(samples.length / columns));
  return Array.from({ length: Math.ceil(samples.length / width) }, (_, column) =>
    samples.subarray(column * width, (column + 1) * width)
      .reduce((peak, sample) => Math.abs(sample) > Math.abs(peak) ? sample : peak, 0));
}

export async function decodePeaks(bytes: Uint8Array, createContext = () => new AudioContext({ sampleRate: 8000 })) {
  const context = createContext();
  try {
    // Decoding takes ownership of the buffer, so it gets its own copy.
    const audio = await context.decodeAudioData(new Uint8Array(bytes).buffer);
    return Array.from({ length: Math.min(2, audio.numberOfChannels) }, (_, channel) => channelPeaks(audio.getChannelData(channel)));
  } finally { await context.close(); }
}
