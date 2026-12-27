import type { GoogleGenAI } from "@google/genai"
import type { GeminiModels } from "./lib/gemini/models.ts"
import type { RolePlay } from "./lib/lesson/practice.ts"
import type { Settings } from "./lib/settings.ts"
import { createContext, use } from "react"

export type Route =
  | { name: "today" }
  | { name: "lessons" }
  | { name: "settings" }
  | { name: "lesson"; lessonId: string }
  | { name: "shadow"; lessonId: string }
  | { name: "reflex"; rolePlay: RolePlay; sourceId: string }
  | { name: "talk"; lessonId: string }
  | { name: "review" }
  | { name: "progress" }
  | { name: "mic-check" }
  | { name: "role-play"; rolePlay: RolePlay; minutes: number }
  | { name: "feedback"; sessionId: number }

export interface AppContextValue {
  settings: Settings
  apiKey: string
  models: GeminiModels | null
  /** The models to use, or null until a key has been checked. */
  chosenModels: { live: string; text: string; speech: string | null } | null
  getClient: () => Promise<GoogleGenAI>
  open: (route: Route) => void
  /** Swaps the current screen, so going back skips it. */
  replace: (route: Route) => void
  /** Null on the first screen, where there is nothing to go back to. */
  goBack: (() => void) | null
  goHome: () => void
}

export const AppContext = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const app = use(AppContext)
  if (!app) throw new Error("useApp needs AppContext")
  return app
}
