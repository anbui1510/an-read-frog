import { cn } from "cn"

export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1).replace(".", ",")} giây`
}

/**
 * The learner's wait, drawn the way an interval is measured on an ECG. It stands for the same
 * number on every screen.
 */
export function Caliper({ ms, className }: { ms: number; className?: string }) {
  return (
    <span className={cn("text-caliper inline-flex items-center gap-1.5", className)}>
      <span aria-hidden className="flex h-[1em] items-center">
        <span className="h-full w-0.5 bg-current" />
        <span className="h-px w-3 bg-current" />
      </span>
      <span className="self-baseline font-semibold tabular-nums">{formatSeconds(ms)}</span>
      <span aria-hidden className="flex h-[1em] items-center">
        <span className="h-px w-3 bg-current" />
        <span className="h-full w-0.5 bg-current" />
      </span>
    </span>
  )
}
