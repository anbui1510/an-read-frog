import { AudioError, type MicFrame } from "./audio-session.ts"

export type OnFrame = (listener: (frame: MicFrame) => void) => () => void

/** A phone call can take the microphone without a word; the sound just stops coming. */
const STALLED_MS = 2500

/**
 * Passes the microphone on until `handle` calls `finish`. Rejects when the signal aborts or the
 * microphone goes dead.
 */
export function listen<Result>(
  onFrame: OnFrame,
  signal: AbortSignal,
  handle: (frame: MicFrame, finish: (result: Result) => void) => void,
): Promise<Result> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason as Error)
      return
    }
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
    const fail = (error: Error) => {
      stop()
      reject(error)
    }
    const abort = () => fail(signal.reason as Error)
    const stopFrames = onFrame((frame) => {
      hasSound = true
      handle(frame, (result) => {
        stop()
        resolve(result)
      })
    })
    signal.addEventListener("abort", abort, { once: true })
  })
}
