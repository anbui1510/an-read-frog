import type { Lesson } from "../lesson/schema.ts"
import { describe, expect, it } from "vitest"
import { chooseTicks } from "../../components/trend-chart.tsx"
import { findNextLesson } from "../practice/next-lesson.ts"
import { measureProgress } from "../practice/progress.ts"

const MINUTE_MS = 60_000
const at = (day: number, hour = 9) => new Date(2027, 0, day, hour).getTime()

const session = (startedAt: number, medianDelayMs: number | null, minutes = 1) => ({
  startedAt,
  stats: {
    responseDelaysMs: [],
    medianDelayMs,
    speakingMs: minutes * MINUTE_MS,
    wordsPerMinute: medianDelayMs === null ? null : 90,
  },
})
const attempt = (kind: "shadow" | "reflex", startedAt: number, minutes = 1) => ({
  kind,
  startedAt,
  speakingMs: minutes * MINUTE_MS,
  medianDelayMs: kind === "reflex" ? 1200 : 700,
})

describe("measureProgress", () => {
  it("keeps the delays of conversations and drills apart, in order of time", () => {
    const progress = measureProgress(
      [session(at(6), 1500), session(at(5), 2500), session(at(7), null)],
      [attempt("shadow", at(5)), attempt("reflex", at(6))],
      at(8),
    )
    expect(progress.talkDelays.map(({ value }) => value)).toEqual([2500, 1500])
    expect(progress.reflexDelays).toEqual([{ at: at(6), value: 1200 }])
    expect(progress.rates).toHaveLength(2)
  })

  it("counts minutes from Monday to Sunday, with empty weeks between", () => {
    // 4 January 2027 is a Monday.
    const { weeks } = measureProgress(
      [session(at(4, 0), 1000, 2), session(at(10, 23), 1000, 3)],
      [attempt("shadow", at(18), 4)],
      at(20),
    )
    expect(weeks).toEqual([
      { startsAt: at(4, 0), minutes: 5 },
      { startsAt: at(11, 0), minutes: 0 },
      { startsAt: at(18, 0), minutes: 4 },
    ])
  })

  it("has nothing to show before the first practice", () => {
    expect(measureProgress([], [], at(8)).weeks).toEqual([])
  })
})

it("puts round numbers on the axis, from zero to above the highest value", () => {
  expect(chooseTicks(2500)).toEqual([0, 1000, 2000, 3000])
  expect(chooseTicks(96)).toEqual([0, 50, 100])
  expect(chooseTicks(0.4)).toEqual([0, 0.2, 0.4])
  expect(chooseTicks(0)).toHaveLength(2)
})

it("stays with a lesson until its role-play and its talk are done", () => {
  const lessons = ["W1_D1", "W1_D2", "W2_D1"].map((id) => ({ id }) as Lesson)
  const done = (lessonId: string | null, kind?: "talk") => ({ kind, rolePlay: { lessonId } })
  const next = (...sessions: ReturnType<typeof done>[]) => {
    const found = findNextLesson(lessons, sessions)
    return found && [found.lesson.id, found.hasStarted]
  }
  expect(next()).toEqual(["W1_D1", false])
  expect(next(done(null), done("W1_D1"))).toEqual(["W1_D1", true])
  expect(next(done("W1_D1", "talk"), done("W1_D1"))).toEqual(["W1_D2", false])
  // The learner chose to move on.
  expect(next(done("W1_D2"), done("W1_D1"))).toEqual(["W1_D2", true])
  expect(next(done("W2_D1", "talk"), done("W2_D1"))).toBeNull()
  // A conversation or a lesson from a book in between does not lose the place in the course.
  expect(next(done("G1_01"), done("S1_01"), done("W1_D2"))).toEqual(["W1_D2", true])
  expect(next(done("S1_01"))).toEqual(["W1_D1", false])
})
