import { TRACE_STEP_MS } from "./voice-trace.ts"

/** How loud a recording is, one value from 0 to 1 for every step of the strip. */
export function readEnvelope(pcm: Int16Array, sampleRate: number): number[] {
  const size = Math.round((sampleRate * TRACE_STEP_MS) / 1000)
  return Array.from({ length: Math.ceil(pcm.length / size) }, (_, step) => {
    const block = pcm.subarray(step * size, (step + 1) * size)
    let sum = 0
    for (const sample of block) sum += sample * sample
    return Math.sqrt(sum / block.length) / 0x8000
  })
}
