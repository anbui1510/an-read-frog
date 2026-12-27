/* global AudioWorkletProcessor, registerProcessor */

/** Hands microphone samples to the page in blocks of about 40 ms. */
class MicCapture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.block = new Float32Array(2048)
    this.length = 0
  }

  process(inputs) {
    const channel = inputs[0]?.[0]
    if (!channel) return true
    for (const sample of channel) {
      this.block[this.length++] = sample
      if (this.length === this.block.length) {
        this.port.postMessage(this.block.slice())
        this.length = 0
      }
    }
    return true
  }
}

registerProcessor("mic-capture", MicCapture)
