import type { Feedback } from "../gemini/feedback.ts"
import type { Practice, RolePlay } from "../lesson/practice.ts"
import { beforeEach, describe, expect, it } from "vitest"
import { addNewCards, db, deleteLesson } from "../db.ts"
import { checkTalkPlan } from "../gemini/talk.ts"
import { parseLesson } from "../lesson/parse-lesson.ts"
import { gradeCard, pickTodaysCards, type ReviewCard } from "../practice/review.ts"
import { CONVERSATION_LESSON, DIALOGUE_LESSON } from "./fixtures/sample-lessons.ts"

const DAY_MS = 86_400_000
const NOW = new Date(2027, 0, 10, 9).getTime()

const card = (id: string, changes: Partial<ReviewCard> = {}): ReviewCard => ({
  id,
  en: id,
  vi: "",
  said: null,
  whyVi: null,
  lessonId: null,
  addedAt: 0,
  firstSeenAt: null,
  lastSeenAt: null,
  dueAt: 0,
  memory: null,
  isHidden: false,
  ...changes,
})

describe("gradeCard", () => {
  it("brings a missed card back first and lets an easy one wait", () => {
    const wait = (grade: "forgot" | "hard" | "good") =>
      (gradeCard(card("a"), grade, NOW).dueAt - NOW) / DAY_MS
    expect(wait("forgot")).toBe(1)
    expect(wait("hard")).toBeGreaterThanOrEqual(1)
    expect(wait("good")).toBeGreaterThan(wait("hard"))
  })

  it("waits longer each time, and starts short again after a miss", () => {
    let current = card("a")
    let now = NOW
    const waits: number[] = []
    for (const grade of ["good", "good", "good", "forgot"] as const) {
      current = gradeCard(current, grade, now)
      waits.push(Math.round((current.dueAt - now) / DAY_MS))
      now = current.dueAt
    }
    expect(waits[1]).toBeGreaterThan(waits[0]!)
    expect(waits[2]).toBeGreaterThan(waits[1]!)
    expect(waits[3]).toBeLessThan(waits[2]!)
    expect(current.firstSeenAt).toBe(NOW)
    // It has to survive the database and a backup file.
    expect(structuredClone(current)).toEqual(JSON.parse(JSON.stringify(current)))
  })
})

describe("pickTodaysCards", () => {
  const seen = (id: string, dueAt: number, lastSeenAt = NOW - 5 * DAY_MS) =>
    card(id, { firstSeenAt: NOW - 9 * DAY_MS, lastSeenAt, dueAt })
  const many = (count: number, make: (index: number) => ReviewCard) =>
    Array.from({ length: count }, (_, index) => make(index))

  it("takes what is due today, oldest first, then new cards with mistakes before phrases", () => {
    const cards = [
      card("phrase", { addedAt: 1 }),
      card("mistake", { addedAt: 2, said: "x" }),
      card("hidden", { isHidden: true }),
      seen("tomorrow", NOW + DAY_MS),
      seen("tonight", NOW + 3 * 3_600_000),
      seen("late", NOW - DAY_MS),
      seen("done", NOW - DAY_MS, NOW - 1000),
    ]
    expect(pickTodaysCards(cards, NOW).map(({ id }) => id)).toEqual([
      "late",
      "tonight",
      "mistake",
      "phrase",
    ])
  })

  it("stays within 20 cards a day, 8 of them new", () => {
    const fresh = many(30, (index) => card(`new${index}`))
    expect(pickTodaysCards(fresh, NOW)).toHaveLength(8)
    const due = many(15, (index) => seen(`due${index}`, NOW - DAY_MS))
    expect(pickTodaysCards([...due, ...fresh], NOW)).toHaveLength(20)

    const startedToday = many(6, (index) =>
      card(`started${index}`, {
        firstSeenAt: NOW - 1000,
        lastSeenAt: NOW - 1000,
        dueAt: NOW + DAY_MS,
      }),
    )
    expect(pickTodaysCards([...startedToday, ...fresh], NOW)).toHaveLength(2)
    expect(pickTodaysCards([...startedToday, ...due], NOW)).toHaveLength(14)
    // The next day there is room again.
    expect(pickTodaysCards([...startedToday, ...fresh], NOW + DAY_MS)).toHaveLength(14)
  })
})

describe("cards made from practice", () => {
  const lesson = parseLesson(DIALOGUE_LESSON)
  const practice = {
    lessonId: lesson.id,
    level: "A2",
    phrases: [
      { en: "Some pain is expected.", vi: "Đau một chút là bình thường.", when: "khi trấn an" },
      { en: "Give 500 mg.", vi: "" },
    ],
  } as unknown as Practice
  const session = (lessonId: string | null, fixes: [said: string, better: string][]) => ({
    startedAt: 5,
    rolePlay: { lessonId } as RolePlay,
    feedback: { fixes: fixes.map(([said, better]) => ({ said, better, whyVi: "" })) } as Feedback,
  })

  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()))
    await db.lessons.put(lesson)
    await db.practices.put(practice)
  })
  const sentences = async () => (await db.cards.toArray()).map(({ en }) => en).toSorted()

  it("waits until a lesson has been practised, and makes each card once", async () => {
    await addNewCards()
    expect(await sentences()).toEqual([])
    await db.attempts.add({
      kind: "shadow",
      sourceId: lesson.id,
      startedAt: 1,
      durationMs: 1,
      speakingMs: 1,
      medianDelayMs: null,
    })
    await addNewCards()
    expect(await sentences()).toEqual(["Some pain is expected."])
    await db.cards.update("some pain is expected", { lastSeenAt: 9 })
    await addNewCards()
    expect(await db.cards.toArray()).toMatchObject([
      { lastSeenAt: 9, vi: "Đau một chút là bình thường. (khi trấn an)" },
    ])
  })

  it("keeps corrections, but none that teach a number from nowhere", async () => {
    await db.sessions.bulkAdd([
      session(lesson.id, [
        ["he can to drink", "He can drink."],
        ["paracetamol 20 mg/kg", "We give him 20 mg/kg."],
      ]),
      session(null, [
        ["come back 3 day", "Come back in 3 days."],
        ["come back soon", "Come back in 5 days."],
      ]),
    ] as never)
    await addNewCards()
    expect(await sentences()).toEqual([
      "Come back in 3 days.",
      "He can drink.",
      "Some pain is expected.",
    ])
  })

  it("keeps the numbers people say in a conversation lesson", async () => {
    await db.lessons.put(CONVERSATION_LESSON)
    await db.practices.put({
      ...practice,
      lessonId: CONVERSATION_LESSON.id,
      phrases: [{ en: "See you at 7.", vi: "Hẹn 7 giờ." }],
    })
    await db.sessions.add(session(CONVERSATION_LESSON.id, []) as never)
    await addNewCards()
    expect(await sentences()).toEqual(["See you at 7."])
  })

  it("lets go of a lesson's cards with the lesson", async () => {
    await db.sessions.add(session(lesson.id, [["he can to drink", "He can drink."]]) as never)
    await db.cards.put(card("other"))
    await addNewCards()
    expect(await db.cards.count()).toBe(3)
    await deleteLesson(lesson.id)
    expect(await sentences()).toEqual(["other"])
  })
})

it("drops the parts of a talk with a number the lesson does not give", () => {
  const lesson = parseLesson(DIALOGUE_LESSON)
  const point = (en: string) => ({ en, vi: "" })
  const plan = {
    taskVi: "Nói với cha của bé về 7 ngày sau mổ.",
    points: [point("He is fine."), point("Stay for 9 days."), point("Call us.")],
    phrases: [point("a wound check"), point("500 mg")],
  }
  const checked = checkTalkPlan(plan, lesson)
  expect(checked.points.map(({ en }) => en)).toEqual(["He is fine.", "Call us."])
  expect(checked.phrases.map(({ en }) => en)).toEqual(["a wound check"])
  expect(checked.taskVi).toBe(lesson.titleVi ?? lesson.title)
  expect(() => checkTalkPlan({ ...plan, points: plan.points.slice(1, 2) }, lesson)).toThrow(
    "wrong shape",
  )
})
