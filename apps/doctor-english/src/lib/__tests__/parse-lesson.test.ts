import { describe, expect, it } from "vitest"
import { parseLesson } from "../lesson/parse-lesson.ts"
import { compareLessonIds } from "../lesson/schema.ts"
import { DIALOGUE_LESSON, INTERLEAVED_LESSON, MONOLOGUE_LESSON } from "./fixtures/sample-lessons.ts"

describe("parseLesson", () => {
  it("reads a dialogue lesson whose translation follows as a block", () => {
    const lesson = parseLesson(DIALOGUE_LESSON)
    expect(lesson).toMatchObject({
      id: "W20_D2",
      title: "Post-Op Check: Talking With a Worried Father",
      goal: "Trấn an người nhà bằng câu ngắn.",
      situation: "Bác sĩ gặp cha của một bé 4 tuổi sau mổ ruột thừa.",
      passages: [],
    })
    expect(lesson.turns.map((turn) => [turn.speaker, turn.isLearner])).toEqual([
      ["Father", false],
      ["Paediatrician", true],
      ["Father", false],
      ["Paediatrician", true],
    ])
    expect(lesson.turns[1]).toMatchObject({
      en: "Yes, some pain is expected on day 1. We give him paracetamol 15 mg/kg every 6 hours.",
      vi: "Có, ngày đầu đau một chút là bình thường. Chúng tôi cho cháu paracetamol 15 mg/kg mỗi 6 giờ.",
    })
    expect(lesson.vocab).toEqual([
      {
        term: "Sip",
        ipa: "/sɪp/",
        kind: "Noun",
        meaning: "Ngụm nhỏ",
        example: "Take small sips of water.",
      },
      {
        term: "Wound check",
        ipa: "/wuːnd tʃek/",
        kind: "Noun phrase",
        meaning: "Kiểm tra vết mổ",
        example: "We do a wound check every morning.",
      },
    ])
    expect(lesson.patterns).toEqual([
      {
        name: "Trấn an bằng câu ngắn (Short Reassurance)",
        purpose: "Giúp người nhà bớt lo.",
        structure: "[Symptom] is expected on day [number].",
        examples: ["Some pain is expected on day one.", "A low fever is expected tonight."],
      },
    ])
    expect(lesson.drill).toContain("Explain the first day after surgery")
    expect(lesson.raw).toBe(DIALOGUE_LESSON.trim())
  })

  it("does not take a sentence with a colon for a speaker", () => {
    const lesson = parseLesson(MONOLOGUE_LESSON)
    expect(lesson.id).toBe("W21_D1")
    expect(lesson.title).toBe("Weekend Gardening & Slow Mornings")
    expect(lesson.turns).toEqual([])
    expect(lesson.passages.map((passage) => passage.en)).toEqual([
      "On Saturday I water my tomatoes before breakfast.",
      "Moving on to the herbs: the basil needs shade after ten o'clock.",
    ])
    expect(lesson.translation).toBe("Buổi sáng: Tưới cà chua trước bữa sáng.")
  })

  it("reads a lesson that translates line by line and names the learner", () => {
    const lesson = parseLesson(INTERLEAVED_LESSON, { learnerNames: ["Dr. Demo"] })
    expect(lesson.id).toBe("W1_D2")
    expect(lesson.title).toBe("Morning Tea with a Colleague")
    expect(lesson.turns).toEqual([
      {
        speaker: "Dr. Demo",
        isLearner: true,
        en: "Morning! Would you like some tea?",
        vi: "Chào chị! Chị uống trà không ạ?",
      },
      {
        speaker: "Nurse Phúc",
        isLearner: false,
        en: "Yes, please. No sugar for me.",
        vi: "Có chứ. Cho tôi không đường nhé.",
      },
    ])
    expect(lesson.vocab[0]).toMatchObject({ term: "Tea break", ipa: "/ˈtiː breɪk/" })
  })

  it.each([
    ["CATH LAB (PDA DEVICE CLOSURE) & LUNCH", "Cath Lab (PDA Device Closure) & Lunch"],
    ["HARD NEWS (SPIKES) IN THE NICU: VSD", "Hard News (SPIKES) in the NICU: VSD"],
  ])("makes %s easier to read", (heading, title) => {
    expect(parseLesson(`# WEEK 3 - LESSON 1: ${heading}\n\nHello there.`).title).toBe(title)
  })

  it("keeps both marks of a quote inside a pattern example", () => {
    const text = `${DIALOGUE_LESSON.split("* **Cấu trúc:**")[0]}* Order: "Flush the line."\n`
    expect(parseLesson(text).patterns[0]?.examples).toEqual(['Order: "Flush the line."'])
  })

  it("keeps the text of a document it cannot make sense of", () => {
    const lesson = parseLesson("Asthma talk\n\nTell the family how to use the spacer.")
    expect(lesson.id).toBe("Asthma talk")
    expect(lesson.raw).toContain("spacer")
  })
})

it("sorts lessons by week, then day", () => {
  expect(["W10_D1", "Khác", "W2_D3", "W2_D1"].toSorted(compareLessonIds)).toEqual([
    "W2_D1",
    "W2_D3",
    "W10_D1",
    "Khác",
  ])
})
