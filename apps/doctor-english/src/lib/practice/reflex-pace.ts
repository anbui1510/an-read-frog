export interface ReflexResult {
  limitMs: number
  inTime: number
  total: number
}

const FIRST_LIMIT_MS = 5000
const SHORTEST_LIMIT_MS = 3000
const LONGEST_LIMIT_MS = 8000
const STEP_MS = 500

/** Less time after a round that went well, more after a hard one. */
export function nextReflexLimit(last: ReflexResult | undefined): number {
  if (!last || last.total === 0) return FIRST_LIMIT_MS
  const share = last.inTime / last.total
  const step = share >= 0.75 ? -STEP_MS : share < 0.5 ? STEP_MS : 0
  return Math.min(LONGEST_LIMIT_MS, Math.max(SHORTEST_LIMIT_MS, last.limitMs + step))
}
