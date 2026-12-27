import { cn } from "cn"
import { isVietnamese } from "../lib/lesson/text.ts"

/** Words copied from a lesson or a book, in whichever language they were written. */
export function SourceQuote({ text, className }: { text: string; className?: string }) {
  const lang = isVietnamese(text) ? "vi" : "en"
  return (
    <blockquote
      lang={lang}
      className={cn("space-y-2 leading-relaxed", lang === "en" && "font-spoken", className)}
    >
      {text.split("\n").map((line) => (
        <p key={line}>{line}</p>
      ))}
    </blockquote>
  )
}
