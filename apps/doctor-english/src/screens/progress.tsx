import type { SessionRecord } from "../lib/db.ts"
import { IconChevronRight } from "@tabler/icons-react"
import { useLiveQuery } from "dexie-react-hooks"
import { useApp } from "../app-context.ts"
import { formatSeconds } from "../components/caliper.tsx"
import { Page, Section } from "../components/layout.tsx"
import { type ChartPoint, TrendChart } from "../components/trend-chart.tsx"
import { db } from "../lib/db.ts"
import { measureProgress, type Point } from "../lib/practice/progress.ts"

/** Fewer than this say nothing about a direction. */
const FEWEST_POINTS = 3
const RECENT_SESSIONS = 20

const formatDay = (time: number) =>
  new Date(time).toLocaleDateString("vi-VN", { day: "numeric", month: "numeric" })
const formatNumber = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })
const toChart = (points: Point[]): ChartPoint[] =>
  points.map(({ at, value }) => ({ key: at, label: formatDay(at), value }))

export function ProgressScreen() {
  const data = useLiveQuery(async () => {
    const sessions = await db.sessions.orderBy("startedAt").toArray()
    const attempts = await db.attempts.toArray()
    return {
      sessions,
      rounds: sessions.length + attempts.length,
      progress: measureProgress(sessions, attempts, Date.now()),
    }
  })
  if (!data) return null
  const { sessions, rounds, progress } = data
  const { talkDelays, reflexDelays, rates, weeks } = progress
  const delay = {
    form: "line",
    color: "var(--caliper)",
    format: (ms: number) => formatSeconds(ms),
    formatTick: (ms: number) => formatNumber(ms / 1000),
  } as const

  return (
    <Page title="Tiến bộ">
      {rounds < FEWEST_POINTS && (
        <p className="mt-3 leading-relaxed">
          Biểu đồ hiện ra sau {FEWEST_POINTS} lượt luyện. Bạn đã có {rounds}.
        </p>
      )}
      {talkDelays.length >= FEWEST_POINTS && (
        <TrendChart
          {...delay}
          title="Chờ trước khi trả lời, lúc đóng vai"
          note="Tính bằng giây, mỗi điểm là một lần. Càng thấp là phản xạ càng nhanh."
          points={toChart(talkDelays)}
        />
      )}
      {reflexDelays.length >= FEWEST_POINTS && (
        <TrendChart
          {...delay}
          title="Chờ trước khi trả lời, lúc luyện Phản xạ"
          note="Tính bằng giây, mỗi điểm là một lượt 8 câu."
          points={toChart(reflexDelays)}
        />
      )}
      {rates.length >= FEWEST_POINTS && (
        <TrendChart
          form="line"
          color="var(--ink)"
          title="Tốc độ nói"
          note="Số từ mỗi phút, chỉ tính lúc bạn đang nói."
          points={toChart(rates)}
          format={(value) => `${Math.round(value)} từ mỗi phút`}
          formatTick={formatNumber}
        />
      )}
      {rounds >= FEWEST_POINTS && weeks.length > 0 && (
        <TrendChart
          form="columns"
          color="var(--ink)"
          title="Số phút nói mỗi tuần"
          note="Chỉ tính lúc bạn đang nói, gộp mọi cách luyện trừ Ôn tập."
          points={weeks.map(({ startsAt, minutes }) => ({
            key: startsAt,
            label: `Tuần ${formatDay(startsAt)}`,
            value: minutes,
          }))}
          format={(value) => `${formatNumber(value)} phút`}
          formatTick={formatNumber}
        />
      )}
      {sessions.length > 0 && (
        <Section title="Xem lại nhận xét">
          <ul className="border-rule border-t">
            {sessions
              .slice(-RECENT_SESSIONS)
              .toReversed()
              .map((session) => (
                <SessionRow key={session.id} session={session} />
              ))}
          </ul>
        </Section>
      )}
    </Page>
  )
}

function SessionRow({ session }: { session: SessionRecord }) {
  const { open } = useApp()
  return (
    <li className="border-rule border-b">
      <button
        type="button"
        className="flex min-h-14 w-full items-center justify-between gap-3 py-2.5 text-left"
        onClick={() => open({ name: "feedback", sessionId: session.id })}
      >
        <span className="min-w-0">
          <span lang="en" className="font-spoken block truncate text-lg leading-snug">
            {session.rolePlay.title}
          </span>
          <span className="text-ink-soft block text-[0.9375rem]">
            {session.kind === "talk" ? "Nói 2 phút" : "Đóng vai"}, ngày{" "}
            {formatDay(session.startedAt)}
          </span>
        </span>
        <IconChevronRight aria-hidden className="text-ink-soft size-5 shrink-0" />
      </button>
    </li>
  )
}
