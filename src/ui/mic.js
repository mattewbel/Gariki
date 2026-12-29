// Collects the microphone into tenths of a second for the voice that runs on this PC.
registerProcessor('mic', class extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1600); this.n = 0; }
  process([[ch]]) {
    for (const v of ch || []) { this.buf[this.n++] = v; if (this.n === 1600) { this.port.postMessage(this.buf.slice()); this.n = 0; } }
    return true;
  }
});
