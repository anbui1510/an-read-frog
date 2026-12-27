import type { GoogleGenAI, LiveConnectConfig, LiveServerMessage, Session } from "@google/genai"
import { base64ToPcm16, pcm16ToBase64, SPEECH_SAMPLE_RATE } from "../audio/pcm.ts"

export type LiveEvent =
  | { type: "speech"; pcm: Int16Array; sampleRate: number }
  | { type: "partner-text"; text: string }
  | { type: "learner-text"; text: string }
  | { type: "interrupted" }
  | { type: "turn-complete" }
  | { type: "going-away" }
  | { type: "resume-handle"; handle: string }

export interface LiveLink {
  sendAudio: (pcm: Int16Array) => void
  /** Tells the server the microphone paused, so it does not wait for the rest of a sentence. */
  endAudio: () => void
  sendText: (text: string) => void
  close: () => void
}

export interface LiveConnectArgs {
  system: string
  resumeHandle?: string
  onEvent: (event: LiveEvent) => void
  /** Called once, when a connection that was open has closed. */
  onClose: (reason: string) => void
}

export type LiveConnect = (args: LiveConnectArgs) => Promise<LiveLink>

export interface GeminiLiveOptions {
  client: GoogleGenAI
  model: string
  voice: string
  /** How long a pause may last before the partner answers. */
  silenceMs: number
}

export function createGeminiLiveConnect(options: GeminiLiveOptions): LiveConnect {
  // Without a hint, accented English is sometimes written down as another language. Not every
  // Live model takes the hint, and one that does not refuses the whole connection.
  let useLanguageHint = true
  return async (args) => {
    try {
      return await openSession(options, args, useLanguageHint)
    } catch (error) {
      if (!useLanguageHint || !isRejectedSetup(error)) throw error
      useLanguageHint = false
      return openSession(options, args, false)
    }
  }
}

function isRejectedSetup(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error)
  return /code 100[78]|invalid|unknown name|language/i.test(text) && !/api.?key|quota/i.test(text)
}

async function openSession(
  { client, model, voice, silenceMs }: GeminiLiveOptions,
  { system, resumeHandle, onEvent, onClose }: LiveConnectArgs,
  useLanguageHint: boolean,
): Promise<LiveLink> {
  const { EndSensitivity, Modality } = await import("@google/genai")
  const config: LiveConnectConfig = {
    responseModalities: [Modality.AUDIO],
    systemInstruction: system,
    speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
    inputAudioTranscription: useLanguageHint ? { languageCodes: ["en-US"] } : {},
    outputAudioTranscription: {},
    realtimeInputConfig: {
      automaticActivityDetection: {
        endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
        prefixPaddingMs: 300,
        silenceDurationMs: silenceMs,
      },
    },
    sessionResumption: resumeHandle ? { handle: resumeHandle } : {},
  }

  let isOpen = false
  const session: Session = await client.live.connect({
    model,
    config,
    callbacks: {
      onmessage: (message) => {
        for (const event of readLiveMessage(message)) onEvent(event)
      },
      onclose: (event) => {
        if (!isOpen) return
        isOpen = false
        onClose(event.reason)
      },
    },
  })
  isOpen = true

  const send = (action: () => void) => {
    // The socket can close between two microphone frames; onClose deals with it.
    if (isOpen) action()
  }
  return {
    sendAudio: (pcm) =>
      send(() =>
        session.sendRealtimeInput({
          audio: { data: pcm16ToBase64(pcm), mimeType: "audio/pcm;rate=16000" },
        }),
      ),
    endAudio: () => send(() => session.sendRealtimeInput({ audioStreamEnd: true })),
    sendText: (text) => send(() => session.sendRealtimeInput({ text })),
    close: () => {
      isOpen = false
      session.close()
    },
  }
}

export function readLiveMessage(message: Partial<LiveServerMessage>): LiveEvent[] {
  const events: LiveEvent[] = []
  const content = message.serverContent
  if (content) {
    if (content.interrupted) events.push({ type: "interrupted" })
    const heard = stripTags(content.inputTranscription?.text)
    if (heard) events.push({ type: "learner-text", text: heard })
    for (const part of content.modelTurn?.parts ?? []) {
      const { data, mimeType } = part.inlineData ?? {}
      if (!data || !mimeType?.startsWith("audio/pcm")) continue
      events.push({
        type: "speech",
        pcm: base64ToPcm16(data),
        sampleRate: Number(/rate=(\d+)/.exec(mimeType)?.[1] ?? SPEECH_SAMPLE_RATE),
      })
    }
    const said = stripTags(content.outputTranscription?.text)
    if (said) events.push({ type: "partner-text", text: said })
    if (content.turnComplete) events.push({ type: "turn-complete" })
  }
  const resumption = message.sessionResumptionUpdate
  if (resumption?.resumable && resumption.newHandle) {
    events.push({ type: "resume-handle", handle: resumption.newHandle })
  }
  if (message.goAway) events.push({ type: "going-away" })
  return events
}

/** Transcripts mark sounds as tags, such as "<noise>". */
function stripTags(text: string | undefined): string {
  return text?.replace(/<[a-z_ ]+>/gi, "") ?? ""
}
