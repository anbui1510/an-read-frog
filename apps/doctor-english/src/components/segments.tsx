import { cn } from "cn"

/** Switches between a few ways to see or do the same thing. */
export function Segments<Value extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string
  options: readonly { value: Value; label: string }[]
  value: Value
  onChange: (value: Value) => void
  className?: string
}) {
  return (
    <div role="group" aria-label={label} className={cn("bg-wash flex rounded-xl p-1", className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          className={cn(
            "min-h-10 flex-1 rounded-lg px-3 text-[0.9375rem]",
            value === option.value ? "bg-raised font-semibold shadow-xs" : "text-ink-soft",
          )}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
