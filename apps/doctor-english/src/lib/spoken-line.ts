import type { GoogleGenAI } from "@google/genai"
import { db } from "./db.ts"
import { speakLine, type SpokenLine } from "./gemini/speech.ts"

const MAX_CLIP_BYTES = 100 * 1024 * 1024
const DAY_MS = 86_400_000

const loading = new Map<string, Promise<SpokenLine>>()

/**
 * One line read aloud, asked of Gemini once and then kept on this device: lines are heard again
 * and again while they are learned, and reading aloud has the lowest quota of all.
 */
export function loadSpokenLine(options: {
  getClient: () => Promise<GoogleGenAI>
  model: string
  voice: string
  text: string
}): Promise<SpokenLine> {
  const { getClient, model, voice, text } = options
  const key = `${model}|${voice}|${text}`
  const running = loading.get(key)
  if (running) return running
  const load = async (): Promise<SpokenLine> => {
    const stored = await readClip(key)
    if (stored) return stored
    const line = await speakLine({ client: await getClient(), model, voice, text })
    await storeClip(key, line)
    return line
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
