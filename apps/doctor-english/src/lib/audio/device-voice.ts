/** iOS drops an utterance nobody holds on to, and then never says that it ended. */
let current: SpeechSynthesisUtterance | null = null

export const hasDeviceVoice = "speechSynthesis" in globalThis

/**
 * Reads a line with the phone's own voice: plainer than Gemini's, but it works without a network
 * and has no quota. Rejects when the phone stays silent.
 */
export function speakWithDevice(
  text: string,
  { rate = 1, signal }: { rate?: number; signal?: AbortSignal } = {},
): Promise<void> {
  if (!hasDeviceVoice) return Promise.reject(new Error("This device has no voice of its own"))
  return new Promise((resolve, reject) => {
    const utterance = new SpeechSynthesisUtterance(text)
    current = utterance
    utterance.lang = "en-US"
    utterance.rate = rate
    const settle = (error?: Error) => {
      clearTimeout(timer)
      signal?.removeEventListener("abort", stop)
      if (current === utterance) current = null
      if (error) reject(error)
      else resolve()
    }
    const stop = () => {
      speechSynthesis.cancel()
      settle()
    }
    // Safari says nothing when it refuses to speak, and at times nothing when it has finished.
    let timer = setTimeout(() => {
      speechSynthesis.cancel()
      settle(new Error("The device voice did not start"))
    }, 1500)
    utterance.onstart = () => {
      clearTimeout(timer)
      timer = setTimeout(settle, 2000 + (text.length * 120) / rate)
    }
    utterance.onend = () => settle()
    utterance.onerror = () => settle(new Error("The device voice failed"))
    signal?.addEventListener("abort", stop, { once: true })
    speechSynthesis.cancel()
    speechSynthesis.speak(utterance)
  })
}
