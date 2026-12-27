import type { SessionRecord } from "../db.ts"
import type { Practice } from "../lesson/practice.ts"
import type { Lesson } from "../lesson/schema.ts"
import { type Card, createEmptyCard, fsrs, Rating } from "ts-fsrs"
import { lessonContent } from "../lesson/content.ts"
import { findUnsupportedNumbers } from "../lesson/quantities.ts"
import { normalizeForMatch } from "../lesson/text.ts"

export type Grade = "forgot" | "hard" | "good"

/** A sentence to say from memory. */
export interface ReviewCard {
  /** The sentence without case and punctuation, so each one is learned once. */
  id: string
  en: string
  /** Empty for a sentence that corrects something the learner said. */
  vi: string
  said: string | null
  whyVi: string | null
  lessonId: string | null
  addedAt: number
  firstSeenAt: number | null
  lastSeenAt: number | null
  dueAt: number
  /** What the scheduler knows. Null until the first review. */
  memory: Omit<Card, "due" | "last_review"> | null
  /** Taken out by the learner. Kept, or it would be made again. */
  isHidden: boolean
}

export const CARDS_PER_DAY = 20
export const NEW_CARDS_PER_DAY = 8

const RATINGS = { forgot: Rating.Again, hard: Rating.Hard, good: Rating.Good } as const

// Whole days only: a card missed today comes round again in the same sitting, which the
// scheduler does not need to know about.
const scheduler = fsrs({ enable_short_term: false, maximum_interval: 365 })

export function gradeCard(card: ReviewCard, grade: Grade, now: number): ReviewCard {
  const state: Card = card.memory
    ? {
        ...card.memory,
        due: new Date(card.dueAt),
        last_review: card.lastSeenAt === null ? undefined : new Date(card.lastSeenAt),
      }
    : createEmptyCard(new Date(now))
  const {
    due,
    last_review: _,
    ...memory
  } = scheduler.next(state, new Date(now), RATINGS[grade]).card
  return {
    ...card,
    memory,
    dueAt: due.getTime(),
    firstSeenAt: card.firstSeenAt ?? now,
    lastSeenAt: now,
  }
}

/** The cards for today: those that are due, then new ones, mistakes before phrases. */
export function pickTodaysCards(cards: ReviewCard[], now: number): ReviewCard[] {
  const today = new Date(now).setHours(0, 0, 0, 0)
  const tomorrow = new Date(today)
  tomorrow.setDate(tomorrow.getDate() + 1)

  const isToday = (time: number | null) => time !== null && time >= today
  const left = CARDS_PER_DAY - cards.filter((card) => isToday(card.lastSeenAt)).length
  const newLeft = NEW_CARDS_PER_DAY - cards.filter((card) => isToday(card.firstSeenAt)).length

  const waiting = cards.filter((card) => !card.isHidden && !isToday(card.lastSeenAt))
  const due = waiting
    .filter((card) => card.firstSeenAt !== null && card.dueAt < tomorrow.getTime())
    .toSorted((a, b) => a.dueAt - b.dueAt)
    .slice(0, Math.max(0, left))
  const fresh = waiting
    .filter((card) => card.firstSeenAt === null)
    .toSorted((a, b) => Number(b.said !== null) - Number(a.said !== null) || a.addedAt - b.addedAt)
    .slice(0, Math.max(0, Math.min(newLeft, left - due.length)))
  return [...due, ...fresh]
}

/**
 * Every sentence worth keeping from what was practised: the corrections in the feedback, and the
 * phrases of each lesson that was talked or drilled through. Nothing with a number the lesson
 * does not give: a card is learned by heart.
 */
export function collectCards(options: {
  sessions: Pick<SessionRecord, "startedAt" | "rolePlay" | "feedback">[]
  practices: Practice[]
  lessons: Lesson[]
  /** The lessons with a finished drill or conversation. */
  practisedIds: ReadonlySet<string>
  now: number
}): ReviewCard[] {
  const { sessions, practices, lessons, practisedIds, now } = options
  const sources = new Map(lessons.map((lesson) => [lesson.id, lessonContent(lesson)]))
  const cards = new Map<string, ReviewCard>()
  const add = (card: Pick<ReviewCard, "en" | "vi" | "said" | "whyVi" | "lessonId" | "addedAt">) => {
    const id = toCardId(card.en)
    if (!id || cards.has(id)) return
    cards.set(id, {
      ...card,
      id,
      firstSeenAt: null,
      lastSeenAt: null,
      dueAt: card.addedAt,
      memory: null,
      isHidden: false,
    })
  }

  for (const { feedback, rolePlay, startedAt } of sessions) {
    const { lessonId } = rolePlay
    for (const { said, better, whyVi } of feedback?.fixes ?? []) {
      const source = (lessonId === null ? undefined : sources.get(lessonId)) ?? said
      if (findUnsupportedNumbers(better, source).length > 0) continue
      add({ en: better, vi: "", said, whyVi, lessonId, addedAt: startedAt })
    }
  }
  for (const { lessonId, phrases } of practices) {
    const source = sources.get(lessonId)
    if (!practisedIds.has(lessonId) || source === undefined) continue
    for (const { en, vi, when } of phrases) {
      if (findUnsupportedNumbers(en, source).length > 0) continue
      add({
        en,
        vi: when ? `${vi} (${when})` : vi,
        said: null,
        whyVi: null,
        lessonId,
        addedAt: now,
      })
    }
  }
  return [...cards.values()]
}

function toCardId(en: string): string {
  return normalizeForMatch(en)
    .replace(/[^\p{L}\p{N}%']+/gu, " ")
    .trim()
}
