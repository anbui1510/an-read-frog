import type { GoogleGenAI } from "@google/genai"
import { db } from "./db.ts"
import { isQuotaError } from "./gemini/client.ts"
import { speakLine, type SpokenLine } from "./gemini/speech.ts"

const MAX_CLIP_BYTES = 100 * 1024 * 1024
const DAY_MS = 86_400_000

/** Long enough for a per-minute limit to pass. */
const QUOTA_PAUSE_MS = 60_000

const quotaErrors = new Map<string, { error: unknown; at: number }>()
const loading = new Map<string, Promise<SpokenLine>>()

/**
 * One line read aloud, asked of Gemini once and then kept on this device: lines are heard again
 * and again while they are learned, and reading aloud has the lowest quota of all.
 */
export function loadSpokenLine(options: {
  getClient: () => Promise<GoogleGenAI>
  /** Best first. The next one is asked when a model's quota is used up. */
  models: string[]
  voice: string
  text: string
}): Promise<SpokenLine> {
  const { getClient, models, voice, text } = options
  const clipKey = (model: string) => `${model}|${voice}|${text}`
  const key = clipKey(models.join())
  const running = loading.get(key)
  if (running) return running
  const load = async (): Promise<SpokenLine> => {
    for (const model of models) {
      const stored = await readClip(clipKey(model))
      if (stored) return stored
    }
    const client = await getClient()
    let quotaError: unknown
    for (const model of models) {
      const known = quotaErrors.get(model)
      if (known && Date.now() - known.at < QUOTA_PAUSE_MS) {
        quotaError ??= known.error
        continue
      }
      try {
        const line = await speakLine({ client, model, voice, text })
        await storeClip(clipKey(model), line)
        return line
      } catch (error) {
        if (isQuotaError(error)) quotaErrors.set(model, { error, at: Date.now() })
        // An older model may fail in its own way. What the learner can act on is the quota.
        else if (quotaError === undefined) throw error
        quotaError ??= error
      }
    }
    throw quotaError
  }
  const request = load().finally(() => loading.delete(key))
  loading.set(key, request)
  return request
}

async function readClip(key: string): Promise<SpokenLine | null> {
  const clip = await db.clips.get(key)
  if (!clip) return null
  // Once a day is enough to tell old clips from ones in use; each update writes the whole sound.
  if (Date.now() - clip.usedAt > DAY_MS) await db.clips.update(key, { usedAt: Date.now() })
  return { pcm: clip.pcm, sampleRate: clip.sampleRate }
}

async function storeClip(key: string, { pcm, sampleRate }: SpokenLine) {
  try {
    await db.clips.put({ key, pcm, sampleRate, bytes: pcm.byteLength, usedAt: Date.now() })
    await pruneClips()
  } catch {
    // A full disk must not keep the line from being heard.
  }
}

/** Lets the clips unused for longest go. Reads only the index, not the sound. */
export async function pruneClips(limit = MAX_CLIP_BYTES): Promise<void> {
  await db.transaction("rw", db.clips, async () => {
    const byAge = () => db.clips.orderBy("[usedAt+bytes]")
    const sizes = (await byAge().keys()) as unknown as [usedAt: number, bytes: number][]
    let excess = sizes.reduce((total, [, bytes]) => total + bytes, 0) - limit
    if (excess <= 0) return
    const keys = await byAge().primaryKeys()
    const count = sizes.findIndex(([, bytes]) => (excess -= bytes) <= 0) + 1
    await db.clips.bulkDelete(keys.slice(0, count))
  })
}
