import type { Lesson } from "../lib/lesson/schema.ts"
import { IconCheck, IconChevronRight } from "@tabler/icons-react"
import { useLiveQuery } from "dexie-react-hooks"
import { useApp } from "../app-context.ts"
import { Button } from "../components/button.tsx"
import { Caliper } from "../components/caliper.tsx"
import { Page, Section } from "../components/layout.tsx"
import { SITUATIONS } from "../content/situations.ts"
import { db } from "../lib/db.ts"
import { compareLessonIds } from "../lib/lesson/schema.ts"

const QUICK_MINUTES = 3

export function TodayScreen() {
  const { open, chosenModels } = useApp()
  const data = useLiveQuery(async () => {
    const lessons = (await db.lessons.toArray()).toSorted((a, b) => compareLessonIds(a.id, b.id))
    const sessions = await db.sessions.orderBy("startedAt").reverse().limit(30).toArray()
    return { lessons, sessions, nextLesson: findNextLesson(lessons, sessions) }
  })
  if (!data) return null
  const { lessons, sessions, nextLesson } = data
  const lastMeasured = sessions.find((session) => session.stats.medianDelayMs !== null)

  return (
    <Page>
      <div className="pb-20">
        {nextLesson ? (
          <NextLesson lesson={nextLesson} />
        ) : (
          <h1 className="pt-4 text-[1.75rem] leading-tight font-semibold">
            {lessons.length > 0 ? "Bạn đã nói hết các bài" : "Chuẩn bị ba thứ rồi bắt đầu nói"}
          </h1>
        )}

        {(!chosenModels || lessons.length === 0 || sessions.length === 0) && (
          <SetupSteps hasKey={chosenModels !== null} hasLessons={lessons.length > 0} />
        )}

        {lastMeasured?.stats.medianDelayMs != null && (
          <button
            type="button"
            className="border-rule mt-8 flex w-full items-center justify-between gap-3 border-y py-4 text-left"
            onClick={() => open({ name: "feedback", sessionId: lastMeasured.id })}
          >
            <span className="leading-relaxed">
              Lần gần nhất, bạn trả lời sau <Caliper ms={lastMeasured.stats.medianDelayMs} />
            </span>
            <IconChevronRight aria-hidden className="text-ink-soft size-5 shrink-0" />
          </button>
        )}

        <Section
          title="Nói nhanh 3 phút"
          note="Chọn một tình huống và nói ngay, không cần chuẩn bị."
        >
          <ul className="border-rule border-t">
            {SITUATIONS.map(({ id, titleVi, rolePlay }) => (
              <li key={id} className="border-rule border-b">
                <button
                  type="button"
                  className="flex min-h-14 w-full items-center justify-between gap-3 py-2.5 text-left"
                  onClick={() => open({ name: "role-play", rolePlay, minutes: QUICK_MINUTES })}
                >
                  <span>
                    <span className="block font-semibold">{titleVi}</span>
                    <span lang="en" className="font-spoken text-ink-soft block">
                      {rolePlay.title}
                    </span>
                  </span>
                  <IconChevronRight aria-hidden className="text-ink-soft size-5 shrink-0" />
                </button>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </Page>
  )
}

function NextLesson({ lesson }: { lesson: Lesson }) {
  const { open } = useApp()
  return (
    <section className="pt-4">
      <p className="text-ink-soft text-[0.9375rem]">Bài tiếp theo</p>
      <h1 lang="en" className="font-spoken mt-1 text-[1.875rem] leading-[1.15] font-bold">
        {lesson.title}
      </h1>
      {lesson.titleVi && <p className="text-ink-soft mt-3 leading-relaxed">{lesson.titleVi}</p>}
      <Button className="mt-5 w-full" onClick={() => open({ name: "lesson", lessonId: lesson.id })}>
        Mở bài
      </Button>
    </section>
  )
}

function SetupSteps({ hasKey, hasLessons }: { hasKey: boolean; hasLessons: boolean }) {
  const { open } = useApp()
  const steps = [
    { label: "Nhập Gemini API key", done: hasKey, onClick: () => open({ name: "settings" }) },
    { label: "Nhập bài học", done: hasLessons, onClick: () => open({ name: "lessons" }) },
    { label: "Kiểm tra micro", done: false, onClick: () => open({ name: "mic-check" }) },
  ]
  return (
    <ol className="border-rule mt-6 border-t">
      {steps.map((step, index) => (
        <li key={step.label} className="border-rule border-b">
          <button
            type="button"
            className="flex min-h-14 w-full items-center gap-4 py-2 text-left"
            onClick={step.onClick}
          >
            <span className="flex w-6 justify-center font-semibold tabular-nums">
              {step.done ? (
                <IconCheck role="img" aria-label="Đã xong" className="text-done size-5" />
              ) : (
                index + 1
              )}
            </span>
            <span className={step.done ? "text-ink-soft flex-1" : "flex-1 font-semibold"}>
              {step.label}
            </span>
            <IconChevronRight aria-hidden className="text-ink-soft size-5" />
          </button>
        </li>
      ))}
    </ol>
  )
}

/** The lesson after the last one talked through, in course order. */
function findNextLesson(
  lessons: Lesson[],
  sessions: { rolePlay: { lessonId: string | null } }[],
): Lesson | undefined {
  const lastId = sessions.find((session) => session.rolePlay.lessonId !== null)?.rolePlay.lessonId
  if (!lastId) return lessons[0]
  return lessons.find((lesson) => compareLessonIds(lesson.id, lastId) > 0)
}
