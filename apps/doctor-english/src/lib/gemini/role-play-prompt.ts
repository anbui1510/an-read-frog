import type { RolePlay, SpeakingLevel } from "../lesson/practice.ts"
import { LEVEL_GUIDE } from "./practice.ts"

export interface TranscriptTurn {
  id: number
  who: "them" | "you"
  text: string
}

export function buildRolePlaySystem(
  rolePlay: RolePlay,
  level: SpeakingLevel,
  history: TranscriptTurn[] = [],
): string {
  const { scenario, facts } = rolePlay
  const sections = [
    `You are playing a role in a spoken English practice with a Vietnamese paediatrician. Stay in character the whole time and speak only English.

Setting: ${scenario.setting}
You are: ${scenario.partnerRole}
The learner is: ${scenario.learnerRole}

The learner is trying to:
${scenario.steps.map((step, index) => `${index + 1}. ${step.en}`).join("\n")}`,

    `How to speak:
- Speak at the learner's level. ${LEVEL_GUIDE[level]}. Use a calm pace and clear words.
- Say one or two short sentences, then stop and let the learner talk. Ask one question at a time.
- Answer what the learner actually said. If something was unclear, ask about it the way your character would.
- Never correct the learner's English, comment on it, or praise it. Feedback comes later.
- Give the learner room to reach each goal. Bring the scene back to it if it drifts, and never say or list the goals.
- If the learner is stuck, help in character, for example by offering a choice of two answers.
- If the learner says a real patient's full name or ID, do not repeat it.`,

    facts.length > 0
      ? `Medical content: the facts below are all you know about the medicine here.
${facts.map((fact) => `- ${fact.claim}`).join("\n")}
Never state a dose, a number, a result, an indication or a risk that is not in this list. If the learner asks for one, say in character that you are not sure, or ask them what they think.`
      : `Medical content: never state a dose, a normal range, a test result, an indication or a risk as a fact. Describe only what your character sees and feels. If the learner asks for medical information, say in character that you are not sure, or ask them what they think.`,

    `Text messages in square brackets come from the app, not from the learner. Follow them without mentioning them.`,
  ]
  if (history.length > 0) {
    sections.push(
      `The connection dropped. This is the conversation so far; carry on from the last line without starting over.
${history.map((turn) => `${turn.who === "you" ? "Learner" : "You"}: ${turn.text}`).join("\n")}`,
    )
  }
  return sections.join("\n\n")
}

export const STAGE_DIRECTIONS = {
  open: (line: string) =>
    `[Start the scene now. Say this line, or one very close to it: "${line}"]`,
  slower:
    "[Say your last line again, more slowly and with simpler words. Keep to that slower pace from now on.]",
  resume: "[The connection is back. Carry on with your next line.]",
  wrapUp: "[Time is nearly up. Bring the scene to a natural end in your next line or two.]",
} as const
