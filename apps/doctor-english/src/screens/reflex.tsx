import type { RecordedTurn } from "../lib/audio/turn-recorder.ts"
import type { ReflexPrompt, ReflexReview } from "../lib/gemini/reflex.ts"
import type { RolePlay } from "../lib/lesson/practice.ts"
import { useLiveQuery } from "dexie-react-hooks"
import { useRef, useState } from "react"
import { useApp } from "../app-context.ts"
import { Button } from "../components/button.tsx"
import { Caliper, formatSeconds } from "../components/caliper.tsx"
import { Notice, Page, SpokenLine } from "../components/layout.tsx"
import { SpeakButton } from "../components/speak-button.tsx"
import { WaitStrip } from "../components/wait-strip.tsx"
import { audioSession } from "../lib/audio/audio-session.ts"
import { recordTurn } from "../lib/audio/turn-recorder.ts"
import { median } from "../lib/audio/turn-timing.ts"
import { db } from "../lib/db.ts"
import { createReflexPrompts, PROMPTS_PER_ROUND, reviewReflexRound } from "../lib/gemini/reflex.ts"
import { countWords } from "../lib/lesson/text.ts"
import { hasSameWords } from "../lib/practice/compare-words.ts"
import { nextReflexLimit, type ReflexResult } from "../lib/practice/reflex-pace.ts"
import { type DrillTools, useDrill } from "../lib/use-drill.ts"
import { useRequest } from "../lib/use-request.ts"
import { useDrillVoice, useSpeakLine } from "../lib/use-speak-line.ts"
import { wait } from "../lib/wait.ts"

/** Time to answer after the limit, with the line in writing. */
const LATE_MS = 7000
const LONGEST_ANSWER_MS = 15_000
const RESULT_SHOWN_MS = 1300

interface Answer {
  prompt: ReflexPrompt
  /** Null when the learner said nothing. */
  turn: RecordedTurn | null
  isInTime: boolean
}

export function ReflexScreen({ rolePlay, sourceId }: { rolePlay: RolePlay; sourceId: string }) {
  const { settings } = useApp()
  const { level } = settings
  const data = useLiveQuery(
    async () => ({
      set: await db.reflexSets.get([sourceId, level]),
      lastRound: await db.attempts
        .orderBy("startedAt")
        .reverse()
        .filter((attempt) => attempt.reflex !== undefined)
        .first(),
    }),
    [sourceId, level],
  )
  const [avoid, setAvoid] = useState<string[] | null>(null)
  if (!data) return null
  if (!data.set || avoid) {
    return (
      <Preparing
        rolePlay={rolePlay}
        sourceId={sourceId}
        avoid={avoid ?? []}
        onReady={() => setAvoid(null)}
      />
    )
  }
  const { prompts, createdAt } = data.set
  return (
    <ReflexDrill
      key={createdAt}
      rolePlay={rolePlay}
      sourceId={sourceId}
      prompts={prompts}
      limitMs={nextReflexLimit(data.lastRound?.reflex)}
      onRenew={() => setAvoid(prompts.map((prompt) => prompt.line))}
    />
  )
}

function Intro({
  rolePlay,
  count = PROMPTS_PER_ROUND,
  limitMs,
}: {
  rolePlay: RolePlay
  count?: number
  limitMs?: number
}) {
  const { scenario } = rolePlay
  return (
    <>
      <p lang="en" className="font-spoken text-ink-soft text-lg">
        {rolePlay.title}
      </p>
      <p className="mt-5 leading-relaxed">
        Bạn sẽ nghe {count} câu, chữ được giấu đi. Nghe xong mỗi câu, trả lời ngay bằng một câu
        ngắn, không cần đúng hết.
      </p>
      <p className="text-ink-soft mt-3 leading-relaxed">
        {scenario.settingVi} Người nói với bạn: {scenario.partnerRoleVi}.
      </p>
      {limitMs !== undefined && (
        <p className="mt-6 text-lg leading-relaxed">
          Bắt đầu trả lời trong <Caliper className="ml-1" ms={limitMs} />
        </p>
      )}
      <p className="text-ink-soft mt-6 text-[0.9375rem] leading-relaxed">
        Đừng nói tên hay thông tin của bệnh nhân thật. Hết lượt, các đoạn thu được gửi tới Google để
        nhận xét. App không lưu giọng bạn.
      </p>
    </>
  )
}

function Preparing({
  rolePlay,
  sourceId,
  avoid,
  onReady,
}: {
  rolePlay: RolePlay
  sourceId: string
  avoid: string[]
  onReady: () => void
}) {
  const { settings, chosenModels, getClient, open } = useApp()
  const { level } = settings
  const model = chosenModels?.text
  const created = useRequest(
    model
      ? async (signal) => {
          const client = await getClient()
          const prompts = await createReflexPrompts({
            client,
            model,
            rolePlay,
            level,
            avoid,
            signal,
          })
          signal.throwIfAborted()
          await db.reflexSets.put({ sourceId, level, createdAt: Date.now(), prompts })
          onReady()
        }
      : null,
  )
  return (
    <Page
      title="Phản xạ"
      footer={
        !model ? (
          <Button className="w-full" onClick={() => open({ name: "settings" })}>
            Nhập Gemini API key
          </Button>
        ) : created.error ? (
          <Button className="w-full" onClick={created.retry}>
            Soạn lại 8 câu
          </Button>
        ) : (
          <Button className="w-full" disabled>
            Đang soạn 8 câu, khoảng 20 giây
          </Button>
        )
      }
    >
      <Intro rolePlay={rolePlay} />
      {created.error && (
        <div className="mt-5">
          <Notice tone="problem">{created.error}</Notice>
        </div>
      )}
    </Page>
  )
}

type Phase = "partner" | "answer" | "between"

interface Turn {
  fromMs: number
  delayMs: number | null
  isLate: boolean
}

function ReflexDrill({
  rolePlay,
  sourceId,
  prompts,
  limitMs: nextLimitMs,
  onRenew,
}: {
  rolePlay: RolePlay
  sourceId: string
  prompts: ReflexPrompt[]
  limitMs: number
  onRenew: () => void
}) {
  const { settings } = useApp()
  const drill = useDrill()
  const voice = useDrillVoice()
  const [step, setStep] = useState<"intro" | "round" | "results">("intro")
  // Fixed when a round starts: saving its result changes the one for the next.
  const [limitMs, setLimitMs] = useState(nextLimitMs)
  const [answers, setAnswers] = useState<Answer[]>([])
  const [phase, setPhase] = useState<Phase>("partner")
  const [turn, setTurn] = useState<Turn | null>(null)
  const [isTextShown, setIsTextShown] = useState(false)
  const startedAt = useRef(0)

  const listen = async (limit: number, signal: AbortSignal) => {
    const fromMs = performance.now()
    setTurn({ fromMs, delayMs: null, isLate: false })
    setPhase("answer")
    const lateTimer = setTimeout(
      () =>
        setTurn((current) => (current?.delayMs === null ? { ...current, isLate: true } : current)),
      limit,
    )
    try {
      return await recordTurn({
        onFrame: (listener) => audioSession.onFrame(listener),
        fromMs,
        waitMs: limit + LATE_MS,
        maxMs: limit + LATE_MS + LONGEST_ANSWER_MS,
        silenceMs: settings.silenceMs,
        signal,
        onSpeaking: (delayMs) =>
          setTurn({ fromMs, delayMs, isLate: (delayMs ?? performance.now() - fromMs) > limit }),
      })
    } finally {
      clearTimeout(lateTimer)
    }
  }

  const ask = async (prompt: ReflexPrompt, limit: number, tools: DrillTools): Promise<Answer> => {
    setTurn(null)
    setIsTextShown(false)
    setPhase("partner")
    const reading = await voice.read(prompt.line, tools)
    if (!reading) {
      setIsTextShown(true)
      await wait(1000 + countWords(prompt.line) * 350, tools.signal)
    }
    const recorded = await listen(limit, tools.signal)
    setPhase("between")
    return { prompt, turn: recorded, isInTime: recorded !== null && recorded.delayMs <= limit }
  }

  /** Goes on after the answers already given: a phone call costs one line, not the round. */
  const play = (given: Answer[], limit: number) =>
    drill.run(async (tools) => {
      setStep("round")
      const done = [...given]
      setAnswers(done)
      for (const [index, prompt] of prompts.entries()) {
        if (index < given.length) continue
        voice.prepare(prompts[index + 1]?.line)
        done.push(await ask(prompt, limit, tools))
        try {
          await wait(RESULT_SHOWN_MS, tools.signal)
        } finally {
          setAnswers([...done])
        }
      }
      setStep("results")
      const delays = done.flatMap(({ turn: spoken }) => (spoken ? [spoken.delayMs] : []))
      await db.attempts.add({
        kind: "reflex",
        sourceId,
        startedAt: startedAt.current,
        durationMs: Date.now() - startedAt.current,
        speakingMs: done.reduce((total, { turn: spoken }) => total + (spoken?.speakingMs ?? 0), 0),
        medianDelayMs: median(delays),
        reflex: countInTime(done, limit),
      })
    })

  const start = () => {
    startedAt.current = Date.now()
    setLimitMs(nextLimitMs)
    setAnswers([])
    void play([], nextLimitMs)
  }

  if (step === "results") {
    return (
      <Results
        rolePlay={rolePlay}
        answers={answers}
        limitMs={limitMs}
        onRepeat={start}
        onRenew={onRenew}
      />
    )
  }
  if (step === "intro") {
    return (
      <Page
        title="Phản xạ"
        footer={
          <Button className="w-full" disabled={drill.isRunning} onClick={start}>
            {drill.isRunning ? "Đang mở micro" : `Bắt đầu ${prompts.length} câu`}
          </Button>
        }
      >
        {drill.error && (
          <div className="mb-5">
            <Notice tone="problem">{drill.error}</Notice>
          </div>
        )}
        <Intro rolePlay={rolePlay} count={prompts.length} limitMs={nextLimitMs} />
      </Page>
    )
  }

  const prompt = prompts[Math.min(answers.length, prompts.length - 1)]!
  const isPaused = !drill.isRunning
  return (
    <Page
      footer={
        isPaused && (
          <Button className="w-full" onClick={() => void play(answers, limitMs)}>
            Làm tiếp từ câu {answers.length + 1}
          </Button>
        )
      }
    >
      <p className="text-ink-soft tabular-nums">
        Câu {Math.min(answers.length + 1, prompts.length)} trong {prompts.length}
      </p>
      <div className="mt-4">
        <WaitStrip
          fromMs={isPaused ? null : (turn?.fromMs ?? null)}
          delayMs={turn?.delayMs ?? null}
          limitMs={limitMs}
        />
      </div>
      <p role="status" className="mt-6 text-2xl leading-snug font-semibold">
        {isPaused
          ? "Đã dừng giữa câu"
          : phase === "partner" && isTextShown
            ? "Đọc câu này"
            : describePhase(phase, turn, limitMs)}
      </p>
      {!isPaused && (isTextShown || turn?.isLate) && (
        <p lang="en" className="font-spoken text-partner mt-4 text-[1.625rem] leading-snug">
          {prompt.line}
        </p>
      )}
      <div className="mt-6 space-y-3">
        {drill.error && <Notice tone="problem">{drill.error}</Notice>}
        {voice.note && <Notice>{voice.note}</Notice>}
      </div>
    </Page>
  )
}

function describePhase(phase: Phase, turn: Turn | null, limitMs: number): string {
  if (phase === "partner") return "Nghe"
  if (phase === "between") {
    if (turn?.delayMs == null) return "Chưa nghe thấy bạn trả lời"
    return turn.isLate ? "Chậm một chút, câu sau nhanh hơn nhé" : "Kịp giờ"
  }
  if (turn?.delayMs != null) return "Bạn đang nói"
  return turn?.isLate ? `Quá ${formatSeconds(limitMs)}, vẫn trả lời nhé` : "Trả lời ngay"
}

function countInTime(answers: Answer[], limitMs: number): ReflexResult {
  return {
    limitMs,
    inTime: answers.filter((answer) => answer.isInTime).length,
    total: answers.length,
  }
}

function Results({
  rolePlay,
  answers,
  limitMs,
  onRepeat,
  onRenew,
}: {
  rolePlay: RolePlay
  answers: Answer[]
  limitMs: number
  onRepeat: () => void
  onRenew: () => void
}) {
  const { settings, chosenModels, getClient, goBack } = useApp()
  const { level } = settings
  const speech = useSpeakLine()
  const model = chosenModels?.text
  const review = useRequest(
    model
      ? async (signal) =>
          reviewReflexRound({
            client: await getClient(),
            model,
            rolePlay,
            level,
            answers: answers.map(({ prompt, turn }) => ({ prompt, pcm: turn?.pcm ?? null })),
            signal,
          })
      : null,
  )
  const result = countInTime(answers, limitMs)
  const nextLimitMs = nextReflexLimit(result)
  const medianDelayMs = median(answers.flatMap(({ turn }) => (turn ? [turn.delayMs] : [])))

  return (
    <Page
      footer={
        <div className="grid grid-cols-2 gap-3">
          <Button variant="soft" onClick={onRepeat}>
            Làm lại {answers.length} câu
          </Button>
          <Button onClick={() => goBack?.()}>Xong</Button>
        </div>
      }
    >
      <h1 className="text-[1.75rem] leading-tight font-semibold">
        Kịp giờ {result.inTime} trong {result.total} câu
      </h1>
      {medianDelayMs !== null && (
        <p className="mt-3 text-lg leading-relaxed">
          Bạn thường bắt đầu nói sau <Caliper className="ml-1" ms={medianDelayMs} />
        </p>
      )}
      <p className="text-ink-soft mt-1 leading-relaxed">
        {nextLimitMs === limitMs
          ? `Lượt sau vẫn là ${formatSeconds(limitMs)}.`
          : `Lượt sau bạn có ${formatSeconds(nextLimitMs)}, ${nextLimitMs < limitMs ? "ngắn" : "dài"} hơn lần này.`}
      </p>
      <div role="status" className="mt-5 space-y-4 empty:hidden">
        {review.error ? (
          <>
            <Notice tone="problem">{review.error}</Notice>
            <Button variant="outline" onClick={review.retry}>
              Nhận xét lại
            </Button>
          </>
        ) : (
          model && !review.value && <p className="text-ink-soft">AI đang nghe các câu trả lời</p>
        )}
        {speech.error && <Notice tone="problem">{speech.error}</Notice>}
      </div>

      <ol className="divide-rule border-rule mt-6 divide-y border-y">
        {answers.map((answer, index) => (
          <li key={answer.prompt.line} className="py-5">
            <AnswerDetails answer={answer} review={review.value?.[index] ?? null} speech={speech} />
          </li>
        ))}
      </ol>
      <Button variant="outline" className="mt-6 w-full" onClick={onRenew}>
        Soạn 8 câu mới
      </Button>
    </Page>
  )
}

function AnswerDetails({
  answer: { prompt, turn },
  review,
  speech,
}: {
  answer: Answer
  review: ReflexReview | null
  speech: ReturnType<typeof useSpeakLine>
}) {
  const suggestion = review?.better ?? prompt.reply
  const isFine = review !== null && review.fits && hasSameWords(review.heard, suggestion)
  return (
    <>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p lang="en" className="font-spoken text-partner text-lg leading-snug">
            {prompt.line}
          </p>
          <p className="text-ink-soft mt-1 text-[0.9375rem] leading-relaxed">{prompt.lineVi}</p>
        </div>
        <SpeakButton text={prompt.line} {...speech} />
      </div>
      <div className="mt-3">
        {turn ? <Caliper ms={turn.delayMs} /> : <p className="text-caliper">Không trả lời</p>}
        {review?.heard && (
          <p lang="en" className="font-spoken mt-1 text-lg leading-snug font-bold">
            {review.heard}
          </p>
        )}
        {review && turn && !review.heard && (
          <p className="text-ink-soft mt-1">AI không nghe ra câu này.</p>
        )}
        {review?.noteVi && <p className="mt-1 leading-relaxed">{review.noteVi}</p>}
      </div>
      {isFine ? (
        <p className="text-done mt-2 font-semibold">Câu này tự nhiên rồi.</p>
      ) : (
        <div className="mt-3">
          <p className="text-ink-soft text-[0.9375rem]">
            {review?.heard ? "Nói tự nhiên hơn" : "Có thể trả lời"}
          </p>
          <SpokenLine en={suggestion} action={<SpeakButton text={suggestion} {...speech} />} />
        </div>
      )}
    </>
  )
}
