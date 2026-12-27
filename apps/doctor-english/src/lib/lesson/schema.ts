import { z } from "../zod.ts"

export const LESSON_GROUPS = ["life", "clinic", "cathlab"] as const
export type LessonGroup = (typeof LESSON_GROUPS)[number]

export const LESSON_GROUP_LABELS: Record<LessonGroup, string> = {
  life: "Đời thường",
  clinic: "Phòng khám và buồng bệnh",
  cathlab: "Cath Lab và học thuật",
}

const lessonTurnSchema = z.object({
  speaker: z.string(),
  isLearner: z.boolean(),
  en: z.string(),
  vi: z.string().optional(),
})

const passageSchema = z.object({ en: z.string(), vi: z.string().optional() })

const vocabSchema = z.object({
  term: z.string(),
  ipa: z.string().optional(),
  kind: z.string().optional(),
  meaning: z.string(),
  example: z.string().optional(),
})

const patternSchema = z.object({
  name: z.string(),
  purpose: z.string().optional(),
  structure: z.string().optional(),
  examples: z.array(z.string()),
})

/** A passage copied from one page of a book, so that a fact can be traced back to it. */
const bookPageSchema = z.object({
  book: z.string().min(1),
  year: z.number().int(),
  page: z.number().int(),
  text: z.string().min(1),
})

export const lessonSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  titleVi: z.string().optional(),
  group: z.enum(LESSON_GROUPS).optional(),
  goal: z.string().optional(),
  situation: z.string().optional(),
  turns: z.array(lessonTurnSchema),
  passages: z.array(passageSchema),
  /** Vietnamese text that could not be matched line by line. */
  translation: z.string().optional(),
  vocab: z.array(vocabSchema),
  patterns: z.array(patternSchema),
  drill: z.string().optional(),
  /** Set on a lesson written from a book. Its facts are checked against these pages alone. */
  bookPages: z.array(bookPageSchema).min(1).optional(),
  /** Set on a lesson that is only about talking with people. It gives no medical facts, so what is
   * said in it is not checked against the lesson. */
  isConversation: z.literal(true).optional(),
  /** The whole document. A lesson whose text changes loses everything that was made from it. */
  raw: z.string().min(1),
})

export type Lesson = z.infer<typeof lessonSchema>
export type LessonTurn = z.infer<typeof lessonTurnSchema>
export type Passage = z.infer<typeof passageSchema>
export type VocabItem = z.infer<typeof vocabSchema>
export type SentencePattern = z.infer<typeof patternSchema>
export type BookPage = z.infer<typeof bookPageSchema>

/** Orders W2_D1 before W10_D1; ids in another form go last, alphabetically. */
export function compareLessonIds(a: string, b: string): number {
  const rank = (id: string) => {
    const match = /^W(\d+)_D(\d+)$/.exec(id)
    return match ? Number(match[1]) * 100 + Number(match[2]) : Number.POSITIVE_INFINITY
  }
  const [rankA, rankB] = [rank(a), rank(b)]
  return rankA === rankB ? a.localeCompare(b) : rankA < rankB ? -1 : 1
}
