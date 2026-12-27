import { findUnsupportedNumbers } from "./quantities.ts"
import { normalizeForMatch } from "./text.ts"

/**
 * The model is asked to back every medical fact with a sentence copied from the lesson.
 * These checks run in code, so a fact the model made up never reaches a conversation.
 */

/** Whether the source holds the quote word for word. Very short quotes prove nothing. */
export function isQuoteInSource(quote: string, source: string): boolean {
  const wanted = normalizeForMatch(quote).replace(/^["'\s.…]+|["'\s.…]+$/g, "")
  return wanted.length >= 12 && normalizeForMatch(source).includes(wanted)
}

export interface QuotedFact {
  claim: string
  claimVi: string
  quote: string
}

/** Keeps the facts whose quote is in the source and covers every number in the claim. */
export function keepSupportedFacts<Fact extends QuotedFact>(facts: Fact[], source: string): Fact[] {
  return facts.filter(
    (fact) =>
      isQuoteInSource(fact.quote, source) &&
      findUnsupportedNumbers(`${fact.claim} ${fact.claimVi}`, fact.quote).length === 0,
  )
}
