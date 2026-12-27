import type { Lesson, LessonGroup } from "../lib/lesson/schema.ts"
import { IconCheck, IconFileImport } from "@tabler/icons-react"
import { cn } from "cn"
import { useLiveQuery } from "dexie-react-hooks"
import { useEffect, useRef, useState } from "react"
import { useApp } from "../app-context.ts"
import { Button } from "../components/button.tsx"
import { Notice, Page } from "../components/layout.tsx"
import { Sheet } from "../components/sheet.tsx"
import { ImportError, importText } from "../lib/backup.ts"
import { db } from "../lib/db.ts"
import { compareLessonIds, LESSON_GROUP_LABELS, LESSON_GROUPS } from "../lib/lesson/schema.ts"

type Filter = LessonGroup | "conversation" | "book"

/** Coming back from a lesson lands on it, in the same part of a long list. */
let lastOpenedId = ""
let lastFilter: Filter | null = null

const FILTER_LABELS: Record<Filter, string> = {
  ...LESSON_GROUP_LABELS,
  conversation: "Giao tiếp",
  book: "Từ sách",
}

function matches(lesson: Lesson, filter: Filter): boolean {
  if (filter === "conversation") return lesson.isConversation === true
  if (filter === "book") return lesson.bookPages !== undefined
  return lesson.group === filter
}

export function LessonsScreen() {
  const { open } = useApp()
  const [chosenFilter, setChosenFilter] = useState(lastFilter)
  const [isImporting, setIsImporting] = useState(false)
  const data = useLiveQuery(async () => {
    const lessons = (await db.lessons.toArray()).toSorted((a, b) => compareLessonIds(a.id, b.id))
    const spoken = new Set(
      (await db.sessions.toArray()).map((session) => session.rolePlay.lessonId),
    )
    return { lessons, spoken }
  })
  const isLoaded = data !== undefined
  useEffect(() => {
    if (isLoaded) document.getElementById(lastOpenedId)?.scrollIntoView({ block: "center" })
  }, [isLoaded])
  if (!data) return null
  const filters = (["conversation", "book", ...LESSON_GROUPS] as const).filter((name) =>
    data.lessons.some((lesson) => matches(lesson, name)),
  )
  const filter = filters.find((name) => name === chosenFilter) ?? null
  const lessons = data.lessons.filter((lesson) => filter === null || matches(lesson, filter))

  return (
    <Page title="Bài học">
      <div className="pb-20">
        {data.lessons.length === 0 && (
          <p className="text-ink-soft mb-5 leading-relaxed">
            Chưa có bài nào. Nhập gói bài học (file .json) hoặc dán nội dung một bài từ Google Docs.
          </p>
        )}
        <Button
          variant={data.lessons.length === 0 ? "solid" : "soft"}
          className="w-full"
          onClick={() => setIsImporting(true)}
        >
          <IconFileImport aria-hidden />
          Nhập bài
        </Button>

        {filters.length > 1 && (
          <div className="-mx-5 mt-5 flex gap-2 overflow-x-auto px-5 pb-1">
            {[null, ...filters].map((name) => (
              <button
                key={name ?? "all"}
                type="button"
                aria-pressed={filter === name}
                className={cn(
                  "min-h-10 shrink-0 rounded-full border px-4 text-[0.9375rem]",
                  filter === name
                    ? "border-ink text-ink font-semibold"
                    : "border-rule text-ink-soft",
                )}
                onClick={() => {
                  lastFilter = name
                  setChosenFilter(name)
                }}
              >
                {name ? FILTER_LABELS[name] : "Tất cả"}
              </button>
            ))}
          </div>
        )}

        <ul className="mt-4">
          {lessons.map((lesson) => (
            <li key={lesson.id} id={lesson.id} className="border-rule border-b">
              <button
                type="button"
                className="flex w-full gap-3 py-3.5 text-left"
                onClick={() => {
                  lastOpenedId = lesson.id
                  open({ name: "lesson", lessonId: lesson.id })
                }}
              >
                {!lesson.bookPages && !lesson.isConversation && (
                  <span className="text-ink-soft w-14 shrink-0 pt-0.5 text-[0.9375rem] tabular-nums">
                    {formatLessonId(lesson.id)}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span lang="en" className="font-spoken block text-lg leading-snug">
                    {lesson.title}
                  </span>
                  {lesson.titleVi && (
                    <span className="text-ink-soft mt-0.5 block text-[0.9375rem] leading-snug">
                      {lesson.titleVi}
                    </span>
                  )}
                </span>
                {data.spoken.has(lesson.id) && (
                  <IconCheck
                    role="img"
                    aria-label="Đã nói"
                    className="text-done mt-1 size-5 shrink-0"
                  />
                )}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <ImportSheet open={isImporting} onClose={() => setIsImporting(false)} />
    </Page>
  )
}

function formatLessonId(id: string): string {
  const match = /^W(\d+)_D(\d+)$/.exec(id)
  return match ? `T${match[1]}.${match[2]}` : ""
}

function ImportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [text, setText] = useState("")
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const run = async (content: string) => {
    try {
      const result = await importText(content)
      setText("")
      const added = [`${result.lessons} bài học`]
      if (result.sessions > 0) added.push(`${result.sessions} cuộc nói chuyện`)
      setMessage({ ok: true, text: `Đã nhập ${added.join(" và ")}.` })
    } catch (error) {
      setMessage({
        ok: false,
        text:
          error instanceof ImportError
            ? error.message
            : "Không lưu được vào máy. Kiểm tra dung lượng trống của iPhone rồi thử lại.",
      })
    }
  }

  return (
    <Sheet
      open={open}
      onClose={() => {
        setMessage(null)
        onClose()
      }}
      title="Nhập bài"
      closeLabel="Đóng"
    >
      <input
        ref={fileInput}
        type="file"
        accept=".json,.md,.txt,application/json,text/plain,text/markdown"
        className="sr-only"
        tabIndex={-1}
        aria-label="Chọn file bài học"
        onChange={async (event) => {
          const file = event.target.files?.[0]
          event.target.value = ""
          if (file) await run(await file.text())
        }}
      />
      <Button className="w-full" onClick={() => fileInput.current?.click()}>
        Chọn file
      </Button>
      <label className="mt-6 block">
        <span className="font-semibold">Hoặc dán nội dung một bài</span>
        <textarea
          value={text}
          rows={6}
          className="border-rule bg-ground mt-2 w-full rounded-xl border p-3"
          placeholder="Chép toàn bộ tài liệu trong Google Docs rồi dán vào đây"
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <Button
        variant="outline"
        className="mt-2 w-full"
        disabled={!text.trim()}
        onClick={() => void run(text)}
      >
        Nhập nội dung đã dán
      </Button>
      {message && (
        <div className="mt-5" role="status">
          <Notice tone={message.ok ? "plain" : "problem"}>{message.text}</Notice>
        </div>
      )}
    </Sheet>
  )
}

export function MissingLesson() {
  return (
    <Page title="Không thấy bài này">
      <p className="text-ink-soft leading-relaxed">
        Bài đã bị xóa khỏi máy. Nhập lại trong mục Bài học.
      </p>
    </Page>
  )
}
