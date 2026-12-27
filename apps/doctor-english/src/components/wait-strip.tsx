import { cn } from "cn"
import { useEffect, useRef } from "react"
import { formatSeconds } from "./caliper.tsx"

/**
 * The learner's wait as it runs, on ECG paper with one large square to a second. The caliper opens
 * towards the line that marks the limit, and stays where it is once they speak.
 */
export function WaitStrip({
  fromMs,
  delayMs,
  limitMs,
}: {
  /** When the wait began, on the performance.now() clock. Null while the partner is speaking. */
  fromMs: number | null
  /** The measured wait, once the learner has started to speak. */
  delayMs: number | null
  limitMs: number
}) {
  const bar = useRef<HTMLDivElement>(null)
  const label = useRef<HTMLSpanElement>(null)
  const seconds = Math.ceil(limitMs / 1000) + 1

  useEffect(() => {
    if (fromMs === null) return undefined
    const draw = (ms: number) => {
      const share = Math.min(1, ms / 1000 / seconds)
      bar.current?.style.setProperty("width", `${share * 100}%`)
      if (label.current) label.current.textContent = formatSeconds(ms)
    }
    if (delayMs !== null) {
      draw(delayMs)
      return undefined
    }
    let frame = 0
    const tick = () => {
      frame = requestAnimationFrame(tick)
      draw(Math.max(0, performance.now() - fromMs))
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [fromMs, delayMs, seconds])

  return (
    <div className="@container -mx-5" aria-hidden>
      <div
        className="strip-paper relative h-36 border-y border-(--paper-major)"
        style={{ "--second": `calc(100cqw / ${seconds})` } as React.CSSProperties}
      >
        <div
          className="border-ink-soft absolute inset-y-0 border-l-2 border-dashed"
          style={{ left: `${(limitMs / 1000 / seconds) * 100}%` }}
        />
        {fromMs !== null && (
          <div ref={bar} className="text-caliper absolute top-1/2 left-0 h-9 -translate-y-1/2">
            <div className="absolute inset-y-0 left-0 w-0.5 bg-current" />
            <div className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-current" />
            <div
              className={cn(
                "absolute inset-y-0 right-0 w-0.5 bg-current",
                delayMs === null && "opacity-40",
              )}
            />
            <span
              ref={label}
              className="bg-paper absolute top-full left-2 mt-1 px-1 text-xl font-semibold whitespace-nowrap tabular-nums"
            />
          </div>
        )}
      </div>
    </div>
  )
}
