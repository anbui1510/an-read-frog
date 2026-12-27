import type { RecordedTalk, TalkProgress } from "../lib/audio/talk-recorder.ts"
import type { SpeechSegment } from "../lib/audio/turn-timing.ts"
import type { StoredTalkPlan } from "../lib/db.ts"
import type { RolePlay } from "../lib/lesson/practice.ts"
import type { Lesson } from "../lib/lesson/schema.ts"
import { useLiveQuery } from "dexie-react-hooks"
import { useEffect, useRef, useState } from "react"
import { useApp } from "../app-context.ts"
import { Button } from "../components/button.tsx"
import { Notice, Page, Section, SpokenLine } from "../components/layout.tsx"
import { SessionStrip } from "../components/session-strip.tsx"
import { SpeakButton } from "../components/speak-button.tsx"
import { audioSession } from "../lib/audio/audio-session.ts"
import { recordTalk } from "../lib/audio/talk-recorder.ts"
import { computeTimingStats } from "../lib/audio/turn-timing.ts"
import { db } from "../lib/db.ts"
import { createTalkPlan } from "../lib/gemini/talk.ts"
import { transcribeClips } from "../lib/gemini/transcribe.ts"
import { lessonContent } from "../lib/lesson/content.ts"
import { countWords } from "../lib/lesson/text.ts"
import { useDrill } from "../lib/use-drill.ts"
import { useRequest } from "../lib/use-request.ts"
import { useSpeakLine } from "../lib/use-speak-line.ts"
import { wait } from "../lib/wait.ts"
import { MissingLesson } from "./lessons.tsx"

const PREPARE_SECONDS = 30
const TALK_MS = 120_000
/** Quiet for this long, the learner gets a nudge. */
const NUDGE_MS = 2500

export function TalkScreen({ lessonId }: { lessonId: string }) {
  const { settings } = useApp()
  const { level } = settings
  const data = useLiveQuery(
    async () => ({
      lesson: await db.lessons.get(lessonId),
      plan: await db.talkPlans.get([lessonId, level]),
    }),
    [lessonId, level],
  )
  if (!data) return null
  const { lesson, plan } = data
  if (!lesson) return <MissingLesson />
  return plan ? <TalkDrill lesson={lesson} plan={plan} /> : <Preparing lesson={lesson} />
}

function Preparing({ lesson }: { lesson: Lesson }) {
  const { settings, chosenModels, getClient, open } = useApp()
  const { level } = settings
  const model = chosenModels?.text
  const created = useRequest(
    model
      ? async (signal) => {
          const client = await getClient()
          const plan = await createTalkPlan({ client, model, lesson, level, signal })
          signal.throwIfAborted()
          await db.talkPlans.put({ ...plan, lessonId: lesson.id, level, createdAt: Date.now() })
        }
      : null,
  )
  return (
    <Page
      title="Nói 2 phút"
      footer={
        !model ? (
          <Button className="w-full" onClick={() => open({ name: "settings" })}>
            Nhập Gemini API key
          </Button>
        ) : created.error ? (
          <Button className="w-full" onClick={created.retry}>
            Soạn lại dàn ý
          </Button>
        ) : (
          <Button className="w-full" disabled>
            Đang soạn dàn ý, khoảng 15 giây
          </Button>
        )
      }
    >
      <p lang="en" className="font-spoken text-ink-soft text-lg">
        {lesson.title}
      </p>
      <p className="mt-5 leading-relaxed">
        Bạn nói một mình trong 2 phút theo dàn ý ngắn, viết lại từ đề của bài cho vừa mức {level}.
      </p>
      {created.error && (
        <div className="mt-5">
          <Notice tone="problem">{created.error}</Notice>
        </div>
      )}
    </Page>
  )
}

function TalkDrill({ lesson, plan }: { lesson: Lesson; plan: StoredTalkPlan }) {
  const drill = useDrill()
  const speech = useSpeakLine()
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null)
  const [progress, setProgress] = useState<TalkProgress | null>(null)
  const [talk, setTalk] = useState<(RecordedTalk & { startedAt: number }) | null>(null)
  const [saidNothing, setSaidNothing] = useState(false)
  const skipPreparing = useRef<(() => void) | null>(null)
  const isDone = useRef(false)

  const start = () =>
    drill.run(async ({ signal }) => {
      isDone.current = false
      setSaidNothing(false)
      setProgress(null)
      const skipped = new Promise<"skipped">((resolve) => {
        skipPreparing.current = () => resolve("skipped")
      })
      for (let seconds = PREPARE_SECONDS; seconds > 0; seconds--) {
        setSecondsLeft(seconds)
        if ((await Promise.race([wait(1000, signal), skipped])) === "skipped") break
      }
      setSecondsLeft(null)

      const startedAt = Date.now()
      const recorded = await recordTalk({
        onFrame: (listener) => audioSession.onFrame(listener),
        maxMs: TALK_MS,
        signal,
        isDone: () => isDone.current,
        onProgress: setProgress,
      })
      setProgress(null)
      if (recorded.segments.length === 0) setSaidNothing(true)
      else setTalk({ ...recorded, startedAt })
    })

  if (talk) {
    return <Reviewing lesson={lesson} plan={plan} talk={talk} onRepeat={() => setTalk(null)} />
  }

  if (drill.isRunning && (secondsLeft !== null || progress)) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col">
        <header className="safe-top flex items-center justify-between gap-3 px-5 pb-3">
          <p className="text-2xl font-semibold tabular-nums">
            {progress
              ? formatClock(Math.ceil((TALK_MS - progress.elapsedMs) / 1000))
              : formatClock(secondsLeft ?? 0)}
          </p>
          <Button variant="stop" size="medium" onClick={drill.stop}>
            Dừng
          </Button>
        </header>
        <SessionStrip
          segments={progress?.segments ?? []}
          durationMs={TALK_MS}
          showPauses
          penMs={progress?.elapsedMs}
        />
        <main className="flex-1 px-5 py-5">
          <p role="status" className="text-lg font-semibold">
            {!progress
              ? "Đọc dàn ý, nghĩ câu mở đầu"
              : progress.quietMs !== null && progress.quietMs > NUDGE_MS
                ? "Nói tiếp đi, sang ý kế cũng được"
                : "Bạn đang nói"}
          </p>
          <ol className="mt-4 space-y-4">
            {plan.points.map((point) => (
              <li key={point.en} lang="en" className="font-spoken text-[1.375rem] leading-snug">
                {point.en}
              </li>
            ))}
          </ol>
        </main>
        <div className="safe-bottom border-rule bg-ground sticky bottom-0 border-t px-5 pt-3">
          {progress ? (
            <Button className="w-full" onClick={() => (isDone.current = true)}>
              Nói xong
            </Button>
          ) : (
            <Button className="w-full" onClick={() => skipPreparing.current?.()}>
              Nói luôn
            </Button>
          )}
        </div>
      </div>
    )
  }

  return (
    <Page
      title="Nói 2 phút"
      footer={
        <Button className="w-full" disabled={drill.isRunning} onClick={() => void start()}>
          {drill.isRunning ? "Đang mở micro" : `Chuẩn bị ${PREPARE_SECONDS} giây rồi nói`}
        </Button>
      }
    >
      <p className="mt-1 leading-relaxed">{plan.taskVi}</p>
      <div className="mt-5 space-y-3 empty:hidden">
        {drill.error && <Notice tone="problem">{drill.error}</Notice>}
        {speech.error && <Notice tone="problem">{speech.error}</Notice>}
        {saidNothing && (
          <Notice tone="problem">
            App chưa nghe được bạn nói. Thử lại, hoặc vào Cài đặt, bấm Kiểm tra micro.
          </Notice>
        )}
      </div>
      <Section title="Dàn ý" className="mt-6">
        <ol className="space-y-4">
          {plan.points.map((point) => (
            <li key={point.en}>
              <SpokenLine {...point} action={<SpeakButton text={point.en} {...speech} />} />
            </li>
          ))}
        </ol>
      </Section>
      {plan.phrases.length > 0 && (
        <Section title="Từ và câu có thể dùng">
          <ul className="space-y-3">
            {plan.phrases.map((phrase) => (
              <li key={phrase.en}>
                <SpokenLine {...phrase} action={<SpeakButton text={phrase.en} {...speech} />} />
              </li>
            ))}
          </ul>
        </Section>
      )}
      <p className="text-ink-soft mt-9 text-[0.9375rem] leading-relaxed">
        Đừng nói tên hay thông tin của bệnh nhân thật. Nói xong, đoạn thu được gửi tới Google để
        nhận xét. App không lưu giọng bạn.
      </p>
    </Page>
  )
}

/** Has the talk written down, keeps it, and goes on to the feedback. */
function Reviewing({
  lesson,
  plan,
  talk,
  onRepeat,
}: {
  lesson: Lesson
  plan: StoredTalkPlan
  talk: RecordedTalk & { startedAt: number }
  onRepeat: () => void
}) {
  const { chosenModels, getClient, open, replace } = useApp()
  const model = chosenModels?.text
  const { segments, durationMs, startedAt, pcm } = talk
  const saved = useRequest(
    model
      ? async (signal) => {
          const client = await getClient()
          const [text = ""] = await transcribeClips({ client, model, clips: [pcm], signal })
          signal.throwIfAborted()
          return {
            text,
            id: text && (await saveTalk({ lesson, plan, text, segments, durationMs, startedAt })),
          }
        }
      : null,
  )
  const id = saved.value?.id
  useEffect(() => {
    if (id) replace({ name: "feedback", sessionId: id })
  }, [id, replace])

  const isUnclear = saved.value?.text === ""
  return (
    <Page
      title="Nói 2 phút"
      footer={
        <Button variant="soft" className="w-full" onClick={onRepeat}>
          Nói lại từ đầu
        </Button>
      }
    >
      <div className="-mx-5 mt-2">
        <SessionStrip segments={segments} durationMs={durationMs} showPauses />
      </div>
      <div role="status" className="mt-5 space-y-4">
        {saved.error || isUnclear ? (
          <>
            <Notice tone="problem">
              {saved.error ?? "AI không nghe ra lời nào. Nói gần micro hơn rồi thử lại."}
            </Notice>
            {saved.error && (
              <Button variant="outline" onClick={saved.retry}>
                Chép lại lần nữa
              </Button>
            )}
          </>
        ) : model ? (
          <p className="text-ink-soft">AI đang chép lại lời bạn</p>
        ) : (
          <Button variant="outline" onClick={() => open({ name: "settings" })}>
            Nhập Gemini API key
          </Button>
        )}
      </div>
    </Page>
  )
}

async function saveTalk(options: {
  lesson: Lesson
  plan: StoredTalkPlan
  text: string
  segments: SpeechSegment[]
  durationMs: number
  startedAt: number
}): Promise<number> {
  const { lesson, plan, text, segments, durationMs, startedAt } = options
  return db.sessions.add({
    kind: "talk",
    startedAt,
    durationMs,
    rolePlay: rolePlayFromPlan(lesson, plan),
    level: plan.level,
    transcript: [{ id: 1, who: "you", text }],
    segments,
    stats: computeTimingStats(segments, countWords(text)),
    feedback: null,
  })
}

/** Talks are kept and looked at the way role-plays are, with an audience for a partner. */
function rolePlayFromPlan(lesson: Lesson, plan: StoredTalkPlan): RolePlay {
  return {
    title: lesson.title,
    scenario: {
      setting: "A talk given alone",
      settingVi: plan.taskVi,
      partnerRole: "The audience",
      partnerRoleVi: "Người nghe",
      learnerRole: "The speaker",
      learnerRoleVi: "Người nói",
      openingLine: "",
      steps: plan.points,
    },
    phrases: plan.phrases,
    facts: [],
    source: lessonContent(lesson),
    lessonId: lesson.id,
  }
}

function formatClock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(Math.max(0, seconds % 60)).padStart(2, "0")}`
}
