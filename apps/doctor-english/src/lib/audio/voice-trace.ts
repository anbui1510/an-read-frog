export const TRACE_STEP_MS = 25

export interface TraceSample {
  atMs: number
  level: number
}

type Voice = "them" | "you"

/** Recent loudness of both voices, for the strip on the live screen. */
export class VoiceTrace {
  private readonly samples: Record<Voice, TraceSample[]> = { them: [], you: [] }

  push(who: Voice, atMs: number, level: number) {
    this.samples[who].push({ atMs, level })
  }

  dropAfter(who: Voice, atMs: number) {
    this.samples[who] = this.samples[who].filter((sample) => sample.atMs <= atMs)
  }

  /** What was heard between the two times. Anything older is let go. */
  read(who: Voice, fromMs: number, toMs: number): TraceSample[] {
    const kept = this.samples[who].filter((sample) => sample.atMs > fromMs)
    this.samples[who] = kept
    return kept.filter((sample) => sample.atMs <= toMs)
  }
}
