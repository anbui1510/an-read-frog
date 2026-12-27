import { useId } from "react"

/** ECG paper inside a drawing: one square is one second. */
export function PaperGrid({
  width,
  height,
  secondWidth,
}: {
  width: number
  height: number
  secondWidth: number
}) {
  const id = useId()
  return (
    <>
      <defs>
        <pattern id={id} width={secondWidth} height={secondWidth} patternUnits="userSpaceOnUse">
          <path
            d={`M ${secondWidth} 0 H 0 V ${secondWidth}`}
            fill="none"
            stroke="var(--paper-major)"
            strokeWidth={0.5}
          />
        </pattern>
      </defs>
      <rect width={width} height={height} fill="var(--paper)" />
      <rect width={width} height={height} fill={`url(#${id})`} />
    </>
  )
}
