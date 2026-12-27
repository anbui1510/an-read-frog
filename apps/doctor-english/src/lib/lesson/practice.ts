import type { Lesson } from "./schema.ts"
import { z } from "../zod.ts"
import { lessonContent } from "./content.ts"

export const SPEAKING_LEVELS = ["A2", "B1", "B2"] as const
export type SpeakingLevel = (typeof SPEAKING_LEVELS)[number]

export const scenarioSchema = z.object({
  setting: z.string().describe("Where and when, in one or two English sentences"),
  settingVi: z.string().describe("The same in Vietnamese"),
  partnerRole: z.string().describe("Who the AI plays, e.g. 'Mother of a 6-month-old boy'"),
  partnerRoleVi: z.string(),
  learnerRole: z.string().describe("Who the learner plays, e.g. 'Paediatric cardiologist'"),
  learnerRoleVi: z.string(),
  openingLine: z.string().describe("The partner's first line, one short sentence"),
  steps: z
    .array(z.object({ en: z.string(), vi: z.string() }))
    .min(2)
    .max(5)
    .describe("What the learner should get done, in order"),
})

export const phraseSchema = z.object({
  en: z.string(),
  vi: z.string(),
  when: z.string().optional().describe("When to use it, in Vietnamese, a few words"),
})

export const practiceSchema = z.object({
  scenario: scenarioSchema,
  turns: z
    .array(
      z.object({
        speaker: z.string(),
        isLearner: z.boolean(),
        en: z.string(),
        vi: z.string(),
      }),
    )
    .min(4)
    .max(16),
  phrases: z.array(phraseSchema).min(3).max(8),
  facts: z.array(z.object({ claim: z.string(), claimVi: z.string(), quote: z.string() })).max(12),
})

export type Scenario = z.infer<typeof scenarioSchema>
export type Phrase = z.infer<typeof phraseSchema>
export type PracticeContent = z.infer<typeof practiceSchema>

export interface Practice extends PracticeContent {
  lessonId: string
  level: SpeakingLevel
  createdAt: number
  /** How many facts were dropped because the lesson does not back them. */
  droppedFacts: number
}

/** What a role-play needs, whether it comes from a lesson or from a ready-made situation. */
export interface RolePlay {
  title: string
  scenario: Scenario
  phrases: Phrase[]
  facts: PracticeContent["facts"]
  /** The lesson text that feedback is checked against. */
  source: string | null
  lessonId: string | null
}

export function rolePlayFromPractice(lesson: Lesson, practice: Practice): RolePlay {
  return {
    title: lesson.title,
    scenario: practice.scenario,
    phrases: practice.phrases,
    facts: practice.facts,
    source: lessonContent(lesson),
    lessonId: lesson.id,
  }
}
