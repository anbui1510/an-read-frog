import type { ReactNode } from "react"
import { useEffect, useRef, useState } from "react"
import { useApp } from "../app-context.ts"
import { Button } from "../components/button.tsx"
import { BackButtonPage, Notice } from "../components/layout.tsx"
import { SITUATIONS } from "../content/situations.ts"
import { audioSession, describeAudioError } from "../lib/audio/audio-session.ts"
import { concatPcm16, floatToPcm16, MIC_SAMPLE_RATE } from "../lib/audio/pcm.ts"
import { SpeechDetector } from "../lib/audio/speech-detector.ts"

const RECORDING_MS = 3000
const TRIAL_MINUTES = 1

export function MicCheckScreen() {
  const { chosenModels, open } = useApp()
  const [isOpen, setIsOpen] = useState(audioSession.isMicOpen)
  const [error, setError] = useState<string | null>(null)
  const freeTalk = SITUATIONS.find((situation) => situation.id === "free-talk")!

  const attempt = async (action: () => Promise<void>) => {
    setError(null)
    try {
      await action()
    } catch (failure) {
      setError(describeAudioError(failure))
    }
  }

  return (
    <BackButtonPage title="Kiểm tra micro">
      {error && <Notice tone="problem">{error}</Notice>}
      <ol className="divide-rule border-rule mt-2 divide-y border-y">
        <Step number={1} title="Micro nghe được bạn">
          {isOpen ? (
            <LevelMeter />
          ) : (
            <Button
              className="w-full"
              onClick={() =>
                void attempt(async () => {
                  await audioSession.openMic()
                  setIsOpen(true)
                })
              }
            >
              Mở micro
            </Button>
          )}
        </Step>
        <Step number={2} title="Bạn nghe được loa">
          <Recorder disabled={!isOpen} attempt={attempt} />
        </Step>
        <Step number={3} title="AI nghe và trả lời được">
          <p className="text-ink-soft mb-3 leading-relaxed">
            Nói chuyện thử một phút. Nếu lời thoại hiện đúng câu bạn nói thì mọi thứ đã sẵn sàng.
          </p>
          <Button
            variant="outline"
            className="w-full"
            onClick={() =>
              open(
                chosenModels
                  ? { name: "role-play", rolePlay: freeTalk.rolePlay, minutes: TRIAL_MINUTES }
                  : { name: "settings" },
              )
            }
          >
            {chosenModels ? "Nói thử với AI" : "Nhập Gemini API key"}
          </Button>
        </Step>
      </ol>
      {isOpen && audioSession.sampleRate && (
        <p className="text-ink-soft mt-4 text-[0.9375rem] leading-relaxed">
          Đang dùng {audioSession.micLabel || "micro mặc định"}, {audioSession.sampleRate / 1000}{" "}
          kHz.
        </p>
      )}
    </BackButtonPage>
  )
}

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <li className="py-5">
      <h2 className="mb-3 text-lg font-semibold">
        {number}. {title}
      </h2>
      {children}
    </li>
  )
}

function LevelMeter() {
  const bar = useRef<HTMLDivElement>(null)
  const [heardSpeech, setHeardSpeech] = useState(false)

  useEffect(() => {
    const detector = new SpeechDetector()
    let shown = 0
    return audioSession.onFrame(({ level, at }) => {
      if (detector.push(level, at)?.type === "start") setHeardSpeech(true)
      shown = Math.max(level, shown * 0.85)
      const width = Math.min(1, (shown * 6) ** 0.7)
      bar.current?.style.setProperty("transform", `scaleX(${width})`)
    })
  }, [])

  return (
    <>
      <div className="strip-paper h-10 overflow-hidden border border-(--paper-major) [--second:2.5rem]">
        <div ref={bar} className="bg-ink h-full origin-left scale-x-0" />
      </div>
      <p role="status" className="mt-3 leading-relaxed">
        {heardSpeech
          ? "Đã nghe thấy giọng bạn."
          : "Nói một câu bất kỳ. Thanh đậm phải chạy theo giọng bạn."}
      </p>
    </>
  )
}

function Recorder({
  disabled,
  attempt,
}: {
  disabled: boolean
  attempt: (action: () => Promise<void>) => Promise<void>
}) {
  const [step, setStep] = useState<"ready" | "recording" | "playing" | "done">("ready")
  const stopFrames = useRef<(() => void) | null>(null)
  useEffect(() => () => stopFrames.current?.(), [])

  const run = () =>
    attempt(async () => {
      const player = await audioSession.getPlayer()
      setStep("recording")
      const chunks: Int16Array[] = []
      stopFrames.current = audioSession.onFrame((frame) => chunks.push(floatToPcm16(frame.samples)))
      await new Promise((resolve) => setTimeout(resolve, RECORDING_MS))
      stopFrames.current()
      setStep("playing")
      await player.playOnce(concatPcm16(chunks), MIC_SAMPLE_RATE)
      setStep("done")
    })

  return (
    <>
      <p className="text-ink-soft mb-3 leading-relaxed">
        {step === "done"
          ? "Nếu chưa nghe thấy gì, tăng âm lượng rồi thử lại."
          : "App thu 3 giây rồi phát lại cho bạn nghe."}
      </p>
      <Button
        variant="outline"
        className="w-full"
        disabled={disabled || step === "recording" || step === "playing"}
        onClick={() => void run()}
      >
        {step === "recording"
          ? "Đang thu, bạn nói đi"
          : step === "playing"
            ? "Đang phát lại"
            : step === "done"
              ? "Thu lại 3 giây"
              : "Thu 3 giây"}
      </Button>
    </>
  )
}
