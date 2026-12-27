import { useCallback, useEffect, useRef, useState } from "react"
import { describeGeminiError } from "./gemini/client.ts"

/**
 * Asks Gemini for something as soon as the screen opens, and again on `retry`. Null leaves it
 * unasked.
 */
export function useRequest<Value>(request: ((signal: AbortSignal) => Promise<Value>) | null) {
  const [state, setState] = useState<{ value: Value | null; error: string | null }>({
    value: null,
    error: null,
  })
  const latest = useRef(request)
  const running = useRef<AbortController | null>(null)
  const canAsk = request !== null
  useEffect(() => {
    latest.current = request
  })

  const ask = useCallback(() => {
    running.current?.abort()
    const controller = new AbortController()
    running.current = controller
    const { signal } = controller
    latest.current?.(signal).then(
      (value) => signal.aborted || setState({ value, error: null }),
      (error: unknown) =>
        signal.aborted || setState({ value: null, error: describeGeminiError(error) }),
    )
  }, [])
  useEffect(() => {
    if (canAsk) ask()
    return () => running.current?.abort()
  }, [canAsk, ask])

  const retry = useCallback(() => {
    setState({ value: null, error: null })
    ask()
  }, [ask])
  return { ...state, retry }
}
