import type { DrillTools } from "./use-drill.ts"
import { useCallback, useEffect, useRef, useState } from "react"
import { useApp } from "../app-context.ts"
import { audioSession } from "./audio/audio-session.ts"
import { hasDeviceVoice, unlockDeviceVoice } from "./audio/device-voice.ts"
import { describeError } from "./describe-error.ts"
import { readAloud, type ReadAloudResult } from "./read-aloud.ts"
import { loadSpokenLine } from "./spoken-line.ts"

/** Gets the sound of a line in the chosen voice. Null when the key has no speech model. */
function useLoadLine() {
  const { settings, chosenModels, getClient } = useApp()
  const models = chosenModels?.speech
  const { voice } = settings
  const load = useCallback(
    (text: string) => loadSpokenLine({ getClient, models: models!, voice, text }),
    [getClient, models, voice],
  )
  return models?.length ? load : null
}

/** Reads lines aloud, one at a time. `speak` is null when nothing here can. */
export function useSpeakLine() {
  const load = useLoadLine()
  const [activeLine, setActiveLine] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  const speak = useCallback(
    async (text: string) => {
      request.current?.abort()
      const controller = new AbortController()
      const { signal } = controller
      request.current = controller
      setError(null)
      setActiveLine(text)
      unlockDeviceVoice()
      try {
        // Before anything else is awaited: Safari starts audio only straight from the tap.
        const player = await audioSession.getPlayer()
        await readAloud({ player, text, load, signal })
      } catch (failure) {
        if (!signal.aborted) setError(describeError(failure))
      } finally {
        if (!signal.aborted) setActiveLine(null)
      }
    },
    [load],
  )

  return { speak: load || hasDeviceVoice ? speak : null, activeLine, error }
}

/** Reads the lines of a drill, which goes on in writing when nothing can read them. */
export function useDrillVoice() {
  const load = useLoadLine()
  const [note, setNote] = useState<string | null>(null)

  /** Resolves to null when the line could not be read. */
  const read = useCallback(
    async (
      text: string,
      { player, signal, isSlow }: DrillTools & { isSlow?: boolean },
    ): Promise<ReadAloudResult | null> => {
      try {
        const result = await readAloud({ player, text, load, isSlow, signal })
        if (result.line) setNote(null)
        else setNote(`Đang dùng giọng đọc của máy. ${describeFailure(result.failure)}`)
        return result
      } catch (failure) {
        if (signal.aborted) throw failure
        setNote(`Không đọc thành tiếng được nên app hiện chữ. ${describeFailure(failure)}`)
        return null
      }
    },
    [load],
  )

  /** Fetches the next line early, so it is there when its turn comes. */
  const prepare = useCallback(
    (text: string | undefined) => {
      // A failure shows when the line is read.
      if (text) load?.(text).catch(() => {})
    },
    [load],
  )

  return { read, prepare, note }
}

function describeFailure(failure: unknown): string {
  return failure === null ? "Key này không có giọng đọc của Gemini." : describeError(failure)
}
