import type { Feedback } from "../gemini/feedback.ts"
import type { PracticeContent, RolePlay } from "../lesson/practice.ts"
import type { Lesson } from "../lesson/schema.ts"
import { describe, expect, it } from "vitest"
import { describeGeminiError } from "../gemini/client.ts"
import { checkFeedback, findStrayNumbers } from "../gemini/feedback.ts"
import { listSpeechModels, rankModels } from "../gemini/models.ts"
import { finishPractice } from "../gemini/practice.ts"
import { parseLesson } from "../lesson/parse-lesson.ts"
import { rolePlayFromPractice } from "../lesson/practice.ts"
import { BOOK_LESSON, CONVERSATION_LESSON, DIALOGUE_LESSON } from "./fixtures/sample-lessons.ts"

const lesson = parseLesson(DIALOGUE_LESSON)

const CONTENT: PracticeContent = {
  scenario: {
    setting: "On the ward",
    settingVi: "Tại buồng bệnh",
    partnerRole: "Father",
    partnerRoleVi: "Người cha",
    learnerRole: "Paediatrician",
    learnerRoleVi: "Bác sĩ Nhi",
    openingLine: "Doctor, is he okay?",
    steps: [
      { en: "Reassure", vi: "Trấn an" },
      { en: "Explain", vi: "Giải thích" },
    ],
  },
  turns: [],
  phrases: [
    { en: "Some pain is expected.", vi: "" },
    { en: "Give him 500 mg now.", vi: "" },
  ],
  facts: [
    {
      claim: "Paracetamol is 15 mg/kg every 6 hours",
      claimVi: "",
      quote: "We give him paracetamol 15 mg/kg every 6 hours.",
    },
    { claim: "Discharge is on day 3", claimVi: "", quote: "He goes home on day 3 after surgery." },
  ],
}

it("keeps only what the lesson backs", () => {
  const practice = finishPractice(CONTENT, lesson, "A2")
  expect(practice.facts.map((fact) => fact.claim)).toEqual([
    "Paracetamol is 15 mg/kg every 6 hours",
  ])
  expect(practice.droppedFacts).toBe(1)
  expect(practice.phrases.map((phrase) => phrase.en)).toEqual(["Some pain is expected."])
})

describe("checkFeedback", () => {
  const rolePlay: RolePlay = rolePlayFromPractice(lesson, finishPractice(CONTENT, lesson, "A2"))
  const transcript = [
    { id: 1, who: "them" as const, text: "When can he eat?" },
    {
      id: 2,
      who: "you" as const,
      text: "He can to drink water today, and paracetamol is 20 mg/kg.",
    },
  ]
  const feedback: Feedback = {
    summaryVi: "",
    steps: [
      { index: 1, done: true },
      { index: 7, done: true },
    ],
    fixes: [
      { said: "He can to drink water", better: "He can drink water", whyVi: "" },
      { said: "I no understand", better: "I do not understand", whyVi: "" },
      { said: "He can to drink water today", better: "he can to drink water today.", whyVi: "" },
      { said: "When can he eat", better: "When may he eat", whyVi: "" },
    ],
    usedPhrases: ["some pain is expected", "Take care"],
    sourceChecks: [
      {
        said: "paracetamol is 20 mg/kg",
        verdict: "contradicts",
        noteVi: "",
        quote: "We give him paracetamol 15 mg/kg every 6 hours.",
      },
      {
        said: "paracetamol is 20 mg/kg",
        verdict: "contradicts",
        noteVi: "",
        quote: "Never over 15 mg/kg.",
      },
    ],
  }

  it("drops remarks on words nobody said and quotes the lesson does not hold", () => {
    const checked = checkFeedback(feedback, rolePlay, transcript)
    expect(checked.steps).toEqual([{ index: 1, done: true }])
    expect(checked.fixes.map((fix) => fix.better)).toEqual(["He can drink water"])
    expect(checked.usedPhrases).toEqual(["Some pain is expected."])
    expect(checked.sourceChecks.map((check) => check.quote)).toEqual([
      "We give him paracetamol 15 mg/kg every 6 hours.",
    ])
  })

  it("finds the numbers nobody took from the lesson", () => {
    const turns = [
      ...transcript,
      { id: 3, who: "them" as const, text: "20 mg per kilo? My sister's boy gets 500 mg." },
    ]
    expect(findStrayNumbers(rolePlay, turns)).toEqual({ you: ["20 mg/kg"], them: ["500 mg"] })
    // Leaving out "per kilo" changes the dose, so that is not repeating.
    const shortened = [...transcript, { id: 3, who: "them" as const, text: "20 mg? Okay." }]
    expect(findStrayNumbers(rolePlay, shortened).them).toEqual(["20 mg"])
  })

  it("lets people talk about their own lives in a conversation lesson", () => {
    const turns = [{ id: 1, who: "you" as const, text: "I have worked here for 12 years." }]
    const strayIn = (from: Lesson) =>
      findStrayNumbers(rolePlayFromPractice(from, finishPractice(CONTENT, from, "A2")), turns).you
    expect(strayIn(CONVERSATION_LESSON)).toEqual([])
    expect(strayIn(BOOK_LESSON)).toEqual(["12"])
    expect(finishPractice(CONTENT, CONVERSATION_LESSON, "B2")).toMatchObject({
      facts: [],
      droppedFacts: 0,
    })
  })

  it("makes no claim about sources when there is none", () => {
    expect(checkFeedback(feedback, { ...rolePlay, source: null }, transcript).sourceChecks).toEqual(
      [],
    )
  })
})

it("ranks the models a key can use", () => {
  const model = (name: string, action: string) => ({
    name: `models/${name}`,
    supportedActions: [action],
  })
  expect(
    rankModels([
      model("gemini-2.5-flash-native-audio-preview-12-2025", "bidiGenerateContent"),
      model("gemini-3.8-flash-live", "bidiGenerateContent"),
      model("gemini-3.1-flash-live-preview", "bidiGenerateContent"),
      model("gemini-3.5-live-translate-preview", "bidiGenerateContent"),
      model("gemini-3.8-flash", "generateContent"),
      model("gemini-3.8-flash-lite", "generateContent"),
      model("gemini-3.8-pro", "generateContent"),
      model("gemini-3.8-flash-tts", "generateContent"),
      model("gemini-3.1-flash-image", "generateContent"),
      model("gemma-3-27b-it", "generateContent"),
      model("gemini-embedding-001", "embedContent"),
    ]),
  ).toEqual({
    live: [
      "gemini-3.8-flash-live",
      "gemini-3.1-flash-live-preview",
      "gemini-2.5-flash-native-audio-preview-12-2025",
    ],
    text: ["gemini-3.8-flash", "gemini-3.8-flash-lite", "gemini-3.8-pro"],
    speech: ["gemini-3.8-flash-tts"],
  })
})

it("keeps other speech models in reserve, but none that costs more", () => {
  const available = ["gemini-3.8-flash-tts", "gemini-3.8-pro-tts", "gemini-3.1-flash-tts"]
  expect(listSpeechModels("gemini-3.1-flash-tts", available)).toEqual([
    "gemini-3.1-flash-tts",
    "gemini-3.8-flash-tts",
  ])
  expect(listSpeechModels(null, [])).toEqual([])
})

it("says what to do about an error", () => {
  expect(
    describeGeminiError(new Error("API key not valid. Please pass a valid API key.")),
  ).toContain("API key")
  expect(describeGeminiError(Object.assign(new Error("x"), { status: 429 }))).toContain("hết lượt")
  expect(describeGeminiError(new TypeError("Load failed"))).toContain("mạng")
  const answer = {
    error: { code: 400, message: 'Clip is too "long".', status: "INVALID_ARGUMENT" },
  }
  expect(describeGeminiError(new Error(JSON.stringify(answer)))).toBe(
    'Gemini báo lỗi: Clip is too "long".',
  )
})
