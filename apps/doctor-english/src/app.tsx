import type { AppContextValue, Route } from "./app-context.ts"
import { IconBook2, IconHome, IconSettings } from "@tabler/icons-react"
import { cn } from "cn"
import { useLiveQuery } from "dexie-react-hooks"
import { useCallback, useEffect, useMemo, useState } from "react"
import { AppContext } from "./app-context.ts"
import { UpdatePrompt } from "./components/update-prompt.tsx"
import { audioSession } from "./lib/audio/audio-session.ts"
import { getApiKey, getModels, getSettings } from "./lib/db.ts"
import { createGeminiClient } from "./lib/gemini/client.ts"
import { listSpeechModels } from "./lib/gemini/models.ts"
import { FeedbackScreen } from "./screens/feedback.tsx"
import { InstallGuide, shouldShowInstallGuide } from "./screens/install-guide.tsx"
import { LessonScreen } from "./screens/lesson.tsx"
import { LessonsScreen } from "./screens/lessons.tsx"
import { MicCheckScreen } from "./screens/mic-check.tsx"
import { ProgressScreen } from "./screens/progress.tsx"
import { ReflexScreen } from "./screens/reflex.tsx"
import { ReviewScreen } from "./screens/review.tsx"
import { RolePlayScreen } from "./screens/role-play.tsx"
import { SettingsScreen } from "./screens/settings.tsx"
import { ShadowScreen } from "./screens/shadow.tsx"
import { TalkScreen } from "./screens/talk.tsx"
import { TodayScreen } from "./screens/today.tsx"

const TABS = [
  { name: "today", label: "Hôm nay", icon: IconHome },
  { name: "lessons", label: "Bài học", icon: IconBook2 },
  { name: "settings", label: "Cài đặt", icon: IconSettings },
] as const

export function App() {
  // The address never changes: iOS asks for the microphone again when it does.
  const [history, setHistory] = useState<Route[]>([{ name: "today" }])
  const [showGuide, setShowGuide] = useState(shouldShowInstallGuide)
  const stored = useLiveQuery(async () => ({
    settings: await getSettings(),
    apiKey: await getApiKey(),
    models: await getModels(),
  }))
  const route = history.at(-1)!

  // Nothing should listen once the app is out of sight. A running conversation is the exception:
  // it picks the microphone up again by itself.
  const isTalking = route.name === "role-play"
  useEffect(() => {
    const closeMic = () => {
      if (document.visibilityState === "hidden" && !isTalking) audioSession.closeMic()
    }
    document.addEventListener("visibilitychange", closeMic)
    return () => document.removeEventListener("visibilitychange", closeMic)
  }, [isTalking])

  const apiKey = stored?.apiKey ?? ""
  const getClient = useCallback(() => createGeminiClient(apiKey), [apiKey])
  const open = useCallback((next: Route) => setHistory((routes) => [...routes, next]), [])
  const replace = useCallback(
    (next: Route) => setHistory((routes) => [...routes.slice(0, -1), next]),
    [],
  )
  const canGoBack = history.length > 1
  const goBack = useMemo(
    () => (canGoBack ? () => setHistory((routes) => routes.slice(0, -1)) : null),
    [canGoBack],
  )
  const goHome = useCallback(() => setHistory([{ name: "today" }]), [])

  const app = useMemo<AppContextValue | null>(() => {
    if (!stored) return null
    const { settings, models } = stored
    const pick = (chosen: string, available: string[] | undefined) =>
      available?.includes(chosen) ? chosen : available?.[0]
    const live = pick(settings.liveModel, models?.live)
    const text = pick(settings.textModel, models?.text)
    const speech = listSpeechModels(
      pick(settings.speechModel, models?.speech) ?? null,
      models?.speech ?? [],
    )
    return {
      settings,
      apiKey: stored.apiKey,
      models,
      chosenModels: stored.apiKey && live && text ? { live, text, speech } : null,
      getClient,
      open,
      replace,
      goBack,
      goHome,
    }
  }, [stored, getClient, open, replace, goBack, goHome])

  if (!app) return null
  if (showGuide) return <InstallGuide onSkip={() => setShowGuide(false)} />

  const activeTab = TABS.find((tab) => tab.name === route.name)
  return (
    <AppContext value={app}>
      <Screen key={history.length} route={route} />
      {activeTab && (
        <>
          <UpdatePrompt />
          <nav className="safe-bottom border-rule bg-ground fixed inset-x-0 bottom-0 z-20 border-t pt-1.5">
            <ul className="mx-auto flex max-w-xl">
              {TABS.map(({ name, label, icon: Icon }) => {
                const isActive = name === activeTab.name
                return (
                  <li key={name} className="flex-1">
                    <button
                      type="button"
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "flex w-full flex-col items-center gap-0.5 py-1.5 text-[0.8125rem]",
                        isActive ? "text-ink font-semibold" : "text-ink-soft",
                      )}
                      onClick={() => setHistory([{ name }])}
                    >
                      <Icon aria-hidden className="size-6" stroke={isActive ? 2.2 : 1.6} />
                      {label}
                    </button>
                  </li>
                )
              })}
            </ul>
          </nav>
        </>
      )}
    </AppContext>
  )
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case "today":
      return <TodayScreen />
    case "lessons":
      return <LessonsScreen />
    case "settings":
      return <SettingsScreen />
    case "lesson":
      return <LessonScreen lessonId={route.lessonId} />
    case "shadow":
      return <ShadowScreen lessonId={route.lessonId} />
    case "reflex":
      return <ReflexScreen rolePlay={route.rolePlay} sourceId={route.sourceId} />
    case "talk":
      return <TalkScreen lessonId={route.lessonId} />
    case "review":
      return <ReviewScreen />
    case "progress":
      return <ProgressScreen />
    case "mic-check":
      return <MicCheckScreen />
    case "role-play":
      return <RolePlayScreen rolePlay={route.rolePlay} minutes={route.minutes} />
    case "feedback":
      return <FeedbackScreen sessionId={route.sessionId} />
    default:
      return route satisfies never
  }
}
