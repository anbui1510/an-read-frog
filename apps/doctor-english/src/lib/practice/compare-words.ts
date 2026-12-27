export interface ComparedWord {
  /** As written in the line, with its punctuation. */
  text: string
  isHeard: boolean
}

const CONTRACTIONS: [ending: RegExp, full: string][] = [
  [/^won't$/, "will not"],
  [/^can't$/, "can not"],
  [/^cannot$/, "can not"],
  [/^let's$/, "let us"],
  [/n't$/, " not"],
  [/'re$/, " are"],
  [/'ve$/, " have"],
  [/'ll$/, " will"],
  [/'m$/, " am"],
  // Also "has" and a possessive; the bare ending is compared on both sides, so it does not matter.
  [/'s$/, " is"],
  [/'d$/, " would"],
]
const DIGIT_WORDS =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  )
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ")

/**
 * Marks the words of a line that are missing from what was heard. The two are lined up in order,
 * so a word said elsewhere in the sentence does not count. Near misses do not count either:
 * "adduction" is not "abduction", and a dropped final "s" is worth hearing about.
 */
export function compareWords(line: string, heard: string): ComparedWord[] {
  const words = line.trim().split(/\s+/)
  const wanted = words.flatMap((word, wordIndex) =>
    toTokens(word).map((token) => ({ token, wordIndex })),
  )
  const spoken = toTokens(heard)

  // Longest common subsequence, filled from the end so it can be read from the start.
  const lengths = Array.from({ length: wanted.length + 1 }, () =>
    new Array<number>(spoken.length + 1).fill(0),
  )
  for (let row = wanted.length - 1; row >= 0; row--) {
    for (let column = spoken.length - 1; column >= 0; column--) {
      lengths[row]![column] =
        wanted[row]!.token === spoken[column]
          ? lengths[row + 1]![column + 1]! + 1
          : Math.max(lengths[row + 1]![column]!, lengths[row]![column + 1]!)
    }
  }
  const missing = new Set<number>()
  let column = 0
  wanted.forEach(({ token, wordIndex }, row) => {
    while (
      column < spoken.length &&
      token !== spoken[column] &&
      lengths[row]![column + 1] === lengths[row]![column]
    ) {
      column++
    }
    if (token === spoken[column]) column++
    else missing.add(wordIndex)
  })
  return words.map((text, index) => ({ text, isHeard: !missing.has(index) }))
}

/** Whether two sentences say the same, whatever their punctuation and contractions. */
export function hasSameWords(a: string, b: string): boolean {
  return toTokens(a).join(" ") === toTokens(b).join(" ")
}

function toTokens(text: string): string[] {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/%/g, " percent ")
    .split(/[^\p{L}\p{N}'.]+/u)
    .flatMap((word) => expand(word.replace(/^[.']+|[.']+$/g, "")).split(" "))
    .filter(Boolean)
}

function expand(word: string): string {
  if (/^\d+$/.test(word) && Number(word) < 100) return spellNumber(Number(word))
  for (const [ending, full] of CONTRACTIONS) {
    if (ending.test(word)) return word.replace(ending, full)
  }
  // British and American spelling.
  return word
    .replace(/ae|oe/g, "e")
    .replace(/is(e[ds]?|ing|ation)$/, "iz$1")
    .replace(/our(ed|ing|s)?$/, "or$1")
    .replace(/tre(s)?$/, "ter$1")
}

function spellNumber(value: number): string {
  if (value < 20) return DIGIT_WORDS[value]!
  const rest = value % 10
  return `${TENS[Math.floor(value / 10) - 2]!}${rest ? ` ${DIGIT_WORDS[rest]!}` : ""}`
}
