import type { SessionRecord } from "./db.ts"
import type { Practice } from "./lesson/practice.ts"
import type { Lesson } from "./lesson/schema.ts"
import { db, getSettings, saveLessons, saveSettings } from "./db.ts"
import { parseLesson } from "./lesson/parse-lesson.ts"
import { practiceSchema, SPEAKING_LEVELS } from "./lesson/practice.ts"
import { lessonSchema } from "./lesson/schema.ts"
import { type Settings, settingsSchema, splitLearnerNames } from "./settings.ts"
import { z } from "./zod.ts"

const FORMAT = "doctor-english"

const backupSchema = z.object({
  format: z.literal(FORMAT),
  version: z.literal(1),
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
  // Checked together with the current settings, since the schema would fill in the ones left out.
  settings: z.record(z.string(), z.unknown()).optional(),
})

export interface Backup {
  format: typeof FORMAT
  version: 1
  lessons: Lesson[]
  practices: Practice[]
  sessions: Omit<SessionRecord, "id">[]
  settings: Settings
}

/** Everything but the API key, so the file can sit in iCloud or Drive. */
export async function createBackup(): Promise<Backup> {
  return {
    format: FORMAT,
    version: 1,
    lessons: await db.lessons.toArray(),
    practices: await db.practices.toArray(),
    sessions: (await db.sessions.toArray()).map((record) => {
      const { id: _, ...session } = record
      return session
    }),
    settings: await getSettings(),
  }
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

  const known = new Set((await db.sessions.toArray()).map((session) => session.startedAt))
  const sessions = backup.sessions.filter((session) => !known.has(session.startedAt))
  await db.sessions.bulkAdd(sessions as unknown as SessionRecord[])
  await saveSettings(settings)
  return { lessons: backup.lessons.length, sessions: sessions.length }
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
