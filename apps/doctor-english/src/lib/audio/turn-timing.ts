export interface SpeechSegment {
  who: "them" | "you"
  startMs: number
  endMs: number
  /** Whether the learner was looking for help just before this, so the wait is not theirs. */
  afterHelp?: boolean
}

export interface TimingStats {
  /** One wait per reply, in ms: from the end of their line to the start of yours. */
  responseDelaysMs: number[]
  medianDelayMs: number | null
  speakingMs: number
  wordsPerMinute: number | null
}

export function listResponseDelays(segments: SpeechSegment[]): number[] {
  const delays: number[] = []
  const ordered = segments.toSorted((a, b) => a.startMs - b.startMs)
  ordered.forEach((segment, index) => {
    const previous = ordered[index - 1]
    if (segment.who !== "you" || previous?.who !== "them" || segment.afterHelp) return
    // Speaking over them means there was no wait at all.
    delays.push(Math.max(0, segment.startMs - previous.endMs))
  })
  return delays
}

/** Longer than it takes to breathe or to look for a word. */
export const LONG_PAUSE_MS = 2000

/** Where a talk came to a stop, from its first word to its last. */
export function listLongPauses(segments: SpeechSegment[]): { startMs: number; endMs: number }[] {
  return segments.flatMap((segment, index) => {
    const previous = segments[index - 1]
    const isLong = previous && segment.startMs - previous.endMs >= LONG_PAUSE_MS
    return isLong ? [{ startMs: previous.endMs, endMs: segment.startMs }] : []
  })
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = values.toSorted((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

export function computeTimingStats(segments: SpeechSegment[], learnerWords: number): TimingStats {
  const responseDelaysMs = listResponseDelays(segments)
  const speakingMs = segments
    .filter((segment) => segment.who === "you")
    .reduce((total, segment) => total + segment.endMs - segment.startMs, 0)
  return {
    responseDelaysMs,
    medianDelayMs: median(responseDelaysMs),
    speakingMs,
    // A rate from a few seconds of speech swings too much to mean anything.
    wordsPerMinute: speakingMs >= 5000 ? Math.round(learnerWords / (speakingMs / 60_000)) : null,
  }
}
