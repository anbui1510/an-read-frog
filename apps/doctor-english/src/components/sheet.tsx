import type { ReactNode } from "react"
import { Drawer } from "@base-ui/react/drawer"
import { cn } from "cn"
import { Button } from "./button.tsx"

/** A panel that rises from the bottom. Simplified from Read Frog's drawer.tsx (GPL-3.0). */
export function Sheet({
  open,
  onClose,
  title,
  closeLabel,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  closeLabel: string
  children: ReactNode
}) {
  return (
    <Drawer.Root open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Drawer.Portal>
        <Drawer.Backdrop className="fixed inset-0 z-40 bg-black/40 transition-opacity duration-300 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Drawer.Viewport className="fixed inset-0 z-50 flex items-end justify-center">
          <Drawer.Popup
            className={cn(
              "bg-raised text-ink flex max-h-[85dvh] w-full max-w-xl flex-col rounded-t-3xl outline-none",
              "[transform:translateY(var(--drawer-swipe-movement-y))] transition-transform duration-300 ease-out data-swiping:duration-0",
              "data-ending-style:[transform:translateY(100%)] data-starting-style:[transform:translateY(100%)]",
            )}
          >
            <div className="bg-rule mx-auto mt-3 h-1 w-10 shrink-0 rounded-full" />
            <Drawer.Content className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-4">
              <Drawer.Title className="text-lg font-semibold">{title}</Drawer.Title>
              <div className="py-4">{children}</div>
            </Drawer.Content>
            <div className="safe-bottom px-5 pt-2">
              <Button variant="soft" className="w-full" onClick={onClose}>
                {closeLabel}
              </Button>
            </div>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  )
}
