import type { GoogleGenAI, Part } from "@google/genai"
import { bytesToBase64, encodeWav } from "../audio/pcm.ts"
import { z } from "../zod.ts"
import { generateJson } from "./client.ts"

const transcriptSchema = z.object({
  clips: z.array(
    z.object({
      index: z.number().int().describe("Clip number, from 1"),
      heard: z.string().describe("The words in the clip, exactly as spoken"),
    }),
  ),
})

/**
 * Writes down what each recording says. The model is not told what the learner was meant to say:
 * once it knows, it tends to hear that.
 */
export async function transcribeClips(options: {
  client: GoogleGenAI
  model: string
  clips: Int16Array[]
  signal?: AbortSignal
}): Promise<string[]> {
  const { clips } = options
  if (clips.length === 0) return []
  const transcript = await generateJson({
    client: options.client,
    model: options.model,
    schema: transcriptSchema,
    system: `Write down exactly the English words spoken in each numbered clip. The speaker is a Vietnamese doctor learning English. Keep every mistake: do not correct grammar, do not add an ending you did not hear, and do not guess at what was meant. Where a sound is no clear word, leave it out. If a clip has no speech, return an empty string for it. Write numbers as words.`,
    parts: clips.flatMap((pcm, index): Part[] => [
      { text: `Clip ${index + 1}:` },
      { inlineData: { mimeType: "audio/wav", data: bytesToBase64(encodeWav(pcm)) } },
    ]),
    signal: options.signal,
  })
  return clips.map(
    (_, index) => transcript.clips.find((clip) => clip.index === index + 1)?.heard.trim() ?? "",
  )
}
