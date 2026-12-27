class VoiceCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const blockSize = options?.processorOptions?.blockSize || 2048;
    this.blockSize = blockSize;
    this.chunks = [];
    this.collected = 0;
  }

  process(inputs) {
    const input = inputs[0];
    const channel = input && input[0];
    if (!channel || channel.length === 0) return true;

    this.chunks.push(Float32Array.from(channel));
    this.collected += channel.length;
    if (this.collected >= this.blockSize) {
      const merged = new Float32Array(this.collected);
      let offset = 0;
      for (const piece of this.chunks) {
        merged.set(piece, offset);
        offset += piece.length;
      }
      let sum = 0;
      for (let i = 0; i < merged.length; i++) sum += merged[i] * merged[i];
      const rms = Math.sqrt(sum / merged.length);
      this.port.postMessage({ samples: merged, rms }, [merged.buffer]);
      this.chunks = [];
      this.collected = 0;
    }
    return true;
  }
}

registerProcessor('voice-capture', VoiceCaptureProcessor);
