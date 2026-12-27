import type { ConversationState } from "../lib/gemini/live-session.ts"
import type { RolePlay } from "../lib/lesson/practice.ts"
import { IconBulb, IconLanguage, IconRepeat } from "@tabler/icons-react"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { useApp } from "../app-context.ts"
import { Button } from "../components/button.tsx"
import { HintSheet, SayItSheet } from "../components/help-sheets.tsx"
import { Notice, Page, Section, SpokenLine } from "../components/layout.tsx"
import { LiveStrip } from "../components/live-strip.tsx"
import { AudioError, audioSession, describeAudioError } from "../lib/audio/audio-session.ts"
import { computeTimingStats } from "../lib/audio/turn-timing.ts"
import { db } from "../lib/db.ts"
import { describeGeminiError } from "../lib/gemini/client.ts"
import { createGeminiLiveConnect } from "../lib/gemini/live-link.ts"
import { LiveConversation } from "../lib/gemini/live-session.ts"
import { countWords } from "../lib/lesson/text.ts"
import { useWakeLock } from "../lib/use-wake-lock.ts"

export function RolePlayScreen({ rolePlay, minutes }: { rolePlay: RolePlay; minutes: number }) {
  const { settings, chosenModels, getClient, goBack, replace, open } = useApp()
  const [conversation, setConversation] = useState<LiveConversation | null>(null)
  const [isOpening, setIsOpening] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [saidNothing, setSaidNothing] = useState(false)

  const start = async () => {
    if (!chosenModels) return
    setIsOpening(true)
    setError(null)
    setSaidNothing(false)
    try {
      await audioSession.openMic()
      const player = await audioSession.getPlayer()
      setConversation(
        new LiveConversation({
          connect: createGeminiLiveConnect({
            client: await getClient(),
            model: chosenModels.live,
            voice: settings.voice,
            silenceMs: settings.silenceMs,
          }),
          player,
          rolePlay,
          level: settings.level,
          durationMs: minutes * 60_000,
          canInterrupt: settings.canInterrupt,
        }),
      )
    } catch (failure) {
      setError(failure)
    } finally {
      setIsOpening(false)
    }
  }

  const finish = async (state: ConversationState, startedAt: number, durationMs: number) => {
    const spoken = state.transcript.filter((turn) => turn.who === "you")
    if (spoken.length === 0) {
      setConversation(null)
      setError(state.error)
      setSaidNothing(state.status === "ended")
      return
    }
    const words = spoken.reduce((total, turn) => total + countWords(turn.text), 0)
    const id = await db.sessions.add({
      startedAt,
      durationMs,
      rolePlay,
      level: settings.level,
      transcript: state.transcript,
      segments: state.segments,
      stats: computeTimingStats(state.segments, words),
      feedback: null,
    })
    replace({ name: "feedback", sessionId: id })
  }

  if (conversation) {
    return (
      <LiveScreen
        conversation={conversation}
        rolePlay={rolePlay}
        minutes={minutes}
        onFinish={(...result) => void finish(...result)}
      />
    )
  }

  const { scenario } = rolePlay
  return (
    <Page
      onBack={goBack}
      footer={
        chosenModels ? (
          <Button className="w-full" disabled={isOpening} onClick={() => void start()}>
            {isOpening ? "Đang mở micro" : `Bắt đầu nói ${minutes} phút`}
          </Button>
        ) : (
          <Button className="w-full" onClick={() => open({ name: "settings" })}>
            Nhập Gemini API key
          </Button>
        )
      }
    >
      <h1 lang="en" className="font-spoken text-[1.75rem] leading-[1.15] font-bold">
        {rolePlay.title}
      </h1>
      <p className="mt-3 leading-relaxed">{scenario.settingVi}</p>

      {error !== null && (
        <div className="mt-5">
          <Notice tone="problem">
            {error instanceof AudioError ? describeAudioError(error) : describeGeminiError(error)}
          </Notice>
        </div>
      )}
      {saidNothing && (
        <div className="mt-5">
          <Notice tone="problem">
            App chưa nghe được câu nào của bạn, nên không có gì để nhận xét. Vào Cài đặt, bấm Kiểm
            tra micro nếu bạn đã nói.
          </Notice>
        </div>
      )}

      <dl className="divide-rule border-rule mt-6 divide-y border-y">
        <Role label="Bạn là" vi={scenario.learnerRoleVi} en={scenario.learnerRole} />
        <Role label="AI đóng vai" vi={scenario.partnerRoleVi} en={scenario.partnerRole} />
      </dl>

      <Section title="Việc cần làm trong cuộc nói chuyện">
        <ol className="marker:text-ink-soft list-decimal space-y-2 pl-5 leading-relaxed">
          {scenario.steps.map((step) => (
            <li key={step.en}>{step.vi}</li>
          ))}
        </ol>
      </Section>

      {rolePlay.phrases.length > 0 && (
        <Section title="Câu có thể dùng">
          <ul className="space-y-3">
            {rolePlay.phrases.slice(0, 5).map((phrase) => (
              <li key={phrase.en}>
                <SpokenLine en={phrase.en} vi={phrase.vi} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      <p className="text-ink-soft mt-9 text-[0.9375rem] leading-relaxed">
        Đừng nói tên hay thông tin của bệnh nhân thật. Lời bạn nói được gửi tới Google để AI trả
        lời.
        {!settings.canInterrupt &&
          " Hãy đợi AI nói xong rồi mới nói; muốn chen ngang, đeo tai nghe và bật trong Cài đặt."}
      </p>
    </Page>
  )
}

function Role({ label, vi, en }: { label: string; vi: string; en: string }) {
  return (
    <div className="flex gap-4 py-3">
      <dt className="text-ink-soft w-24 shrink-0">{label}</dt>
      <dd>
        <span className="block font-semibold">{vi}</span>
        <span lang="en" className="font-spoken text-ink-soft block">
          {en}
        </span>
      </dd>
    </div>
  )
}

function LiveScreen({
  conversation,
  rolePlay,
  minutes,
  onFinish,
}: {
  conversation: LiveConversation
  rolePlay: RolePlay
  minutes: number
  onFinish: (state: ConversationState, startedAt: number, durationMs: number) => void
}) {
  const { settings } = useApp()
  const state = useSyncExternalStore(conversation.subscribe, conversation.getState)
  const [help, setHelp] = useState<"hint" | "say-it" | null>(null)
  const isRunning = state.status !== "ended" && state.status !== "failed"
  useWakeLock(isRunning)

  const finish = useRef(onFinish)
  useEffect(() => {
    finish.current = onFinish
  })
  useEffect(() => {
    const startedAt = Date.now()
    let isReported = false
    const stopListening = conversation.subscribe(() => {
      const current = conversation.getState()
      if (isReported || (current.status !== "ended" && current.status !== "failed")) return
      isReported = true
      finish.current(current, startedAt, conversation.elapsedMs())
    })
    const stopFrames = audioSession.onFrame((frame) => conversation.pushFrame(frame))
    void conversation.start()
    return () => {
      stopListening()
      stopFrames()
    }
  }, [conversation])

  // iOS cuts the microphone of an app that left the screen, so pick it up again on return.
  useEffect(() => {
    const recover = async () => {
      if (document.visibilityState !== "visible") return
      try {
        await audioSession.openMic()
        conversation.switchPlayer(await audioSession.getPlayer())
      } catch {
        // What was said so far still gets its feedback.
        conversation.stop()
      }
    }
    document.addEventListener("visibilitychange", recover)
    return () => document.removeEventListener("visibilitychange", recover)
  }, [conversation])

  const openHelp = (kind: "hint" | "say-it") => {
    conversation.setPaused(true)
    setHelp(kind)
  }
  const closeHelp = () => {
    conversation.setPaused(false)
    setHelp(null)
  }

  const isLive = state.status === "live"
  const lastPartnerLine = state.transcript.findLast((turn) => turn.who === "them")?.text.trim()
  const lastOwnLine = state.transcript.findLast((turn) => turn.who === "you")?.text.trim()

  return (
    <div className="mx-auto flex h-dvh w-full max-w-xl flex-col">
      <header className="safe-top flex items-center justify-between gap-3 px-5 pb-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{rolePlay.scenario.partnerRoleVi}</p>
          <RemainingTime conversation={conversation} minutes={minutes} />
        </div>
        <Button variant="stop" size="medium" onClick={() => conversation.stop()}>
          Kết thúc
        </Button>
      </header>

      <LiveStrip conversation={conversation} />

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-5">
        <p role="status" className="text-lg font-semibold">
          {describeStatus(state)}
        </p>
        {settings.showCaptions && lastPartnerLine && (
          <p lang="en" className="font-spoken text-partner mt-4 text-[1.625rem] leading-snug">
            {lastPartnerLine}
          </p>
        )}
        {settings.showCaptions && lastOwnLine && (
          <p lang="en" className="font-spoken mt-auto pt-6 text-lg leading-snug">
            {lastOwnLine}
          </p>
        )}
      </div>

      <div className="safe-bottom border-rule grid grid-cols-3 gap-2 border-t px-4 pt-3">
        <HelpButton
          icon={<IconBulb aria-hidden />}
          disabled={!isLive}
          onClick={() => openHelp("hint")}
        >
          Gợi ý
        </HelpButton>
        <HelpButton
          icon={<IconRepeat aria-hidden />}
          disabled={!isLive || !lastPartnerLine}
          onClick={() => conversation.askSlower()}
        >
          Nói chậm lại
        </HelpButton>
        <HelpButton
          icon={<IconLanguage aria-hidden />}
          disabled={!isLive}
          onClick={() => openHelp("say-it")}
        >
          Nói câu này thế nào?
        </HelpButton>
      </div>

      <HintSheet
        open={help === "hint"}
        rolePlay={rolePlay}
        transcript={state.transcript}
        onClose={closeHelp}
      />
      <SayItSheet
        open={help === "say-it"}
        rolePlay={rolePlay}
        transcript={state.transcript}
        onClose={closeHelp}
      />
    </div>
  )
}

function HelpButton({
  icon,
  children,
  ...props
}: {
  icon: React.ReactNode
  children: string
  disabled: boolean
  onClick: () => void
}) {
  return (
    <Button
      variant="soft"
      className="min-h-19 flex-col gap-1.5 px-2 text-sm leading-tight"
      {...props}
    >
      {icon}
      {children}
    </Button>
  )
}

function describeStatus({
  status,
  speaking,
  isPaused,
  yourTurnSinceMs,
}: ConversationState): string {
  if (status === "idle" || status === "connecting") return "Đang nối tới Gemini"
  if (status === "reconnecting") return "Mất kết nối, đang nối lại"
  if (status !== "live") return "Đã kết thúc"
  if (isPaused) return "Đang tạm dừng"
  if (speaking?.who === "them") return "Đang nghe họ nói"
  if (speaking?.who === "you") return "Bạn đang nói"
  return yourTurnSinceMs === null ? "Đợi họ trả lời" : "Đến lượt bạn"
}

function RemainingTime({
  conversation,
  minutes,
}: {
  conversation: LiveConversation
  minutes: number
}) {
  const [seconds, setSeconds] = useState(minutes * 60)
  useEffect(() => {
    const timer = setInterval(() => {
      setSeconds(Math.max(0, Math.ceil(minutes * 60 - conversation.elapsedMs() / 1000)))
    }, 500)
    return () => clearInterval(timer)
  }, [conversation, minutes])
  return (
    <p className="text-ink-soft text-[0.9375rem] tabular-nums">
      Còn {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </p>
  )
}
