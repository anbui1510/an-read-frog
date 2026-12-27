import { IconCheck, IconChevronRight } from "@tabler/icons-react"

export interface Step {
  label: string
  note?: string
  done: boolean
  onClick: () => void
}

/** Things to do in order. Each can still be opened at any time. */
export function StepList({ steps }: { steps: Step[] }) {
  return (
    <ol className="border-rule border-t">
      {steps.map((step, index) => (
        <li key={step.label} className="border-rule border-b">
          <button
            type="button"
            className="flex min-h-14 w-full items-center gap-4 py-2 text-left"
            onClick={step.onClick}
          >
            <span className="flex w-6 justify-center font-semibold tabular-nums">
              {step.done ? (
                <IconCheck role="img" aria-label="Đã xong" className="text-done size-5" />
              ) : (
                index + 1
              )}
            </span>
            <span className="flex-1">
              <span className={step.done ? "text-ink-soft" : "font-semibold"}>{step.label}</span>
              {step.note && (
                <span className="text-ink-soft block text-[0.9375rem] leading-snug">
                  {step.note}
                </span>
              )}
            </span>
            <IconChevronRight aria-hidden className="text-ink-soft size-5" />
          </button>
        </li>
      ))}
    </ol>
  )
}
