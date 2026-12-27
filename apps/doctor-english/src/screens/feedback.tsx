import type { SessionRecord } from "../lib/db.ts"
import type { Feedback } from "../lib/gemini/feedback.ts"
import { IconCheck, IconMinus } from "@tabler/icons-react"
import { useLiveQuery } from "dexie-react-hooks"
import { useEffect, useState } from "react"
import { useApp } from "../app-context.ts"
import { Button } from "../components/button.tsx"
import { Caliper } from "../components/caliper.tsx"
import { Notice, Page, Section, SpokenLine } from "../components/layout.tsx"
import { SessionStrip } from "../components/session-strip.tsx"
import { SpeakButton } from "../components/speak-button.tsx"
import { listLongPauses, LONG_PAUSE_MS } from "../lib/audio/turn-timing.ts"
import { db } from "../lib/db.ts"
import { describeGeminiError } from "../lib/gemini/client.ts"
import { createFeedback, findStrayNumbers } from "../lib/gemini/feedback.ts"
import { findUnsupportedNumbers } from "../lib/lesson/quantities.ts"
import { useSpeakLine } from "../lib/use-speak-line.ts"

// A conversation is looked at once, however often its screen is opened meanwhile.
const inProgress = new Map<number, Promise<void>>()

export function FeedbackScreen({ sessionId }: { sessionId: number }) {
  const { chosenModels, getClient, goHome, replace } = useApp()
  const [error, setError] = useState<string | null>(null)
  const data = useLiveQuery(async () => {
    const session = await db.sessions.get(sessionId)
    const previous = session
      ? await db.sessions
          .where("startedAt")
          .below(session.startedAt)
          .reverse()
          .filter((other) => other.stats.medianDelayMs !== null)
          .first()
      : undefined
    return { session, previous }
  }, [sessionId])
  const session = data?.session
  const model = chosenModels?.text

  const needsReview = session?.feedback === null && !error
  useEffect(() => {
    if (!needsReview || !session || !model) return
    const { rolePlay, level, transcript } = session
    let running = inProgress.get(sessionId)
    if (!running) {
      running = getClient()
        .then((client) =>
          createFeedback({
            client,
            model,
            rolePlay,
            level,
            transcript,
            isTalk: session.kind === "talk",
          }),
        )
        .then(async (feedback) => {
          await db.sessions.update(sessionId, { feedback })
        })
        .finally(() => inProgress.delete(sessionId))
      inProgress.set(sessionId, running)
    }
    running.catch((failure: unknown) => setError(describeGeminiError(failure)))
  }, [needsReview, session, sessionId, model, getClient])

  if (!session) return null
  const { stats, feedback, rolePlay } = session
  const isTalk = session.kind === "talk"
  const speakingSeconds = Math.round(stats.speakingMs / 1000)

  return (
    <Page
      footer={
        <div className="grid grid-cols-2 gap-3">
          <Button
            variant="soft"
            onClick={() =>
              replace(
                isTalk && rolePlay.lessonId !== null
                  ? { name: "talk", lessonId: rolePlay.lessonId }
                  : {
                      name: "role-play",
                      rolePlay,
                      minutes: Math.max(3, Math.round(session.durationMs / 60_000)),
                    },
              )
            }
          >
            Nói lại
          </Button>
          <Button onClick={goHome}>Xong</Button>
        </div>
      }
    >
      <h1 className="text-[1.75rem] leading-tight font-semibold">Nhận xét</h1>
      <p lang="en" className="font-spoken text-ink-soft mt-1 text-lg">
        {rolePlay.title}
      </p>

      <Timing session={session} previousDelayMs={data?.previous?.stats.medianDelayMs ?? null} />
      <SessionStrip
        segments={session.segments}
        durationMs={session.durationMs}
        showPauses={isTalk}
      />
      <p className="text-ink-soft mt-2 text-[0.9375rem] leading-relaxed">
        {isTalk
          ? `Mỗi hàng là 30 giây. Đậm là lúc bạn nói, đỏ là chỗ ngừng từ ${LONG_PAUSE_MS / 1000} giây. Bạn nói ${speakingSeconds} trong ${Math.round(session.durationMs / 1000)} giây.`
          : "Mỗi hàng là 30 giây. Xanh là AI, đậm là bạn, đỏ là lúc bạn nghĩ trước khi trả lời."}
        {!isTalk && speakingSeconds > 0 && ` Bạn nói tổng cộng ${speakingSeconds} giây.`}
      </p>

      {feedback ? (
        <FeedbackDetails feedback={feedback} session={session} />
      ) : (
        <div className="mt-8" role="status">
          {error ? (
            <div className="space-y-4">
              <Notice tone="problem">{error}</Notice>
              <Button variant="outline" onClick={() => setError(null)}>
                Nhận xét lại
              </Button>
            </div>
          ) : (
            <p className="text-ink-soft">
              {model
                ? isTalk
                  ? "Đang đọc lại bài nói"
                  : "Đang đọc lại cuộc nói chuyện"
                : "Nhập Gemini API key trong Cài đặt để xem nhận xét."}
            </p>
          )}
        </div>
      )}

      <Section title={isTalk ? "Toàn bộ bài nói" : "Toàn bộ cuộc nói chuyện"}>
        <details>
          <summary className="text-partner min-h-8 cursor-pointer">Xem lời thoại</summary>
          <ol className="mt-3 space-y-3">
            {session.transcript.map((turn) => (
              <li
                key={turn.id}
                lang="en"
                className={
                  isTalk
                    ? "font-spoken leading-relaxed"
                    : turn.who === "you"
                      ? "font-spoken ml-8 leading-relaxed font-bold"
                      : "font-spoken text-partner mr-8 leading-relaxed"
                }
              >
                {turn.text.trim()}
              </li>
            ))}
          </ol>
        </details>
      </Section>
    </Page>
  )
}

function Timing({
  session,
  previousDelayMs,
}: {
  session: SessionRecord
  previousDelayMs: number | null
}) {
  const { medianDelayMs, wordsPerMinute } = session.stats
  const pauses = listLongPauses(session.segments).length
  return (
    <div className="mt-6 mb-4 space-y-1 text-lg leading-relaxed">
      {medianDelayMs !== null && (
        <p>
          Bạn thường trả lời sau <Caliper ms={medianDelayMs} />
          {previousDelayMs !== null && (
            <span className="text-ink-soft text-[0.9375rem]">
              , lần trước{" "}
              <span className="tabular-nums">
                {(previousDelayMs / 1000).toFixed(1).replace(".", ",")}
              </span>
            </span>
          )}
        </p>
      )}
      {session.kind === "talk" && (
        <p>{pauses === 0 ? "Bạn không ngừng lâu lần nào" : `Bạn ngừng lâu ${pauses} lần`}</p>
      )}
      {wordsPerMinute !== null && (
        <p>
          Tốc độ nói{" "}
          <span className="font-semibold tabular-nums">{wordsPerMinute} từ mỗi phút</span>
        </p>
      )}
    </div>
  )
}

function FeedbackDetails({ feedback, session }: { feedback: Feedback; session: SessionRecord }) {
  const speech = useSpeakLine()
  const stray = findStrayNumbers(session.rolePlay, session.transcript)
  const reviewed = feedback.sourceChecks.map((check) => check.said).join("\n")
  const strayNotes = [
    ...findUnreviewed(stray.you, reviewed).map(
      (number) => `Bạn nói ${number}, bài không có số này.`,
    ),
    ...stray.them.map((number) => `AI nói ${number}, bài không có số này. Đừng học theo.`),
  ]
  const done = new Set(feedback.steps.filter((step) => step.done).map((step) => step.index))
  return (
    <>
      <p className="mt-7 text-[1.0625rem] leading-relaxed">{feedback.summaryVi}</p>

      {(feedback.sourceChecks.length > 0 || strayNotes.length > 0) && (
        <Section
          title="Kiểm tra lại ý y khoa"
          note="So với bài học, không phải với y văn. Bạn vẫn là người quyết định."
        >
          <ul className="space-y-5">
            {feedback.sourceChecks.map((check) => (
              <li key={check.said} className="border-caliper border-l-4 pl-4">
                <p lang="en" className="font-spoken text-lg leading-snug">
                  {check.said}
                </p>
                <p className="mt-1 leading-relaxed">
                  <span className="font-semibold">
                    {check.verdict === "contradicts" ? "Trái với bài." : "Bài không nói tới."}
                  </span>{" "}
                  {check.noteVi}
                </p>
                {check.verdict === "contradicts" && (
                  <blockquote lang="en" className="font-spoken text-ink-soft mt-2 leading-relaxed">
                    “{check.quote}”
                  </blockquote>
                )}
              </li>
            ))}
            {strayNotes.map((note) => (
              <li key={note} className="border-caliper border-l-4 pl-4 leading-relaxed">
                {note}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {feedback.fixes.length > 0 ? (
        <Section title="Sửa trước tiên">
          {speech.error && <Notice tone="problem">{speech.error}</Notice>}
          <ul className="divide-rule border-rule divide-y border-y">
            {feedback.fixes.map((fix) => (
              <li key={fix.said} className="py-4">
                <p className="text-ink-soft text-[0.9375rem]">Bạn nói</p>
                <p lang="en" className="font-spoken text-ink-soft text-lg leading-snug">
                  {fix.said}
                </p>
                <p className="text-ink-soft mt-3 text-[0.9375rem]">Nói tự nhiên hơn</p>
                <SpokenLine
                  en={fix.better}
                  className="font-bold"
                  action={<SpeakButton text={fix.better} {...speech} />}
                />
                <p className="mt-2 leading-relaxed">{fix.whyVi}</p>
              </li>
            ))}
          </ul>
        </Section>
      ) : (
        <p className="text-ink-soft mt-6 leading-relaxed">Không có lỗi nào đáng dừng lại để sửa.</p>
      )}

      <Section title={session.kind === "talk" ? "Phần đã nói tới" : "Việc đã làm được"}>
        <ul className="space-y-2">
          {session.rolePlay.scenario.steps.map((step, index) => {
            const isDone = done.has(index + 1)
            const Icon = isDone ? IconCheck : IconMinus
            return (
              <li key={step.en} className="flex gap-3 leading-relaxed">
                <Icon
                  role="img"
                  aria-label={isDone ? "Đã làm" : "Chưa làm"}
                  className={
                    isDone ? "text-done mt-1 size-5 shrink-0" : "text-ink-soft mt-1 size-5 shrink-0"
                  }
                />
                <span className={isDone ? undefined : "text-ink-soft"}>{step.vi}</span>
              </li>
            )
          })}
        </ul>
      </Section>

      {feedback.usedPhrases.length > 0 && (
        <Section title="Câu mẫu bạn đã dùng">
          <ul className="space-y-2">
            {feedback.usedPhrases.map((phrase) => (
              <li key={phrase} lang="en" className="font-spoken text-lg leading-snug">
                {phrase}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  )
}

/** The numbers no remark of the review already covers. */
function findUnreviewed(numbers: string[], reviewed: string): string[] {
  return numbers.filter((number) => findUnsupportedNumbers(number, reviewed).length > 0)
}
