import type { SpeechSegment } from "./turn-timing.ts"
import { listen, type OnFrame } from "./listen.ts"
import { concatPcm16, floatToPcm16 } from "./pcm.ts"
import { SpeechDetector } from "./speech-detector.ts"

export interface RecordedTalk {
  /** The whole talk with its pauses, at 16 kHz. */
  pcm: Int16Array
  segments: SpeechSegment[]
  durationMs: number
}

export interface TalkProgress {
  /** With the stretch still being spoken, so it can be drawn as it grows. */
  segments: SpeechSegment[]
  elapsedMs: number
  /** Null while the learner is speaking. */
  quietMs: number | null
}

/** Records one long talk until the time is up or `isDone` says so. */
export function recordTalk(options: {
  onFrame: OnFrame
  maxMs: number
  signal: AbortSignal
  isDone: () => boolean
  onProgress: (progress: TalkProgress) => void
}): Promise<RecordedTalk> {
  const { maxMs, isDone, onProgress } = options
  const detector = new SpeechDetector()
  const chunks: Int16Array[] = []
  const segments: SpeechSegment[] = []
  let fromMs: number | null = null
  let speakingSince: number | null = null
  let lastSoundMs = 0

  return listen<RecordedTalk>(options.onFrame, options.signal, ({ samples, level, at }, finish) => {
    fromMs ??= at
    const now = at - fromMs
    chunks.push(floatToPcm16(samples))
    const event = detector.push(level, now)
    if (event?.type === "start") speakingSince = event.at
    if (event?.type === "end" && speakingSince !== null) {
      segments.push({ who: "you", startMs: speakingSince, endMs: event.at })
      lastSoundMs = event.at
      speakingSince = null
    }
    if (now >= maxMs || isDone()) {
      const last = detector.flush(now)
      if (last && speakingSince !== null) {
        segments.push({ who: "you", startMs: speakingSince, endMs: last.at })
      }
      finish({ pcm: concatPcm16(chunks), segments, durationMs: now })
      return
    }
    onProgress({
      segments:
        speakingSince === null
          ? [...segments]
          : [...segments, { who: "you", startMs: speakingSince, endMs: now }],
      elapsedMs: now,
      quietMs: speakingSince === null ? now - lastSoundMs : null,
    })
  })
}
