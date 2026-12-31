import type { GoogleGenAI } from "@google/genai"

export interface GeminiModels {
  /** Real-time voice, best first. */
  live: string[]
  /** Text, for lessons, hints and feedback, best first. */
  text: string[]
  /** Reading a line aloud, best first. */
  speech: string[]
}

interface ListedModel {
  name?: string
  supportedActions?: string[]
}

/**
 * Google renames and retires these models every few months, so the app asks which ones the key
 * can use and ranks them, and does not carry a list of its own.
 */
export async function listGeminiModels(client: GoogleGenAI): Promise<GeminiModels> {
  const models: ListedModel[] = []
  for await (const model of await client.models.list({ config: { pageSize: 200 } })) {
    models.push(model)
  }
  return rankModels(models)
}

export function rankModels(models: ListedModel[]): GeminiModels {
  const names = (action: string, accept: (name: string) => boolean) =>
    models
      .filter((model) => model.supportedActions?.includes(action))
      .map((model) => (model.name ?? "").replace(/^models\//, ""))
      .filter((name) => name.startsWith("gemini-") && accept(name))
      .toSorted((a, b) => score(b) - score(a) || a.localeCompare(b))

  return {
    live: names("bidiGenerateContent", (name) => !/translate|transcribe|robotics|image/.test(name)),
    text: names(
      "generateContent",
      (name) =>
        /flash|pro/.test(name) &&
        !/tts|live|audio|image|omni|banana|robotics|computer|transcribe|embedding|customtools/.test(
          name,
        ),
    ),
    speech: names("generateContent", (name) => name.includes("tts")),
  }
}

/**
 * The speech models to try, in order. Each has a daily quota of its own, as low as ten lines on
 * the free tier. Pro costs more, so it is used only when the learner chose it.
 */
export function listSpeechModels(chosen: string | null, available: string[]): string[] {
  if (!chosen) return []
  return [chosen, ...available.filter((name) => name !== chosen && !name.includes("pro"))]
}

/** Newest version first, then Flash: Pro answers too slowly for a hint in mid-conversation. */
function score(name: string): number {
  const version = Number(/(\d+(?:\.\d+)?)/.exec(name)?.[1] ?? 0)
  return (
    version * 100 +
    (/flash/.test(name) ? 20 : 0) -
    (/lite/.test(name) ? 10 : 0) -
    // An undated name keeps working when Google replaces a dated snapshot.
    (/-\d{2}-(?:\d{2}|\d{4})$|-\d{3}$/.test(name) ? 2 : 0) -
    (/preview|exp/.test(name) ? 1 : 0)
  )
}
