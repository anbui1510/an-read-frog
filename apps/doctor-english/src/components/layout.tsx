import type { ReactNode } from "react"
import { IconChevronLeft } from "@tabler/icons-react"
import { cn } from "cn"
import { use, useEffect } from "react"
import { AppContext } from "../app-context.ts"
import { Button } from "./button.tsx"

/** Any screen opened from another one gets a way back here, so none can be a dead end. */
export function Page({
  title,
  action,
  footer,
  children,
}: {
  /** Left out where the page opens with its own heading. */
  title?: string
  action?: ReactNode
  /** Stays at the bottom of the screen, within reach of a thumb. */
  footer?: ReactNode
  children: ReactNode
}) {
  // The install guide comes before there is any navigation.
  const goBack = use(AppContext)?.goBack
  useEffect(() => {
    // Not returned: newer browsers give back a promise, which React would call as a cleanup.
    window.scrollTo(0, 0)
  }, [])
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col">
      <header className="safe-top bg-ground sticky top-0 z-10 px-5">
        {(goBack || action) && (
          <div className="-mx-3 flex min-h-11 items-center justify-between">
            {goBack ? (
              <Button variant="plain" size="medium" className="px-2" onClick={goBack}>
                <IconChevronLeft aria-hidden />
                Quay lại
              </Button>
            ) : (
              <span />
            )}
            {action}
          </div>
        )}
        {title && <h1 className="pt-3 pb-2 text-[1.75rem] leading-tight font-semibold">{title}</h1>}
      </header>
      <main className="flex-1 px-5 pt-2 pb-8">{children}</main>
      {footer && (
        <div className="safe-bottom border-rule bg-ground sticky bottom-0 border-t px-5 pt-3">
          {footer}
        </div>
      )}
    </div>
  )
}

export function Section({
  title,
  note,
  className,
  children,
}: {
  title: string
  note?: string
  className?: string
  children: ReactNode
}) {
  return (
    <section className={cn("mt-9", className)}>
      <h2 className="text-lg font-semibold">{title}</h2>
      {note && <p className="text-ink-soft mt-1 text-[0.9375rem] leading-relaxed">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  )
}

export function Notice({
  tone = "plain",
  children,
}: {
  tone?: "plain" | "problem"
  children: ReactNode
}) {
  return (
    <div
      role={tone === "problem" ? "alert" : undefined}
      className={cn(
        "border-l-4 py-1 pl-4 text-[0.9375rem] leading-relaxed wrap-anywhere",
        tone === "problem" ? "border-caliper" : "border-partner",
      )}
    >
      {children}
    </div>
  )
}

/** A line of English to say out loud, with its meaning. */
export function SpokenLine({
  en,
  vi,
  className,
  action,
}: {
  en: string
  vi?: string
  className?: string
  action?: ReactNode
}) {
  return (
    <div className={cn("flex items-start gap-2", className)}>
      <div className="min-w-0 flex-1">
        <p lang="en" className="font-spoken text-lg leading-snug">
          {en}
        </p>
        {vi && <p className="text-ink-soft mt-1 text-[0.9375rem] leading-relaxed">{vi}</p>}
      </div>
      {action}
    </div>
  )
}
