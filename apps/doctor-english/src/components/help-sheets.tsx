import type { Hint, SayIt } from "../lib/gemini/help.ts"
import type { TranscriptTurn } from "../lib/gemini/role-play-prompt.ts"
import type { RolePlay } from "../lib/lesson/practice.ts"
import { useEffect, useRef, useState } from "react"
import { useApp } from "../app-context.ts"
import { audioSession } from "../lib/audio/audio-session.ts"
import { concatPcm16, floatToPcm16 } from "../lib/audio/pcm.ts"
import { describeGeminiError } from "../lib/gemini/client.ts"
import { createHints, createSayIt } from "../lib/gemini/help.ts"
import { Button } from "./button.tsx"
import { Notice, SpokenLine } from "./layout.tsx"
import { Sheet } from "./sheet.tsx"

const BACK_TO_TALKING = "Quay lại nói chuyện"
const MAX_RECORDING_MS = 30_000

interface HelpSheetProps {
  open: boolean
  rolePlay: RolePlay
  transcript: TranscriptTurn[]
  onClose: () => void
}

export function HintSheet(props: HelpSheetProps) {
  return (
    <Sheet
      open={props.open}
      onClose={props.onClose}
      title="Bạn có thể nói"
      closeLabel={BACK_TO_TALKING}
    >
      <Hints {...props} />
    </Sheet>
  )
}

/** Mounted afresh each time the sheet opens, so the hints fit the last line. */
function Hints({ rolePlay, transcript }: HelpSheetProps) {
  const { settings, chosenModels, getClient } = useApp()
  const { level } = settings
  const [hints, setHints] = useState<Hint[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The transcript is still while the sheet is open; keep the one it opened with.
  const [openedWith] = useState(transcript)
  const model = chosenModels?.text

  useEffect(() => {
    if (!model) return undefined
    const controller = new AbortController()
    const load = async () => {
      try {
        const client = await getClient()
        const { signal } = controller
        const created = await createHints({
          client,
          model,
          rolePlay,
          level,
          transcript: openedWith,
          signal,
        })
        if (!signal.aborted) setHints(created)
      } catch (failure) {
        if (!controller.signal.aborted) setError(describeGeminiError(failure))
      }
    }
    void load()
    return () => controller.abort()
  }, [getClient, model, rolePlay, level, openedWith])

  // Hints with a number from nowhere are dropped, and that can be all of them.
  const isDone = hints !== null || error !== null
  const lines = hints?.length ? hints : isDone ? rolePlay.phrases.slice(0, 3) : []
  return (
    <>
      {error && <Notice tone="problem">{error}</Notice>}
      {!isDone && <p className="text-ink-soft">Đang nghĩ câu hợp với lúc này</p>}
      <ul className="mt-3 space-y-5">
        {lines.map((line) => (
          <li key={line.en}>
            <SpokenLine en={line.en} vi={line.vi} />
          </li>
        ))}
      </ul>
      <h3 className="mt-8 font-semibold">Việc cần làm</h3>
      <ol className="marker:text-ink-soft mt-2 list-decimal space-y-1.5 pl-5 leading-relaxed">
        {rolePlay.scenario.steps.map((step) => (
          <li key={step.en}>{step.vi}</li>
        ))}
      </ol>
    </>
  )
}

export function SayItSheet(props: HelpSheetProps) {
  return (
    <Sheet
      open={props.open}
      onClose={props.onClose}
      title="Nói câu này thế nào?"
      closeLabel={BACK_TO_TALKING}
    >
      <SayItForm {...props} />
    </Sheet>
  )
}

function SayItForm({ rolePlay, transcript }: HelpSheetProps) {
  const { settings, chosenModels, getClient } = useApp()
  const { level } = settings
  const [step, setStep] = useState<"ready" | "recording" | "asking">("ready")
  const [answer, setAnswer] = useState<SayIt | null>(null)
  const [error, setError] = useState<string | null>(null)
  const stopRecording = useRef<(() => Int16Array) | null>(null)
  const request = useRef<AbortController | null>(null)

  useEffect(
    () => () => {
      stopRecording.current?.()
      request.current?.abort()
    },
    [],
  )

  const record = () => {
    const chunks: Int16Array[] = []
    let recordedMs = 0
    setError(null)
    setAnswer(null)
    setStep("recording")
    const stopFrames = audioSession.onFrame((frame) => {
      if (recordedMs >= MAX_RECORDING_MS) return
      chunks.push(floatToPcm16(frame.samples))
      recordedMs += frame.samples.length / 16
    })
    stopRecording.current = () => {
      stopFrames()
      stopRecording.current = null
      return concatPcm16(chunks)
    }
  }

  const ask = async () => {
    const recording = stopRecording.current?.()
    if (!recording || !chosenModels) return
    const controller = new AbortController()
    const { signal } = controller
    request.current = controller
    setStep("asking")
    try {
      const client = await getClient()
      const model = chosenModels.text
      const result = await createSayIt({
        client,
        model,
        rolePlay,
        level,
        transcript,
        recording,
        signal,
      })
      if (!signal.aborted) setAnswer(result)
    } catch (failure) {
      if (!signal.aborted) setError(describeGeminiError(failure))
    } finally {
      if (!signal.aborted) setStep("ready")
    }
  }

  return (
    <>
      {answer ? (
        <div className="space-y-5">
          <p className="text-ink-soft">{answer.heardVi}</p>
          <p lang="en" className="font-spoken text-2xl leading-snug font-bold">
            {answer.en}
          </p>
          {answer.shorterEn && answer.shorterEn !== answer.en && (
            <p className="leading-relaxed">
              Ngắn hơn:{" "}
              <span lang="en" className="font-spoken text-lg">
                {answer.shorterEn}
              </span>
            </p>
          )}
        </div>
      ) : (
        <p className="text-ink-soft leading-relaxed">
          {step === "recording"
            ? "Đang nghe. Nói bằng tiếng Việt điều bạn muốn nói."
            : "Nói bằng tiếng Việt, app sẽ đưa câu tiếng Anh vừa sức bạn."}
        </p>
      )}
      {error && (
        <div className="mt-4">
          <Notice tone="problem">{error}</Notice>
        </div>
      )}
      <Button
        className="mt-6 w-full"
        variant={step === "recording" ? "stop" : answer ? "outline" : "solid"}
        disabled={step === "asking"}
        onClick={() => (step === "recording" ? void ask() : record())}
      >
        {step === "recording"
          ? "Nói xong"
          : step === "asking"
            ? "Đang chuyển sang tiếng Anh"
            : answer
              ? "Hỏi câu khác"
              : "Bắt đầu nói tiếng Việt"}
      </Button>
    </>
  )
}
