import type { SpeechPlayer } from "./audio/player.ts"
import { useCallback, useEffect, useRef, useState } from "react"
import { AudioError, audioSession } from "./audio/audio-session.ts"
import { unlockDeviceVoice } from "./audio/device-voice.ts"
import { describeError } from "./describe-error.ts"
import { useWakeLock } from "./use-wake-lock.ts"

export interface DrillTools {
  player: SpeechPlayer
  signal: AbortSignal
}

/**
 * Runs one stretch of a drill: reading lines aloud and listening to the learner. Leaving the app
 * or the screen ends it. iOS takes the microphone away then and gives it back only after a tap,
 * so the drill waits for one instead of going on by itself.
 */
export function useDrill() {
  const current = useRef<AbortController | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useWakeLock(isRunning)

  useEffect(() => {
    const leave = () => {
      if (document.visibilityState === "hidden") current.current?.abort()
    }
    document.addEventListener("visibilitychange", leave)
    return () => {
      document.removeEventListener("visibilitychange", leave)
      current.current?.abort()
    }
  }, [])

  /** Call from a tap. */
  const run = useCallback(async (work: (tools: DrillTools) => Promise<void>) => {
    current.current?.abort()
    const controller = new AbortController()
    current.current = controller
    const { signal } = controller
    setError(null)
    setIsRunning(true)
    unlockDeviceVoice()
    try {
      await audioSession.openMic()
      const player = await audioSession.getPlayer()
      signal.throwIfAborted()
      await work({ player, signal })
    } catch (failure) {
      if (signal.aborted) return
      // After a phone call the old stream can stay open and silent. The next tap gets a new one.
      if (failure instanceof AudioError) audioSession.closeMic()
      setError(describeError(failure))
    } finally {
      // Another run may have taken over meanwhile.
      if (current.current === controller) setIsRunning(false)
    }
  }, [])

  const stop = useCallback(() => current.current?.abort(), [])

  return { run, stop, isRunning, error }
}
