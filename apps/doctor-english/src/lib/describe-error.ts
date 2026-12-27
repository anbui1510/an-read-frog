import { AudioError, describeAudioError } from "./audio/audio-session.ts"
import { describeGeminiError } from "./gemini/client.ts"

/** For steps that use both the microphone or loudspeaker and Gemini. */
export function describeError(error: unknown): string {
  return error instanceof AudioError ? describeAudioError(error) : describeGeminiError(error)
}
