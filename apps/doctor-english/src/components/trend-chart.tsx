import { useState } from "react"

const WIDTH = 350
const HEIGHT = 150
const PLOT = { left: 34, right: 338, top: 12, bottom: 126 } as const

export interface ChartPoint {
  key: number
  label: string
  value: number
}

/**
 * One measure over time. Touching the chart reads out the nearest point; without a touch it reads
 * out the last one. The same numbers are in the table below it.
 */
export function TrendChart({
  title,
  note,
  points,
  form,
  color,
  format,
  formatTick,
}: {
  title: string
  note: string
  points: ChartPoint[]
  form: "line" | "columns"
  color: string
  format: (value: number) => string
  formatTick: (value: number) => string
}) {
  const [touched, setTouched] = useState<number | null>(null)
  const active = Math.min(touched ?? points.length - 1, points.length - 1)
  const ticks = chooseTicks(Math.max(...points.map((point) => point.value)))
  const top = ticks.at(-1)!
  const slot = (PLOT.right - PLOT.left) / points.length
  const xOf = (index: number) => PLOT.left + slot * (index + 0.5)
  const yOf = (value: number) => PLOT.bottom - (value / top) * (PLOT.bottom - PLOT.top)
  const activePoint = points[active]!

  const touch = (event: React.PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - box.left) / box.width) * WIDTH
    setTouched(Math.min(points.length - 1, Math.max(0, Math.floor((x - PLOT.left) / slot))))
  }

  return (
    <section className="mt-9">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="text-ink-soft mt-1 text-[0.9375rem] leading-relaxed">{note}</p>
      <p className="mt-3 flex items-baseline justify-between gap-3">
        <span className="text-xl font-semibold tabular-nums">{format(activePoint.value)}</span>
        <span className="text-ink-soft text-[0.9375rem]">{activePoint.label}</span>
      </p>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="mt-1 block w-full touch-pan-y select-none"
        aria-hidden
        onPointerDown={touch}
        onPointerMove={touch}
        onPointerLeave={() => setTouched(null)}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <path d={`M ${PLOT.left} ${yOf(tick)} H ${PLOT.right}`} stroke="var(--rule)" />
            <text
              x={PLOT.left - 8}
              y={yOf(tick) + 4}
              textAnchor="end"
              fontSize={12}
              fill="var(--ink-soft)"
            >
              {formatTick(tick)}
            </text>
          </g>
        ))}
        {form === "line" ? (
          <>
            <path
              d={`M ${xOf(active)} ${PLOT.top} V ${PLOT.bottom}`}
              stroke="var(--ink-soft)"
              strokeWidth={touched === null ? 0 : 1}
            />
            <path
              d={`M ${points.map((point, index) => `${xOf(index)} ${yOf(point.value)}`).join(" L ")}`}
              fill="none"
              stroke={color}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {points.map((point, index) => (
              <circle
                key={point.key}
                cx={xOf(index)}
                cy={yOf(point.value)}
                r={index === active ? 5.5 : 4}
                fill={color}
                stroke="var(--ground)"
                strokeWidth={2}
              />
            ))}
          </>
        ) : (
          points.map((point, index) => {
            const width = Math.min(24, slot - 6)
            const height = PLOT.bottom - yOf(point.value)
            const radius = Math.min(4, height)
            return (
              <path
                key={point.key}
                d={`M ${xOf(index) - width / 2} ${PLOT.bottom} v ${radius - height} q 0 ${-radius} ${radius} ${-radius} h ${width - radius * 2} q ${radius} 0 ${radius} ${radius} V ${PLOT.bottom} Z`}
                fill={color}
                opacity={touched === null || index === active ? 1 : 0.45}
              />
            )
          })
        )}
        <text x={xOf(0)} y={HEIGHT - 6} fontSize={12} fill="var(--ink-soft)" textAnchor="start">
          {points[0]!.label}
        </text>
        {points.length > 1 && (
          <text x={PLOT.right} y={HEIGHT - 6} fontSize={12} fill="var(--ink-soft)" textAnchor="end">
            {points.at(-1)!.label}
          </text>
        )}
      </svg>
      <details className="mt-1">
        <summary className="text-partner min-h-8 cursor-pointer text-[0.9375rem]">
          Xem từng con số
        </summary>
        <table className="mt-1 w-full tabular-nums">
          <caption className="sr-only">{title}</caption>
          <tbody>
            {points.toReversed().map((point) => (
              <tr key={point.key} className="border-rule border-t">
                <th scope="row" className="py-1.5 text-left font-normal">
                  {point.label}
                </th>
                <td className="py-1.5 text-right">{format(point.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  )
}

/** Zero, a round number that clears the highest value, and the lines between. */
export function chooseTicks(highest: number): number[] {
  const rough = Math.max(highest, 0.001) / 3
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((size) => size * power).find((size) => size * 3 >= highest)!
  const count = Math.ceil(highest / step) || 1
  return Array.from({ length: count + 1 }, (_, index) => Number((index * step).toPrecision(6)))
}
