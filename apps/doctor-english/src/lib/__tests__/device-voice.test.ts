import { afterEach, beforeEach, expect, it, vi } from "vitest"

class Utterance {
  volume = 1
  onstart?: () => void
  onend?: () => void
  readonly text: string
  constructor(text: string) {
    this.text = text
  }
}

/** Like Safari: deaf until spoken to from a tap, and lossy right after a cancel(). */
function fakeSafari() {
  let isAllowed = false
  let cancelledAt = -Infinity
  const synthesis = {
    isInTap: false,
    speaking: false,
    pending: false,
    heard: [] as string[],
    cancel() {
      cancelledAt = performance.now()
      synthesis.speaking = false
    },
    speak(utterance: Utterance) {
      isAllowed ||= synthesis.isInTap
      if (!isAllowed || performance.now() - cancelledAt < 100) return
      synthesis.speaking = true
      setTimeout(() => {
        if (utterance.volume > 0) synthesis.heard.push(utterance.text)
        utterance.onstart?.()
        synthesis.speaking = false
        utterance.onend?.()
      }, 50)
    },
  }
  return synthesis
}

let safari: ReturnType<typeof fakeSafari>

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetModules()
  safari = fakeSafari()
  vi.stubGlobal("speechSynthesis", safari)
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it("speaks long after the tap that unlocked it", async () => {
  const { speakWithDevice, unlockDeviceVoice } = await import("../audio/device-voice.ts")
  safari.isInTap = true
  unlockDeviceVoice()
  safari.isInTap = false
  await vi.advanceTimersByTimeAsync(5000)
  const spoken = speakWithDevice("Hello.")
  await vi.advanceTimersByTimeAsync(3000)
  await spoken
  expect(safari.heard).toEqual(["Hello."])
})

it("speaks a line that cuts another one off", async () => {
  const { speakWithDevice, unlockDeviceVoice } = await import("../audio/device-voice.ts")
  safari.isInTap = true
  unlockDeviceVoice()
  safari.isInTap = false
  const spoken = speakWithDevice("Hello.")
  await vi.advanceTimersByTimeAsync(3000)
  await spoken
  expect(safari.heard).toEqual(["Hello."])
})

it("rejects when the phone refuses to speak", async () => {
  const { speakWithDevice } = await import("../audio/device-voice.ts")
  const failure = speakWithDevice("Hello.").catch((error: unknown) => error)
  await vi.advanceTimersByTimeAsync(3000)
  expect(await failure).toMatchObject({ message: "The device voice did not start" })
})
