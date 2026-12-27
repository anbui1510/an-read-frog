import { useCallback, useEffect, useRef, useState } from "react"
import { useApp } from "../app-context.ts"
import { audioSession } from "./audio/audio-session.ts"
import { describeGeminiError } from "./gemini/client.ts"
import { speakLine, type SpokenLine } from "./gemini/speech.ts"

// Lines are asked for again and again while they are being learned.
const spokenLines = new Map<string, SpokenLine>()

/** Reads lines aloud, one at a time. `null` when the key has no speech model. */
export function useSpeakLine() {
  const { settings, chosenModels, getClient } = useApp()
  const [activeLine, setActiveLine] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const latest = useRef(0)
  const model = chosenModels?.speech ?? null
  const { voice } = settings

  useEffect(
    () => () => {
      latest.current++
    },
    [],
  )

  const speak = useCallback(
    async (text: string) => {
      if (!model) return
      const request = ++latest.current
      setError(null)
      setActiveLine(text)
      try {
        // Before anything else is awaited: Safari starts audio only straight from the tap.
        const player = await audioSession.getPlayer()
        const key = `${model}|${voice}|${text}`
        const line =
          spokenLines.get(key) ??
          (await speakLine({ client: await getClient(), model, voice, text }))
        spokenLines.set(key, line)
        if (request !== latest.current) return
        await player.playOnce(line.pcm, line.sampleRate)
      } catch (failure) {
        if (request === latest.current) setError(describeGeminiError(failure))
      } finally {
        if (request === latest.current) setActiveLine(null)
      }
    },
    [getClient, model, voice],
  )

  return { speak: model ? speak : null, activeLine, error }
}
