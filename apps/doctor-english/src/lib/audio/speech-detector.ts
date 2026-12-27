export interface SpeechDetectorOptions {
  /** Sound shorter than this is a click or a breath. */
  minSpeechMs?: number
  /** Silence shorter than this is a pause inside a sentence. */
  minSilenceMs?: number
}

export type SpeechEvent = { type: "start"; at: number } | { type: "end"; at: number }

/** Finds when the learner starts and stops speaking from loudness alone, on this device. */
export class SpeechDetector {
  private noiseFloor = 0.004
  private loudSince: number | null = null
  private quietSince: number | null = null
  private speaking = false
  private readonly minSpeechMs: number
  private readonly minSilenceMs: number

  constructor({ minSpeechMs = 120, minSilenceMs = 700 }: SpeechDetectorOptions = {}) {
    this.minSpeechMs = minSpeechMs
    this.minSilenceMs = minSilenceMs
  }

  /** `at` is the time, in ms, at which the measured block began. */
  push(level: number, at: number): SpeechEvent | null {
    const isLoud = level > Math.max(0.01, this.noiseFloor * 3)
    if (!isLoud) {
      // Follow a quieter room at once and a noisier one slowly, so speech does not raise it.
      this.noiseFloor += (level - this.noiseFloor) * (level < this.noiseFloor ? 0.5 : 0.05)
    }

    if (!this.speaking) {
      if (!isLoud) {
        this.loudSince = null
        return null
      }
      this.loudSince ??= at
      if (at - this.loudSince < this.minSpeechMs) return null
      this.speaking = true
      this.quietSince = null
      return { type: "start", at: this.loudSince }
    }

    if (isLoud) {
      this.quietSince = null
      return null
    }
    this.quietSince ??= at
    if (at - this.quietSince < this.minSilenceMs) return null
    return this.end(this.quietSince)
  }

  /** Closes speech that is still going, for example when the conversation stops. */
  flush(at: number): SpeechEvent | null {
    return this.speaking ? this.end(this.quietSince ?? at) : null
  }

  private end(at: number): SpeechEvent {
    this.speaking = false
    this.loudSince = null
    this.quietSince = null
    return { type: "end", at }
  }
}
