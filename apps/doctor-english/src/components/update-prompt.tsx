import { useRegisterSW } from "virtual:pwa-register/react"
import { Button } from "./button.tsx"

/** Shown on the three main screens only, so an update never cuts a conversation short. */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW()
  if (!needRefresh) return null
  return (
    <div className="fixed inset-x-0 bottom-24 z-20 px-5">
      <div className="bg-solid text-on-solid mx-auto flex max-w-xl items-center justify-between gap-3 rounded-xl py-2 pr-2 pl-4">
        <p className="text-[0.9375rem]">Có bản mới của app.</p>
        <Button variant="soft" size="medium" onClick={() => void updateServiceWorker(true)}>
          Cập nhật
        </Button>
      </div>
    </div>
  )
}
