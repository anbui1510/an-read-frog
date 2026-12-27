import type { SpeechSegment, TimingStats } from "./audio/turn-timing.ts"
import type { Feedback } from "./gemini/feedback.ts"
import type { GeminiModels } from "./gemini/models.ts"
import type { TranscriptTurn } from "./gemini/role-play-prompt.ts"
import type { Practice, RolePlay } from "./lesson/practice.ts"
import type { Lesson } from "./lesson/schema.ts"
import type { Settings } from "./settings.ts"
import { Dexie, type EntityTable, type Table } from "dexie"
import { DEFAULT_SETTINGS, settingsSchema } from "./settings.ts"

export interface SessionRecord {
  id: number
  startedAt: number
  durationMs: number
  rolePlay: RolePlay
  level: Settings["level"]
  transcript: TranscriptTurn[]
  segments: SpeechSegment[]
  stats: TimingStats
  feedback: Feedback | null
}

interface StoredValue {
  key: "settings" | "api-key" | "models"
  value: unknown
}

export const db = new Dexie("doctor-english") as Dexie & {
  lessons: EntityTable<Lesson, "id">
  practices: Table<Practice, [string, string]>
  sessions: EntityTable<SessionRecord, "id">
  values: EntityTable<StoredValue, "key">
}

db.version(1).stores({
  lessons: "id",
  practices: "[lessonId+level]",
  sessions: "++id, startedAt, rolePlay.lessonId",
  values: "key",
})

export async function getSettings(): Promise<Settings> {
  const stored = await db.values.get("settings")
  return settingsSchema.safeParse(stored?.value).data ?? DEFAULT_SETTINGS
}

export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  await db.transaction("rw", db.values, async () => {
    await db.values.put({ key: "settings", value: { ...(await getSettings()), ...patch } })
  })
}

export async function getApiKey(): Promise<string> {
  const stored = await db.values.get("api-key")
  return typeof stored?.value === "string" ? stored.value : ""
}

export async function saveApiKey(apiKey: string): Promise<void> {
  if (apiKey) await db.values.put({ key: "api-key", value: apiKey })
  else await db.values.delete("api-key")
}

export async function getModels(): Promise<GeminiModels | null> {
  const stored = await db.values.get("models")
  return (stored?.value as GeminiModels | undefined) ?? null
}

export async function saveModels(models: GeminiModels): Promise<void> {
  await db.values.put({ key: "models", value: models })
}

export async function saveLessons(lessons: Lesson[]): Promise<void> {
  await db.transaction("rw", db.lessons, db.practices, async () => {
    for (const lesson of lessons) {
      const previous = await db.lessons.get(lesson.id)
      // The spoken version was made from the old text, and its facts were checked against it.
      if (previous && previous.raw !== lesson.raw) {
        await db.practices
          .where("[lessonId+level]")
          .between([lesson.id, ""], [lesson.id, "\uffff"])
          .delete()
      }
      await db.lessons.put(lesson)
    }
  })
}

export async function deleteLesson(lessonId: string): Promise<void> {
  await db.transaction("rw", db.lessons, db.practices, async () => {
    await db.lessons.delete(lessonId)
    await db.practices
      .where("[lessonId+level]")
      .between([lessonId, ""], [lessonId, "\uffff"])
      .delete()
  })
}
