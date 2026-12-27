import type { MicFrame } from "../audio/audio-session.ts"
import { afterEach, describe, expect, it, vi } from "vitest"
import { slowDown } from "../audio/stretch.ts"
import { recordTurn, type TurnOptions } from "../audio/turn-recorder.ts"

const FRAME_MS = 40
const QUIET = 0.002
const LOUD = 0.1

function startTurn(options: Partial<TurnOptions> = {}) {
  let send: (frame: MicFrame) => void = () => {}
  const stopFrames = vi.fn<() => void>(() => {
    send = () => {}
  })
  const onSpeaking = vi.fn<(delayMs: number | null) => void>()
  const result = recordTurn({
    onFrame: (listener) => {
      send = listener
      return stopFrames
    },
    fromMs: 1000,
    waitMs: 5000,
    maxMs: 10_000,
    silenceMs: 800,
    signal: new AbortController().signal,
    onSpeaking,
    ...options,
  })
  let at = 1000
  const hear = (level: number, ms: number) => {
    for (const end = at + ms; at < end; at += FRAME_MS) {
      send({ samples: new Float32Array(16 * FRAME_MS).fill(level), level, at })
    }
  }
  return { result, hear, stopFrames, onSpeaking }
}

describe("recordTurn", () => {
  afterEach(() => vi.useRealTimers())

  it("measures the wait and keeps only the speech", async () => {
    const { result, hear, stopFrames, onSpeaking } = startTurn()
    hear(QUIET, 1200)
    hear(LOUD, 2000)
    hear(QUIET, 1000)
    const turn = await result
    expect(turn).toMatchObject({ delayMs: 1200, speakingMs: 2000 })
    const keptMs = turn!.pcm.length / 16
    expect(keptMs).toBeGreaterThan(2400)
    expect(keptMs).toBeLessThan(2800)
    expect(onSpeaking.mock.calls).toEqual([[1200]])
    expect(stopFrames).toHaveBeenCalledOnce()
  })

  it("gives up when nobody speaks", async () => {
    const { result, hear, stopFrames } = startTurn()
    hear(QUIET, 5200)
    expect(await result).toBeNull()
    expect(stopFrames).toHaveBeenCalledOnce()
  })

  it("takes neither the ringing loudspeaker nor a knock for an answer", async () => {
    const { result, hear, onSpeaking } = startTurn()
    hear(LOUD, 120)
    hear(QUIET, 1000)
    hear(LOUD, 200)
    hear(QUIET, 1480)
    hear(LOUD, 1000)
    hear(QUIET, 1000)
    expect(await result).toMatchObject({ delayMs: 2800, speakingMs: 1000 })
    expect(onSpeaking.mock.calls).toEqual([[1120], [null], [2800]])
  })

  it("stops a speaker who goes on and on", async () => {
    const { result, hear } = startTurn()
    hear(QUIET, 400)
    hear(LOUD, 10_000)
    expect((await result)!.speakingMs).toBe(9600)
  })

  it("ends when the screen closes, or when the microphone goes dead", async () => {
    const controller = new AbortController()
    const left = startTurn({ signal: controller.signal })
    controller.abort()
    await expect(left.result).rejects.toThrow("abort")
    expect(left.stopFrames).toHaveBeenCalledOnce()

    vi.useFakeTimers()
    const dead = startTurn()
    const failure = dead.result.catch((error: unknown) => error)
    dead.hear(QUIET, 400)
    await vi.advanceTimersByTimeAsync(6000)
    expect(await failure).toMatchObject({ code: "mic-busy" })
  })
})

describe("slowDown", () => {
  const RATE = 24_000
  const tone = Int16Array.from(
    { length: RATE },
    (_, index) => 10_000 * Math.sin((2 * Math.PI * 220 * index) / RATE),
  )

  it("makes speech longer without lowering it", () => {
    const slow = slowDown(tone, 0.75, RATE)
    expect(slow.length / tone.length).toBeCloseTo(1 / 0.75, 1)
    const seconds = slow.length / RATE
    const crossings = slow.filter(
      (sample, index) => index > 0 && slow[index - 1]! < 0 && sample >= 0,
    )
    expect(crossings.length / seconds).toBeGreaterThan(210)
    expect(crossings.length / seconds).toBeLessThan(228)
  })

  it("keeps the loudness level", () => {
    const slow = slowDown(tone, 0.75, RATE)
    const middle = slow.subarray(2000, slow.length - 2000)
    for (let start = 0; start + 600 < middle.length; start += 600) {
      const peak = Math.max(...middle.subarray(start, start + 600))
      expect(peak).toBeGreaterThan(9000)
      expect(peak).toBeLessThan(10_500)
    }
  })

  it("leaves normal speed and very short sounds as they are", () => {
    expect(slowDown(tone, 1, RATE)).toBe(tone)
    const click = tone.slice(0, 100)
    expect(slowDown(click, 0.75, RATE)).toBe(click)
  })
})
