import type { GoogleGenAI } from "@google/genai"
import { base64ToPcm16, SPEECH_SAMPLE_RATE } from "../audio/pcm.ts"

export interface SpokenLine {
  pcm: Int16Array
  sampleRate: number
}

/** Reads one line aloud. */
export async function speakLine(options: {
  client: GoogleGenAI
  model: string
  voice: string
  text: string
}): Promise<SpokenLine> {
  const { Modality } = await import("@google/genai")
  const response = await options.client.models.generateContent({
    model: options.model,
    contents: [{ role: "user", parts: [{ text: `Say clearly, at a calm pace: ${options.text}` }] }],
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: options.voice } } },
    },
  })
  const audio = response.candidates?.[0]?.content?.parts?.find((part) => part.inlineData?.data)
  if (!audio?.inlineData?.data) throw new Error("The speech model returned no audio")
  return {
    pcm: base64ToPcm16(audio.inlineData.data),
    sampleRate: Number(
      /rate=(\d+)/.exec(audio.inlineData.mimeType ?? "")?.[1] ?? SPEECH_SAMPLE_RATE,
    ),
  }
}
