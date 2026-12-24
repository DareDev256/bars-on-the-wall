// Turns mic audio into 16 kHz 16 bit mono chunks of 50 ms.
class Pcm extends AudioWorkletProcessor {
  constructor() {
    super();
    this.step = sampleRate / 16000;
    this.pos = 0;
    this.out = new Int16Array(800);
    this.n = 0;
  }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) return true;
    while (this.pos < channel.length) {
      const i = Math.floor(this.pos);
      const frac = this.pos - i;
      const next = channel[i + 1] ?? channel[i];
      const s = Math.max(-1, Math.min(1, channel[i] + (next - channel[i]) * frac));
      this.out[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      this.pos += this.step;
      if (this.n === this.out.length) {
        this.port.postMessage(this.out.buffer.slice(0));
        this.n = 0;
      }
    }
    this.pos -= channel.length;
    return true;
  }
}
registerProcessor("pcm", Pcm);
