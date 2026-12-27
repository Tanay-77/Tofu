// The rendering thread captures mono PCM in 50 ms blocks. Nothing is played back.
class VoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Int16Array(800);
    this.size = 0;
    this.remaining = 30 * sampleRate;
  }
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (const value of channel) {
      this.block[this.size++] = Math.round(Math.max(-1, Math.min(1, value)) * 32767);
      this.remaining--;
      if (this.size === this.block.length || this.remaining === 0) {
        this.port.postMessage(this.block.slice(0, this.size));
        this.size = 0;
      }
      if (!this.remaining) return false;
    }
    return true;
  }
}
registerProcessor("voice-capture", VoiceCapture);
