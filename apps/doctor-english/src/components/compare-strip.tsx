import type { SpokenLine } from "../lib/gemini/speech.ts"
import { useEffect, useMemo, useState } from "react"
import { audioSession } from "../lib/audio/audio-session.ts"
import { readEnvelope } from "../lib/audio/envelope.ts"
import { TRACE_STEP_MS } from "../lib/audio/voice-trace.ts"
import { PaperGrid } from "./paper-grid.tsx"

const WIDTH = 360
const HEIGHT = 112
const LANES = { model: 30, own: 82 } as const
const LANE_HEIGHT = 22
const SHORTEST_SECONDS = 4

/**
 * The line as it was read, and as the learner said it, on the same paper: where the pauses fall
 * and how long each one takes can be compared at a glance.
 */
export function CompareStrip({
  model,
  own,
  isListening,
}: {
  model: SpokenLine | null
  own: SpokenLine | null
  /** Draws the microphone in the learner's lane as they speak. */
  isListening: boolean
}) {
  const modelLevels = useMemo(
    () => (model ? readEnvelope(model.pcm, model.sampleRate) : []),
    [model],
  )
  const ownLevels = useMemo(() => (own ? readEnvelope(own.pcm, own.sampleRate) : []), [own])
  const steps = Math.max(
    (SHORTEST_SECONDS * 1000) / TRACE_STEP_MS,
    modelLevels.length * 1.4,
    ownLevels.length,
  )
  const seconds = Math.ceil((steps * TRACE_STEP_MS) / 1000)
  const stepWidth = (WIDTH / seconds / 1000) * TRACE_STEP_MS

  return (
    <div className="-mx-5 overflow-hidden border-y border-(--paper-major)">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="block w-full" aria-hidden>
        <PaperGrid width={WIDTH} height={HEIGHT} secondWidth={WIDTH / seconds} />
        <Voice levels={modelLevels} lane="model" stepWidth={stepWidth} />
        {isListening ? (
          <LiveVoice stepWidth={stepWidth} />
        ) : (
          <Voice levels={ownLevels} lane="own" stepWidth={stepWidth} />
        )}
      </svg>
    </div>
  )
}

function Voice({
  levels,
  lane,
  stepWidth,
}: {
  levels: number[]
  lane: keyof typeof LANES
  stepWidth: number
}) {
  // A synthetic voice and a phone microphone differ in loudness; the shape is what counts.
  const peak = Math.max(0.05, ...levels)
  const points = levels.map((level, step) => {
    const height = (level / peak) ** 0.7 * LANE_HEIGHT * (step % 2 === 0 ? -1 : 1)
    return `${(step * stepWidth).toFixed(1)} ${(LANES[lane] + height).toFixed(1)}`
  })
  return (
    <path
      d={points.length > 0 ? `M ${points.join(" L ")}` : `M 0 ${LANES[lane]} H ${WIDTH}`}
      fill="none"
      stroke={lane === "model" ? "var(--partner)" : "var(--ink)"}
      strokeWidth={points.length > 0 ? 1.25 : 0.75}
      strokeLinejoin="round"
    />
  )
}

function LiveVoice({ stepWidth }: { stepWidth: number }) {
  const [levels, setLevels] = useState<number[]>([])
  useEffect(
    () =>
      audioSession.onFrame(({ samples, level }) => {
        const steps = Math.max(1, Math.round(samples.length / 16 / TRACE_STEP_MS))
        const capacity = Math.floor(WIDTH / stepWidth)
        setLevels((previous) =>
          [...previous, ...new Array<number>(steps).fill(level)].slice(-capacity),
        )
      }),
    [stepWidth],
  )
  return <Voice levels={levels} lane="own" stepWidth={stepWidth} />
}
