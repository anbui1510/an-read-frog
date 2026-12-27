import { listen, type OnFrame } from "./listen.ts"
import { concatPcm16, floatToPcm16 } from "./pcm.ts"
import { SpeechDetector } from "./speech-detector.ts"

export interface RecordedTurn {
  /** 16 kHz, from just before the first word to just after the last. */
  pcm: Int16Array
  /** From the start of the learner's turn to the first word. */
  delayMs: number
  speakingMs: number
}

export interface TurnOptions {
  onFrame: OnFrame
  /** When the learner's turn began, on the performance.now() clock. */
  fromMs: number
  /** Gives up when nothing has been said by then. */
  waitMs: number
  /** Stops listening then, even in the middle of a word. */
  maxMs: number
  /** Silence that means the learner is done. */
  silenceMs: number
  signal: AbortSignal
  /** Gets the delay when speech begins, and null when it turns out to be only a noise. */
  onSpeaking?: (delayMs: number | null) => void
}

/** The room keeps ringing for a moment after the loudspeaker stops. */
const ECHO_TAIL_MS = 150
/** A cough or a knock. "Yes." takes longer. */
const MIN_TURN_MS = 250
const MARGIN_MS = 300

/** Listens for one spoken turn. Resolves to null when the learner says nothing in time. */
export function recordTurn(options: TurnOptions): Promise<RecordedTurn | null> {
  const { fromMs, waitMs, maxMs, silenceMs, onSpeaking } = options
  const detector = new SpeechDetector({ minSilenceMs: silenceMs })
  let kept: { at: number; pcm: Int16Array }[] = []
  let startedAt: number | null = null

  const cut = (startMs: number, endMs: number): RecordedTurn => ({
    pcm: concatPcm16(
      kept
        .filter(({ at }) => at >= startMs - MARGIN_MS && at <= endMs + MARGIN_MS)
        .map(({ pcm }) => pcm),
    ),
    delayMs: Math.max(0, startMs - fromMs),
    speakingMs: endMs - startMs,
  })

  return listen<RecordedTurn | null>(
    options.onFrame,
    options.signal,
    ({ samples, level, at }, finish) => {
      if (at < fromMs + ECHO_TAIL_MS) return
      kept.push({ at, pcm: floatToPcm16(samples) })
      const event = detector.push(level, at)
      if (event?.type === "start") {
        startedAt = event.at
        onSpeaking?.(Math.max(0, event.at - fromMs))
      }
      if (event?.type === "end" && startedAt !== null) {
        if (event.at - startedAt >= MIN_TURN_MS) {
          finish(cut(startedAt, event.at))
          return
        }
        startedAt = null
        onSpeaking?.(null)
      }
      const elapsed = at - fromMs
      if (startedAt === null) {
        // Enough to reach back to a first word the detector has yet to report.
        kept = kept.filter((chunk) => chunk.at >= at - MARGIN_MS * 2)
        if (elapsed >= waitMs) finish(null)
      } else if (elapsed >= maxMs) {
        finish(cut(startedAt, at))
      }
    },
  )
}
