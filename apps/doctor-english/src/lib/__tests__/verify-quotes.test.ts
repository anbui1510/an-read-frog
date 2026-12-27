import { describe, expect, it } from "vitest"
import { citePage, findBookPage, lessonContent } from "../lesson/content.ts"
import { parseLesson } from "../lesson/parse-lesson.ts"
import { extractQuantities, findUnsupportedNumbers } from "../lesson/quantities.ts"
import { isQuoteInSource, keepSupportedFacts } from "../lesson/verify-quotes.ts"
import { BOOK_LESSON, DIALOGUE_LESSON } from "./fixtures/sample-lessons.ts"

describe("isQuoteInSource", () => {
  it("sees past markdown, quote marks and dashes", () => {
    expect(
      isQuoteInSource("We give him paracetamol 15 mg/kg every 6 hours.", DIALOGUE_LESSON),
    ).toBe(true)
    expect(isQuoteInSource("“He can start with sips of water today.”", DIALOGUE_LESSON)).toBe(true)
  })

  it("refuses a changed dose, a paraphrase and a quote too short to prove anything", () => {
    expect(
      isQuoteInSource("We give him paracetamol 10 mg/kg every 6 hours.", DIALOGUE_LESSON),
    ).toBe(false)
    expect(isQuoteInSource("Water is allowed from the first day.", DIALOGUE_LESSON)).toBe(false)
    expect(isQuoteInSource("pain", DIALOGUE_LESSON)).toBe(false)
  })
})

describe("extractQuantities", () => {
  it.each([
    ["0,03 mcg/kg/min", [[0.03, "mcg/kg"]]],
    [
      "1,000 mL over 6.0 hours",
      [
        [1000, "ml"],
        [6, null],
      ],
    ],
    ["15 milligrams per kilo", [[15, "mg/kg"]]],
    ["15 mg for each kilogram", [[15, "mg/kg"]]],
    ["15 mg cho mỗi kg", [[15, "mg/kg"]]],
    [
      "50 - 100 UI/kg, ống 5F",
      [
        [50, "iu/kg"],
        [100, "iu/kg"],
        [5, "fr"],
      ],
    ],
    ["fifteen milligrams", [[15, "mg"]]],
    ["one hundred and twenty-five mL", [[125, "ml"]]],
    ["zero point zero five micrograms", [[0.05, "mcg"]]],
    [
      "10–15 mg/kg",
      [
        [10, "mg/kg"],
        [15, "mg/kg"],
      ],
    ],
    [
      "10 to 15 mg/kg",
      [
        [10, "mg/kg"],
        [15, "mg/kg"],
      ],
    ],
    [
      "38,5 độ, 38.5°C",
      [
        [38.5, "°"],
        [38.5, "°"],
      ],
    ],
    [
      "a 6 Fr sheath and 25 mmHg",
      [
        [6, "fr"],
        [25, "mmhg"],
      ],
    ],
    [
      "a gradient of 20 to 30 mm Hg across a 5 mm valve",
      [
        [20, "mmhg"],
        [30, "mmhg"],
        [5, "mm"],
      ],
    ],
    [
      "a 5-mm device for 3 months",
      [
        [5, "mm"],
        [3, null],
      ],
    ],
  ])("reads %s", (text, expected) => {
    expect(extractQuantities(text).map(({ value, unit }) => [value, unit])).toEqual(expected)
  })
})

describe("findUnsupportedNumbers", () => {
  const source = lessonContent(parseLesson(DIALOGUE_LESSON))

  it("lists the numbers the lesson does not give", () => {
    expect(findUnsupportedNumbers("Give 15 mg/kg, at most 60 mg/kg a day", source)).toEqual([
      "60 mg/kg",
    ])
    expect(findUnsupportedNumbers("Fifteen milligrams per kilo, every six hours", source)).toEqual(
      [],
    )
  })

  it("is not fooled by the lesson code, week 20, or by the same number in another unit", () => {
    expect(findUnsupportedNumbers("Paracetamol, 20 mg/kg", source)).toEqual(["20 mg/kg"])
    expect(findUnsupportedNumbers("Give him 6 mg", source)).toEqual(["6 mg"])
  })

  it("tells a dose per kilo from a flat dose", () => {
    const perKilo = "Uống 3 - 5 mg/kg mỗi ngày trong 6 tháng."
    expect(findUnsupportedNumbers("3 to 5 mg per kilo for six months", perKilo)).toEqual([])
    expect(findUnsupportedNumbers("3 to 5 mg a day", perKilo)).toEqual(["3 mg", "5 mg"])
    expect(findUnsupportedNumbers("5 mg/kg a day", "5 mg daily")).toEqual(["5 mg/kg"])
  })

  it("does not take the pronoun for a number", () => {
    expect(findUnsupportedNumbers("This one is easier.", "No numbers here.")).toEqual([])
  })
})

it("checks a lesson from a book against its pages only, and says which page", () => {
  const source = lessonContent(BOOK_LESSON)
  expect(findUnsupportedNumbers("Rest for 4 hours", source)).toEqual([])
  // Page 12, and the lesson's own words, vouch for nothing.
  expect(findUnsupportedNumbers("Rest for 12 or 9 hours", source)).toEqual(["12", "9"])
  const page = findBookPage("Cho bé uống nước sau 4 giờ.", BOOK_LESSON)
  expect(page && citePage(page)).toBe("Sổ tay mẫu (2020), trang 13")
  expect(findBookPage("Cho bé uống nước sau 6 giờ.", BOOK_LESSON)).toBeUndefined()
})

it("keeps a fact only when its quote is real and covers its numbers", () => {
  const quote = "We give him paracetamol 15 mg/kg every 6 hours."
  const facts = [
    {
      claim: "Paracetamol is 15 mg/kg every 6 hours",
      claimVi: "Paracetamol 15 mg/kg mỗi 6 giờ",
      quote,
    },
    { claim: "Paracetamol is 15 mg/kg every 4 hours", claimVi: "Paracetamol 15 mg/kg", quote },
    { claim: "Ibuprofen is safe too", claimVi: "", quote: "Ibuprofen is also safe for him." },
  ]
  expect(keepSupportedFacts(facts, DIALOGUE_LESSON)).toEqual([facts[0]])
})
