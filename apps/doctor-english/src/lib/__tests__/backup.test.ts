import { beforeEach, describe, expect, it } from "vitest"
import { createBackup, importText } from "../backup.ts"
import { db, getApiKey, getSettings, saveApiKey, saveSettings } from "../db.ts"
import {
  BOOK_LESSON,
  CONVERSATION_LESSON,
  DIALOGUE_LESSON,
  INTERLEAVED_LESSON,
} from "./fixtures/sample-lessons.ts"

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()))
})

const PRACTICE = {
  lessonId: "W20_D2",
  level: "A2",
  createdAt: 1,
  droppedFacts: 0,
  scenario: {
    setting: "",
    settingVi: "",
    partnerRole: "",
    partnerRoleVi: "",
    learnerRole: "",
    learnerRoleVi: "",
    openingLine: "",
    steps: [
      { en: "a", vi: "a" },
      { en: "b", vi: "b" },
    ],
  },
  turns: Array.from({ length: 4 }, () => ({ speaker: "", isLearner: true, en: "", vi: "" })),
  phrases: Array.from({ length: 3 }, () => ({ en: "", vi: "" })),
  facts: [],
} as const

describe("importText", () => {
  it("takes the text of one lesson and knows who the learner is", async () => {
    await saveSettings({ learnerNames: "Dr. Other, Dr. Demo" })
    expect(await importText(INTERLEAVED_LESSON)).toEqual({ lessons: 1, sessions: 0 })
    expect((await db.lessons.get("W1_D2"))?.turns[0]?.isLearner).toBe(true)
  })

  it("throws away the spoken version when its lesson changes", async () => {
    await importText(DIALOGUE_LESSON)
    await db.practices.put(structuredClone(PRACTICE) as never)
    await db.reflexSets.bulkPut([
      { sourceId: "W20_D2", level: "A2", createdAt: 1, prompts: [] },
      { sourceId: "situation:free-talk", level: "A2", createdAt: 1, prompts: [] },
    ])
    await importText(DIALOGUE_LESSON)
    expect(await db.practices.count()).toBe(1)
    expect(await db.reflexSets.count()).toBe(2)
    await importText(DIALOGUE_LESSON.replace("15 mg/kg", "10 mg/kg"))
    expect(await db.practices.count()).toBe(0)
    expect(await db.reflexSets.count()).toBe(1)
  })

  it("changes only the settings a lesson pack names", async () => {
    await saveSettings({ level: "B1", voice: "Puck" })
    const pack = { format: "doctor-english", version: 1, settings: { learnerNames: "Dr. Demo" } }
    await importText(JSON.stringify(pack))
    expect(await getSettings()).toMatchObject({
      level: "B1",
      voice: "Puck",
      learnerNames: "Dr. Demo",
    })
  })

  it("says what to do with text that is not a lesson", async () => {
    await expect(importText("  ")).rejects.toThrow("Chưa có nội dung")
    await expect(importText('{"format":"other"}')).rejects.toThrow("gói bài học")
    await expect(importText("Chỉ có tiếng Việt ở đây thôi nhé")).rejects.toThrow("đoạn tiếng Anh")
  })
})

it("restores a backup without doubling conversations, and never writes the key into it", async () => {
  await saveApiKey("secret-key")
  await saveSettings({ level: "B1" })
  await importText(DIALOGUE_LESSON)
  await db.practices.put(structuredClone(PRACTICE) as never)
  await db.sessions.add({ startedAt: 5, durationMs: 1, transcript: [] } as never)
  await db.attempts.add({
    kind: "reflex",
    sourceId: "W20_D2",
    startedAt: 7,
    durationMs: 1,
    speakingMs: 1,
    medianDelayMs: 900,
    reflex: { limitMs: 5000, inTime: 6, total: 8 },
  })

  const json = JSON.stringify(await createBackup())
  expect(json).not.toContain("secret-key")

  expect(await importText(json)).toEqual({ lessons: 1, sessions: 0 })
  await Promise.all(db.tables.map((table) => table.clear()))
  expect(await importText(json)).toEqual({ lessons: 1, sessions: 1 })
  await importText(json)
  expect((await getSettings()).level).toBe("B1")
  expect(await db.practices.count()).toBe(1)
  expect(await db.attempts.toArray()).toMatchObject([{ startedAt: 7, reflex: { inTime: 6 } }])
  expect(await getApiKey()).toBe("")
})

it("brings back cards and talk plans, keeping the copy of a card that was reviewed last", async () => {
  const card = {
    en: "He is fine.",
    vi: "Bé ổn.",
    said: null,
    whyVi: null,
    lessonId: null,
    addedAt: 1,
    firstSeenAt: 5,
    lastSeenAt: 5,
    dueAt: 9,
    memory: null,
    isHidden: false,
  }
  const plan = { taskVi: "", points: [{ en: "a", vi: "a" }], phrases: [] }
  await db.cards.bulkPut([
    { ...card, id: "a" },
    { ...card, id: "b" },
  ])
  await db.talkPlans.put({ ...plan, lessonId: "W20_D2", level: "A2", createdAt: 1 })
  const json = JSON.stringify(await createBackup())

  await db.cards.update("a", { lastSeenAt: 20 })
  await db.cards.delete("b")
  await db.talkPlans.clear()
  await importText(json)
  expect(await db.cards.toArray()).toEqual([
    { ...card, id: "a", lastSeenAt: 20 },
    { ...card, id: "b" },
  ])
  expect(await db.talkPlans.count()).toBe(1)
})

it("keeps the book pages, under a version that older copies of the app refuse", async () => {
  await importText(DIALOGUE_LESSON)
  expect((await createBackup()).version).toBe(1)
  const practice = { ...structuredClone(PRACTICE), lessonId: BOOK_LESSON.id }
  const pack = {
    format: "doctor-english",
    version: 2,
    lessons: [BOOK_LESSON],
    practices: [practice, { ...practice, level: "B1" }],
  }
  await importText(JSON.stringify(pack))
  expect(await db.practices.where({ lessonId: BOOK_LESSON.id }).count()).toBe(2)

  const backup = await createBackup()
  expect(backup.version).toBe(2)
  await Promise.all(db.tables.map((table) => table.clear()))
  await importText(JSON.stringify(backup))
  expect(await db.lessons.get(BOOK_LESSON.id)).toEqual(BOOK_LESSON)
})

it("keeps the mark of a conversation lesson, under a version of its own", async () => {
  const pack = {
    format: "doctor-english",
    version: 3,
    lessons: [CONVERSATION_LESSON, BOOK_LESSON],
    practices: [{ ...PRACTICE, lessonId: CONVERSATION_LESSON.id }],
  }
  await importText(JSON.stringify(pack))
  const backup = await createBackup()
  expect(backup.version).toBe(3)
  await Promise.all(db.tables.map((table) => table.clear()))
  await importText(JSON.stringify(backup))
  expect(await db.lessons.get(CONVERSATION_LESSON.id)).toEqual(CONVERSATION_LESSON)
})

it("still takes a backup made before there were drills", async () => {
  const old = {
    format: "doctor-english",
    version: 1,
    sessions: [{ startedAt: 5, durationMs: 1, transcript: [] }],
  }
  expect(await importText(JSON.stringify(old))).toEqual({ lessons: 0, sessions: 1 })
  expect(await db.attempts.count()).toBe(0)
  expect(await db.cards.count()).toBe(0)
})
