export const MIC_SAMPLE_RATE = 16_000
export const SPEECH_SAMPLE_RATE = 24_000

/**
 * Turns the microphone's native rate (44.1 or 48 kHz, lower over Bluetooth) into the 16 kHz
 * Gemini takes. Keeps the fraction left over from each block, so blocks join without a click.
 */
export class Downsampler {
  private position = 0
  private carry = new Float32Array(0)
  private readonly ratio: number

  constructor(inputRate: number, outputRate = MIC_SAMPLE_RATE) {
    this.ratio = inputRate / outputRate
  }

  process(block: Float32Array): Float32Array {
    const input = new Float32Array(this.carry.length + block.length)
    input.set(this.carry)
    input.set(block, this.carry.length)

    const output: number[] = []
    let position = this.position
    // Averaging each window is a rough low-pass filter: it keeps hiss above 8 kHz from
    // folding back into the speech band.
    while (position + Math.max(this.ratio, 1) < input.length) {
      if (this.ratio >= 1) {
        const start = Math.floor(position)
        const end = Math.max(start + 1, Math.floor(position + this.ratio))
        let sum = 0
        for (let index = start; index < end; index++) sum += input[index]!
        output.push(sum / (end - start))
      } else {
        const start = Math.floor(position)
        const fraction = position - start
        output.push(input[start]! * (1 - fraction) + input[start + 1]! * fraction)
      }
      position += this.ratio
    }
    const consumed = Math.floor(position)
    this.carry = input.slice(consumed)
    this.position = position - consumed
    return Float32Array.from(output)
  }
}

export function floatToPcm16(samples: Float32Array): Int16Array {
  const pcm = new Int16Array(samples.length)
  for (let index = 0; index < samples.length; index++) {
    const sample = Math.max(-1, Math.min(1, samples[index]!))
    pcm[index] = sample < 0 ? sample * 0x8000 : sample * 0x7fff
  }
  return pcm
}

export function pcm16ToFloat(pcm: Int16Array): Float32Array<ArrayBuffer> {
  const samples = new Float32Array(pcm.length)
  for (let index = 0; index < pcm.length; index++) samples[index] = pcm[index]! / 0x8000
  return samples
}

export function rms(samples: Float32Array): number {
  if (samples.length === 0) return 0
  let sum = 0
  for (const sample of samples) sum += sample * sample
  return Math.sqrt(sum / samples.length)
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ""
  // String.fromCharCode takes its bytes as arguments, and Safari caps how many fit.
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
  }
  return btoa(binary)
}

export function pcm16ToBase64(pcm: Int16Array): string {
  return bytesToBase64(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength))
}

export function base64ToPcm16(base64: string): Int16Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length - (binary.length % 2))
  for (let index = 0; index < bytes.length; index++) bytes[index] = binary.charCodeAt(index)
  return new Int16Array(bytes.buffer)
}

export function concatPcm16(chunks: Int16Array[]): Int16Array {
  const joined = new Int16Array(chunks.reduce((length, chunk) => length + chunk.length, 0))
  let offset = 0
  for (const chunk of chunks) {
    joined.set(chunk, offset)
    offset += chunk.length
  }
  return joined
}

export function encodeWav(pcm: Int16Array, sampleRate = MIC_SAMPLE_RATE): Uint8Array {
  const bytes = new Uint8Array(44 + pcm.byteLength)
  const view = new DataView(bytes.buffer)
  const writeText = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index++) {
      view.setUint8(offset + index, text.charCodeAt(index))
    }
  }
  writeText(0, "RIFF")
  view.setUint32(4, 36 + pcm.byteLength, true)
  writeText(8, "WAVEfmt ")
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeText(36, "data")
  view.setUint32(40, pcm.byteLength, true)
  bytes.set(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength), 44)
  return bytes
}
