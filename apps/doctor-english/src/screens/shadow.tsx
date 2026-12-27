import type { RecordedTurn } from "../lib/audio/turn-recorder.ts"
import type { SpokenLine } from "../lib/gemini/speech.ts"
import type { Phrase } from "../lib/lesson/practice.ts"
import type { Lesson } from "../lib/lesson/schema.ts"
import { IconPlayerPlay } from "@tabler/icons-react"
import { useLiveQuery } from "dexie-react-hooks"
import { useState } from "react"
import { useApp } from "../app-context.ts"
import { Button } from "../components/button.tsx"
import { CompareStrip } from "../components/compare-strip.tsx"
import { Notice, Page } from "../components/layout.tsx"
import { Segments } from "../components/segments.tsx"
import { audioSession } from "../lib/audio/audio-session.ts"
import { MIC_SAMPLE_RATE } from "../lib/audio/pcm.ts"
import { recordTurn } from "../lib/audio/turn-recorder.ts"
import { db } from "../lib/db.ts"
import { transcribeClips } from "../lib/gemini/transcribe.ts"
import { medicalSource } from "../lib/lesson/content.ts"
import { countWords } from "../lib/lesson/text.ts"
import { compareWords } from "../lib/practice/compare-words.ts"
import { pickShadowLines } from "../lib/practice/shadow-lines.ts"
import { playLine } from "../lib/read-aloud.ts"
import { useDrill } from "../lib/use-drill.ts"
import { useRequest } from "../lib/use-request.ts"
import { useDrillVoice } from "../lib/use-speak-line.ts"
import { MissingLesson } from "./lessons.tsx"

const WAIT_MS = 8000

interface Take {
  line: Phrase
  turn: RecordedTurn
}

export function ShadowScreen({ lessonId }: { lessonId: string }) {
  const { settings } = useApp()
  const { level } = settings
  const data = useLiveQuery(
    async () => ({
      lesson: await db.lessons.get(lessonId),
      practice: await db.practices.get([lessonId, level]),
    }),
    [lessonId, level],
  )
  if (!data) return null
  const { lesson, practice } = data
  if (!lesson || !practice) return <MissingLesson />
  return <ShadowDrill lesson={lesson} allLines={pickShadowLines(practice, medicalSource(lesson))} />
}

type Speed = "normal" | "slow"
type Phase = "reading" | "listening" | "replaying" | "silent" | "done"

const STATUS: Record<Phase, string> = {
  reading: "Nghe câu mẫu",
  listening: "Đến lượt bạn, nói lại câu trên",
  replaying: "Nghe lại giọng bạn",
  silent: "App chưa nghe thấy bạn nói. Thử lại, nói to hơn một chút.",
  done: "Nói lại cho mượt hơn, hoặc sang câu tiếp theo.",
}

function ShadowDrill({ lesson, allLines }: { lesson: Lesson; allLines: Phrase[] }) {
  const { settings, goBack } = useApp()
  const drill = useDrill()
  const voice = useDrillVoice()
  const [round, setRound] = useState({ lines: allLines, startedAt: 0 })
  const [index, setIndex] = useState(-1)
  const [phase, setPhase] = useState<Phase>("done")
  const [speed, setSpeed] = useState<Speed>("normal")
  const [model, setModel] = useState<SpokenLine | null>(null)
  const [turns, setTurns] = useState<(RecordedTurn | undefined)[]>([])
  const [takes, setTakes] = useState<Take[] | null>(null)

  const practise = (lines: Phrase[], next: number, nextSpeed = speed) =>
    drill.run(async (tools) => {
      const { en } = lines[next]!
      if (next !== index) setModel(null)
      setIndex(next)
      setPhase("reading")
      voice.prepare(lines[next + 1]?.en)
      const reading = await voice.read(en, { ...tools, isSlow: nextSpeed === "slow" })
      setModel(reading?.line ?? null)

      setPhase("listening")
      const recorded = await recordTurn({
        onFrame: (listener) => audioSession.onFrame(listener),
        fromMs: performance.now(),
        waitMs: WAIT_MS,
        maxMs: WAIT_MS + 4000 + countWords(en) * 1000,
        silenceMs: settings.silenceMs,
        signal: tools.signal,
      })
      if (!recorded) {
        setPhase("silent")
        return
      }
      setTurns((previous) => Object.assign([...previous], { [next]: recorded }))
      setPhase("replaying")
      await playLine(
        tools.player,
        { pcm: recorded.pcm, sampleRate: MIC_SAMPLE_RATE },
        { signal: tools.signal },
      )
      setPhase("done")
    })

  const start = (lines: Phrase[]) => {
    setTakes(null)
    setTurns([])
    setIndex(-1)
    setRound({ lines, startedAt: Date.now() })
    void practise(lines, 0)
  }

  const finish = () => {
    drill.stop()
    setIndex(-1)
    const finished = round.lines.flatMap((line, at) =>
      turns[at] ? [{ line, turn: turns[at] }] : [],
    )
    if (finished.length === 0) return
    setTakes(finished)
    void db.attempts.add({
      kind: "shadow",
      sourceId: lesson.id,
      startedAt: round.startedAt,
      durationMs: Date.now() - round.startedAt,
      speakingMs: finished.reduce((total, { turn }) => total + turn.speakingMs, 0),
      medianDelayMs: null,
    })
  }

  const replay = (sound: SpokenLine) =>
    drill.run(async ({ player, signal }) => {
      setPhase("done")
      await playLine(player, sound, { signal })
    })

  if (takes) return <Results takes={takes} onRepeat={start} />

  const { lines } = round
  const line = lines[index]
  if (!line) {
    return (
      <Page
        title="Nghe và nói theo"
        footer={
          allLines.length > 0 ? (
            <Button className="w-full" disabled={drill.isRunning} onClick={() => start(allLines)}>
              {drill.isRunning ? "Đang mở micro" : `Bắt đầu ${allLines.length} câu`}
            </Button>
          ) : (
            <Button className="w-full" onClick={() => goBack?.()}>
              Quay lại bài
            </Button>
          )
        }
      >
        <p lang="en" className="font-spoken text-ink-soft text-lg">
          {lesson.title}
        </p>
        {drill.error && (
          <div className="mt-5">
            <Notice tone="problem">{drill.error}</Notice>
          </div>
        )}
        <p className="mt-5 leading-relaxed">
          {allLines.length > 0
            ? "App đọc một câu, bạn nói lại ngay sau đó. App tự biết khi bạn nói xong rồi phát lại giọng bạn, để bạn so nhịp và chỗ ngắt với câu mẫu."
            : "Các câu trong bản nói này đều có số không khớp với bài gốc, nên app không dùng để luyện. Quay lại bài và bấm Viết lại bản nói."}
        </p>
        <p className="text-ink-soft mt-4 leading-relaxed">
          Hết lượt, các đoạn thu được gửi tới Google để chép lại thành chữ. App không lưu giọng bạn.
        </p>
      </Page>
    )
  }

  const turn = turns[index]
  const own = turn ? { pcm: turn.pcm, sampleRate: MIC_SAMPLE_RATE } : null
  const isLast = index === lines.length - 1
  // Left half way, by a phone call or a locked screen: what was running has to be started again.
  const isStopped = !drill.isRunning && phase !== "done" && phase !== "silent"
  return (
    <Page
      footer={
        <div className="grid grid-cols-2 gap-3">
          <Button variant="soft" onClick={() => void practise(lines, index)}>
            Nghe và nói lại
          </Button>
          <Button
            variant={turn ? "solid" : "outline"}
            onClick={() => (isLast ? finish() : void practise(lines, index + 1))}
          >
            {isLast ? "Xem kết quả" : turn ? "Câu tiếp theo" : "Bỏ qua"}
          </Button>
        </div>
      }
    >
      <div className="flex items-center justify-between gap-4">
        <p className="text-ink-soft tabular-nums">
          Câu {index + 1} trong {lines.length}
        </p>
        <Segments
          label="Tốc độ đọc"
          className="w-44"
          options={[
            { value: "normal", label: "Thường" },
            { value: "slow", label: "Chậm" },
          ]}
          value={speed}
          onChange={(next) => {
            setSpeed(next)
            void practise(lines, index, next)
          }}
        />
      </div>

      <p lang="en" className="font-spoken mt-6 text-[1.75rem] leading-snug font-bold">
        {line.en}
      </p>
      <p className="text-ink-soft mt-2 leading-relaxed">{line.vi}</p>

      <div className="mt-6">
        <CompareStrip
          model={model}
          own={phase === "reading" ? null : own}
          isListening={phase === "listening" && drill.isRunning}
        />
      </div>
      <p role="status" className="mt-4 min-h-14 text-lg leading-snug font-semibold">
        {isStopped ? "Đã dừng giữa câu. Bấm Nghe và nói lại để làm tiếp." : STATUS[phase]}
      </p>
      {(phase === "done" || phase === "silent") && (
        <div className="mt-2 flex gap-3">
          {model && (
            <Button variant="outline" size="medium" onClick={() => void replay(model)}>
              <IconPlayerPlay aria-hidden className="text-partner" />
              Câu mẫu
            </Button>
          )}
          {own && (
            <Button variant="outline" size="medium" onClick={() => void replay(own)}>
              <IconPlayerPlay aria-hidden />
              Giọng bạn
            </Button>
          )}
        </div>
      )}
      <div className="mt-5 space-y-3">
        {drill.error && <Notice tone="problem">{drill.error}</Notice>}
        {voice.note && <Notice>{voice.note}</Notice>}
      </div>
    </Page>
  )
}

function Results({ takes, onRepeat }: { takes: Take[]; onRepeat: (lines: Phrase[]) => void }) {
  const { chosenModels, getClient, goBack } = useApp()
  const drill = useDrill()
  const voice = useDrillVoice()
  const model = chosenModels?.text
  const [clips] = useState(() => takes.map(({ turn }) => turn.pcm))
  const heard = useRequest(
    model
      ? async (signal) => transcribeClips({ client: await getClient(), model, clips, signal })
      : null,
  )
  const results = takes.map(({ line, turn }, index) => ({
    line,
    turn,
    heard: heard.value?.[index] ?? "",
    words: compareWords(line.en, heard.value?.[index] ?? ""),
  }))
  const unclear = results.filter(({ words }) => words.some((word) => !word.isHeard))

  return (
    <Page
      title="Kết quả nói theo"
      footer={
        heard.value && unclear.length > 0 ? (
          <div className="grid grid-cols-2 gap-3">
            <Button variant="soft" onClick={() => onRepeat(unclear.map(({ line }) => line))}>
              Luyện lại {unclear.length} câu
            </Button>
            <Button onClick={() => goBack?.()}>Xong</Button>
          </div>
        ) : (
          <Button className="w-full" onClick={() => goBack?.()}>
            Xong
          </Button>
        )
      }
    >
      <div role="status" className="leading-relaxed">
        {heard.value ? (
          <>
            <p>
              AI nghe đủ từ ở {takes.length - unclear.length} trong {takes.length} câu.
            </p>
            {unclear.length > 0 && (
              <p className="text-ink-soft mt-1">
                Từ gạch đỏ là từ AI không nghe ra, có thể do phát âm, nói nhanh hoặc tiếng ồn. Đây
                không phải điểm phát âm.
              </p>
            )}
          </>
        ) : heard.error ? (
          <div className="space-y-4">
            <Notice tone="problem">{heard.error}</Notice>
            <Button variant="outline" onClick={heard.retry}>
              Nghe lại các câu
            </Button>
          </div>
        ) : (
          <p className="text-ink-soft">
            {model ? `AI đang nghe ${takes.length} câu của bạn` : "Nhập Gemini API key để AI nghe."}
          </p>
        )}
      </div>
      {(drill.error ?? voice.note) && (
        <div className="mt-4">
          <Notice tone={drill.error ? "problem" : "plain"}>{drill.error ?? voice.note}</Notice>
        </div>
      )}

      <ul className="divide-rule border-rule mt-6 divide-y border-y">
        {results.map(({ line, turn, words, heard: text }) => (
          <li key={line.en} className="py-4">
            <p lang="en" className="font-spoken text-xl leading-relaxed">
              {heard.value ? <MarkedWords words={words} /> : line.en}
            </p>
            {heard.value && words.some((word) => !word.isHeard) && (
              <p className="text-ink-soft mt-1 leading-relaxed">
                {text ? (
                  <>
                    AI nghe được:{" "}
                    <span lang="en" className="font-spoken">
                      {text}
                    </span>
                  </>
                ) : (
                  "AI không nghe ra câu này."
                )}
              </p>
            )}
            <div className="mt-2 flex gap-3">
              <Button
                variant="outline"
                size="medium"
                aria-label={`Nghe câu mẫu: ${line.en}`}
                onClick={() =>
                  void drill.run(async (tools) => {
                    await voice.read(line.en, tools)
                  })
                }
              >
                <IconPlayerPlay aria-hidden className="text-partner" />
                Câu mẫu
              </Button>
              <Button
                variant="outline"
                size="medium"
                aria-label={`Nghe giọng bạn: ${line.en}`}
                onClick={() =>
                  void drill.run(({ player, signal }) =>
                    playLine(player, { pcm: turn.pcm, sampleRate: MIC_SAMPLE_RATE }, { signal }),
                  )
                }
              >
                <IconPlayerPlay aria-hidden />
                Giọng bạn
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Page>
  )
}

function MarkedWords({ words }: { words: ReturnType<typeof compareWords> }) {
  return words.map((word, index) => (
    // The words of a line never change order, and can repeat.
    // oxlint-disable-next-line react/no-array-index-key
    <span key={index}>
      {word.isHeard ? (
        word.text
      ) : (
        <span className="decoration-caliper font-bold underline decoration-[3px] underline-offset-4">
          {word.text}
          <span className="sr-only" lang="vi">
            {" "}
            (không nghe ra)
          </span>
        </span>
      )}{" "}
    </span>
  ))
}
