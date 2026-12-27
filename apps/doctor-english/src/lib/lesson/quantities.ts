import { normalizeForMatch } from "./text.ts"

const SMALL_NUMBERS =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  )
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ")
const NUMBER_WORD = [...SMALL_NUMBERS, ...TENS, "hundred", "thousand"].join("|")
const SPELLED_NUMBER = new RegExp(
  String.raw`\b(?:${NUMBER_WORD})(?:[\s-]+(?:and\s+)?(?:${NUMBER_WORD}))*(?:\s+point(?:\s+(?:${SMALL_NUMBERS.slice(0, 10).join("|")}))+)?\b`,
  "g",
)

/** Units that mean the same in English and Vietnamese text. Times and ages are translated, so
 * they are compared by number alone. */
const UNIT_NAMES: Record<string, string[]> = {
  mg: ["mg", "milligram", "milligrams"],
  mcg: ["mcg", "μg", "ug", "microgram", "micrograms"],
  ng: ["ng", "nanogram", "nanograms"],
  g: ["g", "gram", "grams"],
  kg: ["kg", "kilo", "kilos", "kilogram", "kilograms"],
  ml: ["ml", "cc", "millilitre", "millilitres", "milliliter", "milliliters"],
  l: ["l", "litre", "litres", "liter", "liters", "lít"],
  mm: ["mm", "millimetre", "millimetres", "millimeter", "millimeters"],
  cm: ["cm", "centimetre", "centimetres", "centimeter", "centimeters"],
  mmhg: ["mmhg", "mm hg", "millimetres of mercury", "millimeters of mercury"],
  mmol: ["mmol", "millimole", "millimoles"],
  atm: ["atm", "atmosphere", "atmospheres"],
  iu: ["iu", "ui", "unit", "units", "đơn vị"],
  j: ["j", "joule", "joules"],
  fr: ["fr", "f", "french"],
  "%": ["%", "percent", "phần trăm"],
  "°": ["°c", "°", "degree", "degrees", "độ"],
}
const UNIT_OF = new Map(
  Object.entries(UNIT_NAMES).flatMap(([unit, names]) => names.map((name) => [name, unit] as const)),
)
const UNIT = [...UNIT_OF.keys()].toSorted((a, b) => b.length - a.length).join("|")
const NUMBER = String.raw`\d+(?:\.\d+)?`
const PER_KILO = new RegExp(
  String.raw`(\d[\s-]*(?:${UNIT}))\s*(?:/|per|an?|(?:for\s+)?(?:each|every)|(?:cho\s+|trên\s+)?mỗi)\s*(?:kg|kilo(?:gram)?s?)(?!\p{L})`,
  "gu",
)
const RANGE = new RegExp(
  String.raw`(${NUMBER})\s*(?:-|to|đến)\s*(${NUMBER})\s*(${UNIT})(/kg)?(?!\p{L})`,
  "gu",
)
const QUANTITY = new RegExp(String.raw`(${NUMBER})(?:[\s-]*(${UNIT})(/kg)?(?!\p{L}))?`, "gu")

export interface Quantity {
  value: number
  /** "mg/kg" is a unit of its own: "5 mg" for "5 mg/kg" is a wrong dose. */
  unit: string | null
}

export function extractQuantities(text: string): Quantity[] {
  const prepared = normalizeForMatch(text)
    .replace(SPELLED_NUMBER, (words) => String(readSpelledNumber(words)))
    // "0,03" and "0.03" are the same dose; "1,000" is a thousand.
    .replace(/(\d),(\d{3})(?!\d)/g, "$1$2")
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(PER_KILO, "$1/kg")
    .replace(RANGE, "$1 $3$4 $2 $3$4")
  return [...prepared.matchAll(QUANTITY)].map(([, value, unit, perKilo = ""]) => ({
    value: Number(value),
    unit: unit === undefined ? null : UNIT_OF.get(unit)! + perKilo,
  }))
}

/**
 * Numbers in `text` that the source never gives, such as a dose the model invented. A number with
 * a unit counts as given only with that unit: "20 mg" is not backed by "20 weeks". Without a source
 * there is nothing to go against.
 */
export function findUnsupportedNumbers(text: string, source: string | null): string[] {
  if (source === null) return []
  const known = extractQuantities(source)
  const unsupported = extractQuantities(text).filter(({ value, unit }) => {
    // "This one", "one more thing".
    if (value === 1 && unit === null) return false
    return !known.some((other) => other.value === value && (unit === null || other.unit === unit))
  })
  return [
    ...new Set(unsupported.map(({ value, unit }) => (unit ? `${value} ${unit}` : `${value}`))),
  ]
}

function readSpelledNumber(words: string): number {
  const [whole = "", decimals] = words.split(/\s+point\s+/)
  let total = 0
  let group = 0
  for (const word of whole.split(/[\s-]+/)) {
    if (word === "hundred") group = (group || 1) * 100
    else if (word === "thousand") {
      total += (group || 1) * 1000
      group = 0
    } else if (TENS.includes(word)) group += (TENS.indexOf(word) + 2) * 10
    else if (word !== "and") group += SMALL_NUMBERS.indexOf(word)
  }
  const digits = decimals?.split(/\s+/).map((word) => SMALL_NUMBERS.indexOf(word)) ?? []
  return Number(`${total + group}.${digits.join("") || 0}`)
}
