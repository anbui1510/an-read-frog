import type { BookPage, Lesson } from "./schema.ts"
import { isQuoteInSource } from "./verify-quotes.ts"

/**
 * The lesson without its code, headings and list numbers. Everything medical is checked against
 * this and not against the document: "week 20" in a heading must not vouch for a dose of 20.
 * For the same reason a lesson written from a book gives only the book's own words.
 */
export function lessonContent(lesson: Lesson): string {
  if (lesson.bookPages) return lesson.bookPages.map((page) => page.text).join("\n")
  const blocks = [
    lesson.goal,
    lesson.situation,
    ...lesson.turns.flatMap((turn) => [`${turn.speaker}: ${turn.en}`, turn.vi]),
    ...lesson.passages.flatMap((passage) => [passage.en, passage.vi]),
    lesson.translation,
    ...lesson.vocab.map((item) =>
      [item.term, item.meaning, item.example].filter(Boolean).join(". "),
    ),
    ...lesson.patterns.flatMap((pattern) => [
      pattern.purpose,
      pattern.structure,
      ...pattern.examples,
    ]),
    lesson.drill,
  ]
  return blocks.filter(Boolean).join("\n")
}

/** What medical statements and numbers are checked against, or null where there is nothing to check. */
export function medicalSource(lesson: Lesson): string | null {
  return lesson.isConversation ? null : lessonContent(lesson)
}

export function findBookPage(quote: string, lesson: Lesson): BookPage | undefined {
  return lesson.bookPages?.find((page) => isQuoteInSource(quote, page.text))
}

export function citePage({ book, year, page }: BookPage): string {
  return `${book} (${year}), trang ${page}`
}
