import type { MicFrame } from "../audio/audio-session.ts"
import type { SpeechPlayer } from "../audio/player.ts"
import type { SpeechSegment } from "../audio/turn-timing.ts"
import type { RolePlay, SpeakingLevel } from "../lesson/practice.ts"
import type { LiveConnect, LiveEvent, LiveLink } from "./live-link.ts"
import type { TranscriptTurn } from "./role-play-prompt.ts"
import { floatToPcm16, pcm16ToFloat, rms } from "../audio/pcm.ts"
import { SpeechDetector } from "../audio/speech-detector.ts"
import { TRACE_STEP_MS, VoiceTrace } from "../audio/voice-trace.ts"
import { buildRolePlaySystem, STAGE_DIRECTIONS } from "./role-play-prompt.ts"

export type ConversationStatus =
  | "idle"
  | "connecting"
  | "live"
  | "reconnecting"
  | "ended"
  | "failed"

export interface ConversationState {
  status: ConversationStatus
  transcript: TranscriptTurn[]
  /** Finished stretches of speech, in ms from the start of the conversation. */
  segments: SpeechSegment[]
  /** The stretch still going on. */
  speaking: { who: "them" | "you"; sinceMs: number } | null
  /** When the partner finished and the learner's turn began. */
  yourTurnSinceMs: number | null
  isPaused: boolean
  error: unknown
}

export interface ConversationOptions {
  connect: LiveConnect
  player: Pick<SpeechPlayer, "enqueue" | "stop" | "isPlaying" | "onStart" | "onIdle">
  rolePlay: RolePlay
  level: SpeakingLevel
  durationMs: number
  /** Lets the learner talk over the partner. Needs headphones, or the partner hears itself. */
  canInterrupt: boolean
}

const WRAP_UP_BEFORE_MS = 30_000
const OVERTIME_MS = 30_000
/** The room keeps ringing for a moment after the loudspeaker stops. */
const ECHO_TAIL_MS = 150
const MAX_RECONNECTS = 3

export class LiveConversation {
  private state: ConversationState = {
    status: "idle",
    transcript: [],
    segments: [],
    speaking: null,
    yourTurnSinceMs: null,
    isPaused: false,
    error: null,
  }
  /** Loudness over time, for drawing. Changes many times a second, so it is not in the state. */
  readonly trace = new VoiceTrace()
  private readonly listeners = new Set<() => void>()
  private readonly options: ConversationOptions
  private player: ConversationOptions["player"]
  private readonly detector = new SpeechDetector()
  private link: LiveLink | null = null
  // Rises with each connection, so events from one that was replaced are ignored.
  private connection = 0
  private reconnects = 0
  private resumeHandle: string | undefined
  private startedAt = 0
  private mutedUntil = 0
  private partnerTurnDone = false
  private usedHelp = false
  private nextTurnId = 1
  private openTurns: { them: number | null; you: number | null } = { them: null, you: null }
  private timers: ReturnType<typeof setTimeout>[] = []
  private isTimeUp = false

  constructor(options: ConversationOptions) {
    this.options = options
    this.player = options.player
  }

  getState = (): ConversationState => this.state

  // A call, unlike reading the field, does not let TypeScript assume the status is unchanged
  // after an await.
  private getStatus(): ConversationStatus {
    return this.state.status
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Ms since the partner was reached. */
  elapsedMs(now = performance.now()): number {
    return this.startedAt === 0 ? 0 : now - this.startedAt
  }

  async start(): Promise<void> {
    if (this.state.status !== "idle") return
    const { durationMs, rolePlay } = this.options
    this.update({ status: "connecting" })
    this.switchPlayer(this.player)
    try {
      await this.openLink()
    } catch (error) {
      if (this.getStatus() === "connecting") this.finish("failed", error)
      return
    }
    if (this.getStatus() !== "connecting") return

    this.startedAt = performance.now()
    this.update({ status: "live" })
    this.timers.push(
      setTimeout(
        () => this.sendDirection(STAGE_DIRECTIONS.wrapUp),
        Math.max(0, durationMs - WRAP_UP_BEFORE_MS),
      ),
      setTimeout(() => {
        this.isTimeUp = true
        this.endIfQuiet()
      }, durationMs),
      setTimeout(() => this.stop(), durationMs + OVERTIME_MS),
    )
    this.sendDirection(STAGE_DIRECTIONS.open(rolePlay.scenario.openingLine))
  }

  /** iOS ends the microphone and its audio context behind a locked screen; new ones bring a new player. */
  switchPlayer(player: ConversationOptions["player"]) {
    if (player !== this.player) this.releasePlayer()
    this.player = player
    player.onStart = (at) => this.handleSpeechStart(at)
    player.onIdle = (at) => this.handleSpeechIdle(at)
  }

  private releasePlayer() {
    this.player.stop()
    this.player.onStart = null
    this.player.onIdle = null
  }

  /** Feed every microphone frame here for as long as the conversation runs. */
  pushFrame(frame: MicFrame) {
    if (this.state.status !== "live" || this.state.isPaused) return
    const isMuted =
      !this.options.canInterrupt && (this.player.isPlaying || frame.at < this.mutedUntil)
    // Silence rather than nothing: the server times pauses from the audio it receives.
    this.link?.sendAudio(
      isMuted ? new Int16Array(frame.samples.length) : floatToPcm16(frame.samples),
    )
    if (isMuted) return
    this.trace.push("you", this.toElapsed(frame.at), frame.level)

    const event = this.detector.push(frame.level, frame.at)
    if (event?.type === "start") {
      this.closeSpeaking(event.at)
      this.update({
        speaking: { who: "you", sinceMs: this.toElapsed(event.at) },
        yourTurnSinceMs: null,
      })
    } else if (event?.type === "end") {
      this.closeSpeaking(event.at)
      this.endIfQuiet()
    }
  }

  askSlower() {
    this.player.stop()
    this.sendDirection(STAGE_DIRECTIONS.slower)
    this.update({ yourTurnSinceMs: null })
  }

  /** Opening help stops the clock and the microphone. */
  setPaused(isPaused: boolean) {
    if (isPaused === this.state.isPaused || this.state.status !== "live") return
    if (isPaused) {
      this.usedHelp = true
      this.flushLearner()
      this.link?.endAudio()
    }
    this.update({ isPaused, yourTurnSinceMs: null })
  }

  stop() {
    if (this.state.status === "ended" || this.state.status === "failed") return
    this.finish("ended")
  }

  private sendDirection(text: string) {
    this.link?.sendText(text)
  }

  private async openLink() {
    const connection = ++this.connection
    const { rolePlay, level, connect } = this.options
    const history = this.resumeHandle ? [] : this.state.transcript
    const link = await connect({
      system: buildRolePlaySystem(rolePlay, level, history),
      resumeHandle: this.resumeHandle,
      onEvent: (event) => {
        if (connection === this.connection) this.handleEvent(event)
      },
      onClose: (reason) => {
        if (connection === this.connection) void this.reconnect(reason)
      },
    })
    // Stopped, or replaced by a newer connection, while this one was opening.
    if (connection !== this.connection) {
      link.close()
      return
    }
    this.link = link
  }

  private async reconnect(reason: string) {
    if (this.state.status !== "live") return
    this.update({ status: "reconnecting", yourTurnSinceMs: null })
    this.flushLearner()
    const previous = this.link
    this.link = null
    previous?.close()

    let lastError: unknown = new Error(reason || "Abnormal closure")
    while (this.reconnects < MAX_RECONNECTS) {
      this.reconnects++
      try {
        await this.openLink()
        if (this.getStatus() !== "reconnecting") return
        this.closeTurns()
        this.update({ status: "live" })
        this.sendDirection(STAGE_DIRECTIONS.resume)
        return
      } catch (error) {
        if (this.getStatus() !== "reconnecting") return
        lastError = error
        // The server refuses a handle that expired. The transcript is enough to carry on.
        this.resumeHandle = undefined
      }
    }
    this.finish("failed", lastError)
  }

  private handleEvent(event: LiveEvent) {
    switch (event.type) {
      case "speech":
        this.partnerTurnDone = false
        this.tracePartner(event, this.player.enqueue(event.pcm, event.sampleRate))
        break
      case "partner-text":
        this.appendText("them", event.text)
        break
      case "learner-text":
        this.appendText("you", event.text)
        break
      case "interrupted":
        this.player.stop()
        this.closeTurns()
        break
      case "turn-complete":
        this.partnerTurnDone = true
        this.closeTurns()
        if (!this.player.isPlaying) this.openYourTurn(performance.now())
        break
      case "resume-handle":
        this.resumeHandle = event.handle
        break
      case "going-away":
        void this.reconnect("")
        break
      default:
        event satisfies never
    }
  }

  private tracePartner({ pcm, sampleRate }: { pcm: Int16Array; sampleRate: number }, at: number) {
    const samples = pcm16ToFloat(pcm)
    const step = Math.round((sampleRate * TRACE_STEP_MS) / 1000)
    for (let start = 0; start < samples.length; start += step) {
      const level = rms(samples.subarray(start, start + step))
      this.trace.push("them", this.toElapsed(at + (start / sampleRate) * 1000), level)
    }
  }

  private handleSpeechStart(at: number) {
    this.flushLearner()
    this.closeSpeaking(at)
    this.update({
      speaking: { who: "them", sinceMs: this.toElapsed(at) },
      yourTurnSinceMs: null,
    })
  }

  private handleSpeechIdle(at: number) {
    // Speech cut short was queued further ahead than it was heard.
    this.trace.dropAfter("them", this.toElapsed(at))
    this.mutedUntil = at + ECHO_TAIL_MS
    this.closeSpeaking(at)
    if (this.partnerTurnDone) this.openYourTurn(at)
  }

  private openYourTurn(at: number) {
    if (this.isTimeUp) {
      this.endIfQuiet()
      return
    }
    const isWaiting = this.state.status === "live" && !this.state.isPaused && !this.state.speaking
    if (isWaiting) this.update({ yourTurnSinceMs: this.toElapsed(at) })
  }

  private flushLearner() {
    const event = this.detector.flush(performance.now())
    if (event) this.closeSpeaking(event.at)
  }

  private closeSpeaking(at: number) {
    const { speaking, segments } = this.state
    if (!speaking) return
    const endMs = Math.max(speaking.sinceMs, this.toElapsed(at))
    const segment: SpeechSegment = { who: speaking.who, startMs: speaking.sinceMs, endMs }
    if (speaking.who === "you" && this.usedHelp) {
      segment.afterHelp = true
      this.usedHelp = false
    }
    this.update({ speaking: null, segments: [...segments, segment] })
  }

  private endIfQuiet() {
    if (this.isTimeUp && !this.player.isPlaying && !this.state.speaking) this.stop()
  }

  private appendText(who: TranscriptTurn["who"], text: string) {
    const { transcript } = this.state
    const openId = this.openTurns[who]
    if (openId !== null) {
      this.update({
        transcript: transcript.map((turn) =>
          turn.id === openId ? { ...turn, text: turn.text + text } : turn,
        ),
      })
      return
    }
    if (!text.trim()) return
    const turn: TranscriptTurn = { id: this.nextTurnId++, who, text }
    this.openTurns[who] = turn.id
    // The learner's words are transcribed apart from the reply and can arrive after it began.
    const replyIndex =
      who === "you" ? transcript.findIndex((other) => other.id === this.openTurns.them) : -1
    const at = replyIndex === -1 ? transcript.length : replyIndex
    this.update({ transcript: transcript.toSpliced(at, 0, turn) })
  }

  private closeTurns() {
    this.openTurns = { them: null, you: null }
  }

  private finish(status: "ended" | "failed", error: unknown = null) {
    this.flushLearner()
    this.connection++
    this.timers.forEach(clearTimeout)
    this.releasePlayer()
    this.link?.close()
    this.link = null
    this.closeSpeaking(performance.now())
    this.update({ status, error, yourTurnSinceMs: null, isPaused: false })
  }

  private toElapsed(at: number): number {
    return Math.max(0, at - this.startedAt)
  }

  private update(patch: Partial<ConversationState>) {
    this.state = { ...this.state, ...patch }
    for (const listener of this.listeners) listener()
  }
}
