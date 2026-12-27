import type { SessionRecord } from "../db.ts"
import type { Lesson } from "../lesson/schema.ts"
import { compareLessonIds } from "../lesson/schema.ts"

type Session = Pick<SessionRecord, "kind"> & { rolePlay: { lessonId: string | null } }

/**
 * The lesson last talked about until both its role-play and its talk are done, then the one after
 * it in course order. Opening any other lesson moves on from there.
 */
export function findNextLesson(
  lessons: Lesson[],
  sessionsNewestFirst: Session[],
): { lesson: Lesson; hasStarted: boolean } | null {
  const lastId = sessionsNewestFirst.find(({ rolePlay }) => rolePlay.lessonId !== null)?.rolePlay
    .lessonId
  if (!lastId) return lessons[0] ? { lesson: lessons[0], hasStarted: false } : null
  const last = lessons.find((lesson) => lesson.id === lastId)
  const isDone = (kind: Session["kind"]) =>
    sessionsNewestFirst.some(
      (session) => session.rolePlay.lessonId === lastId && session.kind === kind,
    )
  if (last && !(isDone(undefined) && isDone("talk"))) return { lesson: last, hasStarted: true }
  const next = lessons.find((lesson) => compareLessonIds(lesson.id, lastId) > 0)
  return next ? { lesson: next, hasStarted: false } : null
}
