import type { LiveConversation } from "../lib/gemini/live-session.ts"
import { useEffect, useRef } from "react"
import { TRACE_STEP_MS } from "../lib/audio/voice-trace.ts"
import { formatSeconds } from "./caliper.tsx"

const WINDOW_MS = 10_000
/** The blank ahead of the pen, as on a bedside monitor. */
const GAP_MS = 500
const HEIGHT = 168
const LANES = { them: 44, you: 124 } as const
const CALIPER_Y = 84

/**
 * Both voices as they happen. The pen moves and the paper stays, so a wait that has been
 * measured can be read in place.
 */
export function LiveStrip({ conversation }: { conversation: LiveConversation }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext("2d")
    if (!canvas || !context) return undefined
    let frame = 0
    const draw = () => {
      frame = requestAnimationFrame(draw)
      drawStrip(canvas, context, conversation)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [conversation])

  return (
    <div
      className="strip-paper w-full border-y border-(--paper-major) [--second:calc(100vw/10)] sm:[--second:3.6rem]"
      style={{ height: HEIGHT }}
    >
      <canvas ref={canvasRef} aria-hidden className="block size-full" />
    </div>
  )
}

function drawStrip(
  canvas: HTMLCanvasElement,
  context: CanvasRenderingContext2D,
  conversation: LiveConversation,
) {
  const width = canvas.clientWidth
  const scale = window.devicePixelRatio || 1
  if (canvas.width !== Math.round(width * scale)) {
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(HEIGHT * scale)
  }
  const styles = getComputedStyle(canvas)
  const color = (name: string) => styles.getPropertyValue(name)
  context.setTransform(scale, 0, 0, scale, 0, 0)
  context.clearRect(0, 0, width, HEIGHT)
  context.lineJoin = "round"
  context.lineCap = "round"

  const now = conversation.elapsedMs()
  const from = Math.max(0, now - WINDOW_MS + GAP_MS)
  const xOf = (ms: number) => ((ms % WINDOW_MS) / WINDOW_MS) * width

  drawVoice("them", styles.getPropertyValue("--partner"))
  drawVoice("you", styles.getPropertyValue("--ink"))
  drawWaits()

  function drawVoice(who: "them" | "you", stroke: string) {
    const samples = conversation.trace.read(who, from, now)
    const levels = new Map(
      samples.map((sample) => [Math.floor(sample.atMs / TRACE_STEP_MS), sample.level]),
    )
    context.strokeStyle = stroke
    context.lineWidth = 1.75
    context.beginPath()
    let previousX = Number.POSITIVE_INFINITY
    let level = 0
    const lastStep = Math.floor(now / TRACE_STEP_MS)
    for (let step = Math.ceil(from / TRACE_STEP_MS); step <= lastStep; step++) {
      // Microphone blocks are longer than a step; let the pen settle between them.
      level = levels.get(step) ?? level * 0.55
      const height = Math.min(1, (level * 6) ** 0.7) * 32
      const x = xOf(step * TRACE_STEP_MS)
      const y = LANES[who] + (step % 2 === 0 ? -height : height)
      if (x < previousX) context.moveTo(x, y)
      else context.lineTo(x, y)
      previousX = x
    }
    context.stroke()
  }

  function drawWaits() {
    const { segments, speaking, yourTurnSinceMs } = conversation.getState()
    const recent = segments.filter((segment) => segment.endMs > from - 5000)
    if (speaking) recent.push({ who: speaking.who, startMs: speaking.sinceMs, endMs: now })
    recent.forEach((segment, index) => {
      const previous = recent[index - 1]
      if (segment.who !== "you" || previous?.who !== "them" || segment.afterHelp) return
      drawCaliper(previous.endMs, segment.startMs)
    })
    if (yourTurnSinceMs !== null) drawCaliper(yourTurnSinceMs, now)
  }

  function drawCaliper(startMs: number, endMs: number) {
    if (endMs <= from || endMs - startMs < 200) return
    context.strokeStyle = color("--caliper")
    context.lineWidth = 1.5
    context.beginPath()
    if (startMs > from) tick(startMs)
    if (endMs < now - 1) tick(endMs)
    // A wait can run off the right edge and carry on from the left.
    let start = Math.max(startMs, from)
    while (start < endMs) {
      const pageEnd = Math.min(endMs, (Math.floor(start / WINDOW_MS) + 1) * WINDOW_MS)
      context.moveTo(xOf(start), CALIPER_Y)
      context.lineTo(pageEnd % WINDOW_MS === 0 ? width : xOf(pageEnd), CALIPER_Y)
      start = pageEnd
    }
    context.stroke()

    const label = formatSeconds(endMs - startMs)
    context.font = `600 14px ${styles.getPropertyValue("font-family")}`
    const labelWidth = context.measureText(label).width
    const x = Math.min(Math.max(xOf(endMs) + 6, 4), width - labelWidth - 4)
    context.fillStyle = color("--paper")
    context.fillRect(x - 3, CALIPER_Y - 10, labelWidth + 6, 20)
    context.fillStyle = color("--caliper")
    context.textBaseline = "middle"
    context.fillText(label, x, CALIPER_Y + 1)
  }

  function tick(ms: number) {
    context.moveTo(xOf(ms), CALIPER_Y - 14)
    context.lineTo(xOf(ms), CALIPER_Y + 14)
  }
}
