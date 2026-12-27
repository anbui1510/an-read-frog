import type { AttemptRecord, ReflexSet, SessionRecord, StoredTalkPlan } from "./db.ts"
import type { Practice } from "./lesson/practice.ts"
import type { Lesson } from "./lesson/schema.ts"
import type { ReviewCard } from "./practice/review.ts"
import { db, getSettings, saveLessons, saveSettings } from "./db.ts"
import { reflexPromptSchema } from "./gemini/reflex.ts"
import { talkPlanSchema } from "./gemini/talk.ts"
import { parseLesson } from "./lesson/parse-lesson.ts"
import { practiceSchema, SPEAKING_LEVELS } from "./lesson/practice.ts"
import { lessonSchema } from "./lesson/schema.ts"
import { type Settings, settingsSchema, splitLearnerNames } from "./settings.ts"
import { z } from "./zod.ts"

const FORMAT = "doctor-english"
/** Versions of the app that know only 1 would drop the book pages and show facts without them. */
const VERSION_WITH_BOOK_PAGES = 2
/** Versions that know only 2 would check small talk as if it were medicine. */
const VERSION_WITH_CONVERSATIONS = 3

const backupSchema = z.object({
  format: z.literal(FORMAT),
  version: z.literal([1, VERSION_WITH_BOOK_PAGES, VERSION_WITH_CONVERSATIONS]),
  lessons: z.array(lessonSchema).default([]),
  practices: z
    .array(
      practiceSchema.extend({
        lessonId: z.string(),
        level: z.enum(SPEAKING_LEVELS),
        createdAt: z.number(),
        droppedFacts: z.number(),
      }),
    )
    .default([]),
  // Written by this app and only shown back, so the outline is enough.
  sessions: z
    .array(
      z.looseObject({
        startedAt: z.number(),
        durationMs: z.number(),
        transcript: z.array(z.looseObject({ text: z.string() })),
      }),
    )
    .default([]),
  reflexSets: z
    .array(
      z.object({
        sourceId: z.string(),
        level: z.enum(SPEAKING_LEVELS),
        createdAt: z.number(),
        prompts: z.array(reflexPromptSchema),
      }),
    )
    .default([]),
  attempts: z
    .array(
      z.object({
        kind: z.enum(["shadow", "reflex"]),
        sourceId: z.string(),
        startedAt: z.number(),
        durationMs: z.number(),
        speakingMs: z.number(),
        medianDelayMs: z.number().nullable(),
        reflex: z.object({ limitMs: z.number(), inTime: z.number(), total: z.number() }).optional(),
      }),
    )
    .default([]),
  talkPlans: z
    .array(
      talkPlanSchema.extend({
        lessonId: z.string(),
        level: z.enum(SPEAKING_LEVELS),
        createdAt: z.number(),
        // Points with a stray number were taken out, so there can be fewer than were asked for.
        points: z.array(z.object({ en: z.string(), vi: z.string() })),
        phrases: z.array(z.object({ en: z.string(), vi: z.string() })),
      }),
    )
    .default([]),
  // Written by this app, like the sessions. `memory` belongs to the scheduler.
  cards: z
    .array(
      z.looseObject({
        id: z.string(),
        en: z.string(),
        addedAt: z.number(),
        dueAt: z.number(),
        firstSeenAt: z.number().nullable(),
        lastSeenAt: z.number().nullable(),
      }),
    )
    .default([]),
  // Checked together with the current settings, since the schema would fill in the ones left out.
  settings: z.record(z.string(), z.unknown()).optional(),
})

export interface Backup {
  format: typeof FORMAT
  version: 1 | typeof VERSION_WITH_BOOK_PAGES | typeof VERSION_WITH_CONVERSATIONS
  lessons: Lesson[]
  practices: Practice[]
  sessions: Omit<SessionRecord, "id">[]
  reflexSets: ReflexSet[]
  attempts: Omit<AttemptRecord, "id">[]
  talkPlans: StoredTalkPlan[]
  cards: ReviewCard[]
  settings: Settings
}

/**
 * Everything but the API key, so the file can sit in iCloud or Drive. Lines read aloud are left
 * out for their size; they can be fetched again.
 */
export async function createBackup(): Promise<Backup> {
  const lessons = await db.lessons.toArray()
  return {
    format: FORMAT,
    version: oldestVersionFor(lessons),
    lessons,
    practices: await db.practices.toArray(),
    sessions: (await db.sessions.toArray()).map(withoutId),
    reflexSets: await db.reflexSets.toArray(),
    attempts: (await db.attempts.toArray()).map(withoutId),
    talkPlans: await db.talkPlans.toArray(),
    cards: await db.cards.toArray(),
    settings: await getSettings(),
  }
}

function oldestVersionFor(lessons: Lesson[]): Backup["version"] {
  if (lessons.some((lesson) => lesson.isConversation)) return VERSION_WITH_CONVERSATIONS
  return lessons.some((lesson) => lesson.bookPages) ? VERSION_WITH_BOOK_PAGES : 1
}

function withoutId<Row extends { id: number }>(row: Row): Omit<Row, "id"> {
  const { id: _, ...rest } = row
  return rest
}

export class ImportError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = "ImportError"
  }
}

export interface ImportResult {
  lessons: number
  sessions: number
}

/** Takes a lesson pack or a backup (JSON), or the text of one lesson. */
export async function importText(text: string): Promise<ImportResult> {
  const trimmed = text.trim()
  if (!trimmed) throw new ImportError("Chưa có nội dung nào để nhập.")
  return trimmed.startsWith("{") ? importBackup(trimmed) : importOneLesson(trimmed)
}

async function importBackup(json: string): Promise<ImportResult> {
  let backup: z.infer<typeof backupSchema>
  let settings: Settings
  try {
    backup = backupSchema.parse(JSON.parse(json))
    settings = settingsSchema.parse({ ...(await getSettings()), ...backup.settings })
  } catch (error) {
    throw new ImportError(
      "File này không phải gói bài học hay bản sao lưu của app. Chọn file .json bạn đã xuất hoặc được gửi.",
      { cause: error },
    )
  }
  await saveLessons(backup.lessons)
  await db.practices.bulkPut(backup.practices)
  await db.reflexSets.bulkPut(backup.reflexSets)

  const isNew = await rowsNotIn(db.sessions)
  const sessions = backup.sessions.filter(isNew)
  await db.sessions.bulkAdd(sessions as unknown as SessionRecord[])
  await db.attempts.bulkAdd(backup.attempts.filter(await rowsNotIn(db.attempts)))
  await db.talkPlans.bulkPut(backup.talkPlans)
  // Of two copies of a card, the one reviewed last knows more.
  const lastSeen = new Map(
    (await db.cards.toArray()).map((card) => [card.id, card.lastSeenAt ?? 0]),
  )
  await db.cards.bulkPut(
    backup.cards.filter(
      (card) => (card.lastSeenAt ?? 0) >= (lastSeen.get(card.id) ?? 0),
    ) as unknown as ReviewCard[],
  )
  await saveSettings(settings)
  return { lessons: backup.lessons.length, sessions: sessions.length }
}

/** Ids differ from one phone to the next; the moment something started does not. */
async function rowsNotIn(table: typeof db.sessions | typeof db.attempts) {
  const known = new Set(await table.orderBy("startedAt").keys())
  return (row: { startedAt: number }) => !known.has(row.startedAt)
}

async function importOneLesson(text: string): Promise<ImportResult> {
  const { learnerNames } = await getSettings()
  const lesson = parseLesson(text, { learnerNames: splitLearnerNames(learnerNames) })
  if (lesson.turns.length === 0 && lesson.passages.length === 0) {
    throw new ImportError(
      "Không thấy đoạn tiếng Anh nào trong nội dung này. Chép toàn bộ tài liệu, từ dòng mã bài học tới hết, rồi dán lại.",
    )
  }
  await saveLessons([lesson])
  return { lessons: 1, sessions: 0 }
}
