import { IconLoader2, IconVolume } from "@tabler/icons-react"
import { Button } from "./button.tsx"

export function SpeakButton({
  text,
  speak,
  activeLine,
}: {
  text: string
  speak: ((text: string) => Promise<void>) | null
  activeLine: string | null
}) {
  if (!speak) return null
  const isActive = activeLine === text
  return (
    <Button
      variant="plain"
      size="icon"
      className="-my-1.5"
      aria-label={`Nghe câu: ${text}`}
      aria-busy={isActive}
      onClick={() => void speak(text)}
    >
      {isActive ? <IconLoader2 aria-hidden className="animate-spin" /> : <IconVolume aria-hidden />}
    </Button>
  )
}
