import type { SpeechPlayer } from "./audio/player.ts"
import type { SpokenLine } from "./gemini/speech.ts"
import { speakWithDevice } from "./audio/device-voice.ts"
import { slowDown } from "./audio/stretch.ts"

const SLOW_RATE = 0.75

export interface ReadAloudResult {
  /** The sound that was played, or null when the phone's own voice read the line. */
  line: SpokenLine | null
  /** Why Gemini's voice was not used. */
  failure: unknown
}

/** Reads a line in Gemini's voice, or in the phone's own when that cannot be had. */
export async function readAloud(options: {
  player: SpeechPlayer
  text: string
  /** Null when the key has no speech model. */
  load: ((text: string) => Promise<SpokenLine>) | null
  isSlow?: boolean
  signal: AbortSignal
}): Promise<ReadAloudResult> {
  const { player, text, load, isSlow = false, signal } = options
  let failure: unknown = null
  const line = await load?.(text).catch((error: unknown) => {
    failure = error
    return null
  })
  signal.throwIfAborted()
  if (line) {
    await playLine(player, line, { isSlow, signal })
    return { line, failure: null }
  }
  try {
    await speakWithDevice(text, { rate: isSlow ? SLOW_RATE : 1, signal })
  } catch (error) {
    throw failure ?? error
  }
  signal.throwIfAborted()
  return { line: null, failure }
}

export async function playLine(
  player: SpeechPlayer,
  { pcm, sampleRate }: SpokenLine,
  { isSlow = false, signal }: { isSlow?: boolean; signal: AbortSignal },
): Promise<void> {
  const stop = () => player.stop()
  signal.addEventListener("abort", stop, { once: true })
  try {
    await player.playOnce(isSlow ? slowDown(pcm, SLOW_RATE, sampleRate) : pcm, sampleRate)
  } finally {
    signal.removeEventListener("abort", stop)
  }
  signal.throwIfAborted()
}
