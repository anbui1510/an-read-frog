import type { ReactNode } from "react"
import type { Lesson } from "../lib/lesson/schema.ts"
import { IconChevronRight } from "@tabler/icons-react"
import { useLiveQuery } from "dexie-react-hooks"
import { useEffect, useState } from "react"
import { useApp } from "../app-context.ts"
import { Button } from "../components/button.tsx"
import { Caliper } from "../components/caliper.tsx"
import { Page, Section } from "../components/layout.tsx"
import { Segments } from "../components/segments.tsx"
import { StepList } from "../components/step-list.tsx"
import { SITUATIONS } from "../content/situations.ts"
import { addNewCards, db } from "../lib/db.ts"
import { compareLessonIds } from "../lib/lesson/schema.ts"
import { findNextLesson } from "../lib/practice/next-lesson.ts"
import { pickTodaysCards } from "../lib/practice/review.ts"

const QUICK_MINUTES = 3

export function TodayScreen() {
  const { open, chosenModels } = useApp()
  const data = useLiveQuery(async () => {
    const lessons = (await db.lessons.toArray()).toSorted((a, b) => compareLessonIds(a.id, b.id))
    const sessions = await db.sessions.orderBy("startedAt").reverse().toArray()
    const next = findNextLesson(
      lessons.filter((lesson) => !lesson.bookPages),
      sessions,
    )
    const nextFromBook = findNextLesson(
      lessons.filter((lesson) => lesson.bookPages),
      sessions,
    )
    return {
      lessons,
      sessions,
      main: next ?? nextFromBook,
      fromBook: next && nextFromBook,
      hasPractised: sessions.length > 0 || (await db.attempts.count()) > 0,
      dueCount: pickTodaysCards(await db.cards.toArray(), Date.now()).length,
    }
  })
  useEffect(() => {
    void addNewCards()
  }, [])
  if (!data) return null
  const { lessons, sessions, main, fromBook, hasPractised, dueCount } = data
  const lastMeasured = sessions.find((session) => session.stats.medianDelayMs !== null)

  return (
    <Page>
      <div className="pb-20">
        {main ? (
          <NextLesson {...main} />
        ) : (
          <h1 className="pt-4 text-[1.75rem] leading-tight font-semibold">
            {lessons.length > 0 ? "Bạn đã nói hết các bài" : "Chuẩn bị ba thứ rồi bắt đầu nói"}
          </h1>
        )}

        {(!chosenModels || lessons.length === 0 || sessions.length === 0) && (
          <SetupSteps hasKey={chosenModels !== null} hasLessons={lessons.length > 0} />
        )}

        {(fromBook || hasPractised) && (
          <ul className="border-rule mt-8 border-t">
            {fromBook && (
              <LinkRow
                title="Hội thoại từ sách"
                onClick={() => open({ name: "lesson", lessonId: fromBook.lesson.id })}
              >
                {fromBook.lesson.titleVi ?? fromBook.lesson.title}
              </LinkRow>
            )}
            {hasPractised && (
              <>
                <LinkRow title="Ôn tập" onClick={() => open({ name: "review" })}>
                  {dueCount > 0
                    ? `${dueCount} câu hôm nay, khoảng 5 phút`
                    : "Hôm nay không còn câu nào"}
                </LinkRow>
                <LinkRow title="Tiến bộ" onClick={() => open({ name: "progress" })}>
                  {lastMeasured?.stats.medianDelayMs != null ? (
                    <>
                      Lần gần nhất, bạn trả lời sau{" "}
                      <Caliper className="ml-1" ms={lastMeasured.stats.medianDelayMs} />
                    </>
                  ) : (
                    "Biểu đồ và các nhận xét đã có"
                  )}
                </LinkRow>
              </>
            )}
          </ul>
        )}

        <QuickSituations />
      </div>
    </Page>
  )
}

function LinkRow({
  title,
  onClick,
  children,
}: {
  title: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <li className="border-rule border-b">
      <button
        type="button"
        className="flex min-h-14 w-full items-center justify-between gap-3 py-2.5 text-left"
        onClick={onClick}
      >
        <span>
          <span className="block font-semibold">{title}</span>
          <span className="text-ink-soft block text-[0.9375rem] leading-relaxed">{children}</span>
        </span>
        <IconChevronRight aria-hidden className="text-ink-soft size-5 shrink-0" />
      </button>
    </li>
  )
}

function QuickSituations() {
  const { open } = useApp()
  const [mode, setMode] = useState<"talk" | "reflex">("talk")
  return (
    <Section title="Nói nhanh" note="Chọn một tình huống và nói ngay, không cần chuẩn bị.">
      <Segments
        label="Cách luyện"
        className="mb-3"
        options={[
          { value: "talk", label: `Hội thoại ${QUICK_MINUTES} phút` },
          { value: "reflex", label: "Phản xạ 8 câu" },
        ]}
        value={mode}
        onChange={setMode}
      />
      <ul className="border-rule border-t">
        {SITUATIONS.map(({ id, titleVi, rolePlay }) => (
          <li key={id} className="border-rule border-b">
            <button
              type="button"
              className="flex min-h-14 w-full items-center justify-between gap-3 py-2.5 text-left"
              onClick={() =>
                open(
                  mode === "talk"
                    ? { name: "role-play", rolePlay, minutes: QUICK_MINUTES }
                    : { name: "reflex", rolePlay, sourceId: `situation:${id}` },
                )
              }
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
  )
}

function NextLesson({ lesson, hasStarted }: { lesson: Lesson; hasStarted: boolean }) {
  const { open } = useApp()
  return (
    <section className="pt-4">
      <p className="text-ink-soft text-[0.9375rem]">
        {hasStarted ? "Bài đang học" : "Bài tiếp theo"}
      </p>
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
    <div className="mt-6">
      <StepList steps={steps} />
    </div>
  )
}
