import type { ReflexPrompt } from "../gemini/reflex.ts"
import type { Practice, RolePlay } from "../lesson/practice.ts"
import { describe, expect, it } from "vitest"
import { SITUATIONS } from "../../content/situations.ts"
import { checkReview, pickPrompts } from "../gemini/reflex.ts"
import { compareWords } from "../practice/compare-words.ts"
import { nextReflexLimit } from "../practice/reflex-pace.ts"
import { pickShadowLines } from "../practice/shadow-lines.ts"

describe("compareWords", () => {
  const missed = (line: string, heard: string) =>
    compareWords(line, heard)
      .filter((word) => !word.isHeard)
      .map((word) => word.text)

  it("finds the words that did not come through, in their own place", () => {
    expect(missed("Some pain is expected on day one.", "some pain expected on day one")).toEqual([
      "is",
    ])
    expect(missed("He can go home when he can eat.", "he go home when he can eat")).toEqual(["can"])
    expect(missed("The valve is open.", "the the wall is open")).toEqual(["valve"])
    expect(missed("The valve is open.", "")).toEqual(["The", "valve", "is", "open."])
  })

  it("keeps a missing ending and a similar medical word apart", () => {
    expect(missed("He sleeps in two beds.", "he sleep in two bed")).toEqual(["sleeps", "beds."])
    expect(missed("Hip abduction is normal.", "hip adduction is normal")).toEqual(["abduction"])
  })

  it("does not mind contractions, digits, spelling or punctuation", () => {
    expect(missed("We'll check in 20 minutes.", "we will check in twenty minutes")).toEqual([])
    expect(missed("I can't hear a murmur.", "I cannot hear a murmur")).toEqual([])
    expect(missed("It's the paediatric team’s plan.", "it's the pediatric team's plan")).toEqual([])
    expect(
      missed("The saturation is 95%, stable.", "the saturation is ninety-five percent stable"),
    ).toEqual([])
    expect(
      missed("We stabilised his colour - then moved.", "we stabilized his color then moved"),
    ).toEqual([])
  })
})

it("gives less time after a good round and more after a hard one", () => {
  expect(nextReflexLimit(undefined)).toBe(5000)
  const after = (limitMs: number, inTime: number) => nextReflexLimit({ limitMs, inTime, total: 8 })
  expect(after(5000, 6)).toBe(4500)
  expect(after(5000, 5)).toBe(5000)
  expect(after(5000, 4)).toBe(5000)
  expect(after(4500, 3)).toBe(5000)
  expect(after(3000, 8)).toBe(3000)
  expect(after(8000, 0)).toBe(8000)
})

describe("quick-response lines", () => {
  const rolePlay: RolePlay = {
    ...SITUATIONS[0]!.rolePlay,
    source: "We give him paracetamol 15 mg/kg every 6 hours. He is 4 years old.",
  }
  const prompt = (line: string, reply: string): ReflexPrompt => ({
    line,
    lineVi: "",
    reply,
    replyVi: "",
  })
  const good = Array.from({ length: 9 }, (_, index) =>
    prompt(`Question ${"abcdefghi"[index]}?`, "Let me check that first."),
  )

  it("leaves out lines with a number the lesson does not give", () => {
    const picked = pickPrompts(
      [
        prompt("How much?", "We give 15 mg/kg."),
        prompt("How much?", "We give 20 mg/kg."),
        prompt("Is 39 degrees dangerous?", "Not by itself."),
        ...good,
      ],
      rolePlay,
    )
    expect(picked).toHaveLength(8)
    expect(picked.map(({ reply }) => reply)).toContain("We give 15 mg/kg.")
    expect(picked.map(({ reply }) => reply)).not.toContain("We give 20 mg/kg.")
    expect(picked.map(({ line }) => line)).not.toContain("Is 39 degrees dangerous?")
  })

  it("asks again when too few lines are left", () => {
    expect(() => pickPrompts(good.slice(0, 3), rolePlay)).toThrow("wrong shape")
  })

  it("matches remarks to answers and never suggests a stray number", () => {
    const pcm = new Int16Array(10)
    const answers = [
      { prompt: prompt("How much?", "I will check the dose."), pcm },
      { prompt: prompt("Can he eat?", "Yes, a little."), pcm: null },
      { prompt: prompt("Is he fine?", "Yes, he is."), pcm },
      { prompt: prompt("Thank you.", "You are welcome."), pcm },
    ]
    const remark = { fits: true, noteVi: "" }
    const checked = checkReview(
      [
        { index: 3, heard: "  ", better: "He is stable.", ...remark },
        { index: 1, heard: "we give 20 mg", better: "We give 20 mg/kg.", ...remark },
        { index: 2, heard: "yes", better: "Yes.", ...remark },
      ],
      answers,
      rolePlay,
    )
    expect(checked).toEqual([
      { heard: "we give 20 mg", better: "I will check the dose.", ...remark },
      null,
      { heard: "", better: "Yes, he is.", fits: false, noteVi: "" },
      null,
    ])
  })
})

it("picks lines to repeat: the learner's own, then new phrases, none with a stray number", () => {
  const turn = (isLearner: boolean, en: string) => ({ speaker: "", isLearner, en, vi: "" })
  const practice = {
    turns: [
      turn(false, "Is he fine?"),
      turn(true, "Yes. Some pain is expected."),
      turn(true, "We give him 15 mg/kg."),
      turn(true, "We give him 20 mg/kg."),
    ],
    phrases: [
      { en: "Some pain is expected!", vi: "" },
      { en: "Call us any time.", vi: "" },
    ],
  } as unknown as Practice
  const lines = pickShadowLines(practice, "Paracetamol 15 mg/kg every 6 hours.")
  expect(lines.map((line) => line.en)).toEqual([
    "Yes. Some pain is expected.",
    "We give him 15 mg/kg.",
    "Call us any time.",
  ])
})
