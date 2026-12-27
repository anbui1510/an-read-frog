import { useEffect, useState } from "react"
import { useApp } from "../app-context.ts"
import { Button } from "../components/button.tsx"
import { Notice, Page } from "../components/layout.tsx"
import { SpeakButton } from "../components/speak-button.tsx"
import { addNewCards, db } from "../lib/db.ts"
import {
  CARDS_PER_DAY,
  type Grade,
  gradeCard,
  NEW_CARDS_PER_DAY,
  pickTodaysCards,
  type ReviewCard,
} from "../lib/practice/review.ts"
import { useSpeakLine } from "../lib/use-speak-line.ts"

const GRADES = [
  { grade: "forgot", label: "Quên" },
  { grade: "hard", label: "Hơi khó" },
  { grade: "good", label: "Nói được ngay" },
] as const satisfies { grade: Grade; label: string }[]

interface Sitting {
  queue: ReviewCard[]
  /** How each card went the first time it came up. */
  results: Record<string, Grade>
  hasAnyCard: boolean
  /** Counts the cards shown, so one that comes straight back starts with its answer hidden. */
  turn: number
}

export function ReviewScreen() {
  const [sitting, setSitting] = useState<Sitting | null>(null)
  useEffect(() => {
    let isGone = false
    const load = async () => {
      await addNewCards()
      const cards = await db.cards.toArray()
      if (isGone) return
      setSitting({
        queue: pickTodaysCards(cards, Date.now()),
        results: {},
        hasAnyCard: cards.length > 0,
        turn: 0,
      })
    }
    void load()
    return () => {
      isGone = true
    }
  }, [])
  if (!sitting) return null

  const { queue, results, turn } = sitting
  const [card, ...rest] = queue
  if (!card) return <Finished sitting={sitting} />

  const grade = (given: Grade) => {
    // Only the first try of the day tells how well a card is known. After that it is practice.
    if (!(card.id in results)) void db.cards.put(gradeCard(card, given, Date.now()))
    setSitting({
      ...sitting,
      queue: given === "forgot" ? [...rest, card] : rest,
      results: { [card.id]: given, ...results },
      turn: turn + 1,
    })
  }
  const hide = () => {
    void db.cards.update(card.id, { isHidden: true })
    setSitting({ ...sitting, queue: rest, turn: turn + 1 })
  }
  return <Card key={turn} card={card} left={queue.length} onGrade={grade} onHide={hide} />
}

function Card({
  card,
  left,
  onGrade,
  onHide,
}: {
  card: ReviewCard
  left: number
  onGrade: (grade: Grade) => void
  onHide: () => void
}) {
  const speech = useSpeakLine()
  const [isShown, setIsShown] = useState(false)
  const show = () => {
    setIsShown(true)
    void speech.speak?.(card.en)
  }
  return (
    <Page
      action={
        <Button variant="plain" size="medium" onClick={onHide}>
          Bỏ câu này
        </Button>
      }
      footer={
        isShown ? (
          <div className="grid grid-cols-[1fr_1fr_1.6fr] gap-2">
            {GRADES.map(({ grade, label }) => (
              <Button
                key={grade}
                variant={grade === "good" ? "solid" : "soft"}
                className="px-2"
                onClick={() => onGrade(grade)}
              >
                {label}
              </Button>
            ))}
          </div>
        ) : (
          <Button className="w-full" onClick={show}>
            Nói xong, xem câu đúng
          </Button>
        )
      }
    >
      <p className="text-ink-soft tabular-nums">Còn {left} câu</p>
      <div className="mt-8">
        {card.said === null ? (
          <>
            <p className="text-ink-soft">Nói to câu này bằng tiếng Anh</p>
            <p className="mt-2 text-[1.625rem] leading-snug font-semibold">{card.vi}</p>
          </>
        ) : (
          <>
            <p className="text-ink-soft">Lần trước bạn nói thế này. Nói lại cho đúng.</p>
            <p lang="en" className="font-spoken mt-2 text-[1.625rem] leading-snug">
              {card.said}
            </p>
          </>
        )}
      </div>
      {isShown && (
        <div role="status" className="border-rule mt-8 border-t pt-6">
          <div className="flex items-start gap-2">
            <p
              lang="en"
              className="font-spoken min-w-0 flex-1 text-[1.75rem] leading-snug font-bold"
            >
              {card.en}
            </p>
            <SpeakButton text={card.en} {...speech} />
          </div>
          {card.whyVi && <p className="mt-3 leading-relaxed">{card.whyVi}</p>}
        </div>
      )}
      {speech.error && (
        <div className="mt-6">
          <Notice>{speech.error}</Notice>
        </div>
      )}
    </Page>
  )
}

function Finished({ sitting: { results, hasAnyCard } }: { sitting: Sitting }) {
  const { goHome } = useApp()
  const grades = Object.values(results)
  return (
    <Page
      title={grades.length > 0 ? `Xong ${grades.length} câu` : "Ôn tập"}
      footer={
        <Button className="w-full" onClick={goHome}>
          Về Hôm nay
        </Button>
      }
    >
      {grades.length > 0 ? (
        <dl className="divide-rule border-rule mt-4 divide-y border-y">
          {GRADES.toReversed().map(({ grade, label }) => (
            <div key={grade} className="flex justify-between py-3">
              <dt>{label}</dt>
              <dd className="font-semibold tabular-nums">
                {grades.filter((given) => given === grade).length}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-4 leading-relaxed">
          {hasAnyCard
            ? "Hôm nay không còn câu nào cần ôn."
            : "Chưa có câu nào để ôn. Luyện một bài hoặc đóng vai một lần, app tự lấy câu nên thuộc và câu bạn cần sửa."}
        </p>
      )}
      <p className="text-ink-soft mt-4 leading-relaxed">
        Câu quên quay lại vào ngày mai, câu nói được ngay giãn dần ra. Mỗi ngày tối đa{" "}
        {CARDS_PER_DAY} câu, trong đó {NEW_CARDS_PER_DAY} câu mới.
      </p>
    </Page>
  )
}
