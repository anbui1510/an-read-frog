import type { GoogleGenAI, Part } from "@google/genai"
import type { RolePlay, SpeakingLevel } from "../lesson/practice.ts"
import type { TranscriptTurn } from "./role-play-prompt.ts"
import { bytesToBase64, encodeWav } from "../audio/pcm.ts"
import { findUnsupportedNumbers } from "../lesson/quantities.ts"
import { z } from "../zod.ts"
import { generateJson } from "./client.ts"
import { LEVEL_GUIDE } from "./practice.ts"

const hintSchema = z.object({
  hints: z
    .array(z.object({ en: z.string(), vi: z.string() }))
    .min(1)
    .max(3),
})

const sayItSchema = z.object({
  heardVi: z.string().describe("What the learner said, in Vietnamese"),
  en: z.string().describe("The same thing in English, ready to say"),
  shorterEn: z.string().describe("An even shorter way to say it"),
})

export type Hint = z.infer<typeof hintSchema>["hints"][number]
export type SayIt = z.infer<typeof sayItSchema>

interface HelpContext {
  client: GoogleGenAI
  model: string
  rolePlay: RolePlay
  level: SpeakingLevel
  transcript: TranscriptTurn[]
  signal?: AbortSignal
}

export async function createHints(context: HelpContext): Promise<Hint[]> {
  const { rolePlay } = context
  const { hints } = await generateJson({
    ...context,
    schema: hintSchema,
    system: `${describeScene(context)}

The learner does not know what to say next. Give 3 different lines they could say right now, each one sentence, with a Vietnamese translation. Move towards the first goal that is not done yet. Never give a number, dose or medical fact that is not in the list above.`,
    parts: [{ text: writeTranscript(context.transcript) }],
  })
  const known = [...rolePlay.facts.map((fact) => `${fact.claim} ${fact.quote}`)]
    .concat(context.transcript.map((turn) => turn.text))
    .join(" ")
  return hints.filter((hint) => findUnsupportedNumbers(hint.en, known).length === 0)
}

/** Turns a Vietnamese recording into the English line for this moment of the scene. */
export function createSayIt(context: HelpContext & { recording: Int16Array }): Promise<SayIt> {
  const audio: Part = {
    inlineData: { mimeType: "audio/wav", data: bytesToBase64(encodeWav(context.recording)) },
  }
  return generateJson({
    ...context,
    schema: sayItSchema,
    system: `${describeScene(context)}

The recording is the learner saying in Vietnamese what they want to tell the partner next. Give it in English at their level. Keep the meaning, and add no medical information of your own.`,
    parts: [{ text: writeTranscript(context.transcript) }, audio],
  })
}

function describeScene({ rolePlay, level }: HelpContext): string {
  const { scenario, facts } = rolePlay
  return `A Vietnamese paediatrician is in the middle of a spoken English role-play.
Setting: ${scenario.setting}
Partner: ${scenario.partnerRole}
Learner: ${scenario.learnerRole}
Goals:
${scenario.steps.map((step, index) => `${index + 1}. ${step.en}`).join("\n")}
Medical facts that may be used:
${facts.map((fact) => `- ${fact.claim}`).join("\n") || "- none"}
English level: ${LEVEL_GUIDE[level]}.`
}

function writeTranscript(transcript: TranscriptTurn[]): string {
  const lines = transcript
    .slice(-10)
    .map((turn) => `${turn.who === "you" ? "LEARNER" : "PARTNER"}: ${turn.text.trim()}`)
  return `<conversation>\n${lines.join("\n") || "(not started)"}\n</conversation>`
}
