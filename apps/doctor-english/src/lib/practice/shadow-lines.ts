import type { Phrase, Practice } from "../lesson/practice.ts"
import { findUnsupportedNumbers } from "../lesson/quantities.ts"
import { normalizeForMatch } from "../lesson/text.ts"

const MOST_LINES = 10

/**
 * What to say after the app: the learner's own lines of the dialogue, then phrases that were not
 * in them. Lines with a number the lesson does not give are not worth learning by heart.
 */
export function pickShadowLines(practice: Practice, source: string | null): Phrase[] {
  const picked: { line: Phrase; text: string }[] = []
  for (const { en, vi } of [
    ...practice.turns.filter((turn) => turn.isLearner),
    ...practice.phrases,
  ]) {
    const text = normalizeForMatch(en).replace(/[.!?…]+$/, "")
    const isKnown = picked.some((other) => other.text.includes(text))
    if (!text || isKnown || findUnsupportedNumbers(en, source).length > 0) continue
    picked.push({ line: { en, vi }, text })
  }
  return picked.slice(0, MOST_LINES).map(({ line }) => line)
}
