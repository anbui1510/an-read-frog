import type { SpeechSegment, TimingStats } from "./audio/turn-timing.ts"
import type { Feedback } from "./gemini/feedback.ts"
import type { GeminiModels } from "./gemini/models.ts"
import type { ReflexPrompt } from "./gemini/reflex.ts"
import type { TranscriptTurn } from "./gemini/role-play-prompt.ts"
import type { TalkPlan } from "./gemini/talk.ts"
import type { Practice, RolePlay } from "./lesson/practice.ts"
import type { Lesson } from "./lesson/schema.ts"
import type { ReflexResult } from "./practice/reflex-pace.ts"
import type { Settings } from "./settings.ts"
import { Dexie, type EntityTable, type Table } from "dexie"
import { collectCards, type ReviewCard } from "./practice/review.ts"
import { DEFAULT_SETTINGS, settingsSchema } from "./settings.ts"

/** Something said and then looked at: a role-play, or a talk given alone. */
export interface SessionRecord {
  id: number
  kind?: "talk"
  startedAt: number
  durationMs: number
  rolePlay: RolePlay
  level: Settings["level"]
  transcript: TranscriptTurn[]
  segments: SpeechSegment[]
  stats: TimingStats
  feedback: Feedback | null
}

/** The quick lines made for one lesson or ready-made situation, at one level. */
export interface ReflexSet {
  sourceId: string
  level: Settings["level"]
  createdAt: number
  prompts: ReflexPrompt[]
}

export interface StoredTalkPlan extends TalkPlan {
  lessonId: string
  level: Settings["level"]
  createdAt: number
}

/** One round of a drill. Role-plays and talks are kept as sessions. */
export interface AttemptRecord {
  id: number
  kind: "shadow" | "reflex"
  sourceId: string
  startedAt: number
  durationMs: number
  speakingMs: number
  medianDelayMs: number | null
  reflex?: ReflexResult
}

/** A line read aloud, kept so that Gemini is asked for it once. */
interface ClipRecord {
  key: string
  pcm: Int16Array
  sampleRate: number
  bytes: number
  usedAt: number
}

interface StoredValue {
  key: "settings" | "api-key" | "models"
  value: unknown
}

export const db = new Dexie("doctor-english") as Dexie & {
  lessons: EntityTable<Lesson, "id">
  practices: Table<Practice, [string, string]>
  sessions: EntityTable<SessionRecord, "id">
  reflexSets: Table<ReflexSet, [string, string]>
  attempts: EntityTable<AttemptRecord, "id">
  clips: EntityTable<ClipRecord, "key">
  talkPlans: Table<StoredTalkPlan, [string, string]>
  cards: EntityTable<ReviewCard, "id">
  values: EntityTable<StoredValue, "key">
}

db.version(1).stores({
  lessons: "id",
  practices: "[lessonId+level]",
  sessions: "++id, startedAt, rolePlay.lessonId",
  values: "key",
})
db.version(2).stores({
  reflexSets: "[sourceId+level]",
  attempts: "++id, sourceId, startedAt",
  clips: "key, [usedAt+bytes]",
})
db.version(3).stores({
  talkPlans: "[lessonId+level]",
  cards: "id, lessonId",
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

const MADE_FROM_LESSONS = [db.practices, db.reflexSets, db.talkPlans, db.cards]

export async function saveLessons(lessons: Lesson[]): Promise<void> {
  await db.transaction("rw", [db.lessons, ...MADE_FROM_LESSONS], async () => {
    for (const lesson of lessons) {
      const previous = await db.lessons.get(lesson.id)
      if (previous && previous.raw !== lesson.raw) await deleteMadeFrom(lesson.id)
      await db.lessons.put(lesson)
    }
  })
}

export async function deleteLesson(lessonId: string): Promise<void> {
  await db.transaction("rw", [db.lessons, ...MADE_FROM_LESSONS], async () => {
    await db.lessons.delete(lessonId)
    await deleteMadeFrom(lessonId)
  })
}

/** What was written from a lesson was checked against its text, so it goes when that changes. */
async function deleteMadeFrom(lessonId: string) {
  const range = [
    [lessonId, ""],
    [lessonId, "\uffff"],
  ] as const
  await db.practices
    .where("[lessonId+level]")
    .between(...range)
    .delete()
  await db.reflexSets
    .where("[sourceId+level]")
    .between(...range)
    .delete()
  await db.talkPlans
    .where("[lessonId+level]")
    .between(...range)
    .delete()
  await db.cards.where("lessonId").equals(lessonId).delete()
}

/** Makes a card for every sentence worth keeping that has none yet. */
export async function addNewCards(): Promise<void> {
  await db.transaction(
    "rw",
    [db.lessons, db.practices, db.sessions, db.attempts, db.cards],
    async () => {
      const sessions = await db.sessions.toArray()
      const practisedIds = new Set([
        ...((await db.attempts.orderBy("sourceId").uniqueKeys()) as string[]),
        ...sessions.flatMap(({ rolePlay }) => rolePlay.lessonId ?? []),
      ])
      const cards = collectCards({
        sessions,
        practices: await db.practices.toArray(),
        lessons: await db.lessons.toArray(),
        practisedIds,
        now: Date.now(),
      })
      const known = new Set(await db.cards.toCollection().primaryKeys())
      await db.cards.bulkAdd(cards.filter((card) => !known.has(card.id)))
    },
  )
}
