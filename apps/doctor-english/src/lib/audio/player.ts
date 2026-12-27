import { pcm16ToFloat, SPEECH_SAMPLE_RATE } from "./pcm.ts"

/** Plays 24 kHz speech that arrives in pieces, one piece straight after the other. */
export class SpeechPlayer {
  private readonly sources = new Set<AudioBufferSourceNode>()
  private nextStart = 0
  private readonly context: AudioContext

  /** Called with the performance.now() time at which speech began or fell silent. */
  onStart: ((at: number) => void) | null = null
  onIdle: ((at: number) => void) | null = null

  constructor(context: AudioContext) {
    this.context = context
  }

  get isPlaying(): boolean {
    return this.sources.size > 0
  }

  /** Returns the performance.now() time at which this piece will be heard. */
  enqueue(pcm: Int16Array, sampleRate = SPEECH_SAMPLE_RATE): number {
    if (pcm.length === 0) return performance.now()
    const buffer = this.context.createBuffer(1, pcm.length, sampleRate)
    buffer.copyToChannel(pcm16ToFloat(pcm), 0)
    const source = this.context.createBufferSource()
    source.buffer = buffer
    source.connect(this.context.destination)

    const wasIdle = !this.isPlaying
    // A short lead absorbs uneven arrival at the start of a line.
    const earliest = this.context.currentTime + (wasIdle ? 0.08 : 0)
    const startAt = Math.max(this.nextStart, earliest)
    this.nextStart = startAt + buffer.duration
    this.sources.add(source)
    source.onended = () => {
      source.disconnect()
      if (!this.sources.delete(source) || this.isPlaying) return
      this.onIdle?.(performance.now())
    }
    source.start(startAt)
    const heardAt = performance.now() + (startAt - this.context.currentTime) * 1000
    if (wasIdle) this.onStart?.(heardAt)
    return heardAt
  }

  stop() {
    const wasPlaying = this.isPlaying
    for (const source of this.sources) {
      source.onended = null
      source.stop()
      source.disconnect()
    }
    this.sources.clear()
    this.nextStart = 0
    if (wasPlaying) this.onIdle?.(performance.now())
  }

  /** Plays one recording and resolves when it ends or something else stops it. */
  playOnce(pcm: Int16Array, sampleRate = SPEECH_SAMPLE_RATE): Promise<void> {
    this.stop()
    return new Promise((resolve) => {
      if (pcm.length === 0) {
        resolve()
        return
      }
      this.onIdle = () => {
        this.onIdle = null
        resolve()
      }
      this.enqueue(pcm, sampleRate)
    })
  }
}
