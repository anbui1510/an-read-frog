import type { SpokenLine } from "../gemini/speech.ts"
import { Dexie } from "dexie"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { db } from "../db.ts"
import { speakLine } from "../gemini/speech.ts"
import { loadSpokenLine, pruneClips } from "../spoken-line.ts"

vi.mock("../gemini/speech.ts", () => ({ speakLine: vi.fn<typeof speakLine>() }))

const LINE: SpokenLine = { pcm: Int16Array.from([1, 2, 3]), sampleRate: 24_000 }

it("keeps what version 1 of the app has stored", async () => {
  db.close()
  await Dexie.delete("doctor-english")
  const old = new Dexie("doctor-english")
  old.version(1).stores({
    lessons: "id",
    practices: "[lessonId+level]",
    sessions: "++id, startedAt, rolePlay.lessonId",
    values: "key",
  })
  await old.table("values").put({ key: "api-key", value: "secret" })
  await old.table("lessons").put({ id: "W1_D1", title: "First" })
  await old.table("sessions").add({ startedAt: 5, rolePlay: { lessonId: "W1_D1" } })
  old.close()

  await db.open()
  expect(db.verno).toBe(3)
  expect(await db.values.get("api-key")).toMatchObject({ value: "secret" })
  expect(await db.lessons.count()).toBe(1)
  expect(await db.sessions.where("rolePlay.lessonId").equals("W1_D1").count()).toBe(1)
  expect(await db.attempts.count()).toBe(0)
})

it("keeps the drills stored by version 2", async () => {
  db.close()
  await Dexie.delete("doctor-english")
  const old = new Dexie("doctor-english")
  old.version(2).stores({
    lessons: "id",
    practices: "[lessonId+level]",
    sessions: "++id, startedAt, rolePlay.lessonId",
    values: "key",
    reflexSets: "[sourceId+level]",
    attempts: "++id, sourceId, startedAt",
    clips: "key, [usedAt+bytes]",
  })
  await old.table("attempts").add({ kind: "shadow", sourceId: "W1_D1", startedAt: 5 })
  old.close()

  await db.open()
  expect(await db.attempts.toArray()).toMatchObject([{ sourceId: "W1_D1" }])
  expect(await db.cards.count()).toBe(0)
  expect(await db.talkPlans.count()).toBe(0)
})

describe("lines read aloud", () => {
  beforeEach(async () => {
    await db.clips.clear()
    vi.mocked(speakLine).mockReset().mockResolvedValue(LINE)
  })
  const load = (text: string, voice = "Kore", models = ["tts"]) =>
    loadSpokenLine({ getClient: () => Promise.resolve({} as never), models, voice, text })

  it("asks Gemini once for each line and voice", async () => {
    await Promise.all([load("Hello."), load("Hello.")])
    expect([...(await load("Hello.")).pcm]).toEqual([1, 2, 3])
    expect(speakLine).toHaveBeenCalledOnce()
    await load("Hello.", "Puck")
    expect(speakLine).toHaveBeenCalledTimes(2)
  })

  it("lets a failed line be asked for again", async () => {
    vi.mocked(speakLine).mockRejectedValueOnce(new Error("429"))
    await expect(load("Hello.")).rejects.toThrow("429")
    expect((await load("Hello.")).sampleRate).toBe(24_000)
  })

  it("turns to the next model when one has no quota left, and lets that one rest", async () => {
    const quota = Object.assign(new Error("RESOURCE_EXHAUSTED"), { status: 429 })
    vi.mocked(speakLine).mockImplementation(({ model }) =>
      model === "spare" ? Promise.resolve(LINE) : Promise.reject(quota),
    )
    const models = ["spent", "spare"]
    await load("One.", "Kore", models)
    await load("Two.", "Kore", models)
    await load("One.", "Kore", models)
    expect(vi.mocked(speakLine).mock.calls.map(([{ model }]) => model)).toEqual([
      "spent",
      "spare",
      "spare",
    ])
    await expect(load("Three.", "Kore", ["spent"])).rejects.toBe(quota)
    expect(speakLine).toHaveBeenCalledTimes(3)
  })

  it("drops the lines unused for longest when there is too much", async () => {
    const clip = (key: string, usedAt: number, bytes: number) => ({ key, usedAt, bytes, ...LINE })
    await db.clips.bulkPut([
      clip("new", 30, 40),
      clip("old", 10, 40),
      clip("older", 5, 10),
      clip("middle", 20, 40),
    ])
    await pruneClips(130)
    expect(await db.clips.count()).toBe(4)
    await pruneClips(85)
    expect((await db.clips.toCollection().primaryKeys()).toSorted()).toEqual(["middle", "new"])
  })
})
