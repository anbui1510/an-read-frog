/**
 * Slows speech down without lowering the voice (WSOLA): short windows are laid out further apart,
 * each taken from where it best continues the one before. A slower playbackRate would lower the
 * pitch, and an <audio> element, which can keep it, needs its own unlocking on iOS.
 */
export function slowDown(pcm: Int16Array, rate: number, sampleRate: number): Int16Array {
  const hop = Math.round(sampleRate * 0.015)
  const size = hop * 2
  const reach = Math.round(sampleRate * 0.01)
  if (rate >= 1 || pcm.length < size + reach) return pcm

  const output = new Float32Array(Math.ceil(pcm.length / rate) + size)
  // Two of these half a window apart add up to one, so loudness stays level.
  const fade = Float32Array.from(
    { length: size },
    (_, index) => 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / size),
  )
  let outputStart = 0
  let continuation = 0
  for (;;) {
    const ideal = Math.round(outputStart * rate)
    const start = outputStart === 0 ? 0 : findBestStart(pcm, continuation, ideal, reach, hop)
    if (start + size > pcm.length) break
    for (let index = 0; index < size; index++) {
      output[outputStart + index]! += pcm[start + index]! * fade[index]!
    }
    continuation = start + hop
    outputStart += hop
  }
  return Int16Array.from(output.subarray(0, outputStart + hop), (sample) =>
    Math.max(-0x8000, Math.min(0x7fff, Math.round(sample))),
  )
}

/** Where, near `ideal`, the wave looks most like what would have come next. */
function findBestStart(
  pcm: Int16Array,
  continuation: number,
  ideal: number,
  reach: number,
  length: number,
): number {
  let best = ideal
  let bestScore = Number.NEGATIVE_INFINITY
  const last = Math.min(ideal + reach, pcm.length - length)
  // Every second sample is close enough to find the match, in a quarter of the time.
  for (let start = Math.max(0, ideal - reach); start <= last; start += 2) {
    let product = 0
    let energy = 1
    for (let index = 0; index < length; index += 2) {
      const sample = pcm[start + index]!
      product += sample * (pcm[continuation + index] ?? 0)
      energy += sample * sample
    }
    const score = product / Math.sqrt(energy)
    if (score > bestScore) {
      bestScore = score
      best = start
    }
  }
  return best
}
