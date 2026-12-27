import type { ReactNode } from "react"
import { Switch } from "@base-ui/react/switch"
import { cn } from "cn"
import { useId } from "react"

export function Choice<Value extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: readonly { value: Value; label: string }[]
  value: Value
  onChange: (value: Value) => void
}) {
  const name = useId()
  return (
    <fieldset className="py-3.5">
      <legend className="float-left mb-2 w-full">{label}</legend>
      <div className="bg-wash clear-both flex rounded-xl p-1">
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              "has-focus-visible:outline-partner flex min-h-10 flex-1 items-center justify-center rounded-lg px-1 text-center text-[0.9375rem] has-focus-visible:outline-3",
              option.value === value ? "bg-raised font-semibold shadow-xs" : "text-ink-soft",
            )}
          >
            <input
              type="radio"
              className="sr-only"
              name={name}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function Toggle({
  label,
  note,
  checked,
  onChange,
}: {
  label: string
  note?: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="flex items-center justify-between gap-4 py-3.5">
      <span>
        {label}
        {note && (
          <span className="text-ink-soft mt-0.5 block text-[0.9375rem] leading-snug">{note}</span>
        )}
      </span>
      <Switch.Root
        checked={checked}
        onCheckedChange={onChange}
        className="bg-rule data-checked:bg-partner flex h-8 w-13 shrink-0 rounded-full p-0.5 transition-colors"
      >
        <Switch.Thumb className="size-7 rounded-full bg-white shadow-sm transition-transform data-checked:translate-x-5" />
      </Switch.Root>
    </label>
  )
}

export function Select({
  label,
  value,
  onChange,
  children,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <label className="block py-3.5">
      <span className="block">{label}</span>
      <select
        value={value}
        className="border-rule bg-ground mt-2 min-h-12 w-full rounded-xl border px-3"
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
    </label>
  )
}

export const TEXT_FIELD = "mt-2 min-h-12 w-full rounded-xl border border-rule bg-ground px-3"
