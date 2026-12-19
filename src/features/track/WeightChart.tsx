import { useState } from 'react'
import { fromISODate } from '../plan/dates'
import type { WeightLog } from './api'
import { kgToLb } from './nutrition'

const dayLabel = (s: string) => fromISODate(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

/** Weight over time: one thin line; tap or drag to read a day's weight. */
export default function WeightChart({ weights }: { weights: WeightLog[] }) {
  const [active, setActive] = useState<number | null>(null)
  if (weights.length < 2) return null
  const W = 320, H = 130, padL = 36, padR = 10, padT = 22, padB = 20
  const lbs = weights.map((w) => kgToLb(w.weight_kg))
  const times = weights.map((w) => new Date(w.logged_on + 'T12:00:00').getTime())
  let lo = Math.min(...lbs), hi = Math.max(...lbs)
  if (hi - lo < 4) {
    const mid = (hi + lo) / 2
    lo = mid - 2
    hi = mid + 2
  }
  const t0 = times[0], t1 = times[times.length - 1]
  const x = (t: number) => padL + ((t - t0) / (t1 - t0 || 1)) * (W - padL - padR)
  const y = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB)
  const points = weights.map((_, i) => [x(times[i]), y(lbs[i])] as const)
  const d = points.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ')

  function pick(e: React.PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    let best = 0
    for (let i = 1; i < points.length; i++) if (Math.abs(points[i][0] - px) < Math.abs(points[best][0] - px)) best = i
    setActive(best)
  }

  const a = active ?? points.length - 1
  const [ax, ay] = points[a]
  const label = `${lbs[a]} lb · ${dayLabel(weights[a].logged_on)}`
  const labelX = Math.min(Math.max(ax, padL + 60), W - padR - 60)

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="weight-chart"
      role="img"
      aria-label={`Weight from ${lbs[0]} lb to ${lbs[lbs.length - 1]} lb`}
      onPointerDown={pick}
      onPointerMove={(e) => (e.buttons || e.pointerType === 'mouse') && pick(e)}
      onPointerLeave={() => setActive(null)}
    >
      <line x1={padL} x2={W - padR} y1={y(hi)} y2={y(hi)} className="grid" />
      <line x1={padL} x2={W - padR} y1={y(lo)} y2={y(lo)} className="grid" />
      <text x={padL - 6} y={y(hi) + 4} className="axis" textAnchor="end">{Math.round(hi)}</text>
      <text x={padL - 6} y={y(lo) + 4} className="axis" textAnchor="end">{Math.round(lo)}</text>
      <text x={padL} y={H - 4} className="axis">{dayLabel(weights[0].logged_on)}</text>
      <text x={W - padR} y={H - 4} className="axis" textAnchor="end">{dayLabel(weights[weights.length - 1].logged_on)}</text>
      <path d={d} className="line" />
      <line x1={ax} x2={ax} y1={padT} y2={H - padB} className="crosshair" />
      <circle cx={ax} cy={ay} r={5} className="dot" />
      <text x={labelX} y={12} className="value" textAnchor="middle">{label}</text>
    </svg>
  )
}
