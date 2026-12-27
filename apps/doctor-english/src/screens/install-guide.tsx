import { IconShare2, IconSquarePlus } from "@tabler/icons-react"
import { Button } from "../components/button.tsx"
import { Notice, Page } from "../components/layout.tsx"

export function shouldShowInstallGuide(): boolean {
  const isPhone = /iPhone|iPad|iPod/.test(navigator.userAgent)
  const isInstalled =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  return isPhone && !isInstalled
}

export function InstallGuide({ onSkip }: { onSkip: () => void }) {
  return (
    <Page
      title="Thêm app vào màn hình chính"
      footer={
        <Button variant="soft" className="w-full" onClick={onSkip}>
          Dùng thử ngay trong Safari
        </Button>
      }
    >
      <ol className="mt-3 list-decimal space-y-4 pl-6 text-[1.0625rem] leading-relaxed marker:font-semibold">
        <li>
          Bấm nút Chia sẻ <IconShare2 aria-hidden className="inline size-5 align-text-bottom" /> của
          Safari. Nếu không thấy, bấm nút ba chấm trước.
        </li>
        <li>
          Chọn Thêm vào MH chính{" "}
          <IconSquarePlus aria-hidden className="inline size-5 align-text-bottom" />.
        </li>
        <li>Mở Doctor English từ màn hình chính.</li>
      </ol>
      <div className="mt-8">
        <Notice>
          Làm bước này trước khi nhập key và bài học. iPhone lưu dữ liệu của app trên màn hình chính
          riêng với Safari, nên những gì nhập ở đây sẽ không có trong app.
        </Notice>
      </div>
    </Page>
  )
}
