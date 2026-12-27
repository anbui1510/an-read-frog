import { listLongPauses, type SpeechSegment } from "../lib/audio/turn-timing.ts"
import { PaperGrid } from "./paper-grid.tsx"

const ROW_MS = 30_000
const WIDTH = 360
const ROW_HEIGHT = 36
const PER_SECOND = WIDTH / 30

interface Bar {
  key: string
  row: number
  startMs: number
  endMs: number
  kind: "them" | "you" | "wait"
}

/** The whole conversation at a glance, half a minute to a row: who spoke, and each wait. */
export function SessionStrip({
  segments,
  durationMs,
  showPauses = false,
  penMs,
}: {
  segments: SpeechSegment[]
  durationMs: number
  /** Marks long pauses within the learner's own speech, for a talk given alone. */
  showPauses?: boolean
  /** Where the pen is, while the strip is still being written. */
  penMs?: number
}) {
  const rows = Math.max(1, Math.ceil(durationMs / ROW_MS))
  const bars: Bar[] = segments.flatMap((segment, index) => {
    const previous = segments[index - 1]
    const own = splitByRow(segment.startMs, segment.endMs, segment.who, `s${index}`)
    if (segment.who !== "you" || previous?.who !== "them" || segment.afterHelp) return own
    return [...splitByRow(previous.endMs, segment.startMs, "wait", `w${index}`), ...own]
  })
  if (showPauses) {
    listLongPauses(segments).forEach(({ startMs, endMs }) => {
      bars.push(...splitByRow(startMs, endMs, "wait", `p${startMs}`))
    })
  }

  return (
    <div className="overflow-hidden border border-(--paper-major)">
      <svg viewBox={`0 0 ${WIDTH} ${rows * ROW_HEIGHT}`} className="block w-full" aria-hidden>
        <PaperGrid width={WIDTH} height={rows * ROW_HEIGHT} secondWidth={PER_SECOND} />
        {bars.map((bar) => {
          const x = ((bar.startMs % ROW_MS) / 1000) * PER_SECOND
          const width = Math.max(1, ((bar.endMs - bar.startMs) / 1000) * PER_SECOND)
          const top = bar.row * ROW_HEIGHT
          if (bar.kind === "wait") {
            return (
              <path
                key={bar.key}
                d={`M ${x} ${top + 13} v 10 M ${x} ${top + 18} h ${width} m 0 -5 v 10`}
                stroke="var(--caliper)"
                strokeWidth={1.5}
                fill="none"
              />
            )
          }
          return (
            <rect
              key={bar.key}
              x={x}
              y={top + (bar.kind === "them" ? 6 : 22)}
              width={width}
              height={8}
              fill={bar.kind === "them" ? "var(--partner)" : "var(--ink)"}
            />
          )
        })}
        {penMs !== undefined && (
          <path
            d={`M ${((penMs % ROW_MS) / 1000) * PER_SECOND} ${Math.floor(penMs / ROW_MS) * ROW_HEIGHT + 4} v ${ROW_HEIGHT - 8}`}
            stroke="var(--ink-soft)"
          />
        )}
      </svg>
    </div>
  )
}

function splitByRow(startMs: number, endMs: number, kind: Bar["kind"], key: string): Bar[] {
  const bars: Bar[] = []
  let start = startMs
  while (start < endMs) {
    const row = Math.floor(start / ROW_MS)
    const end = Math.min(endMs, (row + 1) * ROW_MS)
    bars.push({ key: `${key}-${row}`, row, startMs: start, endMs: end, kind })
    start = end
  }
  return bars
}
