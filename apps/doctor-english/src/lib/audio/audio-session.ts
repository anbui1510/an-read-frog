import micWorkletUrl from "./mic-worklet.js?url&no-inline"
import { Downsampler, rms } from "./pcm.ts"
import { SpeechPlayer } from "./player.ts"

export interface MicFrame {
  /** 16 kHz samples. */
  samples: Float32Array
  level: number
  /** When the frame began, on the performance.now() clock. */
  at: number
}

export type AudioErrorCode =
  | "mic-denied"
  | "mic-missing"
  | "mic-busy"
  | "mic-unsupported"
  | "playback-blocked"

export class AudioError extends Error {
  readonly code: AudioErrorCode
  constructor(code: AudioErrorCode, options?: ErrorOptions) {
    super(code, options)
    this.name = "AudioError"
    this.code = code
  }
}

interface SafariAudioSession {
  type: "auto" | "playback" | "play-and-record"
}

function setAudioSessionType(type: SafariAudioSession["type"]) {
  // Safari only. Without it iOS may play the partner through the earpiece, or not at all when
  // the ring switch is on silent.
  const session = (navigator as Navigator & { audioSession?: SafariAudioSession }).audioSession
  if (session) session.type = type
}

/**
 * The one microphone stream and AudioContext the app uses.
 *
 * iOS asks for the microphone again on each getUserMedia() in a home-screen app, so the stream
 * stays open between conversations and closes only when the app goes to the background.
 *
 * The unlocking follows Read Frog's web-audio-controller.ts (GPL-3.0): Safari starts a context
 * only from a tap, and never settles a resume() it refused.
 */
export class AudioSession {
  private context: AudioContext | null = null
  private stream: MediaStream | null = null
  private capture: { source: MediaStreamAudioSourceNode; worklet: AudioWorkletNode } | null = null
  private player: SpeechPlayer | null = null
  private readonly listeners = new Set<(frame: MicFrame) => void>()
  private opening: Promise<void> | null = null

  get isMicOpen(): boolean {
    return this.stream?.getAudioTracks()[0]?.readyState === "live"
  }

  /** The device's own rate, shown on the microphone check. */
  get sampleRate(): number | null {
    return this.context?.sampleRate ?? null
  }

  get micLabel(): string {
    return this.stream?.getAudioTracks()[0]?.label ?? ""
  }

  /** Call from a tap. */
  openMic(): Promise<void> {
    if (this.isMicOpen && this.capture && this.context) return this.resume(this.context)
    this.opening ??= this.startMic().finally(() => (this.opening = null))
    return this.opening
  }

  /** Call from a tap, when only playback is needed. */
  async getPlayer(): Promise<SpeechPlayer> {
    if (!this.context) {
      setAudioSessionType("playback")
      this.context = new AudioContext()
    }
    await this.resume(this.context)
    return (this.player ??= new SpeechPlayer(this.context))
  }

  onFrame(listener: (frame: MicFrame) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  closeMic() {
    this.capture?.source.disconnect()
    this.capture?.worklet.disconnect()
    if (this.capture) this.capture.worklet.port.onmessage = null
    this.capture = null
    this.stream?.getTracks().forEach((track) => track.stop())
    this.stream = null
  }

  private async startMic() {
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === "undefined") {
      throw new AudioError("mic-unsupported")
    }
    this.closeMic()
    setAudioSessionType("play-and-record")
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      })
    } catch (error) {
      throw toMicError(error)
    }

    // Opening the microphone can change the hardware rate on iOS. A context made before that
    // keeps the old rate and plays distorted, so this one starts after.
    this.player?.stop()
    this.player = null
    const previous = this.context
    const context = new AudioContext()
    this.context = context
    void previous?.close()
    this.stream = stream

    try {
      await this.resume(context)
      await context.audioWorklet.addModule(micWorkletUrl)
    } catch (error) {
      this.closeMic()
      throw error instanceof AudioError
        ? error
        : new AudioError("mic-unsupported", { cause: error })
    }

    const source = context.createMediaStreamSource(stream)
    const worklet = new AudioWorkletNode(context, "mic-capture")
    const downsampler = new Downsampler(context.sampleRate)
    worklet.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
      const samples = downsampler.process(data)
      const at = performance.now() - (data.length / context.sampleRate) * 1000
      const frame = { samples, level: rms(data), at }
      for (const listener of this.listeners) listener(frame)
    }
    source.connect(worklet)
    // A node that leads nowhere is not run by every browser. The worklet writes no output, so
    // this stays silent.
    worklet.connect(context.destination)
    this.capture = { source, worklet }
  }

  private async resume(context: AudioContext) {
    // iOS reports "interrupted" after a call or a locked screen.
    if (context.state !== "running") {
      const settled = await Promise.race([
        context.resume().then(
          () => true,
          () => false,
        ),
        new Promise<false>((resolve) => setTimeout(() => resolve(false), 3000)),
      ])
      if (!settled) throw new AudioError("playback-blocked")
    }
  }
}

function toMicError(error: unknown): AudioError {
  const name = error instanceof DOMException ? error.name : ""
  if (name === "NotAllowedError" || name === "SecurityError") {
    return new AudioError("mic-denied", { cause: error })
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return new AudioError("mic-missing", { cause: error })
  }
  return new AudioError("mic-busy", { cause: error })
}

export function describeAudioError(error: unknown): string {
  const code = error instanceof AudioError ? error.code : null
  switch (code) {
    case "mic-denied":
      return "Micro đang bị chặn. Mở Cài đặt iPhone, tìm Safari, chọn Micro rồi chọn Cho phép. Sau đó đóng hẳn app và mở lại."
    case "mic-missing":
      return "Không tìm thấy micro. Nếu đang dùng tai nghe, hãy ngắt rồi nối lại."
    case "mic-busy":
      return "Micro đang được dùng ở nơi khác. Kết thúc cuộc gọi hoặc app đang ghi âm rồi thử lại."
    case "mic-unsupported":
      return "Trình duyệt này không thu âm được. Cần iOS 16.4 trở lên."
    case "playback-blocked":
      return "iPhone chưa cho phát âm thanh. Chạm lại nút vừa bấm."
    default:
      return "Âm thanh gặp lỗi. Đóng hẳn app, mở lại rồi thử lần nữa."
  }
}

export const audioSession = new AudioSession()
