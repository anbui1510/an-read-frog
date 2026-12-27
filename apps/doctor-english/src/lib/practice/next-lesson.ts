import type { SessionRecord } from "../db.ts"
import type { Lesson } from "../lesson/schema.ts"
import { compareLessonIds } from "../lesson/schema.ts"

type Session = Pick<SessionRecord, "kind"> & { rolePlay: { lessonId: string | null } }

/**
 * The lesson last talked about until both its role-play and its talk are done, then the one after
 * it in course order. Opening any other lesson moves on from there. Conversations about lessons
 * outside `lessons` do not count, so the course and the lessons from books keep their own place.
 */
export function findNextLesson(
  lessons: Lesson[],
  sessionsNewestFirst: Session[],
): { lesson: Lesson; hasStarted: boolean } | null {
  const byId = new Map(lessons.map((lesson) => [lesson.id, lesson]))
  const lastId = sessionsNewestFirst.find(({ rolePlay }) => byId.has(rolePlay.lessonId ?? ""))
    ?.rolePlay.lessonId
  const last = byId.get(lastId ?? "")
  if (!last) return lessons[0] ? { lesson: lessons[0], hasStarted: false } : null
  const isDone = (kind: Session["kind"]) =>
    sessionsNewestFirst.some(
      (session) => session.rolePlay.lessonId === last.id && session.kind === kind,
    )
  if (!(isDone(undefined) && isDone("talk"))) return { lesson: last, hasStarted: true }
  const next = lessons.find((lesson) => compareLessonIds(lesson.id, last.id) > 0)
  return next ? { lesson: next, hasStarted: false } : null
}
