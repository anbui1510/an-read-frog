import { SPEAKING_LEVELS } from "./lesson/practice.ts"
import { z } from "./zod.ts"

export const VOICES = [
  { id: "Kore", label: "Kore, giọng nữ rõ" },
  { id: "Aoede", label: "Aoede, giọng nữ nhẹ" },
  { id: "Puck", label: "Puck, giọng nam vui" },
  { id: "Charon", label: "Charon, giọng nam trầm" },
] as const

export const PAUSE_OPTIONS = [
  { ms: 700, label: "Ngắn" },
  { ms: 1300, label: "Vừa" },
  { ms: 2200, label: "Dài" },
] as const

export const settingsSchema = z.object({
  level: z.enum(SPEAKING_LEVELS).default("A2"),
  voice: z.string().default("Kore"),
  minutes: z.number().int().min(2).max(9).default(5),
  silenceMs: z.number().int().min(300).max(5000).default(1300),
  canInterrupt: z.boolean().default(false),
  showCaptions: z.boolean().default(true),
  /** The character the learner plays in the lessons, separated by commas. */
  learnerNames: z.string().default(""),
  liveModel: z.string().default(""),
  textModel: z.string().default(""),
  speechModel: z.string().default(""),
})

export type Settings = z.infer<typeof settingsSchema>

export const DEFAULT_SETTINGS: Settings = settingsSchema.parse({})

export function splitLearnerNames(names: string): string[] {
  return names
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean)
}
