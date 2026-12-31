import type { GeminiModels } from "../lib/gemini/models.ts"
import { IconChevronRight } from "@tabler/icons-react"
import { useState } from "react"
import { useApp } from "../app-context.ts"
import { Button } from "../components/button.tsx"
import { Choice, Select, TEXT_FIELD, Toggle } from "../components/form.tsx"
import { Notice, Page, Section } from "../components/layout.tsx"
import { createBackup } from "../lib/backup.ts"
import { saveApiKey, saveModels, saveSettings } from "../lib/db.ts"
import { createGeminiClient, describeGeminiError } from "../lib/gemini/client.ts"
import { listGeminiModels } from "../lib/gemini/models.ts"
import { SPEAKING_LEVELS } from "../lib/lesson/practice.ts"
import { PAUSE_OPTIONS, type Settings, VOICES } from "../lib/settings.ts"

const MINUTES = [3, 5, 7, 9]

export function SettingsScreen() {
  const { settings, open } = useApp()
  const change = (patch: Partial<Settings>) => void saveSettings(patch)

  return (
    <Page title="Cài đặt">
      <div className="pb-20">
        <ApiKeyForm />

        <Section title="Khi nói chuyện">
          <div className="divide-rule border-rule divide-y border-y">
            <Choice
              label="Trình độ nói"
              value={settings.level}
              options={SPEAKING_LEVELS.map((level) => ({ value: level, label: level }))}
              onChange={(level) => change({ level })}
            />
            <Choice
              label="Số phút mỗi lần đóng vai theo bài"
              value={settings.minutes}
              options={MINUTES.map((minutes) => ({ value: minutes, label: String(minutes) }))}
              onChange={(minutes) => change({ minutes })}
            />
            <Choice
              label="AI đợi bạn ngừng bao lâu rồi mới trả lời"
              value={settings.silenceMs}
              options={PAUSE_OPTIONS.map(({ ms, label }) => ({ value: ms, label }))}
              onChange={(silenceMs) => change({ silenceMs })}
            />
            <Select
              label="Giọng của AI"
              value={settings.voice}
              onChange={(voice) => change({ voice })}
            >
              {VOICES.map((voice) => (
                <option key={voice.id} value={voice.id}>
                  {voice.label}
                </option>
              ))}
            </Select>
            <Toggle
              label="Hiện lời thoại"
              note="Tắt đi để tập nghe."
              checked={settings.showCaptions}
              onChange={(showCaptions) => change({ showCaptions })}
            />
            <Toggle
              label="Được chen ngang lời AI"
              note="Chỉ bật khi đeo tai nghe. Với loa ngoài, AI sẽ nghe thấy chính nó."
              checked={settings.canInterrupt}
              onChange={(canInterrupt) => change({ canInterrupt })}
            />
          </div>
        </Section>

        <Section title="Âm thanh">
          <button
            type="button"
            className="border-rule flex min-h-14 w-full items-center justify-between border-y text-left"
            onClick={() => open({ name: "mic-check" })}
          >
            Kiểm tra micro
            <IconChevronRight aria-hidden className="text-ink-soft size-5" />
          </button>
        </Section>

        <LearnerNames />
        <BackupSection />
      </div>
    </Page>
  )
}

function ApiKeyForm() {
  const { apiKey, models, chosenModels, settings } = useApp()
  const [draft, setDraft] = useState("")
  const [isEditing, setIsEditing] = useState(false)
  const [isChecking, setIsChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const check = async (key: string) => {
    setIsChecking(true)
    setError(null)
    try {
      const found = await listGeminiModels(await createGeminiClient(key))
      if (found.live.length === 0 || found.text.length === 0) {
        setError(
          "Key này dùng được nhưng không có mô hình hội thoại trực tiếp. Tạo key mới trong Google AI Studio.",
        )
        return
      }
      await saveModels(found)
      await saveApiKey(key)
      setDraft("")
      setIsEditing(false)
    } catch (failure) {
      setError(describeGeminiError(failure))
    } finally {
      setIsChecking(false)
    }
  }

  const showForm = !apiKey || isEditing
  return (
    <Section title="Gemini API key" className="mt-3">
      {showForm ? (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void check(draft.trim())
          }}
        >
          <p className="text-ink-soft leading-relaxed">
            Tạo key tại{" "}
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
              className="text-partner underline underline-offset-2"
            >
              Google AI Studio
            </a>{" "}
            và đặt giới hạn chi tiêu cho nó. Key chỉ nằm trong máy này.
          </p>
          <label className="mt-4 block">
            <span className="font-semibold">Key của bạn</span>
            <input
              type="password"
              value={draft}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className={TEXT_FIELD}
              onChange={(event) => setDraft(event.target.value)}
            />
          </label>
          <div className="mt-3 flex gap-3">
            <Button type="submit" className="flex-1" disabled={!draft.trim() || isChecking}>
              {isChecking ? "Đang kiểm tra" : "Lưu và kiểm tra key"}
            </Button>
            {isEditing && (
              <Button variant="soft" onClick={() => setIsEditing(false)}>
                Hủy
              </Button>
            )}
          </div>
        </form>
      ) : (
        <>
          <p className="leading-relaxed">
            {chosenModels
              ? `Key đã lưu. Đang nói chuyện bằng ${chosenModels.live}.`
              : "Key đã lưu nhưng chưa có danh sách mô hình. Bấm Kiểm tra key."}
          </p>
          <div className="mt-3 grid grid-cols-[1.35fr_1fr_1fr] gap-2">
            <Button
              variant="soft"
              size="medium"
              disabled={isChecking}
              onClick={() => void check(apiKey)}
            >
              {isChecking ? "Đang kiểm tra" : "Kiểm tra key"}
            </Button>
            <Button variant="soft" size="medium" onClick={() => setIsEditing(true)}>
              Đổi key
            </Button>
            <Button variant="soft" size="medium" onClick={() => void saveApiKey("")}>
              Xóa key
            </Button>
          </div>
          {models && <ModelChoices models={models} settings={settings} />}
        </>
      )}
      {error && (
        <div className="mt-4">
          <Notice tone="problem">{error}</Notice>
        </div>
      )}
      <p className="text-ink-soft mt-4 text-[0.9375rem] leading-relaxed">
        Lời bạn nói và nội dung bài được gửi tới Google. Với gói miễn phí, Google có thể dùng chúng
        để cải thiện sản phẩm, nên đừng nói tên hay thông tin của bệnh nhân thật.
      </p>
    </Section>
  )
}

function ModelChoices({ models, settings }: { models: GeminiModels; settings: Settings }) {
  const { chosenModels } = useApp()
  const fields = [
    {
      label: "Hội thoại trực tiếp",
      key: "liveModel",
      names: models.live,
      chosen: chosenModels?.live,
    },
    {
      label: "Viết bài và nhận xét",
      key: "textModel",
      names: models.text,
      chosen: chosenModels?.text,
    },
    {
      label: "Đọc câu mẫu",
      key: "speechModel",
      names: models.speech,
      chosen: chosenModels?.speech[0],
    },
  ] as const
  return (
    <details className="mt-4">
      <summary className="text-partner min-h-8 cursor-pointer">Chọn mô hình</summary>
      <p className="text-ink-soft mt-1 text-[0.9375rem] leading-relaxed">
        App tự chọn mô hình mới nhất. Chỉ đổi khi mô hình đó báo lỗi.
      </p>
      {fields.map(
        ({ label, key, names, chosen }) =>
          names.length > 0 && (
            <Select
              key={key}
              label={label}
              value={settings[key]}
              onChange={(name) => void saveSettings({ [key]: name })}
            >
              <option value="">Tự chọn{settings[key] ? "" : ` (${chosen})`}</option>
              {names.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </Select>
          ),
      )}
    </details>
  )
}

function LearnerNames() {
  const { settings } = useApp()
  const [names, setNames] = useState(settings.learnerNames)
  return (
    <Section
      title="Tên nhân vật của bạn trong bài"
      note="Khi dán bài mới, app dựa vào tên này để biết câu nào là của bạn. Cách nhau bằng dấu phẩy."
    >
      <input
        aria-label="Tên nhân vật của bạn trong bài"
        value={names}
        className={TEXT_FIELD}
        placeholder="Ví dụ: Dr. Lan"
        onChange={(event) => setNames(event.target.value)}
        onBlur={() => void saveSettings({ learnerNames: names.trim() })}
      />
    </Section>
  )
}

function BackupSection() {
  const [file, setFile] = useState<File | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const prepare = async () => {
    const day = new Date().toISOString().slice(0, 10)
    const json = JSON.stringify(await createBackup())
    setFile(new File([json], `doctor-english-${day}.json`, { type: "application/json" }))
  }

  const save = async () => {
    if (!file) return
    try {
      // A home-screen app on iOS cannot download; the share sheet offers "Save to Files".
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] })
      } else {
        const url = URL.createObjectURL(file)
        const link = document.createElement("a")
        link.href = url
        link.download = file.name
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 10_000)
      }
      setFile(null)
      setMessage("Đã xuất bản sao lưu.")
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return
      setMessage("Không xuất được file. Đóng hẳn app, mở lại rồi thử lần nữa.")
    }
  }

  return (
    <Section
      title="Sao lưu"
      note="File gồm bài học, bản nói, các cuộc nói chuyện và cài đặt, không có API key. Muốn khôi phục, nhập file này ở mục Bài học."
    >
      {/* Safari opens the share sheet only straight from a tap, so the file is made one tap earlier. */}
      <Button variant="soft" className="w-full" onClick={() => void (file ? save() : prepare())}>
        {file ? "Lưu file sao lưu" : "Tạo bản sao lưu"}
      </Button>
      {message && (
        <p role="status" className="text-ink-soft mt-3 text-[0.9375rem]">
          {message}
        </p>
      )}
    </Section>
  )
}
