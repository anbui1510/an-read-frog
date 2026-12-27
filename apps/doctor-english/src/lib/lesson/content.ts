import type { Lesson } from "./schema.ts"

/**
 * The lesson without its code, headings and list numbers. Everything medical is checked against
 * this and not against the document: "week 20" in a heading must not vouch for a dose of 20.
 */
export function lessonContent(lesson: Lesson): string {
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
