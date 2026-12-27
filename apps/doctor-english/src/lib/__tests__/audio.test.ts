import { describe, expect, it } from "vitest"
import {
  base64ToPcm16,
  concatPcm16,
  Downsampler,
  encodeWav,
  floatToPcm16,
  pcm16ToBase64,
} from "../audio/pcm.ts"
import { SpeechDetector } from "../audio/speech-detector.ts"
import { computeTimingStats, listResponseDelays } from "../audio/turn-timing.ts"

describe("Downsampler", () => {
  it.each([48_000, 44_100, 24_000, 16_000, 8000])("turns %i Hz into 16 kHz", (rate) => {
    const downsampler = new Downsampler(rate)
    const tone = Float32Array.from({ length: rate }, (_, index) =>
      Math.sin((2 * Math.PI * 440 * index) / rate),
    )
    const output: number[] = []
    for (let offset = 0; offset < tone.length; offset += 2048) {
      output.push(...downsampler.process(tone.slice(offset, offset + 2048)))
    }
    expect(Math.abs(output.length - 16_000)).toBeLessThan(10)
    // 440 Hz rises through zero 440 times a second; a click at a join would add crossings.
    const crossings = output.filter(
      (sample, index) => index > 0 && output[index - 1]! < 0 && sample >= 0,
    )
    expect(Math.abs(crossings.length - 440)).toBeLessThanOrEqual(1)
  })
})

it("carries PCM through base64 and into a WAV file", () => {
  const pcm = floatToPcm16(Float32Array.from([0, 0.5, -1, 2]))
  expect([...pcm]).toEqual([0, 16_383, -32_768, 32_767])
  expect([...base64ToPcm16(pcm16ToBase64(pcm))]).toEqual([...pcm])
  expect([...concatPcm16([pcm, pcm])]).toEqual([...pcm, ...pcm])

  const wav = encodeWav(pcm)
  expect(new TextDecoder().decode(wav.slice(0, 4))).toBe("RIFF")
  expect(new DataView(wav.buffer).getUint32(40, true)).toBe(8)
  expect(wav.length).toBe(52)
})

describe("SpeechDetector", () => {
  const run = (levels: [level: number, ms: number][]) => {
    const detector = new SpeechDetector({ minSpeechMs: 120, minSilenceMs: 700 })
    const events = []
    let at = 0
    for (const [level, ms] of levels) {
      for (const end = at + ms; at < end; at += 40) {
        const event = detector.push(level, at)
        if (event) events.push(event)
      }
    }
    return { events, detector, at }
  }

  it("dates speech from its first sound and ends it at the last", () => {
    const { events } = run([
      [0.002, 400],
      [0.1, 1000],
      [0.002, 1000],
    ])
    expect(events).toEqual([
      { type: "start", at: 400 },
      { type: "end", at: 1400 },
    ])
  })

  it("ignores a click and keeps a sentence with a pause in it whole", () => {
    const { events } = run([
      [0.002, 400],
      [0.2, 40],
      [0.002, 400],
      [0.1, 800],
      [0.002, 400],
      [0.1, 800],
    ])
    expect(events).toEqual([{ type: "start", at: 840 }])
  })

  it("closes speech that is still going", () => {
    const { detector, at } = run([[0.1, 400]])
    expect(detector.flush(at)).toEqual({ type: "end", at })
    expect(detector.flush(at)).toBeNull()
  })
})

describe("turn timing", () => {
  it("measures the wait before each reply, leaving out help and interruptions", () => {
    const segments = [
      { who: "them" as const, startMs: 0, endMs: 2000 },
      { who: "you" as const, startMs: 5000, endMs: 8000 },
      // The same reply going on after a pause is not a new wait.
      { who: "you" as const, startMs: 9500, endMs: 11_000 },
      { who: "them" as const, startMs: 12_000, endMs: 14_000 },
      { who: "you" as const, startMs: 15_000, endMs: 18_000 },
      { who: "them" as const, startMs: 19_000, endMs: 20_000 },
      { who: "you" as const, startMs: 32_000, endMs: 33_000, afterHelp: true },
      { who: "them" as const, startMs: 34_000, endMs: 36_000 },
      { who: "you" as const, startMs: 35_500, endMs: 37_000 },
    ]
    expect(listResponseDelays(segments)).toEqual([3000, 1000, 0])
    expect(computeTimingStats(segments, 20)).toEqual({
      responseDelaysMs: [3000, 1000, 0],
      medianDelayMs: 1000,
      speakingMs: 10_000,
      wordsPerMinute: 120,
    })
  })

  it("gives no speaking rate for a few seconds of speech", () => {
    const segments = [{ who: "you" as const, startMs: 0, endMs: 2000 }]
    expect(computeTimingStats(segments, 9)).toMatchObject({
      wordsPerMinute: null,
      medianDelayMs: null,
    })
  })
})
