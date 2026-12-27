import type { Practice, SpeakingLevel } from "../lib/lesson/practice.ts"
import type { BookPage, Lesson } from "../lib/lesson/schema.ts"
import { cn } from "cn"
import { useLiveQuery } from "dexie-react-hooks"
import { useEffect, useRef, useState } from "react"
import { useApp } from "../app-context.ts"
import { Button } from "../components/button.tsx"
import { Notice, Page, Section, SpokenLine } from "../components/layout.tsx"
import { Segments } from "../components/segments.tsx"
import { SourceQuote } from "../components/source-quote.tsx"
import { SpeakButton } from "../components/speak-button.tsx"
import { type Step, StepList } from "../components/step-list.tsx"
import { db } from "../lib/db.ts"
import { describeGeminiError } from "../lib/gemini/client.ts"
import { createPractice } from "../lib/gemini/practice.ts"
import { citePage, findBookPage, medicalSource } from "../lib/lesson/content.ts"
import { rolePlayFromPractice } from "../lib/lesson/practice.ts"
import { findUnsupportedNumbers } from "../lib/lesson/quantities.ts"
import { useSpeakLine } from "../lib/use-speak-line.ts"
import { MissingLesson } from "./lessons.tsx"

export function LessonScreen({ lessonId }: { lessonId: string }) {
  const { settings, chosenModels, getClient, open } = useApp()
  const { level } = settings
  const [version, setVersion] = useState<"spoken" | "original">("spoken")
  const [isCreating, setIsCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const request = useRef<AbortController | null>(null)
  const data = useLiveQuery(
    async () => ({
      lesson: await db.lessons.get(lessonId),
      practice: await db.practices.get([lessonId, level]),
      attempts: await db.attempts.where("sourceId").equals(lessonId).toArray(),
      sessions: await db.sessions.where("rolePlay.lessonId").equals(lessonId).toArray(),
    }),
    [lessonId, level],
  )
  useEffect(() => () => request.current?.abort(), [])

  if (!data) return null
  const { lesson, practice, attempts, sessions } = data
  if (!lesson) return <MissingLesson />

  const create = async () => {
    if (!chosenModels) return
    const controller = new AbortController()
    request.current = controller
    setIsCreating(true)
    setError(null)
    try {
      const client = await getClient()
      const { signal } = controller
      const created = await createPractice({
        client,
        model: chosenModels.text,
        lesson,
        level,
        signal,
      })
      if (!signal.aborted) await db.practices.put(created)
    } catch (failure) {
      if (!controller.signal.aborted) setError(describeGeminiError(failure))
    } finally {
      if (!controller.signal.aborted) setIsCreating(false)
    }
  }

  const steps: Step[] = practice
    ? [
        {
          label: "Nghe và nói theo",
          note: "Quen miệng với câu của bạn trong bài",
          done: attempts.some((attempt) => attempt.kind === "shadow"),
          onClick: () => open({ name: "shadow", lessonId }),
        },
        {
          label: "Phản xạ",
          note: "Trả lời ngay 8 câu bất kỳ",
          done: attempts.some((attempt) => attempt.kind === "reflex"),
          onClick: () =>
            open({
              name: "reflex",
              rolePlay: rolePlayFromPractice(lesson, practice),
              sourceId: lessonId,
            }),
        },
        {
          label: `Đóng vai ${settings.minutes} phút`,
          note: "Nói chuyện thật với AI",
          done: sessions.some((session) => session.kind !== "talk"),
          onClick: () =>
            open({
              name: "role-play",
              rolePlay: rolePlayFromPractice(lesson, practice),
              minutes: settings.minutes,
            }),
        },
        {
          label: "Nói 2 phút",
          note: "Nói liền một mạch theo dàn ý",
          done: sessions.some((session) => session.kind === "talk"),
          onClick: () => open({ name: "talk", lessonId }),
        },
      ]
    : []
  const nextStep = steps.find((step) => !step.done) ?? steps.at(-1)

  return (
    <Page
      footer={
        nextStep && (
          <Button className="w-full" onClick={nextStep.onClick}>
            {nextStep.label}
          </Button>
        )
      }
    >
      <h1 lang="en" className="font-spoken text-[1.75rem] leading-[1.15] font-bold">
        {lesson.title}
      </h1>
      {lesson.titleVi && <p className="text-ink-soft mt-2 leading-relaxed">{lesson.titleVi}</p>}

      {steps.length > 0 && (
        <div className="mt-5">
          <StepList steps={steps} />
        </div>
      )}

      {!lesson.isConversation && (
        <Segments
          label="Phiên bản bài học"
          className="mt-6"
          options={[
            { value: "spoken", label: `Bản nói ${level}` },
            { value: "original", label: lesson.bookPages ? "Trang sách" : "Bản gốc" },
          ]}
          value={version}
          onChange={setVersion}
        />
      )}

      {version === "original" ? (
        lesson.bookPages ? (
          <BookPages pages={lesson.bookPages} />
        ) : (
          <OriginalLesson lesson={lesson} />
        )
      ) : practice ? (
        <SpokenLesson
          lesson={lesson}
          practice={practice}
          isCreating={isCreating}
          error={error}
          onRecreate={() => void create()}
        />
      ) : (
        <div className="mt-6 space-y-5">
          {lesson.situation && <p className="leading-relaxed">{lesson.situation}</p>}
          <p className="text-ink-soft leading-relaxed">
            {describeRewriting(lesson, level)} Làm một lần rồi lưu trong máy.
          </p>
          {error && <Notice tone="problem">{error}</Notice>}
          {chosenModels ? (
            <Button className="w-full" disabled={isCreating} onClick={() => void create()}>
              {isCreating ? "Đang viết bản nói, khoảng nửa phút" : `Tạo bản nói ${level}`}
            </Button>
          ) : (
            <Button className="w-full" onClick={() => open({ name: "settings" })}>
              Nhập Gemini API key
            </Button>
          )}
        </div>
      )}
    </Page>
  )
}

function describeRewriting(lesson: Lesson, level: SpeakingLevel): string {
  if (lesson.isConversation) {
    return `Bài này chưa có bản nói mức ${level}. App sẽ nhờ Gemini viết lại hội thoại cho mức này.`
  }
  const task = lesson.bookPages
    ? `Bài này chưa có bản nói mức ${level}. App sẽ nhờ Gemini viết hội thoại từ trang sách của bài`
    : `Bài gốc viết ở mức C1. App sẽ nhờ Gemini viết lại thành hội thoại câu ngắn mức ${level}, giữ nguyên thuật ngữ`
  return `${task}, và chỉ dùng những ý y khoa có câu gốc trong bài.`
}

function SpokenLesson({
  lesson,
  practice,
  isCreating,
  error,
  onRecreate,
}: {
  lesson: Lesson
  practice: Practice
  isCreating: boolean
  error: string | null
  onRecreate: () => void
}) {
  const speech = useSpeakLine()
  const { scenario } = practice
  const source = medicalSource(lesson)
  const setup = [scenario.setting, scenario.openingLine, ...scenario.steps.map((step) => step.en)]
  const strayNumbers = findUnsupportedNumbers(setup.join(" "), source)
  return (
    <>
      <Section title="Hội thoại mẫu" className="mt-6">
        {speech.error && <Notice tone="problem">{speech.error}</Notice>}
        <ol>
          {practice.turns.map((turn, index) => {
            const stray = findUnsupportedNumbers(turn.en, source)
            return (
              // The dialogue never changes order, and lines can repeat.
              // oxlint-disable-next-line react/no-array-index-key
              <li key={index} className="border-rule border-b py-3.5">
                <p
                  className={cn(
                    "mb-1 text-[0.9375rem]",
                    turn.isLearner ? "font-semibold" : "text-partner",
                  )}
                >
                  {turn.isLearner ? "Bạn" : turn.speaker}
                </p>
                <SpokenLine
                  en={turn.en}
                  vi={turn.vi}
                  action={<SpeakButton text={turn.en} {...speech} />}
                />
                {stray.length > 0 && <StrayNumbers numbers={stray} />}
              </li>
            )
          })}
        </ol>
      </Section>

      <Section title="Câu nên thuộc">
        <ul className="divide-rule border-rule divide-y border-y">
          {practice.phrases.map((phrase) => (
            <li key={phrase.en} className="py-3">
              <SpokenLine
                en={phrase.en}
                vi={phrase.when ? `${phrase.vi} (${phrase.when})` : phrase.vi}
                action={<SpeakButton text={phrase.en} {...speech} />}
              />
            </li>
          ))}
        </ul>
      </Section>

      {!lesson.isConversation && (
        <Section
          title="Ý y khoa trong bài"
          note={
            practice.facts.length > 0
              ? "Khi đóng vai, AI chỉ được dùng những ý này. Mỗi ý đều có câu gốc trong bài."
              : "Không có ý y khoa nào đối chiếu được với bài, nên AI sẽ không nói liều, chỉ số hay chỉ định."
          }
        >
          <ul className="space-y-4">
            {practice.facts.map((fact) => {
              const page = findBookPage(fact.quote, lesson)
              return (
                <li key={fact.claim}>
                  <SpokenLine en={fact.claim} vi={fact.claimVi} />
                  <details className="mt-1">
                    <summary className="text-partner min-h-8 cursor-pointer text-[0.9375rem]">
                      {page ? citePage(page) : "Câu gốc"}
                    </summary>
                    <SourceQuote text={fact.quote} className="border-rule mt-1 border-l-2 pl-3" />
                  </details>
                </li>
              )
            })}
          </ul>
          {practice.droppedFacts > 0 && (
            <p className="text-ink-soft mt-4 text-[0.9375rem] leading-relaxed">
              Đã bỏ {practice.droppedFacts} ý vì không khớp với bài gốc.
            </p>
          )}
          {strayNumbers.length > 0 && <StrayNumbers numbers={strayNumbers} />}
        </Section>
      )}

      <div className="mt-9 space-y-3">
        {error && <Notice tone="problem">{error}</Notice>}
        <Button variant="soft" className="w-full" disabled={isCreating} onClick={onRecreate}>
          {isCreating ? "Đang viết lại" : "Viết lại bản nói"}
        </Button>
      </div>
    </>
  )
}

function StrayNumbers({ numbers }: { numbers: string[] }) {
  return (
    <p className="text-caliper mt-2 text-[0.9375rem] leading-relaxed">
      Bài gốc không ghi {numbers.join(", ")}. Đừng học thuộc trước khi tự kiểm tra.
    </p>
  )
}

function BookPages({ pages }: { pages: BookPage[] }) {
  return (
    <div className="mt-6 space-y-8">
      <p className="text-ink-soft leading-relaxed">
        Những đoạn bài này dùng, chép nguyên văn. Hãy xem sách khi cần cả trang.
      </p>
      {pages.map((page) => (
        <section key={`${page.page} ${page.text}`}>
          <h2 className="font-semibold">{citePage(page)}</h2>
          <SourceQuote text={page.text} className="border-rule mt-2 border-l-2 pl-3" />
        </section>
      ))}
    </div>
  )
}

function OriginalLesson({ lesson }: { lesson: Lesson }) {
  return (
    <>
      {lesson.situation && <p className="mt-6 leading-relaxed">{lesson.situation}</p>}
      <Section title={lesson.turns.length > 0 ? "Hội thoại" : "Bài đọc"} className="mt-6">
        <div className="space-y-5">
          {lesson.passages.map((passage) => (
            <SpokenLine key={passage.en} en={passage.en} vi={passage.vi} />
          ))}
          {lesson.turns.map((turn, index) => (
            // oxlint-disable-next-line react/no-array-index-key
            <div key={index}>
              <p
                className={cn(
                  "mb-1 text-[0.9375rem]",
                  turn.isLearner ? "font-semibold" : "text-partner",
                )}
              >
                {turn.speaker}
                {turn.isLearner && " (bạn)"}
              </p>
              <SpokenLine en={turn.en} vi={turn.vi} />
            </div>
          ))}
        </div>
        {lesson.translation && (
          <details className="mt-5">
            <summary className="text-partner min-h-8 cursor-pointer">Bản dịch tiếng Việt</summary>
            <p className="text-ink-soft mt-2 leading-relaxed whitespace-pre-line">
              {lesson.translation}
            </p>
          </details>
        )}
      </Section>

      {lesson.vocab.length > 0 && (
        <Section title="Từ vựng">
          <ul className="divide-rule border-rule divide-y border-y">
            {lesson.vocab.map((item) => (
              <li key={item.term} className="py-3">
                <p lang="en" className="font-spoken text-lg leading-snug">
                  <span className="font-bold">{item.term}</span>{" "}
                  {item.ipa && <span className="text-ink-soft">{item.ipa}</span>}
                </p>
                <p className="mt-0.5 leading-relaxed">{item.meaning}</p>
                {item.example && (
                  <p lang="en" className="font-spoken text-ink-soft mt-1 leading-relaxed">
                    {item.example}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {lesson.patterns.length > 0 && (
        <Section title="Mẫu câu">
          <ul className="space-y-6">
            {lesson.patterns.map((pattern) => (
              <li key={pattern.name}>
                <p className="font-semibold">{pattern.name}</p>
                {pattern.structure && (
                  <p
                    lang="en"
                    className="font-spoken mt-1 text-lg leading-snug whitespace-pre-line"
                  >
                    {pattern.structure}
                  </p>
                )}
                <ul className="text-ink-soft mt-2 list-disc space-y-1.5 pl-5">
                  {pattern.examples.map((example) => (
                    <li key={example} className="font-spoken leading-relaxed">
                      {example}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {lesson.drill && (
        <Section title="Đề nói 2 phút">
          <p className="leading-relaxed whitespace-pre-line">{lesson.drill}</p>
        </Section>
      )}
    </>
  )
}
