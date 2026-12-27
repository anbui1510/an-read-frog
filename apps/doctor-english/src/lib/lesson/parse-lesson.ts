import type { Lesson, LessonTurn, Passage, SentencePattern, VocabItem } from "./schema.ts"
import { isVietnamese } from "./text.ts"

export interface ParseOptions {
  /** Names the learner plays under in the dialogues, for lessons that do not mark "(You)". */
  learnerNames?: string[]
}

type Section = "head" | "context" | "vocab" | "patterns" | "drill"

const ID_PATTERN = /\bW(\d{1,2})_D(\d)\b/i
const WEEK_LESSON_PATTERN = /\bWEEK\s+(\d{1,2})\s*-\s*(?:LESSON|DAY)\s+(\d)\b/i
const PART_HEADING = /^(?:PHẦN|PART)\s+\d+\s*[:.-]/i
const LEARNER_MARK = /\s*\((?:You|Bạn)\)\s*/i
const TRANSLATION_LABEL = /^\(?\s*Bản dịch[^:]*:\)?\s*:?\s*/i
const SPEAKER =
  /^((?:(?:Dr|Mr|Mrs|Ms|Prof)\.\s*)?\p{Lu}[\p{L}\p{N}.'’/& -]{0,48}(?:\([^)]{1,30}\))?)\s*:\s+(\S.*)$/u
// Labels that look like a speaker's name followed by a colon.
const NOT_A_SPEAKER =
  /^(?:Bối cảnh|Hình thức|Mục tiêu|Mục đích|Thời lượng|Trình độ|Lộ trình|Thực hành|Bản dịch|Đề bài|Gợi ý|Hướng dẫn|Tình huống|Kết luận|Kết quả|Cấu trúc|Mẫu câu|Theme|Target|Situation|Background|Assessment|Recommendation)/iu

export function parseLesson(source: string, options: ParseOptions = {}): Lesson {
  const raw = source.replaceAll("\r\n", "\n").trim()
  const lines = raw
    .split("\n")
    .map(cleanLine)
    .filter((line) => line.text.length > 0)

  const { id, title } = parseTitle(lines[0]?.text ?? "", raw)
  const sections = splitSections(lines)
  const context = parseContext(sections.context, options.learnerNames ?? [])

  return {
    id,
    title,
    goal: findLabel(sections.head, /^\P{L}*Mục tiêu[^:]*:\s*/iu),
    ...context,
    vocab: parseVocab(sections.vocab),
    patterns: parsePatterns(sections.patterns),
    drill: sections.drill.map((line) => line.text).join("\n") || undefined,
    raw,
  }
}

interface Line {
  text: string
  isItem: boolean
  isHeading: boolean
}

function cleanLine(line: string): Line {
  let text = line.trim().replace(/^(?:>\s*)+/, "")
  const isHeading = /^#+\s/.test(text)
  const isItem = /^[-*•]\s+/.test(text)
  text = text
    .replace(/^#+\s*/, "")
    .replace(/^[-*•]\s+/, "")
    .replace(/\\([[\]_!&.()*#+~-])/g, "$1")
    .replaceAll("**", "")
    .replace(/(^|[\s("“])\*(\S(?:[^*]*\S)?)\*(?=$|[\s,.;:!?)"”])/g, "$1$2")
    .trim()
  // A table rule or a horizontal rule carries no content.
  if (/^[|\s:_-]*$/.test(text)) text = ""
  return { text, isItem, isHeading }
}

function parseTitle(firstLine: string, raw: string): { id: string; title: string } {
  const match = ID_PATTERN.exec(raw.replaceAll("\\_", "_")) ?? WEEK_LESSON_PATTERN.exec(raw)
  const title = firstLine
    .replace(/^\[[^\]]*\]\s*[-–—:]?\s*/, "")
    .replace(/^WEEK\s+\d+\s*-\s*(?:LESSON|DAY)\s+\d+\s*[:.-]?\s*/i, "")
    .trim()
  const finalTitle = toReadableTitle(title || firstLine) || "Bài không có tên"
  return {
    id: match ? `W${Number(match[1])}_D${match[2]}` : finalTitle.slice(0, 60),
    title: finalTitle,
  }
}

/** Some lessons write the whole title in capitals, which reads as shouting in a list. */
function toReadableTitle(title: string): string {
  const letters = title.replace(/[^\p{L}]/gu, "")
  if (!letters || letters !== letters.toUpperCase()) return title
  const small = new Set([
    "A",
    "AN",
    "AND",
    "AT",
    "FOR",
    "IN",
    "OF",
    "ON",
    "THE",
    "TO",
    "VS",
    "WITH",
  ])
  return title
    .split(" ")
    .map((word, index) => {
      if (isAcronym(word)) return word
      if (index > 0 && small.has(word)) return word.toLowerCase()
      return word.replace(/\p{L}+/gu, (part) => part[0] + part.slice(1).toLowerCase())
    })
    .join(" ")
}

const SPOKEN_ACRONYMS = new Set(["ICU", "NICU", "PICU", "CICU", "ECMO", "ASD", "PDA", "TOF"])

/** A guess from the shape of the word, as in "(SPIKES)", "(PDA CLOSURE)" and "VSD". */
function isAcronym(word: string): boolean {
  const letters = word.replace(/[^\p{L}]/gu, "")
  if (SPOKEN_ACRONYMS.has(letters)) return true
  if (/^\(.*\)$/.test(word)) return true
  if (word.startsWith("(")) return letters.length <= 3
  return letters.length <= 4 && !/[AEIOUY]/.test(word)
}

function splitSections(lines: Line[]): Record<Section, Line[]> {
  const sections: Record<Section, Line[]> = {
    head: [],
    context: [],
    vocab: [],
    patterns: [],
    drill: [],
  }
  let current: Section = "head"
  for (const line of lines.slice(1)) {
    if (PART_HEADING.test(line.text)) {
      current = sectionOf(line.text)
      // Lessons with several scenes keep each scene's heading as a marker between them.
      if (current === "context") sections.context.push({ ...line, isHeading: true })
      continue
    }
    sections[current].push(line)
  }
  return sections
}

function sectionOf(heading: string): Section {
  if (/PHẢN XẠ NÓI|SPEAKING|DRILL/i.test(heading)) return "drill"
  if (/NGỮ PHÁP|PATTERNS|GRAMMAR/i.test(heading)) return "patterns"
  if (/TỪ VỰNG|VOCABULARY/i.test(heading)) return "vocab"
  return "context"
}

function parseContext(
  lines: Line[],
  learnerNames: string[],
): Pick<Lesson, "situation" | "turns" | "passages" | "translation"> {
  const situations: string[] = []
  const turns: LessonTurn[] = []
  const passages: Passage[] = []
  const translatedTurns: string[] = []
  const translatedPassages: string[] = []
  let lastKind: "turn" | "passage" | null = null
  let inTranslation = false

  for (const line of lines) {
    if (line.isHeading && PART_HEADING.test(line.text)) {
      lastKind = null
      inTranslation = false
      continue
    }
    if (/^Hình thức\b/iu.test(line.text) || /^Thực hành\s*:/iu.test(line.text)) continue
    if (/^Bối cảnh[^:]*:/iu.test(line.text)) {
      situations.push(line.text.replace(/^Bối cảnh[^:]*:\s*/iu, ""))
      continue
    }

    let text = line.text
    if (TRANSLATION_LABEL.test(text)) {
      inTranslation = true
      text = text.replace(TRANSLATION_LABEL, "")
      if (!text) continue
    }

    const spoken = line.isItem ? null : SPEAKER.exec(text)
    if (spoken && isSpeakerName(spoken[1]!)) {
      const [, speaker = "", words = ""] = spoken
      if (inTranslation || isVietnamese(words)) {
        translatedTurns.push(words)
      } else {
        turns.push({
          speaker: speaker.replace(LEARNER_MARK, "").trim(),
          isLearner: LEARNER_MARK.test(speaker) || isLearnerName(speaker, learnerNames),
          en: words,
        })
        lastKind = "turn"
      }
      continue
    }

    if (inTranslation || isVietnamese(text)) {
      const last = turns.at(-1)
      if (!inTranslation && lastKind === "turn" && last && !last.vi) last.vi = text
      else translatedPassages.push(stripQuotes(text))
      continue
    }

    const last = turns.at(-1)
    if (lastKind === "turn" && last) {
      last.en += ` ${text}`
    } else {
      passages.push({ en: stripQuotes(text) })
      lastKind = "passage"
    }
  }

  // Translations sit in a block of their own. An equal count shows which line is which;
  // a shorter summary stays whole.
  let translation: string | undefined
  if (translatedTurns.length > 0 && translatedTurns.length === turns.length) {
    turns.forEach((turn, index) => (turn.vi ??= translatedTurns[index]))
  }
  if (translatedPassages.length === passages.length) {
    passages.forEach((passage, index) => (passage.vi = translatedPassages[index]))
  } else if (translatedPassages.length > 0) {
    translation = translatedPassages.join("\n")
  }

  return { situation: situations.join("\n") || undefined, turns, passages, translation }
}

/** "Moving on to vascular resistance: ..." opens a sentence; a speaker's name is capitalised. */
function isSpeakerName(label: string): boolean {
  if (NOT_A_SPEAKER.test(label)) return false
  const words = label.replace(/\([^)]*\)/g, "").match(/\p{L}[\p{L}.'’-]*/gu) ?? []
  // Vietnamese role names such as "Bác sĩ nội trú" capitalise the first word only.
  return isVietnamese(label) || words.every((word) => /^\p{Lu}/u.test(word))
}

function isLearnerName(speaker: string, learnerNames: string[]): boolean {
  const name = speaker.trim().toLowerCase()
  return learnerNames.some((learner) => {
    const wanted = learner.trim().toLowerCase()
    return wanted.length > 0 && (name === wanted || name.startsWith(`${wanted} (`))
  })
}

function stripQuotes(text: string): string {
  const opens = /^["“]/.test(text)
  // The closing mark of a quote inside the line stays: 'Order: "Inject."'.
  const inner = opens ? text.slice(1) : text
  const isPaired = !opens && /["“]/.test(inner.slice(0, -1))
  return isPaired ? inner : inner.replace(/["”]$/, "")
}

function parseVocab(lines: Line[]): VocabItem[] {
  const rows = lines
    .map((line) => line.text)
    .filter((text) => text.startsWith("|") || text.includes("\t"))
    .map((text) =>
      text.startsWith("|")
        ? text
            .replace(/^\||\|$/g, "")
            .split("|")
            .map((cell) => cell.trim())
        : text.split("\t").map((cell) => cell.trim()),
    )
    .filter((cells) => cells.length >= 3 && !/Từ\s*\/|Cụm từ|Vocabulary|IPA/iu.test(cells[0]!))

  return rows.flatMap((cells): VocabItem[] => {
    const { term, ipa } = splitIpa(cells[0]!)
    // Three columns leave out the word class.
    const [second, meaning, example] =
      cells.length >= 4 ? cells.slice(1) : [undefined, ...cells.slice(1)]
    if (!term || !meaning) return []
    return second && isIpa(second)
      ? [{ term, ipa: second, meaning, example }]
      : [{ term, ipa, kind: second || undefined, meaning, example }]
  })
}

function isIpa(text: string): boolean {
  return text.startsWith("/") && /[ˈˌəɪʊɔæθðʃʒŋɑɒɜɛʌː]/.test(text)
}

function splitIpa(cell: string): { term: string; ipa?: string } {
  const match = /^(.*?)\s*\(?(\/.+\/)\)?\s*$/u.exec(cell)
  if (!match?.[1] || !isIpa(match[2]!)) return { term: cell }
  return { term: match[1].trim(), ipa: match[2] }
}

function parsePatterns(lines: Line[]): SentencePattern[] {
  const patterns: SentencePattern[] = []
  let field: "structure" | "examples" = "examples"
  for (const line of lines) {
    const numbered = /^\d+\.\s+(.*)$/.exec(line.text)
    if (numbered || line.isHeading) {
      patterns.push({ name: numbered?.[1] ?? line.text, examples: [] })
      field = "examples"
      continue
    }
    const current = patterns.at(-1)
    if (!current) continue
    const label = /^(Mục đích|Cấu trúc|Mẫu câu[^:]*|Ví dụ[^:]*)\s*:\s*(.*)$/iu.exec(line.text)
    if (label) {
      const [, name = "", rest = ""] = label
      if (/^Mục đích/i.test(name)) current.purpose = rest
      else if (/^Cấu trúc/i.test(name)) {
        field = "structure"
        current.structure = rest || undefined
      } else {
        field = "examples"
        if (rest) current.examples.push(stripQuotes(rest))
      }
      continue
    }
    if (field === "structure") {
      current.structure = current.structure ? `${current.structure}\n${line.text}` : line.text
    } else {
      current.examples.push(stripQuotes(line.text))
    }
  }
  return patterns
}

function findLabel(lines: Line[], label: RegExp): string | undefined {
  const index = lines.findIndex((line) => label.test(line.text))
  if (index === -1) return undefined
  const own = lines[index]!.text.replace(label, "")
  return own || lines[index + 1]?.text
}
