import type { AttemptRecord, SessionRecord } from "../db.ts"

export interface Point {
  at: number
  value: number
}

export interface Week {
  /** Monday, at midnight on this device. */
  startsAt: number
  minutes: number
}

const MOST_POINTS = 20
const MOST_WEEKS = 8

type Session = Pick<SessionRecord, "startedAt" | "stats">
type Attempt = Pick<AttemptRecord, "kind" | "startedAt" | "speakingMs" | "medianDelayMs">

/** What the charts show, each with its own latest rounds. */
export function measureProgress(sessions: Session[], attempts: Attempt[], now: number) {
  const toPoints = <Row extends { startedAt: number }>(
    rows: Row[],
    read: (row: Row) => number | null,
  ): Point[] =>
    rows
      .flatMap((row) => {
        const value = read(row)
        return value === null ? [] : [{ at: row.startedAt, value }]
      })
      .toSorted((a, b) => a.at - b.at)
      .slice(-MOST_POINTS)
  return {
    talkDelays: toPoints(sessions, (session) => session.stats.medianDelayMs),
    // Kept apart: eight lines against the clock are not a conversation.
    reflexDelays: toPoints(attempts, (attempt) =>
      attempt.kind === "reflex" ? attempt.medianDelayMs : null,
    ),
    rates: toPoints(sessions, (session) => session.stats.wordsPerMinute),
    weeks: countWeeks(
      [
        ...sessions.map(({ startedAt, stats }) => ({ startedAt, speakingMs: stats.speakingMs })),
        ...attempts,
      ],
      now,
    ),
  }
}

/** Minutes spoken in each week, up to this one. Weeks without practice count as zero. */
function countWeeks(rows: { startedAt: number; speakingMs: number }[], now: number): Week[] {
  if (rows.length === 0) return []
  const firstAt = Math.min(...rows.map((row) => row.startedAt))
  const weeks: Week[] = []
  let monday = startOfWeek(now)
  while (weeks.length < MOST_WEEKS) {
    const startsAt = monday.getTime()
    const next = shiftWeek(monday, 1).getTime()
    const speakingMs = rows
      .filter((row) => row.startedAt >= startsAt && row.startedAt < next)
      .reduce((total, row) => total + row.speakingMs, 0)
    weeks.unshift({ startsAt, minutes: speakingMs / 60_000 })
    if (startsAt <= firstAt) break
    monday = shiftWeek(monday, -1)
  }
  return weeks
}

function startOfWeek(time: number): Date {
  const day = new Date(time)
  day.setHours(0, 0, 0, 0)
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7))
  return day
}

/** By calendar date: a week is not always the same number of hours. */
function shiftWeek(monday: Date, weeks: number): Date {
  const shifted = new Date(monday)
  shifted.setDate(shifted.getDate() + weeks * 7)
  return shifted
}
