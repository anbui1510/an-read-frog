import { AudioError, type MicFrame } from "./audio-session.ts"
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
  onFrame: (listener: (frame: MicFrame) => void) => () => void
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
/** A phone call can take the microphone without a word; the sound just stops coming. */
const STALLED_MS = 2500

/**
 * Listens for one spoken turn. Resolves to null when the learner says nothing in time, and
 * rejects when the signal aborts or the microphone goes dead.
 */
export function recordTurn(options: TurnOptions): Promise<RecordedTurn | null> {
  const { fromMs, waitMs, maxMs, silenceMs, signal, onSpeaking } = options
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason as Error)
      return
    }
    const detector = new SpeechDetector({ minSilenceMs: silenceMs })
    let kept: { at: number; pcm: Int16Array }[] = []
    let startedAt: number | null = null

    let hasSound = false
    const watchdog = setInterval(() => {
      if (!hasSound) fail(new AudioError("mic-busy"))
      hasSound = false
    }, STALLED_MS)

    const stop = () => {
      clearInterval(watchdog)
      stopFrames()
      signal.removeEventListener("abort", abort)
    }
    const finish = (turn: RecordedTurn | null) => {
      stop()
      resolve(turn)
    }
    const fail = (error: Error) => {
      stop()
      reject(error)
    }
    const abort = () => fail(signal.reason as Error)
    const complete = (startMs: number, endMs: number) =>
      finish({
        pcm: concatPcm16(
          kept
            .filter(({ at }) => at >= startMs - MARGIN_MS && at <= endMs + MARGIN_MS)
            .map(({ pcm }) => pcm),
        ),
        delayMs: Math.max(0, startMs - fromMs),
        speakingMs: endMs - startMs,
      })

    const stopFrames = options.onFrame(({ samples, level, at }) => {
      hasSound = true
      if (at < fromMs + ECHO_TAIL_MS) return
      kept.push({ at, pcm: floatToPcm16(samples) })
      const event = detector.push(level, at)
      if (event?.type === "start") {
        startedAt = event.at
        onSpeaking?.(Math.max(0, event.at - fromMs))
      }
      if (event?.type === "end" && startedAt !== null) {
        if (event.at - startedAt >= MIN_TURN_MS) {
          complete(startedAt, event.at)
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
        complete(startedAt, at)
      }
    })
    signal.addEventListener("abort", abort, { once: true })
  })
}
