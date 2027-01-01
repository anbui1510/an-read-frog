/** iOS drops an utterance nobody holds on to, and then never says that it ended. */
let current: SpeechSynthesisUtterance | null = null

export const hasDeviceVoice = "speechSynthesis" in globalThis

/** Safari can lose an utterance, or its events, when it is spoken right after a cancel(). */
const CANCEL_GAP_MS = 150
let cancelledAt = -Infinity
let isUnlocked = false

function cancelSpeech() {
  speechSynthesis.cancel()
  cancelledAt = performance.now()
}

/**
 * Call straight from a tap, before anything is awaited. iOS ignores speak() until one call has
 * come from a tap, and by the time Gemini has failed the tap is long over.
 */
export function unlockDeviceVoice() {
  if (!hasDeviceVoice || isUnlocked) return
  isUnlocked = true
  const silence = new SpeechSynthesisUtterance(" ")
  silence.volume = 0
  speechSynthesis.speak(silence)
}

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
      cancelSpeech()
      settle()
    }
    let timer: ReturnType<typeof setTimeout>
    const start = () => {
      // Safari says nothing when it refuses to speak, and at times nothing when it has finished.
      timer = setTimeout(() => {
        cancelSpeech()
        settle(new Error("The device voice did not start"))
      }, 2500)
      speechSynthesis.speak(utterance)
    }
    utterance.onstart = () => {
      clearTimeout(timer)
      timer = setTimeout(settle, 2000 + (text.length * 120) / rate)
    }
    utterance.onend = () => settle()
    utterance.onerror = () => settle(new Error("The device voice failed"))
    signal?.addEventListener("abort", stop, { once: true })
    if (speechSynthesis.speaking || speechSynthesis.pending) cancelSpeech()
    const gap = cancelledAt + CANCEL_GAP_MS - performance.now()
    if (gap > 0) timer = setTimeout(start, gap)
    else start()
  })
}
