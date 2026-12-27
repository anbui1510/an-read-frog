import type { VariantProps } from "class-variance-authority"
import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva } from "class-variance-authority"
import { cn } from "cn"

// Adapted from Read Frog's src/components/ui/base-ui/button.tsx (GPL-3.0): the same component
// with sizes for a thumb and this app's colours.
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-xl text-center font-semibold transition-[background-color,opacity,transform] select-none active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        solid: "bg-solid text-on-solid active:opacity-85",
        soft: "bg-wash text-ink active:opacity-75",
        outline: "border-rule bg-ground text-ink active:bg-wash border",
        plain: "text-partner active:opacity-60",
        stop: "border-caliper text-caliper active:bg-caliper active:text-ground border",
      },
      size: {
        large: "min-h-13 px-6 py-3 text-base",
        medium: "min-h-11 px-4 py-2 text-[0.9375rem]",
        icon: "size-11 rounded-full",
      },
    },
    defaultVariants: { variant: "solid", size: "large" },
  },
)

export function Button({
  className,
  variant,
  size,
  ...props
}: Omit<ButtonPrimitive.Props, "className"> &
  VariantProps<typeof buttonVariants> & { className?: string }) {
  return <ButtonPrimitive className={cn(buttonVariants({ variant, size }), className)} {...props} />
}
